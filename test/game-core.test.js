'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../public/game-core.js');
const config = require('../public/data.json');

const T0 = new Date('2026-12-22T10:00:00').getTime();
function fresh(raceId) {
  const s = Core.createInitialState(config, T0);
  if (raceId) Core.chooseRace(s, raceId);
  return s;
}
const seqRng = values => { let i = 0; return () => values[Math.min(i++, values.length - 1)]; };

test('výběr rasy: 16 ras, bonusy, AI frakce bez hráče', () => {
  assert.equal(Core.RACES.length, 16);
  const s = fresh();
  assert.equal(s.needsRaceChoice, true);
  assert.equal(Core.chooseRace(s, 'goauld').ok, true);
  assert.equal(s.needsRaceChoice, false);
  assert.equal(s.aiFactions.length, 15);
  assert.ok(!s.aiFactions.some(f => f.raceId === 'goauld'));
  /* Chulak drželi Goa'uldi jako AI – po výběru rasy je neutrální. */
  assert.equal(s.planets.find(p => p.id === 'chulak').status, 'neutral');
  assert.equal(Core.chooseRace(s, 'neexistuje').ok, false);
});

test('bonus rasy ovlivní produkci (Replikátoři těží víc než Noxové)', () => {
  const rep = fresh('replicator');
  const nox = fresh('nox');
  assert.ok(Core.productionPerMinute(rep).naquadah > Core.productionPerMinute(nox).naquadah);
});

test('3 galaxie a hegemonie', () => {
  const s = fresh('earth');
  const heg = Core.hegemony(s);
  assert.deepEqual(Object.keys(heg).sort(), ['Ida', 'Mléčná dráha', 'Pegasus']);
  assert.equal(heg['Mléčná dráha'].player, 1);
  assert.ok(heg['Pegasus'].ai >= 1);
});

test('kolonizace: cena, osadníci ze zdrojové planety, počáteční budovy', () => {
  const s = fresh('earth');
  const home = s.planets.find(p => p.id === 'home');
  const beforePop = home.population;
  const r = Core.colonizePlanet(s, 'abydos', 'home', 10);
  assert.equal(r.ok, true);
  const abydos = s.planets.find(p => p.id === 'abydos');
  assert.equal(abydos.status, 'neutral'); // v24: kolonizační loď teprve letí
  Core.tick(s, T0 + (r.travelSec + 5) * 1000, () => 0.99);
  assert.equal(abydos.status, 'owned');
  assert.equal(abydos.population, 10);
  assert.ok(home.population >= beforePop - 10 && home.population < beforePop - 9); // osadníci pryč, růst mezitím
  assert.ok(s.resources.naquadah >= 1200 - 500 - r.fuel); // cena + palivo, produkce mezitím přibyla
  assert.ok(s.resources.trinium >= 650 - 250);
  assert.equal(abydos.buildings.mineNaquadah, 1);
});

test('kolonizace odmítne AI planetu, nedostatek surovin i moc osadníků', () => {
  const s = fresh('earth');
  assert.equal(Core.colonizePlanet(s, 'chulak', 'home', 10).ok, false); // AI planeta
  assert.equal(Core.colonizePlanet(s, 'abydos', 'home', 45).ok, false); // moc osadníků
  s.resources.naquadah = 0;
  assert.equal(Core.colonizePlanet(s, 'abydos', 'home', 10).ok, false); // suroviny
});

test('budovy: cena roste, fronta, dokončení po čase, denní limit', () => {
  const s = fresh('earth');
  const home = s.planets.find(p => p.id === 'home');
  const cost1 = Core.buildingCost(s, home, 'mineNaquadah');
  assert.equal(Core.startBuilding(s, 'home', 'mineNaquadah', T0).ok, true);
  assert.equal(s.resources.naquadah, 1200 - cost1.naquadah);
  assert.equal(home.buildQueue.length, 1);
  Core.tick(s, T0 + (cost1.timeSec + 5) * 1000, () => 0.99);
  assert.equal(home.buildings.mineNaquadah, 2);
  assert.equal(home.buildQueue.length, 0);
  const cost2 = Core.buildingCost(s, home, 'mineNaquadah');
  assert.ok(cost2.naquadah > cost1.naquadah);
  /* Denní limit 5: už 1 použita, další 4 projdou, 6. ne. */
  s.resources.naquadah = 100000; s.resources.trinium = 100000;
  home.buildQueue = [];
  for (let i = 0; i < 4; i++) {
    assert.equal(Core.startBuilding(s, 'home', 'housing', T0).ok, true);
    home.buildQueue = []; // frontu vyprázdníme, testujeme jen limit
  }
  assert.equal(Core.startBuilding(s, 'home', 'housing', T0).ok, false);
});

test('produkce a offline dopočítání se stropem', () => {
  const s = fresh('earth');
  const before = s.resources.naquadah;
  Core.tick(s, T0 + 10 * 60 * 1000, () => 0.99); // 10 minut
  assert.ok(s.resources.naquadah > before);
  const s2 = fresh('earth');
  Core.tick(s2, T0 + 100 * 3600 * 1000, () => 0.99); // 100 hodin → strop 8 h
  const prod = Core.productionPerMinute(s2);
  const maxGain = prod.naquadah * 8 * 60 + 1;
  assert.ok(s2.resources.naquadah - 1200 <= maxGain);
});

test('výroba armády: fronta, kapacita, žold', () => {
  const s = fresh('earth');
  assert.equal(Core.recruitUnit(s, 'infantry', 10).ok, true);
  assert.equal(s.unitQueue.length, 1);
  Core.tick(s, T0 + 10 * 20 * 1000 + 1000, () => 0.99);
  assert.equal(s.reserveUnits.infantry, 20); // 10 startovních + 10 vyrobených
  assert.ok(Core.upkeepPerMinute(s) > 0);
  /* Kapacita loděnice: start 5 + 15 = 20, univerzálové 2 → 30 lodí neprojde. */
  s.resources.naquadah = 100000; s.resources.trinium = 100000;
  assert.equal(Core.recruitUnit(s, 'ship', 30).ok, false);
});

test('přesun jednotek do flotily a zpět', () => {
  const s = fresh('earth');
  assert.equal(Core.deployUnit(s, 'infantry', 5, 1).ok, true);
  assert.equal(s.fleets[0].units.infantry, 5);
  assert.equal(Core.deployUnit(s, 'infantry', 99, 1).ok, false);
  assert.equal(Core.deployUnit(s, 'infantry', 5, 1, 'back').ok, true);
  assert.equal(s.fleets[0].units.infantry, 0);
});

test('výzkum: zařazení, dokončení v čase, vliv na sílu flotily', () => {
  const s = fresh('earth');
  Core.deployUnit(s, 'universal', 2, 1);
  const before = Core.fleetPower(s, s.fleets[0]);
  const started = Core.applyResearch(s, 'weapons');
  assert.equal(started.ok, true);
  assert.equal(s.research.weapons.level, 0); // v23: výzkum trvá čas, není okamžitý
  Core.tick(s, T0 + (started.cost.timeSec + 5) * 1000, () => 0.99);
  assert.equal(s.research.weapons.level, 1);
  assert.ok(Core.fleetPower(s, s.fleets[0]) > before);
  assert.equal(Core.applyResearch(s, 'nesmysl').ok, false);
});

test('průzkum odhalí obranu za energii', () => {
  const s = fresh('earth');
  const chulak = s.planets.find(p => p.id === 'chulak');
  assert.equal(chulak.scouted, false);
  const energyBefore = s.resources.energy;
  const r = Core.scoutPlanet(s, 'chulak');
  assert.equal(r.ok, true);
  assert.equal(chulak.scouted, false); // v24: sonda teprve letí
  assert.ok(s.resources.energy < energyBefore);
  Core.tick(s, T0 + (r.travelSec + 5) * 1000, () => 0.99);
  assert.equal(chulak.scouted, true);
  assert.ok(s.missionHistory.some(h => h.type === 'scout'));
});

test('útok se strategií: vítězství připojí planetu, ztráty a kořist', () => {
  const s = fresh('earth');
  s.fleets[0].units.ship = 10;
  const naqBefore = s.resources.naquadah;
  const r = Core.attackPlanet(s, 'chulak', 1, 'envelop');
  assert.equal(r.ok, true);
  assert.equal(s.fleets[0].units.ship, 0); // v24: flotila je na misi, nebrání domov
  Core.tick(s, T0 + (r.travelSec + 5) * 1000, () => 0.5);
  assert.equal(s.planets.find(p => p.id === 'chulak').status, 'owned');
  assert.ok(s.resources.naquadah > naqBefore);
  assert.equal(s.battleLogs.length, 1);
  Core.tick(s, T0 + (r.travelSec * 2 + 10) * 1000, () => 0.99);
  assert.ok(s.fleets[0].units.ship > 0); // přeživší se vrátili
  assert.equal(s.missions.length, 0);
  assert.equal(s.battleLogs[0].strategy, 'Sevření');
});

test('útok prázdnou flotilou a na neutrální planetu nejde', () => {
  const s = fresh('earth');
  assert.equal(Core.attackPlanet(s, 'chulak', 1, 'envelop', () => 0.5).ok, false);
  s.fleets[0].units.ship = 5;
  assert.equal(Core.attackPlanet(s, 'abydos', 1, 'envelop', () => 0.5).ok, false);
});

test('AI tah kolonizuje neutrální planetu', () => {
  const s = fresh('earth');
  const neutralBefore = s.planets.filter(p => p.status === 'neutral').length;
  /* rng: frakce 0, roll 0.1 → kolonizace, planeta 0 */
  Core.aiTurn(s, seqRng([0, 0.1, 0]));
  assert.equal(s.aiMissions.length, 1); // v24: AI kolonizační loď letí
  assert.equal(s.planets.filter(p => p.status === 'neutral').length, neutralBefore);
  Core.tick(s, T0 + 3600 * 1000, () => 0.99);
  assert.ok(s.planets.filter(p => p.status === 'neutral').length < neutralBefore);
  assert.ok(s.messages.length >= 1);
});

test('AI tah pošle obchodní nabídku, přijetí i odmítnutí funguje', () => {
  const s = fresh('earth');
  /* rng: frakce 0, roll 0.65 → obchod, giveNaq ano */
  Core.aiTurn(s, seqRng([0, 0.65, 0.1]));
  const offer = s.messages.find(m => m.offer && m.status === 'pending');
  assert.ok(offer);
  s.resources.trinium = 500;
  const naqBefore = s.resources.naquadah;
  assert.equal(Core.acceptOffer(s, offer.id).ok, true);
  assert.ok(s.resources.naquadah > naqBefore);
  assert.equal(Core.acceptOffer(s, offer.id).ok, false); // podruhé už ne
  Core.aiTurn(s, seqRng([0, 0.65, 0.9]));
  const offer2 = s.messages.find(m => m.offer && m.status === 'pending');
  assert.ok(offer2);
  assert.equal(Core.declineOffer(s, offer2.id).ok, true);
  assert.equal(offer2.status, 'declined');
});

test('vlastní směna surovin s poplatkem', () => {
  const s = fresh('earth');
  const r = Core.exchange(s, 'naquadah', 100);
  assert.equal(r.ok, true);
  assert.equal(r.received, 65);
  assert.equal(Core.exchange(s, 'naquadah', 999999).ok, false);
});

test('AI neútočí na hráče hned na začátku (ochranná lhůta)', () => {
  const s = fresh('earth');
  const col1 = Core.colonizePlanet(s, 'abydos', 'home', 10);
  Core.tick(s, T0 + (col1.travelSec + 5) * 1000, () => 0.99);
  s.ageSec = 60; // 1 minuta hry
  for (let i = 0; i < 20; i++) Core.aiTurn(s, seqRng([0, 0.95, 0.01]));
  assert.equal(s.pendingAttacks.length, 0);
});

test('migrace v19 → v25 zachová postup a nabídne výběr rasy', () => {
  const old = {
    version: 'v19',
    resources: { naquadah: 3000, trinium: 1500, energy: 40, maxEnergy: 100 },
    buildings: { mineNaquadah: { level: 3 }, barracks: { level: 2 } },
    research: { weapons: { level: 2 }, shields: { level: 1 }, hyperdrive: { level: 0 } },
    reserveUnits: { drone: 7, cruiser: 3, battleship: 1 },
    fleets: [{ id: 1, name: 'Moje flotila', units: { drone: 2, cruiser: 0, battleship: 0 } }],
    galaxy: [
      { id: 'sol-earth', status: 'home', owner: 'SGC' },
      { id: 'co-aby', status: 'owned', owner: 'SGC' },
      { id: 'co-chu', status: 'hostile', owner: "Goa'uld" }
    ],
    techFragments: 9, battleLogs: [], anomalies: [{ id: 2 }]
  };
  const s = Core.normalizeState(config, old, T0);
  assert.equal(s.version, 'v36');
  assert.equal(s.needsRaceChoice, true);
  assert.equal(s.resources.naquadah, 3000);
  assert.equal(s.research.weapons.level, 2);
  assert.equal(s.reserveUnits.infantry, 7);
  assert.equal(s.reserveUnits.ship, 1);
  assert.equal(s.fleets[0].units.infantry, 2);
  assert.equal(s.planets.find(p => p.id === 'abydos').status, 'owned');
  assert.equal(s.planets.find(p => p.id === 'chulak').status, 'ai');
  assert.equal(s.planets.find(p => p.id === 'home').buildings.mineNaquadah, 3);
  assert.equal(s.techFragments, 9);
  assert.equal(s.anomalies.length, 3); // v24: nové expediční cíle
  /* Po výběru rasy postup zůstává. */
  Core.chooseRace(s, 'earth');
  assert.equal(s.resources.naquadah, 3000);
  assert.equal(Core.playerPlanets(s).length, 2);
});

test('normalizace poškozeného savu', () => {
  const damaged = {
    version: 'v21', raceId: 'earth',
    resources: { naquadah: -50, trinium: 'abc', energy: 99999 },
    morale: 500, planets: [{ id: 'home', status: 'owned', population: -3, buildings: { mineNaquadah: 99 } }],
    reserveUnits: { infantry: -5, ship: 3 },
    messages: [{ id: 1, title: 'x', offer: { give: { resource: 'zlato', amount: 5 }, want: { resource: 'naquadah', amount: 5 } }, status: 'pending' }],
    unitQueue: [{ unit: 'nesmysl', amount: 5, remainingSec: 10 }]
  };
  const s = Core.normalizeState(config, damaged, T0);
  assert.equal(s.resources.naquadah, 0);
  assert.equal(s.morale, 100);
  assert.equal(s.planets.find(p => p.id === 'home').status, 'home');
  assert.equal(s.planets.find(p => p.id === 'home').buildings.mineNaquadah, 30);
  assert.equal(s.reserveUnits.infantry, 0);
  assert.equal(s.reserveUnits.ship, 3);
  assert.equal(s.messages[0].offer, null);
  assert.equal(s.unitQueue.length, 0);
  assert.equal(s.aiFactions.length, 15);
});

test('save v25 přežije normalizaci (round-trip)', () => {
  const s = fresh('asgard');
  const col = Core.colonizePlanet(s, 'athos', 'home', 10);
  Core.recruitUnit(s, 'infantry', 5);
  const loaded = Core.normalizeState(config, JSON.parse(JSON.stringify(s)), T0);
  assert.equal(loaded.raceId, 'asgard');
  assert.equal(loaded.missions.length, 1); // mise přežije uložení
  assert.equal(loaded.unitQueue.length, 1);
  Core.tick(loaded, T0 + (col.travelSec + 5) * 1000, () => 0.99);
  assert.equal(loaded.planets.find(p => p.id === 'athos').status, 'owned');
  assert.equal(loaded.needsRaceChoice, false);
});

/* ---------- v21: hrdinové, obchod, diplomacie ---------- */
test('v21 hrdinové: startovní dvojice, přiřazení, max 3 aktivní, nábor', () => {
  const s = fresh('earth');
  assert.equal(s.heroes.length, 2);
  assert.equal(s.heroes[0].name, 'Samantha Carterová');
  assert.equal(Core.activeHeroes(s).length, 2);
  s.resources.naquadah = 100000; s.resources.trinium = 100000; s.techFragments = 50;
  const pool = Core.heroPool(s);
  assert.equal(pool.length, 3);
  assert.equal(Core.recruitHero(s, pool[0].id).ok, true);
  assert.equal(Core.assignHero(s, pool[0].id, 'empire').ok, true);
  assert.equal(Core.activeHeroes(s).length, 3);
  assert.equal(Core.recruitHero(s, Core.heroPool(s)[0].id).ok, true);
  const fourth = s.heroes.find(h => h.assignment.type === 'none');
  assert.equal(Core.assignHero(s, fourth.id, 'empire').ok, false); // max 3
  assert.equal(Core.assignHero(s, s.heroes[0].id, 'none').ok, true);
  assert.equal(Core.assignHero(s, fourth.id, 'fleet', 1).ok, true);
  assert.equal(Core.assignHero(s, fourth.id, 'planet', 'chulak').ok, false); // cizí planeta
});

test('v21 hrdina bonus: správce zvýší produkci, inženýr zrychlí stavbu, velitel sílu', () => {
  const plain = fresh('earth');
  plain.heroes.forEach(h => { h.assignment = { type: 'none', targetId: null }; });
  const boosted = fresh('earth');
  boosted.resources.naquadah = 100000; boosted.resources.trinium = 100000; boosted.techFragments = 50;
  const governor = Core.heroPool(boosted).find(d => d.role === 'governor');
  Core.recruitHero(boosted, governor.id);
  Core.assignHero(boosted, governor.id, 'empire');
  assert.ok(Core.productionPerMinute(boosted).naquadah > Core.productionPerMinute(plain).naquadah);
  const homePlain = plain.planets.find(p => p.id === 'home');
  const homeBoosted = boosted.planets.find(p => p.id === 'home');
  assert.ok(Core.buildingCost(boosted, homeBoosted, 'mineNaquadah').timeSec
          < Core.buildingCost(plain, homePlain, 'mineNaquadah').timeSec);
  plain.fleets[0].units.infantry = 10; boosted.fleets[0].units.infantry = 10;
  assert.ok(Core.fleetPower(boosted, boosted.fleets[0]) > Core.fleetPower(plain, plain.fleets[0]));
  /* Výroba jednotek se správcem je rychlejší. */
  Core.recruitUnit(plain, 'infantry', 10);
  Core.recruitUnit(boosted, 'infantry', 10);
  assert.ok(boosted.unitQueue[0].totalSec < plain.unitQueue[0].totalSec);
});

test('v21 hrdina XP a level zvyšuje bonus', () => {
  const s = fresh('earth');
  const before = Core.heroBonuses(s).research;
  Core.gainHeroXp(s, ['engineer'], 350);
  const carter = s.heroes.find(h => h.role === 'engineer');
  assert.equal(carter.level, 3);
  assert.ok(Core.heroBonuses(s).research > before);
});

