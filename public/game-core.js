'use strict';
/* Stellar Command v20 – čisté herní jádro (prohlížeč i Node testy).
   AI běží offline v prohlížeči, žádný server ani placené API. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.GameCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {

  const VERSION = 'v20';
  const UNIT_KEYS = ['infantry', 'universal', 'ship'];
  const BUILDING_KEYS = ['mineNaquadah', 'mineTrinium', 'powerPlant', 'housing', 'barracks', 'shipyard', 'researchLab', 'stargate'];
  const RESEARCH_KEYS = ['weapons', 'shields', 'hyperdrive', 'urbanization', 'mining'];
  const OFFLINE_CAP_SEC = 8 * 3600;      // strop offline produkce
  const AI_OFFLINE_CAP_SEC = 3600;       // strop dopočítaných AI tahů
  const DAILY_BUILD_LIMIT = 5;

  /* Bonusy ras: násobitele 1 = neutrální. aggression 0..1 řídí AI. */
  const RACES = [
    { id:'earth',      name:'Spojená Země',          home:'Země',      mining:1.0,  army:1.0,  research:1.1,  diplomacy:1.2, morale:5,  aggression:0.35, units:['Voják SGC','F-302','BC-304 Daedalus'] },
    { id:'goauld',     name:"Ba'alovi Goa'uldi",      home:'Chulak',    mining:1.1,  army:1.2,  research:0.9,  diplomacy:0.7, morale:-5, aggression:0.85, units:['Jaffa','Death Glider','Ha’tak'] },
    { id:'wraith',     name:'Wraithské společenství', home:'Sateda',    mining:0.9,  army:1.25, research:0.85, diplomacy:0.5, morale:0,  aggression:0.9,  units:['Wraithský voják','Šipka','Úlový křižník'] },
    { id:'tollan',     name:'Tollánská republika',    home:'Tollana',   mining:0.95, army:0.85, research:1.3,  diplomacy:1.1, morale:5,  aggression:0.2,  units:['Tollánský strážce','Iontový kluzák','Tollánský křižník'] },
    { id:'optric',     name:'Optrické impérium',      home:'Optrica',   mining:1.15, army:1.05, research:1.0,  diplomacy:0.8, morale:0,  aggression:0.6,  units:['Optrický legionář','Optrický stíhač','Optrická loď'] },
    { id:'aschen',     name:'Aschenská konfederace',  home:'Aschen Prime', mining:1.2, army:0.9, research:1.15, diplomacy:0.9, morale:0, aggression:0.45, units:['Aschenský voják','Aschenský kluzák','Aschenská loď'] },
    { id:'genii',      name:'Genii',                  home:'Genii Prime', mining:1.05, army:1.1, research:0.9, diplomacy:0.8, morale:0,  aggression:0.65, units:['Genijský voják','Genijský stíhač','Genijská loď'] },
    { id:'travelers',  name:'Cestovatelé',            home:'Flotila Cestovatelů', mining:0.9, army:1.1, research:1.0, diplomacy:1.0, morale:5, aggression:0.4, units:['Cestovatel','Cestovatelský stíhač','Generační loď'] },
    { id:'outcasts',   name:'Vyvrhelové',             home:'Útočiště',  mining:1.1,  army:1.15, research:0.85, diplomacy:0.6, morale:-5, aggression:0.8,  units:['Nájezdník','Upravený kluzák','Pirátská loď'] },
    { id:'asgard',     name:'Asgardi',                home:'Orilla',    mining:1.0,  army:1.1,  research:1.35, diplomacy:1.1, morale:5,  aggression:0.25, units:['Asgardský dron','Asgardský stíhač','Třída O’Neill'] },
    { id:'ancient',    name:'Antikové',               home:'Atlantis',  mining:0.95, army:1.15, research:1.4,  diplomacy:1.0, morale:5,  aggression:0.2,  units:['Antický strážce','Puddle Jumper','Aurora'] },
    { id:'ori',        name:'Ori',                    home:'Celestis',  mining:1.05, army:1.2,  research:1.1,  diplomacy:0.6, morale:10, aggression:0.85, units:['Křižák Ori','Stíhač Ori','Válečná loď Ori'] },
    { id:'replicator', name:'Replikátoři',            home:'Halla',     mining:1.25, army:1.2,  research:1.1,  diplomacy:0.3, morale:0,  aggression:0.95, units:['Replikátor','Replikátorský stíhač','Replikátorská loď'] },
    { id:'tokra',      name:"Tok'ra",                 home:'Úkryt Tok’ra', mining:0.95, army:0.95, research:1.2, diplomacy:1.15, morale:5, aggression:0.3, units:["Tok'ra agent",'Upravený kluzák','Tok’ra loď'] },
    { id:'jaffa',      name:'Svobodní Jaffové',       home:'Dakara',    mining:1.0,  army:1.2,  research:0.9,  diplomacy:0.9, morale:10, aggression:0.55, units:['Svobodný Jaffa','Death Glider','Ha’tak'] },
    { id:'nox',        name:'Noxové',                 home:'Nox',       mining:1.0,  army:0.7,  research:1.25, diplomacy:1.4, morale:15, aggression:0.1,  units:['Noxský strážce','Noxský kluzák','Noxská loď'] }
  ];

  const BUILDINGS = {
    mineNaquadah:{ name:'Důl na Naquadah', desc:'+2 Naquadahu/min za úroveň', costN:60,  costT:20,  timeSec:45 },
    mineTrinium: { name:'Důl na Trinium',  desc:'+1,2 Trinia/min za úroveň',  costN:80,  costT:40,  timeSec:45 },
    powerPlant:  { name:'Elektrárna',      desc:'+20 kapacity energie za úroveň', costN:50, costT:30, timeSec:40 },
    housing:     { name:'Bydlení',         desc:'+20 tis. kapacity obyvatel za úroveň', costN:70, costT:30, timeSec:50 },
    barracks:    { name:'Kasárny',         desc:'+40 míst pro pěchotu za úroveň', costN:150, costT:80, timeSec:90 },
    shipyard:    { name:'Loděnice',        desc:'+15 míst pro stroje a lodě za úroveň', costN:220, costT:140, timeSec:120 },
    researchLab: { name:'Výzkumná laboratoř', desc:'Umožní a zlevní výzkum', costN:300, costT:150, timeSec:120 },
    stargate:    { name:'Hvězdná brána',   desc:'+10 % produkce planety za úroveň', costN:400, costT:250, timeSec:180 }
  };

  const UNITS = {
    infantry: { name:'Pěchota',   attack:10,  defense:8,  hp:20,  costN:30,  costT:10,  timeSec:20,  upkeep:0.02, cap:'barracks' },
    universal:{ name:'Univerzál', attack:35,  defense:25, hp:60,  costN:120, costT:70,  timeSec:60,  upkeep:0.06, cap:'shipyard' },
    ship:     { name:'Loď',       attack:110, defense:90, hp:220, costN:380, costT:240, timeSec:180, upkeep:0.2,  cap:'shipyard' }
  };

  const RESEARCH = {
    weapons:     { name:'Zbraňové systémy', desc:'+8 % útoku za úroveň', costN:120, costT:60 },
    shields:     { name:'Energetické štíty', desc:'+8 % obrany, nižší ztráty', costN:120, costT:80 },
    hyperdrive:  { name:'Hyperpohon', desc:'−5 % ceny kolonizace za úroveň', costN:250, costT:200 },
    urbanization:{ name:'Urbanizace', desc:'+15 % růstu obyvatel a kapacity bydlení', costN:100, costT:60 },
    mining:      { name:'Těžební technologie', desc:'+10 % těžby za úroveň', costN:150, costT:80 }
  };

  const STRATEGIES = [
    { id:'fortress', name:'Pevnost',        attack:0.9,  losses:0.6, loot:0.8 },
    { id:'left',     name:'Levý obchvat',   attack:1.1,  losses:1.0, loot:1.0 },
    { id:'envelop',  name:'Sevření',        attack:1.15, losses:0.9, loot:1.1 },
    { id:'supply',   name:'Ničení zásobování', attack:1.0, losses:0.8, loot:1.5 },
    { id:'hunt',     name:'Najdi a znič',   attack:1.2,  losses:1.2, loot:0.9 },
    { id:'scorched', name:'Spálená země',   attack:1.3,  losses:1.1, loot:0.5 },
    { id:'suicide',  name:'Sebevražedný útok', attack:1.45, losses:2.0, loot:1.0 },
    { id:'mobile',   name:'Mobilní velitelství', attack:1.05, losses:0.7, loot:1.0 }
  ];

  /* Planety: 3 galaxie, sektory, typ + bonus. owner = rasa AI, která ji drží na startu. */
  const PLANETS = [
    { id:'home',        galaxy:'Mléčná dráha', sector:'Sol',     name:'Domovský svět', type:'mateřská planeta', bonus:{}, desc:'Srdce tvého impéria.', defense:120, population:48, owner:null },
    { id:'abydos',      galaxy:'Mléčná dráha', sector:'Kolos',   name:'Abydos',   type:'pouštní',   bonus:{mining:1.2}, desc:'Pouštní svět se starověkými ruinami.', defense:90, population:18, owner:null },
    { id:'chulak',      galaxy:'Mléčná dráha', sector:'Kolos',   name:'Chulak',   type:'vojenská',  bonus:{army:1.15}, desc:'Bývalá goa’uldská pevnost.', defense:350, population:40, owner:'goauld' },
    { id:'dakara',      galaxy:'Mléčná dráha', sector:'Kolos',   name:'Dakara',   type:'posvátná',  bonus:{morale:5}, desc:'Posvátné město Jaffů.', defense:220, population:30, owner:'jaffa' },
    { id:'tollana',     galaxy:'Mléčná dráha', sector:'Sol',     name:'Tollana',  type:'výzkumná',  bonus:{research:1.25}, desc:'Svět pokročilých Tollánů.', defense:200, population:32, owner:'tollan' },
    { id:'celestis',    galaxy:'Mléčná dráha', sector:'Okraj',   name:'Celestis', type:'posvátná',  bonus:{morale:5}, desc:'Město bohů Ori.', defense:420, population:45, owner:'ori' },
    { id:'p3x797',      galaxy:'Mléčná dráha', sector:'Sol',     name:'P3X-797',  type:'lesní',     bonus:{population:1.2}, desc:'Lesnatý svět s bohatou faunou.', defense:60, population:12, owner:null },
    { id:'langara',     galaxy:'Mléčná dráha', sector:'Okraj',   name:'Langara',  type:'těžební',   bonus:{mining:1.3}, desc:'Ložiska naquadrie.', defense:110, population:22, owner:null },
    { id:'atlantis',    galaxy:'Pegasus', sector:'Lantea',       name:'Atlantis', type:'oceánská',  bonus:{research:1.3}, desc:'Starověké město na oceánské planetě.', defense:260, population:25, owner:'ancient' },
    { id:'sateda',      galaxy:'Pegasus', sector:'Lantea',       name:'Sateda',   type:'vojenská',  bonus:{army:1.1}, desc:'Ruiny civilizace válečníků.', defense:280, population:20, owner:'wraith' },
    { id:'genii',       galaxy:'Pegasus', sector:'Genii',        name:'Genii Prime', type:'zemědělská', bonus:{population:1.25}, desc:'Skrytá civilizace pod povrchem.', defense:190, population:38, owner:'genii' },
    { id:'athos',       galaxy:'Pegasus', sector:'Lantea',       name:'Athos',    type:'lesní',     bonus:{population:1.15}, desc:'Domov Athosiánů.', defense:50, population:10, owner:null },
    { id:'manaria',     galaxy:'Pegasus', sector:'Genii',        name:'Manaria',  type:'těžební',   bonus:{mining:1.2}, desc:'Obchodní svět Pegasu.', defense:80, population:16, owner:null },
    { id:'hoff',        galaxy:'Pegasus', sector:'Lantea',       name:'Hoff',     type:'výzkumná',  bonus:{research:1.15}, desc:'Svět hledající lék proti Wraithům.', defense:70, population:15, owner:null },
    { id:'orilla',      galaxy:'Ida', sector:'Asgard',           name:'Orilla',   type:'těžební',   bonus:{mining:1.2}, desc:'Odlehlý svět s ložisky Trinia.', defense:210, population:18, owner:'asgard' },
    { id:'halla',       galaxy:'Ida', sector:'Asgard',           name:'Halla',    type:'průmyslová', bonus:{mining:1.15}, desc:'Svět ovládaný Replikátory.', defense:380, population:8, owner:'replicator' },
    { id:'othala',      galaxy:'Ida', sector:'Asgard',           name:'Othala',   type:'výzkumná',  bonus:{research:1.2}, desc:'Bývalý domov Asgardů.', defense:150, population:14, owner:null },
    { id:'ida-prime',   galaxy:'Ida', sector:'Hlubina',          name:'Ida Prime', type:'oceánská', bonus:{population:1.1}, desc:'Klidný oceánský svět.', defense:55, population:11, owner:null },
    { id:'kheb',        galaxy:'Mléčná dráha', sector:'Okraj',   name:'Kheb',     type:'lesní',     bonus:{morale:5}, desc:'Tajemný svět mnichů.', defense:65, population:9, owner:null },
    { id:'edora',       galaxy:'Mléčná dráha', sector:'Sol',     name:'Edora',    type:'zemědělská', bonus:{population:1.2}, desc:'Úrodná zemědělská planeta.', defense:45, population:14, owner:null },
    { id:'m7g677',      galaxy:'Pegasus', sector:'Genii',        name:'M7G-677',  type:'výzkumná',  bonus:{research:1.1}, desc:'Svět s antickým štítem.', defense:95, population:13, owner:null },
    { id:'taris',       galaxy:'Ida', sector:'Hlubina',          name:'Taris',    type:'pouštní',   bonus:{mining:1.25}, desc:'Pouštní svět bohatý na rudy.', defense:75, population:10, owner:null }
  ];

  const DEFAULT_CONFIG = {
    version: VERSION,
    startingResources: { naquadah: 1200, trinium: 650, energy: 60 },
    colonizeBase: { naquadah: 500, trinium: 250 },
    anomalies: [
      { id:1, name:'Starověká pevnost', desc:'Opuštěná základna plná technologií.', rewardType:'techFragments', rewardValue:5 },
      { id:2, name:'Naleziště krystalů', desc:'Zóna bohatá na volný naquadah.', rewardType:'naquadah', rewardValue:500 },
      { id:3, name:'Anomální zóna', desc:'Nestabilní prostor prověří posádku.', rewardType:'trinium', rewardValue:150 }
    ]
  };

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function num(v, fallback) { const n = Number(v); return Number.isFinite(n) ? n : (fallback || 0); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function raceById(id) { return RACES.find(r => r.id === id) || null; }
  function dayKey(nowMs) { const d = new Date(nowMs || Date.now()); return d.getFullYear() + '-' + (d.getMonth()+1) + '-' + d.getDate(); }

  function defaultBuildings(home) {
    const b = {};
    BUILDING_KEYS.forEach(k => { b[k] = 0; });
    b.mineNaquadah = 1; b.mineTrinium = 1; b.powerPlant = 1; b.housing = 1;
    if (home) { b.barracks = 1; b.shipyard = 1; b.researchLab = 1; b.stargate = 1; }
    return b;
  }

  function freshPlanets() {
    return PLANETS.map(p => ({
      id:p.id, galaxy:p.galaxy, sector:p.sector, name:p.name, type:p.type, bonus:clone(p.bonus),
      desc:p.desc, defensePower:p.defense, population:p.population,
      status: p.id === 'home' ? 'home' : (p.owner ? 'ai' : 'neutral'),
      ownerRaceId: p.owner || null, scouted:false,
      buildings: defaultBuildings(p.id === 'home'), buildQueue:[], buildsToday:0, buildDay:''
    }));
  }

  function createInitialState(config, nowMs) {
    const cfg = config && typeof config === 'object' ? config : DEFAULT_CONFIG;
    const start = cfg.startingResources || DEFAULT_CONFIG.startingResources;
    const now = nowMs || Date.now();
    return {
      version: VERSION, raceId:null, needsRaceChoice:true,
      resources:{ naquadah:num(start.naquadah,1200), trinium:num(start.trinium,650), energy:num(start.energy,60) },
      morale:70, techFragments:0,
      planets:freshPlanets(),
      research:Object.fromEntries(RESEARCH_KEYS.map(k => [k,{level:0}])),
      reserveUnits:{ infantry:10, universal:2, ship:0 },
      fleets:[
        { id:1, name:'Hlavní flotila', units:{ infantry:0, universal:0, ship:0 } },
        { id:2, name:'Úderná jednotka', units:{ infantry:0, universal:0, ship:0 } },
        { id:3, name:'Obranný štít', units:{ infantry:0, universal:0, ship:0 } }
      ],
      unitQueue:[], aiFactions:[], messages:[], pendingAttacks:[], battleLogs:[],
      anomalies:clone(cfg.anomalies || DEFAULT_CONFIG.anomalies),
      ageSec:0, aiTimerSec:0, lastTickAt:now, createdAt:now, messageSeq:1
    };
  }

  function initAiFactions(state) {
    state.aiFactions = RACES.filter(r => r.id !== state.raceId).map(r => ({
      raceId:r.id, power: Math.round(150 + r.aggression * 350), relation: Math.round(50 - r.aggression * 40)
    }));
  }

  function chooseRace(state, raceId) {
    const race = raceById(raceId);
    if (!race) return { ok:false, reason:'Neznámá rasa.' };
    state.raceId = raceId; state.needsRaceChoice = false;
    const home = state.planets.find(p => p.id === 'home');
    if (home && home.status === 'home') home.name = race.home;
    /* Planety, které by držela hráčova rasa jako AI, se uvolní jako neutrální. */
    state.planets.forEach(p => {
      if (p.status === 'ai' && p.ownerRaceId === raceId) { p.status = 'neutral'; p.ownerRaceId = null; }
    });
    if (!state.aiFactions.length) initAiFactions(state);
    else state.aiFactions = state.aiFactions.filter(f => f.raceId !== raceId);
    state.morale = clamp(70 + race.morale, 10, 100);
    pushMessage(state, null, 'Velení převzato', 'Vedeš rasu ' + race.name + '. Ostatních 15 ras řídí AI – kolonizují, zbrojí a vyjednávají.', 'event');
    return { ok:true };
  }

  function pushMessage(state, raceId, title, text, kind, offer) {
    const msg = { id: state.messageSeq++, time: Date.now(), fromRaceId: raceId || null,
      title:String(title).slice(0,80), text:String(text).slice(0,300), kind:kind || 'event',
      offer: offer || null, status: offer ? 'pending' : 'read' };
    state.messages.unshift(msg);
    state.messages = state.messages.slice(0, 40);
    return msg;
  }

  function playerPlanets(state) { return state.planets.filter(p => p.status === 'home' || p.status === 'owned'); }
  function race(state) { return raceById(state.raceId) || RACES[0]; }

  function productionPerMinute(state) {
    const r = race(state);
    const miningBonus = r.mining * (1 + state.research.mining.level * 0.1);
    let naq = 0, tri = 0;
    playerPlanets(state).forEach(p => {
      const gate = 1 + (p.buildings.stargate || 0) * 0.1;
      const planetMining = (p.bonus && p.bonus.mining) || 1;
      naq += p.buildings.mineNaquadah * 2 * gate * planetMining;
      tri += p.buildings.mineTrinium * 1.2 * gate * planetMining;
    });
    const moraleFactor = 0.8 + state.morale / 250; // 70 morálky ≈ 1.08
    return { naquadah: naq * miningBonus * moraleFactor, trinium: tri * miningBonus * moraleFactor };
  }

  function energyCapacity(state) {
    return 50 + playerPlanets(state).reduce((s,p) => s + p.buildings.powerPlant * 20, 0);
  }
  function housingCapacity(state, planet) {
    return Math.round((20 + planet.buildings.housing * 20) * (1 + state.research.urbanization.level * 0.15) * ((planet.bonus && planet.bonus.population) || 1));
  }
  function unitCapacity(state) {
    let barracks = 20, shipyard = 5;
    playerPlanets(state).forEach(p => { barracks += p.buildings.barracks * 40; shipyard += p.buildings.shipyard * 15; });
    return { barracks, shipyard };
  }
  function totalUnits(state, key) {
    let n = state.reserveUnits[key] || 0;
    state.fleets.forEach(f => { n += f.units[key] || 0; });
    state.unitQueue.forEach(q => { if (q.unit === key) n += q.amount; });
    return n;
  }
  function upkeepPerMinute(state) {
    return UNIT_KEYS.reduce((s,k) => s + totalUnits(state,k) * UNITS[k].upkeep, 0);
  }
  function unitsPower(state, units, attacking) {
    const r = race(state);
    const raw = UNIT_KEYS.reduce((s,k) => s + (units[k]||0) * (attacking ? UNITS[k].attack : UNITS[k].defense), 0);
    const tech = attacking ? 1 + state.research.weapons.level * 0.08 : 1 + state.research.shields.level * 0.08;
    return Math.floor(raw * r.army * tech);
  }
  function fleetPower(state, fleet) { return fleet ? unitsPower(state, fleet.units, true) : 0; }
  function defensePower(state, planet) {
    const fleetDef = state.fleets.reduce((s,f) => s + unitsPower(state, f.units, false), 0);
    const reserveDef = unitsPower(state, state.reserveUnits, false);
    const base = planet ? planet.defensePower : 0;
    return Math.floor((base + fleetDef + reserveDef) * (0.8 + state.morale / 250));
  }
  function hegemony(state) {
    const out = {};
    state.planets.forEach(p => {
      if (!out[p.galaxy]) out[p.galaxy] = { total:0, player:0, ai:0, neutral:0 };
      out[p.galaxy].total++;
      if (p.status === 'home' || p.status === 'owned') out[p.galaxy].player++;
      else if (p.status === 'ai') out[p.galaxy].ai++;
      else out[p.galaxy].neutral++;
    });
    return out;
  }

  function buildingCost(state, planet, key) {
    const def = BUILDINGS[key]; const level = planet.buildings[key] || 0;
    const factor = Math.pow(1.6, level);
    return { naquadah: Math.ceil(def.costN * factor), trinium: Math.ceil(def.costT * factor),
             timeSec: Math.round(def.timeSec * (1 + level * 0.7)) };
  }

  function startBuilding(state, planetId, key, nowMs) {
    const planet = state.planets.find(p => p.id === planetId);
    if (!planet || (planet.status !== 'home' && planet.status !== 'owned')) return { ok:false, reason:'Stavět lze jen na tvé planetě.' };
    if (!BUILDINGS[key]) return { ok:false, reason:'Neznámá budova.' };
    const today = dayKey(nowMs);
    if (planet.buildDay !== today) { planet.buildDay = today; planet.buildsToday = 0; }
    if (planet.buildsToday >= DAILY_BUILD_LIMIT) return { ok:false, reason:'Denní limit staveb (' + DAILY_BUILD_LIMIT + ') na této planetě je vyčerpán.' };
    if (planet.buildQueue.length >= 3) return { ok:false, reason:'Fronta staveb je plná (max 3).' };
    const cost = buildingCost(state, planet, key);
    if (state.resources.naquadah < cost.naquadah || state.resources.trinium < cost.trinium) return { ok:false, reason:'Nedostatek surovin.' };
    state.resources.naquadah -= cost.naquadah; state.resources.trinium -= cost.trinium;
    planet.buildsToday++;
    planet.buildQueue.push({ building:key, remainingSec:cost.timeSec, totalSec:cost.timeSec });
    return { ok:true, cost };
  }

  function researchCost(state, key) {
    const def = RESEARCH[key]; const level = state.research[key].level;
    const lab = playerPlanets(state).reduce((s,p) => Math.max(s, p.buildings.researchLab), 0);
    const discount = clamp(1 - lab * 0.05, 0.6, 1) / race(state).research;
    const factor = Math.pow(1.7, level) * discount;
    return { naquadah: Math.ceil(def.costN * factor), trinium: Math.ceil(def.costT * factor) };
  }
  function applyResearch(state, key) {
    if (!RESEARCH[key]) return { ok:false, reason:'Neznámý výzkum.' };
    const lab = playerPlanets(state).reduce((s,p) => Math.max(s, p.buildings.researchLab), 0);
    if (lab < 1) return { ok:false, reason:'Chybí výzkumná laboratoř.' };
    const cost = researchCost(state, key);
    if (state.resources.naquadah < cost.naquadah || state.resources.trinium < cost.trinium) return { ok:false, reason:'Nedostatek surovin.' };
    state.resources.naquadah -= cost.naquadah; state.resources.trinium -= cost.trinium;
    state.research[key].level++;
    return { ok:true, cost };
  }

  function recruitUnit(state, key, amount) {
    const unit = UNITS[key]; amount = Math.floor(num(amount));
    if (!unit || amount < 1 || amount > 50) return { ok:false, reason:'Neplatný počet jednotek.' };
    const cap = unitCapacity(state);
    const capKey = unit.cap;
    const used = UNIT_KEYS.filter(k => UNITS[k].cap === capKey).reduce((s,k) => s + totalUnits(state,k), 0);
    if (used + amount > cap[capKey]) return { ok:false, reason:'Nedostatečná kapacita (' + (capKey === 'barracks' ? 'kasárny' : 'loděnice') + ' ' + used + '/' + cap[capKey] + ').' };
    const costN = unit.costN * amount, costT = unit.costT * amount;
    if (state.resources.naquadah < costN || state.resources.trinium < costT) return { ok:false, reason:'Nedostatek surovin.' };
    if (state.unitQueue.length >= 10) return { ok:false, reason:'Fronta výroby je plná.' };
    state.resources.naquadah -= costN; state.resources.trinium -= costT;
    state.unitQueue.push({ unit:key, amount, remainingSec: unit.timeSec * amount, totalSec: unit.timeSec * amount });
    return { ok:true };
  }

  function deployUnit(state, unit, amount, fleetId, direction) {
    amount = Math.floor(num(amount));
    const fleet = state.fleets.find(f => f.id === Number(fleetId));
    if (!fleet || !UNIT_KEYS.includes(unit) || amount < 1) return { ok:false, reason:'Neplatný výběr.' };
    if (direction === 'back') {
      if (fleet.units[unit] < amount) return { ok:false, reason:'Ve flotile tolik jednotek není.' };
      fleet.units[unit] -= amount; state.reserveUnits[unit] += amount;
    } else {
      if (state.reserveUnits[unit] < amount) return { ok:false, reason:'V rezervě tolik jednotek není.' };
      state.reserveUnits[unit] -= amount; fleet.units[unit] += amount;
    }
    return { ok:true };
  }

  function colonizeCost(state) {
    const colonies = playerPlanets(state).length - 1;
    const scale = (1 + Math.max(0, colonies) * 0.25) * clamp(1 - state.research.hyperdrive.level * 0.05, 0.75, 1);
    return { naquadah: Math.ceil(500 * scale), trinium: Math.ceil(250 * scale) };
  }
  function colonizePlanet(state, planetId, sourceId, settlers) {
    const planet = state.planets.find(p => p.id === planetId);
    const source = state.planets.find(p => p.id === sourceId) || playerPlanets(state)[0];
    settlers = Math.floor(num(settlers, 10));
    if (!planet) return { ok:false, reason:'Planeta nebyla nalezena.' };
    if (planet.status !== 'neutral') return { ok:false, reason:'Kolonizovat lze jen neutrální planetu.' };
    if (!source || (source.status !== 'home' && source.status !== 'owned')) return { ok:false, reason:'Vyber zdrojovou planetu.' };
    if (settlers < 5 || settlers > 30) return { ok:false, reason:'Osadníků musí být 5–30 tisíc.' };
    if (source.population - settlers < 10) return { ok:false, reason:'Na zdrojové planetě musí zůstat aspoň 10 tis. obyvatel.' };
    const cost = colonizeCost(state);
    if (state.resources.naquadah < cost.naquadah || state.resources.trinium < cost.trinium)
      return { ok:false, reason:'Kolonizace vyžaduje ' + cost.naquadah + ' Naquadahu a ' + cost.trinium + ' Trinia.' };
    state.resources.naquadah -= cost.naquadah; state.resources.trinium -= cost.trinium;
    source.population -= settlers;
    planet.status = 'owned'; planet.ownerRaceId = state.raceId; planet.population = settlers;
    planet.buildings = defaultBuildings(false); planet.buildQueue = []; planet.scouted = true;
    planet.defensePower = 60;
    return { ok:true, cost };
  }

  function scoutPlanet(state, planetId) {
    const planet = state.planets.find(p => p.id === planetId);
    if (!planet) return { ok:false, reason:'Planeta nebyla nalezena.' };
    if (planet.scouted) return { ok:true, defensePower: planet.defensePower };
    const cost = Math.max(3, 10 - state.research.hyperdrive.level);
    if (state.resources.energy < cost) return { ok:false, reason:'Průzkum vyžaduje ' + cost + ' energie.' };
    state.resources.energy -= cost; planet.scouted = true;
    return { ok:true, defensePower: planet.defensePower };
  }

  function attackPlanet(state, planetId, fleetId, strategyId, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const planet = state.planets.find(p => p.id === planetId);
    const fleet = state.fleets.find(f => f.id === Number(fleetId));
    const strategy = STRATEGIES.find(s => s.id === strategyId) || STRATEGIES[1];
    if (!planet) return { ok:false, reason:'Planeta nebyla nalezena.' };
    if (planet.status !== 'ai') return { ok:false, reason:'Zaútočit lze jen na planetu AI rasy.' };
    if (!fleet || fleetPower(state, fleet) <= 0) return { ok:false, reason:'Flotila nemá žádné jednotky.' };
    const attack = Math.floor(fleetPower(state, fleet) * strategy.attack * (0.9 + rng() * 0.2));
    const enemy = planet.defensePower;
    const won = attack >= enemy;
    const shieldFactor = clamp(1 - state.research.shields.level * 0.04, 0.6, 1);
    const ratio = won
      ? clamp(enemy / Math.max(1, attack) * 0.25, 0.02, 0.35) * strategy.losses * shieldFactor
      : clamp(0.3 + enemy / Math.max(1, attack) * 0.25, 0.3, 0.85) * strategy.losses * shieldFactor;
    const losses = {};
    UNIT_KEYS.forEach(k => {
      losses[k] = Math.min(fleet.units[k], Math.floor(fleet.units[k] * ratio));
      fleet.units[k] -= losses[k];
    });
    let loot = null;
    if (won) {
      loot = { naquadah: Math.round((200 + enemy) * strategy.loot), trinium: Math.round((100 + enemy / 2) * strategy.loot), fragments: 2 };
      state.resources.naquadah += loot.naquadah; state.resources.trinium += loot.trinium;
      state.techFragments += loot.fragments;
      const formerOwner = planet.ownerRaceId;
      planet.status = 'owned'; planet.ownerRaceId = state.raceId; planet.scouted = true;
      planet.buildings = defaultBuildings(false); planet.buildQueue = [];
      planet.defensePower = 60;
      const faction = state.aiFactions.find(f => f.raceId === formerOwner);
      if (faction) { faction.power = Math.max(50, faction.power - 120); faction.relation = clamp(faction.relation - 25, 0, 100); }
      state.morale = clamp(state.morale + 3, 10, 100);
    } else {
      state.morale = clamp(state.morale - 4, 10, 100);
    }
    state.battleLogs.unshift({ time:new Date().toISOString(), target:planet.name, won, fleetPower:attack, enemyPower:enemy, losses, strategy:strategy.name });
    state.battleLogs = state.battleLogs.slice(0, 30);
    return { ok:true, won, attack, enemyPower:enemy, losses, loot, strategy:strategy.name };
  }

  function acceptOffer(state, messageId) {
    const msg = state.messages.find(m => m.id === Number(messageId));
    if (!msg || !msg.offer || msg.status !== 'pending') return { ok:false, reason:'Nabídka už není platná.' };
    const give = msg.offer.give, want = msg.offer.want;
    if (state.resources[want.resource] < want.amount) return { ok:false, reason:'Nemáš dostatek suroviny na výměnu.' };
    state.resources[want.resource] -= want.amount;
    state.resources[give.resource] += give.amount;
    msg.status = 'accepted';
    const faction = state.aiFactions.find(f => f.raceId === msg.fromRaceId);
    if (faction) faction.relation = clamp(faction.relation + 8, 0, 100);
    return { ok:true };
  }
  function declineOffer(state, messageId) {
    const msg = state.messages.find(m => m.id === Number(messageId));
    if (!msg || msg.status !== 'pending') return { ok:false, reason:'Nabídka už není platná.' };
    msg.status = 'declined';
    const faction = state.aiFactions.find(f => f.raceId === msg.fromRaceId);
    if (faction) faction.relation = clamp(faction.relation - 3, 0, 100);
    return { ok:true };
  }
  function exchange(state, fromResource, amount) {
    amount = Math.floor(num(amount));
    if (!['naquadah','trinium'].includes(fromResource) || amount < 10) return { ok:false, reason:'Neplatná výměna.' };
    if (state.resources[fromResource] < amount) return { ok:false, reason:'Nedostatek suroviny.' };
    const toResource = fromResource === 'naquadah' ? 'trinium' : 'naquadah';
    const rate = fromResource === 'naquadah' ? 0.65 : 1.3; // kurz včetně poplatku trhu
    const received = Math.floor(amount * rate);
    state.resources[fromResource] -= amount;
    state.resources[toResource] += received;
    return { ok:true, received, toResource };
  }

  /* Jeden tah AI: jedna náhodná frakce udělá jednu akci. Vrací události pro UI. */
  function aiTurn(state, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const events = [];
    if (!state.aiFactions.length || state.needsRaceChoice) return events;
    const faction = state.aiFactions[Math.floor(rng() * state.aiFactions.length)];
    const aiRace = raceById(faction.raceId);
    if (!aiRace) return events;
    const roll = rng();
    const neutral = state.planets.filter(p => p.status === 'neutral');
    const ownPlanets = state.planets.filter(p => p.status === 'ai' && p.ownerRaceId === faction.raceId);

    if (roll < 0.3 && neutral.length) {
      const planet = neutral[Math.floor(rng() * neutral.length)];
      planet.status = 'ai'; planet.ownerRaceId = faction.raceId;
      planet.defensePower = Math.max(planet.defensePower, Math.round(120 + faction.power * 0.3));
      planet.population = Math.max(planet.population, 15);
      faction.power += 40;
      const text = aiRace.name + ' kolonizovali planetu ' + planet.name + ' (' + planet.galaxy + ').';
      pushMessage(state, faction.raceId, 'AI kolonizace', text, 'event');
      events.push(text);
    } else if (roll < 0.55) {
      const gain = Math.round(25 + aiRace.army * 35 + rng() * 30);
      faction.power += gain;
      ownPlanets.forEach(p => { p.defensePower += Math.round(gain * 0.15); });
      events.push(aiRace.name + ' posílili armádu.');
    } else if (roll < 0.75) {
      const pending = state.messages.filter(m => m.status === 'pending').length;
      if (pending < 3) {
        const giveNaq = rng() < 0.5;
        const diplomacy = aiRace.diplomacy * race(state).diplomacy;
        const give = giveNaq ? { resource:'naquadah', amount: Math.round(180 * diplomacy) } : { resource:'trinium', amount: Math.round(120 * diplomacy) };
        const want = giveNaq ? { resource:'trinium', amount:100 } : { resource:'naquadah', amount:150 };
        const text = 'Nabízíme ' + give.amount + ' ' + (give.resource === 'naquadah' ? 'Naquadahu' : 'Trinia') +
                     ' za ' + want.amount + ' ' + (want.resource === 'naquadah' ? 'Naquadahu' : 'Trinia') + '.';
        pushMessage(state, faction.raceId, 'Obchodní nabídka – ' + aiRace.name, text, 'trade', { give, want });
        events.push('Nová obchodní nabídka od ' + aiRace.name + '.');
      }
    } else if (roll < 0.88) {
      /* AI vs AI: silnější může sebrat planetu slabší. */
      const targets = state.planets.filter(p => p.status === 'ai' && p.ownerRaceId !== faction.raceId);
      if (targets.length && rng() < aiRace.aggression) {
        const planet = targets[Math.floor(rng() * targets.length)];
        if (faction.power > planet.defensePower * 1.4) {
          const former = state.aiFactions.find(f => f.raceId === planet.ownerRaceId);
          planet.ownerRaceId = faction.raceId;
          planet.defensePower = Math.round(faction.power * 0.4);
          if (former) former.power = Math.max(50, former.power - 100);
          const text = aiRace.name + ' dobyli planetu ' + planet.name + '.';
          pushMessage(state, faction.raceId, 'Válka ras', text, 'event');
          events.push(text);
        } else { faction.power += 20; }
      } else { faction.power += 20; }
    } else {
      /* Útok na hráče: jen po ochranné lhůtě, vždy s varováním předem. */
      const colonies = playerPlanets(state).filter(p => p.status === 'owned');
      const canAttack = state.ageSec > 1800 && colonies.length > 0 && !state.pendingAttacks.length;
      if (canAttack && rng() < aiRace.aggression && faction.relation < 45) {
        const planet = colonies[Math.floor(rng() * colonies.length)];
        const power = Math.round(faction.power * (0.55 + rng() * 0.3));
        state.pendingAttacks.push({ raceId:faction.raceId, planetId:planet.id, power, remainingSec:300 });
        const text = aiRace.name + ' vyslali flotilu (síla ~' + power + ') na tvou planetu ' + planet.name +
                     '. Dorazí za 5 minut – posil flotily a morálku, ať ji ubráníš.';
        pushMessage(state, faction.raceId, 'Varování: útok AI', text, 'warning');
        events.push(text);
      } else {
        const greetings = ['Zdravíme tvé impérium a přejeme klidné hvězdy.', 'Naše průzkumníky zaujala tvá expanze.', 'Mír mezi našimi rasami prospívá obchodu.'];
        pushMessage(state, faction.raceId, 'Diplomatická zpráva – ' + aiRace.name, greetings[Math.floor(rng() * greetings.length)], 'diplomacy');
        faction.relation = clamp(faction.relation + 2, 0, 100);
        events.push('Diplomatická zpráva od ' + aiRace.name + '.');
      }
    }
    return events;
  }

  function resolvePendingAttacks(state, elapsedSec, events) {
    state.pendingAttacks = state.pendingAttacks.filter(atk => {
      atk.remainingSec -= elapsedSec;
      if (atk.remainingSec > 0) return true;
      const planet = state.planets.find(p => p.id === atk.planetId);
      const aiRace = raceById(atk.raceId);
      if (!planet || (planet.status !== 'owned' && planet.status !== 'home')) return false;
      const defense = defensePower(state, planet);
      if (atk.power > defense * 1.2 && planet.status === 'owned') {
        planet.status = 'ai'; planet.ownerRaceId = atk.raceId; planet.scouted = false;
        planet.defensePower = Math.round(atk.power * 0.4);
        state.morale = clamp(state.morale - 8, 10, 100);
        const text = (aiRace ? aiRace.name : 'AI') + ' dobyli tvou planetu ' + planet.name + ' (útok ' + atk.power + ' vs. obrana ' + defense + ').';
        pushMessage(state, atk.raceId, 'Planeta ztracena', text, 'warning');
        state.battleLogs.unshift({ time:new Date().toISOString(), target:planet.name, won:false, fleetPower:defense, enemyPower:atk.power, losses:{}, strategy:'Obrana' });
        events.push(text);
      } else {
        state.morale = clamp(state.morale + 4, 10, 100);
        state.resources.naquadah += 100;
        const text = 'Útok na planetu ' + planet.name + ' byl odražen (útok ' + atk.power + ' vs. obrana ' + defense + '). Kořist 100 Naquadahu.';
        pushMessage(state, atk.raceId, 'Útok odražen', text, 'event');
        state.battleLogs.unshift({ time:new Date().toISOString(), target:planet.name, won:true, fleetPower:defense, enemyPower:atk.power, losses:{}, strategy:'Obrana' });
        events.push(text);
      }
      return false;
    });
  }

  /* Posun času. nowMs injektovatelné pro testy; rng pro AI. */
  function tick(state, nowMs, rng) {
    const now = nowMs || Date.now();
    const events = [];
    let elapsed = Math.max(0, (now - (state.lastTickAt || now)) / 1000);
    state.lastTickAt = now;
    if (elapsed <= 0) return events;
    const capped = Math.min(elapsed, OFFLINE_CAP_SEC);
    state.ageSec += capped;

    const prod = productionPerMinute(state);
    const upkeep = upkeepPerMinute(state);
    state.resources.naquadah = Math.max(0, state.resources.naquadah + (prod.naquadah - upkeep) * capped / 60);
    state.resources.trinium = Math.max(0, state.resources.trinium + prod.trinium * capped / 60);
    state.resources.energy = clamp(state.resources.energy + capped / 10, 0, energyCapacity(state));
    if (prod.naquadah < upkeep) state.morale = clamp(state.morale - capped / 600, 10, 100);
    else state.morale = clamp(state.morale + (70 + race(state).morale - state.morale) * Math.min(1, capped / 3600), 10, 100);

    /* Růst obyvatel ke kapacitě bydlení. */
    playerPlanets(state).forEach(p => {
      const cap = housingCapacity(state, p);
      if (p.population < cap) p.population = Math.min(cap, p.population + capped / 3600 * (1 + state.research.urbanization.level * 0.15));
    });

    /* Fronty staveb – běží i po zavření hry (dopočítáno z elapsed). */
    let remaining = capped;
    playerPlanets(state).forEach(p => {
      let left = remaining;
      while (p.buildQueue.length && left > 0) {
        const item = p.buildQueue[0];
        const used = Math.min(left, item.remainingSec);
        item.remainingSec -= used; left -= used;
        if (item.remainingSec <= 0) {
          p.buildQueue.shift();
          p.buildings[item.building] = (p.buildings[item.building] || 0) + 1;
          events.push('Stavba dokončena: ' + BUILDINGS[item.building].name + ' na planetě ' + p.name + ' (úroveň ' + p.buildings[item.building] + ').');
        }
      }
    });

    /* Fronta výroby jednotek. */
    let leftUnits = capped;
    while (state.unitQueue.length && leftUnits > 0) {
      const item = state.unitQueue[0];
      const used = Math.min(leftUnits, item.remainingSec);
      item.remainingSec -= used; leftUnits -= used;
      if (item.remainingSec <= 0) {
        state.unitQueue.shift();
        state.reserveUnits[item.unit] += item.amount;
        events.push('Výroba dokončena: ' + item.amount + '× ' + unitName(state, item.unit) + '.');
      }
    }

    resolvePendingAttacks(state, capped, events);

    /* AI tah každou minutu, offline strop 1 hodina. */
    state.aiTimerSec += Math.min(elapsed, AI_OFFLINE_CAP_SEC);
    let guard = 0;
    while (state.aiTimerSec >= 60 && guard < 70) {
      state.aiTimerSec -= 60; guard++;
      aiTurn(state, rng).forEach(e => { if (events.length < 12) events.push(e); });
    }
    return events;
  }

  function unitName(state, key) {
    const r = race(state);
    const idx = UNIT_KEYS.indexOf(key);
    return (r.units && r.units[idx]) || UNITS[key].name;
  }

  function exploreAnomaly(state, id) {
    const anomaly = state.anomalies.find(a => a.id === Number(id));
    if (!anomaly) return { ok:false, reason:'Anomálie nebyla nalezena.' };
    if (anomaly.rewardType === 'techFragments') state.techFragments += anomaly.rewardValue;
    else if (anomaly.rewardType === 'naquadah' || anomaly.rewardType === 'trinium') state.resources[anomaly.rewardType] += anomaly.rewardValue;
    state.anomalies = state.anomalies.filter(a => a.id !== anomaly.id);
    return { ok:true, anomaly };
  }

  /* ---------- Normalizace a migrace ---------- */
  function sanitizeUnits(units) {
    const out = {};
    UNIT_KEYS.forEach(k => { out[k] = clamp(Math.floor(num(units && units[k])), 0, 100000); });
    return out;
  }
  function sanitizePlanet(template, saved) {
    const p = clone(template);
    p.buildings = defaultBuildings(p.id === 'home');
    p.buildQueue = []; p.buildsToday = 0; p.buildDay = ''; p.scouted = false;
    p.status = p.id === 'home' ? 'home' : (p.ownerRaceId ? 'ai' : 'neutral');
    if (!saved || typeof saved !== 'object') return p;
    if (['home','owned','neutral','ai'].includes(saved.status)) p.status = saved.status;
    if (p.id === 'home' && p.status !== 'ai') p.status = 'home';
    p.ownerRaceId = raceById(saved.ownerRaceId) ? saved.ownerRaceId : p.ownerRaceId;
    if (p.status === 'neutral') p.ownerRaceId = null;
    if (typeof saved.name === 'string' && saved.name) p.name = saved.name.slice(0, 40);
    p.defensePower = clamp(Math.round(num(saved.defensePower, p.defensePower)), 0, 100000);
    p.population = clamp(num(saved.population, p.population), 0, 10000);
    p.scouted = saved.scouted === true;
    if (saved.buildings && typeof saved.buildings === 'object') {
      BUILDING_KEYS.forEach(k => { p.buildings[k] = clamp(Math.floor(num(saved.buildings[k], p.buildings[k])), 0, 30); });
    }
    if (Array.isArray(saved.buildQueue)) {
      p.buildQueue = saved.buildQueue.filter(q => q && BUILDINGS[q.building] && num(q.remainingSec) > 0)
        .slice(0,3).map(q => ({ building:q.building, remainingSec:num(q.remainingSec), totalSec:num(q.totalSec, q.remainingSec) }));
    }
    p.buildsToday = clamp(Math.floor(num(saved.buildsToday)), 0, DAILY_BUILD_LIMIT);
    p.buildDay = typeof saved.buildDay === 'string' ? saved.buildDay : '';
    return p;
  }

  const OLD_PLANET_MAP = { 'sol-earth':'home', 'peg-atlantis':'atlantis', 'co-aby':'abydos', 'co-chu':'chulak', 'peg-sat':'sateda', 'ida-olli':'orilla' };
  function migrateOldSave(config, saved, nowMs) {
    const state = createInitialState(config, nowMs);
    if (saved.resources) {
      state.resources.naquadah = Math.max(0, num(saved.resources.naquadah, state.resources.naquadah));
      state.resources.trinium = Math.max(0, num(saved.resources.trinium, state.resources.trinium));
      state.resources.energy = clamp(num(saved.resources.energy, state.resources.energy), 0, 500);
    }
    state.techFragments = Math.max(0, Math.floor(num(saved.techFragments)));
    ['weapons','shields','hyperdrive'].forEach(k => {
      if (saved.research && saved.research[k]) state.research[k].level = clamp(Math.floor(num(saved.research[k].level)), 0, 30);
    });
    /* Staré jednotky: drone→pěchota, cruiser→univerzál, battleship→loď (rezerva + flotily). */
    const map = { drone:'infantry', cruiser:'universal', battleship:'ship' };
    state.reserveUnits = { infantry:0, universal:0, ship:0 };
    Object.keys(map).forEach(oldKey => {
      state.reserveUnits[map[oldKey]] += Math.max(0, Math.floor(num(saved.reserveUnits && saved.reserveUnits[oldKey])));
    });
    if (Array.isArray(saved.fleets)) {
      saved.fleets.slice(0,3).forEach((f, i) => {
        if (!f || !f.units) return;
        Object.keys(map).forEach(oldKey => {
          state.fleets[i].units[map[oldKey]] += Math.max(0, Math.floor(num(f.units[oldKey])));
        });
        if (typeof f.name === 'string' && f.name) state.fleets[i].name = f.name.slice(0,40);
      });
    }
    /* Staré globální budovy → domovská planeta. */
    const home = state.planets.find(p => p.id === 'home');
    if (saved.buildings) {
      const bMap = { mineNaquadah:'mineNaquadah', mineTrinium:'mineTrinium', solarPlant:'powerPlant', hangar:'shipyard', barracks:'barracks', researchLab:'researchLab' };
      Object.keys(bMap).forEach(oldKey => {
        if (saved.buildings[oldKey]) home.buildings[bMap[oldKey]] = clamp(Math.floor(num(saved.buildings[oldKey].level, 1)), 0, 30);
      });
    }
    /* Staré planety: owned/home zůstávají hráči, hostile zůstávají AI. */
    if (Array.isArray(saved.galaxy)) {
      saved.galaxy.forEach(old => {
        const newId = old && OLD_PLANET_MAP[old.id];
        if (!newId) return;
        const planet = state.planets.find(p => p.id === newId);
        if (!planet) return;
        if (old.status === 'owned') { planet.status = 'owned'; planet.ownerRaceId = null; planet.buildings = defaultBuildings(false); planet.scouted = true; }
        else if (old.status === 'neutral' && planet.status === 'ai') { planet.status = 'neutral'; planet.ownerRaceId = null; }
      });
    }
    if (Array.isArray(saved.battleLogs)) state.battleLogs = saved.battleLogs.filter(x => x && typeof x === 'object').slice(0,30);
    if (Array.isArray(saved.anomalies)) {
      const ids = saved.anomalies.map(a => a && a.id);
      state.anomalies = state.anomalies.filter(a => ids.includes(a.id));
    }
    /* Rasa se vybere při prvním spuštění v20, postup se neztratí. */
    state.needsRaceChoice = true; state.raceId = null;
    return state;
  }

  function normalizeState(config, saved, nowMs) {
    const now = nowMs || Date.now();
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return createInitialState(config, now);
    if (saved.version !== VERSION) return migrateOldSave(config, saved, now);
    const state = createInitialState(config, now);
    state.raceId = raceById(saved.raceId) ? saved.raceId : null;
    state.needsRaceChoice = !state.raceId;
    if (saved.resources) {
      state.resources.naquadah = Math.max(0, num(saved.resources.naquadah, state.resources.naquadah));
      state.resources.trinium = Math.max(0, num(saved.resources.trinium, state.resources.trinium));
      state.resources.energy = Math.max(0, num(saved.resources.energy, state.resources.energy));
    }
    state.morale = clamp(num(saved.morale, 70), 10, 100);
    state.techFragments = Math.max(0, Math.floor(num(saved.techFragments)));
    const templates = freshPlanets();
    state.planets = templates.map(t => sanitizePlanet(
      { ...t, ownerRaceId: (PLANETS.find(p => p.id === t.id) || {}).owner || null },
      Array.isArray(saved.planets) ? saved.planets.find(p => p && p.id === t.id) : null));
    RESEARCH_KEYS.forEach(k => {
      if (saved.research && saved.research[k]) state.research[k].level = clamp(Math.floor(num(saved.research[k].level)), 0, 30);
    });
    state.reserveUnits = sanitizeUnits(saved.reserveUnits);
    if (Array.isArray(saved.fleets)) {
      state.fleets = state.fleets.map((f, i) => {
        const old = saved.fleets.find(x => x && x.id === f.id) || saved.fleets[i] || {};
        return { id:f.id, name: typeof old.name === 'string' && old.name ? old.name.slice(0,40) : f.name, units:sanitizeUnits(old.units) };
      });
    }
    state.unitQueue = Array.isArray(saved.unitQueue)
      ? saved.unitQueue.filter(q => q && UNITS[q.unit] && num(q.remainingSec) > 0 && num(q.amount) > 0)
          .slice(0,10).map(q => ({ unit:q.unit, amount:clamp(Math.floor(num(q.amount)),1,50), remainingSec:num(q.remainingSec), totalSec:num(q.totalSec, q.remainingSec) }))
      : [];
    state.aiFactions = Array.isArray(saved.aiFactions)
      ? saved.aiFactions.filter(f => f && raceById(f.raceId) && f.raceId !== state.raceId)
          .map(f => ({ raceId:f.raceId, power:clamp(Math.round(num(f.power,200)),0,100000), relation:clamp(Math.round(num(f.relation,50)),0,100) }))
      : [];
    if (state.raceId && !state.aiFactions.length) initAiFactions(state);
    state.messages = Array.isArray(saved.messages)
      ? saved.messages.filter(m => m && typeof m === 'object').slice(0,40).map(m => ({
          id: Math.floor(num(m.id, 1)), time: num(m.time, now),
          fromRaceId: raceById(m.fromRaceId) ? m.fromRaceId : null,
          title: String(m.title || '').slice(0,80), text: String(m.text || '').slice(0,300),
          kind: ['trade','diplomacy','warning','event'].includes(m.kind) ? m.kind : 'event',
          offer: (m.offer && m.offer.give && m.offer.want &&
                  ['naquadah','trinium'].includes(m.offer.give.resource) &&
                  ['naquadah','trinium'].includes(m.offer.want.resource))
            ? { give:{ resource:m.offer.give.resource, amount:clamp(Math.round(num(m.offer.give.amount)),0,100000) },
                want:{ resource:m.offer.want.resource, amount:clamp(Math.round(num(m.offer.want.amount)),0,100000) } } : null,
          status: ['pending','accepted','declined','read'].includes(m.status) ? m.status : 'read'
        }))
      : [];
    state.messageSeq = Math.max(1, Math.floor(num(saved.messageSeq, state.messages.length + 1)));
    state.pendingAttacks = Array.isArray(saved.pendingAttacks)
      ? saved.pendingAttacks.filter(a => a && raceById(a.raceId) && state.planets.some(p => p.id === a.planetId) && num(a.remainingSec) > 0)
          .slice(0,3).map(a => ({ raceId:a.raceId, planetId:a.planetId, power:clamp(Math.round(num(a.power)),0,100000), remainingSec:num(a.remainingSec) }))
      : [];
    state.battleLogs = Array.isArray(saved.battleLogs) ? saved.battleLogs.filter(x => x && typeof x === 'object').slice(0,30) : [];
    if (Array.isArray(saved.anomalies)) {
      const ids = saved.anomalies.map(a => a && a.id);
      state.anomalies = state.anomalies.filter(a => ids.includes(a.id));
    }
    state.ageSec = Math.max(0, num(saved.ageSec));
    state.aiTimerSec = clamp(num(saved.aiTimerSec), 0, 59);
    state.lastTickAt = num(saved.lastTickAt, now) || now;
    state.createdAt = num(saved.createdAt, now) || now;
    return state;
  }

  return {
    VERSION, UNIT_KEYS, BUILDING_KEYS, RESEARCH_KEYS, RACES, BUILDINGS, UNITS, RESEARCH,
    STRATEGIES, PLANETS, DEFAULT_CONFIG, DAILY_BUILD_LIMIT,
    clone, raceById, createInitialState, normalizeState, chooseRace,
    playerPlanets, productionPerMinute, energyCapacity, housingCapacity, unitCapacity,
    totalUnits, upkeepPerMinute, fleetPower, defensePower, hegemony,
    buildingCost, startBuilding, researchCost, applyResearch,
    recruitUnit, deployUnit, colonizeCost, colonizePlanet, scoutPlanet, attackPlanet,
    acceptOffer, declineOffer, exchange, aiTurn, tick, unitName, exploreAnomaly
  };
});
