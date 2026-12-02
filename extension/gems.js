// Prompt Coach — faceted gem icons (inline SVG, no image files).
(function (root) {
  'use strict';
  const LIKE = { name: 'Tanzanite', color: '#5b5bc8' };
  // size in px; filled=false draws an outline gem (used for an un-liked reply)
  // Crisp corners (miter joins) and a flat table so it reads as a cut gem, not a heart.
  function gemSvg(color, size, filled) {
    size = size || 14;
    const outline = filled === false;
    const f = outline ? 'none' : color;
    const facet = outline ? color : 'rgba(255,255,255,.6)';
    return `<svg class="pc-gem" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="vertical-align:-2px;flex:none">` +
      `<polygon points="7,4 17,4 22.5,9.5 12,21.5 1.5,9.5" fill="${f}" stroke="${color}" stroke-width="1.2" stroke-linejoin="miter" stroke-miterlimit="10"/>` +
      (outline ? '' : `<polygon points="7,4 17,4 22.5,9.5 1.5,9.5" fill="rgba(255,255,255,.3)"/>` +
        `<polygon points="9.5,9.5 14.5,9.5 12,21.5" fill="rgba(255,255,255,.18)"/>`) +
      `<path d="M1.5 9.5 H22.5 M7 4 L9.5 9.5 L12 4 L14.5 9.5 L17 4 M9.5 9.5 L12 21.5 L14.5 9.5" fill="none" stroke="${facet}" stroke-width="0.8" stroke-linejoin="miter"/>` +
      `</svg>`;
  }
  // A little treasure chest. open=true shows the lid up.
  function chestSvg(size, open) {
    size = size || 16;
    const lid = open
      ? '<path d="M3 9 L5 3 H19 L21 9 Z" fill="#8a5a2b" stroke="#5b3a1a" stroke-width="1"/>'
      : '<path d="M3 11 Q12 4 21 11 Z" fill="#8a5a2b" stroke="#5b3a1a" stroke-width="1"/>';
    return `<svg class="pc-chest" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="vertical-align:-2px;flex:none">` +
      lid + '<rect x="3" y="11" width="18" height="10" rx="1.5" fill="#a86b33" stroke="#5b3a1a" stroke-width="1"/>' +
      '<rect x="3" y="13" width="18" height="2" fill="#d9a441"/><rect x="10.5" y="12" width="3" height="5" rx="1" fill="#f2c94c" stroke="#8a6d1d" stroke-width=".6"/></svg>';
  }
  const api = { gemSvg, chestSvg, LIKE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PromptCoachGems = api;
})(typeof window !== 'undefined' ? window : globalThis);
