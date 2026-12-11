# Gyors használati útmutató (közvetítőknek és grafikusoknak)

Két felület van, ugyanazon az oldalon:
* **Közvetítőhub** (főoldal): felkészülés – menetrend, tabella, csapatok, párharc, jegyzetek, hírek.
* **Grafika Stúdió** (`/graphics/`): adásgrafikák PNG-ben, az adatokból automatikusan kitöltve.

Telefonon és tableten mindkettő használható. Ha valami furcsán néz ki, a felső sávban a **„Nézet”** gombbal válthatsz automatikus, mobil és asztali nézet között.

## Meccs előtt (felkészülés)
1. **Bajnokságok** fül: a lista a legfrissebb eredménnyel kezd (utolsó 2 forduló), utána a következő 3 forduló. Csapatra szűrhetsz.
2. **Csapatok** fül: válassz csapatot → *Keret* (mezszám, nemzetiség, kor, poszt, magasság), *Statisztika* (minden Hunbasket-oszlop: átlag, összes, 40 perces; oszlopfejlécre kattintva rendezhető), *Rekordok és zónák*, *Mérkőzések*.
3. **Párharcelemző**: válaszd ki a két csapatot → **Meccslap** (egyoldalas, nyomtatható: összevetés, forma, kulcsjátékosok, sztori-javaslatok, játékvezetők ha már ki vannak írva). A közös **Jegyzetek** mezőbe a közvetítők közösen írhatnak.

## Grafikák (Stúdió)
1. Válaszd a bajnokságot (Férfi / Női).
2. **Adatok fül**: válaszd ki a meccset.
3. **Export fül → „Teljes csomag letöltése (ZIP)”**: a meccs minden grafikája egyben (intro, következik, összevetés, csillagjátékosok, mindkét csapat menetrendje, eredményei, statisztikája, játékvezetők ha vannak). A ZIP-ben van egy `_OLVASSEL.txt`: mi hiányzik, mennyire friss az adat, melyik képen van hiányzó érték.
4. Egyedi igény: **Sablon fül** → válassz sablont → **Mezők fül** → szöveg/szín/méret átírása, vagy **Elrendezés fül** → elemek húzása és „Mentés alapként”.
5. Játékos-különleges grafika: sablon *Játékos-különleges*, csapat és játékos kiválasztása, fotó feltöltése (áttetsző PNG), a sztori és a karrier-/egyéb oszlopok kézzel. Minden oszlophoz külön forrás: idei átlag, előző szezon, **bármelyik szezon kézzel**, karrier vagy az utolsó N meccs (oszloponként saját N-nel). Színek és árnyékok oszloponként; az **Alaphelyzet** gomb mindent visszaállít.
5b. Kulcsjátékosok: oldalanként választható, mit hasonlítson (idei átlag, utolsó N meccs, előző szezon). Ha egy játékos nem éri el a minimumot (meccs vagy dobás), a helyezése helyén `– (107.) *` áll: a kisebb szám az a hely, ahol az értéke a feltételeket teljesítők között állna.

## Kimeneti méret (mindkét betétnél)
A *Kimeneti méret (képarány)* szakaszban a teljes kép mérete választható: 16:9 (alap), 9:16, 4:5, 1:1, 4:3, 3:4 vagy egyéni szélesség × magasság. Az elemek helye px-ben marad, váltás után érdemes igazítani.

