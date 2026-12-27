# Youth competitions (utánpótlás) – plan, 2026-12-27 (PLANNING ONLY, nothing built yet)

Owner session 2026-12-27 (start of the session: "leave the Hungarian Cup as it is, move on to the Youth competitions … we are just PLANNING"). Everything here is a decision or a finding; **no code, data file or graphic exists yet.** Scope decided by the owner: **only the "A" finals (Nyolcas Döntő, 8 teams)** of 7 competitions; the "B" finals are an option, not planned. Boys and girls always separate; every competition is handled the same way. Desktop first, Hungarian UI, League Gothic only.

## 1. The 7 competitions (rules: *Nemzeti Utánpótlás Bajnokságok Versenykiírása 2026/2027*, the owner's PDF, not stored in the repo)

| Competition | Rules name | Site code (`mkosz.hu/utanpotlas/x2627/<code>/`) | Born from | Final format | Colour (border) |
|---|---|---|---|---|---|
| U21 boys | MFB – Morgen Ferdinánd Emlékbajnokság | `hunu20_ply` (finals); league tables `hunu20`, `hun2au20`, `hun2bu20` under `mkosz.hu/bajnoksag/x2627/` | 2006-01-01 | 8 teams, 3 days, knockout (annex VI) | `#c61611` |
| U19 boys | NJB junior (boys) | `hunu18` | 2008-01-01 | 8 teams, 3 days, knockout (annex V.1) | `#cc7610` |
| U18 girls | NJB junior (girls) | `whunu18` | 2009-01-01 | same | `#962267` |
| U16 boys | NKB kadett | `hunu16` | 2011-01-01 | same | `#25aae2` |
| U16 girls | NKB kadett | `whunu16` | 2011-01-01 | same | `#df1f91` |
| U14 boys | NSB serdülő | `hunu14` | 2013-01-01 | 8 teams, **4 days**: two groups of 4, crossover, placement games (annex IV) | `#039445` |
| U14 girls | NSB serdülő | `whunu14` | 2013-01-01 | same (annex III) | `#059d90` |

- **The code never gives the age group** (`hunu18` = U19 boys, `hunu20` = U21 boys; old codes were kept when the age limits rose): the table above is hand-written config, never derived.
- Colours: owner's hex codes (2026-12-27); `962267` is also the name of the frame layer in the owner's U18 girls PSD, `cc7610` is the orange border of the KASI / Kecskemét PSDs. **Only the border takes the competition colour**, the red-to-green basketball texture stays. Per-competition colour box + hex field + reset ("Hivatalos szín"), like the cup's `cupBorder`.
- Other site codes seen (NOT in scope): `hunu12` Gyermek Kupa, `hunu11` Kenguru Kupa, `hunu14_3x3`, `whunu14_3x3`, `hun_ukuk`, university leagues.
- 3-day "A" final schedule (annex V.1, MFB annex VI): day 1 quarter-finals 10:00 / 12:30 / (opening) / 15:30 / 18:00 (pairings by seed: 4–5, 1–8, 3–6, 2–7), day 2 semi-finals 10:00 / 12:30 / 15:00 / 17:30, day 3 placement games 9:00 (7th), 11:30 (5th), 14:00 (3rd), 16:30 (final). **Dates and venues are set 1–3 weeks before each final** (owner) – never invent them; the calendar is the "Utánpótlás Versenynaptár 2026/27" (not given yet). 2025/26 dates for reference: U18 girls 17–19 Apr, U19 boys 24–26 Apr, U16 boys 15–17 May, U16 girls 22–24 May, U14 girls + boys 28–31 May, U21 boys 29–31 May.