test('v21 trh: nákup/prodej, pohyb ceny, nedostatek surovin', () => {
  const s = fresh('earth');
  const priceBefore = Core.marketPrices(s).trinium;
  const quote = Core.marketQuote(s, 'trinium', 'buy', 200);
  const triBefore = s.resources.trinium;
  const r = Core.marketTrade(s, 'trinium', 'buy', 200);
  assert.equal(r.ok, true);
  assert.equal(s.resources.trinium, triBefore + 200);
  assert.equal(s.resources.naquadah, 1200 - quote.payAmount);
  assert.ok(Core.marketPrices(s).trinium > priceBefore);
  const sell = Core.marketTrade(s, 'trinium', 'sell', 100);
  assert.equal(sell.ok, true);
  assert.equal(Core.marketTrade(s, 'trinium', 'buy', 5000).ok, false);
  assert.equal(Core.marketTrade(s, 'zlato', 'buy', 100).ok, false);
});

test('v21 smlouvání o AI nabídku zlepší cenu, max 2 kola', () => {
  const s = fresh('earth');
  Core.aiTurn(s, seqRng([0, 0.65, 0.1]));
  const offer = s.messages.find(m => m.offer && m.status === 'pending');
  assert.ok(offer);
  const wantBefore = offer.offer.want.amount;
  const r = Core.haggleOffer(s, offer.id, () => 0.99);
  assert.equal(r.ok, true);
  assert.equal(r.accepted, true);
  assert.ok(offer.offer.want.amount < wantBefore);
  Core.haggleOffer(s, offer.id, () => 0.99);
  assert.equal(Core.haggleOffer(s, offer.id, () => 0.99).ok, false);
});

test('v21 diplomacie: dar, obchodní pakt, trasa vydělává, válka trasu ruší', () => {
  const s = fresh('earth');
  const tollan = Core.factionOf(s, 'tollan');
  const relBefore = tollan.relation;
  assert.equal(Core.diplomacyAction(s, 'tollan', 'gift', () => 0.5).accepted, true);
  assert.ok(tollan.relation > relBefore);
  assert.equal(Core.diplomacyAction(s, 'tollan', 'propose_trade', () => 0.99).accepted, true);
  assert.equal(tollan.status, 'trade');
  assert.ok(Core.tradeRouteIncome(s) > 0);
  const naqBefore = s.resources.naquadah;
  Core.tick(s, T0 + 10 * 60 * 1000, () => 0.99);
  assert.ok(s.resources.naquadah > naqBefore);
  assert.equal(Core.diplomacyAction(s, 'tollan', 'declare_war', () => 0.5).ok, true);
  assert.equal(tollan.status, 'war');
  assert.equal(Core.tradeRouteIncome(s), 0);
  assert.equal(Core.diplomacyAction(s, 'tollan', 'offer_peace', () => 0.99).accepted, true);
  assert.equal(tollan.status, 'neutral');
});

test('v21 diplomacie: odmítnutí aliance, tribut, porušení paktu útokem', () => {
  const s = fresh('earth');
  const wraith = Core.factionOf(s, 'wraith');
  assert.equal(wraith.status, 'war');
  const tollan = Core.factionOf(s, 'tollan');
  const rejected = Core.diplomacyAction(s, 'tollan', 'propose_alliance', () => 0.01);
  assert.equal(rejected.accepted, false);
  /* Tribut: silný hráč uspěje. */
  s.fleets[0].units.ship = 20;
  const naqBefore = s.resources.naquadah;
  const tribute = Core.diplomacyAction(s, 'tollan', 'demand_tribute', () => 0.99);
  assert.equal(tribute.accepted, true);
  assert.ok(s.resources.naquadah > naqBefore);
  /* Porušení paktu: útok na Tollanu v paktu o neútočení. */
  tollan.status = 'nonaggression'; tollan.relation = 40;
  const othersBefore = Core.factionOf(s, 'asgard').relation;
  const r = Core.attackPlanet(s, 'tollana', 1, 'envelop', () => 0.5);
  assert.equal(r.ok, true);
  assert.equal(r.brokePact, true);
  assert.ok(tollan.relation < 0);
  assert.ok(Core.factionOf(s, 'asgard').relation < othersBefore);
});

test('v21 spojenec neútočí a nákup jednotek od AI respektuje kapacitu', () => {
  const s = fresh('earth');
  const col2 = Core.colonizePlanet(s, 'abydos', 'home', 10);
  Core.tick(s, T0 + (col2.travelSec + 5) * 1000, () => 0.99);
  s.ageSec = 7200;
  const goauld = Core.factionOf(s, 'goauld');
  goauld.status = 'alliance'; goauld.relation = 80;
  for (let i = 0; i < 30; i++) Core.aiTurn(s, seqRng([0, 0.95, 0.01]));
  assert.equal(s.pendingAttacks.length, 0);
  s.resources.naquadah = 100000; s.resources.trinium = 100000;
  const infBefore = s.reserveUnits.infantry;
  assert.equal(Core.buyUnitsFromAi(s, 'tollan', 'infantry', 5).ok, true);
  assert.equal(s.reserveUnits.infantry, infBefore + 5);
  assert.equal(Core.buyUnitsFromAi(s, 'tollan', 'ship', 50).ok, false); // kapacita loděnice
  goauld.status = 'war';
  assert.equal(Core.buyUnitsFromAi(s, 'goauld', 'infantry', 1).ok, false); // válka
});

test('v25 migrace v20 → v25 zachová postup, přidá hrdiny/vztahy/trh', () => {
  const v20 = fresh('earth');
  const col3 = Core.colonizePlanet(v20, 'abydos', 'home', 10);
  Core.tick(v20, T0 + (col3.travelSec + 5) * 1000, () => 0.99);
  v20.version = 'v20'; delete v20.missions; delete v20.missionHistory;
  delete v20.heroes; delete v20.market;
  v20.aiFactions.forEach(f => { f.relation = 75; delete f.status; });
  const s = Core.normalizeState(config, JSON.parse(JSON.stringify(v20)), T0);
  assert.equal(s.version, 'v36');
  assert.equal(s.raceId, 'earth');
  assert.equal(s.planets.find(p => p.id === 'abydos').status, 'owned');
  assert.equal(s.heroes.length, 2);
  assert.ok(s.market.priceTrinium > 0);
  assert.equal(Core.factionOf(s, 'tollan').relation, 50); // 75 → 50 v nové škále
  assert.ok(Core.factionOf(s, 'tollan').status);
});

test('v21 poškozený save: hrdinové, trh i vztahy se normalizují', () => {
  const damaged = {
    version: 'v21', raceId: 'earth',
    heroes: [
      { raceId: 'earth', role: 'engineer', level: 99, xp: -5, assignment: { type: 'planet', targetId: 'neexistuje' } },
      { raceId: 'earth', role: 'nesmysl', level: 1 },
      { raceId: 'wraith', role: 'commander', level: 1 }
    ],
    market: { priceTrinium: 99999, history: 'nesmysl' },
    aiFactions: [{ raceId: 'tollan', power: 100, relation: 500, status: 'nesmysl' }]
  };
  const s = Core.normalizeState(config, damaged, T0);
  assert.equal(s.heroes.length, 1);
  assert.equal(s.heroes[0].level, 10);
  assert.equal(s.market.priceTrinium, 320);
  assert.equal(Core.factionOf(s, 'tollan').relation, 100);
  assert.ok(Core.DIPLOMACY_STATES[Core.factionOf(s, 'tollan').status]);
});

/* ---------- v23: strom výzkumu ---------- */
function rich(raceId) {
  const s = fresh(raceId || 'earth');
  s.resources.naquadah = 100000; s.resources.trinium = 100000; s.techFragments = 100;
  return s;
}
function setTech(s, id, level) { s.research[id].level = level; }

test('v23 strom: 3 větve, předpoklady zamykají a odemykají, fronta řetězu', () => {
  const s = rich('earth');
  assert.equal(Core.TECHS.filter(d => d.branch === 'military').length, 6);
  assert.equal(Core.TECHS.filter(d => d.branch === 'economy').length, 7);
  assert.equal(Core.TECHS.filter(d => d.branch === 'exploration').length, 6);
  assert.equal(Core.techStatus(s, 'shields').status, 'locked');
  assert.equal(Core.enqueueResearch(s, 'shields').ok, false);
  assert.equal(Core.enqueueResearch(s, 'weapons').ok, true);
  /* Předpoklad splní i výzkum ve frontě, takže řetěz jde naskládat. */
  assert.equal(Core.enqueueResearch(s, 'shields').ok, true);
  assert.equal(Core.techStatus(s, 'weapons').status, 'active');
  assert.equal(Core.techStatus(s, 'shields').status, 'queued');
  assert.equal(Core.enqueueResearch(s, 'weapons2').ok, true);
  assert.equal(Core.enqueueResearch(s, 'shields2').ok, true);
  assert.equal(Core.enqueueResearch(s, 'beams').ok, false); // fronta plná 1+3
});

test('v23 fronta: dokončení v čase vč. offline, zrušení vrací suroviny', () => {
  const s = rich('earth');
  const a = Core.enqueueResearch(s, 'weapons');
  const b = Core.enqueueResearch(s, 'shields');
  assert.equal(a.ok && b.ok, true);
  const naqAfterPay = s.resources.naquadah;
  /* Zrušení z fronty vrací vše. */
  const cancelQueued = Core.cancelResearch(s, 1);
  assert.equal(cancelQueued.ok, true);
  assert.equal(s.resources.naquadah, naqAfterPay + b.cost.naquadah);
  assert.equal(s.researchQueue.length, 1);
  /* Zrušení aktivního vrací polovinu. */
  const cancelActive = Core.cancelResearch(s, 0);
  assert.equal(cancelActive.refund.naquadah, Math.floor(a.cost.naquadah / 2));
  assert.equal(s.researchQueue.length, 0);
  /* Offline dopočet: po 1 hodině je řetěz hotový. */
  Core.enqueueResearch(s, 'weapons');
  Core.enqueueResearch(s, 'shields');
  const events = Core.tick(s, T0 + 3600 * 1000, () => 0.99);
  assert.equal(s.research.weapons.level, 1);
  assert.equal(s.research.shields.level, 1);
  assert.equal(s.researchQueue.length, 0);
  assert.ok(events.some(e => e.includes('Výzkum dokončen')));
});

test('v23 rychlost: laboratoře a inženýr zrychlí výzkum, věda/min roste', () => {
  const plain = rich('earth');
  plain.heroes.forEach(h => { h.assignment = { type: 'none', targetId: null }; });
  const boosted = rich('earth');
  boosted.planets.find(p => p.id === 'home').buildings.researchLab = 5;
  assert.ok(Core.sciencePerMinute(boosted) > Core.sciencePerMinute(plain));
  assert.ok(Core.researchCost(boosted, 'weapons').timeSec < Core.researchCost(plain, 'weapons').timeSec);
  const noHero = rich('earth');
  noHero.heroes.forEach(h => { h.assignment = { type: 'none', targetId: null }; });
  const withHero = rich('earth'); // Carterová přiřazená na domovskou planetu
  assert.ok(Core.sciencePerMinute(withHero) > Core.sciencePerMinute(noHero));
});

test('v23 účinky: produkce, kolonizace, průzkum, žold', () => {
  const s = rich('earth');
  const prodBefore = Core.productionPerMinute(s).naquadah;
  setTech(s, 'mining', 3); setTech(s, 'automation', 2);
  assert.ok(Core.productionPerMinute(s).naquadah > prodBefore);
  assert.ok(Core.techEffects(s).upkeepFactor < 1);
  const colonizeBefore = Core.colonizeCost(s).naquadah;
  setTech(s, 'hyperdrive', 4); setTech(s, 'hyperdrive2', 2); setTech(s, 'colonizationModules', 2);
  assert.ok(Core.colonizeCost(s).naquadah < colonizeBefore);
  /* Průzkum je s Hyperpohonem II zdarma. */
  const energyBefore = s.resources.energy;
  const scout = Core.scoutPlanet(s, 'chulak');
  assert.equal(scout.ok, true);
  assert.equal(s.resources.energy, energyBefore);
  /* Mezigalaktická kolonizace: bez mostu příplatek, s mostem sleva. */
  const home = s.planets.find(p => p.id === 'home');
  const athos = s.planets.find(p => p.id === 'athos'); // Pegasus
  const crossBefore = Core.colonizeCost(s, athos, home).naquadah;
  setTech(s, 'intergalacticBridge', 1);
  assert.ok(Core.colonizeCost(s, athos, home).naquadah < crossBefore);
});

test('v23 odemykání: vlajková loď a ZPM budova až po výzkumu', () => {
  const s = rich('earth');
  assert.equal(Core.isUnitUnlocked(s, 'capital'), false);
  assert.equal(Core.recruitUnit(s, 'capital', 1).ok, false);
  assert.equal(Core.buyUnitsFromAi(s, 'tollan', 'capital', 1).ok, false);
  assert.equal(Core.isBuildingUnlocked(s, 'zpmReactor'), false);
  assert.equal(Core.startBuilding(s, 'home', 'zpmReactor', T0).ok, false);
  setTech(s, 'beams', 1); setTech(s, 'zpm', 1);
  assert.equal(Core.isUnitUnlocked(s, 'capital'), true);
  assert.equal(Core.recruitUnit(s, 'capital', 1).ok, true);
  assert.equal(Core.isBuildingUnlocked(s, 'zpmReactor'), true);
  assert.equal(Core.startBuilding(s, 'home', 'zpmReactor', T0).ok, true);
  assert.equal(Core.energyCapacity(s), 120); // 50 základ + 20 elektrárna + 50 ZPM technologie
  Core.tick(s, T0 + 3600 * 1000, () => 0.99);
  assert.ok(Core.energyCapacity(s) > 120); // po dostavění ZPM reaktoru +60
});

test('v23 speciální technologie rasy: jen vlastní rasa, skutečný účinek', () => {
  const s = rich('earth');
  setTech(s, 'shields', 1);
  assert.equal(Core.enqueueResearch(s, 'race_goauld').ok, false);
  const home = s.planets.find(p => p.id === 'home');
  const defenseBefore = Core.defensePower(s, home);
  assert.equal(Core.enqueueResearch(s, 'race_earth').ok, true);
  Core.tick(s, T0 + 3600 * 1000, () => 0.99);
  assert.equal(Core.hasRaceTech(s), true);
  assert.ok(Core.defensePower(s, home) > defenseBefore); // Iris štít brány
  /* Každá rasa má svou speciální technologii. */
  assert.equal(Core.TECHS.filter(d => d.branch === 'race').length, 16);
  Core.RACES.forEach(r => assert.ok(Core.TECH_BY_ID['race_' + r.id], r.id));
});

test('v23 AI zkoumá podle povahy a sílí', () => {
  const s = fresh('earth');
  const goauld = Core.factionOf(s, 'goauld');
  const powerBefore = goauld.power;
  Core.tick(s, T0 + 60 * 60 * 1000, () => 0.99); // hodina AI tahů
  assert.ok(Core.aiResearchTotal(goauld) >= 1);
  assert.ok(goauld.research.military >= 1); // agresivní rasa → vojenská větev
  assert.ok(goauld.power > powerBefore);
});

test('v23 migrace starého výzkumu do stromu bez ztráty bonusů', () => {
  const s = fresh('earth');
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v21';
  saved.research = {
    weapons: { level: 3 }, shields: { level: 2 }, hyperdrive: { level: 2 },
    urbanization: { level: 2 }, mining: { level: 0 }
  };
  delete saved.researchQueue;
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.research.weapons.level, 3);
  assert.equal(loaded.research.shields.level, 2);
  assert.equal(loaded.research.hyperdrive.level, 2);
  assert.equal(loaded.research.urbanization.level, 2);
  /* Předpoklady doplněné: senzory kvůli hyperpohonu, těžba kvůli urbanizaci. */
  assert.equal(loaded.research.sensors.level, 1);
  assert.equal(loaded.research.mining.level, 1);
  assert.ok(Core.techEffects(loaded).attack >= 0.24);
});

test('v23 poškozený save: výzkum, fronta i AI výzkum se normalizují', () => {
  const damaged = {
    version: 'v23', raceId: 'earth',
    research: { weapons: { level: 99 }, race_goauld: { level: 1 }, nesmysl: { level: 5 } },
    researchQueue: [
      { techId: 'shields', remainingSec: 60, totalSec: 120, paid: { naquadah: 10, trinium: 5, fragments: 0 } },
      { techId: 'nesmysl', remainingSec: 60 },
      { techId: 'race_wraith', remainingSec: 60 }
    ],
    aiFactions: [{ raceId: 'tollan', power: 100, relation: 10, status: 'neutral',
                   research: { military: 99, economy: -3 }, researchProgress: 999 }]
  };
  const s = Core.normalizeState(config, damaged, T0);
  assert.equal(s.research.weapons.level, 10); // strop úrovně uzlu
  assert.equal(s.research.race_goauld.level, 0); // cizí speciální technologie pryč
  assert.equal(s.researchQueue.length, 1);
  assert.equal(s.researchQueue[0].techId, 'shields');
  assert.equal(Core.factionOf(s, 'tollan').research.military, 20);
  assert.equal(Core.factionOf(s, 'tollan').research.economy, 0);
});

/* ---------- v24: mise, expedice, radar, problikávání ---------- */
test('v25 čas letu: minuty až hodiny podle vzdálenosti, bonusy neudělají vzdálený útok minutový', () => {
  const s = fresh('earth');
  const near = Core.missionQuote(s, 'home', 'abydos', {});       // blízký cíl, stejná galaxie
  const far = Core.missionQuote(s, 'home', 'langara', {});       // vzdálený, stejná galaxie
  const cross = Core.missionQuote(s, 'home', 'atlantis', {});    // jiná galaxie
  assert.ok(near.travelSec >= 5 * 60 && near.travelSec <= 20 * 60, 'blízko minuty: ' + near.travelSec);
  assert.ok(far.travelSec >= 30 * 60 && far.travelSec <= 90 * 60, 'daleko desítky minut: ' + far.travelSec);
  assert.ok(cross.travelSec >= 3600 && cross.travelSec <= 4 * 3600 && cross.crossGalaxy,
    'jiná galaxie hodiny: ' + cross.travelSec);
  assert.ok(cross.fuel > near.fuel && cross.fuel < 400, 'palivo škáluje férově');
  /* Hyperpohon + most + doktrína + velitel zrychlí, ale daleko zůstává v desítkách minut. */
  s.research.hyperdrive.level = 10; s.research.hyperdrive2.level = 5;
  s.research.intergalacticBridge.level = 1;
  Core.chooseDoctrine(s, 'exploration');
  Core.assignHero(s, "earth-commander", 'fleet', 1);
  const boostedFar = Core.missionQuote(s, 'home', 'langara', { fleetId:1 });
  const boostedCross = Core.missionQuote(s, 'home', 'atlantis', { fleetId:1 });
  assert.ok(boostedFar.travelSec < far.travelSec);
  assert.ok(boostedFar.travelSec >= 15 * 60, 'vzdálený útok ani s bonusy není minutový');
  assert.ok(boostedCross.travelSec < cross.travelSec && boostedCross.travelSec >= 30 * 60);
  /* Expedice je rychlejší než vojenská flotila na stejnou vzdálenost, ale pořád v minutách. */
  const exp = Core.travelQuote(s, Core.planetCoords(s, 'home'), Core.planetCoords(s, 'langara'),
    { expedition:true });
  const mil = Core.missionQuote(s, 'home', 'langara', {});
  assert.ok(exp.travelSec < mil.travelSec && exp.travelSec >= 5 * 60);
});

