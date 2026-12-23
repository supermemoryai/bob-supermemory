const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function bobHome() {
  return process.env.BOB_HOME || path.join(os.homedir(), '.bob');
}

function dbPath() {
  if (process.env.SUPERMEMORY_BOB_DB) return process.env.SUPERMEMORY_BOB_DB;
  const env = process.env.NODE_ENV === 'development' ? 'dev-db' : 'db';
  return path.join(bobHome(), env, 'bob.db');
}

function openDb() {
  let DatabaseSync;
  try {
    ({ DatabaseSync } = require('node:sqlite'));
  } catch (err) {
    throw new Error(
      `IBM Bob capture needs Node.js with node:sqlite (Bob itself requires 22.15+): ${err.message}`,
    );
  }
  const file = dbPath();
  if (!fs.existsSync(file)) {
    throw new Error(`IBM Bob database not found at ${file}`);
  }
  return new DatabaseSync(file, { readOnly: true, timeout: 2000 });
}

function parseData(raw) {
  try {
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : { content: String(raw) };
  } catch {
    return { content: String(raw || '') };
  }
}

function contentText(data) {
  const content = data?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        if (typeof block === 'string') return block;
        if (block?.type === 'text' && typeof block.text === 'string') {
          return block.text;
        }
        // Tool results can contain entire files, including credentials.
        if (!block?.type && typeof block?.content === 'string')
          return block.content;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (typeof data?.text === 'string') return data.text;
  return '';
}

function getTask(sessionId) {
  if (!sessionId) return null;
  const db = openDb();
  try {
    return (
      db
        .prepare(
          'SELECT id, parent_id, title, status, directory, task_type FROM tasks WHERE id = ?',
        )
        .get(sessionId) || null
    );
  } finally {
    db.close();
  }
}

function readMessages(sessionId) {
  if (!sessionId) return [];
  const db = openDb();
  try {
    const rows = db
      .prepare(
        'SELECT id, task_id, role, data, created_at FROM messages WHERE task_id = ? ORDER BY created_at ASC, rowid ASC',
      )
      .all(sessionId);
    return rows.map((row) => {
      const data = parseData(row.data);
      return {
        id: row.id,
        taskId: row.task_id,
        role: row.role,
        createdAt: row.created_at,
        data,
        text: contentText(data),
      };
    });
  } finally {
    db.close();
  }
}

module.exports = {
  bobHome,
  contentText,
  dbPath,
  getTask,
  readMessages,
};
