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
  assert.equal(abydos.status, 'owned');
  assert.equal(abydos.population, 10);
  assert.equal(home.population, beforePop - 10);
  assert.equal(s.resources.naquadah, 1200 - 500);
  assert.equal(s.resources.trinium, 650 - 250);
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
  assert.equal(r.defensePower, chulak.defensePower);
  assert.ok(s.resources.energy < energyBefore);
});

test('útok se strategií: vítězství připojí planetu, ztráty a kořist', () => {
  const s = fresh('earth');
  s.fleets[0].units.ship = 10;
  const naqBefore = s.resources.naquadah;
  const r = Core.attackPlanet(s, 'chulak', 1, 'envelop', () => 0.5);
  assert.equal(r.ok, true);
  assert.equal(r.won, true);
  assert.equal(s.planets.find(p => p.id === 'chulak').status, 'owned');
  assert.ok(s.resources.naquadah > naqBefore);
  assert.equal(s.battleLogs.length, 1);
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
  assert.equal(s.planets.filter(p => p.status === 'neutral').length, neutralBefore - 1);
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
  Core.colonizePlanet(s, 'abydos', 'home', 10);
  s.ageSec = 60; // 1 minuta hry
  for (let i = 0; i < 20; i++) Core.aiTurn(s, seqRng([0, 0.95, 0.01]));
  assert.equal(s.pendingAttacks.length, 0);
});

test('migrace v19 → v23 zachová postup a nabídne výběr rasy', () => {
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
  assert.equal(s.version, 'v23');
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
  assert.equal(s.anomalies.length, 1);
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

test('save v23 přežije normalizaci (round-trip)', () => {
  const s = fresh('asgard');
  Core.colonizePlanet(s, 'athos', 'home', 10);
  Core.recruitUnit(s, 'infantry', 5);
  const loaded = Core.normalizeState(config, JSON.parse(JSON.stringify(s)), T0);
  assert.equal(loaded.raceId, 'asgard');
  assert.equal(loaded.planets.find(p => p.id === 'athos').status, 'owned');
  assert.equal(loaded.unitQueue.length, 1);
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
  Core.colonizePlanet(s, 'abydos', 'home', 10);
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

test('v23 migrace v20 → v23 zachová postup, přidá hrdiny/vztahy/trh', () => {
  const v20 = fresh('earth');
  Core.colonizePlanet(v20, 'abydos', 'home', 10);
  v20.version = 'v20';
  delete v20.heroes; delete v20.market;
  v20.aiFactions.forEach(f => { f.relation = 75; delete f.status; });
  const s = Core.normalizeState(config, JSON.parse(JSON.stringify(v20)), T0);
  assert.equal(s.version, 'v23');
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
  assert.equal(loaded.version, 'v23');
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
