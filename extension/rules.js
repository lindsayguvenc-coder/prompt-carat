// Prompt Coach — local rules engine (no network, no model, no cost).
// Based on the five extraneous-load factors in Gupta, Liu, Zou,
// "Extraneous Cognitive Load in Large Language Models" (arXiv 2611.33197).
//
// STYLE RULE: fast, associative writing is fine. Nothing here flags lowercase,
// fragments, missing punctuation, ellipses, or topic jumps. Only real ambiguity.
(function (root) {
  'use strict';

  // Paper numbers are from open models on synthetic tasks: ballpark only.
  // They are tiers here, never added together (the paper didn't test combos).
  const FACTORS = {
    vague: {
      label: 'Vague reference', gem: 'Amethyst', color: '#9b4fd1', tier: 'big',
      paper: 'Biggest hit in the paper: about -37 pts on the multi-step context task (91% to 54%).'
    },
    buried: {
      label: 'Buried question', gem: 'Citrine', color: '#e3a21a', tier: 'medium',
      paper: 'Not tested directly in the paper; its closest result is shuffled order (up to about -34 pts). Putting the ask last is the cheap fix.'
    },
    bolted: {
      label: 'Second task bolted on', gem: 'Emerald', color: '#119a6a', tier: 'small',
      paper: 'Small in the paper: about 0 to -7 pts.'
    },
    distractor: {
      label: 'Unrelated text', gem: 'Sapphire', color: '#1f55c0', tier: 'big',
      paper: 'Piles of irrelevant text: about -22 to -27 F1 on real contracts and research papers.'
    },
    scrambled: {
      label: 'Scrambled order', gem: 'Ruby', color: '#c8193f', tier: 'big',
      paper: 'Up to about -34 math, -31 analogy in the paper when fully shuffled.'
    },
    lookalike: {
      label: 'Look-alike content', gem: 'Pink tourmaline', color: '#e0479a', tier: 'medium',
      paper: 'About -31 analogy, -8 math in the paper.'
    }
  };

  const STOP = new Set(('a an the and or but so if then than to of in on at by for with from up down out over ' +
    'is are was were be been being am do does did done have has had having can could would should will shall may might must ' +
    'i me my mine we us our you your he him his she her they them their it its this that these those there here ' +
    'what which who whom whose when where why how not no yes just also too very really maybe ok okay lets let ' +
    'like want need make made get got go going some any all more most much many other another one ones thing things stuff ' +
    'about into onto than then now again still even back way please pls thanks thank hey hi oh well yeah yep nope').split(/\s+/));

  // Phrases that only make sense if the reader knows what they point to.
  const ALWAYS = [
    'the latter', 'the former', 'the other one', 'the other thing', 'the other version',
    'the first one', 'the second one', 'the last one', 'that one', 'this one', 'those ones',
    'that thing', 'this thing', 'the thing', 'that stuff', 'same as before', 'like before',
    'like last time', 'what we said', 'what we discussed', 'what you said', 'as above',
    'the above', 'mentioned earlier', 'from earlier', 'from before', 'the one we', 'the one you',
    'the old one', 'the new one', 'the same thing', 'do it again', 'that again', 'the usual'
  ];
  const ALWAYS_RE = new RegExp('\\b(' + ALWAYS.map(p => p.replace(/ /g, '\\s+')).join('|') + ')\\b', 'gi');
  const BARE_RE = /\b(it|that|this|those|these|them|they)\b/gi;
  const DETERMINERS = new Set(['this', 'that', 'these', 'those']);
  const GENERIC_NOUNS = new Set(['thing', 'things', 'one', 'ones', 'stuff', 'idea', 'ideas', 'part', 'parts',
    'version', 'versions', 'file', 'files', 'doc', 'piece', 'way', 'bit', 'section', 'item', 'list']);
  // "that" as a conjunction ("so that we", "said that the") isn't a reference.
  const AFTER_CONJ_THAT = new Set(['i', 'we', 'you', 'he', 'she', 'they', 'it', 'the', 'a', 'an', 'my', 'our',
    'your', 'there', 'this', 'is', 'was', 'are', 'its']);

  const ASK_START = /^(can|could|would|will) you\b|^(please|pls)\b|^(help me|what|how|why|which|where|when|who|should|is there|are there|make|write|draft|give me|tell me|find|fix|build|explain|summari[sz]e|compare|check|list|show me|pick|choose|rewrite|edit|turn|add|plan)\b/i;
  const BOLT_START = /^(also|oh and|oh,? also|and also|btw|by the way|another thing|separately|unrelated|side note|p\.?s\.?)\b/i;

  function words(s) {
    return (s.toLowerCase().match(/[a-z][a-z'-]*/g) || []);
  }
  function contentWords(s) {
    return words(s).filter(w => w.length >= 4 && !STOP.has(w));
  }
  function stem(w) { return w.replace(/(ing|ed|es|s)$/, '').slice(0, 6); }
  function estTokens(chars) { return Math.ceil(chars / 4); }

  // Split into segments (sentences or lines) with positions.
  function splitSegments(text) {
    const out = [];
    const re = /[^.?!\n]+[.?!]*/g;
    let m;
    while ((m = re.exec(text))) {
      const raw = m[0];
      const lead = raw.length - raw.replace(/^\s+/, '').length;
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const start = m.index + lead;
      out.push({ start, end: start + trimmed.length, text: trimmed });
    }
    return out;
  }
  function isAsk(seg) {
    return /\?\s*$/.test(seg) || ASK_START.test(seg.trim());
  }

  function mkFlag(factor, start, end, text, extra) {
    const f = FACTORS[factor];
    return Object.assign({
      id: factor + ':' + start + ':' + end,
      factor, start, end,
      quote: text.slice(start, end),
      tier: f.tier,
      confidence: 'low',
      title: f.label,
      why: '',
      fix: { type: 'hint', text: '' },
      source: 'rules'
    }, extra || {});
  }

  function vagueFlags(text, ctx, sens) {
    const flags = [];
    const conf = (ctx.threadMessages || 0) > 10 ? 'medium' : 'low';
    const far = (ctx.threadMessages || 0) > 10 ? ' In a long thread, it may point many messages back.' : '';
    const taken = [];
    let m;
    ALWAYS_RE.lastIndex = 0;
    while ((m = ALWAYS_RE.exec(text))) {
      taken.push([m.index, m.index + m[0].length]);
      flags.push(mkFlag('vague', m.index, m.index + m[0].length, text, {
        confidence: conf, score: 0.8,
        why: 'Which one? Name it.' + far,
      }));
    }
    if (sens === 'gentle') return flags;
    const anchorNeed = sens === 'strict' ? 4 : 2;
    const maxPos = sens === 'strict' ? 160 : 60;
    BARE_RE.lastIndex = 0;
    while ((m = BARE_RE.exec(text))) {
      const s = m.index, e = s + m[0].length;
      if (taken.some(([a, b]) => s < b && e > a)) continue;
      const w = m[0].toLowerCase();
      const after = (text.slice(e).match(/^\s+([A-Za-z']+)/) || [])[1];
      const next = after ? after.toLowerCase() : '';
      if (w === 'that' && AFTER_CONJ_THAT.has(next)) continue;
      if (DETERMINERS.has(w) && next && !GENERIC_NOUNS.has(next) && !STOP.has(next) && next.length >= 3) continue;
      // Only flag when nothing before it in this prompt could be what it points to.
      if (s > maxPos) continue;
      if (contentWords(text.slice(0, s)).length >= anchorNeed) continue;
      flags.push(mkFlag('vague', s, e, text, {
        confidence: conf, score: 0.6,
        why: '"' + m[0] + '" has nothing before it to point to in this message.' + far,
      }));
    }
    return flags;
  }

  function buriedFlags(text, sens) {
    const minLen = sens === 'strict' ? 300 : sens === 'gentle' ? 900 : 500;
    if (text.length < minLen) return [];
    const segs = splitSegments(text);
    const asks = segs.filter(s => isAsk(s.text));
    if (!asks.length) return [];
    const last = asks[asks.length - 1];
    const tail = text.slice(last.end).trim().length;
    if (tail < 300 || tail < 0.4 * text.length) return [];
    return [mkFlag('buried', last.start, last.end, text, {
      score: Math.min(1, tail / text.length + 0.2),
      why: 'Your ask sits above ' + tail + ' characters of other text. Ask last.',
      fix: { type: 'move', text: last.text }
    })];
  }

  function boltedFlags(text) {
    const segs = splitSegments(text);
    const flags = [];
    let sawAsk = false;
    for (const s of segs) {
      if (sawAsk && BOLT_START.test(s.text)) {
        const lead = (s.text.match(BOLT_START) || [''])[0];
        flags.push(mkFlag('bolted', s.start, s.start + lead.length, text, {
          score: 0.5,
          why: 'A second task in the same message. Send it on its own after this one.'
        }));
      }
      if (isAsk(s.text)) sawAsk = true;
    }
    return flags;
  }

  function distractorFlags(text) {
    if (text.length < 1500) return [];
    const segs = splitSegments(text);
    const asks = segs.filter(s => isAsk(s.text));
    const askText = asks.length ? asks.map(a => a.text).join(' ') : text.slice(-300);
    const keys = new Set(contentWords(askText).map(stem));
    if (keys.size < 2) return [];
    // Chunks: each line, but a very long single line (a paste with no line breaks) is cut into ~300-char runs of sentences.
    const chunks = [];
    const re = /[^\n]+/g;
    let m;
    while ((m = re.exec(text))) {
      if (m[0].length <= 600) { chunks.push({ start: m.index, end: m.index + m[0].length }); continue; }
      let cs = m.index;
      for (const s of splitSegments(m[0])) {
        const sEnd = m.index + s.end;
        if (sEnd - cs >= 300) { chunks.push({ start: cs, end: sEnd }); cs = sEnd; }
      }
      if (m.index + m[0].length - cs > 0) chunks.push({ start: cs, end: m.index + m[0].length });
    }
    const paras = [];
    for (const c of chunks) {
      const p = text.slice(c.start, c.end);
      if (p.trim().length < 80) continue;
      // leave out the ask itself
      const ask = asks.find(a => a.start >= c.start && a.end <= c.end);
      const body = ask ? (text.slice(c.start, ask.start) + text.slice(ask.end, c.end)) : p;
      if (body.trim().length < 80) continue;
      const hit = contentWords(body).some(w => keys.has(stem(w)));
      paras.push({ start: c.start, end: c.end, len: body.length, hit });
    }
    const total = paras.reduce((n, p) => n + p.len, 0);
    if (!total) return [];
    const unrelated = paras.filter(p => !p.hit);
    const share = unrelated.reduce((n, p) => n + p.len, 0) / total;
    if (share < 0.3) return [];
    const pct = Math.round(share * 100);
    return unrelated.sort((a, b) => b.len - a.len).slice(0, 3).map(p =>
      mkFlag('distractor', p.start, Math.min(p.end, p.start + 120), text, {
        tier: share >= 0.5 ? 'big' : 'medium', score: share, share,
        why: 'About ' + pct + '% of the pasted text shares no words with your ask. Cut what you don\'t need.'
      }));
  }

  // ctx: { threadMessages, sensitivity: 'gentle'|'normal'|'strict', factors: {vague:true,...} }
  function analyze(text, ctx) {
    ctx = ctx || {};
    const sens = ctx.sensitivity || 'normal';
    const on = Object.assign({ vague: true, buried: true, bolted: true, distractor: true }, ctx.factors || {});
    let flags = [];
    if (on.vague) flags = flags.concat(vagueFlags(text, ctx, sens));
    if (on.buried) flags = flags.concat(buriedFlags(text, sens));
    if (on.bolted) flags = flags.concat(boltedFlags(text));
    if (on.distractor) flags = flags.concat(distractorFlags(text));
    return flags.sort((a, b) => a.start - b.start);
  }

  const api = { FACTORS, analyze, splitSegments, isAsk, estTokens, contentWords };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PromptCoachRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
