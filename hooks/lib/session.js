const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { atomicWriteJson } = require('./session-state');
const { isFullyPrivate, redactContent } = require('../vendor/core.cjs');
const { isHostNotificationEntry } = require('./session-scope');
const { cleanContent } = require('./transcript');
const { contentText, readMessages } = require('./bob-db');

function asText(value) {
  if (typeof value === 'string') return value;
  if (value == null) return '';
  return contentText({ content: value });
}

const SESSION_DIR = path.join(os.homedir(), '.supermemory-bob', 'session');
const LOCK_RETRY_MS = 50;
const LOCK_STALE_MS = 35000;

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function cursorPath(sessionId, destination) {
  return path.join(
    SESSION_DIR,
    `${sessionId}.${sha256(destination).slice(0, 16)}.json`,
  );
}

function readCursor(sessionId, destination) {
  try {
    const cursor = JSON.parse(
      fs.readFileSync(cursorPath(sessionId, destination), 'utf8'),
    );
    if (typeof cursor.lastId === 'string' || cursor.lastId === null) {
      return cursor;
    }
  } catch {}
  return { lastId: null, generation: 0, offset: 0 };
}

function toEntry(message) {
  return {
    type: message.role,
    uuid: message.id,
    message: { content: message.text },
  };
}

function boundMessages(sessionId, untilMessageId) {
  const messages = readMessages(sessionId);
  if (!untilMessageId) return messages;
  const idx = messages.findIndex((message) => message.id === untilMessageId);
  return idx === -1 ? messages : messages.slice(0, idx + 1);
}

function readRawDelta(sessionId, options = {}) {
  const destination = options.destination || '';
  const messages = boundMessages(sessionId, options.untilMessageId);
  const cursor = readCursor(sessionId, destination);
  let start = 0;
  if (cursor.lastId) {
    const idx = messages.findIndex((message) => message.id === cursor.lastId);
    start = idx === -1 ? 0 : idx + 1;
    if (idx === -1) cursor.generation = (cursor.generation || 0) + 1;
  }

  const kept = [];
  let hidden = Boolean(cursor.hidden);
  let opening = null;
  let openingSeen = Boolean(cursor.openingSeen);
  let lastReply = cursor.lastReply || '';
  let lastId = cursor.lastId;
  let capturedCount = 0;

  for (const message of messages.slice(start)) {
    lastId = message.id;
    capturedCount += 1;
    if (message.role === 'system') continue;
    const text = cleanContent(message.text);
    if (message.role === 'user') {
      hidden =
        isFullyPrivate(text) ||
        (!options.captureSubagents &&
          isHostNotificationEntry(toEntry(message)));
      if (!openingSeen && text) {
        openingSeen = true;
        opening = {
          text,
          repeated: Boolean(options.isKnownOpeningPrompt?.(text)),
        };
      }
    }
    if (hidden) continue;
    if (!text && message.role !== 'assistant') continue;
    if (message.role === 'assistant') {
      const hash = sha256(text);
      if (hash === lastReply) continue;
      lastReply = hash;
    }
    const payload =
      opening?.repeated && message.role === 'user' && text === opening.text
        ? `[opening prompt already captured from this machine: ${sha256(text).slice(0, 16)}]`
        : redactContent(text);
    kept.push(
      JSON.stringify({
        type: message.role,
        uuid: message.id,
        message: { content: payload },
      }),
    );
  }

  const lastAssistantMessage = asText(options.lastAssistantMessage);
  const finalText = cleanContent(lastAssistantMessage);
  const lastTurn = [...messages]
    .reverse()
    .find((message) => message.role !== 'system');
  // Stop can fire before the assistant row is flushed. Only use the hook's
  // last reply when this capture still ends on the user turn that produced it.
  if (
    finalText &&
    !hidden &&
    lastTurn?.role === 'user' &&
    sha256(finalText) !== lastReply
  ) {
    kept.push(
      JSON.stringify({
        type: 'assistant',
        message: {
          content: [
            { type: 'text', text: redactContent(lastAssistantMessage) },
          ],
        },
      }),
    );
    lastReply = sha256(finalText);
  }

  if (capturedCount === 0 && kept.length === 0) return null;

  const nextOffset = (cursor.offset || 0) + capturedCount;
  return {
    raw: kept.length > 0 ? `${kept.join('\n')}\n` : '',
    generation: cursor.generation || 0,
    offset: nextOffset,
    opening: opening && { text: opening.text, repeated: opening.repeated },
    commit: () =>
      atomicWriteJson(cursorPath(sessionId, destination), {
        lastId,
        generation: cursor.generation || 0,
        offset: nextOffset,
        hidden,
        lastReply,
        openingSeen,
      }),
  };
}

async function withSessionLock(sessionId, deadline, action) {
  fs.mkdirSync(SESSION_DIR, { recursive: true, mode: 0o700 });
  const lockFile = path.join(SESSION_DIR, `${sessionId}.lock`);
  while (true) {
    try {
      fs.closeSync(fs.openSync(lockFile, 'wx'));
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try {
        if (Date.now() - fs.statSync(lockFile).mtimeMs > LOCK_STALE_MS) {
          fs.unlinkSync(lockFile);
          continue;
        }
      } catch {}
      if (Date.now() > deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, LOCK_RETRY_MS));
    }
  }
  try {
    await action();
    return true;
  } finally {
    try {
      fs.unlinkSync(lockFile);
    } catch {}
  }
}

module.exports = { readRawDelta, withSessionLock };
