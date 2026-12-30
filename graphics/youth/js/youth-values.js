// Youth graphics: turns one picked game of a collected competition into the values of a template (pure, no DOM).
import { seasonRecord, qualifiedFrom, qualifiedLabel } from './youth-data.js';

const field = (text, source, extra = {}) => (text == null || text === '' ? { text: '', missing: true, source, ...extra } : { text: String(text), source, ...extra });
const DAYS = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'];
const fmtDate = iso => { if (!iso) return null; const [y, m, d] = iso.split('-'); return `${y}.${m}.${d}.`; };
const fmtTime = t => (t ? t.replace(':', '.') : null);

/** logoSrc(teamId) → image key or null; name(id) → team name. */
export function introValues({ doc, comp, game, seasonLabel, logoSrc, override = {} }) {
  const nm = id => (doc.teams?.[id]?.name || '').replace(/\s+/g, ' ').trim();
  const side = (s, id) => {
    const r = seasonRecord(doc, id), q = qualifiedLabel(qualifiedFrom(doc, id));
    return {
      [`${s}.name`]: field(nm(id), 'Hunbasket csapatnév'),
      [`${s}.logo`]: logoSrc(id) ? { src: logoSrc(id), source: 'Saját logó / Hunbasket' } : { src: null, missing: true, source: 'Nincs logó' },
      [`${s}.record`]: r.played ? { text: `Mérleg: ${r.wins} gy – ${r.losses} v`, source: 'Hunbasket – az egész szezon meccsei' } : field(null, 'Hunbasket', { note: 'Ehhez a csapathoz nincs lejátszott meccs az adatban.' }),
      [`${s}.rank`]: q ? { text: q, source: 'Hunbasket – a döntő előtti utolsó csoport' } : field(null, 'Hunbasket', { note: 'Nem található, melyik csoportból jutott a döntőbe.' }),
    };
  };
  const when = [game.name, fmtDate(game.date), fmtTime(game.time)].filter(Boolean).join(' - ');
  return {
    title1: { text: comp.name.toUpperCase(), source: 'Verseny hivatalos neve' },
    title2: { text: `${comp.label} – döntő ${seasonLabel}`, source: 'Beállítás' },
    round: override.round != null ? { text: override.round, source: 'Kézi' } : field(when, 'Hunbasket menetrend + a szabályok'),
    venue: override.venue != null ? { text: override.venue, source: 'Kézi' } : field(game.venue, 'Hunbasket (a Döntő oldal)'),
    vs: { text: 'VS', source: 'Fix felirat' },
    ...side('home', game.home), ...side('away', game.away),
  };
}

export function nextValues({ doc, game, logoSrc, override = {} }) {
  const img = id => (logoSrc(id) ? { src: logoSrc(id), source: 'Saját logó / Hunbasket' } : { src: null, missing: true, source: 'Nincs logó' });
  const day = game.date ? DAYS[new Date(game.date + 'T12:00:00Z').getUTCDay()] : null;
  return {
    title: { text: 'Következik', source: 'Fix felirat' },
    phase: override.phase != null ? { text: override.phase, source: 'Kézi' } : field(game.name, 'A döntő rendje (a mérkőzések sorrendje)'),
    // no clock time in the data → the weekday stands in, flagged (never an invented time)
    time: override.time != null ? { text: override.time, source: 'Kézi' }
      : game.time ? { text: fmtTime(game.time), source: 'Hunbasket menetrend' }
        : { text: day || '', missing: true, source: 'Hunbasket menetrend', note: 'az időpont nincs az adatokban – kézzel add meg (addig a nap neve áll)' },
    'home.logo': img(game.home), 'away.logo': img(game.away),
  };
}
