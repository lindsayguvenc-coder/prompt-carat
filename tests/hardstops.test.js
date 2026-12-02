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
console.log('\n' + pass + ' passed');
