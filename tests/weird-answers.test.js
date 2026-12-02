// Prompt Carat — what happens when the model (or the API) answers strangely.
// Runs background.js in a sandbox with a fake chrome + fake fetch. Run: node tests/weird-answers.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8');
let pass = 0;
const tests = [];
const t = (name, fn, slow) => tests.push([name, fn, slow]);
// results come from a sandbox (another JS realm), so compare by value as JSON
const same = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));

function sandbox(fetchImpl, store) {
  store = Object.assign({ pcApiKey: 'sk-ant-test', pcSettings: { dailyCap: 150 } }, store || {});
  const calls = [];
  const ctx = {
    console, setTimeout, clearTimeout, AbortController, JSON, Math, Date, String, Number, Array, Object,
    fetch: async (url, opts) => { calls.push({ url, opts }); return fetchImpl(url, opts); },
    chrome: {
      runtime: { id: 'x', onMessage: { addListener() {} }, openOptionsPage() {} },
      storage: { local: { get: async keys => { const o = {}; for (const k of [].concat(keys)) if (k in store) o[k] = store[k]; return o; }, set: async o => Object.assign(store, o) } }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(src + '\n;globalThis.__run = runModel; globalThis.__TIMEOUT = () => TIMEOUT_MS;', ctx);
  return { run: m => ctx.__run(Object.assign({ draft: 'redo it', thread: { items: [], omitted: 0, total: 0 }, factors: {} }, m)), calls, store };
}
const reply = (text, status) => async () => ({
  ok: (status || 200) < 300, status: status || 200,
  json: async () => (status && status >= 300) ? { error: { message: '<b>raw</b> server text' } } : { content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 5 } }
});
const flagsJson = flags => JSON.stringify({ flags, new_chat: { suggest: false, why: '' } });

t('normal answer passes through', async () => {
  const r = await sandbox(reply(flagsJson([{ quote: 'it', factor: 'vague', tier: 'big', confidence: 'high', why: 'which?', fix: 'the chart', points_to: '#1' }]))).run();
  assert.ok(r.ok); assert.strictEqual(r.flags.length, 1); assert.strictEqual(r.flags[0].fix, 'the chart');
});
t('JSON wrapped in ``` fences and chatter is still read', async () => {
  const r = await sandbox(reply('Sure! Here you go:\n```json\n' + flagsJson([{ quote: 'it', factor: 'vague' }]) + '\n```\nHope that helps')).run();
  assert.ok(r.ok); assert.strictEqual(r.flags.length, 1);
});
t('plain prose (no JSON) is a calm error, not a crash', async () => {
  const r = await sandbox(reply('I think your prompt is lovely.')).run();
  assert.ok(!r.ok); assert.strictEqual(r.error, 'model reply was not readable');
});
t('broken JSON is a calm error', async () => {
  const r = await sandbox(reply('{"flags": [ {"quote": "it", ')).run();
  assert.ok(!r.ok);
});
t('empty answer is a calm error', async () => {
  const r = await sandbox(reply('')).run();
  assert.ok(!r.ok);
});
t('unknown or sneaky factor names are dropped (__proto__, constructor, made-up)', async () => {
  const r = await sandbox(reply(flagsJson([{ quote: 'a', factor: '__proto__' }, { quote: 'b', factor: 'constructor' }, { quote: 'c', factor: 'made-up' }, { quote: 'd', factor: 'vague' }]))).run();
  same(r.flags.map(f => f.quote), ['d']);
});
t('wrong types are dropped or blanked (numbers, objects, null)', async () => {
  const r = await sandbox(reply(flagsJson([null, 7, 'x', { quote: 42, factor: 'vague' }, { quote: 'ok', factor: 'vague', why: { evil: 1 }, fix: ['a'], tier: 'enormous' }]))).run();
  assert.strictEqual(r.flags.length, 1);
  assert.strictEqual(r.flags[0].why, ''); assert.strictEqual(r.flags[0].fix, ''); assert.strictEqual(r.flags[0].tier, undefined);
});
t('flags is not a list → no flags, no crash', async () => {
  const r = await sandbox(reply(JSON.stringify({ flags: 'lots', new_chat: 'yes' }))).run();
  assert.ok(r.ok); same(r.flags, []); assert.strictEqual(r.newChat, null);
});
t('50 flags → only 5 kept', async () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ quote: 'q' + i, factor: 'vague' }));
  const r = await sandbox(reply(flagsJson(many))).run();
  assert.strictEqual(r.flags.length, 5);
});
t('huge text and newlines are trimmed (fix ≤300, why ≤200, no line breaks)', async () => {
  const r = await sandbox(reply(flagsJson([{ quote: 'it', factor: 'vague', fix: 'line1\nline2\r\n' + 'x'.repeat(5000), why: 'w'.repeat(900) }]))).run();
  const f = r.flags[0];
  assert.ok(f.fix.length <= 300 && f.why.length <= 200 && !/[\r\n]/.test(f.fix));
});
t('HTML in model fields is kept as plain text here (the card escapes it on screen)', async () => {
  const r = await sandbox(reply(flagsJson([{ quote: 'it', factor: 'vague', why: '<img src=x onerror=alert(1)>' }]))).run();
  assert.strictEqual(r.flags[0].why, '<img src=x onerror=alert(1)>');
  const content = fs.readFileSync(path.join(__dirname, '..', 'extension', 'content.js'), 'utf8');
  assert.ok(/esc\(f\.why/.test(content) && /esc\(f\.pointsTo\)/.test(content) && /esc\(f\.fix\.text\)/.test(content));
});
t('new_chat with weird types → safe', async () => {
  const r = await sandbox(reply(JSON.stringify({ flags: [], new_chat: { suggest: 'true', why: 123 } }))).run();
  same(r.newChat, { suggest: false, why: '' });
});
for (const [status, msg] of [[401, 'API key not accepted'], [429, 'API rate or spending limit reached'], [500, 'API error 500'], [529, 'API busy, try again soon']]) {
  t(`API ${status} → friendly message, never the raw server text`, async () => {
    const r = await sandbox(reply('', status)).run();
    assert.ok(!r.ok); assert.strictEqual(r.error, msg);
  });
}
t('network failure → calm error', async () => {
  const r = await sandbox(async () => { throw new TypeError('Failed to fetch'); }).run();
  assert.ok(!r.ok); assert.strictEqual(r.error, 'network error');
});
t('a hung request times out instead of spinning forever (run with a fast clock)', null, true);
t('fixes Tab would paste are guarded: none for unrelated text, scrambled only if it looks like a rewrite', async () => {
  const q = 'Write the email. Before that pick a subject line. First read my notes.';
  const r = await sandbox(reply(flagsJson([
    { quote: 'Potluck: Karen brings casserole.', factor: 'distractor', fix: '' + 'delete this' },
    { quote: q, factor: 'scrambled', fix: 'Put the question first.' },
    { quote: q + ' ', factor: 'scrambled', fix: 'First read my notes. Then pick a subject line. Then write the email.' }
  ]))).run();
  same(r.flags.map(f => f.fix), ['', '', 'First read my notes. Then pick a subject line. Then write the email.']);
});
t('no API key → no call at all', async () => {
  const sb = sandbox(reply('{}'), { pcApiKey: '' });
  const r = await sb.run();
  assert.ok(!r.ok); assert.strictEqual(sb.calls.length, 0);
});
t('daily cap reached → no call at all', async () => {
  const today = new Date(); const day = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  const sb = sandbox(reply('{}'), { pcSettings: { dailyCap: 2 }, pcUsage: { day, calls: 2, inTok: 0, outTok: 0 } });
  const r = await sb.run();
  assert.ok(!r.ok && r.capped); assert.strictEqual(sb.calls.length, 0);
});
t('the key goes only to api.anthropic.com', async () => {
  const sb = sandbox(reply(flagsJson([])));
  await sb.run();
  assert.strictEqual(sb.calls[0].url, 'https://api.anthropic.com/v1/messages');
});

(async () => {
  // The timeout test would take 20s at real speed; run it with a shortened timer.
  for (const [name, fn, slow] of tests) {
    if (slow) {
      assert.strictEqual(Number(src.match(/TIMEOUT_MS = (\d+)/)[1]), 20000);
      const orig = global.setTimeout;
      const fast = (f, ms) => orig(f, Math.min(ms, 50));
      const ctxSrc = src;
      const store = { pcApiKey: 'k', pcSettings: {} };
      const ctx = { console, setTimeout: fast, clearTimeout, AbortController, JSON, Math, Date, String, Number, Array, Object,
        fetch: (url, opts) => new Promise((_, rej) => opts.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; rej(e); })),
        chrome: { runtime: { id: 'x', onMessage: { addListener() {} } }, storage: { local: { get: async () => store, set: async o => Object.assign(store, o) } } } };
      vm.createContext(ctx);
      vm.runInContext(ctxSrc + '\n;globalThis.__run = runModel;', ctx);
      const r = await ctx.__run({ draft: 'redo it', thread: { items: [], omitted: 0, total: 0 }, factors: {} });
      assert.ok(!r.ok); assert.strictEqual(r.error, 'model check timed out');
      pass++; console.log('ok  ' + name); continue;
    }
    await fn(); pass++; console.log('ok  ' + name);
  }
  console.log('\n' + pass + ' passed');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
