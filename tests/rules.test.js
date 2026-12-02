// Prompt Coach — rule tests. Run: node tests/rules.test.js
const assert = require('assert');
const R = require('../extension/rules.js');
let pass = 0;
function t(name, fn) { fn(); pass++; console.log('ok  ' + name); }
const factors = (txt, ctx) => R.analyze(txt, ctx).map(f => f.factor + ':' + f.quote);

t('always-vague phrases flagged', () => {
  const f = factors('ok so use the latter and skip the other one');
  assert.deepStrictEqual(f, ['vague:the latter', 'vague:the other one']);
});
t('bare opener with nothing before it is flagged', () => {
  assert.deepStrictEqual(factors('can you redo it shorter'), ['vague:it']);
});
t('pronoun with an anchor before it is fine', () => {
  assert.deepStrictEqual(factors('the westgard chart for level 1 — can you redo it shorter'), []);
});
t('"that" as a conjunction is fine', () => {
  assert.deepStrictEqual(factors('so that we can ship friday'), []);
});
t('determiner + concrete noun is fine', () => {
  assert.deepStrictEqual(factors('this chart needs bigger labels'), []);
});
t('determiner + generic noun is flagged', () => {
  assert.deepStrictEqual(factors('fix that thing'), ['vague:that thing']);
});
t('fast, associative style is not flagged (fragments, lowercase, jumps)', () => {
  const style = 'grocery bot qc... westgard rules but for agents. hmm also coffee. ok back — drift flags, level 1 only';
  assert.deepStrictEqual(factors(style), []);
});
t('gentle mode only flags the always-list', () => {
  assert.deepStrictEqual(factors('redo it', { sensitivity: 'gentle' }), []);
});
t('long thread raises confidence', () => {
  const f = R.analyze('redo it', { threadMessages: 40 })[0];
  assert.strictEqual(f.confidence, 'medium');
});
t('buried question flagged and offered a move', () => {
  const notes = 'Here are my notes from the lab meeting about the analyzer rollout and the staffing plan. '.repeat(8);
  const txt = 'Can you summarize the action items? ' + notes;
  const f = R.analyze(txt).filter(x => x.factor === 'buried');
  assert.strictEqual(f.length, 1);
  assert.strictEqual(f[0].fix.type, 'move');
  assert.strictEqual(f[0].quote, 'Can you summarize the action items?');
});
t('question already last is fine', () => {
  const notes = 'Here are my notes from the lab meeting about the analyzer rollout and the staffing plan. '.repeat(8);
  assert.strictEqual(R.analyze(notes + 'Can you summarize the action items?').filter(x => x.factor === 'buried').length, 0);
});
t('bolted-on second task flagged', () => {
  assert.deepStrictEqual(factors('summarize the westgard notes. also make me a grocery list'), ['bolted:also']);
});
t('"also" with no earlier ask is fine', () => {
  assert.deepStrictEqual(factors('also the chart is fine'), []);
});
t('unrelated paste flagged with a share', () => {
  const related = 'The Westgard 1-3s rule rejects a run when one control exceeds three SD from the mean.\n';
  const junk = 'Our holiday potluck is on Friday and Karen is bringing her famous casserole again this year.\n';
  const txt = related.repeat(5) + junk.repeat(15) + 'Which Westgard rule rejects on one control past three SD?';
  const f = R.analyze(txt).filter(x => x.factor === 'distractor');
  assert.ok(f.length >= 1);
  assert.ok(/About \d+%/.test(f[0].why));
});
t('every flag quote matches its offsets', () => {
  const txt = 'can you redo it. also the latter one. btw fix that thing';
  for (const f of R.analyze(txt)) assert.strictEqual(txt.slice(f.start, f.end), f.quote);
});
t('a 50,000-character paste is analyzed fast (under 150 ms)', () => {
  const para = 'The Westgard 1-3s rule rejects a run when one control exceeds three SD. Potluck is Friday and the casserole is back. ';
  const big = para.repeat(Math.ceil(50000 / para.length)) + ' which rule rejects on one control past three SD?';
  const t0 = Date.now(); R.analyze(big); const ms = Date.now() - t0;
  assert.ok(ms < 150, ms + ' ms');
});
t('unrelated text inside one long line (a paste with no line breaks) is still caught', () => {
  const txt = ('Potluck notes: Friday, casserole, folding chairs, napkins. ').repeat(60) + 'Which Westgard rule fires on one control past three SD?';
  assert.ok(R.analyze(txt).some(f => f.factor === 'distractor'));
});
console.log('\n' + pass + ' passed');
