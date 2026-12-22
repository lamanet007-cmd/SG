'use strict';
/* Stellar Command v20 – mobilní UI. Logika je v game-core.js (GameCore). */
const SAVE_KEY = 'stellar_save_v20';
const OLD_KEYS = ['stellar_save_v19', 'stellar_save_v18', 'stellar_save_v17'];
let state = null;
let tickHandle = null;
let saveCounter = 0;
const ui = {
  tab: 'home', galaxy: 'Vše', buildingPlanetId: 'home',
  colonizePlanetId: null, colonizeSourceId: 'home', settlers: 10,
  attackPlanetId: null, attackFleetId: 1, strategyId: 'envelop',
  recruitQty: { infantry: 10, universal: 2, ship: 1 }, deployFleetId: 1
};
const $ = id => document.getElementById(id);
const fmt = n => Math.floor(Number(n) || 0).toLocaleString('cs-CZ');
const fmt1 = n => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('cs-CZ');
function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = String(text);
  return el;
}
function add(parent, child) { parent.appendChild(child); return child; }
function button(label, action, className) {
  const b = node('button', className || '', label);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}
function card(parent, heading) {
  const c = add(parent, node('article', 'card'));
  if (heading) add(c, node('h3', '', heading));
  return c;
}
function row(parent, label, value) {
  const r = add(parent, node('div', 'row'));
  add(r, node('span', '', label));
  add(r, node('strong', '', value));
  return r;
}
function notify(message) { $('notice').textContent = message; }
function fmtTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  if (sec < 60) return sec + ' s';
  if (sec < 3600) return Math.floor(sec / 60) + ' min ' + (sec % 60) + ' s';
  return Math.floor(sec / 3600) + ' h ' + Math.floor((sec % 3600) / 60) + ' min';
}
function stepper(value, step, min, max, onChange, suffix) {
  const wrap = node('span', 'stepper');
  add(wrap, button('−', () => onChange(Math.max(min, value - step))));
  add(wrap, node('span', 'value', value + (suffix || '')));
  add(wrap, button('+', () => onChange(Math.min(max, value + step))));
  return wrap;
}
function chips(parent, options, active, onPick) {
  const wrap = add(parent, node('div', 'chips'));
  options.forEach(opt => {
    const b = button(opt.label, () => onPick(opt.value), 'chip' + (opt.value === active ? ' active' : ''));
    add(wrap, b);
  });
  return wrap;
}
function runAction(result, success) {
  if (!result.ok) { notify(result.reason); return false; }
  saveGame(); renderAll(); notify(success);
  return true;
}

