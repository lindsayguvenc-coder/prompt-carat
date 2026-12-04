// Prompt Coach — runs on claude.ai. Draws colored underlines over the text box,
// shows a fix card, keeps a thread-space meter, and asks the model (optional).
//
// HARD STOPS (in code, not trust):
//  1. Never touches Enter. The keydown handler returns on Enter before anything else.
//  2. Never sends. No code here clicks, submits, or looks up the send button.
//  3. Text changes only through applyFix(), which refuses any event that isn't a
//     real (isTrusted) Tab key press or a real click on the Accept button.
//  4. Inserted text never contains a newline (a newline could look like a send).
//  5. Model results are suggestions only; nothing is ever applied automatically.
(() => {
  'use strict';
  if (window.__promptCoachLoaded) return;
  window.__promptCoachLoaded = true;

  const R = window.PromptCoachRules;
  const F = R.FACTORS;
  const G = window.PromptCoachGems;
  const hasExt = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id;

  const DEFAULTS = {
    enabled: true,
    factors: { vague: true, buried: true, bolted: true, distractor: true, scrambled: true, lookalike: true },
    sensitivity: 'normal',     // gentle | normal | strict
    modelMode: 'pause',        // pause | manual | off
    pauseMs: 2000,
    minModelChars: 40,
    threadChars: 40000,        // how much of the thread the model sees per check
    contextTokens: 200000,     // window size used for the space meter
    showMeter: true,
    newChatPct: 70,
    fade: true,                // training wheels: quieter underlines for habits you've dropped
    heart: true,               // private ♡ next to each reply
    noiseCap: 3,               // most underlines shown at once (highest priority first)
    baselineN: 20,             // judged prompts before a signal counts as calibrated
    topicCut: 15,              // % shared key words below which a prompt starts a new topic
    autoQuiet: true,           // quiet a signal you keep dismissing
    autoQuietPct: 60,
    autoQuietMin: 10,
    randomQuietPct: 0,         // % of prompts randomly left uncoached, as a fair comparison (0 = off)
    sparkles: true,            // little sparkle bursts on likes and accepted fixes
    chestOnBar: true,          // small treasure chest with your gem count on the bar
    chestSize: 50              // gems per chest before it closes and goes on the shelf
  };
  let settings = JSON.parse(JSON.stringify(DEFAULTS));

  const state = {
    editor: null, url: location.href,
    ruleFlags: [], modelFlags: [], dismissed: new Set(), active: null,
    thread: { messages: [], source: 'none', chars: 0, images: 0, convId: null, fetchedAt: 0 },
    org: null, modelTimer: null, modelBusy: false, modelStatus: '', lastModelDraft: '',
    newChat: null, lastText: '', lastEnterAt: 0, stats: null,
    profilesCfg: {}, analysis: null, project: null, projectKnown: false, pendingChatProfile: null,
    cycle: freshCycle(),
    barPos: { dx: 0, dy: 0, min: false }, lastBox: null, drag: null
  };
  function freshCycle() { return { shown: new Set(), accepted: new Set(), dismissed: new Set(), maxShown: 0, coachTok: 0, rolled: false, randomQuiet: false }; }

  // ---------- settings ----------
  function loadSettings() {
    if (!hasExt) return Promise.resolve();
    return chrome.storage.local.get(['pcSettings', 'pcStats', 'pcProfiles']).then(s => {
      settings = deepMerge(JSON.parse(JSON.stringify(DEFAULTS)), s.pcSettings || {});
      state.stats = s.pcStats || null;
      state.profilesCfg = s.pcProfiles || {};
      reanalyze();
    });
  }
  function deepMerge(a, b) {
    for (const k of Object.keys(b)) {
      if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = deepMerge(a[k] || {}, b[k]);
      else a[k] = b[k];
    }
    return a;
  }
  if (hasExt) chrome.storage.onChanged.addListener((ch) => {
    if (ch.pcSettings || ch.pcProfiles) { loadSettings().then(refresh); }
  });

  // ---------- editor text model ----------
  const BLOCK = /^(P|LI|PRE|DIV|H[1-6]|BLOCKQUOTE|UL|OL)$/;
  // Only a real chat box counts: on screen and wide enough. Pages without one (Scheduled, settings, search)
  // can still hold a hidden or tiny editor, and the bar must not squash itself to fit that.
  const MIN_BOX_WIDTH = 240;
  function usableEditor(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < MIN_BOX_WIDTH || r.height <= 0) return false;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    }
    return true;
  }
  function findEditor() {
    const cands = [...document.querySelectorAll('[data-testid="chat-input"], div.ProseMirror[contenteditable="true"]')];
    return cands.find(usableEditor) || null;
  }
  function textModel(root) {
    const segs = [];
    let text = '';
    (function walk(node) {
      for (let c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          segs.push({ node: c, start: text.length, end: text.length + c.data.length });
          text += c.data;
        } else if (c.nodeType === 1) {
          if (c.tagName === 'BR') {
            if (!c.classList.contains('ProseMirror-trailingBreak')) text += '\n';
            continue;
          }
          const block = BLOCK.test(c.tagName);
          if (block && text && !text.endsWith('\n')) text += '\n';
          walk(c);
        }
      }
    })(root);
    return { text: text.replace(/\n+$/, ''), segs };
  }
  function pointAt(model, off, preferEnd) {
    for (const s of model.segs) {
      if (off >= s.start && off <= s.end) {
        if (off === s.end && !preferEnd) continue;
        return { node: s.node, offset: off - s.start };
      }
    }
    const last = model.segs[model.segs.length - 1];
    return last ? { node: last.node, offset: last.node.data.length } : null;
  }
  function makeRange(model, start, end) {
    const a = pointAt(model, start, false) || pointAt(model, start, true);
    const b = pointAt(model, end, true);
    if (!a || !b) return null;
    const r = document.createRange();
    try { r.setStart(a.node, a.offset); r.setEnd(b.node, b.offset); } catch (e) { return null; }
    return r;
  }

  // ---------- flags ----------
  function allFlags() {
    const rules = state.ruleFlags.filter(r => !state.modelFlags.some(m =>
      m.factor === r.factor && m.start < r.end && m.end > r.start));
    return rules.concat(state.modelFlags)
      .filter(f => settings.factors[f.factor] !== false && !state.dismissed.has(dismissKey(f)))
      .sort((a, b) => a.start - b.start);
  }
  function dismissKey(f) { return f.factor + '|' + f.quote; }

  // ---------- profiles and ranking ----------
  function currentProfile() {
    const conv = convId();
    const cfg = Object.assign({}, state.profilesCfg);
    if (conv === 'new' && state.pendingChatProfile) cfg.byChat = Object.assign({}, cfg.byChat, { new: state.pendingChatProfile });
    return O.resolveProfile(cfg, conv, state.project);
  }
  function reanalyze() {
    const p = currentProfile();
    state.analysis = O.analyze(state.log || [], Object.keys(F), p.profile.weights, {
      baselineN: settings.baselineN, topicCut: settings.topicCut / 100,
      autoQuietPct: settings.autoQuietPct, autoQuietMin: settings.autoQuietMin
    });
  }
  function quietedByGuard(factor) {
    const sg = state.analysis && state.analysis.signals[factor];
    return !!(settings.autoQuiet && sg && sg.autoQuiet);
  }
  // What actually gets underlined: ranked by your sliders × your data, capped.
  function visibleFlags() {
    if (!state.analysis) reanalyze();
    const cands = allFlags().filter(f => !quietedByGuard(f.factor));
    return O.rankFlags(cands, state.analysis.signals, settings.noiseCap, state.active && state.active.id);
  }
  function relocate(flags, text) {
    const out = [];
    for (const f of flags) {
      if (text.slice(f.start, f.end) === f.quote) { out.push(f); continue; }
      const i = text.indexOf(f.quote);
      if (i >= 0) out.push(Object.assign({}, f, { start: i, end: i + f.quote.length }));
    }
    return out;
  }
  function isQuiet(factor) {
    if (!settings.fade || !state.stats || !state.stats.recent) return false;
    const recent = state.stats.recent;
    if (recent.length < 20) return false;
    return recent.filter(r => r.includes(factor)).length <= 2;
  }

  // ---------- UI ----------
  let layer, card, bar;
  function ensureUI() {
    if (layer && document.body.contains(layer)) return;
    layer = div('pc-layer'); document.body.appendChild(layer);
    card = div('pc-card'); card.hidden = true; document.body.appendChild(card);
    bar = div('pc-bar'); document.body.appendChild(bar);
    card.addEventListener('mousedown', e => e.preventDefault()); // keep caret in the editor
    bar.addEventListener('mousedown', e => { if (e.target.tagName !== 'SELECT') e.preventDefault(); });
    // Move the bar: drag the grip. Double-click the grip to put it back. Position is remembered.
    // Grab it by the grip or any empty spot (not a button or the dropdown). Listened for on the window, first,
    // so a page that stops clicks from reaching its own elements can't stop the drag.
    const grabbable = t => bar.contains(t) && !t.closest('button, select, input, a, .pc-chip');
    window.addEventListener('pointerdown', e => {
      if (!e.isTrusted || e.button !== 0 || !bar || !grabbable(e.target)) return;
      state.drag = { x: e.clientX, y: e.clientY, dx: state.barPos.dx, dy: state.barPos.dy, moved: false };
    }, true);
    // Listen on the window while dragging (no pointer capture, so double-click still reaches the grip).
    window.addEventListener('pointermove', e => {
      if (!state.drag || !e.isTrusted) return;
      const mx = e.clientX - state.drag.x, my = e.clientY - state.drag.y;
      if (!state.drag.moved && Math.abs(mx) + Math.abs(my) < 3) return;
      state.drag.moved = true;
      bar.classList.add('pc-dragging');
      state.barPos.dx = state.drag.dx + mx;
      state.barPos.dy = state.drag.dy + my;
      if (state.lastBox) placeBar(state.lastBox);
    }, true);
    const endDrag = () => {
      if (!state.drag) return;
      const moved = state.drag.moved;
      state.drag = null; bar.classList.remove('pc-dragging');
      if (moved) saveBarPos();
    };
    window.addEventListener('pointerup', endDrag, true);
    window.addEventListener('pointercancel', endDrag, true);
    window.addEventListener('dblclick', e => {
      if (!e.isTrusted || !bar || !grabbable(e.target)) return;
      state.barPos.dx = 0; state.barPos.dy = 0; saveBarPos(); refresh();
    });
    bar.addEventListener('click', e => {
      if (!e.isTrusted) return;
      if (e.target.closest('.pc-min')) { state.barPos.min = true; saveBarPos(); draw(); }
      else if (e.target.closest('.pc-expand')) { state.barPos.min = false; saveBarPos(); draw(); }
    });
  }
  function saveBarPos() {
    if (hasExt) chrome.storage.local.set({ pcBarPos: { dx: Math.round(state.barPos.dx), dy: Math.round(state.barPos.dy), min: !!state.barPos.min } });
  }
  const GRIP = '<span class="pc-grip" title="Drag the bar (here or any empty spot) to move it. Double-click to put it back.">⋮⋮</span>';
  const MIN_BTN = '<button class="pc-min" title="Shrink the bar to a gem">–</button>';
  function div(id, cls) { const d = document.createElement('div'); if (id) d.id = id; if (cls) d.className = cls; return d; }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  function draw() {
    ensureUI();
    layer.textContent = '';
    const ed = state.editor;
    if (!ed || !settings.enabled || !usableEditor(ed)) { card.hidden = true; bar.hidden = true; return; }
    const box = ed.getBoundingClientRect();
    const model = textModel(ed);
    if (!coached()) { state.active = null; card.hidden = true; drawBar(box); return; } // quiet / off: no underlines, no cards
    const vis = visibleFlags();
    for (const f of vis) state.cycle.shown.add(f.factor);
    state.cycle.maxShown = Math.max(state.cycle.maxShown, vis.length);
    for (const f of vis) {
      const r = makeRange(model, f.start, f.end);
      if (!r) continue;
      const quiet = isQuiet(f.factor) && f !== state.active;
      for (const rc of r.getClientRects()) {
        if (rc.bottom < box.top || rc.top > box.bottom || rc.width < 1) continue;
        const u = div(null, 'pc-hl' + (quiet ? ' pc-quiet' : '') + (f.confidence === 'low' ? ' pc-low' : '') +
          (state.active && state.active.id === f.id ? ' pc-active' : ''));
        u.style.cssText = `left:${rc.left}px;top:${rc.top}px;width:${rc.width}px;height:${rc.height}px;--pc:${F[f.factor].color}`;
        layer.appendChild(u);
      }
    }
    drawCard(model);
    drawBar(box);
  }

  function drawCard(model) {
    const f = state.active;
    if (!f) { card.hidden = true; return; }
    const r = makeRange(model, f.start, f.end);
    const rc = r && r.getClientRects()[0];
    if (!rc) { card.hidden = true; return; }
    const meta = F[f.factor];
    const canFix = f.fix && (f.fix.type === 'replace' || f.fix.type === 'move') && f.fix.text;
    let fixHtml;
    if (f.fix.type === 'replace' && f.fix.text) fixHtml = `<div class="pc-fix"><s>${esc(f.quote)}</s> → <b>${esc(f.fix.text)}</b></div>`;
    else if (f.fix.type === 'move') fixHtml = `<div class="pc-fix">Move this sentence to the end.</div>`;
    else fixHtml = `<div class="pc-fix pc-hint">No auto-fix from the quick rules. ${settings.modelMode !== 'off' ? 'The model check can fill this in from the thread.' : 'Rewrite it yourself.'}</div>`;
    card.innerHTML =
      `<div class="pc-head">${G.gemSvg(meta.color, 16)}${esc(f.title || meta.label)}<span class="pc-gemname">${esc(meta.gem.toLowerCase())} inclusion</span>` +
      `<span class="pc-tier pc-tier-${f.tier}">${f.tier}</span><span class="pc-conf">${f.confidence} confidence · ${f.source}</span></div>` +
      `<div class="pc-why">${esc(f.why || '')}${f.pointsTo ? ` <i>(points to: ${esc(f.pointsTo)})</i>` : ''}</div>` +
      fixHtml +
      `<div class="pc-paper">${esc(meta.paper)} Ballpark only; your own numbers come from control-set mode later.</div>` +
      `<div class="pc-actions">${canFix ? '<button class="pc-accept">Accept <kbd>Tab</kbd></button>' : ''}` +
      `<button class="pc-dismiss">Dismiss <kbd>Esc</kbd></button></div>`;
    const acc = card.querySelector('.pc-accept');
    if (acc) acc.addEventListener('click', ev => applyFix(f, ev));
    card.querySelector('.pc-dismiss').addEventListener('click', ev => { if (ev.isTrusted) dismiss(f); });
    card.hidden = false;
    const top = Math.min(rc.bottom + 6, window.innerHeight - card.offsetHeight - 8);
    const above = rc.top - card.offsetHeight - 6;
    card.style.top = (top < rc.bottom ? Math.max(8, above) : top) + 'px';
    card.style.left = Math.max(8, Math.min(rc.left, window.innerWidth - card.offsetWidth - 8)) + 'px';
  }

  function threadTokens() {
    const t = state.thread;
    return R.estTokens(t.chars) + t.images * 1600;
  }
  function drawBar(box) {
    // Don't rebuild the bar while you're choosing in its dropdown (that would close it).
    if ((bar.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') || state.drag) {
      placeBar(box);
      return;
    }
    // Shrunk to a gem: just the grip and a gem with the number of underlines showing.
    if (state.barPos.min) {
      const n = coached() ? visibleFlags().length : 0;
      bar.innerHTML = GRIP + `<button class="pc-expand" title="Open the Prompt Carat bar">${G.gemSvg(G.LIKE.color, 16)}${n ? ' ' + n : ''}</button>`;
      bar.classList.add('pc-mini'); bar.classList.remove('pc-compact');
      placeBar(box);
      return;
    }
    bar.classList.remove('pc-mini');
    const cp = currentProfile();
    const srcLabel = { chat: 'this chat', project: 'Project', default: 'default' }[cp.source];
    const opts = Object.entries(cp.profiles).map(([id, p]) =>
      `<option value="${esc(id)}"${id === cp.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('') +
      '<option disabled>──────────</option>' +
      Object.entries(cp.modes).map(([id, m]) => `<option value="${id}"${id === cp.id ? ' selected' : ''}>${esc(m.name)}</option>`).join('');
    const picker = `<select class="pc-profile" title="Profile or mode (from ${srcLabel}). Picking one here sets it for this chat.">${opts}` +
      (cp.source === 'chat' ? `<option value="__clear">↺ use ${state.project ? 'Project' : 'default'}</option>` : '') + `</select>` +
      `<span class="pc-src">${srcLabel}</span>` +
      (state.project ? `<button class="pc-proj" title="Use this choice for every chat in this Project">use for Project</button>` : '') +
      `<button class="pc-gear" title="Prompt Carat settings">⚙</button>`;
    const chestBtn = settings.chestOnBar && cp.mode !== 'off'
      ? `<button class="pc-chestbtn" title="Your treasure chest: ${state.treasure.gems.length} of ${settings.chestSize} gems${state.treasure.chests.length ? ', ' + state.treasure.chests.length + ' full chests on the shelf' : ''}">${G.chestSvg(16, true)} ${state.treasure.gems.length}</button>` : '';
    let html = GRIP;
    if (!coached()) {
      const label = cp.mode === 'off' ? 'Carat: off (nothing logged)'
        : cp.mode === 'quiet' ? 'Carat: quiet (still learning)'
        : 'Carat: quiet for this prompt (random check)';
      bar.innerHTML = GRIP + `<span class="pc-modechip pc-mode-${cp.mode === 'off' ? 'off' : 'quiet'}">${label}</span>` + chestBtn + picker + MIN_BTN;
      bar.classList.add('pc-compact');
      wireBar(); placeBar(box);
      return;
    }
    bar.classList.remove('pc-compact');
    const flags = visibleFlags();
    const counts = {};
    for (const f of flags) counts[f.factor] = (counts[f.factor] || 0) + 1;
    if (settings.showMeter) {
      const draftTok = R.estTokens(state.lastText.length);
      const pct = Math.min(999, Math.round((threadTokens() + draftTok) / settings.contextTokens * 100));
      const cls = pct >= settings.newChatPct ? 'pc-red' : pct >= 50 ? 'pc-amber' : 'pc-ok';
      const partial = state.thread.source === 'visible-only' ? ' (partial: visible messages only)' : '';
      const tip = `Estimated: ${state.thread.messages.length} messages, ~${threadTokens().toLocaleString()} tokens in thread + ~${draftTok} in your draft, of a ${settings.contextTokens.toLocaleString()}-token window${partial}. Characters ÷ 4, images ~1,600 each. claude.ai may trim old context on its own, so read this as an upper-bound guide.`;
      html += `<span class="pc-meter ${cls}" title="${esc(tip)}">Thread space ~${pct}%${partial ? ' *' : ''}</span>`;
    }
    for (const k of Object.keys(F)) {
      if (!counts[k]) continue;
      html += `<button class="pc-chip" data-f="${k}" title="${esc(F[k].label)} (${esc(F[k].gem)})">${G.gemSvg(F[k].color, 14)}${counts[k]}</button>`;
    }
    if (settings.modelMode !== 'off') {
      html += `<button class="pc-check" title="Ask the model now">${state.modelBusy ? 'checking…' : 'Check'}</button>`;
      if (state.modelStatus) html += `<span class="pc-status">${esc(state.modelStatus)}</span>`;
    }
    html += chestBtn + picker + MIN_BTN;
    const quiet = Object.keys(F).filter(k => quietedByGuard(k) && allFlags().some(f => f.factor === k));
    if (quiet.length) html += `<div class="pc-quietnote">Quieted (you dismiss it a lot): ${quiet.map(k => esc(F[k].label) + ' ' + state.analysis.signals[k].coach.dismissPct + '%').join(', ')}. Change in ⚙.</div>`;
    const nc = newChatAdvice();
    if (nc) html += `<div class="pc-newchat">New chat would help: ${esc(nc)}</div>`;
    bar.innerHTML = html;
    placeBar(box);
    wireBar();
    bar.querySelectorAll('.pc-chip').forEach(b => b.addEventListener('click', ev => {
      if (!ev.isTrusted) return;
      const list = visibleFlags().filter(f => f.factor === b.dataset.f);
      const i = state.active ? list.findIndex(f => f.id === state.active.id) : -1;
      state.active = list[(i + 1) % list.length] || null;
      draw();
    }));
    const chk = bar.querySelector('.pc-check');
    if (chk) chk.addEventListener('click', ev => { if (ev.isTrusted) runModel(true); });
  }
  // The editor is only the typing line; claude.ai draws a bordered box around it (with buttons inside).
  // Find that outer box so the bar sits above it instead of on its top edge.
  function composerBox(ed) {
    const er = ed.getBoundingClientRect();
    let best = er;
    let n = ed.parentElement;
    for (let i = 0; i < 8 && n && n !== document.body; i++, n = n.parentElement) {
      const r = n.getBoundingClientRect(), cs = getComputedStyle(n);
      if (r.width > window.innerWidth * 0.95 || r.height > Math.max(420, er.height + 300)) break; // that's the page, not the box
      const framed = parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== 'none' || cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
      if (framed) best = r;
    }
    return best;
  }
  // Default spot is just above the text box; your drag offset is added on top, kept on screen.
  function placeBar(edBox) {
    const box = state.editor ? composerBox(state.editor) : edBox;
    state.lastBox = edBox;
    bar.hidden = false;
    const auto = bar.classList.contains('pc-mini') || bar.classList.contains('pc-compact');
    bar.style.width = auto ? 'auto' : box.width + 'px';
    const w = bar.offsetWidth, h = bar.offsetHeight;
    const left = box.left + state.barPos.dx;
    const top = Math.max(4, box.top - h - 8) + state.barPos.dy;
    bar.style.left = Math.min(Math.max(4, left), Math.max(4, window.innerWidth - w - 4)) + 'px';
    bar.style.top = Math.min(Math.max(4, top), Math.max(4, window.innerHeight - h - 4)) + 'px';
  }
  // Shared controls: profile/mode picker, "use for Project", settings.
  function wireBar() {
    bar.querySelector('.pc-profile').addEventListener('change', ev => {
      if (!ev.isTrusted) return;               // only your own choice can switch modes
      ev.target.blur();
      setChatProfile(ev.target.value === '__clear' ? null : ev.target.value);
    });
    const pj = bar.querySelector('.pc-proj');
    if (pj) pj.addEventListener('click', ev => { if (ev.isTrusted) setProjectProfile(currentProfile().id); });
    bar.querySelector('.pc-gear').addEventListener('click', ev => {
      if (ev.isTrusted && hasExt) chrome.runtime.sendMessage({ type: 'pc-open-options' });
    });
    const cb = bar.querySelector('.pc-chestbtn');
    if (cb) cb.addEventListener('click', ev => { if (ev.isTrusted && hasExt) chrome.runtime.sendMessage({ type: 'pc-open-options' }); });
  }
  // Coach is fully on for this prompt (not quiet, not off, not a random quiet check).
  function coached() {
    return currentProfile().mode === 'on' && !state.cycle.randomQuiet;
  }
  function coachMode() { return currentProfile().mode; }

  function newChatAdvice() {
    if (state.newChat && state.newChat.suggest) return state.newChat.why;
    const pct = Math.round((threadTokens() + R.estTokens(state.lastText.length)) / settings.contextTokens * 100);
    if (pct >= settings.newChatPct)
      return `the thread is ~${pct}% full, so old context starts competing with what you're asking now (paper: unrelated text cost about -22 to -27 F1).`;
    return '';
  }

  // ---------- sparkles ----------
  // Purely decorative: tiny 4-point stars that twinkle out from a point and fade. Never clickable.
  function sparkle(x, y, color, count) {
    if (!settings.sparkles) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = document.createElement('div');
    box.className = 'pc-sparkles';
    box.style.cssText = `left:${x}px;top:${y}px`;
    const n = count || 9;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + Math.random() * 0.6;
      const dist = 22 + Math.random() * 24;
      const size = 9 + Math.random() * 9;
      const col = i % 3 === 2 ? '#ffffff' : color;
      const s = document.createElement('span');
      s.className = 'pc-sparkle';
      s.style.cssText = `--dx:${Math.cos(a) * dist}px;--dy:${Math.sin(a) * dist}px;--d:${Math.random() * 120}ms;width:${size}px;height:${size}px`;
      s.innerHTML = `<svg viewBox="0 0 20 20" width="100%" height="100%"><path d="M10 0 C11 7 13 9 20 10 C13 11 11 13 10 20 C9 13 7 11 0 10 C7 9 9 7 10 0Z" fill="${col}" stroke="${color}" stroke-width="${col === '#ffffff' ? 1 : 0}"/></svg>`;
      box.appendChild(s);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 1100);
  }
  function sparkleAtCaret(color) {
    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const r = sel.getRangeAt(0).getBoundingClientRect();
    if (r && (r.left || r.top)) sparkle(r.left, r.top + r.height / 2, color, 7);
  }

  // ---------- applying fixes (HARD STOP lives here) ----------
  function applyFix(f, ev) {
    if (!ev || ev.isTrusted !== true) { console.warn('[PromptCarat] blocked: not a real user action'); return false; }
    const okKey = ev.type === 'keydown' && ev.key === 'Tab';
    const okClick = ev.type === 'click';
    if (!okKey && !okClick) return false;
    const ed = state.editor;
    if (!ed || !f.fix) return false;
    let model = textModel(ed);
    let start = f.start, end = f.end;
    if (model.text.slice(start, end) !== f.quote) {
      const i = model.text.indexOf(f.quote);
      if (i < 0) return false;
      start = i; end = i + f.quote.length;
    }
    const clean = s => String(s).replace(/[\r\n]+/g, ' '); // never insert a newline
    ed.focus();
    if (f.fix.type === 'replace' && f.fix.text) {
      select(makeRange(model, start, end));
      document.execCommand('insertText', false, clean(f.fix.text));
    } else if (f.fix.type === 'move') {
      // 1) add the sentence at the very end first, so earlier offsets stay valid
      const endOff = model.text.length;
      select(makeRange(model, endOff, endOff));
      document.execCommand('insertText', false, ' ' + clean(f.quote.trim()));
      // 2) remove it from where it was
      model = textModel(ed);
      select(makeRange(model, start, Math.min(end + 1, model.text.length)));
      document.execCommand('delete');
    } else return false;
    state.cycle.accepted.add(f.factor);
    sparkleAtCaret(F[f.factor].color);
    state.active = null;
    state.modelFlags = state.modelFlags.filter(m => m.id !== f.id);
    onInput();
    return true;
  }
  function select(r) {
    if (!r) return;
    const s = window.getSelection();
    s.removeAllRanges(); s.addRange(r);
  }
  function dismiss(f) {
    state.cycle.dismissed.add(f.factor);
    state.dismissed.add(dismissKey(f));
    state.active = null;
    draw();
  }

  // ---------- keyboard ----------
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Enter') {            // HARD STOP: Enter is never touched
      if (ev.isTrusted && state.editor && state.editor.contains(ev.target)) state.lastEnterAt = Date.now();
      return;
    }
    if (!settings.enabled || !state.active || !state.editor || !state.editor.contains(ev.target)) return;
    if (ev.key === 'Tab' && !ev.shiftKey && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      const f = state.active;
      if (f.fix && (f.fix.type === 'move' || (f.fix.type === 'replace' && f.fix.text))) {
        ev.preventDefault(); ev.stopPropagation();
        applyFix(f, ev);
      }
    } else if (ev.key === 'Escape') {
      ev.preventDefault(); ev.stopPropagation();
      dismiss(state.active);
    }
  }, true);

  // Caret inside a flag → that flag's card shows (keyboard-first, no hovering).
  document.addEventListener('selectionchange', () => {
    const ed = state.editor;
    if (!ed) return;
    const sel = window.getSelection();
    if (!sel.rangeCount || !ed.contains(sel.anchorNode)) return;
    const model = textModel(ed);
    let caret = -1;
    for (const s of model.segs) if (s.node === sel.anchorNode) { caret = s.start + sel.anchorOffset; break; }
    if (caret < 0) return;
    const hit = visibleFlags().find(f => caret >= f.start && caret <= f.end && !isQuiet(f.factor));
    const changed = (hit && hit.id) !== (state.active && state.active.id);
    if (changed) { state.active = hit || null; draw(); }
  });

  // ---------- input loop ----------
  let rafPending = false;
  function onInput(force) {
    const ed = state.editor;
    if (!ed) return;
    const text = textModel(ed).text;
    if (!force && text === state.lastText) return;
    // Random quiet check: roll once per prompt, when a new draft starts.
    if (text && !state.lastText && !state.cycle.rolled) {
      state.cycle.rolled = true;
      state.cycle.randomQuiet = coachMode() === 'on' && Math.random() * 100 < (settings.randomQuietPct || 0);
    }
    // Passive send detection (for weekly stats): box went empty right after your Enter.
    if (!text && state.lastText && Date.now() - state.lastEnterAt < 1500) recordSend(state.lastText);
    state.lastText = text;
    state.ruleFlags = R.analyze(text, {
      threadMessages: state.thread.messages.length,
      sensitivity: settings.sensitivity, factors: settings.factors
    });
    state.modelFlags = relocate(state.modelFlags, text);
    if (state.active) state.active = allFlags().find(f => f.id === state.active.id || dismissKey(f) === dismissKey(state.active)) || null;
    scheduleModel();
    refresh();
  }
  function refresh() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => { rafPending = false; draw(); });
  }

  // ---------- thread ----------
  async function getOrg() {
    if (state.org) return state.org;
    const c = document.cookie.match(/(?:^|;\s*)lastActiveOrg=([0-9a-f-]{36})/);
    if (c) return (state.org = c[1]);
    const r = await fetch('/api/organizations', { credentials: 'include' });
    const j = await r.json();
    return (state.org = j[0].uuid);
  }
  function flatten(m) {
    let text = '', chars = 0, images = 0;
    for (const b of (m.content || [])) {
      if (b.type === 'text') { text += b.text + '\n'; chars += b.text.length; }
      else if (b.type === 'tool_use') { text += `[used tool: ${b.name}]\n`; chars += JSON.stringify(b.input || {}).length; }
      else if (b.type === 'tool_result') { text += '[tool result]\n'; chars += JSON.stringify(b.content || '').length; }
      else if (b.type === 'image') images++;
      // thinking blocks are left out: they aren't carried forward as context
    }
    if (!m.content && m.text) { text = m.text; chars = m.text.length; }
    for (const a of (m.attachments || [])) {
      const ex = a.extracted_content || '';
      chars += ex.length;
      text += `[attachment ${a.file_name || ''}] ${ex.slice(0, 1500)}\n`;
    }
    images += (m.files || []).filter(f => /image/.test(f.file_kind || f.file_type || '')).length;
    return { text: text.trim(), chars, images };
  }
  // Which Project this chat is in, from page/metadata only (never the messages), so Off can be honored first.
  async function resolveProject() {
    if (state.projectKnown) return;
    const p = location.pathname.match(/\/project\/([0-9a-f-]{36})/);       // new chat inside a Project
    const conv = convId();
    let proj = p ? p[1] : null;
    if (!proj && conv !== 'new') {
      const link = document.querySelector('[data-testid="chat-header"] a[href^="/project/"]');
      if (link) proj = (link.getAttribute('href').match(/[0-9a-f-]{36}/) || [])[0] || null;
      if (!proj) {
        try {
          const org = await getOrg();
          const r = await fetch(`/api/organizations/${org}/chat_conversations_v2?limit=50&offset=0&archived=false`, { credentials: 'include' });
          const j = await r.json();
          const c = (j.data || j).find(x => x.uuid === conv);
          proj = c && c.project ? (c.project.uuid || c.project) : null;
        } catch (e) { /* unknown: treated as no Project */ }
      }
    }
    if (proj !== state.project) state.project = proj;
    state.projectKnown = true;
    reanalyze(); refresh();
  }
  async function fetchThread() {
    await resolveProject();
    if (coachMode() === 'off') {               // Off: the thread is never read
      state.thread = { messages: [], source: 'off', chars: 0, images: 0, convId: null, fetchedAt: Date.now() };
      refresh(); return;
    }
    const m = location.pathname.match(/\/chat\/([0-9a-f-]{36})/);
    if (!m) { state.thread = { messages: [], source: 'new', chars: 0, images: 0, convId: null, fetchedAt: Date.now() }; refresh(); return; }
    const convId = m[1];
    try {
      const org = await getOrg();
      const r = await fetch(`/api/organizations/${org}/chat_conversations/${convId}?tree=True&rendering_mode=messages&render_all_tools=true`, { credentials: 'include' });
      if (!r.ok) throw new Error('status ' + r.status);
      const j = await r.json();
      const all = j.chat_messages || [];
      const byId = new Map(all.map(x => [x.uuid, x]));
      const chain = [];
      let cur = byId.get(j.current_leaf_message_uuid);
      while (cur && chain.length <= all.length) { chain.push(cur); cur = byId.get(cur.parent_message_uuid); }
      chain.reverse();
      const list = chain.length ? chain : all.slice().sort((a, b) => a.index - b.index);
      const proj = j.project_uuid || (j.project && j.project.uuid) || null;
      if (proj !== state.project) { state.project = proj; reanalyze(); }
      threadOutcomes(all, list, convId);
      let chars = 0, images = 0;
      const messages = list.map(x => {
        const fl = flatten(x); chars += fl.chars; images += fl.images;
        return { role: x.sender === 'human' ? 'user' : 'assistant', text: fl.text };
      });
      state.thread = { messages, source: 'full', chars, images, convId, fetchedAt: Date.now() };
    } catch (e) {
      // Fallback: only what the page has loaded (it keeps ~16 messages near your scroll position).
      const nodes = document.querySelectorAll('[data-testid="user-message"],[data-testid="assistant-message"]');
      const messages = [...nodes].map(n => ({ role: n.dataset.testid === 'user-message' ? 'user' : 'assistant', text: n.innerText }));
      state.thread = { messages, source: 'visible-only', chars: messages.reduce((n, x) => n + x.text.length, 0), images: 0, convId, fetchedAt: Date.now() };
      console.warn('[PromptCarat] full thread unavailable, using visible messages:', e.message);
    }
    refresh();
  }

  // ---------- model ----------
  function scheduleModel() {
    clearTimeout(state.modelTimer);
    if (settings.modelMode !== 'pause') return;
    state.modelTimer = setTimeout(() => runModel(false), settings.pauseMs);
  }
  function threadForModel() {
    const msgs = state.thread.messages;
    const budget = settings.threadChars;
    const out = [];
    let used = 0;
    const clip = s => s.length > 4000 ? s.slice(0, 2000) + ' […] ' + s.slice(-2000) : s;
    for (let i = msgs.length - 1; i >= 0; i--) {
      const t = clip(msgs[i].text);
      if (used + t.length > budget && out.length) break;
      out.unshift({ n: i + 1, role: msgs[i].role, text: t });
      used += t.length;
    }
    return { items: out, omitted: msgs.length - out.length, total: msgs.length };
  }
  async function runModel(manual) {
    if (!hasExt || settings.modelMode === 'off' || state.modelBusy || !coached() || !state.projectKnown) return;
    const draft = state.lastText;
    if (draft.length < settings.minModelChars) { if (manual) { state.modelStatus = 'draft too short'; refresh(); } return; }
    if (!manual && draft === state.lastModelDraft) return;
    if (Date.now() - state.thread.fetchedAt > 30000) await fetchThread();
    state.modelBusy = true; state.modelStatus = ''; refresh();
    state.lastModelDraft = draft;
    let res;
    try {
      res = await chrome.runtime.sendMessage({ type: 'pc-model', draft, thread: threadForModel(), factors: settings.factors });
    } catch (e) { res = { ok: false, error: e.message }; }
    state.modelBusy = false;
    if (res && res.callTok) state.cycle.coachTok += res.callTok;
    if (!res || !res.ok) { state.modelStatus = (res && res.error) || 'model error'; refresh(); return; }
    const now = state.lastText;
    const flags = [];
    for (const m of res.flags || []) {
      if (!Object.prototype.hasOwnProperty.call(F, m.factor) || typeof m.quote !== 'string' || !m.quote) continue;
      const i = now.indexOf(m.quote);
      if (i < 0) continue;
      flags.push({
        id: 'm:' + m.factor + ':' + i + ':' + m.quote.length, factor: m.factor, start: i, end: i + m.quote.length,
        quote: m.quote, tier: ['big', 'medium', 'small'].includes(m.tier) ? m.tier : F[m.factor].tier,
        confidence: ['low', 'medium', 'high'].includes(m.confidence) ? m.confidence : 'low',
        title: F[m.factor].label, why: m.why || '', pointsTo: m.points_to || '',
        fix: m.fix ? { type: 'replace', text: m.fix } : { type: 'hint', text: '' }, source: 'model'
      });
    }
    state.modelFlags = flags;
    state.newChat = res.newChat || null;
    state.modelStatus = `${flags.length} from model · ${res.usage ? res.usage.calls + ' checks today' : ''}`;
    refresh();
  }

  // ---------- weekly stats ----------
  function weekKey(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
    const y = t.getUTCFullYear(); const wk = Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
    return y + '-W' + String(wk).padStart(2, '0');
  }
  function recordSend(sentText) {
    if (!hasExt) return;
    if (coachMode() === 'off') {               // Off: nothing logged
      state.cycle = freshCycle(); state.dismissed.clear(); state.modelFlags = [];
      return;
    }
    const flagsNow = allFlags();
    const factors = [...new Set(flagsNow.map(f => f.factor))];
    logPrompt(sentText, flagsNow);
    const rg = randomGem(); award(rg.type, rg.big);
    chrome.storage.local.get('pcStats').then(({ pcStats }) => {
      const s = pcStats || { weeks: {}, recent: [] };
      const k = weekKey(new Date());
      const w = s.weeks[k] || (s.weeks[k] = { prompts: 0, byFactor: {} });
      w.prompts++;
      for (const f of factors) w.byFactor[f] = (w.byFactor[f] || 0) + 1;
      s.recent = (s.recent || []).concat([factors]).slice(-30);
      state.stats = s;
      return chrome.storage.local.set({ pcStats: s });
    });
    state.dismissed.clear(); state.modelFlags = []; state.newChat = null; state.lastModelDraft = '';
    state.cycle = freshCycle();
    setTimeout(fetchThread, 4000);   // pick up your new message
    setTimeout(fetchThread, 25000);  // and Claude's reply
  }

  // ---------- outcomes: fewer redos, more likes ----------
  // Each sent prompt is logged with its flags. Likes and redos get attached afterward from:
  //  - your clicks on claude.ai's own Good / Bad / Copy / Retry buttons (noticed, never blocked)
  //  - a private ♡ next to each reply (stays in this browser, not sent anywhere)
  //  - your next message ("perfect" vs "no, I meant…")
  const O = window.PromptCoachOutcomes;
  const convId = () => (location.pathname.match(/\/chat\/([0-9a-f-]{36})/) || [])[1] || 'new';
  let logQueue = Promise.resolve();
  state.log = [];
  function updateLog(fn) {
    if (!hasExt) return;
    // queued so two quick updates never overwrite each other
    logQueue = logQueue.then(() => chrome.storage.local.get('pcLog')).then(({ pcLog }) => {
      const log = pcLog || [];
      fn(log);
      state.log = log.slice(-2000);
      reanalyze(); refresh();
      return chrome.storage.local.set({ pcLog: state.log });
    }).catch(e => console.warn('[PromptCarat] log:', e.message));
  }
  function logPrompt(text, flags) {
    const conv = convId();
    const verdict = O.classifyFollowup(text);
    const factors = [...new Set(flags.map(f => f.factor))];
    const signals = {};
    for (const f of flags) signals[f.factor] = Math.max(signals[f.factor] || 0, f.score == null ? 0.6 : f.score);
    const draftTok = R.estTokens(text.length);
    const c = state.cycle;
    const rec = {
      conv, t: Date.now(), hash: O.normHash(text), kw: O.keywords(text), len: text.length,
      factors, signals, profile: currentProfile().profileId, project: state.project,
      mode: c.randomQuiet ? 'quiet-random' : coachMode(),
      tokensSent: threadTokens() + draftTok,
      fullness: Math.round((threadTokens() + draftTok) / settings.contextTokens * 100),
      coachTok: c.coachTok, shown: [...c.shown], accepted: [...c.accepted], dismissed: [...c.dismissed], maxShown: c.maxShown,
      outcome: {}
    };
    updateLog(log => {
      for (let i = log.length - 1; i >= 0; i--) {
        if (log[i].conv !== conv) continue;
        log[i].followed = true;            // this message is the follow-up to your last prompt here
        if (verdict) log[i].outcome[verdict] = true;
        break;
      }
      log.push(rec);
    });
  }
  // First message in a new chat: the address changes from /new to /chat/… after you send.
  function relabelNew(conv) {
    if (conv === 'new') return;
    if (state.pendingChatProfile) { const p = state.pendingChatProfile; state.pendingChatProfile = null; setChatProfile(p); }
    updateLog(log => { for (const r of log) if (r.conv === 'new' && Date.now() - r.t < 120000) r.conv = conv; });
  }

  // Profile choices: this chat wins, then its Project, then the default.
  function saveProfiles(fn) {
    if (!hasExt) return;
    chrome.storage.local.get('pcProfiles').then(({ pcProfiles }) => {
      const p = pcProfiles || {};
      p.byChat = p.byChat || {}; p.byProject = p.byProject || {};
      fn(p);
      state.profilesCfg = p;
      reanalyze(); refresh();
      return chrome.storage.local.set({ pcProfiles: p });
    });
  }
  function setChatProfile(id) {
    const conv = convId();
    if (conv === 'new') { state.pendingChatProfile = id; reanalyze(); refresh(); return; }
    saveProfiles(p => { if (id) p.byChat[conv] = id; else delete p.byChat[conv]; });
  }
  function setProjectProfile(id) {
    if (!state.project) return;
    saveProfiles(p => { p.byProject[state.project] = id; delete p.byChat[convId()]; });
  }

  // From the full thread: edited-and-resent prompts, Claude asking you to clarify, reply length.
  function humanText(m) {
    return (m.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n') || m.text || '';
  }
  function threadOutcomes(all, chain, conv) {
    const edited = new Set();
    const groups = {};
    for (const m of all) if (m.sender === 'human') (groups[m.parent_message_uuid || 'root'] = groups[m.parent_message_uuid || 'root'] || []).push(m);
    for (const g of Object.values(groups)) {
      if (g.length < 2) continue;
      g.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
      g.slice(0, -1).forEach(m => edited.add(O.normHash(humanText(m))));
    }
    const replies = {};
    for (let i = 0; i < chain.length - 1; i++) {
      if (chain[i].sender !== 'human' || chain[i + 1].sender !== 'assistant') continue;
      const reply = humanText(chain[i + 1]);
      replies[O.normHash(humanText(chain[i]))] = { replyTok: R.estTokens(reply.length), asked: O.claudeAsked(reply) };
    }
    const needs = r => r.conv === conv && ((edited.has(r.hash) && !r.outcome.edited) ||
      (replies[r.hash] && (r.replyTok !== replies[r.hash].replyTok || (replies[r.hash].asked && !r.outcome.asked))));
    if (!(state.log || []).some(needs)) return;
    updateLog(log => {
      for (const r of log) {
        if (r.conv !== conv) continue;
        if (edited.has(r.hash)) r.outcome.edited = true;
        const x = replies[r.hash];
        if (x) { r.replyTok = x.replyTok; if (x.asked) r.outcome.asked = true; }
      }
    });
  }
  function promptTextFor(msgEl) {
    let row = msgEl.closest('[data-testid="transcript-row"]');
    while (row && (row = row.previousElementSibling)) {
      const u = row.querySelector('[data-testid="user-message"]');
      if (u) return u.innerText;
    }
    return null;
  }
  function markReply(msgEl, key, val) {
    if (coachMode() === 'off') return;
    const text = msgEl && promptTextFor(msgEl);
    if (!text) return;
    const conv = convId(), hash = O.normHash(text);
    updateLog(log => {
      for (let i = log.length - 1; i >= 0; i--) {
        if (log[i].conv === conv && log[i].hash === hash) {
          log[i].outcome[key] = val;
          if ((key === 'heart' || key === 'good') && val && !log[i].likeGem) { log[i].likeGem = true; award('tanzanite'); }
          return;
        }
      }
      // prompts sent before Prompt Coach was installed aren't tracked
    });
  }
  // Passive listener: reads your click, never blocks or changes it.
  document.addEventListener('click', ev => {
    if (!ev.isTrusted) return;
    const b = ev.target.closest && ev.target.closest('button');
    const msg = b && b.closest('[data-testid="assistant-message"]');
    if (!msg) return;
    const label = b.getAttribute('aria-label') || '';
    const was = b.getAttribute('aria-pressed') === 'true';
    if (label === 'Good response') markReply(msg, 'good', !was);
    else if (label === 'Bad response') markReply(msg, 'bad', !was);
    else if (label === 'Copy') markReply(msg, 'copied', true);
    else if (label === 'Retry') markReply(msg, 'retry', true);
  }, true);
  function addHearts() {
    if (!settings.heart || coachMode() === 'off') { document.querySelectorAll('.pc-heart').forEach(h => h.remove()); return; }
    document.querySelectorAll('[data-testid="assistant-message"] [data-testid="message-actions"]').forEach(bar => {
      if (bar.querySelector('.pc-heart')) return;
      const msg = bar.closest('[data-testid="assistant-message"]');
      const text = promptTextFor(msg);
      const hash = text && O.normHash(text);
      const rec = hash && state.log.slice().reverse().find(r => r.conv === convId() && r.hash === hash);
      const h = document.createElement('button');
      h.type = 'button'; h.className = 'pc-heart';
      h.title = rec ? 'Prompt Carat: private like, a tanzanite (stays in this browser)' : 'Prompt Carat: this prompt was sent before tracking started';
      const paint = on => { h.setAttribute('aria-pressed', on ? 'true' : 'false'); h.innerHTML = G.gemSvg(G.LIKE.color, 17, on); };
      paint(!!(rec && rec.outcome.heart));
      if (!rec) h.disabled = true;
      h.addEventListener('click', ev => {
        if (!ev.isTrusted) return;
        const on = h.getAttribute('aria-pressed') !== 'true';
        paint(on);
        if (on) { const b = h.getBoundingClientRect(); sparkle(b.left + b.width / 2, b.top + b.height / 2, G.LIKE.color, 10); }
        markReply(msg, 'heart', on);
      });
      bar.appendChild(h);
    });
  }

  // ---------- treasure chest (graded on participation) ----------
  // One gem per prompt you send (coach on or quiet), one tanzanite per liked reply.
  // Gems are never taken away. A full chest closes, goes on the shelf, and a new one opens.
  let treasureQueue = Promise.resolve();
  state.treasure = { gems: [], chests: [] };
  function award(type, big) {
    if (!hasExt) return;
    treasureQueue = treasureQueue.then(() => chrome.storage.local.get('pcTreasure')).then(({ pcTreasure }) => {
      const t = pcTreasure || { gems: [], chests: [] };
      t.gems.push({ type, size: big ? 2 : 1, t: Date.now() });
      const cap = Math.max(5, Number(settings.chestSize) || 50);
      if (t.gems.length >= cap) { t.chests.push({ closedAt: Date.now(), gems: t.gems }); t.gems = []; }
      state.treasure = t;
      return chrome.storage.local.set({ pcTreasure: t });
    }).then(() => {
      refresh();
      setTimeout(() => {
        const ch = bar && bar.querySelector('.pc-chestbtn');
        const color = type === 'tanzanite' ? G.LIKE.color : (F[type] || {}).color || G.LIKE.color;
        if (ch) { const b = ch.getBoundingClientRect(); sparkle(b.left + 10, b.top + b.height / 2, color, 6); }
      }, 60);
    }).catch(e => console.warn('[PromptCarat] treasure:', e.message));
  }
  function randomGem() {
    const keys = Object.keys(F);
    return { type: keys[Math.floor(Math.random() * keys.length)], big: Math.random() < 0.1 };
  }

  // ---------- wiring ----------
  function attach() {
    const ed = state.editor && usableEditor(state.editor) ? state.editor : findEditor();
    if (ed === state.editor) return;
    state.editor = ed;
    if (!ed) { refresh(); return; }
    // Watch the box itself: the page clears it after a send without an input event.
    if (state.observer) state.observer.disconnect();
    state.observer = new MutationObserver(() => onInput(false));
    state.observer.observe(ed, { childList: true, subtree: true, characterData: true });
    ed.addEventListener('input', () => onInput(false));
    onInput(true);
  }
  window.addEventListener('scroll', refresh, true);
  window.addEventListener('resize', refresh);
  setInterval(() => {
    attach();
    addHearts();
    if (location.href !== state.url) {
      state.url = location.href;
      relabelNew(convId());
      state.project = null; state.projectKnown = false;
      state.dismissed.clear(); state.modelFlags = []; state.newChat = null;
      fetchThread();
    }
  }, 800);

  loadSettings()
    .then(() => hasExt ? chrome.storage.local.get(['pcLog', 'pcTreasure', 'pcBarPos']).then(s => {
      state.log = s.pcLog || []; state.treasure = s.pcTreasure || { gems: [], chests: [] };
      if (s.pcBarPos) state.barPos = { dx: Number(s.pcBarPos.dx) || 0, dy: Number(s.pcBarPos.dy) || 0, min: !!s.pcBarPos.min };
    }) : null)
    .then(() => { attach(); fetchThread(); });
  window.__promptCoach = { state, settings: () => settings, applyFix, textModel }; // for debugging only
})();
