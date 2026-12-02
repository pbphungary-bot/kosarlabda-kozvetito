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

## 2. Where we stopped (2026-12-01)
- **Merged on `main` (owner's session of 2026-11-30, PRs #72–#74):** the **admin-key lock** of the team comparison look (one global look on the server, `/live-config`, only the owner's admin link changes it; the central computer needs a restart to get it); the stat numbers of the team comparison get a **1.5 px outline in their box's colour** (black on a tie) in the `outline` and the see-through `clear` look; the header's **big score boxes have no fill** (court shows through).
- **Version stamp + admin "Frissítés most" button (2026-11-30, owner's choice of the update ideas):** built, see `docs/live-system.md` 5d; the central computer needs one manual restart to get it; the `clear` look is still undecided (owner has not tested it yet).
- **statbuilt advanced stats BUILT (2026-12-01, branch `claude/focused-dirac-vkihwr`, REVIEW):** server `/stat?gid=` (`tools/statbuilt.py`: token only in the private `.live-server.json` / env, one upstream request per game every 10 s, stale copy on failure) + the live graphic **Haladó statisztika** (`livex`: the team comparison's look with 85 tickable stats in 8 groups, builder ticks, own link, overlay) – details `docs/live-system.md` section 5e. The central computer needs `python tools\live_server.py --statbuilt-token <token>` ONCE (remembered, never printed). Next: the owner's look / stat verdict. Earlier note: **statbuilt API (2026-12-01, PRs #83–#85 merged):** the owner's advanced-stats API was probed and its notes recorded (`docs/open-items.md` "statbuilt API"): **permission from the developer is granted**, the source refreshes every 5 s, we poll at most every 10 s, the token (same for all games) is a secret and is never in the repo (the next session needs the owner to paste the API address again), game ids = FullField ids. **`data/statbuilt_games.json`** holds the verified game-id lists of NB I men (182) and women (110) 2026-27 regular season; playoff / cup ids come later. Next: a fresh `/start` session – server-side fetch + cache, then the first graphic (the owner picks the stats and the look). Environment note: `fullfield.info` was added to this project's allowed network hosts on 2026-12-01 (not needed any more; may be removed).
- **Insert pages (2026-11-30 / 12-01, owner's session, PRs #78–#82 merged):** the **Corner insert** (`graphics/corner.html`, REVIEW, owner: "we can build it but do not mark it locked"): headline + QR / picture / video panel, solid / gradient hex colours, corner or free placement by the middle point (px), entry side, optional extra QR between headline and picture, mirrored order when it comes in from the top, size (also proportional), picture zoom / shift inside the panel. The **Webshop insert** was reopened for one round at the owner's request (hex fields, hide ticks, plate / QR timers; stays LOCKED). **Both pages** have a selectable output size (16:9, 9:16, 4:5, 1:1, 4:3, 3:4, custom). Details: `docs/graphics.md`. The owner tried it on his machine: Webshop good, transparent WebM smooth; the Corner insert awaits his verdict.
- **Webshop insert (2026-11-30, owner's session, PR #78 merged, then LOCKED):** interface review done (closeable sections, sticky preview, unlinked width/height + optional proportional tick, per-part Y shift, QR from a link, video first-frame → play → last-frame). The owner tested it on his machine: all good, transparent WebM smooth. He wants to build a similar graphic next (he will show what he means).
- **Docs split (2026-11-30):** `MANIFEST.md` and `CLAUDE.md` were cut down to a front page; nothing was deleted, everything moved to `docs/`.
- **Next real test (not done yet):** a live game in OBS from the fixed link on the central Windows computer with the newest version. The central computer must be restarted to get any update (`docs/live-system.md`, section 5d).
- **Awaiting the owner:** Corner insert (REVIEW), `soft` / `clear` team looks (the owner uses `clear`; approve → mark LOCKED), the `numbers` look (experiment), `livestat` (REVIEW), older REVIEW rows in `docs/graphics.md`; rotate the Cloudflare tunnel token (pasted into a chat once) when no broadcast runs.
- **Ideas not built (details in `docs/open-items.md`):** the central computer updates itself / the builder shows its code version (proposed 2026-11-30, the owner has not decided); extra live stats (pace, drought, points off turnovers) once the owner has the statbuilt.com API; own graphic ideas listed there.
- Working style the owner wants: short sessions, one feature per session, restate the rule first, show a picture before building more, desktop only, no rework of LOCKED items. Only the owner and the assistant act on GitHub: a merge the assistant did not make is the owner's.
- Start a session with `/start <task>`, end with `/finish`.

- **Owner's default ticks + foldable stat categories (2026-12-02, branch `claude/focused-dirac-vkihwr`):** the admin builder's ticks are the universal default for games without own ticks (`docs/live-system.md` 5e); advanced-stat categories fold away. Labels renaming waits for the owner's in-house decision.

- **Black-and-white court background (2026-12-02, owner asked for all live graphics):** global admin setting, default colour; `docs/live-system.md` 5e. REVIEW.

- **Owner's names + hiding (2026-12-02, branch `claude/focused-dirac-vkihwr`, PR 1 of 2):** advanced-stat renames per the owner's list, empty rows hide themselves, admin off-list; the projected score **HA ÍGY FOLYTATJUK** is in the same PR (backtested on 41 finished games, `docs/live-system.md` 5e). Names of the "after …" family are proposals awaiting approval.

## 3. What exists and its status (one line each)
- **Studio graphics (20 per league), `docs/graphics.md`:** LOCKED: Intro, Csapatstatisztika (player table), Forma (+ two teams), Egymás ellen (look), Extra, live team comparison, live three leaders. REVIEW: Csapatok összevetése, Kulcsjátékosok, Eredmények / Menetrend, Játékos-különleges, Keret (táblás / fotókkal), Következik, live player insert, Vezetőedző nyilatkozata (coach), Játékvezetők.
- **Output size (2026-12-01):** both insert pages can render 16:9 / 9:16 / 4:5 / 1:1 / 4:3 / 3:4 / custom instead of only 1920 × 1080 (`docs/graphics.md`).
- **Corner insert** (`graphics/corner.html`, 2026-11-30): REVIEW – headline bar + QR / picture / video panel in any corner, solid or gradient hex colours, entry side per corner, sizes (also proportional), same export as the Webshop; details `docs/graphics.md`.
- **Webshop insert** (`graphics/webshop.html`): **LOCKED (owner 2026-11-30: works well on his machine, transparent WebM looks fantastic, no stutter)** – animated, MP4 / transparent WebM export; do not rework unless asked. Round 4 (2026-11-30): closeable sections, sticky preview, width/height unlinked, QR from a typed link, video holds first frame → plays when the phone has arrived → holds last frame → phone leaves.
- **Live on air (OBS), `docs/live-system.md`:** built and running; one fixed link per game + one per live graphic, the builder `graphics/live.html` is the on-air controller, the team comparison look is the owner's global setting (admin link); first real OBS test on a live game still pending.
- **Közvetítőhub, `docs/dashboard.md`:** LOCKED: Menetrend, Csapatok tab; REVIEW: Meccslap, logo line; mobile PARKED.
- **Data, `docs/data.md`:** Hunbasket primary, FullField Excel override, collectors in GitHub Actions; nothing is invented, freshness shown.

## 4. LOCKED decisions (one line each – full text in `docs/locked.md`)
- League Gothic Regular/Italic only, everywhere in the graphics.
- Output transparent 1920×1080 PNG (studio templates; the two insert pages have a selectable output size, owner 2026-12-01); men and women never mixed; missing data flagged, never invented; freshness always visible.
- Frames: *Téglalap* outline + *kosárpálya* court, court edges on the frame's borders, move/scale as one; outline colours men `#0b9444`, women `#ef4036`.
- Name order: foreigners "Given SURNAME", Hungarians "SURNAME Given" (in every graphic that lists players).
- Forma look (no caption, at most a quarter of the picture); team-page tables: all Hunbasket stats reachable.
- Score bug zone: large only on ETO Basket (women) / Falco (men) broadcasts, small otherwise; graphics are fitted out of the zone automatically.
- Working agreement: branch + pull requests; the assistant merges only what the owner asked for, once finished, tested and CI green.
- Settled, do not re-raise: repository size / PSDs stay (2026-11-27); Supabase notes table left as is; `playbyplay.hu` DNS is never touched (the owner's e-mail runs on it).

## 5. Open items (short; full list in `docs/open-items.md`)
1. ~~Auto-update / version stamp~~ built as the admin "Frissítés most" button (fully automatic updates were not wanted).
2. Extra live stats from the **statbuilt API** – first graphic BUILT (`livex`, REVIEW, see section 2); older text: the API arrived 2026-12-01 and was probed (what it contains, the rules, open questions: `docs/open-items.md` "statbuilt API"); the game-id lists of NB I men (182) and women (110) are recorded and verified (`data/statbuilt_games.json`); the developer's permission to use the data is granted and the source refreshes every 5 s (we poll at most every 10 s); next: a fresh session with `/start`, the owner says which advanced stats go on air first (playoff / cup ids come later).
3. Approve `soft` / `clear` looks → mark LOCKED.
4. First real OBS test on a live game; rotate the tunnel token.
5. Youth finals graphics (needs mkosz.hu data, not reachable from the sandbox).
6. Insert-page ideas, none asked for yet (`docs/open-items.md`): gradients for the Webshop boxes, a repeating "every N seconds" schedule for the plate / QR timers, hide switches and an unroll-direction / headline-below option for the Corner insert, the Webshop's edge-colour strips for the Corner panel.

## 6. Repo map (short; full text in `docs/repo-map.md`)
`index.html` + `css/dashboard.css` dashboard · `graphics/` studio (`js/` engine, templates, binders, app, overlay, livelinks…) · `data/` collected JSON · `scripts/` collectors · `tools/` PSD extraction, `serve.py` (static files + live relay + on-air state + global look), `live_server.py` (central-computer launcher) · `tests/` (unit, Python, browser) · `.github/workflows/` collectors + CI · `BROADCAST GRAPHICS/` the owner's PSDs · private, gitignored: `.live-server.json`, `.live-state.json`, `.live-config.json`, `.live-server.log`.
