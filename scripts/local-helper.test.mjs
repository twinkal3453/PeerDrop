import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createLocalHelper, isPrivateAddress } from './local-helper.mjs';
let helper;
let root;
before(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'peerdrop-helper-'));
  await writeFile(path.join(root, 'index.html'), '<!doctype html><title>PeerDrop</title>');
  helper = await createLocalHelper({ root, port: 0 });
});
after(async () => {
  await helper?.close();
  await unlink(path.join(root, 'index.html'));
  await rmdir(root);
});
const call = async (url, { token, body, method = 'GET', headers = {} } = {}) => {
  const response = await fetch(helper.origin + '/_peerdrop' + url, {
    method,
    headers: {
      ...(token ? { 'X-PeerDrop-Token': token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json(), headers: response.headers };
};
const create = () =>
  call('/sessions', { method: 'POST', body: { offer: 'PD1.example', timeout: 60 } });
const remove = (session) =>
  call(`/sessions/${session.id}`, { method: 'DELETE', token: session.senderToken });
test('restricts helper traffic to private IPv4 and loopback addresses', () => {
  for (const ip of ['127.0.0.1', '::1', '::ffff:192.168.1.7', '10.1.1.2', '172.31.2.4'])
    assert.equal(isPrivateAddress(ip), true);
  for (const ip of ['8.8.8.8', '172.32.1.1', '192.169.1.1', '', '999.1.1.1'])
    assert.equal(isPrivateAddress(ip), false);
});
test('serves the local app with no-referrer and frame protection', async () => {
  const response = await fetch(helper.origin);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.match(await response.text(), /PeerDrop/);
  const config = await call('/config');
  assert.equal(config.data.sender, true);
  assert.equal(config.headers.get('cache-control'), 'no-store');
});
test('one receiver claims a QR, returns one answer, and only the sender can read it', async () => {
  const { data: session, status } = await create();
  try {
    assert.equal(status, 201);
    assert.notEqual(session.senderToken, session.receiverToken);
    assert.equal(session.receiverToken.length, 43);
    const claim = await call(`/sessions/${session.id}/claim`, {
      method: 'POST',
      token: session.receiverToken,
    });
    assert.equal(claim.data.offer, 'PD1.example');
    assert.equal(
      (
        await call(`/sessions/${session.id}/claim`, {
          method: 'POST',
          token: session.receiverToken,
        })
      ).status,
      409,
    );
    assert.equal(
      (await call(`/sessions/${session.id}/answer`, { token: session.receiverToken })).status,
      403,
    );
    const answer = () =>
      call(`/sessions/${session.id}/answer`, {
        method: 'POST',
        token: claim.data.claimToken,
        body: { answer: 'PD1.answer' },
      });
    assert.equal((await answer()).status, 200);
    assert.equal((await answer()).status, 409);
    assert.equal(
      (await call(`/sessions/${session.id}/answer`, { token: session.senderToken })).data.answer,
      'PD1.answer',
    );
  } finally {
    await remove(session);
  }
  assert.equal(
    (await call(`/sessions/${session.id}/answer`, { token: session.senderToken })).status,
    410,
  );
});
test('rejects foreign Origin and Host headers and unauthenticated mutations', async () => {
  assert.equal(
    (
      await call('/sessions', {
        method: 'POST',
        body: { offer: 'PD1.offer', timeout: 60 },
        headers: { Origin: 'https://evil.example' },
      })
    ).status,
    403,
  );
  const hostileHostStatus = await new Promise((resolve, reject) => {
    const req = http.get(
      helper.origin + '/_peerdrop/config',
      { headers: { Host: 'evil.example' } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on('error', reject);
  });
  assert.equal(hostileHostStatus, 403);
  const { data: session } = await create();
  try {
    assert.equal((await call(`/sessions/${session.id}/claim`, { method: 'POST' })).status, 403);
    assert.equal(
      (await call(`/sessions/${session.id}`, { method: 'DELETE', token: session.receiverToken }))
        .status,
      403,
    );
  } finally {
    await remove(session);
  }
});
test('bounds messages and rejects file uploads and invalid timeouts', async () => {
  assert.equal(
    (
      await call('/sessions', {
        method: 'POST',
        body: { offer: 'PD1.' + 'a'.repeat(110_000), timeout: 60 },
      })
    ).status,
    413,
  );
  assert.equal(
    (
      await call('/sessions', {
        method: 'POST',
        body: { offer: 'PD1.' + 'a'.repeat(96_000), timeout: 60 },
      })
    ).status,
    400,
  );
  assert.equal(
    (await call('/sessions', { method: 'POST', body: { offer: 'PD1.offer', timeout: 600 } }))
      .status,
    400,
  );
  assert.equal((await call('/files', { method: 'POST', body: { bytes: [1, 2, 3] } })).status, 404);
  assert.equal(
    (await fetch(helper.origin + '/index.html', { method: 'POST', body: 'file bytes' })).status,
    405,
  );
  assert.equal((await fetch(helper.origin + '/.git/config')).status, 404);
  assert.equal((await fetch(helper.origin + '/package.json')).status, 404);
});
test('concurrent answer submissions cannot overwrite the first accepted answer', async () => {
  const { data: session } = await create();
  try {
    const { data: claim } = await call(`/sessions/${session.id}/claim`, {
      method: 'POST',
      token: session.receiverToken,
    });
    const results = await Promise.all(
      ['PD1.first', 'PD1.second'].map((answer) =>
        call(`/sessions/${session.id}/answer`, {
          method: 'POST',
          token: claim.claimToken,
          body: { answer },
        }),
      ),
    );
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
    const winner = results.findIndex((result) => result.status === 200);
    assert.equal(
      (await call(`/sessions/${session.id}/answer`, { token: session.senderToken })).data.answer,
      ['PD1.first', 'PD1.second'][winner],
    );
  } finally {
    await remove(session);
  }
});
test('caps concurrent pending QR sessions', async () => {
  const results = await Promise.all(Array.from({ length: 12 }, create));
  try {
    assert.equal(results.filter((result) => result.status === 201).length, 8);
    assert.equal(results.filter((result) => result.status === 429).length, 4);
  } finally {
    await Promise.all(
      results.filter((result) => result.status === 201).map((result) => remove(result.data)),
    );
  }
});
test('expires QR capabilities and clears them from the helper', async (context) => {
  const { data: session } = await create();
  context.mock.timers.enable({ apis: ['Date'], now: Date.now() + 61_000 });
  try {
    assert.equal(
      (
        await call(`/sessions/${session.id}/claim`, {
          method: 'POST',
          token: session.receiverToken,
        })
      ).status,
      410,
    );
  } finally {
    context.mock.timers.reset();
  }
});