async function loadGame() {
  let config = null;
  try {
    const response = await fetch('data.json', { cache: 'no-store' });
    if (response.ok) config = await response.json();
  } catch (error) { config = null; } // fallback: výchozí konfigurace v game-core
  let saved = null;
  try {
    const raw = localStorage.getItem(SAVE_KEY) || OLD_KEYS.map(k => localStorage.getItem(k)).find(Boolean);
    saved = raw ? JSON.parse(raw) : null;
  } catch (error) { saved = null; }
  state = GameCore.normalizeState(config, saved, Date.now());
  const events = GameCore.tick(state, Date.now());
  saveGame();
  initGame();
  if (state.needsRaceChoice) notify('Zvol si rasu. Ostatních 15 ras bude řídit AI.');
  else if (events.length) notify(events[events.length - 1]);
  else notify('Velitelství připraveno, veliteli.');
}
function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); }
  catch (error) { notify('Uložení se nezdařilo. Zkontroluj volné místo v prohlížeči.'); }
}
function initGame() {
  document.querySelectorAll('#bottom-nav button').forEach(b => {
    b.addEventListener('click', () => switchTab(b.dataset.tab));
  });
  $('reset-button').addEventListener('click', resetGame);
  renderAll();
  if (tickHandle) clearInterval(tickHandle);
  tickHandle = setInterval(() => {
    const events = GameCore.tick(state, Date.now());
    renderResources();
    saveCounter++;
    if (saveCounter % 5 === 0) { saveGame(); renderTab(); }
    if (events.length) { notify(events[events.length - 1]); saveGame(); renderTab(); }
  }, 1000);
}
function resetGame() {
  if (!window.confirm('Opravdu chceš smazat uloženou pozici a začít znovu s výběrem rasy?')) return;
  localStorage.removeItem(SAVE_KEY);
  OLD_KEYS.forEach(k => localStorage.removeItem(k));
  location.reload();
}
function switchTab(tab) { ui.tab = tab; renderTab(); window.scrollTo(0, 0); }
function renderTab() {
  const picker = state.needsRaceChoice;
  $('race-picker').hidden = !picker;
  ['home', 'planets', 'buildings', 'army', 'ai'].forEach(t => {
    $('tab-' + t).hidden = picker || t !== ui.tab;
  });
  document.querySelectorAll('#bottom-nav button').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === ui.tab);
  });
  if (picker) { renderRacePicker(); return; }
  ({ home: renderHome, planets: renderPlanets, buildings: renderBuildings, army: renderArmy, ai: renderAi })[ui.tab]();
}
function renderAll() { renderResources(); renderTab(); }
function renderResources() {
  if (!state) return;
  $('res-naquadah').textContent = fmt(state.resources.naquadah);
  $('res-trinium').textContent = fmt(state.resources.trinium);
  $('res-energy').textContent = fmt(state.resources.energy);
  $('res-max-energy').textContent = fmt(GameCore.energyCapacity(state));
  $('res-morale').textContent = fmt(state.morale) + ' %';
  $('res-fragments').textContent = fmt(state.techFragments);
  const race = GameCore.raceById(state.raceId);
  $('race-line').textContent = race ? 'Rasa: ' + race.name : 'Rasa zatím nezvolena';
}

function bonusText(race) {
  const pct = v => (v >= 1 ? '+' : '') + Math.round((v - 1) * 100) + ' %';
  return 'Těžba ' + pct(race.mining) + ' · Armáda ' + pct(race.army) + ' · Výzkum ' + pct(race.research) +
         ' · Diplomacie ' + pct(race.diplomacy) + ' · Morálka ' + (race.morale >= 0 ? '+' : '') + race.morale +
         ' · Jednotky: ' + race.units.join(', ');
}
function renderRacePicker() {
  const list = $('race-list');
  list.replaceChildren();
  const migrated = GameCore.playerPlanets(state).length > 1 || state.resources.naquadah !== 1200;
  $('race-picker-note').textContent = migrated
    ? 'Našli jsme tvou starší uloženou hru – suroviny, planety, výzkum i jednotky zůstávají. Jen si zvol rasu.'
    : '16 ras ve 3 galaxiích. Ostatní rasy řídí AI – kolonizují, zbrojí, obchodují a válčí.';
  GameCore.RACES.forEach(race => {
    const b = button('', () => {
      const result = GameCore.chooseRace(state, race.id);
      if (runAction(result, 'Vedeš rasu ' + race.name + '. Hodně štěstí, veliteli.')) switchTab('home');
    }, 'race-card');
    add(b, node('strong', '', race.name));
    add(b, node('span', '', bonusText(race)));
    add(list, b);
  });
}

