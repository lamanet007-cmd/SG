(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.GameCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const UNIT_KEYS = ['drone', 'cruiser', 'battleship'];
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function createInitialState(data) { return clone(data); }
  function normalizeState(defaults, saved) {
    const base = clone(defaults);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return base;
    ['resources','buildings','research','units'].forEach(group => {
      if (saved[group] && typeof saved[group] === 'object') Object.keys(base[group]).forEach(key => {
        const old = saved[group][key];
        if (old && typeof old === 'object') base[group][key] = { ...base[group][key], ...old };
      });
    });
    ['naquadah','trinium','energy','maxEnergy'].forEach(k => {
      const n = Number(saved.resources && saved.resources[k]);
      if (Number.isFinite(n) && n >= 0) base.resources[k] = n;
    });
    base.fleets = Array.isArray(saved.fleets) ? base.fleets.map((f,i) => {
      const old = saved.fleets.find(x => x && x.id === f.id) || saved.fleets[i] || {};
      const units = {}; UNIT_KEYS.forEach(k => units[k] = Math.max(0, Math.floor(Number(old.units && old.units[k]) || 0)));
      return { ...f, name: typeof old.name === 'string' ? old.name.slice(0,40) : f.name,
        tactic: ['standard','aggressive','retreat'].includes(old.tactic) ? old.tactic : f.tactic, units };
    }) : base.fleets;
    UNIT_KEYS.forEach(k => base.reserveUnits[k] = Math.max(0, Math.floor(Number(saved.reserveUnits && saved.reserveUnits[k]) || 0)));
    base.anomalies = Array.isArray(saved.anomalies) ? saved.anomalies.filter(a => base.anomalies.some(d => d.id === a.id)) : base.anomalies;
    base.battleLogs = Array.isArray(saved.battleLogs) ? saved.battleLogs.slice(0,20).filter(x => x && typeof x === 'object') : [];
    base.queue = Array.isArray(saved.queue) ? saved.queue.filter(x => x && UNIT_KEYS.includes(x.unit) && Number.isFinite(x.remaining) && x.remaining > 0).slice(0,20) : [];
    base.techFragments = Math.max(0, Math.floor(Number(saved.techFragments) || 0));
    if (Array.isArray(saved.galaxy)) {
      base.galaxy = base.galaxy.map(world => {
        const old = saved.galaxy.find(x => x && x.id === world.id);
        return old && ['home','owned','neutral','hostile'].includes(old.status)
          ? { ...world, status: old.status, owner: typeof old.owner === 'string' ? old.owner.slice(0,40) : world.owner }
          : world;
      });
    }
    return base;
  }
  function fleetPower(fleet, research) {
    if (!fleet) return 0;
    const units = fleet.units || {};
    const raw = UNIT_KEYS.reduce((sum,k) => sum + Math.max(0, Number(units[k]) || 0) * ({drone:10,cruiser:35,battleship:100}[k]), 0);
    return Math.floor(raw * (1 + Math.max(0, Number(research && research.weapons && research.weapons.level) || 0) * 0.05));
  }
  function tickProduction(state) {
    state.resources.naquadah += state.buildings.mineNaquadah.level * state.buildings.mineNaquadah.baseProd;
    state.resources.trinium += state.buildings.mineTrinium.level * state.buildings.mineTrinium.baseProd;
    state.resources.energy = Math.min(state.resources.maxEnergy, state.resources.energy + state.buildings.solarPlant.level);
    const completed = [];
    state.queue.forEach(item => { item.remaining -= 1; });
    while (state.queue.length && state.queue[0].remaining <= 0) {
      const item = state.queue.shift(); state.reserveUnits[item.unit] += item.amount; completed.push(item);
    }
    return completed;
  }
  function upgradeBuilding(state, key) {
    const b = state.buildings[key]; if (!b) return { ok:false, reason:'Neznámá budova.' };
    if (state.resources.naquadah < b.costNaquadah || state.resources.trinium < b.costTrinium) return { ok:false, reason:'Nedostatek surovin.' };
    state.resources.naquadah -= b.costNaquadah; state.resources.trinium -= b.costTrinium;
    b.level += 1; b.costNaquadah = Math.ceil(b.costNaquadah * 1.5); b.costTrinium = Math.ceil(b.costTrinium * 1.5);
    if (key === 'solarPlant') state.resources.maxEnergy += 20;
    return { ok:true };
  }
  function recruitUnit(state, key, amount) {
    const unit = state.units[key]; amount = Math.floor(Number(amount));
    if (!unit || !Number.isInteger(amount) || amount < 1 || amount > 20) return { ok:false, reason:'Neplatný počet jednotek.' };
    const n = unit.costNaquadah * amount, t = unit.costTrinium * amount;
    if (state.resources.naquadah < n || state.resources.trinium < t) return { ok:false, reason:'Nedostatek surovin.' };
    if (state.queue.length >= 20) return { ok:false, reason:'Fronta výroby je plná.' };
    state.resources.naquadah -= n; state.resources.trinium -= t;
    state.queue.push({ unit:key, amount, remaining:unit.buildTime * amount }); return { ok:true };
  }
  function applyResearch(state, key) {
    const tech = state.research[key]; if (!tech) return { ok:false, reason:'Neznámý výzkum.' };
    const n = Math.ceil(tech.costNaquadah * (1 + tech.level * 0.7)), t = Math.ceil(tech.costTrinium * (1 + tech.level * 0.7));
    if (state.resources.naquadah < n || state.resources.trinium < t) return { ok:false, reason:'Nedostatek surovin.' };
    if (state.buildings.researchLab.level < 1) return { ok:false, reason:'Chybí výzkumná laboratoř.' };
    state.resources.naquadah -= n; state.resources.trinium -= t; tech.level += 1; return { ok:true };
  }
  function deployUnit(state, unit, amount, fleetId) {
    amount = Math.floor(Number(amount)); const fleet = state.fleets.find(f => f.id === Number(fleetId));
    if (!fleet || !UNIT_KEYS.includes(unit) || !Number.isInteger(amount) || amount < 1 || state.reserveUnits[unit] < amount) return { ok:false, reason:'Nedostatek jednotek v rezervě nebo neplatný výběr.' };
    state.reserveUnits[unit] -= amount; fleet.units[unit] += amount; return { ok:true };
  }
  function colonizePlanet(state, planetId) {
    const world = state.galaxy && state.galaxy.find(p => p.id === planetId);
    if (!world) return { ok:false, reason:'Planeta nebyla nalezena.' };
    if (world.status !== 'neutral') return { ok:false, reason:'Tuto planetu nelze kolonizovat.' };
    if (state.resources.naquadah < 500 || state.resources.trinium < 250) return { ok:false, reason:'Kolonizace vyžaduje 500 Naquadahu a 250 Trinia.' };
    state.resources.naquadah -= 500; state.resources.trinium -= 250;
    world.status = 'owned'; world.owner = 'SGC'; return { ok:true };
  }
  function resolveBattle(state, fleetId, target, enemyPower) {
    const fleet = state.fleets.find(f => f.id === Number(fleetId));
    if (!fleet) return { ok:false, reason:'Flotila nebyla nalezena.' };
    const power = fleetPower(fleet, state.research);
    if (power <= 0) return { ok:false, reason:'Flotila nemá žádné jednotky.' };
    if (fleet.tactic === 'retreat' && power < enemyPower) return { ok:false, reason:'Taktika ústupu zabránila riskantnímu střetu.' };
    const attack = Math.floor(power * (fleet.tactic === 'aggressive' ? 1.25 : 1)), won = attack >= enemyPower;
    const losses = { drone:0, cruiser:0, battleship:0 };
    if (won) {
      const ratio = Math.min(0.35, enemyPower / Math.max(1, attack) * 0.12);
      UNIT_KEYS.forEach(k => { losses[k] = Math.min(fleet.units[k], Math.floor(fleet.units[k] * ratio)); fleet.units[k] -= losses[k]; });
      state.resources.naquadah += 200; state.resources.trinium += 100; state.techFragments += 2;
      const world = state.galaxy && state.galaxy.find(p => p.name === target && p.status === 'hostile');
      if (world) { world.status = 'owned'; world.owner = 'SGC'; }
    } else {
      const ratio = Math.min(0.8, 0.25 + enemyPower / Math.max(1, attack) * 0.2);
      UNIT_KEYS.forEach(k => { losses[k] = Math.min(fleet.units[k], Math.max(0, Math.ceil(fleet.units[k] * ratio))); fleet.units[k] -= losses[k]; });
    }
    state.battleLogs.unshift({ time:new Date().toISOString(), target:String(target).slice(0,60), won, fleetPower:attack, enemyPower, losses });
    state.battleLogs = state.battleLogs.slice(0,20);
    return { ok:true, won, attack, losses, reward:won ? {naquadah:200,trinium:100,fragments:2} : null };
  }
  return { UNIT_KEYS, clone, createInitialState, normalizeState, fleetPower, tickProduction, upgradeBuilding, recruitUnit, applyResearch, deployUnit, colonizePlanet, resolveBattle };
});
