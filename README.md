# Stellar Command – Velení SGC

Česká browserová strategická hra ve světě Hvězdné brány, inspirovaná SGWG
(Stargate Webgame) a přizpůsobená na mobil. Aktuální verze **36**.

**Hraj online:** https://lamanet007-cmd.github.io/SG/ (GitHub Pages, zdarma,
bez vlastního build workflow a bez artefaktů).

## Spuštění
- Node.js 18 nebo novější
- `npm install`
- `npm start`
- Otevři `http://localhost:3000`

## Kontroly
- `npm test` – automatické testy herního jádra
- `npm run check` – syntaktická kontrola JavaScriptu

## Verze 20 – jako SGWG, na mobil, s AI
- **Výběr rasy:** 16 ras (Spojená Země, Goa'uldi, Wraithové, Asgardi, Antikové,
  Ori, Replikátoři…) s bonusy na těžbu, armádu, výzkum, diplomacii a morálku.
  Ostatních 15 ras řídí AI offline v prohlížeči – žádný server, účet ani placené API.
- **3 galaxie** (Mléčná dráha, Pegasus, Ida), sektory, planety s typem a bonusem,
  hegemonie galaxií.
- **Kolonizace:** neutrální planety, volba zdrojové planety a počtu osadníků,
  cena od 500 Naquadahu / 250 Trinia. AI kolonizuje stejně.
- **Budovy na každé planetě:** doly, elektrárna, bydlení, kasárny, loděnice,
  laboratoř, hvězdná brána. Fronta staveb s časem, denní limit 5 staveb na planetu,
  stavby i výroba pokračují po zavření hry (offline strop 8 hodin produkce).
- **Výzkum:** zbraně, štíty, hyperpohon, urbanizace, těžba.
- **Armáda:** pěchota, univerzálové a lodě se jmény podle rasy, fronta výroby,
  kapacita kasáren/loděnic, žold a morálka, flotily ovládané +/− tlačítky.
- **Útok:** 8 strategií (Sevření, Spálená země, Sebevražedný útok…) s modifikátory,
  průzkum odhalí obranu, kořist a připojení dobyté planety, bojová hlášení.
- **AI tahy:** každou minutu AI kolonizuje, zbrojí, válčí mezi sebou, posílá
  obchodní nabídky a diplomatické zprávy a po ochranné lhůtě může s varováním
  zaútočit i na hráče. Obchod nabídky přijmout/odmítnout + vlastní směna surovin.
- **Mobilní UI:** spodní navigace (Domů / Planety / Stavby / Armáda / AI),
  velké karty a tlačítka, počty přes +/−, žádné tabulky ani psaní čísel.
- **Save:** nový klíč v20, migrace z v19/v18/v17 zachová suroviny, planety,
  výzkum i jednotky; rasu si hráč vybere při prvním spuštění v20 bez ztráty postupu.

## Verze 21 – hrdinové, obchod, diplomacie, nový design
- **Hrdinové:** každá rasa má 5 hrdinů (inženýr, velitel, diplomat, správce,
  průzkumník; u Země Carterová, O'Neill, Daniel, Teal'c, McKay). Start se 2,
  další za suroviny/fragmenty, max 3 aktivní, přiřazení na planetu/flotilu/
  impérium, XP a levely. Bonusy se počítají do výroby, rychlosti staveb i
  výroby jednotek, výzkumu, obchodu, diplomacie, boje a kolonizace.
- **Obchod:** živý trh s cenami Naquadahu a Trinia, grafem vývoje, nákupem/
  prodejem přes +/−, smlouváním o AI nabídky, obchodními trasami z paktů
  (pasivní příjem, válka trasu ruší) a nákupem jednotek od AI.
- **Diplomacie:** vztahy −100..+100, válka/neutrální/pakt o neútočení/
  obchodní pakt/aliance, dary, tribut, mír, vyhlášení války, AI návrhy paktů.
  Spojenec neútočí, porušení paktu zhorší vztahy se všemi.
