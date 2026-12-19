const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');

const TRACKER_DIR = path.join(os.homedir(), '.supermemory-bob', 'trackers');

function readCaptureTracker(sessionId) {
  try {
    const state = JSON.parse(
      fs.readFileSync(path.join(TRACKER_DIR, `${sessionId}.json`), 'utf8'),
    );
    if (
      typeof state.lastUuid === 'string' &&
      Array.isArray(state.pendingReplies)
    ) {
      return {
        lastUuid: state.lastUuid,
        pendingReplies: state.pendingReplies.filter(
          (reply) =>
            typeof reply?.afterUuid === 'string' &&
            typeof reply.hash === 'string',
        ),
      };
    }
  } catch {}
  const trackerFile = path.join(TRACKER_DIR, `${sessionId}.txt`);
  const lastUuid = fs.existsSync(trackerFile)
    ? fs.readFileSync(trackerFile, 'utf8').trim()
    : null;
  return { lastUuid, pendingReplies: [] };
}

function getLastCapturedUuid(sessionId) {
  return readCaptureTracker(sessionId).lastUuid;
}

function withOpeningMarker(entry, markedOpening) {
  if (entry !== markedOpening) return entry;
  const hash = createHash('sha256')
    .update(getTextFromEntry(entry).replace(/\s+/g, ' ').trim())
    .digest('hex')
    .slice(0, 16);
  return {
    ...entry,
    message: {
      ...entry.message,
      content: `[opening prompt already captured from this machine: ${hash}]`,
    },
  };
}

function cleanContent(text) {
  if (!text || typeof text !== 'string') return '';

  return text
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
    .replace(/<supermemory-context>[\s\S]*?<\/supermemory-context>/g, '')
    .replace(/<supermemory-status>[\s\S]*?<\/supermemory-status>/g, '')
    .replace(/<supermemory-recall>[\s\S]*?<\/supermemory-recall>/g, '')
    .replace(/<supermemory-containers>[\s\S]*?<\/supermemory-containers>/g, '')
    .trim();
}

function getTextFromEntry(entry) {
  if (!entry?.message?.content) return '';

  const content = entry.message.content;

  if (typeof content === 'string') {
    return cleanContent(content);
  }

  if (Array.isArray(content)) {
    const texts = [];
    for (const block of content) {
      if (block.type === 'text' && block.text) {
        texts.push(cleanContent(block.text));
      }
    }
    return texts.join(' ');
  }

  return '';
}

module.exports = {
  cleanContent,
  getLastCapturedUuid,
  getTextFromEntry,
  withOpeningMarker,
};
