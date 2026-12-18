# statbuilt advanced stats – everything we have (2026-12-01 … 2026-12-03)

Detail file of the project record (front page: `MANIFEST.md`). One place for the **advanced-stats feed** (statbuilt API), the live graphic **Haladó statisztika** (`livex`), the owner's global settings, the projected score **HA ÍGY FOLYTATJUK**, the test replay and what is still open. Status of the graphic: **REVIEW** (owner tried it live on the central computer: "works"; a real live game is still untested). Shorter notes on the same things are in `docs/live-system.md` (5e) and `graphics/README.md` (Hungarian, user-facing).

## 1. Rules (from the developer Gábor and the owner) – never break these
- **Permission:** the developer allows us to use the game data on air (owner 2026-12-01). **Not covered / unknown:** bulk collection, the login-only report pages (`report/team/…`, `live_report/…`), a credit line. Ask first (draft of the e-mail in section 12). Do not use data from those pages until the developer says yes.
- **The token is a secret** (same for every game). It lives only in the private, gitignored `.live-server.json` (key `statbuilt_token`) or in the environment variable `STATBUILT_TOKEN`; the owner stores it once with `python tools\live_server.py --statbuilt-token <token>` (space, no quotes; remembered, never printed). Never in the repo, a URL a browser sees, an error text, a log, a test, a commit or this chat (it was pasted once into a chat: ask the developer to rotate it when convenient, then run the command again).
- **Never more often than every 5 seconds per game** (counted from the last attempt, also when it failed; **the developer Gábor allowed 5 s instead of 10 s, owner 2026-12-18**); every client reads the server's cache. The source itself refreshes every 5 s, so do not go lower.
- **The repo is public:** raw statbuilt game JSON and the pasted report pages are NEVER committed (tests use an invented fixture, the backtest keeps its data in a scratch folder; only derived constants are committed).
- **Nothing is invented:** a value the feed does not carry is "–", never 0; the projected score is labelled as a playful suggestion.

## 2. Data flow
`statbuilt.com/commendator/api.php?gid=<FullField game id>&token=…` → **`tools/statbuilt.py`** (fetch, 5 s cache per game, stale copy up to 120 s on failure, 60 games kept; `tls_context()` uses the `certifi` list when installed) → **`tools/serve.py` `/stat?gid=…[&token=<access key>]`** (gzip; errors answer **424** with a short secret-free reason, never 502: Cloudflare replaces an origin 502 by its own page and hides the reason) → overlay (`graphics/js/overlay.js` `pollStat` / `drawX`) and builder (`graphics/js/livelinks.js` `loadX`). Fixed OBS links: main link (follows the builder), `…&show=livex` (always this graphic, ticks from the builder), `…&g=livex&xStats=a,b,c` (direct link with its own rows, for tests).
- The feed is ~130 KB for a finished game (~11 KB before the start). Top keys: `info`, `state`, `box`, `ppp`, `playbook`, `x` (drought, lead, quarters, mix, chance, fouls, timeouts…), `tags` (zones and shot context), `pt` / `strip` (play types), `feed` (play-by-play, newest first), `leaders`, `table`… (full list: `docs/open-items.md` "statbuilt API").

## 3. Which game is which (both directions)
`data/statbuilt_games.json` = the regular season of NB I men (182 games, FullField competition 2907) and women (110 games, 3035), verified against Hunbasket (pairs, scores, rounds); playoff / cup / youth ids come later (the owner supplies them). `xFindGame(input, {men, women} matches, games)` in `graphics/js/statbuilt.js` takes a Hunbasket / netcasting **code or link**, the **bare Hunbasket number** (`135569`) or the **statbuilt id** (`702519`, also inside a link) and returns `{league, code, gid, home, away, round}`; the builder turns a typed statbuilt id / number into the code (links always carry the Hunbasket code) and shows both ids. All 292 games map one to one in both directions with matching rounds (unit test on the real `data/`). TFSE = team 62509 (women). A game not in the list (playoff / cup / youth) shows a status line and keeps the last picture.