- **Design:** vizuální karty planet, hrdinové s avatary a XP pruhem, suroviny
  v pilulkách včetně příjmu/min, graf ceny, barevné vztahy, spodní navigace
  Domů / Planety / Stavby / Armáda / Hrdinové / AI (Obchod/Diplomacie/Zprávy).
- **Save:** nový klíč v21, migrace z v20 zachová rasu, suroviny, planety,
  budovy, výzkum, jednotky, flotily i zprávy; hrdinové, vztahy a trh se
  inicializují při prvním spuštění v21.

## Verze 22 – grafika A+B (brána + mapa)
- **Hvězdná brána na Domů:** velký svítící kruh s chevrony a hladinou, uprostřed
  domovská planeta a rasa, pod ním produkce, hegemonie a morálka. Animace
  otevření brány při kolonizaci a útoku (respektuje prefers-reduced-motion).
- **Galaktická mapa v Planetách:** SVG mapa galaxie se spojnicemi, planety jako
  uzly obarvené podle vlastníka/rasy, velikost podle obyvatel, popisky, legenda
  a souhrn; ťuknutí na planetu otevře její kartu s akcemi. Seznam planet zůstává.
- **Filmové karty:** ikony budov, jednotek, výzkumu a spodní navigace kreslené
  SVG, hvězdné pozadí, skleněné karty a akcentní barva podle rasy hráče.
  Žádné externí obrázky ani fonty.
- **Beze změny:** herní mechaniky, balanc i uložená pozice (save klíč v21)
  zůstávají, postup se neztratí.

## Verze 23 – strom výzkumu
- **3 větve:** Vojenský, Ekonomika a Průzkum, každá s řetězem technologií
  a předpoklady; úrovňové i jednorázové odemykací uzly, stavy
  hotovo/dostupné/zamčené/probíhá/ve frontě.
- **Čas a fronta:** výzkum trvá minuty, běží i po zavření hry, fronta
  1 aktivní + 3 další, zrušení z fronty vrací vše, aktivního polovinu.
  Platí se při zařazení. Rychlost určují laboratoře, inženýr a rasa
  (ukazuje se Věda/min).
- **Odemykání:** Asgardské paprsky odemknou vlajkovou loď třídy Daedalus,
  ZPM reaktor odemkne budovu ZPM reaktor, Mezigalaktický most zlevní
  kolonizaci jiných galaxií; senzory zlevní/odhalí průzkum.
