// Youth graphics: template geometry (1920 × 1080, transparent). Same look as the NB I/A graphics (owner 2026-12-27: "we go with the NB I/A version of backgrounds"):
// the court panel with an outline, League Gothic only; the outline colour is the competition's colour. Pure data, no DOM.
const W = 1920, H = 1080, WHITE = '#fefefe';
const ol = (size, color, distance = 0) => ({ size, color, dx: -distance, dy: 0 });
const BLACK = ol(4, '#000000', 1);

/** The court panel (frame + outline) – the same `framed` element every NB I/A graphic uses; `color` = the competition's colour. */
export function panelEl(color, x, y, w, h) {
  return { id: 'panel', type: 'framed', label: 'Panel (háttér + szegély)', group: 'Panel', box: [x + w / 2, y + h / 2, w, h], texture: '../assets/court/court.png',
    stroke: color, sw: 6, r: 28, useBase: true, opacity: 0.965, fixedFrame: true, lockAspect: false };
}
const text = (id, label, group, o) => ({ id, type: 'text', adjust: true, label, group, color: WHITE, outline: BLACK, align: 'center', tracking: 10, caps: true, maxWidth: 1400, minScale: 0.5, ...o });
const logo = (id, label, group, box) => ({ id, type: 'image', label, group, box, fit: 'contain', logoOutline: true });

/** Intro of one game: competition title, the round line, venue, both crests and names, under each the whole-season record and the place it qualified from. */
export function introTemplate(color) {
  const side = (s, cx) => [
    logo(`${s}.logo`, s === 'home' ? 'Hazai logó' : 'Vendég logó', s === 'home' ? 'Hazai' : 'Vendég', [cx, 530, 360, 280]),
    text(`${s}.name`, s === 'home' ? 'Hazai csapatnév' : 'Vendég csapatnév', s === 'home' ? 'Hazai' : 'Vendég', { x: cx, y: 775, size: 84, tracking: 10, maxWidth: 700, lineHeight: 78, wrap: { maxLines: 2, anchor: 'middle' } }),
    text(`${s}.record`, 'Egész szezon mérlege', s === 'home' ? 'Hazai' : 'Vendég', { x: cx, y: 880, size: 56, tracking: 10, maxWidth: 640 }),
    text(`${s}.rank`, 'Honnan jutott be', s === 'home' ? 'Hazai' : 'Vendég', { x: cx, y: 950, size: 52, tracking: 0, color: '#f4c542', maxWidth: 640 }),
  ];
  return {
    id: 'intro-youth', type: 'intro', label: 'Intro (mérkőzés felvezető)', width: W, height: H, background: null,
    elements: [
      panelEl(color, 130, 70, 1660, 940),
      text('title1', 'Verseny neve', 'Cím', { x: 960, y: 168, size: 84, tracking: 20 }),
      text('title2', 'Korosztály, évad', 'Cím', { x: 960, y: 238, size: 56, tracking: 20 }),
      text('round', 'Forduló, nap, időpont', 'Mérkőzés', { x: 960, y: 322, size: 66, tracking: 10, font: 'italic' }),
      text('venue', 'Helyszín', 'Mérkőzés', { x: 960, y: 392, size: 46, tracking: -10, maxWidth: 1200 }),
      text('vs', 'Középső felirat', 'Mérkőzés', { x: 960, y: 560, size: 110, tracking: 10, maxWidth: 200 }),
      ...side('home', 540), ...side('away', 1380),
    ],
  };
}

/** "Következik": the phase of the final tournament, the time and both crests. */
export function nextTemplate(color) {
  return {
    id: 'next-youth', type: 'nextmatch', label: 'Következik', width: W, height: H, background: null,
    elements: [
      panelEl(color, 330, 330, 1260, 420),
      text('title', 'Felirat', 'Cím', { x: 960, y: 450, size: 120, tracking: 20 }),
      text('phase', 'A mérkőzés fázisa', 'Mérkőzés', { x: 960, y: 530, size: 74, tracking: 10, color: '#f4c542', font: 'italic', maxWidth: 560 }),
      text('time', 'Időpont', 'Mérkőzés', { x: 960, y: 650, size: 96, tracking: 10, maxWidth: 400 }),
      logo('home.logo', 'Hazai logó', 'Hazai', [530, 540, 230, 230]),
      logo('away.logo', 'Vendég logó', 'Vendég', [1390, 540, 230, 230]),
    ],
  };
}

export const YOUTH_TEMPLATES = { intro: introTemplate, next: nextTemplate };