function renderHome() {
  const c = $('home-content');
  c.replaceChildren();
  const race = GameCore.raceById(state.raceId);
  const prod = GameCore.productionPerMinute(state);
  const main = card(c, 'Stav impéria');
  row(main, 'Rasa', race ? race.name : '—');
  row(main, 'Tvé planety', GameCore.playerPlanets(state).length + ' z ' + state.planets.length);
  row(main, 'Produkce Naquadahu', '+' + fmt1(prod.naquadah) + ' / min');
  row(main, 'Produkce Trinia', '+' + fmt1(prod.trinium) + ' / min');
  row(main, 'Žold armády', '−' + fmt1(GameCore.upkeepPerMinute(state)) + ' Naq / min');
  row(main, 'Morálka', fmt(state.morale) + ' %');
  if (state.pendingAttacks.length) {
    state.pendingAttacks.forEach(atk => {
      const planet = state.planets.find(p => p.id === atk.planetId);
      const aiRace = GameCore.raceById(atk.raceId);
      add(main, node('p', '', '⚠ ' + (aiRace ? aiRace.name : 'AI') + ' útočí na planetu ' +
        (planet ? planet.name : '?') + ' (síla ~' + atk.power + '), dorazí za ' + fmtTime(atk.remainingSec) +
        '. Tvá obrana: ' + fmt(GameCore.defensePower(state, planet)) + '.'));
    });
  }
  const heg = card(c, 'Hegemonie galaxií');
  const data = GameCore.hegemony(state);
  Object.keys(data).forEach(galaxy => {
    const h = data[galaxy];
    row(heg, galaxy, 'ty ' + h.player + ' · AI ' + h.ai + ' · volné ' + h.neutral + ' (z ' + h.total + ')');
  });
  const anomalies = card(c, 'Anomálie');
  if (!state.anomalies.length) add(anomalies, node('p', 'muted', 'Všechny dostupné anomálie byly prozkoumány.'));
  state.anomalies.forEach(a => {
    add(anomalies, node('p', '', a.name + ' – ' + a.desc));
    add(anomalies, button('Prozkoumat', () => {
      const r = GameCore.exploreAnomaly(state, a.id);
      runAction(r, 'Průzkum dokončen: získáno ' + a.rewardValue + ' (' + a.rewardType + ').');
    }, 'primary'));
  });
  const logs = card(c, 'Bojová hlášení');
  if (!state.battleLogs.length) add(logs, node('p', 'muted', 'Zatím žádná bojová hlášení.'));
  state.battleLogs.slice(0, 10).forEach(log => {
    const entry = add(logs, node('div', 'log-entry'));
    add(entry, node('strong', '', (log.won ? 'Vítězství' : 'Porážka') + ' – ' + log.target));
    const when = new Date(log.time);
    add(entry, node('small', '', (Number.isNaN(when.getTime()) ? '' : when.toLocaleString('cs-CZ') + ' · ') +
      (log.strategy || '') + ' · síla ' + log.fleetPower + ' vs. ' + log.enemyPower));
  });
}

function planetStatus(planet) {
  if (planet.status === 'home') return { label: 'Domovská', cls: 'player' };
  if (planet.status === 'owned') return { label: 'Tvoje planeta', cls: 'player' };
  if (planet.status === 'neutral') return { label: 'Neutrální', cls: 'neutral' };
  const owner = GameCore.raceById(planet.ownerRaceId);
  return { label: owner ? owner.name + ' (AI)' : 'AI rasa', cls: 'ai' };
}
function planetBonusText(planet) {
  const b = planet.bonus || {};
  const parts = [];
  if (b.mining) parts.push('těžba +' + Math.round((b.mining - 1) * 100) + ' %');
  if (b.research) parts.push('výzkum +' + Math.round((b.research - 1) * 100) + ' %');
  if (b.population) parts.push('obyvatelé +' + Math.round((b.population - 1) * 100) + ' %');
  if (b.army) parts.push('armáda +' + Math.round((b.army - 1) * 100) + ' %');
  if (b.morale) parts.push('morálka +' + b.morale);
  return parts.length ? 'Bonus: ' + parts.join(', ') : 'Bez zvláštního bonusu';
}