## 4. The graphic "Haladó statisztika" (`livex`)
Same look and geometry as the live team comparison (`liveTeamTpl` got an optional `cat` argument, `liveXTpl`; `liveCellStyle` in `binders.js` is the shared box style; `bindLiveX`). All looks of the team comparison apply (owner uses `clear`, unchanged: "I like the looks"). Rows: home value | label | away value, better = green, worse = red, tie / not comparable = grey; shooting rows `made/attempts (xx%)`; two points rows with a count in brackets (`PT 2. ESÉLYBŐL` = points + the team's own offensive rebounds, `PT ELADOTTBÓL` = points + the OPPONENT's turnovers; kind `pn`). Size follows the number of rows automatically (full size up to 5–6 rows, then it shrinks to stay on the screen; the owner normally shows 4–5; **the limit stays 16**). Ticked rows appear in the catalog's order. Default rows (when nothing is chosen anywhere): eFG% · PT/BIRTOKLÁS · PT 2. ESÉLYBŐL · PT ELADOTTBÓL · MAX. KOSÁRCSEND.
**Builder (`live.html`):** *Adásban → Haladó statisztika*: ticks grouped in categories (fold away with their count visible, state per browser `nbia.live.xopen`, *Mind kinyit / becsuk*); **rows with no data hide themselves** (a ticked one stays; a category with nothing left disappears; switch *Üres sorok is látszódjanak* `nbia.live.xempty`; the list looks at the feed again every 20 s while open); the builder shows both game ids (`#idInfo`).

## 5. The owner's global settings (admin link only; server `/live-config`, file `.live-config.json`; 403 for everybody else)
| Key | What | Where in the UI |
|---|---|---|
| `look` | team comparison box look (outline / fill / numbers / soft / clear) | admin box *Dobozok megjelenése* |
| `defaults` | **default ticks** per graphic (`teamStats`, `xStats`, `leaderStats`, `stats`): the starting point of EVERY game with no ticks of its own, everywhere, also in OBS; a commentator's own ticks are saved per game (`/live-state`) and win; set with NO game picked | admin box *Alapértelmezett pipák* (one fold-away block per graphic) |
| `background` | court picture of ALL live graphics: `color` (default) or `bw` (`ctx.filter = 'grayscale(1)'`, `assets.courtBW` in `engine.js`; frame outline, logos, photos, digits keep their colour) | admin box *Háttér* |
| `hiddenX` | advanced-stat rows switched off for everybody (picker AND graphic, `xVisibleKeys`) | admin box *Haladó statisztika – mit lássanak a közvetítők* (per row / per category) |
`rev` counts changes. The overlay polls `/live-config` every 1.5 s. Commentators see none of these controls. The admin link is `live.html?token=<access key>&admin=<admin key>` (the key moves out of the address bar and is remembered in that browser).

