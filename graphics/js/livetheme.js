// Colours of the CONTROL PAGE only (graphics/live.html). Stored in this browser (localStorage) and applied as CSS variables (--lc-*).
// It never touches the overlay pages, the OBS links or /live-config.
const KEY = 'nbia.live.theme';

export const THEME_FIELDS = [
  ['bg', 'Oldal háttere', '--lc-bg'], ['card', 'Panelek / kártyák háttere', '--lc-card'],
  ['btn', 'Gomb (normál)', '--lc-btn'], ['btnHover', 'Gomb (rámutatáskor)', '--lc-btn-hover'], ['btnActive', 'Gomb (kijelölt / lenyomott)', '--lc-btn-active'], ['copy', 'Másolás gombok', '--lc-copy'],
  ['opt', 'Pipa / opció (nincs kipipálva)', '--lc-opt'], ['optOn', 'Pipa / opció (kipipálva)', '--lc-opt-on'], ['toggle', 'Kapcsoló (be)', '--lc-toggle'],
  ['input', 'Beviteli mezők', '--lc-input'], ['select', 'Legördülő listák', '--lc-select'],
  ['text', 'Szöveg színe', '--lc-text'], ['accent', 'Kiemelő szín', '--lc-accent'],
];
export const PRESETS = {
  'Sötét': { bg: '#0b0f15', card: '#141a23', btn: '#3b5bdb', btnHover: '#4c6ef5', btnActive: '#2b44a8', copy: '#3b5bdb', opt: '#0f141c', optOn: '#34d399', toggle: '#34d399', input: '#0d1219', select: '#0d1219', text: '#e8edf4', accent: '#34d399' },
  'Világos': { bg: '#eef1f6', card: '#ffffff', btn: '#2f55d4', btnHover: '#4468e6', btnActive: '#1e3a9e', copy: '#2f55d4', opt: '#f3f5f9', optOn: '#15803d', toggle: '#15803d', input: '#ffffff', select: '#ffffff', text: '#18202b', accent: '#15803d' },
  'Nagy kontraszt': { bg: '#000000', card: '#0a0a0a', btn: '#ffd400', btnHover: '#ffe34d', btnActive: '#ffffff', copy: '#ffd400', opt: '#000000', optOn: '#ffd400', toggle: '#ffd400', input: '#000000', select: '#000000', text: '#ffffff', accent: '#ffd400' },
  'Kék éjszaka': { bg: '#0a1330', card: '#101c44', btn: '#1d9bf0', btnHover: '#4bb0f5', btnActive: '#0f6fb0', copy: '#1d9bf0', opt: '#0b1638', optOn: '#38bdf8', toggle: '#38bdf8', input: '#0a1330', select: '#0a1330', text: '#e6efff', accent: '#38bdf8' },
};
export const DEFAULT_THEME = PRESETS['Sötét'];

export const normHexColor = v => { const m = String(v || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i); if (!m) return null; let h = m[1].toLowerCase(); if (h.length === 3) h = [...h].map(c => c + c).join(''); return '#' + h; };
const rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
/** WCAG contrast ratio of two hex colours (1…21). */
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
/** Black or white, whichever reads better on the colour. */
export const readable = h => (contrast(h, '#000000') >= contrast(h, '#ffffff') ? '#000000' : '#ffffff');

/** Problems of a theme (texts that are hard to read). */
export function themeWarnings(t) {
  const w = [];
  const chk = (a, b, what, min = 4.5) => { const c = contrast(t[a], t[b]); if (c < min) w.push(`${what}: a kontraszt csak ${c.toFixed(1)}:1 (legalább ${min}:1 kellene)`); };
  chk('text', 'bg', 'Szöveg az oldal hátterén'); chk('text', 'card', 'Szöveg a paneleken'); chk('text', 'opt', 'Szöveg a nem kipipált opción');
  chk('text', 'input', 'Szöveg a beviteli mezőben'); chk('text', 'select', 'Szöveg a legördülő listában');
  return w;
}

export function loadTheme() {
  try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && typeof j === 'object') { const t = { ...DEFAULT_THEME }; for (const [k] of THEME_FIELDS) { const h = normHexColor(j[k]); if (h) t[k] = h; } return t; } } catch { /* storage unavailable */ }
  return { ...DEFAULT_THEME };
}
function saveTheme(t, isDefault) { try { if (isDefault) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* storage unavailable */ } }

/** Sets the CSS variables; text colours on buttons / ticked options are chosen automatically so they stay readable. */
export function applyTheme(t, root = document.documentElement) {
  const s = root.style;
  for (const [k, , v] of THEME_FIELDS) s.setProperty(v, t[k]);
  s.setProperty('--lc-btn-text', readable(t.btn)); s.setProperty('--lc-btn-active-text', readable(t.btnActive)); s.setProperty('--lc-copy-text', readable(t.copy));
  s.setProperty('--lc-opt-on-text', readable(t.optOn)); s.setProperty('--lc-accent-text', readable(t.accent));
  s.setProperty('color-scheme', lum(t.bg) > .4 ? 'light' : 'dark');
}

/** The panel "Megjelenés – vezérlőfelület színei": pickers + hex fields, presets, reset, contrast warning. */
export function mountThemePanel(el) {
  let t = loadTheme(); applyTheme(t);
  const isDef = () => THEME_FIELDS.every(([k]) => t[k] === DEFAULT_THEME[k]);
  const warn = () => { const w = themeWarnings(t); el.querySelector('.lc-warn-box').innerHTML = w.map(x => `<div class="lc-warn">⚠ ${x}</div>`).join(''); };
  el.innerHTML = `<small class="hint">Csak ennek a vezérlőoldalnak a színei, csak ebben a böngészőben (nem érinti az OBS-grafikákat, az OBS-linkeket és a szerver megjelenés-beállításait).</small>
    <div class="lc-presets">${Object.keys(PRESETS).map(n => `<button type="button" class="lc-btn ghost" data-preset="${n}">${n}</button>`).join('')}<button type="button" class="lc-btn ghost" id="themeReset">Visszaállítás</button></div>
    <div class="lc-theme">${THEME_FIELDS.map(([k, lab]) => `<div class="row"><span>${lab}</span><input type="color" data-k="${k}" value="${t[k]}" aria-label="${lab}"><input type="text" data-hex="${k}" value="${t[k]}" maxlength="7" aria-label="${lab} (hexa)"></div>`).join('')}</div>
    <div class="lc-warn-box"></div>`;
  const sync = () => { for (const [k] of THEME_FIELDS) { el.querySelector(`[data-k="${k}"]`).value = t[k]; const h = el.querySelector(`[data-hex="${k}"]`); h.value = t[k]; h.classList.remove('bad'); } };
  const set = (patch, preset) => { t = { ...t, ...patch }; applyTheme(t); saveTheme(t, isDef()); if (preset) sync(); warn(); };
  el.addEventListener('input', e => {
    const k = e.target.dataset.k, hx = e.target.dataset.hex;
    if (k) { const h = normHexColor(e.target.value); if (h) { set({ [k]: h }); el.querySelector(`[data-hex="${k}"]`).value = h; } }
    if (hx) { const h = normHexColor(e.target.value); e.target.classList.toggle('bad', !h); if (h) { set({ [hx]: h }); el.querySelector(`[data-k="${hx}"]`).value = h; } }
  });
  el.addEventListener('click', e => {
    const p = e.target.closest('[data-preset]'); if (p) return set({ ...PRESETS[p.dataset.preset] }, true);
    if (e.target.id === 'themeReset') set({ ...DEFAULT_THEME }, true);
  });
  warn();
  return { get: () => t };
}