### Who reaches the "A" final (rules, owner's quotes 2026-12-27)
- **U21 boys (MFB):** regular-season places 1–4 of the NB I. A group, places 1–2 of the NB I. B Piros group, plus the two crossover winners (KJ1: A 5th – Zöld 1st; KJ2: A 6th – Piros 3rd; the B-group team hosts the first game). Quarter-finals (annex VI): Piros 1 – A4, A1 – KJ2, Piros 2 – A3, A2 – KJ1.
- **U19 boys / U18 girls:** the Piros group (5 teams: Felsőház A + B places 1–2 and the KJ1 winner [A 3rd – B 3rd]) and places 1–3 of the Fehér group (KJ1 loser, A 4th, B 4th, KJ2 winner [A 5th – C 1st], KJ3 winner [B 5th – D 1st]).
- **U16 boys / girls:** the whole Piros group (6 teams: Felsőház A + B places 1–3) and places 1–2 of the Fehér group (A 4–5, B 4–5, KJ1 winner [A 6th – C 1st], KJ2 winner [B 6th – D 1st]).
- **U14:** boys – Főtábla FA places 1–4 + FB and FC places 1–2; girls – Főtábla I places 1–4 + J and K places 1–2. **Far from a clear picture (owner: "you cannot really do that for the U14"); the U21 and U14 fields also fill in around February.**

## 2. The source: mkosz.hu youth pages (read 2026-12-27, reachable from the sandbox)

- Competition page `…/utanpotlas/<season>/<code>/` (season `x2627`; the same address works for every past season back to 2008/09). A phase list ("Szakaszok"): Előselejtező, Selejtező, Kiemelt Regionális csoport(ok), Alapszakasz – Főtábla "A".."D" csoport, Keresztjáték, Rájátszás – Zöld "A"/"B" / Fehér / Piros csoport, "B" Döntő, **Döntő** (= the A final).
- **The number after the slash is a phase id** (`…/whunu16/10187`). Ids differ every season but are fixed within one. 2025/26 whunu16: Döntő `9642`, "B" Döntő `9641`; 2026/27: Döntő `10187`, "B" Döntő `10186`. The phases are in the same order every year, so **match phases by NAME read from the page, never hard-code ids**; the list can change (2025/26 had "Kiemelt Regionális – Közép" and "Regionális döntő a főtáblához", 2026/27 does not; U19 boys names them "Regionális Kiemelt Nyugati/Keleti csoport", "Főtábla - "A" csoport" with a dash).
- The Döntő phase page (when filled) lists the 8 teams, every game with date, score, referees and the venue (2025/26 U16 girls: DVTK Multifunkciós Sportcsarnok, Miskolc). It is empty until the field is known.
- **Team id = the stable key, the name is a label.** Team link `/csapat/<season>/<code>/<team id>/<slug>`; id `2198` was "UNI GYŐR NKA TSE/A" in 2025/26 and is "ETO Basket" in 2026/27 (same id, new name). The suffix of a name (`/A`, `/B`, `/M`) marks a club's first / second / other team – each has its own id. Cooperation agreements (rules 4.19–4.21) mean a youth team can play under another club's name; foreign-country teams are allowed (4.4).
- **Logos (site):** `https://hunbasketimg.webpont.com/art/logo/<season>-<team id>.gif` (about 110 × 70 px GIF; host already allowed). Mostly identical across seasons. Missing → the site shows `placeholder_team.png`: show a missing logo as missing, never invent one. **The owner's own logo files take priority** (see 5).
- Group standings: the phase page has a standings table (header `H · Csapat · M · % · Pt · Gy · V …`, the team name is followed by stray text – strip it) and the full result matrix at `…/tabella-matrix/<season>/<code>/<phase id>` (home team in the row, `home-away` score in the cell). Keresztjáték phase page: one block per target ("Keresztjáték a Piros / Fehér / Zöld csoportba kerülésért"), two legs per pair.
- **Team statistics page** `…/csapat-statisztika/<season>/<code>/<team id>` (+ `/<phase id>` for one phase): per phase the tables *Átlag* (per game), *Összes* (totals, last row **Összesen = the team total**, e.g. 196 points / 600 minutes), *40 perces átlag*; at the bottom *Összesített statisztika (az összes szakaszt figyelembe véve)* = player averages over all phases (columns M., K., P., shot zones with S/K/%, büntető, lepattanó, labda, fault, Gp, blokk, VAL, Idő). **Site bug: the "Összesen" row of the *Átlag* table is all zeros → compute the team's per-game average from the *Összes* total ÷ games; percentages from the summed makes / attempts, never averaged.**
- Team page `/csapat/<season>/<code>/<id>/<slug>`: squad (number, name, birth year, position like `1-2`, height, weight), club (legal name, address, hall), head coach; link to the schedule and statistics pages. **Not checked yet:** an assistant coach, the captain mark (©) – if the page has none, the line stays empty / typed by hand (like the coach graphic).
- Live youth boxscores already work (`hunu18_…` / `whunu16_…` netcasting codes). FullField keeps the statistics of the national main table and the finals (rules 19.4 "Fullcourt"); **no statbuilt game ids for youth yet** (`docs/statbuilt.md`).