## 6. The catalog and the owner's names
Source of truth: `X_GROUPS` / `X_STATS` in `graphics/js/statbuilt.js` (86 stats, 9 categories; keys are short alphanumerics ≤ 12 characters, accepted by the on-air state). **Owner's names (2026-12-02, agreed in the chat):** Lövés → **Dobás** (also *Dobási zónák*, *Dobás-körülmények*, "dobásonként"); KARIKA → **GYŰRŰ**; FESTETT → **FESTÉKBŐL**; zone points per shot → **`<zóna> PT/ZÓNA`**; the efficiency PPP → **PT/BIRTOKLÁS** (PPP stays in the other places); 2. ESÉLY PTS → **PT 2. ESÉLYBŐL**; PTS OFF TO → **PT ELADOTTBÓL**; GYORS PTS → **PT INDÍTÁSBÓL**; LEGH. SZÜNET → **MAX. KOSÁRCSEND**; JELEN. SZÜNET → **AKT. KOSÁRCSEND**; no spaces around the slash; **no "karika" / "lövés" anywhere** (unit test). English labels stay (PTS, REB, AST, TOV, FAULT, FT RATE, OFF REB…; the locked team comparison uses them too). **Proposals awaiting the owner's approval** (the "after …" family in one style, names beyond the owner's own): `PT ELADOTT UTÁN` / `ELADOTT UTÁN PPP`, `PT LEPATTANÓ UTÁN` / `LEPATTANÓ UTÁN PPP`, `PT ALAPVONALRÓL` / `ALAPVONAL PPP`, `PT OLDALVONALRÓL` / `OLDALVONAL PPP`, `PT FELÁLLTBÓL` / `FELÁLLT PPP`, `INDÍTÁS PPP`. The owner explained the stats need to be explained on air every time. Duplicates kept for now (owner has not decided): `PNR LABDAV.` = `PNR` (same data from two parts of the feed); `GYORS` / `GYORS TÁM.` / `ÁTMENET` (three fast-break-like rows); `PT ELADOTTBÓL` vs `PT ELADOTT UTÁN` (see section 10). A CSV of the whole catalog (category, key, label, full name, which value is better) was given to the owner.

### Catalog (generated from the code on 2026-12-03)

**Alap**

| Key | Label on the graphic | Full name (hover text) | Better |
|---|---|---|---|
| `pts` | PTS | Pontok | higher |
| `reb` | REB | Lepattanó | higher |
| `oreb` | OFF REB | Támadó lepattanó | higher |
| `dreb` | DEF REB | Védekező lepattanó | higher |
| `ast` | AST | Gólpassz | higher |
| `stl` | STL | Labdaszerzés | higher |
| `blk` | BLK | Blokk | higher |
| `tov` | TOV | Eladott labda | lower |
| `pf` | FAULT | Személyi hiba | lower |

**Dobás**

| Key | Label on the graphic | Full name (hover text) | Better |
|---|---|---|---|
| `fg` | FG | Mezőnydobás | higher |
| `fg2` | 2P | Kétpontos | higher |
| `fg3` | 3P | Hárompontos | higher |
| `ft` | 1P | Büntetődobás | higher |
| `efg` | eFG% | Hatásos dobószázalék (eFG%: a hármasok másfélszeresen számítanak) | higher |
| `ts` | TS% | Valódi dobószázalék (TS%: mezőny + büntetők együtt) | higher |
| `ftr` | FT RATE | Büntetődobás-arány (büntető / mezőnykísérlet, %) | higher |
| `astp` | AST % | Gólpassz-arány (a mezőnygólok hány %-át passzolták) | higher |
| `orebp` | OREB % | Támadó lepattanó-arány (a saját lepattanók hány %-át szerezte meg) | higher |
| `fgpts` | FG PTS | Mezőnyből szerzett pont | higher |

**Hatékonyság**

| Key | Label on the graphic | Full name (hover text) | Better |
|---|---|---|---|
| `poss` | BIRTOK | Támadások (birtoklások) száma | no marking |
| `ppp` | PT/BIRTOKLÁS | Pont támadásonként (birtoklásonként, PPP) | higher |
| `morey` | MOREY % | Gyűrű alatti + hárompontos kísérletek aránya az összes dobásból | higher |

**Pontok, támadás-típusok**

| Key | Label on the graphic | Full name (hover text) | Better |
|---|---|---|---|
| `second` | PT 2. ESÉLYBŐL | Második esély pontok (támadó lepattanó után); zárójelben: a csapat támadó lepattanóinak száma | higher |
| `offto` | PT ELADOTTBÓL | Pont az ellenfél eladott labdái után; zárójelben: az ellenfél eladott labdáinak száma | higher |
| `transpts` | PT INDÍTÁSBÓL | Pont – gyors támadás (indítás) | higher |
| `transppp` | INDÍTÁS PPP | Pont támadásonként (PPP) – gyors támadás (indítás) | higher |
| `offtpts` | PT ELADOTT UTÁN | Pont – labdaszerzés / eladott labda utáni támadás | higher |
| `offtppp` | ELADOTT UTÁN PPP | Pont támadásonként (PPP) – labdaszerzés / eladott labda utáni támadás | higher |
| `offrpts` | PT LEPATTANÓ UTÁN | Pont – támadó lepattanó utáni támadás | higher |
| `offrppp` | LEPATTANÓ UTÁN PPP | Pont támadásonként (PPP) – támadó lepattanó utáni támadás | higher |
| `baselpts` | PT ALAPVONALRÓL | Pont – alapvonali bedobás utáni támadás | higher |
| `baselppp` | ALAPVONAL PPP | Pont támadásonként (PPP) – alapvonali bedobás utáni támadás | higher |
| `sidelpts` | PT OLDALVONALRÓL | Pont – oldalvonali bedobás utáni támadás | higher |
| `sidelppp` | OLDALVONAL PPP | Pont támadásonként (PPP) – oldalvonali bedobás utáni támadás | higher |
| `setpts` | PT FELÁLLTBÓL | Pont – felállt támadás | higher |
| `setppp` | FELÁLLT PPP | Pont támadásonként (PPP) – felállt támadás | higher |

**Dobási zónák**

| Key | Label on the graphic | Full name (hover text) | Better |
|---|---|---|---|
| `zrim` | GYŰRŰ | A gyűrű alatt – találat / kísérlet | higher |
| `zrimp` | GYŰRŰ PT/ZÓNA | A gyűrű alatt – pont dobásonként | higher |
| `zpaint` | FESTÉKBŐL | Festett terület, a gyűrű alatti részt kivéve – találat / kísérlet | higher |
| `zpaintp` | FESTÉKBŐL PT/ZÓNA | Festett terület, a gyűrű alatti részt kivéve – pont dobásonként | higher |
| `znonpaint` | KÖZÉPTÁV | Közép-távoli (festetten kívüli kétpontos) – találat / kísérlet | higher |
| `znonpaintp` | KÖZÉPTÁV PT/ZÓNA | Közép-távoli (festetten kívüli kétpontos) – pont dobásonként | higher |
| `z3c` | SAROK 3 | Sarok hármas – találat / kísérlet | higher |
| `z3cp` | SAROK 3 PT/ZÓNA | Sarok hármas – pont dobásonként | higher |
| `z3l` | 3 KÜLSŐ | Hármas a sarkon kívülről – találat / kísérlet | higher |
| `z3lp` | 3 KÜLSŐ PT/ZÓNA | Hármas a sarkon kívülről – pont dobásonként | higher |
| `z3h` | 3 HOSSZÚ | Hármas (3H zóna) – találat / kísérlet | higher |
| `z3hp` | 3 HOSSZÚ PT/ZÓNA | Hármas (3H zóna) – pont dobásonként | higher |

**Dobás-körülmények**

| Key | Label on the graphic | Full name (hover text) | Better |
|---|---|---|---|
| `ccorner` | SAROK | Sarokból – találat / kísérlet | higher |
| `cabove` | NEM SAROK | Nem a sarokból (hármas) – találat / kísérlet | higher |
| `cearly` | KORÁN | Támadás elején (24–17 mp) – találat / kísérlet | higher |
| `cmid` | KÖZBEN | Támadás közepén (16–9 mp) – találat / kísérlet | higher |
| `clate` | KÉSŐN | Támadás végén (8–0 mp) – találat / kísérlet | higher |
| `ccatch` | LABDAFOGÁS | Labdafogásból – találat / kísérlet | higher |
| `cdrib` | DRIBLI UTÁN | Cselezés / dobás labdavezetés után – találat / kísérlet | higher |
| `cdr0` | 0 DRIBLI | Dobás 0 dribli után – találat / kísérlet | higher |
| `cdr1` | 1 DRIBLI | Dobás 1 dribli után – találat / kísérlet | higher |
| `cdr2` | 2+ DRIBLI | Dobás 2+ dribli után – találat / kísérlet | higher |
| `copen` | SZABAD | Szabad (nem fogott) dobás – találat / kísérlet | higher |
| `ccont` | FOGOTT | Fogott dobás – találat / kísérlet | higher |
| `ctrans` | GYORS TÁM. | Gyors támadásból – találat / kísérlet | higher |
| `chalf` | FELÁLLT TÁM. | Felállt támadásból – találat / kísérlet | higher |

**Játékrendszerek**

| Key | Label on the graphic | Full name (hover text) | Better |
|---|---|---|---|
| `pnrhandler` | PNR LABDAV. | Pick-and-roll: labdavezető – találat / kísérlet | higher |
| `pnrroll` | PNR GÖRDÜLŐ | Pick-and-roll: gördülő – találat / kísérlet | higher |
| `pnrpop` | PNR POP | Pick-and-roll: kiálló (pop) – találat / kísérlet | higher |
| `sprnr` | PNR | Pick-and-roll labdavezető – találat / kísérlet | higher |
| `sspot` | SPOT-UP | Kipasszolt dobás (spot-up) – találat / kísérlet | higher |
| `shand` | HANDOFF | Átadás-elzárás (handoff) – találat / kísérlet | higher |
| `spost` | POST | Alacsony poszt – találat / kísérlet | higher |
| `strans` | GYORS | Gyors támadás – találat / kísérlet | higher |
| `siso` | ISO | Egy az egy (izoláció) – találat / kísérlet | higher |
| `soff` | ELZÁRÁSRÓL | Elzárásról (off-screen) – találat / kísérlet | higher |
| `sput` | PUTBACK | Visszatáp (putback) – találat / kísérlet | higher |
| `conb` | LABDÁVAL | Labdával (on-ball) játék – találat / kísérlet | higher |
| `coff` | LABDA NÉLKÜL | Labda nélküli (off-ball) játék – találat / kísérlet | higher |
| `ctra` | ÁTMENET | Átmenet (transition) – találat / kísérlet | higher |

**Játékmenet**

| Key | Label on the graphic | Full name (hover text) | Better |
|---|---|---|---|
| `q1` | 1. NEGYED | 1. negyed pontjai | higher |
| `q2` | 2. NEGYED | 2. negyed pontjai | higher |
| `q3` | 3. NEGYED | 3. negyed pontjai | higher |
| `q4` | 4. NEGYED | 4. negyed pontjai | higher |
| `dlong` | MAX. KOSÁRCSEND | Leghosszabb pontszerzés nélküli szakasz (idő) | lower |
| `dnow` | AKT. KOSÁRCSEND | Jelenlegi pontszerzés nélküli szakasz (idő) | lower |
| `bigl` | MAX ELŐNY | Legnagyobb előny a meccsen (pont) | higher |
| `tf` | CSAPATFAUL | Csapatfaul az aktuális negyedben | lower |
| `tout` | IDŐKÉRÉS | Kivett időkérések száma | no marking |

**HA ÍGY FOLYTATJUK**

| Key | Label on the graphic | Full name (hover text) | Better |
|---|---|---|---|
| `proj` | HA ÍGY FOLYTATJUK | Becsült végeredmény – játékos tipp: ha így folytatják a tempót és a hatékonyságot (a csapatok előzetes tudásával súlyozva); csak élő meccsen, a 5. és a 38. perc között | higher |

## 7. HA ÍGY FOLYTATJUK – the projected end score (a playful suggestion)
One row (category *HA ÍGY FOLYTATJUK*, key `proj`): home | label | away = the projected final score of each team after regulation time; shown only while the game is **live, minute 5–38 of regulation time**; otherwise the row has no value (empty rows hide themselves in the builder; with *Üres sorok is…* it is greyed). Code: `graphics/js/projection.js`, constants `graphics/js/projection-params.js` (GENERATED by `tools/backtest_projection.py`, do not edit by hand).
- **Model:** (1) points expected before the game = own attack + opponent's defence − league average ± home edge, from the Hunbasket results of the league (leave the game itself out, small samples pulled to the league average: 6 games' weight); (2) pace (possessions per 40 min) and efficiency (points per possession, PT/BIRTOKLÁS) each blend that pre-game value with the live game, weight of the live game = minutes / (minutes + k), **k = 10 min for pace, 60 min for efficiency** (tempo shows early, a hot hand is luck); (3) projection = points now + possessions to come × blended PPP, rounded; league pace constants men 74.9, women 77.4 (from the sample); possessions = the feed's `ppp.poss` (= FGA + 0.44·FTA − OREB + TO).
- **Backtest** (41 finished regulation games of the regular season, men 20 / women 21, the tested game left out of its priors; raw JSON kept only in a scratch folder): mean absolute error of the projected TOTAL by minutes played 5 / 10 / 15 / 20 / 25 / 30 / 35 = **12.7 / 13.2 / 11.5 / 11.1 / 9.9 / 7.0 / 4.0** points; the plain pace formula 27.6 / 21.5 / 15.9 / 15.4 / 11.1 / 7.4 / 4.0; the pre-game expectation alone 14.1. The k values sit on a flat plateau (10.3–10.6 over a wide range) so they are not fitted to noise. Team knowledge adds little (10.48 → 10.42); women's games are noisier (15.1 at minute 5). Run again with more games: `python3 tools/backtest_projection.py <folder with games/*.json> --write` (fetch games at most every 10 s). Example (Sopron – DVTK, final 79–62): 85–67 at minute 12, 83–62 at minute 25.
- **Known weak points / next:** the **women's pace constant 77.4 is probably ~2.5 too high** (the statbuilt team report says the league average is 74.9; apply after the developer's answer); injuries / line-ups / rest are not in our data; the last 2 minutes (fouling), overtime and blowouts are excluded; better priors (real pace, ORtg / DRtg, home / away splits) need the team report data (section 11).

