const F = window.PromptCoachRules.FACTORS;
const DEFAULT_DRAGON = 'Sparkle-Butt';   // everyone can rename their own dragon in Treasure
// Earlier defaults. Old copies saved these by accident when you pressed Save, so they count as "no name chosen".
const OLD_DRAGON_DEFAULTS = ['Tanzy'];
const chosenDragonName = v => (typeof v === 'string' && v.trim() && v.trim() !== DEFAULT_DRAGON && !OLD_DRAGON_DEFAULTS.includes(v.trim()) ? v.trim() : '');
const O = window.PromptCoachOutcomes;
const G = window.PromptCoachGems;
const DEFAULTS = {
  enabled: true,
  factors: { vague: true, buried: true, bolted: true, distractor: true, scrambled: true, lookalike: true },
  sensitivity: 'normal', modelMode: 'pause', pauseMs: 2000, minModelChars: 40,
  threadChars: 40000, contextTokens: 200000, showMeter: true, newChatPct: 70, fade: true,
  model: 'claude-haiku-5-5', dailyCap: 150, heart: true,
  noiseCap: 3, baselineN: 20, topicCut: 15, autoQuiet: true, autoQuietPct: 60, autoQuietMin: 10, randomQuietPct: 0, sparkles: true, chestOnBar: true, chestSize: 50, dragonName: ''   // '' = the default name; only a name you type is saved
};
const $ = id => document.getElementById(id);
const SIMPLE = ['enabled', 'showMeter', 'fade', 'heart', 'sensitivity', 'modelMode', 'pauseMs', 'model', 'dailyCap',
  'threadChars', 'contextTokens', 'newChatPct', 'noiseCap', 'baselineN', 'topicCut', 'autoQuiet', 'autoQuietPct', 'autoQuietMin', 'randomQuietPct', 'sparkles', 'chestOnBar', 'chestSize', 'dragonName'];
const MODEL_ONLY = { scrambled: true, lookalike: true };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let cfg, profCfg, profiles, log = [];

async function load() {
  const s = await chrome.storage.local.get(['pcSettings', 'pcApiKey', 'pcStats', 'pcUsage', 'pcLog', 'pcProfiles', 'pcTreasure']);

  cfg = Object.assign({}, DEFAULTS, s.pcSettings || {});
  cfg.factors = Object.assign({}, DEFAULTS.factors, (s.pcSettings || {}).factors || {});
  profCfg = s.pcProfiles || {};
  profiles = JSON.parse(JSON.stringify(Object.assign({}, O.DEFAULT_PROFILES, profCfg.profiles || {})));
  log = s.pcLog || [];
  for (const k of SIMPLE) {
    const el = $(k);
    if (el.type === 'checkbox') el.checked = !!cfg[k]; else el.value = cfg[k];
  }
  $('dragonName').placeholder = DEFAULT_DRAGON;
  $('dragonName').value = chosenDragonName(cfg.dragonName) || DEFAULT_DRAGON;   // shows the real name, never blank
  $('apiKey').value = s.pcApiKey || '';
  $('defaultMode').value = profCfg.defaultMode || '';
  const box = $('factors'); box.textContent = '';
  for (const [k, f] of Object.entries(F)) {
    const row = document.createElement('div'); row.className = 'row';
    row.innerHTML = `<label for="f-${k}">${G.gemSvg(f.color, 14)} ${f.label} <span class="note">· ${f.gem}</span>` +
      ` <span class="note">(${f.tier}${MODEL_ONLY[k] ? ', model only' : ''})</span></label><input type="checkbox" id="f-${k}">`;
    box.appendChild(row);
    $('f-' + k).checked = cfg.factors[k] !== false;
  }
  const u = s.pcUsage;
  $('usage').textContent = u ? `Today: ${u.calls} checks, ~${u.inTok.toLocaleString()} input / ${u.outTok.toLocaleString()} output tokens.` : 'No model checks yet today.';
  renderTreasure(s.pcTreasure || { gems: [], chests: [] }, cfg.chestSize || 50);
  renderProfiles();
  renderReportProfiles();
  renderReport();
  showWeekly(s.pcStats);
}