test('v24 odvolání flotily: návrat podle uletěné vzdálenosti, palivo pryč', () => {
  const s = fresh('earth');
  s.fleets[0].units.ship = 5;
  const naqBefore = s.resources.naquadah;
  const r = Core.attackPlanet(s, 'chulak', 1, 'envelop');
  assert.equal(r.ok, true);
  assert.ok(s.resources.naquadah < naqBefore);
  Core.tick(s, T0 + 60 * 1000, () => 0.99);
  const recall = Core.recallMission(s, r.mission.id);
  assert.equal(recall.ok, true);
  assert.ok(recall.returnSec <= 65);
  assert.equal(Core.recallMission(s, r.mission.id).ok, false); // už se vrací
  Core.tick(s, T0 + 180 * 1000, () => 0.99);
  assert.equal(s.missions.length, 0);
  assert.equal(s.fleets[0].units.ship, 5);
  assert.equal(s.planets.find(p => p.id === 'chulak').status, 'ai');
});

test('v24 offline dokončení mise bez duplicity', () => {
  const s = fresh('earth');
  s.fleets[0].units.ship = 10;
  const r = Core.attackPlanet(s, 'chulak', 1, 'envelop');
  const loaded = Core.normalizeState(config, JSON.parse(JSON.stringify(s)), T0);
  Core.tick(loaded, T0 + 4 * 3600 * 1000, () => 0.5);
  assert.equal(loaded.planets.find(p => p.id === 'chulak').status, 'owned');
  assert.equal(loaded.missions.length, 0);
  const historyCount = loaded.missionHistory.length;
  const ships = loaded.fleets[0].units.ship;
  Core.tick(loaded, T0 + 5 * 3600 * 1000, () => 0.5);
  assert.equal(loaded.missionHistory.length, historyCount);
  assert.equal(loaded.fleets[0].units.ship, ships);
  assert.ok(r.travelSec > 0);
});

test('v24 expedice: kořist, piráti i past podle rng, lodě se vrací', () => {
  const setup = risk => {
    const s = fresh('earth');
    s.reserveUnits.ship = 6;
    s.anomalies = [{ id:99, name:'Testovací anomálie', desc:'', risk, lootHint:'suroviny',
      galaxy:'Mléčná dráha', x:24, y:42, nearPlanetId:'abydos', expiresInSec:3600 }];
    s.anomalySeq = 100;
    const r = Core.launchExpedition(s, 99, 4, "earth-commander", 'home');
    assert.equal(r.ok, true);
    assert.equal(s.reserveUnits.ship, 2);
    return { s, r };
  };
  /* Kořist: roll vysoko, ale pod archivem. */
  let { s, r } = setup('low');
  const naqBefore = s.resources.naquadah;
  Core.tick(s, T0 + (r.travelSec + 5) * 1000, seqRng([0.7, 0.5, 0.9]));
  assert.ok(s.missionHistory.some(h => h.type === 'expedition' && h.loot && h.loot.naquadah > 0));
  Core.tick(s, T0 + (r.travelSec * 2 + 10) * 1000, () => 0.99);
  assert.equal(s.reserveUnits.ship, 6);
  assert.ok(s.resources.naquadah > naqBefore - r.fuel);
  /* Piráti: slabá expedice prohraje a má ztráty. */
  ({ s, r } = setup('high'));
  s.missions[0].units = { infantry:0, universal:1, ship:0, capital:0 };
  Core.tick(s, T0 + (r.travelSec + 5) * 1000, seqRng([0.3, 0.5, 0.5]));
  assert.ok(s.missionHistory.some(h => h.type === 'expedition' && h.won === false));
  /* Past při nízkém riziku nikdy nesmaže celou expedici. */
  ({ s, r } = setup('low'));
  Core.tick(s, T0 + (r.travelSec + 5) * 1000, seqRng([0.0]));
  const survivors = Core.UNIT_KEYS.reduce((sum, k) => sum + s.missions[0].units[k], 0);
  assert.ok(survivors >= 1);
  assert.ok(s.missionHistory.some(h => h.title.includes('Past')));
});

test('v24 anomálie expirují a nahrazují se, vždy aspoň 3', () => {
  const s = fresh('earth');
  assert.ok(s.anomalies.length >= 3);
  s.anomalies.forEach(a => { a.expiresInSec = 10; });
  Core.tick(s, T0 + 60 * 1000, () => 0.42);
  assert.ok(s.anomalies.length >= 3);
  assert.ok(s.anomalies.every(a => a.expiresInSec > 0 && a.risk && a.galaxy));
});

test('v24 radar: AI flotila má čas letu, senzory odhalí sílu, posila brání', () => {
  const s = fresh('earth');
  const col = Core.colonizePlanet(s, 'abydos', 'home', 10);
  Core.tick(s, T0 + (col.travelSec + 5) * 1000, () => 0.99);
  s.ageSec = 7200;
  const goauld = Core.factionOf(s, 'goauld');
  goauld.status = 'war'; goauld.relation = -80;
  /* rng: frakce goauld (index 0), roll 0.95 útok, planeta 0, síla. */
  Core.aiTurn(s, seqRng([0, 0.95, 0, 0.5]));
  assert.equal(s.pendingAttacks.length, 1);
  const atk = s.pendingAttacks[0];
  assert.ok(atk.remainingSec >= 240 && atk.sourceId);
  assert.equal(Core.radarPowerKnown(s), false);
  s.research.sensors.level = 2;
  assert.equal(Core.radarPowerKnown(s), true);
  /* Posila: flotila na Abydos zvýší jeho obranu, po příletu je posádka. */
  const abydos = s.planets.find(p => p.id === 'abydos');
  const defenseBefore = Core.defensePower(s, abydos);
  s.fleets[0].units.ship = 3;
  const defenseWithFleet = Core.defensePower(s, abydos);
  const r = Core.launchReinforce(s, 1, 'abydos', 'home');
  assert.equal(r.ok, true);
  assert.ok(Core.defensePower(s, abydos) < defenseWithFleet); // cestou nebrání
  Core.tick(s, T0 + (col.travelSec + r.travelSec + 10) * 1000, () => 0.99);
  assert.equal(abydos.garrison.ship, 3);
  assert.ok(Core.defensePower(s, abydos) >= defenseBefore);
  assert.ok(s.missionHistory.some(h => h.type === 'reinforce'));
});

test('v25 migrace v23 → v25 bez ztráty jednotek, poškozené mise se normalizují', () => {
  const s = fresh('earth');
  s.fleets[0].units.ship = 4; s.reserveUnits.infantry = 12;
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v23';
  delete saved.missions; delete saved.missionHistory; delete saved.aiMissions;
  saved.anomalies = [{ id:2, name:'Stará', rewardType:'naquadah', rewardValue:500 }];
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.fleets[0].units.ship, 4);
  assert.equal(loaded.reserveUnits.infantry, 12);
  assert.deepEqual(loaded.missions, []);
  assert.ok(loaded.anomalies.length >= 3);
  const damaged = JSON.parse(JSON.stringify(loaded));
  damaged.missions = [
    { id:5, type:'attack', targetId:'chulak', sourceId:'home', fleetId:1, phase:'outbound',
      units:{ ship:2, infantry:-3 }, travelSec:300, totalSec:300, remainingSec:120 },
    { id:6, type:'nesmysl', targetId:'chulak' },
    { id:7, type:'attack', targetId:'neexistuje' }
  ];
  damaged.missionHistory = [{ title:'x'.repeat(200), text:'y' }, 'nesmysl'];
  const fixed = Core.normalizeState(config, damaged, T0);
  assert.equal(fixed.missions.length, 1);
  assert.equal(fixed.missions[0].units.ship, 2);
  assert.equal(fixed.missions[0].units.infantry, 0);
  assert.equal(fixed.missionHistory.length, 1);
  assert.ok(fixed.missionHistory[0].title.length <= 90);
});

test('v24 UI: tick nepřekresluje celou obrazovku (problikávání)', () => {
  const fs = require('node:fs');
  const ui = fs.readFileSync(require('node:path').join(__dirname, '..', 'public', 'game.js'), 'utf8');
  const css = fs.readFileSync(require('node:path').join(__dirname, '..', 'public', 'style.css'), 'utf8');
  assert.ok(!ui.includes('saveCounter % 5'), 'žádný periodický full re-render');
  assert.ok(ui.includes('updateLive()'), 'cílené aktualizace odpočtů');
  assert.ok(ui.includes('uiSignature()'), 'překreslení jen při změně struktury');
  assert.ok(ui.includes('renderTab(true)'), 'zachování scrollu při překreslení');
  assert.ok(!css.includes('.card{border-radius:20px;box-shadow:0 12px 32px rgba(0,0,0,.32);animation:fadein'),
    'karty nemají fade-in animaci při každém překreslení');
  assert.ok(!css.includes('.tab-content{animation:fadein'), 'záložka nemá fade-in animaci');
});

/* ---------- v25: výzkum do hloubky ---------- */
test('v25 doktrína: první volba zdarma, bonus/postih, změna za cenu a cooldown', () => {
  const s = rich('earth');
  const attackBefore = Core.techEffects(s).attack;
  const prodBefore = Core.productionPerMinute(s).naquadah;
  const milBefore = Core.sciencePerMinute(s, 'military');
  const first = Core.chooseDoctrine(s, 'military');
  assert.equal(first.ok, true); assert.equal(first.first, true);
  assert.ok(Core.techEffects(s).attack > attackBefore);          // útok +10 %
  assert.ok(Core.productionPerMinute(s).naquadah < prodBefore);  // postih produkce
  assert.ok(Core.sciencePerMinute(s, 'military') > milBefore);   // vojenská větev rychlejší
  assert.ok(Core.sciencePerMinute(s, 'economy') < Core.sciencePerMinute(s));
  /* Okamžitá změna nejde kvůli cooldownu. */
  assert.equal(Core.chooseDoctrine(s, 'scientific').ok, false);
  Core.tick(s, T0 + 1000 * 1000, () => 0.99); // cooldown první volby 900 s uplyne
  const naqBefore = s.resources.naquadah;
  const change = Core.chooseDoctrine(s, 'scientific');
  assert.equal(change.ok, true); assert.equal(change.first, false);
  assert.ok(s.resources.naquadah <= naqBefore - Core.DOCTRINE_CHANGE_COST.naquadah + 500);
  assert.ok(s.doctrineCooldownSec >= 3500);
  /* Vědecká doktrína: věda/min roste, jednotky dražší. */
  const plain = rich('earth');
  assert.ok(Core.sciencePerMinute(s) > Core.sciencePerMinute(plain));
  const costPlain = plain.resources.naquadah;
  Core.recruitUnit(plain, 'infantry', 10);
  const costSci = s.resources.naquadah;
  Core.recruitUnit(s, 'infantry', 10);
  assert.ok(costSci - s.resources.naquadah > costPlain - plain.resources.naquadah);
  /* AI má doktrínu podle povahy. */
  assert.equal(Core.factionOf(s, 'goauld').doctrine, 'military');
  assert.equal(Core.factionOf(s, 'asgard').doctrine, 'scientific');
});

test('v25 vědci: součet, rychlost větví, ETA fronty, přepočet po ztrátě laboratoře', () => {
  const s = rich('earth');
  assert.equal(Core.scientistTotal(s), 10); // laboratoř lvl 1
  assert.equal(Core.scientistAssigned(s), 10);
  assert.equal(Core.setScientists(s, 'military', 5).ok, false); // žádní volní
  const milBefore = Core.sciencePerMinute(s, 'military');
  const ecoBefore = Core.sciencePerMinute(s, 'economy');
  assert.equal(Core.setScientists(s, 'economy', -3).ok, true);
  assert.equal(Core.scientistFree(s), 3);
  assert.equal(Core.setScientists(s, 'military', 3).ok, true);
  assert.ok(Core.sciencePerMinute(s, 'military') > milBefore);
  assert.ok(Core.sciencePerMinute(s, 'economy') < ecoBefore);
  assert.equal(Core.scientistAssigned(s), Core.scientistTotal(s));
  /* ETA aktivního výzkumu se přepočítá po přesunu vědců. */
  const s2 = rich('earth');
  Core.enqueueResearch(s2, 'weapons');
  const etaBefore = s2.researchQueue[0].remainingSec;
  Core.setScientists(s2, 'economy', -3);
  Core.setScientists(s2, 'exploration', -3);
  Core.setScientists(s2, 'military', 6);
  assert.ok(s2.researchQueue[0].remainingSec < etaBefore);
  /* Ztráta laboratoře: vědci se oříznou, nikdy záporní ani nad součet. */
  s.planets.find(p => p.id === 'home').buildings.researchLab = 0;
  Core.tick(s, T0 + 60 * 1000, () => 0.99);
  assert.equal(Core.scientistTotal(s), 0);
  assert.equal(Core.scientistAssigned(s), 0);
});

test('v25 specializace laboratoře: bonus větve a cooldown', () => {
  const s = rich('earth');
  const before = Core.sciencePerMinute(s, 'military');
  assert.equal(Core.setLabSpecialization(s, 'home', 'military').ok, true);
  assert.ok(Core.sciencePerMinute(s, 'military') > before);
  assert.equal(Core.setLabSpecialization(s, 'home', 'economy').ok, false); // cooldown
  assert.equal(Core.setLabSpecialization(s, 'abydos', 'military').ok, false); // není tvoje / bez laboratoře
  Core.tick(s, T0 + 1900 * 1000, () => 0.99);
  assert.equal(Core.setLabSpecialization(s, 'home', 'economy').ok, true);
});

test('v25 projekty: investice fragmentů, dokončení, odměna bez duplicity', () => {
  const s = rich('earth');
  s.techFragments = 100;
  const attackBefore = Core.techEffects(s).attack;
  const partial = Core.investProject(s, 'prometheus', 5);
  assert.equal(partial.ok, true); assert.equal(partial.completed, false);
  assert.equal(s.techFragments, 95);
  const done = Core.investProject(s, 'prometheus', 50); // investuje jen chybějících 10
  assert.equal(done.completed, true);
  assert.equal(s.techFragments, 85);
  assert.ok(Core.techEffects(s).attack > attackBefore);
  assert.equal(Core.projectState(s, 'prometheus').completions, 1);
  assert.ok(Core.projectState(s, 'prometheus').cost > 15); // další kolo dražší
  /* Antická databáze: technologie zdarma při splnění předpokladů. */
  const archive = Core.investProject(s, 'ancientArchive', 20);
  assert.equal(archive.completed, true);
  assert.ok(Core.playerResearchTotal(s) >= 1);
  assert.ok(s.scienceBankSec >= 600);
  /* ZPM stabilizace: energie a produkce. */
  const energyBefore = Core.energyCapacity(s);
  assert.equal(Core.investProject(s, 'zpmStabilization', 18).completed, true);
  assert.equal(Core.energyCapacity(s), energyBefore + 40);
  /* Bez fragmentů nejde. */
  s.techFragments = 0;
  assert.equal(Core.investProject(s, 'prometheus', 1).ok, false);
});

test('v25 reverzní inženýrství: deterministicky, sleva, bez přeskočení předpokladů', () => {
  const s = rich('earth');
  const miss = Core.attemptReverseEngineering(s, 'military', () => 0.99, 'test');
  assert.equal(miss.gained, false);
  const hit = Core.attemptReverseEngineering(s, 'military', () => 0.1, 'test');
  assert.equal(hit.gained, true);
  assert.equal(hit.techId, 'weapons'); // první dostupná, předpoklady splněné
  assert.ok(s.reverseDiscounts.weapons >= 0.25);
  const plain = rich('earth');
  assert.ok(Core.researchCost(s, 'weapons').timeSec < Core.researchCost(plain, 'weapons').timeSec);
  assert.ok(Core.researchCost(s, 'weapons').naquadah < Core.researchCost(plain, 'weapons').naquadah);
  /* Sleva se spotřebuje zařazením výzkumu. */
  assert.equal(Core.enqueueResearch(s, 'weapons').ok, true);
  assert.equal(s.reverseDiscounts.weapons, undefined);
  assert.ok(s.missionHistory.some(h => h.title.includes('Reverzní inženýrství')));
});

test('v25 diplomacie technologií: výměna, krádež úspěch i odhalení, srovnání', () => {
  const s = rich('earth');
  const tollan = Core.factionOf(s, 'tollan');
  tollan.research.exploration = 6; tollan.relation = 40; tollan.status = 'trade';
  const quote = Core.techExchangeQuote(s, 'tollan');
  assert.equal(quote.ok, true);
  assert.equal(quote.techId, 'sensors');
  const naqBefore = s.resources.naquadah;
  const bought = Core.buyTechFromAi(s, 'tollan');
  assert.equal(bought.ok, true);
  assert.equal(s.research.sensors.level, 1);
  assert.ok(s.resources.naquadah < naqBefore);
  /* Krádež: úspěch podle rng. */
  const asgard = Core.factionOf(s, 'asgard');
  asgard.research.military = 6; asgard.relation = 0; asgard.status = 'neutral';
  s.resources.energy = 100;
  const stolen = Core.stealTech(s, 'asgard', () => 0.01);
  assert.equal(stolen.ok, true); assert.equal(stolen.stolen, true);
  assert.equal(s.research.weapons.level, 1);
  /* Odhalení: vztahy dolů, agresivní rasa vyhlásí válku. */
  const goauld = Core.factionOf(s, 'goauld');
  goauld.research.economy = 6; goauld.relation = 0; goauld.status = 'neutral';
  const relBefore = goauld.relation;
  const caught = Core.stealTech(s, 'goauld', () => 0.99);
  assert.equal(caught.ok, true); assert.equal(caught.stolen, false);
  assert.equal(caught.detected, true);
  assert.ok(goauld.relation < relBefore);
  assert.equal(goauld.status, 'war');
  /* Srovnání výzkumu. */
  const cmp = Core.researchComparison(s);
  assert.equal(cmp.player, Core.playerResearchTotal(s));
  assert.equal(cmp.rows.length, 15);
  assert.ok(cmp.rows[0].total >= cmp.rows[cmp.rows.length - 1].total);
  /* AI nabídka technologie zprávou a její přijetí. */
  const s2 = rich('earth');
  const f2 = Core.factionOf(s2, 'tollan');
  f2.research.exploration = 6; f2.relation = 40; f2.status = 'trade';
  const q2 = Core.techExchangeQuote(s2, 'tollan');
  s2.messages.unshift({ id: 999, time: T0, fromRaceId: 'tollan', title: 'Výměna technologií',
    text: 'Nabízíme ' + q2.techName, kind: 'trade', status: 'pending',
    offer: { type: 'tech', techId: q2.techId, cost: q2.cost } });
  const accepted = Core.acceptOffer(s2, 999);
  assert.equal(accepted.ok, true); assert.equal(accepted.tech, true);
  assert.equal(s2.research.sensors.level, 1);
  assert.equal(Core.acceptOffer(s2, 999).ok, false); // podruhé už ne
});

