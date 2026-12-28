# Közvetítőhub – status

Detail file of the project record. The short front page is `MANIFEST.md`; the text below was moved there unchanged.

## 4. Közvetítőhub – status
| Area | Status |
|---|---|
| Menetrend: newest result first, last 2 rounds, next 3 rounds | **LOCKED** |
| Csapatok tab: Keret + all Hunbasket team/player stats | **LOCKED** (data refresh every 3 h) |
| Csapatok tab layout: open button in the card's header row (top right), "← Vissza a csapatokhoz" back button, "Teljes csapatlap nyomtatása" (one A4 landscape team sheet: last games, roster, 3 stat tables, records/zones, matches), clean transparent crests everywhere (`graphics/logos`, old `logos/` only as fallback; the crests are eager, not `loading="lazy"` – 2026-12-28, see `docs/lessons.md`) | REVIEW |
| Meccslap (one-page A4 match sheet) | REVIEW |
| Logo line (club crest rail under the header, men + women) | REVIEW | tiles with the clean transparent studio logos, optical size normalisation, league label + accent (men green / women red), hover accent in the club colour, swipeable row on phones, click = player statistics |
| Mobile version + view switch | PARKED (desktop first; kept working, no further work) |
| Shared notes (Supabase, project "Kosárlabda Jegyzetek") | REVIEWED read-only (2026-11-23), nothing changed: one table `public.matchup_notes` (5 rows, RLS on, length checks, version column). Anyone with the public anon key can read, insert and update every row (policies `using true`); delete is blocked. **Owner decision (2026-11-23): leave it as it is** – only the commentators who work with the owner use it. Not to be raised again unless the audience changes (then: access code or login). |

**Supabase keep-alive (owner 2026-12-26):** Supabase e-mailed that the free project "Kosárlabda Jegyzetek" (shared notes) had seen no activity for 7 days and would be paused. `.github/workflows/supabase-keepalive.yml` (every 2 days, `workflow_dispatch` too) runs `scripts/supabase_keepalive.py`: one read-only `select … limit 1` of `matchup_notes` with the PUBLIC publishable key taken from `index.html` (never a secret key); a failing answer fails the run, so GitHub e-mails the owner. If the project is ever paused anyway: unpause it in the Supabase dashboard (possible for 1 year), the notes are kept. Test: `tests/supabase_keepalive.test.py`.
