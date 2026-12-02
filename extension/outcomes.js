// Prompt Coach — outcome engine (pure functions, no network).
// Every sent prompt is a record. Outcomes attach to it afterward. This file turns the
// records into: outcome rates by bucket, each signal's measured effect, calibration
// status, and a priority under your current slider weights.
(function (root) {
  'use strict';

  const BUCKETS = {
    quality: 'Quality (did the answer work)',
    efficiency: 'Efficiency (how fast to done)',
    cost: 'Cost (carat: tokens)'
  };

  const DEFAULT_PROFILES = {
    balanced: { name: 'Balanced', weights: { quality: 1, efficiency: 1, cost: 1 } },
    right: { name: 'Get it right', weights: { quality: 1, efficiency: 0.5, cost: 0.1 } },
    cost: { name: 'Cost saver', weights: { quality: 0.3, efficiency: 0.5, cost: 1 } }
  };

  // Starting guesses per signal, in bucket units (0.37 = 37 points worse).
  // Quality comes from the paper's ballpark. Efficiency and cost are Claude's guesses.
  // Your own data takes over as n grows (see blend()).
  const PRIOR = {
    vague: { quality: 0.37, efficiency: 0.2, cost: 0 },
    scrambled: { quality: 0.32, efficiency: 0.15, cost: 0 },
    lookalike: { quality: 0.2, efficiency: 0.1, cost: 0 },
    distractor: { quality: 0.25, efficiency: 0.1, cost: 0.3 },
    buried: { quality: 0.15, efficiency: 0.1, cost: 0 },
    bolted: { quality: 0.04, efficiency: 0.1, cost: 0.05 }
  };

  const OPTS = { baselineN: 20, earlyN: 5, topicCut: 0.15, shrinkK: 10, autoQuietPct: 60, autoQuietMin: 10 };

  // ---------- text helpers ----------
  function normHash(text) {
    const s = String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 160); // survives a collapsed "Show more"
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return s.length + ':' + (h >>> 0).toString(36);
  }
  const STOP = new Set(('the and for with that this from have what about your you are was were can could would should will ' +
    'just also like make want need into then than them they there here some more most much many very really please thanks ' +
    'okay lets again still even back now one ones thing things stuff it its').split(' '));
  function shortHash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36).slice(0, 5);
  }
  function keywords(text) {
    const w = (String(text || '').toLowerCase().match(/[a-z][a-z'-]{3,}/g) || []).filter(x => !STOP.has(x));
    // Stored as short hashes, not words: topic overlap still works, but the log never holds your prompt's text.
    return [...new Set(w.map(x => shortHash(x.replace(/(ing|ed|es|s)$/, '').slice(0, 6))))].slice(0, 40);
  }

  // ---------- reading your follow-ups and Claude's replies ----------
  const REDO = /^\s*(no\b|nope|not quite|not what|wrong|that'?s not|thats not|i meant|i said|again\b|try again|redo|still (not|wrong|missing)|you missed|you forgot|actually[,\s]|wait[,\s]|hmm,? no)/i;
  const THANKS = /\b(perfect|love (it|this|that)|loved it|awesome|amazing|exactly|nailed it|this is it|so good|beautiful|thank you|thanks|ty)\b|\byes!/i;
  function classifyFollowup(text) {
    const t = String(text || '');
    if (REDO.test(t)) return 'redo';
    if (THANKS.test(t)) return 'thanks';
    return null;
  }
  // Claude ended its reply by asking you to clarify.
  const CLARIFY = /(which (one|of|version|file|chart|do you)|do you mean|did you mean|clarify|could you (confirm|share|tell me)|can you (confirm|share|tell me)|what (are|were) you referring|which .{0,40} referring)/i;
  function claudeAsked(replyText) {
    const tail = String(replyText || '').trim().slice(-300);
    return /\?\s*$/.test(tail) && CLARIFY.test(tail);
  }

  // ---------- per-record outcomes ----------
  const o = r => r.outcome || {};
  const liked = r => !!(o(r).heart || o(r).good || o(r).thanks);
  const redone = r => !!(o(r).redo || o(r).retry || o(r).edited);
  const disliked = r => !!o(r).bad;
  const asked = r => !!o(r).asked;
  const copied = r => !!o(r).copied;
  const judged = r => !!(r.followed || r.replyTok || Object.values(o(r)).some(Boolean));
  const tracked = r => Array.isArray(r.factors);

  // Split each chat into topics; a topic changes when a prompt shares < topicCut of its
  // key words with the last 3 prompts. Very short prompts ("ok and level 2") stay on topic.
  function addTopicsAndTurns(log, opts) {
    const byConv = {};
    for (const r of log) (byConv[r.conv] = byConv[r.conv] || []).push(r);
    for (const list of Object.values(byConv)) {
      list.sort((a, b) => a.t - b.t);
      let seg = 0;
      const segs = [[]];
      list.forEach((r, i) => {
        if (i > 0) {
          const kw = r.kw || [];
          const prev = new Set(list.slice(Math.max(0, i - 3), i).flatMap(x => x.kw || []));
          const overlap = kw.length ? kw.filter(k => prev.has(k)).length / kw.length : 1;
          if (kw.length >= 3 && overlap < opts.topicCut) { seg++; segs.push([]); }
        }
        r._topic = seg;
        segs[seg].push(r);
      });
      for (const s of segs) {
        s.forEach((r, i) => {
          const j = s.findIndex((x, k) => k >= i && liked(x));
          r._turns = j >= 0 ? j - i + 1 : s.length - i; // turns from this prompt until done
        });
      }
    }
    return log;
  }

  function mean(arr, fn) {
    const v = arr.map(fn).filter(x => typeof x === 'number' && isFinite(x));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  function rate(arr, fn) { return arr.length ? arr.filter(fn).length / arr.length : null; }
  const cost = r => (r.tokensSent || 0) + (r.replyTok || 0);

  // The numbers for one group of records.
  function stats(arr) {
    return {
      n: arr.length,
      like: rate(arr, liked), redo: rate(arr, redone), dislike: rate(arr, disliked),
      asked: rate(arr, asked), copied: rate(arr, copied),
      turns: mean(arr, r => r._turns), tokensSent: mean(arr, r => r.tokensSent),
      replyTok: mean(arr, r => r.replyTok), cost: mean(arr, cost), fullness: mean(arr, r => r.fullness)
    };
  }
  const d = (a, b) => (a == null || b == null) ? 0 : a - b;

  // Measured effect of one signal, per bucket (positive = worse).
  function measured(withS, withoutS, all) {
    const quality = (d(withS.redo, withoutS.redo) + d(withS.dislike, withoutS.dislike) + d(withS.asked, withoutS.asked))
      - (d(withS.like, withoutS.like) + d(withS.copied, withoutS.copied));
    const efficiency = all.turns ? d(withS.turns, withoutS.turns) / all.turns : 0;
    const costE = all.cost ? d(withS.cost, withoutS.cost) / all.cost : 0;
    return { quality, efficiency, cost: costE };
  }
  // Blend: paper/guess while n is small, your data as n grows.
  function blend(prior, meas, n, k) {
    const w = n / (n + k);
    const out = {};
    for (const b of Object.keys(BUCKETS)) out[b] = w * (meas[b] || 0) + (1 - w) * (prior[b] || 0);
    return out;
  }
  function status(n, opts) {
    return n >= opts.baselineN ? 'calibrated' : n >= opts.earlyN ? 'early' : 'paper';
  }

  // Full analysis. weights = current profile's slider weights.
  function analyze(log, factorKeys, weights, opts) {
    opts = Object.assign({}, OPTS, opts || {});
    const recs = addTopicsAndTurns((log || []).filter(tracked).map(r => Object.assign({}, r)), opts);
    const judgedRecs = recs.filter(judged);
    const all = stats(judgedRecs);
    const signals = {};
    for (const f of factorKeys) {
      const w = judgedRecs.filter(r => r.factors.includes(f));
      const wo = judgedRecs.filter(r => !r.factors.includes(f));
      const sw = stats(w), swo = stats(wo);
      const n = (w.length >= opts.earlyN && wo.length >= opts.earlyN) ? w.length : 0;
      const meas = n ? measured(sw, swo, all) : { quality: 0, efficiency: 0, cost: 0 };
      const eff = n ? blend(PRIOR[f] || {}, meas, n, opts.shrinkK) : Object.assign({ quality: 0, efficiency: 0, cost: 0 }, PRIOR[f] || {});
      const priority = Object.keys(BUCKETS).reduce((s, b) => s + (weights[b] || 0) * eff[b], 0);
      // the coach itself
      const shown = recs.filter(r => (r.shown || []).includes(f));
      const acc = shown.filter(r => (r.accepted || []).includes(f)).length;
      const dis = shown.filter(r => (r.dismissed || []).includes(f)).length;
      const ign = shown.filter(r => r.factors.includes(f) && !(r.accepted || []).includes(f) && !(r.dismissed || []).includes(f)).length;
      const dismissPct = shown.length ? Math.round(dis / shown.length * 100) : null;
      signals[f] = {
        n: w.length, nWithout: wo.length, status: status(n, opts),
        with: sw, without: swo, measured: meas, effect: eff, priority,
        tripRate: recs.length ? recs.filter(r => r.factors.includes(f)).length / recs.length : 0,
        coach: { shown: shown.length, acceptPct: shown.length ? Math.round(acc / shown.length * 100) : null, dismissPct,
          ignoredPct: shown.length ? Math.round(ign / shown.length * 100) : null },
        autoQuiet: shown.length >= opts.autoQuietMin && dismissPct != null && dismissPct > opts.autoQuietPct
      };
    }
    return {
      total: recs.length, judged: judgedRecs.length, all,
      coachTok: recs.reduce((s, r) => s + (r.coachTok || 0), 0),
      noise: mean(recs, r => r.maxShown || 0),
      habits: habits(recs, factorKeys),
      // Coached vs quiet. Only "quiet-random" vs "on" is a fair comparison.
      byMode: {
        on: stats(judgedRecs.filter(r => (r.mode || 'on') === 'on')),
        quiet: stats(judgedRecs.filter(r => r.mode === 'quiet')),
        'quiet-random': stats(judgedRecs.filter(r => r.mode === 'quiet-random'))
      },
      signals
    };
  }

  // How often each signal trips, per ISO week and per profile.
  function weekKey(t) {
    const d0 = new Date(t);
    const x = new Date(Date.UTC(d0.getFullYear(), d0.getMonth(), d0.getDate()));
    const day = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - day);
    const y = x.getUTCFullYear();
    return y + '-W' + String(Math.ceil(((x - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7)).padStart(2, '0');
  }
  function habits(recs, factorKeys) {
    const group = key => {
      const g = {};
      for (const r of recs) { const k = key(r); (g[k] = g[k] || []).push(r); }
      const out = {};
      for (const [k, arr] of Object.entries(g)) {
        out[k] = { prompts: arr.length };
        for (const f of factorKeys) out[k][f] = arr.filter(r => r.factors.includes(f)).length / arr.length;
      }
      return out;
    };
    return { byWeek: group(r => weekKey(r.t)), byProfile: group(r => r.profile || 'balanced') };
  }

  // Rank live flags: priority of its signal × how strong this instance is. Keep the top `cap`.
  function rankFlags(flags, signals, cap, keepId) {
    const scored = flags.map(f => ({ f, p: ((signals[f.factor] || {}).priority || 0) * (f.score == null ? 0.6 : f.score) }));
    const keep = scored.filter(x => x.p > 0).sort((a, b) => b.p - a.p);
    const top = keep.slice(0, cap).map(x => x.f);
    if (keepId) { const k = flags.find(f => f.id === keepId); if (k && !top.includes(k)) top.push(k); }
    return top.sort((a, b) => a.start - b.start);
  }

  // Two kinds of off, chosen the same way as a profile.
  const MODES = {
    __quiet: { name: 'Quiet (still learning)', mode: 'quiet' },
    __off: { name: 'Off (nothing logged)', mode: 'off' }
  };
  // What applies: this chat's choice, else its Project's, else the defaults.
  // A choice is either a profile (coach on with those sliders) or a mode (quiet / off).
  function resolveProfile(cfg, conv, project) {
    const profiles = Object.assign({}, DEFAULT_PROFILES, cfg.profiles || {});
    const valid = id => !!(id && (profiles[id] || MODES[id]));
    let pick = null, source = 'default';
    if (conv && cfg.byChat && valid(cfg.byChat[conv])) { pick = cfg.byChat[conv]; source = 'chat'; }
    else if (project && cfg.byProject && valid(cfg.byProject[project])) { pick = cfg.byProject[project]; source = 'project'; }
    else if (MODES[cfg.defaultMode]) pick = cfg.defaultMode;
    const mode = pick && MODES[pick] ? MODES[pick].mode : 'on';
    const profileId = pick && profiles[pick] ? pick : (profiles[cfg.defaultId] ? cfg.defaultId : 'balanced');
    return { id: pick || profileId, profileId, mode, source, profile: profiles[profileId], profiles, modes: MODES };
  }

  const api = {
    BUCKETS, DEFAULT_PROFILES, MODES, PRIOR, OPTS, normHash, keywords, classifyFollowup, claudeAsked,
    liked, redone, judged, analyze, rankFlags, resolveProfile, weekKey
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PromptCoachOutcomes = api;
})(typeof window !== 'undefined' ? window : globalThis);