test('v25 migrace v24 → v25: postup, letící mise bez prodloužení, poškozený save', () => {
  const s = fresh('earth');
  s.fleets[0].units.ship = 4; s.techFragments = 12;
  s.research.weapons.level = 2;
  /* Letící mise z v24 s krátkým časem doběhne podle původního příletu. */
  s.missions = [{ id: 7, type: 'attack', phase: 'outbound', recalled: false,
    sourceId: 'home', targetId: 'chulak', fleetId: 1, strategyId: 'envelop',
    heroId: null, anomalyId: null, anomalyName: null, risk: null,
    units: { infantry: 0, universal: 0, ship: 2, capital: 0 }, settlers: 0,
    travelSec: 180, totalSec: 180, remainingSec: 120, fuel: 40 }];
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v24';
  delete saved.doctrine; delete saved.scientists; delete saved.projects; delete saved.reverseDiscounts;
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.fleets[0].units.ship, 4);
  assert.equal(loaded.techFragments, 12);
  assert.equal(loaded.research.weapons.level, 2);
  assert.equal(loaded.doctrine, null); // hráč zvolí zdarma
  assert.equal(Core.scientistAssigned(loaded), Core.scientistTotal(loaded));
  assert.equal(Core.projectState(loaded, 'prometheus').invested, 0);
  assert.equal(loaded.missions.length, 1);
  assert.equal(loaded.missions[0].remainingSec, 120); // neprodlužuje se zpětně
  assert.equal(loaded.missions[0].travelSec, 180);
  /* Poškozený v25 save se normalizuje. */
  const damaged = JSON.parse(JSON.stringify(loaded));
  damaged.doctrine = 'nesmysl'; damaged.doctrineCooldownSec = -5;
  damaged.scientists = { military: 999, economy: -3, exploration: 5 };
  damaged.projects = { prometheus: { invested: 9999, completions: 99 }, nesmysl: { invested: 5 } };
  damaged.reverseDiscounts = { weapons: 5, nesmysl: 0.3, race_goauld: 0.3 };
  damaged.planets.find(p => p.id === 'home').labSpec = 'nesmysl';
  const fixed = Core.normalizeState(config, damaged, T0);
  assert.equal(fixed.doctrine, null);
  assert.equal(fixed.doctrineCooldownSec, 0);
  assert.ok(Core.scientistAssigned(fixed) <= Core.scientistTotal(fixed));
  assert.ok(Core.scientistAllocation(fixed).economy >= 0);
  assert.equal(Core.projectState(fixed, 'prometheus').completions, 5);
  assert.ok(Core.projectState(fixed, 'prometheus').invested <= Core.projectState(fixed, 'prometheus').cost);
  assert.equal(fixed.reverseDiscounts.weapons, 0.5);
  assert.equal(fixed.reverseDiscounts.nesmysl, undefined);
  assert.equal(fixed.planets.find(p => p.id === 'home').labSpec, null);
});

/* ---------- v26: kampaň B+C+D ---------- */
function atlantisReady() {
  const s = rich('earth');
  setTech(s, 'sensors', 1); setTech(s, 'hyperdrive', 1);
  return s;
}
function withAtlantis() {
  const s = atlantisReady();
  const r = Core.launchAtlantisExpedition(s);
  assert.equal(r.ok, true);
  Core.tick(s, T0 + (r.travelSec + 5) * 1000, () => 0.99);
  assert.equal(s.campaign.atlantis.unlocked, true);
  return s;
}

test('v26 etapy v pořadí: bez Atlantis žádné povznesení ani Destiny', () => {
  const s = rich('earth');
  assert.equal(Core.campaignStage(s), 1);
  assert.equal(Core.studyArtifact(s).ok, false);
  assert.equal(Core.buildIcarus(s).ok, false);
  assert.equal(Core.dialNinthChevron(s).ok, false);
  assert.equal(Core.boostShield(s, 40).ok, false);
  /* Bez hyperpohonu a fragmentů expedice nejde. */
  const poor = fresh('earth');
  assert.equal(Core.launchAtlantisExpedition(poor).ok, false);
  assert.ok(Core.atlantisRequirements(poor).missing.length >= 2);
  const s2 = withAtlantis();
  assert.equal(Core.campaignStage(s2), 2);
  const planet = s2.planets.find(p => p.id === 'atlantis');
  assert.equal(planet.status, 'owned');
  assert.equal(planet.galaxy, 'Pegasus');
  assert.ok(s2.campaign.atlantis.zpm >= 1);
  assert.ok(s2.campaign.atlantis.shield > 0);
  assert.ok(s2.campaign.atlantis.drones > 0);
  assert.equal(s2.campaign.atlantis.wraithAwake, true);
  assert.ok(s2.campaign.ascension.knowledge >= 10);
  assert.ok(s2.campaign.ascension.artifacts >= 1);
  /* Destiny stále zamčená, dokud není poznání 70 %. */
  assert.equal(Core.buildIcarus(s2).ok, false);
  assert.ok(Core.destinyRequirements(s2).missing.some(m => m.includes('poznání')));
});

test('v26 ZPM, štít a drony skutečně brání Atlantis', () => {
  const s = withAtlantis();
  const planet = s.planets.find(p => p.id === 'atlantis');
  const defBefore = Core.defensePower(s, planet);
  assert.ok(Core.atlantisDefenseBonus(s) > 0);
  s.campaign.atlantis.shield = 20;
  s.resources.energy = 100;
  const boost = Core.boostShield(s, 40);
  assert.equal(boost.ok, true);
  assert.equal(s.campaign.atlantis.shield, 40);
  assert.equal(s.resources.energy, 60);
  const dronesBefore = s.campaign.atlantis.drones;
  assert.equal(Core.buildDrones(s, 10).ok, true);
  assert.equal(s.campaign.atlantis.drones, dronesBefore + 10);
  assert.ok(Core.defensePower(s, planet) > defBefore - 400);
  /* Bez ZPM štít posílit nejde, ale město se neztratí a štít jen slábne. */
  s.campaign.atlantis.zpm = 0; s.campaign.atlantis.zpmCharge = 0;
  assert.equal(Core.boostShield(s, 40).ok, false);
  const shieldBefore = s.campaign.atlantis.shield;
  Core.tick(s, s.lastTickAt + 3600 * 1000, () => 0.99);
  assert.ok(s.campaign.atlantis.shield < shieldBefore);
  assert.equal(planet.status, 'owned');
  /* Projekt ZPM stabilizace dá další ZPM (max 3). */
  s.techFragments = 100;
  assert.equal(Core.investProject(s, 'zpmStabilization', 18).completed, true);
  assert.equal(s.campaign.atlantis.zpm, 1);
  s.campaign.atlantis.zpm = 3;
  assert.equal(Core.investProject(s, 'zpmStabilization', 30).completed, true);
  assert.equal(s.campaign.atlantis.zpm, 3);
});

test('v26 sklizeň Wraithů: varování, evakuace, odražení i prohra bez soft-locku', () => {
  const s = withAtlantis();
  s.campaign.atlantis.cullings = [];
  s.campaign.atlantis.cullTimerSec = 1;
  const events = Core.tick(s, s.lastTickAt + 2000, () => 0.5);
  assert.equal(s.campaign.atlantis.cullings.length, 1);
  const culling = s.campaign.atlantis.cullings[0];
  assert.ok(culling.totalSec >= 1800 && culling.remainingSec > 1700); // varování s časem příletu, minuty až hodiny
  assert.ok(events.some(e => e.includes('Sklizeň Wraithů')) ||
    s.messages.some(m => m.title.includes('sklizeň')));
  const planet = s.planets.find(p => p.id === culling.planetId);
  const popBefore = planet.population;
  s.resources.energy = 100;
  const evac = Core.evacuatePlanet(s, planet.id);
  assert.equal(evac.ok, true);
  assert.ok(evac.moved > 0);
  assert.ok(planet.population < popBefore);
  /* Slabá obrana: sklizeň projde, evakuovaní se vrátí, planeta zůstane hráči. */
  culling.power = 100000;
  culling.remainingSec = 1;
  Core.tick(s, s.lastTickAt + 2000, () => 0.99);
  assert.equal(s.campaign.atlantis.cullings.length, 0);
  assert.ok(planet.status === 'owned' || planet.status === 'home');
  assert.ok(planet.population > popBefore - evac.moved);
  /* Silná obrana Atlantis: sklizeň odražena, drony/štít nesou ztráty. */
  s.campaign.atlantis.cullings = [{ id:999, planetId:'atlantis', power:10,
    remainingSec:1, totalSec:1800, evacuated:false, evacuatedPop:0 }];
  const survivedBefore = s.campaign.atlantis.cullingsSurvived;
  Core.tick(s, s.lastTickAt + 2000, () => 0.99);
  assert.equal(s.campaign.atlantis.cullingsSurvived, survivedBefore + 1);
  /* Pád štítu Atlantis město nezničí. */
  s.campaign.atlantis.shield = 5; s.campaign.atlantis.drones = 0;
  s.campaign.atlantis.cullings = [{ id:1000, planetId:'atlantis', power:100000,
    remainingSec:1, totalSec:1800, evacuated:false, evacuatedPop:0 }];
  Core.tick(s, s.lastTickAt + 2000, () => 0.99);
  const atlantis = s.planets.find(p => p.id === 'atlantis');
  assert.equal(atlantis.status, 'owned');
  assert.ok(s.campaign.atlantis.shield >= 9); // nouzový štít 10 %, pak bez ZPM pomalu slábne
});

test('v26 poznání, artefakty, volby a povznesení s bonusem', () => {
  const s = withAtlantis();
  const knowledgeBefore = s.campaign.ascension.knowledge;
  assert.equal(Core.studyArtifact(s).ok, true);
  assert.equal(s.campaign.ascension.knowledge, knowledgeBefore + 8);
  /* Morální volba s důsledky. */
  s.campaign.pendingChoice = { id:'refugees', kind:'ascension' };
  const moraleBefore = s.morale;
  const choice = Core.chooseCampaignOption(s, 'refugees', 'accept');
  assert.equal(choice.ok, true);
  assert.ok(s.morale > moraleBefore);
  assert.equal(s.campaign.pendingChoice, null);
  assert.equal(Core.chooseCampaignOption(s, 'refugees', 'accept').ok, false);
  /* Povznesení na 100 % a skutečný bonus produkce/vědy. */
  const prodBefore = Core.techEffects(s).production;
  s.campaign.ascension.artifacts = 20;
  for (let i = 0; i < 12 && !s.campaign.ascension.ascended; i++) Core.studyArtifact(s);
  assert.equal(s.campaign.ascension.knowledge, 100);
  assert.equal(s.campaign.ascension.ascended, true);
  assert.ok(Core.techEffects(s).production >= prodBefore + 0.1);
  assert.ok(Core.techEffects(s).science >= 0.15);
});

test('v26 Ori: víra roste, zásah proti převorovi, planeta padá k Ori', () => {
  const s = withAtlantis();
  /* Převor na neutrální planetě, víra roste v čase. */
  s.campaign.ascension.priors = [{ id:1, planetId:'athos' }];
  s.campaign.ascension.faith = { athos:50 };
  Core.tick(s, s.lastTickAt + 3600 * 1000, () => 0.99);
  assert.ok(s.campaign.ascension.faith.athos > 50);
  /* Zásah diplomacií při nízkém rng uspěje a převora odstraní. */
  s.resources.naquadah = 10000;
  const hit = Core.intervenePrior(s, 'athos', 'diplomacy', () => 0.01);
  assert.equal(hit.ok, true);
  assert.equal(hit.success, true);
  assert.equal(s.campaign.ascension.priors.length, 0);
  assert.ok(s.campaign.ascension.faith.athos < 56);
  /* Selhaný zásah týmem víru zvýší. */
  s.campaign.ascension.priors = [{ id:2, planetId:'hoff' }];
  s.campaign.ascension.faith.hoff = 40;
  s.resources.energy = 100;
  const miss = Core.intervenePrior(s, 'hoff', 'team', () => 0.999);
  assert.equal(miss.success, false);
  assert.equal(s.campaign.ascension.faith.hoff, 50);
  /* Víra 100 %: neutrální planeta se přidá k Ori a posílí je. */
  const oriPowerBefore = Core.factionOf(s, 'ori').power;
  s.campaign.ascension.faith.hoff = 99;
  Core.tick(s, s.lastTickAt + 3600 * 1000, () => 0.99);
  const hoff = s.planets.find(p => p.id === 'hoff');
  assert.equal(hoff.status, 'ai');
  assert.equal(hoff.ownerRaceId, 'ori');
  assert.ok(Core.factionOf(s, 'ori').power > oriPowerBefore);
  assert.ok(s.campaign.ascension.convertedPlanets >= 1);
  /* Sangraal vyžaduje povznesení a artefakty. */
  assert.equal(Core.confrontOri(s, () => 0.5).ok, false);
  s.campaign.ascension.knowledge = 100; s.campaign.ascension.ascended = true;
  s.campaign.ascension.artifacts = 2;
  s.campaign.ascension.faith = { athos:80 };
  const sangraal = Core.confrontOri(s, () => 0.99);
  assert.equal(sangraal.ok, true);
  if (sangraal.success) assert.ok(s.campaign.ascension.faith.athos <= 30);
});

test('v26 Destiny: Icarus, náboj, devátý chevron, skoky a vítězství, hra pokračuje', () => {
  const s = withAtlantis();
  s.campaign.ascension.knowledge = 70;
  s.resources.naquadah = 100000; s.resources.trinium = 100000; s.techFragments = 50;
  assert.equal(Core.buildIcarus(s).ok, true);
  assert.equal(Core.dialNinthChevron(s).ok, false); // ještě se staví
  Core.tick(s, s.lastTickAt + 1805 * 1000, () => 0.99);
  assert.equal(s.campaign.destiny.icarusBuilt, true);
  assert.equal(Core.dialNinthChevron(s).ok, false); // chybí náboj
  s.resources.energy = 10000;
  /* Energie je omezená kapacitou, nabíjej po částech jako hráč. */
  for (let i = 0; i < 20 && s.campaign.destiny.icarusCharge < 400; i++) {
    s.resources.energy = 10000;
    assert.equal(Core.chargeIcarus(s, 50).ok, true);
  }
  assert.ok(s.campaign.destiny.icarusCharge >= 400);
  const zpmBefore = s.campaign.atlantis.zpm;
  assert.ok(zpmBefore >= 1);
  assert.equal(Core.dialNinthChevron(s).ok, true);
  assert.equal(s.campaign.atlantis.zpm, zpmBefore - 1);
  assert.equal(Core.campaignStage(s), 3);
  assert.equal(s.campaign.destiny.crew, 80);
  /* Skoky v čase zvyšují signál, zásoby klesají. */
  const waterBefore = s.campaign.destiny.water;
  Core.tick(s, s.lastTickAt + 1205 * 1000, () => 0.5);
  assert.equal(s.campaign.destiny.jumps, 1);
  assert.ok(s.campaign.destiny.signal > 0);
  assert.ok(s.campaign.destiny.water < waterBefore);
  /* Zásobování. */
  s.resources.naquadah = 100000; s.resources.trinium = 100000; s.resources.energy = 10000;
  assert.equal(Core.resupplyDestiny(s, 2).ok, true);
  assert.ok(s.campaign.destiny.water > waterBefore - 1);
  /* Vítězství na 100 % signálu a hra pokračuje dál. */
  s.campaign.destiny.signal = 95;
  s.campaign.destiny.jumpTimerSec = 1;
  Core.tick(s, s.lastTickAt + 2000, () => 0.99);
  assert.equal(s.campaign.destiny.signal, 100);
  assert.equal(s.campaign.destiny.won, true);
  const jumpsBefore = s.campaign.destiny.jumps;
  Core.tick(s, s.lastTickAt + 1205 * 1000, () => 0.5);
  assert.ok(s.campaign.destiny.jumps > jumpsBefore);
  assert.equal(s.campaign.destiny.won, true);
});

test('v26 migrace v25 → v26 bez ztráty postupu, poškozená kampaň se normalizuje', () => {
  const s = fresh('earth');
  s.fleets[0].units.ship = 3; s.techFragments = 9;
  s.research.hyperdrive.level = 1;
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v25';
  delete saved.campaign;
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.fleets[0].units.ship, 3);
  assert.equal(loaded.techFragments, 9);
  assert.equal(loaded.campaign.atlantis.unlocked, false);
  assert.equal(Core.campaignStage(loaded), 1);
  /* Atlantis dobytá už ve v25 etapu I rovnou odemkne. */
  const saved2 = JSON.parse(JSON.stringify(saved));
  saved2.planets.find(p => p.id === 'atlantis').status = 'owned';
  const loaded2 = Core.normalizeState(config, saved2, T0);
  assert.equal(loaded2.campaign.atlantis.unlocked, true);
  assert.ok(loaded2.campaign.atlantis.zpm >= 1);
  assert.ok(loaded2.campaign.ascension.knowledge >= 10);
  /* Poškozený v26 save. */
  const damaged = JSON.parse(JSON.stringify(withAtlantis()));
  damaged.campaign.atlantis.zpm = 99;
  damaged.campaign.atlantis.shield = 500;
  damaged.campaign.atlantis.drones = -5;
  damaged.campaign.atlantis.cullings = [
    { planetId:'atlantis', power:500, remainingSec:600 },
    { planetId:'atlantis', power:500, remainingSec:600 },
    { planetId:'nesmysl', power:500, remainingSec:600 }];
  damaged.campaign.ascension.knowledge = 500;
  damaged.campaign.ascension.faith = { athos:500, nesmysl:50 };
  damaged.campaign.ascension.priors = [{ planetId:'athos' }, { planetId:'athos' }];
  damaged.campaign.destiny.dialed = true;
  damaged.campaign.destiny.signal = 500;
  damaged.campaign.pendingChoice = { id:'nesmysl' };
  const fixed = Core.normalizeState(config, damaged, T0);
  assert.equal(fixed.campaign.atlantis.zpm, 3);
  assert.equal(fixed.campaign.atlantis.shield, 100);
  assert.equal(fixed.campaign.atlantis.drones, 0);
  assert.equal(fixed.campaign.atlantis.cullings.length, 1);
  assert.equal(fixed.campaign.ascension.knowledge, 100);
  assert.equal(fixed.campaign.ascension.ascended, true);
  assert.equal(fixed.campaign.ascension.faith.athos, 100);
  assert.equal(fixed.campaign.ascension.faith.nesmysl, undefined);
  assert.equal(fixed.campaign.ascension.priors.length, 1);
  assert.equal(fixed.campaign.destiny.signal, 100);
  assert.equal(fixed.campaign.destiny.won, true);
  assert.equal(fixed.campaign.pendingChoice, null);
});