function renderPlanets() {
  const c = $('planets-content');
  c.replaceChildren();
  const galaxies = ['Vše', 'Mléčná dráha', 'Pegasus', 'Ida'];
  chips(c, galaxies.map(g => ({ label: g, value: g })), ui.galaxy, g => { ui.galaxy = g; renderPlanets(); });
  const cost = GameCore.colonizeCost(state);
  state.planets
    .filter(p => ui.galaxy === 'Vše' || p.galaxy === ui.galaxy)
    .forEach(planet => {
      const status = planetStatus(planet);
      const cardEl = card(c, planet.name);
      const tags = add(cardEl, node('p', ''));
      add(tags, node('span', 'tag ' + status.cls, status.label));
      add(tags, node('span', 'tag', planet.galaxy + ' · sektor ' + planet.sector));
      add(tags, node('span', 'tag', planet.type));
      add(cardEl, node('p', 'muted', planet.desc + ' ' + planetBonusText(planet) + '.'));
      row(cardEl, 'Obyvatelé', fmt1(planet.population) + ' tis.');
      if (planet.status === 'ai' || planet.status === 'neutral') {
        row(cardEl, 'Obrana', planet.scouted ? fmt(planet.defensePower) : 'neznámá (průzkum odhalí)');
      }
      if (planet.status === 'home' || planet.status === 'owned') {
        add(cardEl, button('Stavby na této planetě', () => {
          ui.buildingPlanetId = planet.id; switchTab('buildings');
        }, 'primary'));
      }
      if (planet.status === 'neutral') {
        if (ui.colonizePlanetId === planet.id) renderColonizePanel(cardEl, planet, cost);
        else add(cardEl, button('Kolonizovat (' + fmt(cost.naquadah) + ' Naq / ' + fmt(cost.trinium) + ' Tri)', () => {
          ui.colonizePlanetId = planet.id; renderPlanets();
        }, 'primary'));
      }
      if (planet.status === 'ai') {
        const btns = add(cardEl, node('div', 'btn-row'));
        if (!planet.scouted) add(btns, button('Průzkum (energie)', () => {
          const r = GameCore.scoutPlanet(state, planet.id);
          runAction(r, 'Průzkum planety ' + planet.name + ': obrana ' + fmt(r.defensePower || 0) + '.');
        }));
        add(btns, button('Zaútočit', () => {
          ui.attackPlanetId = ui.attackPlanetId === planet.id ? null : planet.id;
          renderPlanets();
        }));
        if (ui.attackPlanetId === planet.id) renderAttackPanel(cardEl, planet);
      }
    });
}

function renderColonizePanel(parent, planet, cost) {
  const panel = add(parent, node('div', ''));
  add(panel, node('p', '', 'Kolonizace planety ' + planet.name + ' za ' + fmt(cost.naquadah) + ' Naq / ' + fmt(cost.trinium) + ' Tri.'));
  add(panel, node('p', 'muted', 'Zdrojová planeta (odkud pojedou osadníci):'));
  chips(panel, GameCore.playerPlanets(state).map(p => ({ label: p.name + ' (' + fmt1(p.population) + ' tis.)', value: p.id })),
    ui.colonizeSourceId, id => { ui.colonizeSourceId = id; renderPlanets(); });
  const r = add(panel, node('div', 'row'));
  add(r, node('span', '', 'Osadníci'));
  add(r, stepper(ui.settlers, 5, 5, 30, v => { ui.settlers = v; renderPlanets(); }, ' tis.'));
  const btns = add(panel, node('div', 'btn-row'));
  add(btns, button('Vyslat kolonisty', () => {
    const result = GameCore.colonizePlanet(state, planet.id, ui.colonizeSourceId, ui.settlers);
    if (runAction(result, 'Planeta ' + planet.name + ' byla kolonizována.')) ui.colonizePlanetId = null;
  }, 'primary'));
  add(btns, button('Zrušit', () => { ui.colonizePlanetId = null; renderPlanets(); }));
}