// ---------- treasure ----------
const dragonName = () => (($('dragonName') && $('dragonName').value.trim()) || (cfg && chosenDragonName(cfg.dragonName)) || DEFAULT_DRAGON).slice(0, 30);
// The default name is never saved as if you chose it, so a later default change still reaches you.
const GEM_NAMES = () => Object.assign({ tanzanite: 'Tanzanite (likes)' }, Object.fromEntries(Object.entries(F).map(([k, f]) => [k, f.gem])));
const gemColor = type => type === 'tanzanite' ? G.LIKE.color : (F[type] || {}).color || G.LIKE.color;
function tallyOf(gems) {
  const t = {};
  for (const g of gems) t[g.type] = (t[g.type] || 0) + 1;
  return t;
}
// An original cute dragon (tanzanite, of course) who guards the hoard.
function dragonSvg() {
  const body = '#8a84dc', dark = '#5b5bc8', belly = '#d8d2f6', gold = '#f2c94c', ink = '#2b2240';
  return `<svg class="dragon" width="170" height="140" viewBox="0 0 170 140" aria-label="Your hoard dragon">
  <g class="d-tail"><path d="M100 112 Q150 122 146 92 Q143 76 130 82" fill="none" stroke="${body}" stroke-width="11" stroke-linecap="round"/>
    <path d="M130 82 L122 72 L136 74 Z" fill="${dark}"/></g>
  <path class="d-wing" d="M92 80 Q112 38 136 56 Q124 60 122 68 Q114 63 109 72 Q102 68 98 78 Z" fill="${dark}"/>
  <g class="d-body">
    <ellipse cx="78" cy="102" rx="40" ry="29" fill="${body}"/>
    <ellipse cx="74" cy="108" rx="23" ry="18" fill="${belly}"/>
    <path d="M58 103 Q74 99 90 103 M58 111 Q74 107 90 111" stroke="#b7aeea" stroke-width="1.5" fill="none"/>
    <path d="M86 75 l5 -7 l3 8 M97 80 l6 -6 l2 8 M106 88 l7 -4 l0 8" fill="${dark}" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/>
    <ellipse cx="60" cy="128" rx="9" ry="5" fill="${dark}"/><ellipse cx="96" cy="128" rx="9" ry="5" fill="${dark}"/>
  </g>
  <g class="d-head">
    <path d="M47 34 L51 16 L58 33 Z M66 32 L75 17 L76 35 Z" fill="${gold}" stroke="#c99a1e" stroke-width="1"/>
    <circle cx="58" cy="56" r="27" fill="${body}"/>
    <ellipse cx="42" cy="66" rx="15" ry="11" fill="${belly}"/>
    <circle cx="36" cy="63" r="1.6" fill="${ink}"/><circle cx="43" cy="62" r="1.6" fill="${ink}"/>
    <path d="M38 71 Q44 75 50 70" stroke="${ink}" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <ellipse cx="51" cy="71" rx="4.5" ry="2.6" fill="#f3a0c4" opacity=".7"/>
    <g class="d-eyes"><circle cx="55" cy="50" r="7.5" fill="${ink}"/><circle cx="71" cy="52" r="6.5" fill="${ink}"/>
      <circle cx="57.5" cy="47.5" r="2.4" fill="#fff"/><circle cx="73" cy="50" r="2" fill="#fff"/></g>
  </g>
</svg>`;
}
// A knight's banner on a pole beside the dragon, flying her name above her head. Same soft flat style as she is.
function bannerSvg() {
  return `<svg class="banner" width="200" height="186" aria-hidden="true">
  <rect x="8" y="6" width="5" height="180" rx="2.5" fill="#a0703a"/>
  <g class="b-flag"><path class="b-cloth" d="" fill="#5b5bc8" stroke="#f2c94c" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M18 14 l3 -4 l3 4 l-3 4 Z" fill="#d8d2f6"/>
    <text class="b-name" x="29" y="24.5" font-size="13" fill="#fff" stroke="#3d3590" stroke-width="3" paint-order="stroke"
      stroke-linejoin="round"></text></g>
  <circle cx="10.5" cy="6" r="4.5" fill="#f2c94c" stroke="#c99a1e" stroke-width="1"/>
</svg>`;
}
// Size the cloth to the name: measure the text, then draw a swallowtail flag around it.
function fitBanner() {
  const t = document.querySelector('.banner .b-name'), cloth = document.querySelector('.banner .b-cloth');
  if (!t || !cloth) return;
  t.textContent = dragonName();
  let len = 0;
  try { len = t.getComputedTextLength(); } catch (e) { /* not laid out yet */ }
  if (!len) len = t.textContent.length * 7.5;
  const right = 14 + Math.max(60, Math.min(len + 30, 182));
  cloth.setAttribute('d', `M13 9 H${right} L${right - 9} 20 L${right} 31 H13 Z`);
  t.closest('svg').setAttribute('width', right + 4);
}
// A heap of gold with that chest's gems tumbled over it (a dome, not a pyramid).
// Positions are seeded by the chest's date, so each heap keeps its own shape.
function heapSvg(chest) {
  const w = 104, h = 100, cx = w / 2, base = h - 10;
  let seed = (chest.closedAt || 1) % 2147483647;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = chest.gems.length;
  // Pick a dome height whose rows hold all the gems, then fill it bottom-up.
  const domeRows = R => Array.from({ length: R }, (_, r) => {
    const half = 36 * Math.sqrt(1 - Math.pow(r / R, 2));
    return { y: base - 5 - r * 7.5, half, slots: Math.max(1, Math.round(half * 2 / 9)) };
  });
  let rowsN = 3, rows = domeRows(rowsN);
  while (rows.reduce((s, r) => s + r.slots, 0) < n && rowsN < 14) rows = domeRows(++rowsN);
  let gems = '', gi = 0;
  for (const row of rows) {
    for (let i = 0; i < row.slots && gi < n; i++, gi++) {
      const g = chest.gems[gi];
      const x = cx - row.half + (i + 0.5) * (row.half * 2 / row.slots) + (rnd() - 0.5) * 4;
      const y = row.y + (rnd() - 0.5) * 3;
      const rot = Math.round((rnd() - 0.5) * 50);
      const col = g.type === 'tanzanite' ? G.LIKE.color : (F[g.type] || {}).color || G.LIKE.color;
      const s = (g.size === 2 ? 1.35 : 1) * (0.85 + rnd() * 0.3);
      // same cut as the icon gems: flat table, crown, pointed pavilion, facet lines
      gems += `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${rot}) scale(${(s * 0.42).toFixed(2)}) translate(-12,-12)">` +
        `<polygon points="7,4 17,4 22.5,9.5 12,21.5 1.5,9.5" fill="${col}" stroke="rgba(0,0,0,.35)" stroke-width="1" stroke-linejoin="miter"/>` +
        `<polygon points="7,4 17,4 22.5,9.5 1.5,9.5" fill="rgba(255,255,255,.32)"/>` +
        `<path d="M1.5 9.5 H22.5 M7 4 L9.5 9.5 L12 4 L14.5 9.5 L17 4 M9.5 9.5 L12 21.5 L14.5 9.5" fill="none" stroke="rgba(255,255,255,.6)" stroke-width="0.9"/></g>`;
    }
  }
  const top = base - rowsN * 7.5 - 2;
  let coins = '';
  for (let i = 0; i < 9; i++) {
    const x = 12 + i * 10 + (rnd() - 0.5) * 4;
    coins += `<ellipse cx="${x.toFixed(1)}" cy="${(base + 1 + (rnd() - 0.5) * 3).toFixed(1)}" rx="6" ry="2.8" fill="#f2c94c" stroke="#b8871b" stroke-width=".7"/>`;
  }
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<path d="M6 ${base + 3} C 14 ${top - 6}, ${w - 14} ${top - 6}, ${w - 6} ${base + 3} Z" fill="#e9b949" stroke="#b8871b" stroke-width="1"/>` +
    gems + coins + `</svg>`;
}

function renderTreasure(tr, cap) {
  const all = tr.gems.concat(...tr.chests.map(c => c.gems));
  const names = GEM_NAMES();
  const tally = tallyOf(all);
  const inside = tr.gems.map(g => G.gemSvg(gemColor(g.type), g.size === 2 ? 26 : 17)).join('');
  const legend = Object.keys(names).filter(k => tally[k]).map(k => `${G.gemSvg(gemColor(k), 18)} ${esc(names[k])}: <b>${tally[k]}</b>`).join('<br>');
  const heaps = tr.chests.map((c, i) => {
    const ct = tallyOf(c.gems);
    const tip = `Chest #${i + 1}, filled ${new Date(c.closedAt).toLocaleDateString()}: ` + Object.keys(ct).map(k => `${names[k]} ${ct[k]}`).join(', ');
    return `<div class="heap" title="${esc(tip)}">${heapSvg(c)}<div>#${i + 1}</div></div>`;
  }).join('');
  $('treasure').innerHTML =
    `<div class="chestwrap"><div class="chest"><div class="lid"></div><div class="chestbox">${inside || '<span class="note" style="color:#cfc8e6">Empty for now. Every prompt you send adds a gem, and every like adds a tanzanite.</span>'}</div>` +
    `<div class="note">${tr.gems.length} of ${cap} gems in this chest</div></div>` +
    `<div class="tally">${legend || ''}${all.length ? `<br>All time: <b>${all.length}</b> gems${tr.chests.length ? `, ${tr.chests.length} full chest${tr.chests.length > 1 ? 's' : ''}` : ''}` : ''}</div></div>` +
    `<div class="hoard"><div class="dragonbox" title="Your dragon's name">${bannerSvg()}${dragonSvg()}</div>${heaps || '<div class="note hoardnote">Fill a chest and its gems pile up here for the dragon.</div>'}</div>` +
    `<div class="dragonname">Guarding ${tr.chests.length} ${tr.chests.length === 1 ? 'heap' : 'heaps'} · <a href="#" id="renameDragon">rename</a></div>`;
  fitBanner();
  const rn = document.getElementById('renameDragon');
  if (rn) rn.addEventListener('click', e => { e.preventDefault(); const el = $('dragonName'); el.scrollIntoView({ block: 'center' }); el.focus(); el.select(); });
}
chrome.storage.onChanged.addListener(ch => {
  if (ch.pcTreasure) renderTreasure(ch.pcTreasure.newValue || { gems: [], chests: [] }, Number($('chestSize').value) || 50);
});

