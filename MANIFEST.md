# MANIFEST – NB I/A Közvetítőhub + Graphics Studio (front page)

Living record of **what exists, what was agreed and what is finished**. Kept up to date with every change.
Rule: anything **LOCKED** is finished and agreed – it is used as it is and is **not reworked** unless the owner explicitly asks.

**This page is deliberately short (docs split 2026-11-30): read it first, then open only the detail file of the area you work on.** The full text of everything that used to be here lives unchanged in `docs/`. When you change something, update the one-liner here AND the detail file; put long explanations only in the detail file.

| Area | Detail file |
|---|---|
| Rules, commands, core architecture | `CLAUDE.md` (auto-loaded) |
| Look & feel rules | `DESIGN-SYSTEM.md` |
| Data sources and collectors | `docs/data.md` |
| Graphics Studio templates, status table, coach graphic, Webshop insert | `docs/graphics.md` |
| Közvetítőhub (dashboard) | `docs/dashboard.md` |
| Live graphics, OBS overlay, central computer, admin key | `docs/live-system.md` |
| **statbuilt advanced stats (Haladó statisztika, HA ÍGY FOLYTATJUK, owner's global settings, test replay)** | `docs/statbuilt.md` |
| LOCKED decisions, full text | `docs/locked.md` |
| Open items and ideas | `docs/open-items.md` |
| Feature-area architecture (live, names, jersey numbers, pick bar, Webshop) | `docs/architecture-features.md` |
| Lessons learned (do not repeat) | `docs/lessons.md` |
| Repo map, repository size decision | `docs/repo-map.md` |
| Older handoffs | `docs/history.md` |
| Feature guide (Hungarian) / user guide | `graphics/README.md` / `graphics/HASZNALATI-UTMUTATO.md` |

## 0. Platform priority (owner decision 2026-11-23)
**Desktop first.** The tools are used on desktop; design, polish and test the desktop version only. The mobile/phone versions stay as they are (existing tests keep passing) but get no new work, no real-phone testing and no mobile screenshots unless the owner asks.

## 1. Purpose
Basketball commentator tool for the Hungarian NB I/A (men + women, always separate):
1. **Közvetítőhub** (`index.html`, `css/dashboard.css`) – match preparation dashboard (schedule/results, standings, team pages, head-to-head, notes, news, match sheet).
2. **Graphics Studio** (`graphics/`) – browser-based broadcast graphics from the owner's PSD designs, exported as transparent 1920×1080 PNG (the two insert pages, Webshop and Corner, have a selectable output size since 2026-12-01) (and a ZIP package per match).

## 2. Where we stopped (2026-12-14)
- **Magyar Kupa draw in the Menetrend (owner 2026-12-18, PR open; Menetrend is LOCKED – only an additive row source, the owner asked for it):** new hand-kept data file `data/magyar_kupa_<league>.json` (women: quarter-finals Sorsolás of 2026-12-18, window 2027-01-15…17, Final Four window 2027-03-27…28; men: empty until their draw); the home team of a pairing = the better standing after round 11 (owner's rule, `homeSeed`). Every club of the draw gets the game as a normal cup row in its Menetrend, dated by the window (`2027.01.15-17.`) until `date` / `time` are entered in the file. **New studio graphic "Magyar Kupa" (`cupdraw`, one per league, REVIEW):** the pairings of one cup round (home seed + crest + name | score or dash | name + crest + seed; day / time only when entered), round select in the studio; details `docs/graphics.md` section 5b3. Details: `docs/data.md`, `docs/graphics.md`.
- **Statisztika round (owner 2026-12-18, REVIEW, PR open; corrected after the first picture):** K5 dot column before the number; the line score = crest + name (36 px) with the gold total right behind it, crests never touch; the name above the stats back to plain 27 px; Hunbasket LONG logo (175 × 40 px) and Tippmix logo 40 px high, 75 px from the ends of the score block; period header clears the outline; +/- green / red. Open: the owner's "line should not correlate with any statline" remark (not understood yet). Details: `docs/live-system.md` section 5j.
- **statbuilt refresh 5 s (owner 2026-12-18, the developer allowed it, PR open):** the relay asks statbuilt at most once per game every **5 s** (was 10 s; `MIN_GAP` in `tools/statbuilt.py`); the central computer must be restarted to get it. Details: `docs/statbuilt.md` section 1.
- **Voiceover fact sheets (owner 2026-12-17, REVIEW, PR open):** page `graphics/story.html` (`js/story-page.js`, pure `js/story.js`): tick finished games → a Hungarian fact sheet per game (record/place before the game, quarter scores, runs, lead stats, standout team numbers incl. eFG/TS/ORtg, best scorers with statlines), copy / download. Needs the central computer's `/live` relay. Details: `docs/graphics.md`.
- **Játékos-különleges wins / losses sources (owner 2026-12-19, REVIEW, PR open):** every column's source list got *Csak a csapat győzelmeiben / vereségeiben* (`colSrc 'wins' | 'losses'`, `resultGamesMap` in `binders.js`, from the game log's `win` / `loss` flags); header `Győzelmekben\n(N meccs)`. Details: `docs/graphics.md`.
- **Játékos-különleges games X–Y (owner 2026-12-18, REVIEW, PR open):** every column's source list got *Meccsek X–Y (lejátszás sorrendjében)* with its own from–to (`colSrc 'range'`, `colFrom` / `colTo`); same maths as the Kulcsjátékosok range (`gamesRange`). Details: `docs/graphics.md`.
- **Kulcsjátékosok games X–Y (owner 2026-12-16, lock opened for this only and closed again, PR open):** a new source per side, games X–Y counted in playing order (`docs/graphics.md`).
- **Match dropdown fix (owner 2026-12-16, PR open):** the studio's match select now always shows (and selects) the match really in use, marked `– lejátszott` when it has been played; before, a played game fell out of the upcoming list and the box displayed the first upcoming game while the graphic kept the old one. `docs/graphics.md`.
- **Golf course picker (owner 2026-12-15, not part of the basketball tools):** the owner's own single-file page `golf/index.html` (random Full Swing simulator course picker) is served by the same central computer at `https://live.livegolf.eu/golf/` (after the central computer restarts and pulls). Nothing else touches it; `docs/live-system.md` section on the fixed address.
- **QR caption (owner 2026-12-14, REVIEW, PR open):** optional text line under the QR code on the Webshop and Corner inserts (off by default, own colour, optional shadow with own colour; **round 2: full text looks (size %, Regular/Italic, spacing, outline, shadow) for the caption and both header lines, Webshop logo size**; `docs/graphics.md`). A QR cannot be clickable in a video; the caption is the typed fallback.
- **State:** everything the owner asked for is merged on `main` (PRs #139, #140, #141); no open pull request. The branch `claude/focused-dirac-vkihwr` restarts from `main` at the start of every session.
- **Owner session of 2026-12-10 / 11 (all both leagues; Kulcsjátékosok and Játékos-különleges LOCKED by the owner on 2026-12-11):**
  - **Játékos-különleges:** every column has its own source (manual / season / season all series / previous season / **a season picked by hand from the player page** / career / last N games, N 1–20 per column), colour + shadow picker per column and per kind of text, one **Alaphelyzet – MINDEN visszaáll** reset (asks first, keeps the saved "alap").
  - **Kulcsjátékosok:** each side can compare the season average, all series, the last N games (1–7) or the previous season (`sel.pc.src`); ranks only for the season average. **Rank rule** (`docs/graphics.md`): pool = players with at least half the busiest player's games (min. 3); a shooting percentage also needs ≥ 1 attempt / game. A player below EITHER minimum shows `– (107.) *`: the dash, the would-be rank in smaller type, a space, a normal-size `*`.
  - **Working rules added:** always open the pull request for a change the owner asked for (`CLAUDE.md`); **merging stays with the owner while a look is still being iterated** (owner 2026-12-11: "I did not say to merge everything") – open the PR, say what is in it, wait.
- **Live OBS round of 2026-12-12 … 14 (all admin options unless said; merged, REVIEW; details `docs/live-system.md`):** Statisztika (box score) with a conventional **line score** (1 2 3 4 / H, total score behind the team name) and five global admin colours; **partner logo per graphic** (`/live-config` `logo`); sixth team look **bars** (Csapatok összevetése, Haladó statisztika); Három vezető: hex fields, text shadow, round photos; **Tippmix logo in the court's centre circle** (global: on / opacity / white); **owner defaults for every graphic's look options** (`optDefaults`, "Alapbeállítások szerkesztése"; a new game starts from them, a commentator's change stays with that game); **graphics hidden from commentators** (`hiddenG`, default Pálya); **referee-change alert** on the admin link (`data/referee_changes.json`, route `/referee-changes`, only changes of an already known referee / controller), plus a GitHub issue "🚨 GRAPHICS CHANGE" per change that GitHub e-mails to the repo's watchers (`scripts/referee_alert.py`). **Docs guard (CI):** a PR that changes code without touching the docs fails (`tools/docs_guard.py`, override `[no-docs]` in the PR title). Central computer restart needed for the server parts.
- **Parked (owner):** the teams comparison (last 2–4 games / a new graphic with kosárstat defensive stats) waits for the statbuilt access (`docs/open-items.md`).
- **Live control page redesign (owner 2026-12-11; PRs #145 and #146 merged, #147 open; the owner: "like the end product" – not LOCKED yet):** `graphics/live.html` is a one-screen (1920×1080, no scrolling) Hungarian setup page: header dots + lock + compact mode, match bar (code field and dropdown at 28 px text, PR #147), 7 numbered columns with own link (key masked, *Link másolása* turns green), big tick boxes + quick player picker, preview of the selected graphic's link with **S / M / L + full screen**, permanent link, save-status footer, per-browser colour theme (`js/livetheme.js`). **Only the page changed:** link formats, `/live-state` payload, endpoints and overlays are identical to the old page (`live-old.html` + `js/livelinks-old.js` kept as backup until the owner says delete). Details, ids, localStorage keys, test notes: `docs/live-system.md` section 5h.
- **Own scoreboard (owner 2026-12-11, REVIEW, PR open):** `graphics/scoreboard.html` + OBS page `scoreboard-overlay.html` – replica of the small Hunbasket bar, per item automatic (netcasting) or manual (score +1 +2 +3 / −, fouls, timeouts, period 1ST–4TH + OT1…, countdown clock, shot clock), logo + name / name / logo, state on the central computer (`/scoreboard-state`, restart needed). `docs/live-system.md` 5i. **Phone layout of its control page (owner asked 2026-12-11, built):** automatic on a phone, desktop switch, minus needs two taps.
- **Kezdő 5 round (owner 2026-12-11, REVIEW):** open to every commentator; club logo OR name (default logo); bigger starters' points on the cards; admin-only size control for the *KEZDŐK … PT* line. `docs/live-system.md` 5f.
- **Live box score "Statisztika" (owner 2026-12-11, first picture shown, REVIEW):** own version of the broadcast's full STATISZTIKA table from the netcasting data (white = on floor, blue = others, KF / BL / +/- / FG); data layer `onCourt` / `pm` in `live.js`; overlay link `&g=livebox`; admin-only column 8 on `live.html` with the owner's two colours (2026-12-12); PE total = 5 × minutes played as the netcasting page counts it. `docs/live-system.md` 5j.
- **Late daily workflows (2026-12-11):** GitHub started every once-a-day morning workflow 10–15 h late, growing. Fix: shot zones multi-trigger + gate (merged) and the **dispatcher** `dispatch-daily.yml` (every 30 min starts any late daily job; PR open for the owner to merge) – `docs/data.md`. After the merge check that the dispatcher runs and the daily jobs start within ~90 min of their slot.
- **Still awaiting the owner:** the live round of 2026-12-09 (PR #131 and the Kezdő 5 / Eredményjelző graphics, REVIEW), a central-computer restart for server changes, the REVIEW items listed in `docs/open-items.md` (0) and (a)–(e).
- **Older stops** (2026-12-03 … 12-10: shot-flow, mini table, partner strip, Kezdő 5, statbuilt, Webshop / Corner inserts, the owner's lists of 2026-12-10) are in `docs/history.md`.
- Working style the owner wants: short sessions, one feature per session, restate the rule first, show a picture before building more, desktop only, no rework of LOCKED items, wait for the owner before merging. Start a session with `/start <task>`, end with `/finish`.

## 3. What exists and its status (one line each)
- **Studio graphics (22 per league), `docs/graphics.md`:** **LOCKED (owner, 2026-12-10): Intro, Játékvezetők, Csapatok összevetése, Csapatstatisztika, Extra (MKOSZ), Egymás ellen** (first list) **+ Keret (tábla), Keret (fotókkal), Menetrend, Minitabella, Vezetőedző nyilatkozata, Forma, Forma (két csapat), Következik** (worked on and approved in the session of 2026-12-10) **+ Kulcsjátékosok, Játékos-különleges** (owner 2026-12-11). **REVIEW:** Eredmények, Eredmények (színes sorok), live player insert, live team comparison, live three leaders (the two live looks were LOCKED before and are REVIEW again).
- **Output size (2026-12-01):** both insert pages can render 16:9 / 9:16 / 4:5 / 1:1 / 4:3 / 3:4 / custom instead of only 1920 × 1080 (`docs/graphics.md`).
- **Corner insert** (`graphics/corner.html`, 2026-11-30): REVIEW – headline bar + QR / picture / video panel in any corner, solid or gradient hex colours, entry side per corner, sizes (also proportional), same export as the Webshop; details `docs/graphics.md`.
- **Webshop insert** (`graphics/webshop.html`): **LOCKED (owner 2026-11-30: works well on his machine, transparent WebM looks fantastic, no stutter)** – animated, MP4 / transparent WebM export; do not rework unless asked. Round 4 (2026-11-30): closeable sections, sticky preview, width/height unlinked, QR from a typed link, video holds first frame → plays when the phone has arrived → holds last frame → phone leaves.
- **Live on air (OBS), `docs/live-system.md`:** built and running; one fixed link per game + one per live graphic, the builder `graphics/live.html` is the on-air controller, the team comparison look is the owner's global setting (admin link); first real OBS test on a live game still pending.
- **Közvetítőhub, `docs/dashboard.md`:** LOCKED: Menetrend, Csapatok tab; REVIEW: Meccslap, logo line; mobile PARKED.
- **Data, `docs/data.md`:** Hunbasket primary, FullField Excel override, collectors in GitHub Actions; nothing is invented, freshness shown.

## 4. LOCKED decisions (one line each – full text in `docs/locked.md`)
- League Gothic Regular/Italic only, everywhere in the graphics.
- **Locked studio graphics (owner 2026-12-10):** Intro, Játékvezetők, Csapatok összevetése, Csapatstatisztika, Extra (MKOSZ), Egymás ellen, Keret (tábla), Keret (fotókkal), Menetrend, Minitabella, Vezetőedző nyilatkozata, Forma, Forma (két csapat), Következik, **Kulcsjátékosok, Játékos-különleges (owner 2026-12-11)**; every other studio graphic is REVIEW (Keret tick list `sel.hideR` is locked again with Keret).
- Output transparent 1920×1080 PNG (studio templates; the two insert pages have a selectable output size, owner 2026-12-01); men and women never mixed; missing data flagged, never invented; freshness always visible.
- Frames: *Téglalap* outline + *kosárpálya* court, court edges on the frame's borders, move/scale as one; outline colours men `#0b9444`, women `#ef4036`.
- Name order: foreigners "Given SURNAME", Hungarians "SURNAME Given" (in every graphic that lists players).
- Forma look (no caption, at most a quarter of the picture); team-page tables: all Hunbasket stats reachable.
- Score bug zone: large only on ETO Basket (women) / Falco (men) broadcasts, small otherwise; graphics are fitted out of the zone automatically.
- Working agreement: branch + pull requests; the assistant merges only what the owner asked for, once finished, tested and CI green.
- Settled, do not re-raise: repository size / PSDs stay (2026-11-27); Supabase notes table left as is; `playbyplay.hu` DNS is never touched (the owner's e-mail runs on it).

## 5. Open items (short; full list in `docs/open-items.md`)
1. ~~Auto-update / version stamp~~ built as the admin "Frissítés most" button (fully automatic updates were not wanted).
2. statbuilt advanced stats: BUILT (see `docs/statbuilt.md`); open: the developer's answers (team report data, definitions, credit), the owner's approval of the proposed row names, a real live game test, women's pace constant 77.4 → ~75 after the answer.
3. Approve `soft` / `clear` looks → mark LOCKED.
4. First real OBS test on a live game; rotate the tunnel token.
5. Youth finals graphics (needs mkosz.hu data, not reachable from the sandbox).
6. Insert-page ideas, none asked for yet (`docs/open-items.md`): gradients for the Webshop boxes, a repeating "every N seconds" schedule for the plate / QR timers, hide switches and an unroll-direction / headline-below option for the Corner insert, the Webshop's edge-colour strips for the Corner panel.

## 6. Repo map (short; full text in `docs/repo-map.md`)
`index.html` + `css/dashboard.css` dashboard · `graphics/` studio (`js/` engine, templates, binders, app, overlay, livelinks…) · `data/` collected JSON · `scripts/` collectors · `tools/` PSD extraction, `serve.py` (static files + live relay + on-air state + global look), `live_server.py` (central-computer launcher) · `tests/` (unit, Python, browser) · `.github/workflows/` collectors + CI · `BROADCAST GRAPHICS/` the owner's PSDs · private, gitignored: `.live-server.json`, `.live-state.json`, `.live-config.json`, `.live-server.log`.