test('v26 offline doběhnutí kampaně bez duplicit', () => {
  const s = withAtlantis();
  s.campaign.atlantis.cullings = [];
  s.campaign.atlantis.cullTimerSec = 60;
  s.campaign.ascension.priors = [];
  s.campaign.ascension.priorTimerSec = 60;
  s.campaign.pendingChoice = null;
  s.campaign.choiceTimerSec = 60;
  /* 8 hodin offline: sklizeň se naplánuje a vyhodnotí, volba vznikne jen jedna. */
  Core.tick(s, s.lastTickAt + 8 * 3600 * 1000, () => 0.5);
  const cullingWarnings = s.messages.filter(m => m.title.includes('sklizeň')).length;
  assert.ok(cullingWarnings <= 4);
  assert.ok(s.campaign.atlantis.cullings.length <= 1);
  assert.ok(s.campaign.ascension.priors.length <= 2);
  if (s.campaign.pendingChoice)
    assert.ok(Core.CAMPAIGN_CHOICES.some(x => x.id === s.campaign.pendingChoice.id));
  /* Opakovaný tick bez času nic neduplikuje. */
  const missionsBefore = s.missionHistory.length;
  Core.tick(s, s.lastTickAt, () => 0.5);
  assert.equal(s.missionHistory.length, missionsBefore);
});

/* ---------- v27 stavby do hloubky + žebříček ras ---------- */
test('v27 specializace planety: první zdarma, bonus a postih, změna za cenu a cooldown', () => {
  const s = fresh('earth');
  const home = s.planets.find(p => p.id === 'home');
  const prodBefore = Core.productionPerMinute(s).naquadah;
  const resBefore = { ...s.resources };
  assert.equal(Core.setPlanetSpecialization(s, 'home', 'mining').ok, true);
  assert.equal(s.resources.naquadah, resBefore.naquadah); // první volba zdarma
  assert.ok(Core.productionPerMinute(s).naquadah > prodBefore * 1.15); // těžební +25 %
  const scienceMining = Core.sciencePerMinute(s);
  assert.equal(Core.setPlanetSpecialization(s, 'home', 'research').ok, false); // cooldown
  home.specCooldownSec = 0;
  const naq = s.resources.naquadah;
  assert.equal(Core.setPlanetSpecialization(s, 'home', 'research').ok, true);
  assert.equal(s.resources.naquadah, naq - Core.SPEC_CHANGE_COST.naquadah);
  assert.ok(Core.sciencePerMinute(s) > scienceMining); // výzkumná laboratoře +30 %
  assert.ok(Core.productionPerMinute(s).naquadah < prodBefore); // postih produkce
  assert.equal(Core.setPlanetSpecialization(s, 'abydos', 'mining').ok, false); // není tvoje
});

test('v27 vojenská a obchodní specializace se počítají do výroby, obrany a obchodu', () => {
  const s = fresh('earth');
  const home = s.planets.find(p => p.id === 'home');
  const defBefore = Core.defensePower(s, home);
  Core.setPlanetSpecialization(s, 'home', 'military');
  assert.ok(Core.defensePower(s, home) > defBefore);
  assert.ok(Core.militarySpecBonus(s) > 0);
  const plain = fresh('earth');
  Core.recruitUnit(plain, 'infantry', 10);
  Core.recruitUnit(s, 'infantry', 10);
  assert.ok(s.unitQueue[0].remainingSec < plain.unitQueue[0].remainingSec);
  home.specCooldownSec = 0;
  Core.setPlanetSpecialization(s, 'home', 'trade');
  assert.ok(Core.tradeSpecBonus(s) > 0);
  const f = s.aiFactions[0]; f.status = 'trade'; f.relation = 50;
  const incomeTrade = Core.tradeRouteIncome(s);
  home.spec = null;
  assert.ok(incomeTrade > Core.tradeRouteIncome(s));
});

test('v27 pole pro budovy blokují stavbu, elektrárna je výjimka, bourání uvolní pole', () => {
  const s = fresh('earth');
  const home = s.planets.find(p => p.id === 'home');
  s.resources.naquadah = 100000; s.resources.trinium = 100000;
  home.buildings.mineNaquadah = 30; // hluboko přes limit
  const fields = Core.planetFields(home);
  assert.equal(fields.free, 0);
  assert.equal(fields.overLimit, true);
  const blocked = Core.startBuilding(s, 'home', 'housing', T0);
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /pole/);
  assert.equal(Core.startBuilding(s, 'home', 'powerPlant', T0).ok, true); // žádný soft-lock
  const demolished = Core.demolishBuilding(s, 'home', 'mineNaquadah');
  assert.equal(demolished.ok, true);
  assert.equal(demolished.freedFields, 1);
  assert.ok(demolished.refund.naquadah > 0);
});

test('v27 energie: deficit skutečně snižuje produkci planety', () => {
  const s = fresh('earth');
  const home = s.planets.find(p => p.id === 'home');
  const prodBefore = Core.productionPerMinute(s).naquadah;
  home.buildings.researchLab = 10; home.buildings.shipyard = 10; // spotřeba >> dodávka
  const e = Core.planetEnergy(home);
  assert.equal(e.deficit, true);
  assert.ok(e.factor < 0.6);
  assert.ok(Core.productionPerMinute(s).naquadah < prodBefore);
  const breakdown = Core.planetProductionBreakdown(s, 'home');
  assert.ok(breakdown.factors.energy < 1);
  home.buildings.powerPlant = 20;
  assert.equal(Core.planetEnergy(home).deficit, false);
  assert.ok(Core.productionPerMinute(s).naquadah >= prodBefore);
});

test('v27 sklady: strop, přebytek produkce propadá, zásoba nad stropem se nemaže', () => {
  const s = fresh('earth');
  const cap = Core.storageCapacity(s);
  assert.equal(cap.naquadah, 6000);
  s.resources.naquadah = cap.naquadah - 10;
  Core.tick(s, T0 + 3600 * 1000, () => 0.99);
  assert.ok(s.resources.naquadah <= cap.naquadah);
  assert.equal(Core.storageStatus(s).naquadah.almostFull, true);
  s.resources.naquadah = 50000; // nad stropem po migraci
  Core.tick(s, T0 + 7200 * 1000, () => 0.99);
  assert.ok(s.resources.naquadah >= 49000); // nesmazáno, jen nepřibývá
  const home = s.planets.find(p => p.id === 'home');
  home.buildings.warehouse = 2;
  assert.equal(Core.storageCapacity(s).naquadah, 6000 + 8000);
  Core.setPlanetSpecialization(s, 'home', 'trade');
  assert.equal(Core.storageCapacity(s).naquadah, 6000 + 12000); // obchodní +50 %
});

test('v27 šablony a hromadné vylepšení zařadí stavby podle polí, energie a surovin', () => {
  const s = fresh('earth');
  s.resources.naquadah = 100000; s.resources.trinium = 100000;
  const r = Core.applyBuildingTemplate(s, 'home', 'research', T0);
  assert.equal(r.ok, true);
  assert.ok(r.queued.length >= 1 && r.queued.length <= 3);
  const home = s.planets.find(p => p.id === 'home');
  assert.equal(home.buildQueue.length, r.queued.length);
  const queues = Core.allBuildQueues(s);
  assert.equal(queues.length, Core.playerPlanets(s).length);
  assert.ok(queues[0].queue.length >= 1);
  const s2 = fresh('earth');
  s2.resources.naquadah = 100000; s2.resources.trinium = 100000;
  const bulk = Core.upgradeAllBuildings(s2, 'home', T0);
  assert.equal(bulk.ok, true);
  assert.ok(bulk.count >= 1 && bulk.count <= 3);
  const poor = fresh('earth');
  poor.resources.naquadah = 0; poor.resources.trinium = 0;
  assert.equal(Core.upgradeAllBuildings(poor, 'home', T0).ok, false);
});

test('v27 bourání: náhrada, kritické budovy a rozpad/náhled další úrovně', () => {
  const s = fresh('earth');
  const home = s.planets.find(p => p.id === 'home');
  assert.equal(Core.demolishBuilding(s, 'home', 'stargate').ok, false); // domovská brána
  const naq = s.resources.naquadah;
  const r = Core.demolishBuilding(s, 'home', 'barracks');
  assert.equal(r.ok, true);
  assert.equal(home.buildings.barracks, 0);
  assert.ok(s.resources.naquadah > naq);
  assert.equal(Core.demolishBuilding(s, 'home', 'barracks').ok, false); // už nestojí
  const preview = Core.buildingUpgradePreview(s, 'home', 'mineNaquadah', T0);
  assert.equal(preview.level, 1);
  assert.equal(preview.nextLevel, 2);
  assert.ok(preview.cost.naquadah > 0 && preview.fields === 1);
  const breakdown = Core.planetProductionBreakdown(s, 'home');
  assert.ok(breakdown.naquadah > 0);
  assert.ok(breakdown.factors.specialization === 1);
});

test('v27 unikátní budovy: štítový generátor, antický archiv, obranná platforma', () => {
  const s = fresh('earth');
  s.resources.naquadah = 100000; s.resources.trinium = 100000;
  assert.equal(Core.startBuilding(s, 'home', 'shieldGenerator', T0).ok, false); // bez Atlantis
  assert.equal(Core.startBuilding(s, 'home', 'ancientArchive', T0).ok, false);
  assert.equal(Core.startBuilding(s, 'home', 'defensePlatform', T0).ok, false); // bez Štítů I
  s.research.shields.level = 1;
  const home = s.planets.find(p => p.id === 'home');
  const defBefore = Core.defensePower(s, home);
  assert.equal(Core.startBuilding(s, 'home', 'defensePlatform', T0).ok, true);
  Core.tick(s, T0 + 300 * 1000, () => 0.99);
  assert.equal(home.buildings.defensePlatform, 1);
  assert.ok(Core.defensePower(s, home) >= defBefore + 100);
  /* Atlantis odemčená kampaní */
  s.campaign.atlantis.unlocked = true;
  const atlantis = s.planets.find(p => p.id === 'atlantis');
  atlantis.status = 'owned'; atlantis.ownerRaceId = 'earth';
  const bonusBefore = Core.atlantisDefenseBonus(s);
  assert.equal(Core.startBuilding(s, 'atlantis', 'shieldGenerator', T0).ok, true);
  assert.equal(Core.startBuilding(s, 'home', 'shieldGenerator', T0).ok, false); // jen Atlantis
  const scienceBefore = Core.sciencePerMinute(s);
  assert.equal(Core.startBuilding(s, 'home', 'ancientArchive', T0).ok, true);
  Core.tick(s, T0 + 900 * 1000, () => 0.99);
  assert.equal(atlantis.buildings.shieldGenerator, 1);
  assert.ok(Core.atlantisDefenseBonus(s) > bonusBefore);
  assert.equal(home.buildings.ancientArchive, 1);
  assert.ok(Core.sciencePerMinute(s) > scienceBefore);
});

test('v27 AI staví se specializací a respektuje pole a energii', () => {
  const s = fresh('earth');
  const faction = s.aiFactions.find(f => f.raceId === 'goauld');
  const chulak = s.planets.find(p => p.id === 'chulak');
  assert.equal(chulak.spec, 'military');
  const powerBefore = faction.power;
  const built = Core.aiBuildStep(s, faction, () => 0);
  assert.ok(built && built.building);
  assert.equal(faction.buildingsBuilt, 1);
  assert.ok(faction.power > powerBefore);
  /* Plná planeta: AI nic nepostaví kromě elektrárny, energie se nepřekročí hrubě. */
  chulak.buildings.mineNaquadah = 40;
  const built2 = Core.aiBuildStep(s, faction, () => 0);
  assert.ok(!built2 || built2.building === 'powerPlant');
});

test('v27 migrace v26: přes-limit planety a zásoby nad stropem zůstanou, poškozený save se normalizuje', () => {
  const s = fresh('earth');
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v26';
  saved.resources.naquadah = 99999;
  const home = saved.planets.find(p => p.id === 'home');
  home.buildings.mineNaquadah = 25;
  home.spec = 'nesmysl'; home.specCooldownSec = -5;
  delete saved.rankingSnapshot;
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.resources.naquadah, 99999);
  const loadedHome = loaded.planets.find(p => p.id === 'home');
  assert.equal(loadedHome.buildings.mineNaquadah, 25); // grandfathering, nic se nebourá
  assert.equal(loadedHome.spec, null);
  assert.equal(Core.planetFields(loadedHome).free, 0);
  assert.ok(loaded.rankingSnapshot && loaded.rankingSnapshot.order.length === 16);
  const again = Core.normalizeState(config, JSON.parse(JSON.stringify(loaded)), T0);
  assert.equal(again.resources.naquadah, 99999);
  assert.equal(Core.playerPlanets(again).length, Core.playerPlanets(loaded).length);
});

test('v27 offline doběhnutí staveb bez duplicit', () => {
  const s = fresh('earth');
  s.resources.naquadah = 100000; s.resources.trinium = 100000;
  assert.equal(Core.applyBuildingTemplate(s, 'home', 'mining', T0).ok, true);
  const queued = s.planets.find(p => p.id === 'home').buildQueue.length;
  Core.tick(s, T0 + 8 * 3600 * 1000, () => 0.99);
  const home = s.planets.find(p => p.id === 'home');
  assert.equal(home.buildQueue.length, 0);
  const levels = Core.BUILDING_KEYS.reduce((sum,k) => sum + (home.buildings[k] || 0), 0);
  Core.tick(s, T0 + 9 * 3600 * 1000, () => 0.99);
  assert.equal(Core.BUILDING_KEYS.reduce((sum,k) => sum + (home.buildings[k] || 0), 0), levels);
  assert.ok(queued >= 1);
});

test('v27 žebříček ras: 16 ras, skóre, řazení podle kategorií a trend', () => {
  const s = fresh('earth');
  const ranking = Core.raceRanking(s, 'score');
  assert.equal(ranking.rows.length, 16);
  assert.equal(ranking.total, 16);
  for (let i = 1; i < ranking.rows.length; i++)
    assert.ok(ranking.rows[i - 1].score >= ranking.rows[i].score);
  const player = ranking.rows.find(r => r.isPlayer);
  assert.equal(player.raceId, 'earth');
  assert.equal(ranking.playerRank, player.scoreRank);
  assert.equal(ranking.leader.raceId, ranking.rows[0].raceId);
  assert.ok(player.components.planets > 0 && player.score > 0);
  ['planets','army','research','economy'].forEach(sortBy => {
    const sorted = Core.raceRanking(s, sortBy);
    assert.equal(sorted.rows.length, 16);
    assert.equal(sorted.rows[0].rank, 1);
    assert.ok(sorted.rows.every(r => r.scoreRank >= 1 && r.scoreRank <= 16));
  });
  const byResearch = Core.raceRanking(s, 'research');
  for (let i = 1; i < byResearch.rows.length; i++)
    assert.ok(byResearch.rows[i - 1].research >= byResearch.rows[i].research);
  /* Trend: snapshot s hráčem na konci, pak posílení hráče. */
  s.rankingSnapshot = { order: ranking.rows.map(r => r.raceId).filter(id => id !== 'earth').concat(['earth']), ageSec: 0 };
  s.resources.naquadah = 500000;
  const after = Core.raceRanking(s, 'score');
  const playerAfter = after.rows.find(r => r.isPlayer);
  assert.equal(playerAfter.previousRank, 16);
  assert.ok(playerAfter.trend > 0);
});