// ---------- report ----------
function renderReportProfiles() {
  const sel = $('reportProfile');
  const def = profiles[profCfg.defaultId] ? profCfg.defaultId : 'balanced';
  sel.innerHTML = Object.entries(profiles).map(([id, p]) => `<option value="${esc(id)}"${id === def ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
}
$('reportProfile').addEventListener('change', renderReport);

const pct = x => x == null ? '–' : Math.round(x * 100) + '%';
const num = (x, d = 1) => x == null ? '–' : (Math.round(x * 10 ** d) / 10 ** d).toLocaleString();
function delta(v, unit, dp) {
  if (v == null || !isFinite(v)) return '–';
  const r = Math.round(v * 10 ** (dp || 0)) / 10 ** (dp || 0);
  if (r === 0) return '0' + unit;
  return `<span class="${r > 0 ? 'bad' : 'good'}">${r > 0 ? '+' : ''}${r}${unit}</span>`;
}

// For likes, fewer is worse, so negative shows red.
function likeDelta(v) {
  if (v == null || !isFinite(v)) return '–';
  const r = Math.round(v);
  if (r === 0) return '0 pts';
  return `<span class="${r < 0 ? 'bad' : 'good'}">${r > 0 ? '+' : ''}${r} pts</span>`;
}

function renderReport() {
  const w = (profiles[$('reportProfile').value] || profiles.balanced).weights;
  const a = O.analyze(log, Object.keys(F), w, {
    baselineN: Number($('baselineN').value) || 20, topicCut: (Number($('topicCut').value) || 15) / 100,
    autoQuietPct: Number($('autoQuietPct').value) || 60, autoQuietMin: Number($('autoQuietMin').value) || 10
  });
  if (!a.total) { $('summary').textContent = 'No tracked prompts yet. Send a few prompts on claude.ai with the coach on.'; $('signals').textContent = ''; $('habits').textContent = ''; return; }
  const s = a.all;
  $('summary').innerHTML =
    `<div>${a.total} prompts tracked, ${a.judged} with a reply, follow-up or click.</div>` +
    `<table style="margin-top:6px"><tr><th>Quality</th><th>Efficiency</th><th>Cost (carat)</th><th>The coach</th></tr><tr>` +
    `<td>Liked ${pct(s.like)}<br>Redone ${pct(s.redo)}<br>Disliked ${pct(s.dislike)}<br>Claude had to ask ${pct(s.asked)}<br>Copied ${pct(s.copied)}</td>` +
    `<td>Turns to done: ${num(s.turns)}</td>` +
    `<td>Tokens per send ~${num(s.tokensSent, 0)}<br>Reply ~${num(s.replyTok, 0)} tokens<br>Thread fullness at send ${s.fullness == null ? '–' : Math.round(s.fullness) + '%'}<br>Coach's own model use ${a.coachTok.toLocaleString()} tokens</td>` +
    `<td>Underlines per prompt ${num(a.noise)}</td></tr></table>`;

  const bm = a.byMode;
  const mrow = (label, x) => `<tr><td>${label}</td><td>${x.n}</td><td>${pct(x.like)}</td><td>${pct(x.redo)}</td><td>${num(x.turns)}</td><td>${num(x.cost, 0)}</td></tr>`;
  $('bymode').innerHTML = '<table><tr><th>Prompts</th><th>n</th><th>Liked</th><th>Redone</th><th>Turns to done</th><th>Tokens (send + reply)</th></tr>' +
    mrow('Coached', bm.on) + mrow('Quiet (you chose)', bm.quiet) + mrow('Quiet (random check)', bm['quiet-random']) + '</table>' +
    '<div class="note">Only coached vs <b>random</b> quiet is a fair test, because you choose Quiet for certain kinds of chats. It needs about 20 random-quiet prompts before it means much.</div>';

  let html = '<table><tr><th>Signal</th><th>Status (n)</th><th>Trips</th><th>Δ redo</th><th>Δ liked</th><th>Δ turns</th><th>Δ cost</th><th>Accept / dismiss</th><th>Priority</th></tr>';
  const rows = Object.entries(a.signals).sort((x, y) => y[1].priority - x[1].priority);
  for (const [k, sg] of rows) {
    const has = sg.status !== 'paper';
    html += `<tr><td>${G.gemSvg(F[k].color, 14)} ${esc(F[k].label)}${sg.autoQuiet ? ' <span class="note">(quieted)</span>' : ''}</td>` +
      `<td><span class="st st-${sg.status}">${sg.status}</span> ${sg.n}/${sg.nWithout}</td>` +
      `<td>${pct(sg.tripRate)}</td>` +
      `<td>${has ? delta((sg.with.redo - sg.without.redo) * 100, ' pts') : '–'}</td>` +
      `<td>${has ? likeDelta((sg.with.like - sg.without.like) * 100) : '–'}</td>` +
      `<td>${has ? delta(sg.with.turns - sg.without.turns, '', 1) : '–'}</td>` +
      `<td>${has ? delta(sg.measured.cost * 100, '%') : '–'}</td>` +
      `<td>${sg.coach.shown ? `${sg.coach.acceptPct}% / ${sg.coach.dismissPct}%` : '–'}</td>` +
      `<td>${num(sg.priority, 2)}</td></tr>`;
  }
  $('signals').innerHTML = html + '</table><div class="note">Red = worse with the signal, green = better.</div>';

  const weeks = Object.keys(a.habits.byWeek).sort().slice(-6);
  let hb = '<table><tr><th>Week</th><th>Prompts</th>' + Object.keys(F).map(k => `<th title="${esc(F[k].label)}">${G.gemSvg(F[k].color, 14)}</th>`).join('') + '</tr>';
  for (const wk of weeks) {
    const h = a.habits.byWeek[wk];
    hb += `<tr><td>${wk}</td><td>${h.prompts}</td>` + Object.keys(F).map(k => `<td>${pct(h[k])}</td>`).join('') + '</tr>';
  }
  $('habits').innerHTML = hb + '</table>';
}

function showWeekly(stats) {
  const w = stats && stats.weeks && stats.weeks[O.weekKey(Date.now())];
  if (!w || !w.prompts) { $('weekly').textContent = ''; return; }
  const top = Object.entries(w.byFactor).sort((a, b) => b[1] - a[1])[0];
  if (!top) { $('weekly').textContent = `${w.prompts} prompts this week, none tripped a flag.`; return; }
  const verb = { vague: 'leave a vague reference', buried: 'bury the question', bolted: 'bolt on a second task',
    distractor: 'paste in unrelated text', scrambled: 'scramble the order', lookalike: 'include look-alike content' }[top[0]];
  $('weekly').textContent = `This week: you ${verb} ${Math.round(top[1] / w.prompts * 100)}% of the time (${top[1]} of ${w.prompts}).`;
}

// ---------- profiles ----------
function renderProfiles() {
  const box = $('profiles'); box.textContent = '';
  const def = profiles[profCfg.defaultId] ? profCfg.defaultId : 'balanced';
  for (const [id, p] of Object.entries(profiles)) {
    const d = document.createElement('div'); d.className = 'prof';
    const builtIn = !!O.DEFAULT_PROFILES[id];
    d.innerHTML = `<div class="row"><input type="text" data-k="name" value="${esc(p.name)}">` +
      `<label style="flex:0"><input type="radio" name="defaultProfile" value="${esc(id)}"${id === def ? ' checked' : ''}> default</label>` +
      (builtIn ? '' : `<button data-k="del">Delete</button>`) + `</div><div class="grid">` +
      Object.entries(O.BUCKETS).map(([b, label]) =>
        `<div><div class="note">${esc(label)}: <b data-v="${b}">${p.weights[b]}</b></div>` +
        `<input type="range" min="0" max="1" step="0.1" data-b="${b}" value="${p.weights[b]}" style="width:100%"></div>`).join('') + '</div>';
    d.querySelector('[data-k=name]').addEventListener('input', e => { p.name = e.target.value; });
    d.querySelectorAll('input[type=range]').forEach(r => r.addEventListener('input', e => {
      p.weights[e.target.dataset.b] = Number(e.target.value);
      d.querySelector(`[data-v=${e.target.dataset.b}]`).textContent = e.target.value;
      renderReport();
    }));
    d.querySelector('input[type=radio]').addEventListener('change', () => { profCfg.defaultId = id; });
    const del = d.querySelector('[data-k=del]');
    if (del) {
      let armed = false;
      del.addEventListener('click', () => {
        if (!armed) { armed = true; del.textContent = 'Click again to delete'; setTimeout(() => { armed = false; del.textContent = 'Delete'; }, 4000); return; }
        delete profiles[id];
        if (profCfg.defaultId === id) profCfg.defaultId = 'balanced';
        for (const m of [profCfg.byChat || {}, profCfg.byProject || {}]) for (const k of Object.keys(m)) if (m[k] === id) delete m[k];
        renderProfiles(); renderReportProfiles(); renderReport();
      });
    }
    box.appendChild(d);
  }
}
$('addProfile').addEventListener('click', () => {
  const id = 'p' + Date.now().toString(36);
  profiles[id] = { name: 'New profile', weights: { quality: 0.5, efficiency: 0.5, cost: 0.5 } };
  renderProfiles(); renderReportProfiles();
});

// ---------- save / reset ----------
$('save').addEventListener('click', async () => {
  const out = {};
  for (const k of SIMPLE) {
    const el = $(k);
    out[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value.trim();
  }
  out.dragonName = chosenDragonName(out.dragonName);
  out.factors = {};
  for (const k of Object.keys(F)) out.factors[k] = $('f-' + k).checked;
  const custom = {};
  for (const [id, p] of Object.entries(profiles)) custom[id] = { name: p.name || id, weights: p.weights };
  profCfg.profiles = custom;
  profCfg.defaultMode = $('defaultMode').value || null;
  await chrome.storage.local.set({ pcSettings: out, pcApiKey: $('apiKey').value.trim(), pcProfiles: profCfg });
  $('saved').textContent = 'Saved.';
  setTimeout(() => ($('saved').textContent = ''), 1500);
});

// Second-confirm button, not press-and-hold. Profiles and settings are kept.
let armed = false;
$('resetStats').addEventListener('click', async () => {
  const b = $('resetStats');
  if (!armed) { armed = true; b.textContent = 'Click again: erase all logged prompts and outcomes'; setTimeout(() => { armed = false; b.textContent = 'Reset all logged data'; }, 4000); return; }
  await chrome.storage.local.remove(['pcStats', 'pcLog']); // your treasure is kept
  armed = false; b.textContent = 'Reset all logged data';
  log = []; renderReport(); showWeekly(null);
});

$('title').innerHTML = G.gemSvg(G.LIKE.color, 20) + ' Prompt Carat';
// ---------- backup ----------
// Only these keys go in or out. The API key (pcApiKey) and today's usage counter are never exported or imported.
const BACKUP_KEYS = ['pcTreasure', 'pcLog', 'pcStats', 'pcProfiles', 'pcSettings'];
$('exportBtn').addEventListener('click', async () => {
  const data = await chrome.storage.local.get(BACKUP_KEYS);
  const blob = new Blob([JSON.stringify({ app: 'prompt-carat', version: chrome.runtime.getManifest().version, exportedAt: new Date().toISOString(), data }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `prompt-carat-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
// Imported files are untrusted: rebuild every value from known fields with the right types.
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const clampNum = (v, lo, hi, d) => (typeof v === 'number' && isFinite(v)) ? Math.min(hi, Math.max(lo, v)) : d;
const ENUMS = { sensitivity: ['gentle', 'normal', 'strict'], modelMode: ['pause', 'manual', 'off'] };
function sanitizeSettings(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, d] of Object.entries(DEFAULTS)) {
    const v = raw[k];
    if (k === 'factors') { out.factors = {}; for (const f of Object.keys(F)) out.factors[f] = !(v && v[f] === false); continue; }
    if (typeof d === 'boolean' && typeof v === 'boolean') out[k] = v;
    else if (typeof d === 'number' && typeof v === 'number' && isFinite(v)) out[k] = clampNum(v, 0, 10000000, d);
    else if (typeof d === 'string' && typeof v === 'string') {
      if (ENUMS[k] && !ENUMS[k].includes(v)) continue;
      if (k === 'model' && !/^[a-z0-9.-]{1,60}$/.test(v)) continue;
      out[k] = v.slice(0, 60);
    }
  }
  return out;
}
function sanitizeProfiles(raw) {
  const out = { profiles: {}, byChat: {}, byProject: {} };
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, p] of Object.entries(raw.profiles || {})) {
    if (!ID_RE.test(id) || !p || typeof p !== 'object') continue;
    const w = p.weights || {};
    out.profiles[id] = { name: String(p.name || id).slice(0, 40), weights: { quality: clampNum(w.quality, 0, 1, 0.5), efficiency: clampNum(w.efficiency, 0, 1, 0.5), cost: clampNum(w.cost, 0, 1, 0.5) } };
  }
  for (const m of ['byChat', 'byProject']) for (const [k, v] of Object.entries(raw[m] || {})) if (ID_RE.test(k) && typeof v === 'string' && ID_RE.test(v)) out[m][k] = v;
  if (typeof raw.defaultId === 'string' && ID_RE.test(raw.defaultId)) out.defaultId = raw.defaultId;
  if (['__quiet', '__off'].includes(raw.defaultMode)) out.defaultMode = raw.defaultMode;
  return out;
}
const GEM_TYPES = () => ['tanzanite', ...Object.keys(F)];
function sanitizeGems(list) {
  return (Array.isArray(list) ? list : []).filter(g => g && GEM_TYPES().includes(g.type))
    .map(g => ({ type: g.type, size: g.size === 2 ? 2 : 1, t: clampNum(g.t, 0, 1e15, 0) })).slice(0, 100000);
}
function sanitizeTreasure(raw) {
  if (!raw || typeof raw !== 'object') return { gems: [], chests: [] };
  return { gems: sanitizeGems(raw.gems), chests: (Array.isArray(raw.chests) ? raw.chests : []).filter(c => c && typeof c === 'object')
    .map(c => ({ closedAt: clampNum(c.closedAt, 0, 1e15, 0), gems: sanitizeGems(c.gems) })).slice(0, 5000) };
}
const STR_LIST = v => (Array.isArray(v) ? v : []).filter(x => typeof x === 'string').map(x => x.slice(0, 40)).slice(0, 50);
function sanitizeLog(list) {
  return (Array.isArray(list) ? list : []).filter(r => r && typeof r === 'object').slice(-2000).map(r => {
    const o = {};
    for (const k of ['conv', 'hash', 'profile', 'project', 'mode']) if (typeof r[k] === 'string') o[k] = r[k].slice(0, 64);
    for (const k of ['t', 'len', 'tokensSent', 'fullness', 'coachTok', 'maxShown', 'replyTok']) if (typeof r[k] === 'number' && isFinite(r[k])) o[k] = r[k];
    for (const k of ['factors', 'kw', 'shown', 'accepted', 'dismissed']) if (Array.isArray(r[k])) o[k] = STR_LIST(r[k]);
    if (r.followed === true) o.followed = true;
    if (r.likeGem === true) o.likeGem = true;
    o.outcome = {};
    for (const [k, v] of Object.entries(r.outcome || {})) if (/^[a-z]{1,20}$/.test(k) && typeof v === 'boolean') o.outcome[k] = v;
    const sig = {};
    for (const [k, v] of Object.entries(r.signals || {})) if (Object.keys(F).includes(k) && typeof v === 'number') sig[k] = clampNum(v, 0, 1, 0);
    o.signals = sig;
    return o;
  });
}
function sanitizeStats(raw) {
  const out = { weeks: {}, recent: [] };
  if (!raw || typeof raw !== 'object') return out;
  for (const [wk, w] of Object.entries(raw.weeks || {})) {
    if (!/^\d{4}-W\d{2}$/.test(wk) || !w) continue;
    const bf = {};
    for (const k of Object.keys(F)) if (typeof (w.byFactor || {})[k] === 'number') bf[k] = w.byFactor[k];
    out.weeks[wk] = { prompts: clampNum(w.prompts, 0, 1e9, 0), byFactor: bf };
  }
  out.recent = (Array.isArray(raw.recent) ? raw.recent : []).slice(-30).map(STR_LIST);
  return out;
}

let pendingImport = null;
$('importBtn').addEventListener('click', async () => {
  if (pendingImport) {                        // second click confirms (no press-and-hold)
    await chrome.storage.local.set(pendingImport);
    pendingImport = null;
    $('importBtn').textContent = 'Import backup…';
    $('importMsg').textContent = 'Imported.';
    load();
    return;
  }
  $('importFile').click();
});
$('importFile').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    if (f.size > 20 * 1024 * 1024) throw new Error('file is too big to be a backup');
    const j = JSON.parse(await f.text());
    if (j.app !== 'prompt-carat' || !j.data) throw new Error('not a Prompt Carat backup');
    const d = j.data;
    if (d.pcTreasure && !(Array.isArray(d.pcTreasure.gems) && Array.isArray(d.pcTreasure.chests))) throw new Error('treasure looks damaged');
    if (d.pcLog && !Array.isArray(d.pcLog)) throw new Error('log looks damaged');
    const clean = {};
    if (d.pcTreasure) clean.pcTreasure = sanitizeTreasure(d.pcTreasure);
    if (d.pcLog) clean.pcLog = sanitizeLog(d.pcLog);
    if (d.pcStats) clean.pcStats = sanitizeStats(d.pcStats);
    if (d.pcProfiles) clean.pcProfiles = sanitizeProfiles(d.pcProfiles);
    if (d.pcSettings) clean.pcSettings = sanitizeSettings(d.pcSettings);
    pendingImport = clean;
    const gems = clean.pcTreasure ? clean.pcTreasure.gems.length + clean.pcTreasure.chests.reduce((s, c) => s + c.gems.length, 0) : 0;
    $('importMsg').textContent = `Backup from ${j.exportedAt ? j.exportedAt.slice(0, 10) : 'unknown date'}: ${gems} gems, ${(clean.pcLog || []).length} prompts. This replaces what's here now.`;
    $('importBtn').textContent = 'Click again to replace with this backup';
    setTimeout(() => { if (pendingImport === clean) { pendingImport = null; $('importBtn').textContent = 'Import backup…'; $('importMsg').textContent = ''; } }, 15000);
  } catch (err) {
    $('importMsg').textContent = 'Could not read that file: ' + err.message;
  }
});

$('dragonName').addEventListener('input', () => {
  fitBanner();
});

load();
