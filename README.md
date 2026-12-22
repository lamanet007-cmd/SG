# Stellar Command – Velení SGC

Česká browserová strategická hra ve světě Hvězdné brány, inspirovaná SGWG
(Stargate Webgame) a přizpůsobená na mobil. Aktuální verze **25**.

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

## Nasazení
Projekt je připraven pro Render jako Node web service (`render.yaml`, free plan).
Health check: `/healthz`.