test('v27 vznik nové rasy: odtržení od AI, AI řízení, žebříček a diplomacie', () => {
  const s = fresh('earth');
  /* Goa'uldi drží Chulak; přidej jim druhou planetu, aby se frakce mohla odtrhnout. */
  const dakara = s.planets.find(p => p.id === 'dakara');
  dakara.status = 'ai'; dakara.ownerRaceId = 'goauld';
  const r = Core.spawnNewRace(s, { planetId:'chulak', kind:'split', originRaceId:'goauld' }, () => 0.5);
  assert.equal(r.ok, true);
  assert.equal(s.newRaces.length, 1);
  assert.match(r.race.name, /Jaffové|Tok'ra/);
  assert.ok(r.race.color);
  const chulak = s.planets.find(p => p.id === 'chulak');
  assert.equal(chulak.status, 'ai');
  assert.equal(chulak.ownerRaceId, r.race.id);
  const faction = s.aiFactions.find(f => f.raceId === r.race.id);
  assert.ok(faction && faction.isNewRace);
  assert.ok(s.messages.some(m => m.title.includes('Nová rasa')));
  const ranking = Core.raceRanking(s, 'score');
  assert.equal(ranking.total, 17);
  assert.ok(ranking.rows.some(row => row.raceId === r.race.id));
  /* AI nové rasy skutečně hraje: staví a výzkum/power roste přes tick. */
  const powerBefore = faction.power;
  Core.tick(s, T0 + 3600 * 1000, () => 0.42);
  assert.ok(faction.power >= powerBefore || faction.buildingsBuilt > 0 ||
    Core.aiResearchTotal(faction) > 3);
  /* Podpora a potlačení s důsledky. */
  const rel = faction.relation;
  assert.equal(Core.supportNewRace(s, r.race.id, 'recognize').ok, true);
  assert.ok(faction.relation > rel);
  s.resources.naquadah = 10000; s.resources.trinium = 10000;
  assert.equal(Core.supportNewRace(s, r.race.id, 'gift').ok, true);
  assert.equal(Core.supportNewRace(s, r.race.id, 'alliance').ok, true);
  assert.equal(faction.status, 'alliance');
  assert.ok(Core.tradeRoutes(s).some(route => route.raceId === r.race.id));
  assert.equal(Core.supportNewRace(s, r.race.id, 'suppress').ok, true);
  assert.equal(faction.status, 'war');
  assert.equal(Core.supportNewRace(s, 'goauld', 'recognize').ok, false); // jen nové rasy
});

test('v27 vlastní kolonie: jen po varování, zásah odvrátí, domov a Atlantis nikdy', () => {
  const s = fresh('earth');
  const abydos = s.planets.find(p => p.id === 'abydos');
  abydos.status = 'owned'; abydos.ownerRaceId = 'earth';
  assert.equal(Core.spawnNewRace(s, { planetId:'abydos', kind:'secession' }, () => 0.5).ok, false);
  assert.equal(Core.spawnNewRace(s, { planetId:'home', kind:'secession', fromWarning:true }, () => 0.5).ok, false);
  const atlantis = s.planets.find(p => p.id === 'atlantis');
  atlantis.status = 'owned'; atlantis.ownerRaceId = 'earth';
  assert.equal(Core.spawnNewRace(s, { planetId:'atlantis', kind:'secession', fromWarning:true }, () => 0.5).ok, false);
  /* Varování a zásah. */
  s.pendingSecession = { planetId:'abydos', remainingSec:1800, reason:'nízká morálka' };
  s.resources.naquadah = 10000; s.resources.trinium = 10000;
  assert.equal(Core.interveneSecession(s, 'autonomy').ok, true);
  assert.equal(s.pendingSecession, null);
  assert.equal(abydos.status, 'owned');
  /* Bez zásahu po varování kolonie vyhlásí nezávislost. */
  s.pendingSecession = { planetId:'abydos', remainingSec:10, reason:'nízká morálka' };
  Core.tick(s, T0 + 60 * 1000, () => 0.99);
  assert.equal(abydos.status, 'ai');
  assert.equal(s.newRaces.length, 1);
  assert.equal(s.newRaces[0].kind, 'secession');
});

test('v27 strop nových ras, cooldown a migrace bez duplicit', () => {
  const s = fresh('earth');
  const neutrals = s.planets.filter(p => p.status === 'neutral');
  let spawned = 0;
  neutrals.forEach(p => {
    const r = Core.spawnNewRace(s, { planetId:p.id, kind:'expedition', originRaceId:'earth' }, () => 0.5);
    if (r.ok) spawned++;
  });
  assert.equal(spawned, Core.NEW_RACE_MAX);
  assert.equal(s.newRaces.length, Core.NEW_RACE_MAX);
  assert.ok(s.newRaceCooldownSec > 0);
  const loaded = Core.normalizeState(config, JSON.parse(JSON.stringify(s)), T0);
  assert.equal(loaded.newRaces.length, Core.NEW_RACE_MAX);
  assert.equal(new Set(loaded.newRaces.map(r => r.id)).size, Core.NEW_RACE_MAX);
  assert.equal(Core.raceRanking(loaded, 'score').total, 16 + Core.NEW_RACE_MAX);
  Core.tick(loaded, T0 + 8 * 3600 * 1000, () => 0);
  assert.equal(loaded.newRaces.length, Core.NEW_RACE_MAX); // offline bez duplicit nad strop
  /* Migrace v26: na začátku žádné nové rasy. */
  const old = fresh('earth');
  const saved = JSON.parse(JSON.stringify(old));
  saved.version = 'v26'; delete saved.newRaces; delete saved.pendingSecession;
  const migrated = Core.normalizeState(config, saved, T0);
  assert.deepEqual(migrated.newRaces, []);
  assert.equal(Core.raceRanking(migrated, 'score').total, 16);
});

test('v28 design audit: save v27 se načte bez ztráty postupu, verze v29.1', () => {
  const s = fresh('earth');
  s.resources.naquadah = 4321;
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v27';
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.raceId, 'earth');
  assert.equal(loaded.resources.naquadah, 4321);
  assert.equal(loaded.planets.length, s.planets.length);
});

test('v29 Stavby A+B: save v28 se načte bez ztráty postupu, verze v29.1, save klíč v27', () => {
  const s = fresh('earth');
  s.resources.naquadah = 4321;
  const home = s.planets.find(p => p.id === 'home');
  home.buildings.mineNaquadah = 3;
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v28';
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.resources.naquadah, 4321);
  assert.equal(loaded.planets.find(p => p.id === 'home').buildings.mineNaquadah, 3);
  const fs = require('node:fs');
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  assert.match(ui, /stellar_save_v27/);
  assert.match(ui, /BUILDING_CATEGORIES/);
  assert.doesNotMatch(ui, /building-tile/);
});

test('v29.1 navigace v jedné řadě: save v29 se načte bez ztráty postupu, verze v29.1', () => {
  const s = fresh('ancient');
  s.resources.naquadah = 4027;
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v29';
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.raceId, 'ancient');
  assert.equal(loaded.resources.naquadah, 4027);
  const fs = require('node:fs');
  const css = fs.readFileSync(__dirname + '/../public/style.css', 'utf8');
  assert.match(css, /#bottom-nav\{display:grid;grid-template-columns:repeat\(8,minmax\(0,1fr\)\)/);
  assert.doesNotMatch(css, /#bottom-nav\{[^}]*grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  assert.match(ui, /stellar_save_v27/);
});

test('v30 úkoly: průběh z akcí, odměna jen jednou, denní reset', () => {
  const s = fresh('earth');
  assert.equal(s.tasks.daily.length, 3);
  const task = s.tasks.daily[0];
  Core.recordAction(s, task.action, task.target);
  assert.equal(s.tasks.daily.find(t => t.id === task.id).progress, task.target);
  const before = s.resources.naquadah;
  assert.equal(Core.claimTask(s, task.id).ok, true);
  assert.ok(s.resources.naquadah > before || task.reward.naquadah === 0);
  assert.equal(Core.claimTask(s, task.id).ok, false);
  const nextDay = Core.normalizeState(config, JSON.parse(JSON.stringify(s)), T0 + 86400000);
  assert.notEqual(nextDay.tasks.day, s.tasks.day);
  assert.ok(nextDay.tasks.daily.every(t => t.progress === 0 && !t.claimed));
});

test('v30 milníky a úspěchy: odměna jen jednou', () => {
  const s = fresh('earth');
  s.planets.filter(p => p.status === 'neutral').slice(0, 2)
    .forEach(p => { p.status = 'owned'; p.ownerRaceId = 'earth'; });
  const m = Core.milestoneStatus(s).find(x => x.id === 'planets3');
  assert.equal(m.done, true);
  assert.equal(Core.claimMilestone(s, 'planets3').ok, true);
  assert.equal(Core.claimMilestone(s, 'planets3').ok, false);
  Core.recordAction(s, 'colonize', 1);
  assert.equal(Core.claimAchievement(s, 'firstColony').ok, true);
  assert.equal(Core.claimAchievement(s, 'firstColony').ok, false);
});

test('v30 události: spawn, volba s důsledkem, historie, expirace', () => {
  const s = fresh('earth'); s.ageSec = 2000; s.event.cooldownSec = 0;
  Core.processV30(s, 60, () => 0, []);
  assert.ok(Core.pendingEvent(s));
  const before = s.stats.eventsResolved;
  const pending = Core.pendingEvent(s);
  const r = Core.chooseEvent(s, pending.options[pending.options.length - 1].id, () => 0.5);
  assert.equal(r.ok, true);
  assert.equal(s.stats.eventsResolved, before + 1);
  assert.equal(s.event.history.length, 1);
  assert.equal(Core.pendingEvent(s), null);
  Core.spawnEvent(s, () => 0, []);
  s.event.pending.expiresSec = 10;
  Core.processV30(s, 20, () => 0, []);
  assert.equal(Core.pendingEvent(s), null);
});

test('v30 hrdinové: schopnost, cooldown, vybavení a zranění', () => {
  const s = fresh('earth');
  const engineer = s.heroes.find(h => h.role === 'engineer');
  s.planets[0].buildQueue.push({ building:'mineNaquadah', remainingSec:1200, totalSec:1200 });
  assert.equal(Core.useHeroAbility(s, engineer.id, () => 0).ok, true);
  assert.ok(s.planets[0].buildQueue[0].remainingSec <= 600);
  assert.equal(Core.useHeroAbility(s, engineer.id, () => 0).ok, false);
  s.equipmentInventory.scanner = 1;
  const before = Core.heroBonuses(s).research;
  assert.equal(Core.equipHero(s, engineer.id, 'scanner').ok, true);
  assert.ok(Core.heroBonuses(s).research > before);
  assert.equal(Core.unequipHero(s, engineer.id, 'device').ok, true);
  assert.equal(s.equipmentInventory.scanner, 1);
  Core.injureHero(s, engineer, 600, []);
  assert.equal(Core.heroBonuses(s).research, 0);
  Core.processV30(s, 601, () => 0, []);
  assert.equal(engineer.injuredSec, 0);
});

test('v30 statistiky, vítězství a New Game+', () => {
  const s = fresh('earth');
  Core.recordAction(s, 'battleWin', 2); Core.recordAction(s, 'trade', 3);
  const stats = Core.statistics(s);
  assert.equal(stats.battlesWon, 2); assert.equal(stats.trades, 3);
  assert.equal(Core.newGamePlus(s, config, T0).ok, false);
  s.planets.slice(0, 12).forEach(p => { p.status = p.id === 'home' ? 'home' : 'owned'; p.ownerRaceId = 'earth'; });
  s.aiFactions.forEach(f => { f.power = 10; });
  assert.equal(Core.checkVictory(s, []), true);
  assert.equal(Core.checkVictory(s, []), false);
  s.achievementsClaimed.firstColony = true;
  const ng = Core.newGamePlus(s, config, T0);
  assert.equal(ng.ok, true);
  assert.equal(ng.state.ngPlus, 1);
  assert.equal(ng.state.achievementsClaimed.firstColony, true);
  assert.ok(ng.state.resources.naquadah > 1200);
  assert.equal(ng.state.needsRaceChoice, true);
});

test('v30 obtížnost a nastavení', () => {
  const s = fresh('earth');
  assert.equal(Core.setDifficulty(s, 'hard', true).ok, true);
  assert.equal(s.difficulty, 'normal'); assert.equal(s.nextDifficulty, 'hard');
  assert.equal(Core.setSetting(s, 'sound', false).ok, true);
  assert.equal(s.settings.sound, false);
  const freshState = Core.createInitialState(config, T0);
  assert.equal(Core.setDifficulty(freshState, 'easy').ok, true);
  assert.equal(freshState.difficulty, 'easy');
});

test('v30 migrace v29.1 a poškozený save bez ztráty postupu', () => {
  const s = fresh('ancient');
  s.resources.naquadah = 4027; s.techFragments = 7;
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v29.1';
  delete saved.tasks; delete saved.stats; delete saved.event; delete saved.settings;
  saved.heroes[0].equipment = { device:'neexistuje' };
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.raceId, 'ancient');
  assert.equal(loaded.resources.naquadah, 4027);
  assert.equal(loaded.techFragments, 7);
  assert.equal(loaded.tasks.daily.length, 3);
  assert.deepEqual(loaded.heroes[0].equipment, {});
  const damaged = Core.normalizeState(config,
    { version:'v30', raceId:'earth', tasks:'x', stats:{ builds:'x' }, event:{ pending:{ id:'x', expiresSec:5 } } }, T0);
  assert.equal(damaged.tasks.daily.length, 3);
  assert.equal(damaged.event.pending, null);
});

test('v30 offline doběhnutí bez duplicit událostí a úkolů', () => {
  const s = fresh('earth'); s.ageSec = 2000; s.event.cooldownSec = 10;
  const events = Core.tick(s, T0 + 3600000, () => 0);
  assert.ok(Core.pendingEvent(s));
  const seq = s.event.seq;
  Core.tick(s, T0 + 3600000, () => 0);
  assert.equal(s.event.seq, seq);
  assert.ok(Array.isArray(events));
});

test('v31 AI A+B: migrace v30 a statistiky na Domů, ne v AI', () => {
  const s = fresh('ancient');
  s.resources.naquadah = 4027; s.techFragments = 7;
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v30';
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.raceId, 'ancient');
  assert.equal(loaded.resources.naquadah, 4027);
  assert.equal(loaded.techFragments, 7);
  const fs = require('node:fs');
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  const css = fs.readFileSync(__dirname + '/../public/style.css', 'utf8');
  const sw = fs.readFileSync(__dirname + '/../public/sw.js', 'utf8');
  assert.match(ui, /stellar_save_v34/);
  assert.match(ui, /stellar_save_v32/);
  assert.match(ui, /stellar_save_v30/);
  assert.match(ui, /renderAiSummary/);
  assert.match(ui, /label: 'Rasy'/);
  assert.match(ui, /label: 'Obchod'/);
  assert.match(ui, /label: 'Žebříček'/);
  assert.doesNotMatch(ui, /label: 'Diplomacie'/);
  assert.doesNotMatch(ui, /label: 'Statistiky'/);
  assert.doesNotMatch(ui, /function renderDiplomacy/);
  assert.doesNotMatch(ui, /function renderStats\(/);
  assert.match(ui, /renderStatsHome\(c\)/);
  assert.match(css, /\.ai-subtabs\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /\.race-main\{/);
  assert.match(sw, /stellar-command-v36/);
});

test('v31.1 AI kompaktně a cache se aktualizuje', () => {
  const s = fresh('ancient');
  s.resources.naquadah = 4027;
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v31';
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.resources.naquadah, 4027);
  const fs = require('node:fs');
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  const css = fs.readFileSync(__dirname + '/../public/style.css', 'utf8');
  const sw = fs.readFileSync(__dirname + '/../public/sw.js', 'utf8');
  const index = fs.readFileSync(__dirname + '/../public/index.html', 'utf8');
  const server = fs.readFileSync(__dirname + '/../server.js', 'utf8');
  // stará velká karta Diplomacie a dlouhé texty ze screenshotu v UI nejsou
  assert.doesNotMatch(ui, /Vztah −100 až \+100/);
  assert.doesNotMatch(ui, /Tvá moc/);
  assert.doesNotMatch(ui, /ras před tebou/);
  assert.doesNotMatch(ui, /Technologie k výměně/);
  assert.doesNotMatch(ui, /card\(c, 'Diplomacie'\)/);
  assert.doesNotMatch(ui, /card\(c, 'Rasy'\)/);
  assert.match(ui, /ai-actions/);
  assert.match(css, /\.ai-actions button\{/);
  // aktualizace: verzované assety, no-cache na serveru, SW bez HTTP cache + reload jednou
  assert.match(index, /game\.js\?v=36/);
  assert.match(index, /style\.css\?v=36/);
  assert.match(index, /id="game-version">v36</);
  assert.match(server, /maxAge: 0/);
  assert.doesNotMatch(server, /'1h'/);
  assert.match(sw, /stellar-command-v36/);
  assert.match(sw, /cache: 'no-store'/);
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /clients\.claim/);
  assert.match(ui, /controllerchange/);
  assert.match(ui, /sg-sw-reloaded/);
  assert.match(ui, /updateViaCache: 'none'/);
});