## 3. "Who would be in the final if it were held today" – the fixed-or-open view (owner idea 2026-12-27)

For each competition compute, from the group tables, the Keresztjáték results and the rules in section 1, which teams are **fixed**, which spots are **open** and between whom. Open spots show "to be decided", never a guess; a tie at the cut line is resolved by the owner's rule, and the graphic/UI says what decided it.

- **Tiebreak (owner 2026-12-27, same as the NB I A; already implemented in `graphics/js/tiebreak.js`):** teams level on wins → the mini table of the tied teams only (their games among themselves): wins first, then the point difference of the mini table, then points scored. Checked 2026-12-27 on every tie of the four junior / cadet competitions: the result always equalled the site's order.
- **Keresztjáték two-leg winner:** assumed to be the total points of the two legs (the PDF only says "oda-visszavágó"); **to be confirmed**. Odd data: U19 boys KJ3 leg 1 Zsíros Akadémia/A – MEAFC U19/A is shown as 70–70 (not a real basketball score; leg 2 MEAFC 87–81) – check the game page before relying on it.
- **Snapshot 2026-12-27 (a reading, NOT data in the repo; it will change):**
  - **U21 boys (regular season ~12–14 games played):** in on the tables – SZEDEÁK, Sopron KC, Budapesti Honvéd, NKA Universitas Pécs (A group 1–4), Újbuda MAFC, PVSK-Panthers (B Piros 1–2). KJ1 DEAC (A 5th) – Százhalombattai KSE (Zöld 1st); KJ2 Egis Körmend (A 6th) – Peka Bau-MEAFC Wolves (Piros 3rd).
  - **U18 girls – Piros complete:** Csata DSE, Darazsak Sportakadémia, BEAC-Újbuda KA/A, DVTK Akadémia/A + KJ1 winner NKA Pécs U18 Leány (139–110 over ETO Basket). Fehér (3 of 5 go through): ETO Basket, KSC Szekszárd, Óbudai Kaszások/A-CELLECT, KJ2 winner Vasas Akadémia/A, KJ3 winner Vasas Akadémia/B (128–127).
  - **U19 boys – Piros complete:** DEAC KA U19, Kecskeméti KA U19/A (2nd on the mini table +32 over BasketBaja), Vasas Akadémia, AKMÉ Körmendi Törpördögök/A + KJ1 winner NKA Pécs U19 Fiú (126–115 over BasketBaja SE). Fehér: BasketBaja SE, Budapesti Honvéd SE/A, KASI/A, KJ2 winner Soproni Sportiskola KA U19/A, KJ3 open (see above).
  - **U16 girls – Piros (6) fixed:** Csata DSE/A, NKA Pécs U16 Leány/A, Vasas Akadémia/A, DVTK Akadémia/A, Darazsak Sportakadémia, BEAC-Újbuda KA/A. **U16 boys – Piros (6) fixed:** NKA Pécs U16 Fiú/A, MAFC/A, Vasas Akadémia/A, Óbudai Kaszások/A, Soproni Sportiskola KA U16/A, DEAC KA U16 (B group 2nd–4th were three teams at 6–4: Soproni +25, DEAC +16, Honvéd SE/A −41 → Honvéd out). The two Fehér places of both U16 competitions come from the KJ1 / KJ2 games, **not read yet**.
  - **U14:** not attempted.