## 8. Test replay (`&at=<minute>`)
Overlay link of a FINISHED regulation game + `&at=25` shows it as if live at that minute (`graphics/js/replay.js`; a quarter boundary = the END of that quarter; `&debug=1` status says *visszajátszás*). Rebuilt from the play-by-play: score, quarter, clock, possessions and the whole basic box (PTS, FG, 3P, 1P, REB, AST, STL, BLK, TOV, FAULT) – so the header, those rows, eFG% / TS% and HA ÍGY FOLYTATJUK are right for that minute. **Every other advanced row keeps the FINAL values** of the game (the feed has no snapshots). Works with `g=livex&xStats=…` (direct link; the projection row is then shown) and with `show=livex` links (rows from the builder, where the projection row is hidden for a finished game unless *Üres sorok is látszódjanak* is on). A live game is never replayed; no `&at=` = nothing changes.

## 9. Running it on the central computer (Windows) – checklist and what went wrong once
1. Restart the launcher to get new code (`python tools\live_server.py`, it pulls only at start); the first time with `--statbuilt-token <token>`.
2. **Certificates:** Python on that computer failed with `CERTIFICATE_VERIFY_FAILED: certificate has expired` (an expired root in the Windows store; browsers cope). Fix: `python -m pip install certifi` once (the pip "new release" notice is harmless). Verification is never switched off.
3. **Check without Cloudflare:** `http://localhost:8000/stat?gid=702519&token=<access key>` on that computer: JSON = fine; otherwise a short reason (`no statbuilt token configured…`, `upstream failed (URLError: …)`). Through `live.livegolf.eu` a Cloudflare error page can appear for any origin 5xx.
4. The *access key* (builder link) is NOT the statbuilt token. A commentator's link = the builder link without `&admin=`.