test('v32 portréty hrdinů: 80 tváří, migrace v31.1, offline data', () => {
  const s = fresh('nox');
  s.resources.naquadah = 4321;
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v31.1';
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.raceId, 'nox');
  assert.equal(loaded.resources.naquadah, 4321);
  assert.ok(loaded.heroes.length >= 2);
  const fs = require('node:fs');
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  const css = fs.readFileSync(__dirname + '/../public/style.css', 'utf8');
  const sw = fs.readFileSync(__dirname + '/../public/sw.js', 'utf8');
  const index = fs.readFileSync(__dirname + '/../public/index.html', 'utf8');
  const data = fs.readFileSync(__dirname + '/../public/heroes-data.js', 'utf8');
  // 4 sprite sheety 5x4 = 80 portrétů, vložené WebP, žádné externí URL
  assert.equal((data.match(/data:image\/webp;base64,/g) || []).length, 4);
  assert.doesNotMatch(data, /https?:\/\//);
  assert.ok(data.length < 600000, 'portréty musí zůstat lehké pro mobil');
  // všech 16 ras v mapování, permutace sloupců pro Anteaus/Lya apod.
  for (const race of Core.RACES) assert.match(ui, new RegExp("'" + race.id + "'"));
  assert.match(ui, /HERO_PORTRAIT_RACES/);
  assert.match(ui, /nox:\[1,0,2,3,4\]/);
  assert.match(ui, /function heroAvatar\(hero\)/);
  assert.match(ui, /avatar-portrait/);
  assert.match(ui, /probe\.onerror/); // písmenový fallback
  assert.match(css, /\.avatar-portrait\{color:transparent/);
  assert.match(css, /background-size:500% 400%/);
  assert.match(index, /heroes-data\.js\?v=36/);
  assert.match(index, /id="game-version">v36</);
  assert.match(sw, /stellar-command-v36/);
  assert.match(sw, /heroes-data\.js\?v=36/);
  assert.match(ui, /stellar_save_v34/);
  assert.match(ui, /stellar_save_v32/);
});

test('v32.1 GitHub Pages a export/import savu', () => {
  const fs = require('node:fs');
  const rootIndex = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  const root404 = fs.readFileSync(__dirname + '/../404.html', 'utf8');
  assert.match(rootIndex, /url=public\//);
  assert.ok(fs.existsSync(__dirname + '/../.nojekyll'));
  assert.doesNotMatch(root404, /href="\/"/);
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  assert.match(ui, /Exportovat uloženou hru/);
  assert.match(ui, /Importovat uloženou hru/);
  const s = Core.normalizeState(null, null, 1700000000000);
  Core.chooseRace(s, 'earth', 1700000000000);
  s.resources.naquadah = 4321;
  const exported = Core.exportSave(s, 1700000001000);
  const back = Core.importSave(null, exported, 1700000002000);
  assert.equal(back.ok, true);
  assert.equal(back.state.raceId, 'earth');
  assert.equal(back.state.resources.naquadah, 4321);
  assert.equal(back.state.version, 'v36');
  assert.equal(Core.importSave(null, 'tohle neni json', 1700000002000).ok, false);
  assert.equal(Core.importSave(null, '{"app":"jina","state":{}}', 1700000002000).ok, false);
  assert.equal(Core.importSave(null, '{"version":"v32","planets":[],"resources":{"naquadah":1,"trinium":2}}', 1700000002000).ok, false);
});

test('v33 Planety A+B: vzdálenost od domovské, řazení a filtry', () => {
  const s = fresh('nox');
  const home = Core.homePlanet(s);
  assert.equal(home.status, 'home');
  const homeInfo = Core.distanceFromHome(s, home);
  assert.equal(homeInfo.isHome, true);
  assert.equal(homeInfo.travelSec, 0);
  assert.equal(homeInfo.band, 'domovská');
  const far = s.planets.find(p => p.galaxy !== home.galaxy);
  const farInfo = Core.distanceFromHome(s, far);
  const quote = Core.missionQuote(s, home.id, far.id, {});
  assert.equal(farInfo.travelSec, quote.travelSec);
  assert.equal(farInfo.distance, quote.distance);
  assert.equal(farInfo.crossGalaxy, true);
  assert.equal(farInfo.band, 'jiná galaxie');
  assert.ok(farInfo.travelSec >= 1800, 'jiná galaxie hodiny, ne minuty');
  const mine = Core.planetList(s, 'mine', 'Vše');
  assert.equal(mine[0].planet.id, home.id);
  const neutral = Core.planetList(s, 'neutral', 'Vše');
  assert.ok(neutral.length > 0 && neutral.every(i => i.planet.status === 'neutral'));
  for (let i = 1; i < neutral.length; i++)
    assert.ok(neutral[i].info.travelSec >= neutral[i - 1].info.travelSec, 'řazeno od nejbližší');
  const ai = Core.planetList(s, 'ai', home.galaxy);
  assert.ok(ai.every(i => i.planet.status === 'ai' && i.planet.galaxy === home.galaxy));
  const anomalies = Core.planetList(s, 'anomalies', 'Vše');
  assert.ok(anomalies.length >= 3 && anomalies.every(i => i.kind === 'anomaly' && i.info.travelSec > 0));
  const fs = require('node:fs');
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  const css = fs.readFileSync(__dirname + '/../public/style.css', 'utf8');
  assert.match(ui, /planet-distance/);
  assert.match(ui, /od domovské/);
  assert.match(ui, /planetMapOpen/);
  assert.doesNotMatch(ui, /planet-visual|planetVisualClass|planet-card/);
  assert.doesNotMatch(css, /\.planet-visual/);
});

test('v33 notifikace: kategorie, tichý režim, deduplikace, migrace a export', () => {
  const s = fresh('earth');
  const n = s.settings.notifications;
  assert.deepEqual([n.attacks, n.missions, n.buildings, n.messages, n.tasks],
    [true, true, false, true, false]);
  assert.equal(Core.classifyNotification('⚠ Wraithové míří na planetu Abydos'), 'attacks');
  assert.equal(Core.classifyNotification('Sklizeň Wraithů míří na Athos'), 'attacks');
  assert.equal(Core.classifyNotification('Expedice se vrátila s kořistí'), 'missions');
  assert.equal(Core.classifyNotification('Stavba dokončena: Důl na planetě Země'), 'buildings');
  assert.equal(Core.classifyNotification('Nová obchodní nabídka od Tollánů'), 'messages');
  assert.equal(Core.classifyNotification('Úkol splněn: Postav 3 budovy'), 'tasks');
  const noon = new Date(2026, 11, 24, 12, 0).getTime();
  const night = new Date(2026, 11, 24, 23, 30).getTime();
  assert.equal(Core.notificationDecision(s, 'missions', noon).notify, true);
  assert.equal(Core.notificationDecision(s, 'buildings', noon).notify, false);
  assert.equal(Core.notificationDecision(s, 'missions', night).reason, 'quiet');
  assert.equal(Core.notificationDecision(s, 'attacks', night, true).notify, true);
  Core.setNotificationSetting(s, 'criticalAttacks', false);
  assert.equal(Core.notificationDecision(s, 'attacks', night, true).reason, 'quiet');
  Core.setNotificationSetting(s, 'buildings', true);
  Core.setNotificationSetting(s, 'quietStart', 21);
  assert.equal(s.settings.notifications.buildings, true);
  assert.equal(s.settings.notifications.quietStart, 21);
  assert.equal(Core.claimNotification(s, 'attack:test', noon), true);
  assert.equal(Core.claimNotification(s, 'attack:test', noon), false);
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v32.1';
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.settings.notifications.buildings, true);
  assert.equal(Core.claimNotification(loaded, 'attack:test', noon), false);
  const back = Core.importSave(null, Core.exportSave(loaded, noon), noon);
  assert.equal(back.ok, true);
  assert.equal(back.state.settings.notifications.quietStart, 21);
  const fs = require('node:fs');
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  const sw = fs.readFileSync(__dirname + '/../public/sw.js', 'utf8');
  const index = fs.readFileSync(__dirname + '/../public/index.html', 'utf8');
  assert.match(ui, /Povolit notifikace/);
  assert.match(ui, /Testovací notifikace/);
  assert.match(ui, /Tichý režim v noci/);
  assert.match(ui, /showNotification/);
  assert.match(sw, /notificationclick/);
  assert.match(sw, /stellar-command-v36/);
  assert.match(index, /id="game-version">v36</);
});

test('v34 živá galaxie: AI válka, fronta, žádost o pomoc a blok', () => {
  const s = fresh('earth');
  s.ageSec = 10000;
  let seed = 42;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let started = false;
  for (let i = 0; i < 40 && !started; i++) started = Core.startAiWar(s, rng, []);
  assert.equal(started, true);
  const galaxy = Core.galaxyStatus(s);
  assert.equal(galaxy.wars.length, 1);
  assert.ok(galaxy.news.some(n => n.kind === 'war'));
  const war = galaxy.wars[0];
  assert.ok(war.frontPlanetId);
  /* Průběh války: skóre a ztráty rostou, planeta se může přesunout, poslední planeta nepadne. */
  const planetsBefore = s.planets.filter(p => p.status === 'ai').length;
  for (let i = 0; i < 30; i++) Core.processGalaxy(s, 300, rng, [], T0 + i * 300000);
  assert.ok(s.planets.filter(p => p.status === 'ai').length >= planetsBefore - 2);
  assert.ok(Core.galaxyStatus(s).news.length > 1);
  /* Žádost o pomoc: suroviny posílí oběť a vztahy, podruhé už nejde. */
  const victim = s.aiFactions.find(f => f.status !== 'war');
  s.galaxy.requests = [{ id: 999, kind: 'aid', fromRaceId: victim.raceId,
    againstRaceId: null, warId: null, expiresSec: 3600, title: 'Žádost', text: 'Pomoz.' }];
  const powerBefore = victim.power, relBefore = victim.relation;
  s.resources.naquadah = 2000; s.resources.trinium = 1000;
  assert.equal(Core.answerRequest(s, 999, 'resources').ok, true);
  assert.ok(victim.power > powerBefore);
  assert.ok(victim.relation > relBefore);
  assert.equal(Core.answerRequest(s, 999, 'resources').ok, false);
  /* Blok: vstup dá obranu a obchod, odchod vztahy sníží. */
  const allyA = s.aiFactions.find(f => f.status !== 'war');
  const allyB = s.aiFactions.find(f => f !== allyA && f.status !== 'war');
  allyA.status = 'neutral'; allyB.status = 'neutral';
  s.galaxy.blocs = [{ id: 'bloc-test', name: 'Testovací blok', members: [allyA.raceId, allyB.raceId] }];
  const home = s.planets.find(p => p.status === 'home');
  const defBefore = Core.defensePower(s, home);
  assert.equal(Core.joinBloc(s, 'bloc-test').ok, true);
  assert.ok(Core.galaxyStatus(s).blocs[0].members.includes(s.raceId));
  assert.ok(Core.defensePower(s, home) > defBefore);
  assert.equal(Core.leaveBloc(s).ok, true);
  assert.equal(Core.galaxyStatus(s).playerBlocId, null);
});

test('v34 rada: hlasování má skutečný dopad a historie', () => {
  const s = fresh('earth');
  const target = s.aiFactions[0];
  const powerBefore = target.power;
  s.galaxy.council.pending = { id: 77, kind: 'sanctions', targetRaceId: target.raceId,
    proposerRaceId: null, expiresSec: 3600, aiYes: 5, aiNo: 4, playerVote: null,
    effect: 'Síla klesne.' };
  const result = Core.voteCouncil(s, 'yes');
  assert.equal(result.ok, true);
  assert.equal(result.passed, true);
  assert.ok(target.power < powerBefore);
  assert.equal(Core.galaxyStatus(s).council.pending, null);
  assert.ok(Core.galaxyStatus(s).council.history.length >= 1);
  assert.equal(Core.voteCouncil(s, 'yes').ok, false);
  /* Embargo zastaví obchodní trasu a zpomalí růst. */
  const trader = s.aiFactions[1];
  trader.status = 'trade'; trader.relation = 50;
  const incomeBefore = Core.tradeRouteIncome(s);
  assert.ok(incomeBefore > 0);
  s.galaxy.embargo[trader.raceId] = 7200;
  assert.ok(Core.tradeRouteIncome(s) < incomeBefore);
});

test('v34 sezóna: cíl, dílčí cíle, konec, odkaz a nová sezóna', () => {
  const s = fresh('earth');
  const status = Core.seasonStatus(s, T0);
  assert.equal(status.number, 1);
  assert.equal(status.days, 7);
  assert.ok(status.target > status.value);
  assert.ok(Core.productionPerMinute(s).naquadah > 0);
  /* Dílčí cíl z reálných akcí, odměna jen jednou. */
  s.stats.builds += 6;
  const sub = Core.seasonStatus(s, T0).subgoals.find(x => x.id === 'builds');
  assert.equal(sub.done, true);
  assert.equal(Core.claimSeasonSubgoal(s, 'builds').ok, true);
  assert.equal(Core.claimSeasonSubgoal(s, 'builds').ok, false);
  /* Konec po 7 dnech: shrnutí, body odkazu, volba bonusu se stropem. */
  const events = Core.tick(s, T0 + 8 * 86400000, () => 0.5);
  assert.equal(s.season.mode, 'ended');
  assert.ok(s.season.summary);
  assert.ok(s.season.legacy.points >= 1);
  assert.ok(events.some(e => /Sezóna 1/.test(e)));
  assert.equal(Core.chooseLegacyPerk(s, 'production').ok, true);
  assert.equal(Core.chooseLegacyPerk(s, 'science').ok, false);
  /* Nová sezóna: nový start, odkaz/úspěchy/nastavení zůstávají, téma se střídá. */
  s.achievementsClaimed.firstColony = true;
  const next = Core.startNextSeason(s, config, T0 + 8 * 86400000);
  assert.equal(next.ok, true);
  assert.equal(next.state.season.number, 2);
  assert.notEqual(next.state.season.themeId, s.season.themeId);
  assert.equal(next.state.season.legacy.perks.production, 1);
  assert.equal(next.state.achievementsClaimed.firstColony, true);
  assert.equal(next.state.needsRaceChoice, true);
  /* Volné pokračování nic nemaže. */
  const planets = Core.playerPlanets(s).length;
  assert.equal(Core.continueFreePlay(s).ok, true);
  assert.equal(Core.playerPlanets(s).length, planets);
  assert.equal(s.season.mode, 'free');
});

test('v34 migrace z v33 a export/import zachová galaxii i sezónu', () => {
  const s = fresh('nox');
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v33';
  delete saved.galaxy; delete saved.season;
  saved.resources.naquadah = 7777;
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.resources.naquadah, 7777);
  assert.equal(loaded.season.number, 1);
  assert.equal(loaded.season.baseline.planets, Core.playerPlanets(loaded).length);
  assert.ok(Array.isArray(loaded.galaxy.wars));
  loaded.season.legacy.perks = { production: 3, science: 3, defense: 3, trade: 3, start: 3 };
  loaded.galaxy.wars = [{ id: 5, a: 'goauld', b: 'jaffa', frontPlanetId: 'chulak',
    scoreA: 2, scoreB: 1, lossesA: 40, lossesB: 55, ageSec: 600 }];
  const back = Core.importSave(config, Core.exportSave(loaded, T0), T0);
  assert.equal(back.ok, true);
  assert.equal(back.state.galaxy.wars.length, 1);
  assert.ok(Core.seasonStatus(back.state, T0).legacyTotal <= 6);
  /* Poškozená galaxie/sezóna se normalizuje, hra nespadne. */
  const broken = JSON.parse(JSON.stringify(loaded));
  broken.galaxy = { wars: [{ a: 'x', b: 'y' }], blocs: 'ne', council: 5, requests: [{}], news: 'ne' };
  broken.season = { number: 'x', themeId: 'ne', mode: 'ne', legacy: { perks: { production: 99 } } };
  const fixed = Core.normalizeState(config, broken, T0);
  assert.equal(fixed.galaxy.wars.length, 0);
  assert.equal(fixed.season.mode, 'season');
  assert.ok(Core.seasonStatus(fixed, T0).legacyTotal <= 6);
  const fs = require('node:fs');
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  assert.match(ui, /Zprávy z galaxie/);
  assert.match(ui, /Hlasovat pro/);
  assert.match(ui, /Sezóna/);
  assert.match(ui, /stellar_save_v34/);
  assert.doesNotMatch(ui, /innerHTML/);
});

/* ===== v35 Nové světy + Správci + Výzvy bez serveru ===== */
function freshSeed(seed, raceId) {
  const s = Core.createInitialState(config, T0, { seed });
  Core.chooseRace(s, raceId || 'earth');
  return s;
}

test('v35 nové světy: generování ze seedu je deterministické a strop drží', () => {
  const a = freshSeed(12345); const b = freshSeed(12345); const c = freshSeed(999);
  Core.discoverSector(a, 'mw-aurelia', [], 'test');
  Core.discoverSector(b, 'mw-aurelia', [], 'test');
  Core.discoverSector(c, 'mw-aurelia', [], 'test');
  const gen = s => s.planets.filter(p => p.generated)
    .map(p => [p.id, p.name, p.type, p.status, p.x, p.y]);
  assert.deepEqual(gen(a), gen(b));
  assert.notDeepEqual(gen(a), gen(c));
  assert.equal(a.planets.length, 24);
  assert.equal(Core.discoverSector(a, 'mw-aurelia', [], 'test'), null);
  assert.equal(a.planets.length, 24);
  Core.SECTORS.forEach(sector => Core.discoverSector(a, sector.id, [], 'test'));
  assert.equal(a.planets.filter(p => p.generated).length, Core.GENERATED_PLANET_MAX);
  assert.equal(a.planets.length, 40);
  const status = Core.explorationStatus(a);
  assert.equal(status.discoveredCount, 9);
  assert.equal(status.generatedPlanets, 18);
  a.planets.filter(p => p.generated).forEach(p => {
    assert.ok(p.type && p.galaxy && p.sectorId);
    assert.notEqual(p.ownerRaceId, 'earth');
  });
});

test('v35 sonda objeví sektor až po příletu, bez duplicit, planeta jde kolonizovat', () => {
  const s = freshSeed(4242);
  const r = Core.launchProbe(s, 'mw-aurelia', 'home');
  assert.equal(r.ok, true);
  assert.equal(Core.launchProbe(s, 'mw-aurelia', 'home').ok, false);
  assert.equal(s.planets.length, 22);
  Core.tick(s, T0 + (r.travelSec + 5) * 1000, () => 0.99);
  assert.equal(s.planets.length, 24);
  assert.ok(s.exploration.discovered.includes('mw-aurelia'));
  assert.equal(Core.launchProbe(s, 'mw-aurelia', 'home').ok, false);
  const neutral = s.planets.find(p => p.generated && p.status === 'neutral');
  assert.ok(neutral);
  s.resources.naquadah = 10000; s.resources.trinium = 10000;
  const col = Core.colonizePlanet(s, neutral.id, 'home', 10);
  assert.equal(col.ok, true);
  Core.tick(s, T0 + (r.travelSec + col.travelSec + 10) * 1000, () => 0.99);
  assert.equal(s.planets.find(p => p.id === neutral.id).status, 'owned');
  const next = Core.discoverNextSector(s, 'Pegasus', [], 'expedice');
  assert.equal(next.galaxy, 'Pegasus');
});

test('v35 správce respektuje plán a rezervu, vypnutý nic nedělá', () => {
  const s = freshSeed(777);
  const home = s.planets.find(p => p.id === 'home');
  Core.processGovernors(s, 3600, [], T0);
  assert.equal(home.buildQueue.length, 0);
  assert.equal(Core.setGovernor(s, 'home', 'mining').ok, true);
  Core.setGovernorSettings(s, { reserveNaquadah: 100000, reserveTrinium: 100000 });
  s.resources.naquadah = 5000; s.resources.trinium = 5000;
  Core.processGovernors(s, 3600, [], T0);
  assert.equal(home.buildQueue.length, 0);
  assert.equal(s.resources.naquadah, 5000);
  Core.setGovernorSettings(s, { reserveNaquadah: 0, reserveTrinium: 0 });
  const before = s.resources.naquadah;
  Core.processGovernors(s, 3600, [], T0);
  assert.ok(home.buildQueue.length >= 1 && home.buildQueue.length <= 2);
  assert.ok(s.resources.naquadah < before && s.resources.naquadah >= 0);
  assert.ok(Core.governorStatus(s).log.length >= 1);
  /* Offline doběhnutí znovu: žádné duplicity nad strop fronty, suroviny neklesnou pod nulu. */
  Core.processGovernors(s, 8 * 3600, [], T0);
  assert.ok(home.buildQueue.length <= 2);
  assert.ok(s.resources.naquadah >= 0 && s.resources.trinium >= 0);
});

test('v35.1 správce nikdy nevyrábí armádu, výzkum běží dál', () => {
  const s = freshSeed(888);
  s.resources.naquadah = 100000; s.resources.trinium = 100000;
  /* Starý plán armáda se převede na obranu a jednotky se nezařadí. */
  assert.equal(Core.setGovernor(s, 'home', 'army').ok, true);
  assert.equal(Core.governorStatus(s).rows[0].plan, 'defense');
  Core.setGovernorSettings(s, { reserveNaquadah: 0, reserveTrinium: 0, researchBranch: 'military' });
  Core.processGovernors(s, 3600, [], T0);
  assert.equal(s.unitQueue.length, 0);
  assert.ok(s.researchQueue.length >= 1);
  assert.ok(!Core.governorStatus(s).log.some(e => /výrobu/.test(e.text)));
  /* Ani vyvážený plán jednotky nevyrábí. */
  Core.setGovernor(s, 'home', 'balanced');
  Core.processGovernors(s, 8 * 3600, [], T0);
  assert.equal(s.unitQueue.length, 0);
  const tech = Core.TECH_BY_ID[s.researchQueue[0].techId];
  assert.equal(tech.branch, 'military');
});

