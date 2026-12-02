// Prompt Carat — the download zip must match the extension folder exactly. Run: node tests/dist.test.js
// If this fails, run scripts/package.sh to rebuild the zip.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const zip = path.join(root, 'dist', 'prompt-carat-extension.zip');
const files = [];
(function walk(d, rel) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f), r = rel ? rel + '/' + f : f; if (fs.statSync(p).isDirectory()) walk(p, r); else files.push(r); } })(path.join(root, 'extension'), '');
for (const f of files) {
  const inZip = execFileSync('unzip', ['-p', zip, 'prompt-carat/' + f]);
  assert.ok(inZip.equals(fs.readFileSync(path.join(root, 'extension', f))), 'zip is out of date for ' + f + ' (run scripts/package.sh)');
}
const listed = execFileSync('unzip', ['-Z1', zip]).toString().split('\n').filter(x => x && !x.endsWith('/')).map(x => x.replace(/^prompt-carat\//, ''));
assert.deepStrictEqual(listed.sort(), files.sort(), 'zip has extra or missing files');
// The zip must actually be committed, or the README's download link 404s.
try { execFileSync('git', ['-C', root, 'ls-files', '--error-unmatch', 'dist/prompt-carat-extension.zip'], { stdio: 'pipe' }); }
catch (e) { assert.fail('dist/prompt-carat-extension.zip is not tracked by git (check .gitignore), so the download link would 404'); }
console.log('ok  download zip matches the extension folder (' + files.length + ' files)\n\n1 passed');