## Sarok betét (animált, `graphics/corner.html`; a Stúdió fejlécében: „Sarok betét”)
1. Felül a **címsor** (szöveg vagy kép), alatta egy panel **QR-kóddal (linkből is), képpel vagy videóval**.
2. A doboz színe **egyszínű vagy színátmenet**, a színek **hex kóddal** is beírhatók.
2e. A **kép / videó a panelen belül mozgatható és nagyítható** (*Nagyítás %*, *↔ ↕ %*, ↺), mint a Webshopnál.
2d. **Extra QR-kód** tehető a címsor és a kép / videó közé (jelölő + link). Ha a doboz **felülről jön be**, a sorrend megfordul: kép / videó, extra QR, szöveg (fentről lefelé); a *A szöveg helye* mezővel ez kézzel is állítható.
3. **Sarok** (4 közül) és **honnan jön be** (a sarok két szélének egyike) választható; vagy a **Szabad elhelyezés** jelölővel a doboz **közepének X és Y helye** (px) megadható, és bármelyik szélről bejöhet.
4. A **méret** állítható: szélesség és magasság külön, vagy az *arányos* jelölővel együtt; az *Az egész mérete %* mindent együtt méretez.
5. Mentés: kulcsszínes (magenta / zöld) kocka-kocka MP4 vagy átlátszó WebM OBS-hez, vagy PNG-kocka. Részletek: `graphics/README.md`, „Sarok betét”.

## Webshop betét (animált, `graphics/webshop.html`; a Stúdió fejlécében: „Webshop betét”)
1. Cím (szöveg vagy kép), QR-kód (kép) és a telefonra **fotók / rövid videók** – mindegyik cserélhető; a fotók / videók sorrendje, ideje, illesztése és nagysága külön állítható.
2. A tábla, a QR és a telefon **szélessége és magassága külön** megadható pixelben (alapból egyik sem hat a másikra; az *arányos* jelölővel a másik is arányosan követi), a dobozok belső színe és átlátszósága is.
2a. Minden elem (tábla, QR, telefon) **külön fel / le mozgatható** az *↕ eltolás px* mezővel (a többi nem mozdul; vízszintesen nem, hogy a szimmetria megmaradjon).
2b. **QR-kód linkből:** írd be a linket a *QR-kód* dobozba, Enter – a kód elkészül (feltölteni is lehet). A szakaszok fejlécére kattintva becsukhatók; az előnézet görgetéskor is látszik.
2c. **Videó a telefonban:** forgás közben az első képkockán áll, a telefon megérkezésekor indul, a végén az utolsó képkockán marad, és csak utána távozik a telefon.
3. **A teljes videó hossza** megadható (ezredmásodpercre is, pl. `12.345`).
4. **Videó mentése:** *Magenta* / *Zöld* háttérrel pontos, szaggatásmentes MP4 (kocka-kockánként számolja ki; kicsit tovább tart, mint a videó) – OBS-ben / vágóprogramban kulcsolható; *Átlátszó* háttérrel VP9 WebM OBS-hez (valós idejű felvétel, csak Chrome / Edge). Közben tartsd előtérben a lapot.
4b. **Elemek megjelenése:** a tábla, a QR és a telefon külön **elrejthető** (*látszik* jelölő), a tábla és a QR-kód pedig **időzíthető** (*megjelenik / eltűnik* másodperc a kör elejétől; üresen az egész körben látszik). A színek hex kóddal is megadhatók.
5. Függőleges (kb. 1080 × 2250 px) képek / videók töltik ki a telefon képernyőjét vágás nélkül. Részletek: `graphics/README.md`, „Webshop betét”.

## Dobástérkép animáció (`graphics/shotflow.html`; a Stúdió fejlécében: „Dobástérkép”)
1. Válassz **Játékos** vagy **Csapat** módot, ligát, majd a nevet (a *Keresés* mezővel gyorsabb).
2. A **Szezonok** sorban kipipálod, mely szezonok kerüljenek bele (*Mind* / *Egyik sem*). A *\*-gal* jelölt szezon becsült zónaeloszlású (a lövésszámok valódiak).
3. Beállítások: *Drón-kamera* (és *Erősség*), *Hirdetőtáblák* (a *Partnerek* listában partnerenként ki lehet pipálni), *Zónák %-a a végén*, saját fotó (*Saját fotó*, csak a böngésződben marad meg), méret (16:9, álló 4:5 és 9:16).
4. **Lejátszás**, majd **MP4 mentése** (képkockánként pontos) / átlátszatlan WebM / PNG állókép.
5. Az adatok hétfőn és pénteken reggel frissülnek (csak a folyó szezon).

