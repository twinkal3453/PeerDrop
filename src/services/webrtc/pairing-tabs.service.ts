import { MAX_PAIRING_INPUT_LENGTH } from './pairing-links.service';

const CHANNEL = 'peerdrop-pairing-v1';
const REQUEST_ID = /^[a-f0-9-]{36}$/i;

function openChannel() {
  try {
    return typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(CHANNEL);
  } catch {
    return undefined;
  }
}

// Same-origin browser tabs only. Nothing is sent to a network or persisted.
export function listenForPairingAnswers(review: (input: string) => Promise<boolean>) {
  const channel = openChannel();
  if (!channel) return () => {};
  let closed = false;
  channel.onmessage = async ({ data }: MessageEvent<unknown>) => {
    if (!data || typeof data !== 'object') return;
    const message = data as Record<string, unknown>;
    if (
      message.type !== 'review-answer' ||
      typeof message.requestId !== 'string' ||
      !REQUEST_ID.test(message.requestId) ||
      typeof message.input !== 'string' ||
      message.input.length > MAX_PAIRING_INPUT_LENGTH
    )
      return;
    try {
      if ((await review(message.input)) && !closed)
        channel.postMessage({ type: 'answer-reviewed', requestId: message.requestId });
    } catch {
      // Unmatched/expired answers must never interrupt another session.
    }
  };
  return () => {
    closed = true;
    channel.close();
  };
}

export function forwardPairingAnswer(input: string, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted || input.length > MAX_PAIRING_INPUT_LENGTH) return Promise.resolve(false);
  const channel = openChannel();
  if (!channel) return Promise.resolve(false);
  return new Promise((resolve) => {
    const requestId = randomUUID();
    const finish = (accepted: boolean) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      channel.close();
      resolve(accepted);
    };
    const abort = () => finish(false);
    const timer = setTimeout(() => finish(false), 2000);
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!data || typeof data !== 'object') return;
      const message = data as Record<string, unknown>;
      if (message.type === 'answer-reviewed' && message.requestId === requestId) finish(true);
    };
    signal?.addEventListener('abort', abort, { once: true });
    try {
      channel.postMessage({ type: 'review-answer', requestId, input });
    } catch {
      finish(false);
    }
  });
}
import { randomUUID } from '../../utils/uuid';