## 10. Finding: what the feed's "points off turnover / second chance" numbers really count
Tested on 48 finished games (points scored by the right team within N seconds after an opponent's turnover / the team's own offensive rebound, compared with the feed; mean absolute difference per team per game, lower = closer): `x.chance.offto` (PT ELADOTTBÓL) matches a window of **~18–20 s** (1.9; 8 s gives 6.3); `x.chance.second` (PT 2. ESÉLYBŐL) **~10–15 s** (2.3 at 12 s, 2.8 at 8 s); `playbook.off_turnover` matches only **~3–4 s** (3.75; the first possession); `playbook.offensive_rebound` is flat around the first possession. So the two turnover rows are different things, and neither is a clean "8 seconds". The owner's view: it is a tagging / play-by-play-writing question and every provider does it differently; **do not promise a precise definition** in the names – the hover text should say "(a statbuilt jelölése szerint)" until the developer answers (question 2 in section 12).

## 11. Waiting for the developer (the owner asks; nothing is built until the answer)
- **More detailed pre-game data:** the team report (`statbuilt.com/report/team/?team=62509`, login-only, pasted once by the owner: four factors incl. pace / ORtg / DRtg, home / away / vs top 6 / bottom 5 / close games splits, game log with per-game pace and ORtg, quarters, shot profile, good / bad shots, 2-for-1, bonus time, clutch, players, lineups). Question: may we use it, is it in the API, may we collect finished games in bulk (one request per 10 s, ~50 minutes for the 292 games once)? **Plan when allowed:** build team ratings (pace, ORtg, DRtg, home / away, recent form) as the pre-game part, re-run the backtest and keep it only if the error really drops (today: 12.7 / 11.1 / 7.0 at minute 5 / 20 / 30). The pasted report data is NOT stored and not used until the answer.
- Definitions (section 10), the meaning of `playbook.set / baseline / sideline`, the `3H` zone, the top-level `morey`, `x.mix.rim / jump`, tagging coverage (`pt` was `null` and the shot-context tags were all 0 in some games), live behaviour of `state.live` / `clock`, field-name stability, credit line, playoff / cup / youth ids.

