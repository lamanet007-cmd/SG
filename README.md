# Stellar Command – Velení SGC

Česká browserová strategická hra ve světě Hvězdné brány, inspirovaná SGWG
(Stargate Webgame) a přizpůsobená na mobil. Aktuální verze **20**.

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

## Nasazení
Projekt je připraven pro Render jako Node web service (`render.yaml`, free plan).
Health check: `/healthz`.
