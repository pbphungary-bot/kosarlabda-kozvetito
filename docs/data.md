# Data sources and collectors

Detail file of the project record. The short front page is `MANIFEST.md`; the text below was moved there unchanged.

## 2. Data (nothing is invented; missing data is flagged, freshness is shown)
| Source | What | Cadence / how |
|---|---|---|
| statbuilt API (owner's advanced live stats; permission from the developer, 2026-12-01) | one JSON per game: box score, scoring droughts, points per possession, shot zones, play types, play-by-play … (full list: `docs/open-items.md` "statbuilt API") | **built 2026-12-01 as `/stat` + graphic `livex` (`docs/live-system.md` 5e).** Refreshes every 5 s at the source, we poll at most every 10 s; the token (same for every game) is a secret, never in the repo. Game ids: `data/statbuilt_games.json` (manual, men 182 + women 110 games, verified against Hunbasket; playoff / cup ids come later) |
| Hunbasket (official) | schedule/results, standings, team stats, player stats, team pages (rosters, coaches, records, zones, stat tables), player pages, referees/arenas, head-to-head history (2020/21–) | GitHub Actions; fixtures / results every 15 min (`blank.yml`), standings 30 min, referees + arenas 30 min, team pages every 3 h, team stats 3×/day, player pages/stats daily, head-to-head history weekly; files are written only when something changed |
| FullField.info Excel | team + player statistics (primary when uploaded; EFF = "Efficiency"/Val) | uploaded by the owner in the studio; unknown team names are reported, never guessed |
| eredmenyek.com | European/cup games | pasted into the studio (cannot be fetched automatically) |
| BB1.hu preview articles | pre-match **coach statements** (paragraphs `<strong>Name, Club:</strong> text` of the "A – B" preview articles the news collector already lists, men only so far) | `scripts/update_previews.py` (runs after the 15-minute news job, ≤ 8 requests per run, only new / very recent empty articles) → `data/previews.json`; used by the coach graphic |
| FIBA | European/cup fixtures | collector `scripts/update_cups.mjs` |
| KosárStat | all-time head-to-head, **men only** | collector |
| Hunbasket photos | player photos (MKOSZ gave permission) | `graphics/players/` (4 players have none → placeholder) |

**Refreshing data by hand:** GitHub → Actions → pick the workflow → *Run workflow* (player stats: "Official Hunbasket Player Stats (daily)", daily 05:20 UTC; player pages 04:20; team pages every 3 h; team stats 06/12/18 h). A run writes files only when something changed (`updated_at`). **If the studio still shows old numbers, first look for an uploaded FullField Excel** (status line "Excel: <file>"): it stays in the browser (`nbia.studio.excel.v1`) and overrides the Hunbasket data until switched off, removed or replaced (found 2026-11-25). **Three independent switches (owner bug report 2026-11-25: one tick switched the team and the player Excel together):** `enabledTeam` (Csapatok összevetése …), `enabledPlayers` (Csapatstatisztika table, key players, player special), `enabledCups` (cup games) on `store.excel[lg]` (`Store.setExcelPart`, `excelInfo`); an upload switches on only the parts it brings; old saved data with only `enabled` still works (parts follow it until one is switched).
| Flags (roster graphics) | one SVG per nationality in `graphics/assets/flags/`; Hungarian players get no flag by design; the team-pages job now downloads the flag of any new nationality automatically; Hunbasket lists no nationality (`-`) for one player (Sopron Basket, JANKOVIC Masa) → no flag |