## 12. Draft of the owner's e-mail (English and Hungarian, no secrets)
Both versions were given to the owner in the chat of 2026-12-02; the Hungarian one is addressed to Gábor, friendly, one numbered question per open point: **1** team reports (a: may we use the numbers on air and for our own ratings; b: API access with the token, or bulk collection one request / 10 s), **2** definitions (a `chance.offto` / `chance.second` window – our test: ~20 s and ~10–15 s; b `playbook.off_turnover` / `offensive_rebound`; c `set / baseline / sideline`, `3H`; d top-level `morey`, `mix.rim / jump`), **3** coverage and live behaviour (tag completeness, `state.live` during timeouts, `clock`, stable field names / changelog, several games at once with the 10 s rule), **4** credit line, **5** playoff / cup / youth ids as a list. Answers go to the assistant: set names / hover texts from the real definitions, and decide about the team ratings.

## 13. Decisions of the owner worth remembering
Looks stay as they are (`clear`) · labels renamed per section 6 · HA ÍGY FOLYTATJUK is a playful suggestion, shown from the 5th minute, hidden in the last 2 minutes, thorough formula tuned on finished games, pre-game knowledge of the teams included, data source Hunbasket first · empty rows hide automatically (+ switch) and the admin can switch rows off · default ticks are the owner's, set with no game picked · the court background can be black and white for ALL live graphics · the row limit stays 16 · GitHub's slow test run stays as it is (no parallel runner in CI) · "we are done and finished" is the owner's signal to start building after a collection of statements.

