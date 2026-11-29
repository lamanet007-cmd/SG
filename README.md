# Stellar Command – Velení SGC

Browserová strategická hra ve světě Hvězdné brány. Aktuální verze 19.

## Spuštění
- Node.js 18 nebo novější
- `npm install`
- `npm start`
- Otevři `http://localhost:3000`

## Kontroly
- `npm test` – automatické testy herního jádra
- `npm run check` – syntaktická kontrola JavaScriptu

## Verze 19 – galaxie
- Souřadnicová mapa hvězdných systémů Sol, Pegasus, Kolos a Ida.
- Planety mají stav: domovská, pod kontrolou SGC, neutrální nebo nepřátelská.
- Neutrální planety lze kolonizovat za 500 Naquadahu a 250 Trinia.
- Vítězství nad nepřátelskou planetou ji připojí k impériu.
- Stav planet se ukládá a migruje ze starších pozic v17/v18.

## Nasazení
Projekt je připraven pro Render jako Node web service. Health check: `/healthz`.