## 4. Graphics (the owner has them as PSDs; owner: "I have every kind of graphics for the finals, with a few tweaks")

Received 2026-12-27 (read-only look, not extracted, nothing added to the repo; **never run `tools/psd_extract.py` without `--only`**): U18 girls 2024/25 final-eight in Pécs – intro (one game: title, date + round, venue, two crests, names), *Negyeddöntők programja*, *Keresztjáték programja* (5th–8th place + semi-finals), *Helyosztók programja* (7th, 5th, bronze, final); plus 2025/26 *Utánpótlás döntők időpontjai* (the 7 final dates with winner + crest), a team season graphic (*KASI eredmények*: overall record, record against the final-eight opponents, every game by phase), a player averages table (*Kecskemét Stat*: M, P/M, LEP/M, GP/M, SZ/M, VAL/M, PERC/M, the team's best value in each column green) and a squad graphic (*DEAC keret*: crest, team name, head coach, assistant coach, number / name / position / height / birth year, captain ©).

Decisions (owner 2026-12-27):
- **League Gothic** only ("ofc"); the PSDs use Manufaktur, the studio does not.
- **One frame design for all 7 competitions**, only the border colour differs (section 1). The PSD frame (burgundy-green basketball texture, rounded border) is a second frame type next to the court frame; hidden men's frame layers exist in the PSD.
- **Partner strip: Hunbasket · the competition's own logo · Play By Play. No Tippmix on any youth graphic and in no competition title** (hard rule for the whole youth area). The owner supplies the 7 competition logos.
- Programme graphics show a time until the game is played and the score afterwards; a missing score is never invented. Titles of the rounds ("A 7. helyért", "Bronzmérkőzés", "Döntő" …) come from the rules; names, crests, times, scores, title (competition + season) and venue from the site data.
- 4-day U14 finals need a group-table graphic in addition (annexes III / IV).
- The "record against the final-eight opponents" line of the season graphic can only be counted when the eight teams are known (until then "to be decided").
- A youth tab like the cup tab (competition → game → team) is the likely shape; the cup's pairing graphics (Intro, Következik, team comparison, head to head, form, squad …) are reused where a youth version is not needed.

## 5. Logos

The owner supplies **a large set of club logos and the 7 competition logos** (transparent PNG preferred; named by site team id or club name; the repo is public, so they become visible). They override the site's small GIFs; the site logo is the fallback; a team with neither shows as missing. The 8 club logos inside the 2024/25 PSD (DVTK, Csata, UNI Győr, Vasas, Óbudai Kaszások, Zsíros Kőbánya, BEAC, NKA Pécs) can be extracted from the smart objects. Logo matching must be by **team id**, not by name (renames, `/A` `/B` suffixes, cooperation teams).

## 6. Build plan (in this order; one feature = one PR)

1. Config (7 competitions: code, label, league, age group, colour, logo) + collector that reads the competition pages by phase NAME, keyed by team id, into one data file per competition and season (empty Döntő phase = flagged "not yet known"), scheduled like the other collectors. Test against the complete 2025/26 pages (frozen fixtures), then point it at 2026/27 unchanged.
2. The fixed-or-open view (section 3) with the shared tiebreak.
3. Team statistics (team totals per phase, summed over the chosen phases, default all) → team comparison + player averages graphic.
4. The youth tab and graphics from the owner's PSDs (frame, strip, colours), then the squad / results / dates graphics.
5. Later: live graphics for the finals (needs the youth game ids), a bracket graphic, the "B" finals.

## 7. Open questions (also in `docs/open-items.md`)

The tweaks to the owner's PSD graphics; whether other finals graphics exist beyond the eight above; the 7 competition logos and the club logos; the Versenynaptár (dates); confirm the two-leg rule (total points); assistant coach / captain on the team page; the Keresztjáték results of the U16 Fehér group and the U19 boys KJ3 game; whether the "B" finals are wanted.