- **Speciální technologie rasy:** každá z 16 ras má vlastní technologii
  (Země Iris štít brány, Goa'uldi Sarcophagus, Asgardi klonování posádky…)
  se skutečným účinkem v jádru.
- **AI zkoumá také** podle povahy rasy; úroveň výzkumu AI je vidět
  v diplomacii a její síla tím roste.
- **Save:** nový klíč v23, migrace z v21/v22 (i starších) zachová postup
  a starý výzkum převede do stromu včetně doplnění předpokladů.

## Verze 24 – expedice a flotilní mise
- **Čas letu:** útok, průzkum i kolonizace letí podle vzdálenosti na mapě
  (jiná galaxie déle), hyperpohon, velitel a rasa let zrychlují. Před vysláním
  je vidět čas letu a palivo. Jednotky na misi nebrání domov, přeživší se
  vrací; flotilu lze cestou odvolat (palivo se nevrací).
- **Expedice:** na mapě se objevují anomálie s rizikem a možnou kořistí
  (suroviny, fragmenty, výzkumný bonus, ztracené lodě, hrdina XP), ale i
  piráty a pastmi. Počet lodí a hrdina se volí v Armádě → Mise.
- **Radar a posila:** AI útoky mají čas letu a radar varuje předem; senzory
  úroveň 2 odhalí sílu cizí flotily. Posila přesune flotilu na vlastní
  planetu jako posádku. AI kolonizuje a dobývá také s časem letu.
- **Historie misí** v Armádě: zprávy z expedic, průzkumů, útoků,
  kolonizací a obrany. Mise běží i po zavření hry.
- **Oprava problikávání:** tick už nepřekresluje celou obrazovku každých
  5 sekund; aktualizují se jen odpočty, progress bary a suroviny, scroll
  a focus zůstávají na místě.
- **Save:** nový klíč v24, migrace z v23 i starších zachová postup;
  mise, anomálie a historie se inicializují.

## Verze 25 – výzkum do hloubky + lety minuty až hodiny
- **Doktríny:** vojenská, vědecká, ekonomická a průzkumná. První volba zdarma,
  změna za suroviny a s cooldownem. Každá zrychlí svou větev výzkumu a dá
  bonus, ale jinde má postih. AI rasy mají doktrínu podle povahy.
- **Vědci a laboratoře:** laboratoře dávají vědce, hráč je přes +/− rozdělí
  mezi vojenskou, ekonomickou a průzkumnou větev. Laboratoř na každé planetě
  si zvolí specializaci. Rychlost větví i ETA fronty se přepočítají hned.
- **Průlomové projekty:** Antická databáze, Projekt Prometheus a ZPM
  stabilizace za fragmenty z expedic, opakovatelné s rostoucí cenou.
- **Reverzní inženýrství:** po vítězné bitvě a úspěšné expedici šance na
  slevu/zrychlení konkrétní technologie, bez přeskočení předpokladů.
- **Technologie v diplomacii:** výměna/koupě technologií od AI, krádež
  technologie s rizikem odhalení a války, AI občas nabídne technologii sama.
  Srovnání výzkumu s AI ve Výzkumu i diplomacii.
- **Časy letu jako v původním SGWG:** blízký cíl minuty (řádově 5–20 min),
  vzdálený ve stejné galaxii desítky minut (30–90 min), jiná galaxie hodiny
  (1–4 h). Hyperpohon, velitel, rasa a průzkumná doktrína let zrychlují,
  ale vzdálený útok nikdy není minutový. Platí pro útok, průzkum, kolonizaci,
  expedice, posilu i AI flotily; radar tak varuje s velkým předstihem.
  Před vysláním je vidět let tam, návrat, přílet v čase dne a palivo.
- **Save:** nový klíč v25, migrace z v24 i starších zachová postup; už
  letící mise z v24 doběhnou podle původního příletu, neprodlužují se.

## Verze 26 – kampaň: Atlantis, povznesení a Destiny
- **I. Atlantis a Wraithové:** expedice do Pegasu (Hyperpohon I, 1 200 Naq,
  600 Tri, 5 fragmentů, let v řádu hodin) získá město Antiků jako druhou
  základnu. ZPM (max 3, z expedic a projektu ZPM stabilizace) dobíjí štít
  města, drony a štít skutečně brání Atlantis. Probuzení Wraithové posílají
  sklizně na tvé planety s varováním a časem příletu; obyvatelstvo lze
  evakuovat a po sklizni se vrátí. Pád štítu město poškodí, ale nezničí.
- **II. Povznesení a Ori:** poznání Antiků 0–100 % ze studia artefaktů
  (expedice, projekty, Destiny), výzkumu a morálních voleb s důsledky.
  Převorové Ori šíří víru po planetách; při 100 % se planeta přidá k Ori
  a posílí je. Zásah týmem/hrdiny, diplomacií, nebo silou flotil má cenu
  a riziko. Povznesení dá trvalé bonusy a odemkne Sangraal proti Ori.
- **III. Destiny a devátý chevron:** základna Icarus (poznání 70 %, stavba
  30 min), náboj 400 energie a 1 ZPM vytočí devátý chevron. Posádka Destiny
  přežívá na vodě, vzduchu a energii, loď skáče mezi galaxiemi a signál
  z počátku vesmíru roste ke 100 % – vítězství kampaně, hra pak pokračuje.
- **UI:** záložka Kampaň s etapami I/II/III, dalšími kroky a podmínkami,
  varování sklizní a převorů na Domů, ovládání ťukáním a +/−.
- **Save:** nový klíč v26, migrace z v25 i starších zachová postup;
  Atlantis dobytá už ve v25 etapu I rovnou odemkne.

## Verze 27 – stavby do hloubky, žebříček a nové rasy
- **Specializace planet:** těžební/vojenská/výzkumná/obchodní, bonus i postih,
  první volba zdarma, změna za suroviny a cooldown. Počítá se do produkce,
  vědy a vědců, výroby jednotek, obrany, obchodních tras, cen a skladů.
- **Pole a energie:** planeta má omezená pole podle typu a obyvatel (plná
  planeta blokuje stavbu s důvodem, elektrárnu lze stavět vždy), budovy
  spotřebovávají energii a deficit skutečně snižuje produkci planety.
  Planety přes limit po migraci o nic nepřijdou.
- **Sklady:** nová budova sklad, strop surovin, přebytek produkce propadá,
  varování při téměř plném skladu; zásoby nad stropem se při migraci nemaží.
- **Přehled front všech planet, šablony** výzkumná/těžební/vojenská a
  **hromadné vylepšení** podle polí, energie a surovin. **Bourání** uvolní
  pole a vrátí část surovin, kritické budovy chráněné.
- **Rozpad produkce** (základ, brána, bonus planety, hrdina, specializace,
  energie, rasa, výzkum, doktrína, morálka) a náhled další úrovně budovy.
- **Unikátní budovy:** štítový generátor jen na Atlantis, antický archiv
  (věda +12 %/úroveň) a obranná platforma. AI staví se specializací
  a respektuje pole a energii.
- **Žebříček ras** v AI → Žebříček i stručně na Domů: celkové skóre
  z planet a obyvatel, armády, výzkumu a ekonomiky, řazení podle kategorií,
  hráč zvýrazněný, trend pořadí ze snapshotu.
- **Vznik nových ras** (max +6, cooldown): kolonie vyhlásí nezávislost
  (jen po varování a s možností zásahu; domov a Atlantis nikdy), frakce se
  odtrhne od AI (Svobodní Jaffové, Tok'ra, Wraithský klan, Ori konvertité),
  planeta osvobozená od Ori/Wraithů nebo rasa objevená expedicí. Nová rasa
  má jméno, barvu, původ, povahu a bonusy, domovskou planetu a AI řízení
  jako ostatní; hráč ji může uznat, obdarovat, spojit se s ní, žádat tribut
  nebo ji potlačit.
- **Save:** nový klíč v27, migrace z v26 i starších zachová postup.

## Nasazení
Hra běží na GitHub Pages z veřejného repa: Settings → Pages → Deploy from
a branch → `main` / `/ (root)`. Kořenový `index.html` přesměruje do `public/`,
kde je celá statická hra; všechny cesty jsou relativní, takže hra funguje
i na podcestě `/SG/` včetně PWA a offline. Žádný vlastní Actions workflow
pro nasazení ani artefakty nejsou potřeba. Render se už nepoužívá; lokální
Node server (`npm start`) zůstává jen pro vývoj.

## Verze 28 – audit rozložení a designu
- Kontrola všech obrazovek na úzké mobilní šířce: hlavička už není sticky a
  nekryje čtení, spodní navigace s 8 záložkami je na mobilu 4×2 s čitelnými
  popisky a ťukacími cíli, řádky/steppery/tlačítka se zalomí místo stlačení
  do sloupce, budovy jsou na mobilu v jednom sloupci, žebříček a mapa mají
  větší ťukací cíle, viditelné focus stavy.
- Android Back / popstate vrací na předchozí záložku a obnoví scroll.
- Bez nových mechanik; save klíč v27 zůstává, postup se zachová.

## Verze 29 – přehlednější Stavby (A+B)
- Nahoře čipy planet a jeden souhrn vybrané planety (pole, energie,
  specializace, sklad, obyvatelé, co se staví); specializace a rozpad
  produkce až po rozbalení souhrnu.
- Budovy jako kompaktní řádky seskupené do kategorií Těžba, Energie
  a sklady, Výzkum, Armáda, Obrana a Speciální; řádek ukazuje úroveň,
  stručný efekt, stav fronty a tlačítko vylepšit s cenou.
- Ťuknutí na řádek rozbalí detail: rozpad produkce, náhled další úrovně,
  důvod blokace, zaměření laboratoře a bourání.
- Fronty všech planet, šablony a hromadné vylepšení jsou dole pod seznamem.
- Bez nových mechanik; save klíč v27 zůstává, postup se zachová.

## Verze 29.1 – spodní navigace v jedné řadě
- Všech 8 záložek (Domů, Planety, Stavby, Armáda, Výzkum, Hrdinové, AI,
  Kampaň) je zpět v jedné řadě i na mobilu, s kompaktními ikonami
  a popisky; pás je nižší a zabírá méně místa.
- Bez nových mechanik; save klíč v27 zůstává, postup se zachová.

## Verze 30 – úkoly, události, hrdinové, statistiky, PWA
- **Úkoly a odměny:** 3 denní úkoly, týdenní úkol a milníky impéria na Domů;
  průběh z reálných akcí, odměna jen jednou, reset podle dne/týdne.
- **Události s volbami:** Replikátoři, Tok'ra agent, nepokoje, sluneční
  bouře, antický objev a uprchlíci; 2–3 volby s důsledky, expirace
  a historie v AI → Statistiky.
- **Hrdinové do hloubky:** aktivní schopnost podle role s cooldownem,
  vybavení z expedic ve slotech zařízení/zbroj/nářadí, zranění po prohrané
  bitvě/expedici a odpočinek.
- **Statistiky, úspěchy a vítězství:** AI → Statistiky (hegemonie, bitvy,
  ztráty, kolonizace, výzkum, obchod, expedice, čas hry), úspěchy
  s odměnami a vítězství při hegemonii 50 % a 1. místě v žebříčku.
- **PWA a offline:** manifest, ikony a service worker; po prvním načtení
  hra funguje offline a jde přidat na plochu.
- **Zvuk a vibrace** vypínatelné v Domů → Nastavení (syntetizované zvuky,
  žádný externí soubor), **obtížnost** lehká/normální/těžká pro novou hru
  a **New Game+** po vítězství se zachovanými úspěchy a startovním bonusem.
- **Domů bez hvězdné brány:** velká brána a její animace odstraněny,
  Domů ukazuje hegemonii, pořadí, produkci, úkoly, událost, varování,
  fronty a další krok hned nahoře.
- **Save:** nový klíč v30, migrace z v29.1 i starších zachová postup.

## Verze 31 – přehlednější AI (A+B)
- Nahoře jeden souhrn AI: tvé pořadí, počet válek, paktů a aliancí, nové
  zprávy a „Potřebuje pozornost“ (útoky, nabídky, nová rasa a čekající
  rozhodnutí) s ťuknutím na příslušné místo.
- Jen čtyři podzáložky Rasy / Obchod / Zprávy / Žebříček; u Zpráv je počet
  čekajících nabídek.
- Rasy jsou kompaktní řádky (barva, stav vztahu, pořadí, planety, síla
  a číslo vztahu), války a horší vztahy nahoře, nové rasy označené.
  Ťuknutí rozbalí detail a všechny akce včetně technologií a nových ras.
- Obchod, zprávy a žebříček jsou kompaktní řádky ve stejném stylu.
- Statistiky, úspěchy a historie událostí jsou přesunuté z AI na Domů
  do rozbalovací karty; v AI po nich nezůstala podzáložka ani odkaz.
- Bez nových mechanik; save v31 migruje v30 i starší bez ztráty postupu,
  PWA cache je v31.

## Verze 31.1 – AI kompaktně a spolehlivá aktualizace
- Detail rasy je kompaktní: krátké řádky a menší tlačítka akcí, žádná
  vysvětlující karta ani dlouhé odstavce v AI.
- HTML/JS/CSS se nenačítají z hodinové HTTP cache: server posílá
  `no-cache`, assety mají verzi v URL a service worker bere síť
  s `cache: no-store`, po aktivaci nové verze jednou obnoví stránku.
  Verze v31.1 je vidět v hlavičce hry.
- Bez nových mechanik; save zůstává v31 a migruje i starší postup.

## Verze 32 – portréty hrdinů
- Místo zelených písmen mají hrdinové originální generované portréty:
  4 sprite sheety po 20 tvářích (5 rolí × 4 rasy), celkem 80 portrétů
  pro 16 ras × 5 hrdinů, podle rasy a role. Žádné záběry ze seriálu
  ani podoby herců, žádný text v obrázcích.
- Portréty jsou WebP vložené v `public/heroes-data.js`, takže fungují
  offline v PWA bez externích URL; písmena zůstávají jen jako fallback.
- Zobrazují se na Domů, v Hrdinech i při náboru; nové rasy dostanou
  portrét podle role a archetypu. Bez nových mechanik; save v32
  migruje v31.1 i starší bez ztráty postupu.

## Verze 32.1 – GitHub Pages a přenos uložené hry
- Hlavní adresa je https://lamanet007-cmd.github.io/SG/ (GitHub Pages
  z větve `main`, kořen repa, `.nojekyll`, relativní cesty, PWA scope
  v podcestě `/SG/public/`). Žádný nový workflow ani artefakty.
- Uložená hra je v localStorage konkrétní domény, takže se z Renderu na
  github.io sama nepřenese. V Domů → Nastavení je **Exportovat uloženou
  hru** (soubor `stellar-command-save.json`) a **Importovat uloženou hru**;
  import poškozený soubor odmítne bez přepsání stávající pozice.
- Bez nových mechanik; save klíč zůstává v32 a migruje i starší postup.

## Verze 33 – přehlednější Planety (A+B) a notifikace
- Planety: nahoře souhrn a filtry Moje / Neutrální / AI / Anomálie
  a volba galaxie, rozbalovací galaktická mapa a pod ní kompaktní
  seznam řazený od nejbližší. V každém řádku je vpravo čas letu
  od domovské planety (např. 18 min, 1 h 4 min, 2,4 h) a zda je
  planeta blízko, daleko, velmi daleko, nebo v jiné galaxii.
  Ťuknutí na řádek i na planetu na mapě rozbalí detail s akcemi.
- Notifikace v Domů → Nastavení: povolení, testovací notifikace
  a kategorie zvlášť (útoky a sklizeň, mise a expedice, stavby
  a výzkum, zprávy a události, úkoly a úspěchy), tichý režim v noci
  s volbou hodin a kritické útoky i v noci. Každá událost jen jednou.
- Omezení: bez serveru na GitHub Pages není push při úplně zavřené
  hře. Notifikace chodí, když nainstalovaná hra běží na pozadí,
  a po znovuotevření přijde souhrn toho, co se mezitím stalo.
  Žádný externí push server ani placené služby.
- Save v33 migruje v32.1 i starší bez ztráty postupu, nastavení
  notifikací se ukládá do savu a přenáší exportem/importem.

## Verze 34 – živá galaxie a sezóny
- **Živá galaxie:** AI rasy mezi sebou válčí s viditelnou frontou, skóre,
  ztrátami, dobýváním planet a příměřím; vznikají mocenské bloky, do kterých
  se můžeš přidat (obrana a obchod +, AI útočí méně); Galaktická rada hlasuje
  o sankcích, embargu, pomoci, uznání nové rasy a zákazu těžkých zbraní;
  napadené rasy žádají o suroviny nebo flotilu. Rozhodnutí čekají na Domů,
  historie je v AI → Galaxie. Offline dopočet je omezený, žádný snowball.
- **Sezóny:** rozehraná hra je sezóna 1 bez smazání postupu. Sezóna trvá
  7 dní, má téma, pravidlo a hlavní i dílčí cíle na Domů. Po konci shrnutí,
  body odkazu a volba trvalého bonusu (strop 6 úrovní), pak nová sezóna
  s novým startem, nebo volné pokračování. Nic se nemaže bez potvrzení.
- **Save:** klíč v34, migrace z v33 i starších zachová postup, export/import
  přenáší i galaxii a sezónu.

## Verze 36 – Replikátoři a základny Antiků
- **Replikátoři (A):** po Atlantis se probudí vlna Replikátorů, nákaza se šíří
  po planetách a galaxiích, snižuje produkci a po varování může planetu
  dočasně obsadit (domovská nikdy trvale nepadne). Spojenci z bloku, paktů
  a dobrých vztahů přidávají obranu, flotilu lze poslat do společné obrany
  i na cizí planetu, obyvatelstvo evakuovat. Díly zbraně Dakary padají
  z bojů, expedic a základen Antiků; aktivace za energii nákazu vyčistí,
  dá odměnu a úspěch, další vlna přijde později silnější.
- **Základny Antiků (C):** řetěz 4 stop z nových světů, expedic a výzkumu,
  každý krok ukazuje další. Po dokončení se odhalí ztracená základna
  s časem letu od domovské, expedice s flotilou a hrdinou proti dronům.
  Odměna ZPM, díl Dakary, artefakt, poznání a trvalý bonus základny,
  kterou lze opravovat a bránit flotilou. Další řetěz později.
- **Save:** klíč v36, migrace z v35.1 i starších zachová postup,
  export/import přenáší i Replikátory a základny.

## Verze 35.1 – správce bez výroby armády, hromadná výroba
- **Správce budov** už nikdy automaticky nevyrábí jednotky, v žádném plánu.
  Starý plán armáda se převede na Obranu (kasárny, loděnice a obranné
  budovy). Stavby a automatický výzkum podle rezervy běží dál.
- **Hromadná výroba** je v záložce Armáda: jednotka, množství stepperem
  i předvolbami, rozdělení mezi vhodné planety nebo jedna vybraná,
  náhled ceny, kapacity, žoldu a času dokončení. Když dávka nejde celá,
  ukáže maximum a důvod a nic se nezařadí částečně.

## Verze 35 – nové světy, správci a výzvy bez serveru
- **Nové světy (B):** 9 neznámých sektorů v mlze (3 na galaxii) se odkrývá
  průzkumnou sondou z Planet (15 energie + palivo podle vzdálenosti),
  někdy i úspěšnou expedicí. Každý sektor deterministicky ze seedu savu
  objeví 2 planety (strop 18 nových planet, save neroste donekonečna)
  s typem, obyvatelností, bonusem, specializací a časem letu od domovské
  v řádku jako u ostatních. Lze je kolonizovat/dobývat, AI je používá také,
  objev dá odměnu podle rizika sektoru.
- **Správci a automatizace (C):** ve Stavbách má každá planeta guvernéra
  s plánem (těžba/výzkum/obrana/obchod/vyvážený/vypnuto). Sám zařazuje
  jen stavby podle polí, energie
  a denního limitu, jeden slot fronty nechává hráči a nikdy neutratí
  pod nastavenou rezervu Naquadahu/Trinia. Výzkum může automaticky
  pokračovat zvolenou větví. Přehled ukazuje další krok i log akcí;
  správce nikdy neřeší diplomacii, útoky ani rozhodnutí a jde kdykoli
  vypnout nebo přepsat ručně. Offline doběhnutí je omezené, bez duplicit
  a záporných surovin.
- **Výzvy bez serveru (D):** na Domů je kód výzvy (seed mapy, rasa,
  obtížnost, sezónní téma) pro druhého hráče a výsledkový kód se skóre,
  hegemonií, planetami a splněním cíle. Oba kódy mají kontrolní součet
  proti chybě v přepisu. Start výzvy vyžaduje potvrzení a nabídne export
  současné hry, bez potvrzení se nic nemaže. Bez serveru nejde ověřit
  podvádění, kódy jsou pro čestné srovnání; žádné účty ani placené služby.
- **Save:** klíč v35.1, migrace z v35, v34 i starších zachová postup, export/import
  přenáší i objevené světy, správce a výzvu.
