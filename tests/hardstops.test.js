// Prompt Coach — checks that the hard stops are still in the code. Run: node tests/hardstops.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
// Comments are stripped so the hard-stop notes themselves don't trip the checks.
const src = fs.readFileSync(path.join(__dirname, '..', 'extension', 'content.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ [^'\n]*$/gm, '');
const bg = fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8');
let pass = 0;
function t(name, fn) { fn(); pass++; console.log('ok  ' + name); }

t('content never clicks page elements', () => assert.ok(!/\.click\(\)/.test(src)));
t('content never submits', () => assert.ok(!/submit/i.test(src)));
t('content never fakes events', () => assert.ok(!/dispatchEvent|new KeyboardEvent|new InputEvent/.test(src)));
t('content never looks up the send button', () => assert.ok(!/send-button|aria-label="Send|Send message/i.test(src)));
t('content never inserts paragraphs or line breaks', () => assert.ok(!/insertParagraph|insertLineBreak/.test(src)));
t('Enter is returned on before anything else', () => {
  const h = src.slice(src.indexOf("document.addEventListener('keydown'"));
  const firstIf = h.slice(0, h.indexOf('\n    }') + 6);
  assert.ok(/if \(ev\.key === 'Enter'\)/.test(firstIf) && /return;/.test(firstIf));
});
t('applyFix refuses untrusted events', () => {
  const f = src.slice(src.indexOf('function applyFix'));
  assert.ok(/ev\.isTrusted !== true\) \{[^}]*return false/.test(f.slice(0, 300)));
});
t('inserted text has newlines stripped', () => assert.ok(/replace\(\/\[\\r\\n\]\+\/g, ' '\)/.test(src)));
t('API key only goes to api.anthropic.com', () => {
  assert.ok(/const API_URL = 'https:\/\/api\.anthropic\.com\/v1\/messages'/.test(bg));
  assert.strictEqual((bg.match(/fetch\(/g) || []).length, 1);
  assert.ok(/fetch\(API_URL/.test(bg));
});
t('daily cap blocks before the call', () => {
  assert.ok(bg.indexOf('usage.calls >= cap') < bg.indexOf('fetch(API_URL'));
});
t('like/redo click logger never blocks or changes the click', () => {
  const s = src.indexOf("document.addEventListener('click'");
  const body = src.slice(s, src.indexOf('}, true);', s));
  assert.ok(s > 0 && !/preventDefault|stopPropagation|stopImmediatePropagation/.test(body));
});
t('backups never include the API key', () => {
  const opt = fs.readFileSync(path.join(__dirname, '..', 'extension', 'options.js'), 'utf8');
  const m = opt.match(/const BACKUP_KEYS = \[([^\]]*)\]/);
  assert.ok(m && !/pcApiKey/.test(m[1]) && !/pcUsage/.test(m[1]));
});
t('content script only ever reads from claude.ai (GET), never writes', () => {
  const calls = src.match(/fetch\([^)]*\)/g) || [];
  assert.ok(calls.length >= 3);
  for (const c of calls) assert.ok(!/method|POST|PUT|DELETE|PATCH|body/i.test(c), c);
  assert.ok(!/method:\s*['"](POST|PUT|DELETE|PATCH)/i.test(src));
});
t('the prompt log never stores your prompt text (fingerprint + hashed keywords only)', () => {
  const s = src.indexOf('const rec = {');
  const block = src.slice(s, src.indexOf('};', s));
  assert.ok(s > 0 && !/\btext\b\s*[,:]/.test(block.replace(/O\.normHash\(text\)|O\.keywords\(text\)|text\.length/g, '')), block);
  const O = require('../extension/outcomes.js');
  const kw = O.keywords('the westgard chart for level one controls');
  assert.ok(kw.length > 0 && kw.every(k => /^[0-9a-z]{1,5}$/.test(k) && !['westg', 'chart', 'level', 'contro'].includes(k)));
});
t('extension asks for the fewest permissions', () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'extension', 'manifest.json'), 'utf8'));
  assert.deepStrictEqual(m.permissions, ['storage']);
  assert.deepStrictEqual(m.host_permissions.sort(), ['https://api.anthropic.com/*', 'https://claude.ai/*']);
  assert.ok(!m.content_security_policy, 'no loosened security policy');
});
t('no remote code: nothing loads scripts from the internet', () => {
  const all = ['content.js', 'background.js', 'options.js', 'options.html', 'gems.js', 'rules.js', 'outcomes.js']
    .map(f => fs.readFileSync(path.join(__dirname, '..', 'extension', f), 'utf8')).join('\n');
  assert.ok(!/<script[^>]+src=["']https?:/i.test(all) && !/\beval\(|new Function\(|importScripts\(/.test(all));
});
console.log('\n' + pass + ' passed');
