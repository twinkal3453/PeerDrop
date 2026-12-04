// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  forwardPairingAnswer,
  listenForPairingAnswers,
} from '../services/webrtc/pairing-tabs.service';
import { MAX_PAIRING_INPUT_LENGTH } from '../services/webrtc/pairing-links.service';

class ChannelStub {
  static instances: ChannelStub[] = [];
  onmessage?: (event: MessageEvent<unknown>) => void;
  postMessage = vi.fn();
  close = vi.fn();
  constructor() {
    ChannelStub.instances.push(this);
  }
  emit(data: unknown) {
    this.onmessage?.({ data } as MessageEvent<unknown>);
  }
}
beforeEach(() => {
  vi.useFakeTimers();
  ChannelStub.instances = [];
  vi.stubGlobal('BroadcastChannel', ChannelStub);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('only accepts a reply matching the current request and releases its channel and deadline', async () => {
  const pending = forwardPairingAnswer('PD1.answer');
  const channel = ChannelStub.instances[0];
  const request = channel.postMessage.mock.calls[0][0];
  channel.emit({ type: 'answer-reviewed', requestId: crypto.randomUUID() });
  expect(channel.close).not.toHaveBeenCalled();
  channel.emit({ type: 'answer-reviewed', requestId: request.requestId });
  expect(await pending).toBe(true);
  expect(channel.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('times out and closes when the original tab cannot be reached', async () => {
  const pending = forwardPairingAnswer('PD1.answer');
  await vi.advanceTimersByTimeAsync(2000);
  expect(await pending).toBe(false);
  expect(ChannelStub.instances[0].close).toHaveBeenCalledOnce();
});

it('aborts an outstanding handoff without leaving a timer', async () => {
  const controller = new AbortController();
  const pending = forwardPairingAnswer('PD1.answer', controller.signal);
  controller.abort();
  expect(await pending).toBe(false);
  expect(ChannelStub.instances[0].close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('falls back without sending when tab channels are unavailable or input is oversized', async () => {
  expect(await forwardPairingAnswer('a'.repeat(MAX_PAIRING_INPUT_LENGTH + 1))).toBe(false);
  expect(ChannelStub.instances).toHaveLength(0);
  vi.stubGlobal('BroadcastChannel', undefined);
  expect(await forwardPairingAnswer('PD1.answer')).toBe(false);
});

it('filters malformed requests and only acknowledges answers accepted by the session owner', async () => {
  const review = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const stop = listenForPairingAnswers(review);
  const channel = ChannelStub.instances[0];
  channel.emit(null);
  channel.emit({ type: 'review-answer', requestId: 'bad', input: 'PD1.answer' });
  channel.emit({
    type: 'review-answer',
    requestId: crypto.randomUUID(),
    input: 'a'.repeat(MAX_PAIRING_INPUT_LENGTH + 1),
  });
  expect(review).not.toHaveBeenCalled();
  channel.emit({ type: 'review-answer', requestId: crypto.randomUUID(), input: 'PD1.unmatched' });
  await Promise.resolve();
  expect(channel.postMessage).not.toHaveBeenCalled();
  const requestId = crypto.randomUUID();
  channel.emit({ type: 'review-answer', requestId, input: 'PD1.current' });
  await Promise.resolve();
  expect(channel.postMessage).toHaveBeenCalledWith({ type: 'answer-reviewed', requestId });
  stop();
  expect(channel.close).toHaveBeenCalledOnce();
});

it('does not acknowledge a late result after the owning session has stopped', async () => {
  let accept!: (value: boolean) => void;
  const stop = listenForPairingAnswers(
    () =>
      new Promise<boolean>((resolve) => {
        accept = resolve;
      }),
  );
  const channel = ChannelStub.instances[0];
  channel.emit({ type: 'review-answer', requestId: crypto.randomUUID(), input: 'PD1.answer' });
  stop();
  accept(true);
  await Promise.resolve();
  expect(channel.postMessage).not.toHaveBeenCalled();
});
