// Prompt Coach — outcome engine tests. Run: node tests/outcomes.test.js
const assert = require('assert');
const O = require('../extension/outcomes.js');
let pass = 0;
function t(name, fn) { fn(); pass++; console.log('ok  ' + name); }
const KEYS = ['vague', 'buried', 'bolted', 'distractor', 'scrambled', 'lookalike'];
const W = { quality: 1, efficiency: 1, cost: 1 };
let clock = 1e12;
const rec = (o) => Object.assign({ conv: 'c1', t: clock += 1000, factors: [], kw: ['westg', 'chart', 'level'], outcome: {}, followed: true, tokensSent: 1000, replyTok: 300 }, o);

t('same prompt hashes the same despite formatting', () => {
  assert.strictEqual(O.normHash('Can you redo the Level 1 chart?'), O.normHash('can you redo the level 1 chart'));
});
t('collapsed "Show more" text still matches (first 160 chars)', () => {
  const full = 'notes '.repeat(100);
  assert.strictEqual(O.normHash(full), O.normHash(full.slice(0, 250)));
});
t('redo / thanks / neither follow-ups', () => {
  for (const s of ['no, I meant level 2', 'not quite', 'try again but shorter', 'actually make it a table', 'wait, wrong chart']) assert.strictEqual(O.classifyFollowup(s), 'redo', s);
  for (const s of ['perfect', 'love it, now the next one', 'thanks!', 'exactly what I wanted']) assert.strictEqual(O.classifyFollowup(s), 'thanks', s);
  for (const s of ['ok and the level 2 chart', 'now the grocery bot', 'hmm what about tuesday']) assert.strictEqual(O.classifyFollowup(s), null, s);
});
t('Claude asking to clarify is detected; normal offers are not', () => {
  assert.ok(O.claudeAsked('Happy to. Which chart do you mean — level 1 or level 2?'));
  assert.ok(O.claudeAsked('Before I start, could you confirm the date range?'));
  assert.ok(!O.claudeAsked('Here is the table. Want me to add a chart too?'));
  assert.ok(!O.claudeAsked('Done. The 2-2s rule fired on run 14.'));
});
t('profile resolution: chat beats Project beats default', () => {
  const cfg = { defaultId: 'right', byProject: { P: 'cost' }, byChat: { c1: 'balanced' } };
  assert.strictEqual(O.resolveProfile(cfg, 'c1', 'P').source, 'chat');
  assert.strictEqual(O.resolveProfile(cfg, 'c2', 'P').id, 'cost');
  assert.strictEqual(O.resolveProfile(cfg, 'c2', null).id, 'right');
  assert.strictEqual(O.resolveProfile({}, 'x', null).id, 'balanced');
});
t('modes: Quiet/Off are picked like profiles, chat beats Project beats default', () => {
  const cfg = { byProject: { P: '__off' }, byChat: { c1: '__quiet', c3: 'cost' }, defaultMode: '__quiet' };
  const a = O.resolveProfile(cfg, 'c1', 'P');
  assert.strictEqual(a.mode, 'quiet'); assert.strictEqual(a.source, 'chat'); assert.strictEqual(a.profileId, 'balanced');
  assert.strictEqual(O.resolveProfile(cfg, 'c2', 'P').mode, 'off');
  assert.strictEqual(O.resolveProfile(cfg, 'c3', 'P').mode, 'on');        // a profile in the chat turns it on
  assert.strictEqual(O.resolveProfile(cfg, 'c2', null).mode, 'quiet');    // default mode
  assert.strictEqual(O.resolveProfile({}, 'c2', null).mode, 'on');
});
t('coached vs quiet vs random-quiet are reported separately', () => {
  const log = [rec({ mode: 'on', outcome: { heart: true } }), rec({ mode: 'quiet-random', outcome: { redo: true } }), rec({ mode: 'quiet' })];
  const m = O.analyze(log, KEYS, W).byMode;
  assert.strictEqual(m.on.like, 1); assert.strictEqual(m['quiet-random'].redo, 1); assert.strictEqual(m.quiet.n, 1);
});
t('topics: low key-word overlap starts a new topic; short follow-ups stay', () => {
  const log = [
    rec({ kw: ['westg', 'chart', 'level', 'contro'] }),
    rec({ kw: ['level'] }),                                   // short follow-up: stays
    rec({ kw: ['westg', 'chart', 'level'], outcome: { heart: true } }),
    rec({ kw: ['grocer', 'list', 'trader', 'joe'] })          // new topic
  ];
  const a = O.analyze(log, KEYS, W);
  assert.strictEqual(a.all.turns, (3 + 2 + 1 + 1) / 4);
});
t('signal stays on paper priors until 5 with and 5 without', () => {
  const log = [];
  for (let i = 0; i < 4; i++) log.push(rec({ factors: ['vague'], outcome: { redo: true } }));
  for (let i = 0; i < 6; i++) log.push(rec({}));
  const v = O.analyze(log, KEYS, W).signals.vague;
  assert.strictEqual(v.status, 'paper');
  assert.strictEqual(Math.round(v.effect.quality * 100), 37);
});
t('your data takes over as n grows, and reaches "calibrated" at the baseline', () => {
  const log = [];
  for (let i = 0; i < 20; i++) log.push(rec({ factors: ['bolted'], outcome: { redo: true } })); // bolted hurts YOU a lot
  for (let i = 0; i < 20; i++) log.push(rec({ outcome: { heart: true } }));
  const b = O.analyze(log, KEYS, W).signals.bolted;
  assert.strictEqual(b.status, 'calibrated');
  assert.ok(b.measured.quality === 2, 'redo +1, like -1 → 2');
  assert.ok(b.effect.quality > 1.3, 'blend leans to your data: ' + b.effect.quality);
});
t('sliders change the ranking: cost profile lifts the costly signal', () => {
  const log = [];
  for (let i = 0; i < 10; i++) log.push(rec({ factors: ['distractor'], tokensSent: 9000 }));       // costly, same quality
  for (let i = 0; i < 10; i++) log.push(rec({ factors: ['vague'], outcome: { redo: true } }));      // hurts quality, cheap
  for (let i = 0; i < 10; i++) log.push(rec({}));
  const flags = [{ id: 'a', factor: 'distractor', start: 0, end: 5, score: 1 }, { id: 'b', factor: 'vague', start: 10, end: 12, score: 1 }];
  const quality = O.analyze(log, KEYS, { quality: 1, efficiency: 0, cost: 0 }).signals;
  const costly = O.analyze(log, KEYS, { quality: 0, efficiency: 0, cost: 1 }).signals;
  assert.deepStrictEqual(O.rankFlags(flags, quality, 1).map(f => f.id), ['b']);
  assert.deepStrictEqual(O.rankFlags(flags, costly, 1).map(f => f.id), ['a']);
});
t('noise cap keeps only the top N but never drops the one you are on', () => {
  const sig = { vague: { priority: 0.5 }, buried: { priority: 0.2 }, bolted: { priority: 0.1 } };
  const flags = [{ id: 'v', factor: 'vague', start: 0, score: 1 }, { id: 'u', factor: 'buried', start: 5, score: 1 }, { id: 'b', factor: 'bolted', start: 9, score: 1 }];
  assert.deepStrictEqual(O.rankFlags(flags, sig, 1, 'b').map(f => f.id), ['v', 'b']);
});
t('signals with zero or negative priority are hidden', () => {
  assert.deepStrictEqual(O.rankFlags([{ id: 'x', factor: 'vague', start: 0, score: 1 }], { vague: { priority: 0 } }, 3), []);
});
t('auto-quiet guard trips on a high dismiss rate after enough showings', () => {
  const log = [];
  for (let i = 0; i < 12; i++) log.push(rec({ factors: ['bolted'], shown: ['bolted'], dismissed: i < 9 ? ['bolted'] : [] }));
  const b = O.analyze(log, KEYS, W).signals.bolted;
  assert.strictEqual(b.coach.dismissPct, 75);
  assert.ok(b.autoQuiet);
});
t('untracked records (sent before install) are ignored', () => {
  const a = O.analyze([{ conv: 'c', t: 1, outcome: { heart: true } }], KEYS, W);
  assert.strictEqual(a.total, 0);
});
console.log('\n' + pass + ' passed');