test('v35 výzva: kód round-trip, poškozený kód odmítnut, start zachová podmínky', () => {
  const s = freshSeed(31337);
  const code = Core.createChallengeCode(s);
  assert.match(code, /^SGV1\./);
  const parsed = Core.parseChallengeCode(code);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.challenge.seed, 31337);
  assert.equal(parsed.challenge.raceId, 'earth');
  const broken = code.slice(0, -1) + (code.endsWith('0') ? '1' : '0');
  assert.equal(Core.parseChallengeCode(broken).ok, false);
  assert.equal(Core.parseChallengeCode('nesmysl').ok, false);
  const started = Core.startChallenge(config, code, T0, s);
  assert.equal(started.ok, true);
  assert.equal(started.state.worldSeed, 31337);
  assert.equal(started.state.raceId, 'earth');
  assert.equal(started.state.challenge.seed, 31337);
  assert.equal(started.state.needsRaceChoice, false);
  const resultCode = Core.createResultCode(started.state, T0);
  assert.match(resultCode, /^SGR1\./);
  const result = Core.parseResultCode(resultCode);
  assert.equal(result.ok, true);
  assert.equal(result.result.seed, 31337);
  assert.ok(result.result.score >= 0 && result.result.planets >= 1);
  const brokenResult = resultCode.slice(0, -1) + (resultCode.endsWith('0') ? '1' : '0');
  assert.equal(Core.parseResultCode(brokenResult).ok, false);
});

test('v35 migrace z v34 a export/import zachová světy, správce i výzvu', () => {
  const old = freshSeed(555);
  const saved = JSON.parse(JSON.stringify(old));
  saved.version = 'v34';
  delete saved.exploration; delete saved.governors; delete saved.challenge; delete saved.worldSeed;
  saved.resources.naquadah = 4321;
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.resources.naquadah, 4321);
  assert.equal(Core.explorationStatus(loaded).totalSectors, 9);
  assert.equal(Core.governorStatus(loaded).rows[0].plan, 'off');
  Core.discoverSector(loaded, 'peg-lantea-edge', [], 'test');
  Core.setGovernor(loaded, 'home', 'balanced');
  const started = Core.startChallenge(config, Core.createChallengeCode(loaded), T0, loaded);
  Core.discoverSector(started.state, 'ida-asgard-shade', [], 'test');
  Core.setGovernor(started.state, 'home', 'trade');
  const back = Core.importSave(config, Core.exportSave(started.state, T0), T0);
  assert.equal(back.ok, true);
  assert.equal(back.state.version, 'v36');
  assert.ok(back.state.exploration.discovered.includes('ida-asgard-shade'));
  assert.equal(back.state.planets.filter(p => p.generated).length, 2);
  assert.equal(Core.governorStatus(back.state).rows[0].plan, 'trade');
  assert.equal(back.state.challenge.seed, started.state.worldSeed);
  const fs = require('node:fs');
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  const index = fs.readFileSync(__dirname + '/../public/index.html', 'utf8');
  const sw = fs.readFileSync(__dirname + '/../public/sw.js', 'utf8');
  assert.match(ui, /Nové světy/);
  assert.match(ui, /Správce planety/);
  assert.match(ui, /Výzvy bez serveru/);
  assert.match(ui, /nejde ověřit podvádění/);
  assert.match(ui, /stellar_save_v36/);
  assert.match(ui, /stellar_save_v35/);
  assert.match(ui, /stellar_save_v34/);
  assert.match(index, /id="game-version">v36</);
  assert.match(sw, /stellar-command-v36/);
  assert.doesNotMatch(ui, /innerHTML/);
});

/* ===== v35.1 Správce bez armády + hromadná výroba ===== */
test('v35.1 uložený plán armáda se migrací převede na obranu bez výroby', () => {
  const s = freshSeed(1212);
  const saved = JSON.parse(JSON.stringify(s));
  saved.version = 'v35';
  saved.governors = { planets:{ home:'army' }, researchBranch:'off',
    reserveNaquadah:0, reserveTrinium:0, timerSec:0,
    log:[{ time:T0, text:'Správce (Země) zařadil výrobu 5× Pěchota.' }] };
  saved.resources.naquadah = 100000; saved.resources.trinium = 100000;
  const loaded = Core.normalizeState(config, saved, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(Core.governorStatus(loaded).rows[0].plan, 'defense');
  assert.equal(Core.governorStatus(loaded).log.length, 0);
  Core.processGovernors(loaded, 8 * 3600, [], T0);
  assert.equal(loaded.unitQueue.length, 0);
});

test('v35.1 hromadná výroba: náhled, rozdělení a jedno zařazení', () => {
  const s = freshSeed(3434);
  const home = s.planets.find(p => p.id === 'home');
  home.buildings.barracks = 2;
  const second = s.planets.find(p => p.status === 'owned' && p.id !== 'home') ||
    s.planets.find(p => p.id !== 'home');
  second.status = 'owned'; second.ownerRaceId = 'earth'; second.buildings.barracks = 1;
  s.resources.naquadah = 100000; s.resources.trinium = 100000;
  const quote = Core.bulkRecruitQuote(s, 'infantry', 30, 'all');
  assert.equal(quote.ok, true);
  assert.equal(quote.distribution.reduce((a, d) => a + d.amount, 0), 30);
  assert.equal(quote.distribution.length, 2);
  assert.ok(quote.cost.naquadah > 0 && quote.upkeepPerMinute > 0 && quote.finishSec > 0);
  assert.ok(quote.capacity.free >= 30);
  const before = s.resources.naquadah;
  const r = Core.bulkRecruit(s, 'infantry', 30, 'all');
  assert.equal(r.ok, true);
  assert.equal(s.resources.naquadah, before - quote.cost.naquadah);
  assert.equal(s.unitQueue.reduce((a, q) => a + q.amount, 0), 30);
  assert.ok(s.unitQueue.every(q => q.planetId));
  /* Jedna vybraná planeta dostane celou dávku. */
  const one = Core.bulkRecruit(s, 'infantry', 10, 'home');
  assert.equal(one.ok, true);
  assert.equal(s.unitQueue[s.unitQueue.length - 1].planetId, 'home');
  assert.equal(s.unitQueue[s.unitQueue.length - 1].amount, 10);
  /* Fronty planet běží souběžně a bez duplicit. */
  const reserveBefore = s.reserveUnits.infantry;
  Core.tick(s, T0 + 3600 * 1000, () => 0.99);
  assert.equal(s.reserveUnits.infantry, reserveBefore + 40);
  assert.equal(s.unitQueue.length, 0);
});

test('v35.1 hromadná výroba: limity ukážou maximum a nic nezařadí částečně', () => {
  const s = freshSeed(5656);
  const home = s.planets.find(p => p.id === 'home');
  home.buildings.barracks = 0; home.buildings.shipyard = 0;
  s.resources.naquadah = 100000; s.resources.trinium = 100000;
  let quote = Core.bulkRecruitQuote(s, 'infantry', 10, 'all');
  assert.equal(quote.ok, false);
  assert.match(quote.reason, /kasárny/);
  home.buildings.barracks = 1;
  quote = Core.bulkRecruitQuote(s, 'infantry', 500, 'all');
  assert.equal(quote.ok, false);
  assert.ok(quote.maxAmount < 500 && quote.maxAmount > 0);
  assert.match(quote.reason, /Maximum/);
  const queueBefore = s.unitQueue.length;
  const r = Core.bulkRecruit(s, 'infantry', 500, 'all');
  assert.equal(r.ok, false);
  assert.equal(r.maxAmount, quote.maxAmount);
  assert.equal(s.unitQueue.length, queueBefore);
  /* Zamčená jednotka a nedostatek surovin. */
  quote = Core.bulkRecruitQuote(s, 'capital', 1, 'all');
  assert.equal(quote.ok, false);
  assert.match(quote.reason, /zamčená/);
  s.resources.naquadah = 10; s.resources.trinium = 10;
  quote = Core.bulkRecruitQuote(s, 'infantry', 10, 'home');
  assert.equal(quote.ok, false);
  assert.match(quote.reason, /surovin/);
  /* Ruční výroba po jednotkách zůstává. */
  s.resources.naquadah = 10000; s.resources.trinium = 10000;
  assert.equal(Core.recruitUnit(s, 'infantry', 5).ok, true);
});

test('v35.1 migrace fronty výroby zachová planetu, UI má hromadnou výrobu', () => {
  const s = freshSeed(7878);
  s.resources.naquadah = 100000; s.resources.trinium = 100000;
  s.planets.find(p => p.id === 'home').buildings.barracks = 2;
  assert.equal(Core.bulkRecruit(s, 'infantry', 20, 'home').ok, true);
  const back = Core.importSave(config, Core.exportSave(s, T0), T0);
  assert.equal(back.ok, true);
  assert.equal(back.state.version, 'v36');
  assert.ok(back.state.unitQueue.length >= 1);
  assert.ok(back.state.unitQueue.every(q => q.planetId === 'home'));
  const fs = require('node:fs');
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  const core = fs.readFileSync(__dirname + '/../public/game-core.js', 'utf8');
  assert.match(ui, /Hromadná výroba/);
  assert.match(ui, /Armádu správce nevyrábí/);
  assert.match(ui, /Rozdělit mezi planety/);
  assert.doesNotMatch(core, /armyPlanet/);
  assert.doesNotMatch(ui, /innerHTML/);
});

/* ===== v36 Replikátoři + základny Antiků ===== */
function unlockAtlantis36(s) {
  s.campaign.atlantis.unlocked = true;
  s.campaign.atlantis.zpm = 1; s.campaign.atlantis.zpmCharge = 80;
  s.campaign.atlantis.shield = 80; s.campaign.atlantis.drones = 60;
  const at = s.planets.find(p => p.id === 'atlantis');
  at.status = 'owned'; at.ownerRaceId = s.raceId;
  return s;
}

test('v36 Replikátoři: vlna po Atlantis, varování, spojenci a společná obrana', () => {
  const s = unlockAtlantis36(freshSeed(3601));
  const asgard = s.aiFactions.find(f => f.raceId === 'asgard');
  asgard.status = 'alliance'; asgard.relation = 80; asgard.power = 1000;
  assert.equal(Core.replicatorStatus(s).active, false);
  s.campaign.replicators.timerSec = 10;
  const events = [];
  Core.processReplicators(s, 20, () => 0.5, events);
  const st = Core.replicatorStatus(s);
  assert.equal(st.active, true);
  assert.equal(st.wave, 1);
  assert.ok(st.incoming && st.target);
  assert.ok(st.incoming.remainingSec >= 3600);
  assert.ok(st.allies.some(a => a.raceId === 'asgard' && a.contribution === 120));
  assert.ok(st.joint.total > st.joint.own);
  assert.ok(events.some(e => /Replikátor/.test(e)));
  /* Nákaza snižuje produkci planety. */
  const before = Core.productionPerMinute(s).naquadah;
  s.campaign.replicators.infection.home = 80;
  assert.ok(Core.productionPerMinute(s).naquadah < before);
  /* Flotila do společné obrany přidá obranu po příletu. */
  s.campaign.replicators.incoming.remainingSec = 100000;
  s.fleets[0].units = { infantry:0, universal:0, ship:5, capital:0 };
  s.resources.naquadah = 100000;
  const def = Core.defendPlanet(s, st.target.id, 1, 'home');
  assert.equal(def.ok, true);
  Core.processMissions(s, def.travelSec + 5, () => 0.5, []);
  assert.ok(s.campaign.replicators.incoming.allyBonus > 0);
  /* Evakuace vlastní ohrožené planety. */
  s.campaign.replicators.incoming.planetId = 'home';
  s.resources.energy = 100;
  const ev = Core.evacuateReplicatorTarget(s);
  assert.equal(ev.ok, true);
  assert.ok(ev.moved > 0);
});

test('v36 Replikátoři: offline šíření omezené, domovská nepadne, obsazení po varování', () => {
  const s = unlockAtlantis36(freshSeed(3602));
  s.campaign.replicators.timerSec = 1;
  Core.processReplicators(s, 5, () => 0.5, []);
  assert.equal(s.campaign.replicators.active, true);
  /* Offline 8 h: žádná duplicita vlny, nákaza domova pod stropem. */
  s.campaign.replicators.infection.home = 70;
  Core.processReplicators(s, 8 * 3600, () => 0.5, []);
  assert.equal(s.campaign.replicators.wave, 1);
  assert.ok(Core.infectionOf(s, 'home') <= 80);
  assert.equal(s.planets.find(p => p.id === 'home').status, 'home');
  /* Slabá obrana + vysoká nákaza = dočasné obsazení kolonie. */
  const abydos = s.planets.find(p => p.id === 'abydos');
  abydos.status = 'owned'; abydos.ownerRaceId = 'earth';
  s.campaign.replicators.infection.abydos = 95;
  s.campaign.replicators.incoming = { id:999, planetId:'abydos', power:100000,
    remainingSec:1, totalSec:3600, evacuated:false, evacuatedPop:0, allyBonus:0 };
  Core.processReplicators(s, 10, () => 0.5, []);
  assert.equal(abydos.status, 'ai');
  assert.equal(abydos.ownerRaceId, 'replicator');
});

test('v36 Dakara: díly, aktivace vyčistí nákazu, odměna, další vlna silnější', () => {
  const s = unlockAtlantis36(freshSeed(3603));
  s.campaign.replicators.timerSec = 1;
  Core.processReplicators(s, 5, () => 0.5, []);
  assert.equal(Core.activateDakara(s).ok, false);
  assert.equal(Core.gainDakaraPart(s, 'test', []), true);
  s.campaign.replicators.parts = Core.replicatorPartsNeeded(s);
  s.campaign.replicators.infection.home = 50;
  s.resources.energy = 500;
  const before = s.resources.naquadah;
  const r = Core.activateDakara(s, []);
  assert.equal(r.ok, true);
  assert.equal(s.campaign.replicators.active, false);
  assert.equal(s.campaign.replicators.wavesCleared, 1);
  assert.equal(Core.infectionTotal(s), 0);
  assert.ok(s.resources.naquadah > before);
  assert.ok(Core.achievementStatus(s).find(a => a.id === 'dakara').done);
  assert.equal(Core.activateDakara(s).ok, false);
  s.campaign.replicators.timerSec = 1;
  Core.processReplicators(s, 5, () => 0.5, []);
  assert.equal(s.campaign.replicators.wave, 2);
  assert.equal(Core.replicatorPartsNeeded(s), 4);
  assert.equal(Core.classifyNotification('Replikátorská loď míří na planetu'), 'attacks');
});

test('v36 základny Antiků: stopy, odhalení, expedice, bonus a obrana', () => {
  const s = unlockAtlantis36(freshSeed(3604));
  Core.discoverSector(s, 'mw-aurelia', [], 'test');
  assert.equal(s.campaign.outposts.clues, 1);
  assert.match(Core.outpostStatus(s).next, /expedici/);
  Core.gainOutpostClue(s, 'expedice', []);
  Core.gainOutpostClue(s, 'výzkum', []);
  assert.equal(Core.outpostStatus(s).revealed, null);
  Core.gainOutpostClue(s, 'sektor', []);
  const st = Core.outpostStatus(s);
  assert.equal(st.clues, 4);
  assert.ok(st.revealed && st.revealed.info.travelSec > 0);
  assert.equal(Core.gainOutpostClue(s, 'navíc', []), false);
  s.reserveUnits.ship = 20;
  s.resources.naquadah = 100000;
  const hero = s.heroes[0];
  const launch = Core.launchOutpostExpedition(s, 20, hero.id, 'home');
  assert.equal(launch.ok, true);
  assert.equal(Core.launchOutpostExpedition(s, 1, null, 'home').ok, false);
  Core.processMissions(s, launch.travelSec + 5, () => 0.5, []);
  const after = Core.outpostStatus(s);
  assert.equal(after.completed, 1);
  assert.equal(after.bases.length, 1);
  assert.equal(after.clues, 0);
  assert.equal(after.chain, 2);
  assert.ok(after.productionBonus > 0);
  assert.ok(s.campaign.replicators.parts >= 1);
  assert.ok(Core.achievementStatus(s).find(a => a.id === 'outpost').done);
  /* Oprava a obrana základny flotilou. */
  s.campaign.outposts.bases[0].integrity = 40;
  s.resources.energy = 100;
  assert.equal(Core.repairOutpost(s, after.bases[0].id).ok, true);
  s.fleets[0].units = { infantry:0, universal:0, ship:3, capital:0 };
  const def = Core.defendOutpost(s, after.bases[0].id, 1, 'home');
  assert.equal(def.ok, true);
  Core.processMissions(s, def.travelSec + 5, () => 0.5, []);
  assert.ok(s.campaign.outposts.bases[0].integrity > 90);
});

test('v36 migrace z v35.1 a export/import zachová Replikátory i základny', () => {
  const s = unlockAtlantis36(freshSeed(3605));
  const old = JSON.parse(JSON.stringify(s));
  old.version = 'v35.1';
  delete old.campaign.replicators;
  delete old.campaign.outposts;
  const loaded = Core.normalizeState(config, old, T0);
  assert.equal(loaded.version, 'v36');
  assert.equal(loaded.campaign.replicators.active, false);
  assert.equal(loaded.campaign.outposts.clues, 0);
  /* Poškozený save: stropy nákazy a stop drží. */
  const bad = JSON.parse(JSON.stringify(s));
  bad.campaign.replicators.infection = { home:500, neexistuje:50 };
  bad.campaign.outposts.clues = 99;
  const clean = Core.normalizeState(config, bad, T0);
  assert.ok(Core.infectionOf(clean, 'home') <= 80);
  assert.equal(Core.infectionOf(clean, 'neexistuje'), 0);
  assert.ok(clean.campaign.outposts.clues <= 4);
  /* Export/import. */
  s.campaign.replicators.active = true;
  s.campaign.replicators.wave = 2;
  s.campaign.replicators.infection = { home:30 };
  s.campaign.outposts.bases = [{ id:'outpost-1', name:'Základna Antiků 1',
    galaxy:'Pegasus', x:30, y:30, bonus:'science', integrity:90 }];
  s.campaign.outposts.completed = 1;
  const back = Core.importSave(config, Core.exportSave(s, T0), T0);
  assert.equal(back.ok, true);
  assert.equal(back.state.version, 'v36');
  assert.equal(back.state.campaign.replicators.wave, 2);
  assert.equal(Core.infectionOf(back.state, 'home'), 30);
  assert.equal(back.state.campaign.outposts.bases.length, 1);
  const fs = require('node:fs');
  const ui = fs.readFileSync(__dirname + '/../public/game.js', 'utf8');
  const index = fs.readFileSync(__dirname + '/../public/index.html', 'utf8');
  const sw = fs.readFileSync(__dirname + '/../public/sw.js', 'utf8');
  assert.match(ui, /IV\. Replikátoři a zbraň Dakary/);
  assert.match(ui, /V\. Základny Antiků/);
  assert.match(ui, /stellar_save_v36/);
  assert.match(index, /id="game-version">v36</);
  assert.match(sw, /stellar-command-v36/);
  assert.doesNotMatch(ui, /innerHTML/);
});