function renderAttackPanel(parent, planet) {
  const panel = add(parent, node('div', ''));
  add(panel, node('p', 'muted', 'Flotila:'));
  chips(panel, state.fleets.map(f => ({ label: f.name + ' (síla ' + fmt(GameCore.fleetPower(state, f)) + ')', value: f.id })),
    ui.attackFleetId, id => { ui.attackFleetId = id; renderPlanets(); });
  add(panel, node('p', 'muted', 'Strategie:'));
  chips(panel, GameCore.STRATEGIES.map(s => ({
    label: s.name + ' (' + (s.attack >= 1 ? '+' : '') + Math.round((s.attack - 1) * 100) + ' % útok)', value: s.id
  })), ui.strategyId, id => { ui.strategyId = id; renderPlanets(); });
  add(panel, button('Zaútočit na ' + planet.name, () => {
    const result = GameCore.attackPlanet(state, planet.id, ui.attackFleetId, ui.strategyId);
    if (!result.ok) { notify(result.reason); return; }
    saveGame(); renderAll();
    const losses = GameCore.UNIT_KEYS.map(k => GameCore.unitName(state, k) + ': ' + result.losses[k]).join(', ');
    notify((result.won ? 'Vítězství' : 'Porážka') + ' – ' + planet.name + ' (' + result.strategy + ', síla ' +
      result.attack + ' vs. ' + result.enemyPower + '). Ztráty: ' + losses +
      (result.won ? '. Kořist: ' + fmt(result.loot.naquadah) + ' Naq, ' + fmt(result.loot.trinium) + ' Tri. Planeta je tvoje!' : '.'));
    ui.attackPlanetId = null; renderTab();
  }, 'primary'));
}

function renderBuildings() {
  const c = $('buildings-content');
  c.replaceChildren();
  const mine = GameCore.playerPlanets(state);
  if (!mine.some(p => p.id === ui.buildingPlanetId)) ui.buildingPlanetId = mine[0] ? mine[0].id : 'home';
  chips(c, mine.map(p => ({ label: p.name, value: p.id })), ui.buildingPlanetId,
    id => { ui.buildingPlanetId = id; renderBuildings(); });
  const planet = mine.find(p => p.id === ui.buildingPlanetId);
  if (!planet) return;
  const today = new Date();
  const dayKey = today.getFullYear() + '-' + (today.getMonth() + 1) + '-' + today.getDate();
  const usedToday = planet.buildDay === dayKey ? planet.buildsToday : 0;
  const head = card(c, planet.name);
  row(head, 'Obyvatelé', fmt1(planet.population) + ' / ' + fmt(GameCore.housingCapacity(state, planet)) + ' tis.');
  row(head, 'Stavby dnes', usedToday + ' / ' + GameCore.DAILY_BUILD_LIMIT);
  if (planet.buildQueue.length) {
    planet.buildQueue.forEach((item, i) => {
      add(head, node('p', '', (i === 0 ? 'Staví se: ' : 'Ve frontě: ') +
        GameCore.BUILDINGS[item.building].name + ' – zbývá ' + fmtTime(item.remainingSec)));
      const bar = add(head, node('div', 'progress'));
      const fill = add(bar, node('i', ''));
      fill.style.width = Math.round(100 * (1 - item.remainingSec / Math.max(1, item.totalSec))) + '%';
    });
  } else add(head, node('p', 'muted', 'Žádná stavba neběží.'));

  const grid = add(c, node('div', 'grid'));
  GameCore.BUILDING_KEYS.forEach(key => {
    const def = GameCore.BUILDINGS[key];
    const level = planet.buildings[key] || 0;
    const cost = GameCore.buildingCost(state, planet, key);
    const tile = add(grid, node('div', 'tile'));
    add(tile, node('strong', '', def.name + ' · úroveň ' + level));
    add(tile, node('span', 'muted', def.desc));
    add(tile, node('p', '', 'Cena: ' + fmt(cost.naquadah) + ' Naq / ' + fmt(cost.trinium) + ' Tri · ' + fmtTime(cost.timeSec)));
    const b = button(level === 0 ? 'Postavit' : 'Vylepšit', () => {
      runAction(GameCore.startBuilding(state, planet.id, key),
        'Stavba zahájena: ' + def.name + ' na planetě ' + planet.name + '.');
    }, 'primary');
    b.disabled = usedToday >= GameCore.DAILY_BUILD_LIMIT;
    add(tile, b);
  });

  const research = card(c, 'Výzkum');
  GameCore.RESEARCH_KEYS.forEach(key => {
    const def = GameCore.RESEARCH[key];
    const level = state.research[key].level;
    const cost = GameCore.researchCost(state, key);
    add(research, node('p', '', def.name + ' – úroveň ' + level));
    add(research, node('p', 'muted', def.desc + '. Další úroveň: ' + fmt(cost.naquadah) + ' Naq / ' + fmt(cost.trinium) + ' Tri.'));
    add(research, button('Zkoumat ' + def.name, () => {
      runAction(GameCore.applyResearch(state, key), 'Výzkum dokončen: ' + def.name + ' úroveň ' + (level + 1) + '.');
    }, 'primary'));
  });
}

