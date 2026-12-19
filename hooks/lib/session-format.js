// Cloud currently parses session JSONL only for claude-code, codex, and
// opencode. Format Bob turns here so extraction sees the same role/text
// shape those plugins get after the server-side parser.
const INJECTED_BLOCK =
  /<(system-reminder|supermemory-context|supermemory-containers|supermemory-status|supermemory-recall)>[\s\S]*?<\/\1>/g;

function textFromContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((block) => {
      if (typeof block === 'string') return block;
      if (block?.type === 'text' && typeof block.text === 'string') {
        return block.text;
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');
}

function formatSession(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const turns = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      continue;
    }
    const role = record?.type;
    if (role !== 'user' && role !== 'assistant') continue;
    const text = textFromContent(record?.message?.content)
      .replace(INJECTED_BLOCK, '')
      .trim();
    if (!text) continue;
    turns.push(`<|start|>${role}<|message|>${text}<|end|>`);
  }
  return turns.join('\n');
}

module.exports = { formatSession };