## Újdonságok (2026-12-08 / 09)
- **Minitabella (korábban Egymás elleni tabella):** új grafika a Stúdióban – 2–6 csapat mini tabellája (azonos győzelemszámnál a mini tabella dönt: előbb az egymás elleni győzelmek, azonosnál a mini tabella pontkülönbsége). Lásd a README-ben.
- **Logósor** a Forma / Egymás ellen / mini tabella / Következik grafikán: a panel alatt középen, alapból ki van kapcsolva (pipa az elemlistában).
- **Partner logó az élő grafikákon:** az admin linken, minden élő grafikának külön (sarokhoz kötve, együtt mozog a grafikával); a közvetítők nem érik el.
- **Dobástérkép:** ovális lelátó; a BEDOBOTT / KIHAGYOTT mérő kisebb és a név és az évad doboz közti rész közepén áll; a játékos neve szerkeszthető (külföldieknél *Keresztnév ↔ vezetéknév* gomb, a böngészőben marad meg).
- **Keret (tábla):** a mezszám akkor is a név középvonalán marad, ha a *Mezszámok (%)* értéket változtatod. **Játékvezetők:** a három név 8 pixellel lejjebb áll, hogy az ékezetek ne érjenek a keretbe.

## Újdonságok (2026-12-10) – a lezárt grafikák
- **Lezárt (LOCKED) grafikák:** Intro, Játékvezetők, Csapatok összevetése, Csapatstatisztika, Extra, Egymás ellen, valamint (ezen a napon) Keret (tábla), Keret (fotókkal), Menetrend, Minitabella, Vezetőedző nyilatkozata, Forma, Forma (két csapat), Következik.
- **Keret:** a kézi módosítások csapatonként megmaradnak; ha visszaválasztod a csapatot, automatikusan visszajönnek.
- **Menetrend:** egy európai meccs egy sor (a kézzel felvitt meccs lecseréli az automatikus FIBA-sort).
- **Nemzetközi eredmények:** automatikusan jönnek (FIBA, naponta háromszor); kézzel nem kell beírni.
- **Minitabella:** *Méret és színek* rész: tartalom mérete, szövegfajtánként külön betűméret, betűszín és körvonal-/árnyékszín (színkóddal), sormagasság és oszlopszélesség. Minden szövegmezőnél külön színkód- és körvonaldoboz is van.
- **Forma / Forma (két csapat):** csapat- vagy meccsváltáskor a kézi beállítások törlődnek; külföldi ellenfélnél a sorozat logója látszik, rajta a csapat neve.
- **Következik:** kipipálható háttér (pálya + szegély), alapból ki van kapcsolva.
- **Vezetőedző nyilatkozata:** a nagyra méretezett fotó is megfogható és külön mozgatható.
- **Középvonal-szabály:** egy sor szövegei közös középvonalon állnak, bármekkora a betűméretük.

## Ha valami nem stimmel
| Jelenség | Mit jelent | Mit tegyél |
|---|---|---|
| „Régi adat” figyelmeztetés | a forrás 48 óránál régebbi | nézd meg a Hunbaskeren; szünet idején normális |
| „—” a grafikán | hiányzó adat | írd be kézzel a Mezők fülön, vagy hagyd üresen (ne találgass) |
| Nincsenek játékvezetők | még nem írták ki | a Hunbasket csak a meccs előtt publikálja őket |
| Európai meccs nincs a listán | a FIBA-oldalon még nincs, vagy nem FIBA-sorozat (pl. Magyar Kupa) | Adatok → „+ Kupa-/európai meccs” vagy Excel |
| Csapatnév nem ismerhető fel Excelben | nem egyezik egy NB I/A klubbal | az importálás előnézete piros listában mutatja, javítsd a nevet a fájlban |
| Furcsa elrendezés telefonon | | Nézet gomb → asztali |

Részletek: `graphics/README.md`.