function renderArmy() {
  const c = $('army-content');
  c.replaceChildren();
  const cap = GameCore.unitCapacity(state);
  const usedBarracks = GameCore.totalUnits(state, 'infantry');
  const usedShipyard = GameCore.totalUnits(state, 'universal') + GameCore.totalUnits(state, 'ship');
  const head = card(c, 'Stav armády');
  row(head, 'Pěchota (kasárny)', usedBarracks + ' / ' + cap.barracks);
  row(head, 'Stroje a lodě (loděnice)', usedShipyard + ' / ' + cap.shipyard);
  row(head, 'Žold', fmt1(GameCore.upkeepPerMinute(state)) + ' Naq / min');
  row(head, 'Morálka', fmt(state.morale) + ' %');
  if (state.unitQueue.length) {
    state.unitQueue.forEach((item, i) => {
      add(head, node('p', '', (i === 0 ? 'Vyrábí se: ' : 'Ve frontě: ') + item.amount + '× ' +
        GameCore.unitName(state, item.unit) + ' – zbývá ' + fmtTime(item.remainingSec)));
      const bar = add(head, node('div', 'progress'));
      const fill = add(bar, node('i', ''));
      fill.style.width = Math.round(100 * (1 - item.remainingSec / Math.max(1, item.totalSec))) + '%';
    });
  }

  const recruit = card(c, 'Budovat jednotky');
  GameCore.UNIT_KEYS.forEach(key => {
    const def = GameCore.UNITS[key];
    const qty = ui.recruitQty[key];
    add(recruit, node('p', '', GameCore.unitName(state, key) + ' (' + def.name + ')'));
    add(recruit, node('p', 'muted', 'Útok ' + def.attack + ' · obrana ' + def.defense + ' · HP ' + def.hp +
      ' · ' + fmt(def.costN) + ' Naq / ' + fmt(def.costT) + ' Tri za kus · ' + fmtTime(def.timeSec) + ' / kus'));
    const r = add(recruit, node('div', 'row'));
    add(r, node('span', '', 'Počet'));
    add(r, stepper(qty, key === 'infantry' ? 5 : 1, 1, 50, v => { ui.recruitQty[key] = v; renderArmy(); }, ' ks'));
    add(recruit, button('Vyrobit ' + qty + '× ' + GameCore.unitName(state, key) +
      ' (' + fmt(def.costN * qty) + ' Naq / ' + fmt(def.costT * qty) + ' Tri)', () => {
      runAction(GameCore.recruitUnit(state, key, qty), 'Výroba zahájena: ' + qty + '× ' + GameCore.unitName(state, key) + '.');
    }, 'primary'));
  });

  const fleets = card(c, 'Flotily a rezerva');
  add(fleets, node('p', 'muted', 'Vyber flotilu a tlačítky +/− přesouvej jednotky mezi rezervou a flotilou.'));
  chips(fleets, state.fleets.map(f => ({ label: f.name + ' (síla ' + fmt(GameCore.fleetPower(state, f)) + ')', value: f.id })),
    ui.deployFleetId, id => { ui.deployFleetId = id; renderArmy(); });
  const fleet = state.fleets.find(f => f.id === ui.deployFleetId) || state.fleets[0];
  GameCore.UNIT_KEYS.forEach(key => {
    const r = add(fleets, node('div', 'row'));
    add(r, node('span', '', GameCore.unitName(state, key) + ': rezerva ' + state.reserveUnits[key] + ' · flotila ' + fleet.units[key]));
    const controls = add(r, node('span', 'stepper'));
    add(controls, button('−', () => runAction(
      GameCore.deployUnit(state, key, 1, fleet.id, 'back'), 'Jednotka vrácena do rezervy.')));
    add(controls, button('+', () => runAction(
      GameCore.deployUnit(state, key, 1, fleet.id), 'Jednotka přidělena do flotily.')));
  });
  add(fleets, node('p', 'muted', 'Útočit můžeš v záložce Planety u planety AI rasy.'));
}

