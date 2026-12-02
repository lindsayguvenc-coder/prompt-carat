// Prompt Coach — background worker. The only place the API key is used.
// HARD STOPS: the key only ever goes to API_URL; a daily cap blocks calls once reached.
const API_URL = 'https://api.anthropic.com/v1/messages';

const SYSTEM = `You are Prompt Coach, a spellcheck for prompts. You read a chat thread and the user's unsent DRAFT, and flag the specific words in the DRAFT that will make Claude's answer worse, based on five extraneous-load factors (Gupta, Liu, Zou, arXiv 2611.33197):

- vague: a reference whose target isn't clear ("it", "that", "the latter", "the other one", "like before"). Use the THREAD to work out what it most likely points to; put that in points_to (with the message number, e.g. "#12: the Westgard chart") and write a fix that names it outright.
- distractor: pasted or included text that doesn't serve the ask.
- lookalike: content that closely resembles the real target and could be confused with it (two similar lists, versions, names).
- bolted: a second, unrelated task added to the same message.
- scrambled: steps or facts out of the order they're needed, or the actual question buried before a lot of other text.

Many people write fast and associatively: lowercase, fragments, no punctuation, jumping topics and circling back. That style is FINE. Never flag style. Flag only real ambiguity that would make Claude guess.

Rules:
- "quote" must be an exact substring of DRAFT, as short as possible (the specific word or phrase).
- "fix" is replacement text for quote only, in the writer's own voice (keep their lowercase, fragments, tone). Empty string if you can't do better. No newlines.
- tier: big | medium | small (paper ballpark: vague and scrambled and distractor are big, lookalike medium, bolted small; adjust down if the risk is minor here).
- confidence: low | medium | high.
- why: 15 words or fewer.
- At most 5 flags. An empty list is a good answer when the draft is clear.
- new_chat: suggest true only if most of the THREAD is unrelated to the DRAFT, or the thread is very long and the DRAFT starts a new topic. why: one line, plain words, and include a rough % of the thread that matters for this draft.

Reply with JSON only:
{"flags":[{"quote":"","factor":"vague|distractor|lookalike|bolted|scrambled","tier":"","confidence":"","why":"","fix":"","points_to":""}],"new_chat":{"suggest":false,"why":""}}`;

function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function buildUser(draft, thread) {
  const lines = [];
  lines.push(`THREAD (${thread.total} messages total${thread.omitted ? `; the ${thread.omitted} oldest are left out to save cost` : ''}):`);
  for (const m of thread.items) lines.push(`#${m.n} ${m.role}: ${m.text}`);
  if (!thread.items.length) lines.push('(new chat, nothing yet)');
  lines.push('\nDRAFT (not sent yet):\n' + draft);
  return lines.join('\n');
}

function parseJson(text) {
  const s = text.indexOf('{'), e = text.lastIndexOf('}');
  if (s < 0 || e < s) throw new Error('model reply had no JSON');
  return JSON.parse(text.slice(s, e + 1));
}

async function runModel(msg) {
  const s = await chrome.storage.local.get(['pcApiKey', 'pcSettings', 'pcUsage']);
  const cfg = s.pcSettings || {};
  if (!s.pcApiKey) return { ok: false, error: 'no API key yet (⚙ settings)' };
  const day = today();
  const usage = (s.pcUsage && s.pcUsage.day === day) ? s.pcUsage : { day, calls: 0, inTok: 0, outTok: 0 };
  const cap = Number(cfg.dailyCap ?? 150);
  if (usage.calls >= cap) return { ok: false, capped: true, error: `daily cap hit (${cap}); raise it in ⚙` }; // HARD STOP
  usage.calls++;
  await chrome.storage.local.set({ pcUsage: usage });

  const r = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': s.pcApiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify({
      model: cfg.model || 'claude-haiku-5-5',
      max_tokens: 900,
      system: SYSTEM,
      messages: [{ role: 'user', content: buildUser(msg.draft, msg.thread) }]
    })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, error: `API ${r.status}: ${(j.error && j.error.message) || 'error'}`, usage };
  usage.inTok += (j.usage && j.usage.input_tokens) || 0;
  usage.outTok += (j.usage && j.usage.output_tokens) || 0;
  await chrome.storage.local.set({ pcUsage: usage });
  const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  let out;
  try { out = parseJson(text); } catch (e) { return { ok: false, error: e.message, usage }; }
  const on = msg.factors || {};
  const flags = (out.flags || []).filter(f => on[f.factor] !== false).slice(0, 5);
  const callTok = ((j.usage && j.usage.input_tokens) || 0) + ((j.usage && j.usage.output_tokens) || 0);
  return { ok: true, flags, newChat: out.new_chat || null, usage, callTok };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg.type === 'pc-open-options') { chrome.runtime.openOptionsPage(); return; }
  if (msg.type === 'pc-model') {
    runModel(msg).then(sendResponse).catch(e => sendResponse({ ok: false, error: String(e.message || e) }));
    return true;
  }
});
