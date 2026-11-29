# Stellar Command – Velení SGC

Browserová strategická hra ve světě Hvězdné brány. Verze 18.

## Spuštění
- Node.js 18 nebo novější
- \`npm install\`
- \`npm start\`
- Otevři \`http://localhost:3000\`

## Kontroly
- \`npm test\` – automatické testy herního jádra
- \`npm run check\` – syntaktická kontrola JavaScriptu

## Herní data
Pozice se ukládá lokálně v prohlížeči do localStorage. Při načtení probíhá validace a migrace starší pozice v17. Smazání dat prohlížeče odstraní i lokální uloženou hru.

## Nasazení
Projekt je připraven pro Render jako Node web service. Health check: \`/healthz\`.
