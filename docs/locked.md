# LOCKED decisions (full text)

Detail file of the project record. The short front page is `MANIFEST.md`; the text below was moved there unchanged.

## 5. LOCKED decisions (do not revisit without being asked)
- Fonts: **League Gothic Regular/Italic only, everywhere in the graphics** (owner's rule; this also covers the men's referee graphic although its PSD uses Satoshi).
- Output: transparent 1920×1080 PNG (studio templates; the Webshop and Corner insert pages have a selectable output size, owner 2026-12-01); men and women never mixed; missing data flagged, never invented; data freshness always visible.
- **Frames:** every graphic frame is a shape = *Téglalap* (outline, freely resizable) + *kosárpálya* (court, locked aspect ratio). The court's upper and lower edge sit on the frame's upper and lower border, centred on the frame's axes; if the frame is wider it grows to cover. Court + outline move/scale as one unit. Outline colours: **men `#0b9444`, women `#ef4036`**.
- **Name order:** foreigners "Given SURNAME", Hungarians "SURNAME Given"; surname highlighted in capitals on photo cards. (Smuda is not Hungarian.)
- Forma look (see table), no text caption, never larger than a quarter of 1920×1080.
- Team-page / stat tables: "all the stats available on Hunbasket should be reachable".
- Working agreement: work on a branch, open PRs; the assistant may merge **only** what the owner asked for, once it is finished, tested and CI is green (owner decision 2026-11-23) – nothing unrequested; CI (unit + browser tests) must be green; docs (this file, README) updated with every change.

- **Score bug zone (owner 2026-11-24):** the broadcast carries the broadcaster's score bug bottom-right in two sizes – **large only on ETO Basket (women) and Falco (men) broadcasts, small for all other partners** ("as of now"; list `LARGE_BUG_CLUBS` in `templates.js`). The difference between the two bugs is the origin of the feed (ETO/Falco hand-camera production). Studio setting *Eredményjelző* (automatikus by the host club of the chosen match / live game, nagy, kicsi, nincs); unknown host → large zone. **Every graphic with a panel is fitted out of the zone automatically** (shift up / left or a slight shrink: comparison, key players, results, schedule, coloured rows, intro, player special (women), referees; the rest are untouched) – rule and numbers in `DESIGN-SYSTEM.md`, unit test `tests/safezone.test.mjs` audits all templates. Open: graphics without a panel shape (Következik, Extra) are not fitted (they sit outside the zone).

- **Webshop insert, round of 2026-12-01 (owner asked for more work on it):** hex fields for all colours, hide ticks per object and appear / disappear seconds for the plate and the QR tile were added; the rest stays exactly as locked. **Webshop insert (owner 2026-11-30):** `graphics/webshop.html` (title plate + QR + phone with photos / videos, closeable sections, per-part size and Y shift, QR from a link, video holds first / last frame, MP4 key-colour + transparent WebM export) is finished and approved; details in `docs/graphics.md`. The frame-by-frame transparent export idea in `docs/open-items.md` is no longer needed.