## 14. Tests (all pass; CI = unit + Python + sequential browser run)
Unit `node --test tests/*.test.mjs` (183): `statbuilt.test.mjs` (rows, catalog, names, game ids both ways for all 292 games, brackets, visible keys), `projection.test.mjs` (agrees with the Python model: 91–84 on the fixture), `replay.test.mjs`, `overlay.test.mjs` (`withDefaults`, `at`). Python (12 files): `statbuilt.test.py` (cache rule, no secret in errors, TLS hint), `statbuilt_server.test.py` (real `/stat` against a fake upstream, 424 without a token), `live_config.test.py` (look, defaults, background, hiddenX, admin only), `live_server.test.py` (token remembered). Browser (`node tests/e2e-parallel.mjs`, 169): advanced stats overlay + builder, hiding and the admin off-list, owner's default ticks, court background, replay. The fixture `tests/fixtures/statbuilt/game.json` is INVENTED (live, Q3 4:07, 61–55). Statbuilt game JSON in the sandbox: the token is in `.live-server.json` (gitignored); the local `/stat` works there.

## 15. Ideas not built
Pre-game ratings from the team reports (waiting) · a confidence range for the projection · player-level stats from the same feed (on-court, hot players, leaders) · a studio panel / ZIP item for the advanced stats · an explainer graphic for the advanced stats ("for later") · replaying every row (needs the stats recomputed from the play-by-play) · pick order = row order · playoff / cup / youth ids once supplied · the `3H` / `set` / `baseline` / `sideline` labels once defined · a credit line (ask first).