function resourceName(key) { return key === 'naquadah' ? 'Naquadah' : 'Trinium'; }
function renderAi() {
  const c = $('ai-content');
  c.replaceChildren();
  const messages = card(c, 'Zprávy a nabídky');
  if (!state.messages.length) add(messages, node('p', 'muted', 'Zatím žádné zprávy. AI rasy se ozvou samy.'));
  state.messages.slice(0, 15).forEach(msg => {
    const entry = add(messages, node('div', 'log-entry'));
    add(entry, node('strong', '', msg.title));
    add(entry, node('p', '', msg.text));
    if (msg.offer && msg.status === 'pending') {
      const btns = add(entry, node('div', 'btn-row'));
      add(btns, button('Přijmout obchod', () => runAction(GameCore.acceptOffer(state, msg.id), 'Obchod přijat.')));
      add(btns, button('Odmítnout', () => runAction(GameCore.declineOffer(state, msg.id), 'Nabídka odmítnuta.')));
    } else if (msg.offer) {
      add(entry, node('small', '', msg.status === 'accepted' ? 'Obchod přijat.' : 'Nabídka odmítnuta.'));
    }
  });

  const trade = card(c, 'Vlastní směna surovin');
  add(trade, node('p', 'muted', 'Trh si bere poplatek: 100 Naquadahu → 65 Trinia, 100 Trinia → 130 Naquadahu.'));
  const btns = add(trade, node('div', 'btn-row'));
  add(btns, button('100 Naq → Tri', () => {
    const r = GameCore.exchange(state, 'naquadah', 100);
    runAction(r, 'Směněno: získáno ' + (r.received || 0) + ' Trinia.');
  }));
  add(btns, button('100 Tri → Naq', () => {
    const r = GameCore.exchange(state, 'trinium', 100);
    runAction(r, 'Směněno: získáno ' + (r.received || 0) + ' Naquadahu.');
  }));

  const factions = card(c, 'AI rasy');
  state.aiFactions.slice().sort((a, b) => b.power - a.power).forEach(faction => {
    const race = GameCore.raceById(faction.raceId);
    const planets = state.planets.filter(p => p.status === 'ai' && p.ownerRaceId === faction.raceId).length;
    const r = add(factions, node('div', 'row'));
    add(r, node('span', '', race ? race.name : faction.raceId));
    add(r, node('strong', '', planets + ' planet · síla ' + fmt(faction.power) + ' · vztah ' + faction.relation));
  });
}

window.addEventListener('DOMContentLoaded', loadGame);
