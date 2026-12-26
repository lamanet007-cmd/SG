'use strict';
/* Stellar Command v36 – mobilní UI, grafika A+B, výzkum do hloubky, mise v řádu minut až hodin. Logika v game-core.js. */
const SAVE_KEY = 'stellar_save_v36';
const V35_1_KEY = 'stellar_save_v35_1';
const V35_KEY = 'stellar_save_v35';
const V34_KEY = 'stellar_save_v34';
const V33_KEY = 'stellar_save_v33';
const V32_KEY = 'stellar_save_v32';
const V31_KEY = 'stellar_save_v31';
const V30_KEY = 'stellar_save_v30';
const V27_KEY = 'stellar_save_v27';
const OLD_KEYS = [V35_1_KEY, V35_KEY, V34_KEY, V33_KEY, V32_KEY, V31_KEY, V30_KEY, V27_KEY, 'stellar_save_v26', 'stellar_save_v25', 'stellar_save_v24', 'stellar_save_v23', 'stellar_save_v21', 'stellar_save_v20', 'stellar_save_v19', 'stellar_save_v18', 'stellar_save_v17'];
let state = null;
let gameConfig = null;
let tickHandle = null;
let saveCounter = 0;
let lastSignature = '';
const ui = {
  tab: 'home', galaxy: 'Vše', buildingPlanetId: 'home', expandedBuilding: null, buildingSummaryOpen: false,
  colonizePlanetId: null, colonizeSourceId: 'home', settlers: 10,
  attackPlanetId: null, attackFleetId: 1, strategyId: 'envelop',
  recruitQty: { infantry: 10, universal: 2, ship: 1, capital: 1 }, deployFleetId: 1, researchBranch: 'military',
  aiTab: 'races', expandedRaceId: null, statsOpen: false, rankingSort: 'score', marketResource: 'trinium', marketQty: 200, buyUnitQty: 5, selectedPlanetId: null, planetFilter: 'mine', planetMapOpen: false, attackSourceId: null,
  armyTab: 'units', expeditionShips: 2, expeditionHeroId: '', reinforceFleetId: 1, reinforceTargetId: null,
  researchTab: 'tree', projectInvest: 5,
  shieldEnergy: 40, droneQty: 10, icarusChargeQty: 100, destinySupplyQty: 1,
  challengeCodeInput: '', resultCodeInput: '', comparedResult: null,
  bulkUnit: 'infantry', bulkQty: 20, bulkPlanetId: 'all',
  outpostShips: 3, outpostHeroId: '', defendFleetId: 1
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
function arrivalClock(sec) {
  const d = new Date(Date.now() + Math.max(0, sec) * 1000);
  return d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
}
/* Let tam, návrat a přílet v čase dne – lety trvají minuty až hodiny podle vzdálenosti. */
function travelText(quote, withReturn) {
  return 'let tam ' + fmtTime(quote.travelSec) +
    (withReturn ? ', návrat ' + fmtTime(quote.travelSec) : '') +
    ', přílet v ' + arrivalClock(quote.travelSec) +
    ', palivo ' + quote.fuel + ' Naq' + (quote.crossGalaxy ? ' (jiná galaxie)' : '');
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
let audioCtx = null;
function feedback(ok) {
  if (!state || !state.settings) return;
  if (state.settings.vibration && !reducedMotion() && navigator.vibrate)
    navigator.vibrate(ok ? 25 : [40, 40, 40]);
  if (!state.settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator(); const gain = audioCtx.createGain();
    osc.frequency.value = ok ? 660 : 220; gain.gain.value = 0.04;
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(); osc.stop(audioCtx.currentTime + 0.09);
  } catch (error) { /* zvuk je jen doplněk */ }
}
function runAction(result, success) {
  if (!result.ok) { notify(result.reason); feedback(false); return false; }
  saveGame(); renderAll(); notify(success); feedback(true);
  return true;
}
/* Cílené aktualizace odpočtů: tick nikdy nepřekresluje celou obrazovku
   (to způsobovalo problikávání celé stránky každých 5 s). */
let liveUpdaters = [];
function liveText(parent, className, getter) {
  const el = add(parent, node('p', className || '', getter()));
  liveUpdaters.push(() => { const v = getter(); if (el.isConnected && el.textContent !== v) el.textContent = v; });
  return el;
}
function liveSpan(parent, className, getter) {
  const el = add(parent, node('span', className || '', getter()));
  liveUpdaters.push(() => { const v = getter(); if (el.isConnected && el.textContent !== v) el.textContent = v; });
  return el;
}
function liveProgress(parent, getter) {
  const bar = add(parent, node('div', 'progress'));
  const fill = add(bar, node('i', ''));
  const update = () => {
    const pct = Math.round(clampPct(getter()) * 100) + '%';
    if (fill.isConnected && fill.style.width !== pct) fill.style.width = pct;
  };
  update();
  liveUpdaters.push(update);
  return bar;
}
function clampPct(v) { return Math.max(0, Math.min(1, Number(v) || 0)); }
function updateLive() { liveUpdaters.forEach(fn => fn()); }

/* ===== v22 grafika: barvy ras, ikony, brána, mapa (jen prezentace) ===== */
const RACE_COLORS = { earth:'#38bdf8', goauld:'#f59e0b', wraith:'#a78bfa', tollan:'#2dd4bf',
  optric:'#f472b6', aschen:'#94a3b8', genii:'#84cc16', travelers:'#fb923c', outcasts:'#ef4444',
  asgard:'#cbd5e1', ancient:'#facc15', ori:'#e7c873', replicator:'#22d3ee', tokra:'#34d399',
  jaffa:'#f97316', nox:'#4ade80' };
function raceColor(raceId) {
  const dynamic = state && state.newRaces ? state.newRaces.find(r => r.id === raceId) : null;
  return (dynamic && dynamic.color) || RACE_COLORS[raceId] || '#38bdf8';
}
function applyRaceAccent(race) {
  if (!race) return;
  document.documentElement.style.setProperty('--accent', raceColor(race.id));
}
const ICON_PATHS = {
  home:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',
  planets:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM3 15c6 3 12 3 18-3',
  buildings:'M5 21V8l7-5 7 5v13M9 21v-6h6v6',
  army:'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6l7-3Z',
  campaign:'M12 3l2 5 5 .7-3.6 3.5.9 5-4.3-2.4L7.7 17.2l.9-5L5 8.7 10 8l2-5Z',
  heroes:'M12 4l2.2 4.8L19 10l-3.5 3.4.8 4.9L12 16l-4.3 2.3.8-4.9L5 10l4.8-1.2L12 4Z',
  ai:'M4 5h16v11H9l-5 4V5Z',
  mineNaquadah:'M12 3l6 9-6 9-6-9 6-9ZM6 12h12',
  mineTrinium:'M12 3l6 9-6 9-6-9 6-9ZM12 3v18',
  powerPlant:'M13 2L5 13h6l-1 9 8-11h-6l1-9Z',
  housing:'M4 11l8-7 8 7M6 10v10h12V10',
  barracks:'M5 21V6l7-3 7 3v15M5 12h14M12 6v15',
  shipyard:'M4 18l8-12 8 12M7 18h10M12 6v12',
  researchLab:'M10 3h4M11 3v6l-5 9a2 2 0 0 0 2 3h8a2 2 0 0 0 2-3l-5-9V3',
  stargate:'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  research:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12l5 5',
  infantry:'M12 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM6 21v-3a6 6 0 0 1 12 0v3',
  universal:'M5 17l4-9 3 5 3-5 4 9M5 17h14',
  ship:'M12 3c3 3 4 7 4 11l-4-2-4 2c0-4 1-8 4-11ZM8 18c-1 1-2 3-2 3M16 18c1 1 2 3 2 3',
  capital:'M4 17l3-8 5-4 5 4 3 8M4 17h16M12 5v12',
  zpmReactor:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  warehouse:'M4 10l8-6 8 6v10H4zM8 20v-6h8v6',
  shieldGenerator:'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z',
  ancientArchive:'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 16a2 2 0 0 1 2-2h12',
  defensePlatform:'M12 3v6M5 21l7-12 7 12M4 15h16'
};
function svgIcon(name, className) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className || 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICON_PATHS[name] || ICON_PATHS.home);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.8');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);
  return svg;
}
function reducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
const PLANET_POS = {
  home:[18,18], tollana:[40,12], p3x797:[62,20], edora:[84,14], abydos:[24,42],
  chulak:[47,38], dakara:[70,44], langara:[90,34], celestis:[34,57], kheb:[64,57],
  atlantis:[20,20], sateda:[43,14], athos:[66,22], hoff:[86,16], genii:[30,45],
  manaria:[55,41], m7g677:[79,47], orilla:[22,20], halla:[49,16], othala:[75,22],
  'ida-prime':[34,47], taris:[65,45]
};
function planetOwnerColor(planet) {
  if (planet.status === 'home' || planet.status === 'owned') return raceColor(state.raceId);
  if (planet.status === 'neutral') return '#7dd3fc';
  return raceColor(planet.ownerRaceId);
}
function galaxyMap(galaxy) {
  const planets = state.planets.filter(p => p.galaxy === galaxy);
  const wrap = node('section', 'card galaxy-map-card');
  add(wrap, node('h3', '', 'Mapa galaxie: ' + galaxy));
  const counts = { player:0, ai:0, neutral:0 };
  planets.forEach(p => {
    if (p.status === 'home' || p.status === 'owned') counts.player++;
    else if (p.status === 'neutral') counts.neutral++;
    else counts.ai++;
  });
  add(wrap, node('p', 'muted', 'Tvoje ' + counts.player + ' · AI ' + counts.ai + ' · neutrální ' +
    counts.neutral + ' z ' + planets.length + '. Ťukni na planetu a detail se rozbalí v seznamu níže.'));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 68');
  svg.setAttribute('class', 'galaxy-map');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Mapa galaxie ' + galaxy);
  const pos = p => PLANET_POS[p.id] || [p.x || 50, p.y || 34];
  const bySector = {};
  planets.forEach(p => { (bySector[p.sector] = bySector[p.sector] || []).push(p); });
  const edges = [];
  Object.keys(bySector).forEach(sector => {
    const list = bySector[sector].slice().sort((a, b) => pos(a)[0] - pos(b)[0]);
    for (let i = 1; i < list.length; i++) edges.push([list[i - 1], list[i]]);
  });
  const sectorHeads = Object.keys(bySector).map(s => bySector[s][0]);
  for (let i = 1; i < sectorHeads.length; i++) edges.push([sectorHeads[i - 1], sectorHeads[i]]);
  edges.forEach(pair => {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', pos(pair[0])[0]); line.setAttribute('y1', pos(pair[0])[1]);
    line.setAttribute('x2', pos(pair[1])[0]); line.setAttribute('y2', pos(pair[1])[1]);
    line.setAttribute('class', 'map-edge');
    svg.appendChild(line);
  });
  planets.forEach(planet => {
    const xy = pos(planet);
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('class', 'map-node' + (ui.selectedPlanetId === planet.id ? ' selected' : ''));
    group.setAttribute('tabindex', '0');
    group.setAttribute('role', 'button');
    group.setAttribute('aria-label', planet.name + ', ' + planetStatus(planet).label);
    const halo = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    halo.setAttribute('cx', xy[0]); halo.setAttribute('cy', xy[1]);
    halo.setAttribute('r', String(4.6 + Math.min(3, planet.population / 18)));
    halo.setAttribute('class', 'map-halo');
    halo.setAttribute('fill', planetOwnerColor(planet));
    group.appendChild(halo);
    const hit = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    hit.setAttribute('cx', xy[0]); hit.setAttribute('cy', xy[1]);
    hit.setAttribute('r', '7.5'); hit.setAttribute('class', 'map-hit');
    group.appendChild(hit);
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', xy[0]); dot.setAttribute('cy', xy[1]);
    dot.setAttribute('r', String(2.1 + Math.min(1.8, planet.population / 28)));
    dot.setAttribute('fill', planetOwnerColor(planet));
    dot.setAttribute('class', 'map-dot');
    group.appendChild(dot);
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', xy[0]); label.setAttribute('y', xy[1] - 5.2);
    label.setAttribute('text-anchor', 'middle');
    label.setAttribute('class', 'map-label' + (ui.selectedPlanetId === planet.id ? ' selected' : ''));
    label.textContent = planet.name;
    group.appendChild(label);
    const pick = () => {
      ui.selectedPlanetId = planet.id;
      ui.galaxy = planet.galaxy;
      ui.planetFilter = planet.status === 'neutral' ? 'neutral'
        : planet.status === 'ai' ? 'ai' : 'mine';
      renderPlanets();
      window.requestAnimationFrame(() => {
        const target = document.getElementById('planet-row-' + planet.id);
        if (target) target.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
      });
    };
    group.addEventListener('click', pick);
    group.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick(); }
    });
    svg.appendChild(group);
  });
  /* v24: anomálie, vlastní flotily v pohybu a cizí flotily na radaru.
     Poloha flotil se aktualizuje cíleně přes liveUpdaters, mapa se nepřekresluje. */
  const missionColors = { attack:'#f87171', scout:'#7dd3fc', colonize:'#4ade80', expedition:'#facc15', reinforce:'#c084fc', probe:'#7dd3fc' };
  state.anomalies.filter(a => a.galaxy === galaxy).forEach(anomaly => {
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('class', 'map-anomaly');
    group.setAttribute('tabindex', '0');
    group.setAttribute('role', 'button');
    group.setAttribute('aria-label', 'Anomálie ' + anomaly.name + ', riziko ' + GameCore.RISK_LABEL[anomaly.risk]);
    const mark = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    mark.setAttribute('x', anomaly.x); mark.setAttribute('y', anomaly.y);
    mark.textContent = '✦';
    group.appendChild(mark);
    const go = () => { ui.planetFilter = 'anomalies'; ui.galaxy = anomaly.galaxy; ui.selectedPlanetId = 'anomaly:' + anomaly.id; if (ui.tab === 'planets') renderPlanets(); else switchTab('planets'); };
    group.addEventListener('click', go);
    group.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); go(); } });
    svg.appendChild(group);
  });
  const drawFleet = (from, to, progressGetter, color, label, onPick) => {
    if (!from || !to) return;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', from.x); line.setAttribute('y1', from.y);
    line.setAttribute('x2', to.x); line.setAttribute('y2', to.y);
    line.setAttribute('class', 'map-mission-line');
    line.setAttribute('stroke', color);
    svg.appendChild(line);
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('r', '1.7');
    dot.setAttribute('fill', color);
    dot.setAttribute('class', 'map-mission-dot');
    dot.setAttribute('tabindex', '0');
    dot.setAttribute('role', 'button');
    dot.setAttribute('aria-label', label);
    const place = () => {
      const pr = clampPct(progressGetter());
      dot.setAttribute('cx', String(from.x + (to.x - from.x) * pr));
      dot.setAttribute('cy', String(from.y + (to.y - from.y) * pr));
    };
    place();
    liveUpdaters.push(() => { if (dot.isConnected) place(); });
    if (onPick) {
      dot.addEventListener('click', onPick);
      dot.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPick(); } });
    }
    svg.appendChild(dot);
  };
  (state.missions || []).forEach(mission => {
    const from = GameCore.planetCoords(state, mission.sourceId);
    const to = GameCore.missionTargetCoords(state, mission);
    if (!from || !to || (from.galaxy !== galaxy && to.galaxy !== galaxy)) return;
    drawFleet(from, to, () => GameCore.missionProgress(mission),
      missionColors[mission.type] || '#38bdf8',
      GameCore.MISSION_TYPES[mission.type] + ' – přílet za ' + fmtTime(mission.remainingSec),
      () => { ui.armyTab = 'missions'; switchTab('army'); });
  });
  state.pendingAttacks.forEach(atk => {
    const from = atk.sourceId ? GameCore.planetCoords(state, atk.sourceId) : null;
    const to = GameCore.planetCoords(state, atk.planetId);
    if (!from || !to || (from.galaxy !== galaxy && to.galaxy !== galaxy)) return;
    drawFleet(from, to, () => 1 - atk.remainingSec / Math.max(1, atk.totalSec || atk.remainingSec),
      '#ef4444', 'Cizí flotila míří na ' + to.name,
      () => { ui.armyTab = 'missions'; switchTab('army'); });
  });
  add(wrap, svg);
  const legend = add(wrap, node('div', 'map-legend'));
  [[raceColor(state.raceId), 'Tvoje planety'], ['#7dd3fc', 'Neutrální'], ['#f59e0b', 'AI rasy'], ['#facc15', '✦ anomálie / expedice'], ['#ef4444', 'cizí flotila']]
    .forEach(item => {
      const entry = add(legend, node('span', 'legend-item'));
      const swatch = add(entry, node('span', 'legend-swatch'));
      swatch.style.background = item[0];
      add(entry, node('span', '', item[1]));
    });
  return wrap;
}


/* ===== v33 notifikace: lokální přes service worker, bez push serveru =====
   GitHub Pages nemá server, takže při úplně zavřené hře push nepřijde.
   Notifikace chodí při otevřené/nainstalované hře na pozadí a jako souhrn po otevření. */
function notificationPermission() {
  return 'Notification' in window ? Notification.permission : 'unsupported';
}
async function showGameNotification(title, body, tab, key, category, critical, force) {
  if (!state || notificationPermission() !== 'granted') return false;
  if (!force) {
    if (key && !GameCore.claimNotification(state, key, Date.now())) return false;
    if (category && !GameCore.notificationDecision(state, category, Date.now(), critical).notify) {
      saveGame(); return false;
    }
  }
  const options = { body: String(body || ''), icon: 'icon.svg', badge: 'icon.svg',
    tag: 'stellar-' + String(key || category || 'test').slice(0, 80),
    data: { url: './#' + (tab || 'home') } };
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, options);
    } else new Notification(title, options);
    saveGame();
    return true;
  } catch (error) { return false; }
}
function notificationTabFor(category) {
  return { attacks:'army', missions:'army', buildings:'home', messages:'ai', tasks:'home' }[category] || 'home';
}
function processNotificationEvents(events, summary) {
  if (!state || !events || !events.length) return;
  const items = events.map(text => ({ text, category: GameCore.classifyNotification(text) }))
    .filter(item => item.category);
  if (!items.length) return;
  if (summary) {
    if (notificationPermission() !== 'granted') return;
    const enabled = items.filter(item =>
      GameCore.notificationDecision(state, item.category, Date.now(),
        item.category === 'attacks').notify);
    enabled.forEach(item => GameCore.claimNotification(state,
      'event:' + Math.floor(state.ageSec) + ':' + item.text, Date.now()));
    if (enabled.length) showGameNotification('Stellar Command – souhrn',
      enabled.length === 1 ? enabled[0].text
        : enabled.length + ' událostí mezitím: ' + enabled[0].text,
      notificationTabFor(enabled[0].category), null, null, false, true);
    saveGame();
    return;
  }
  items.slice(0, 3).forEach(item => {
    showGameNotification('Stellar Command', item.text, notificationTabFor(item.category),
      'event:' + Math.floor(state.ageSec) + ':' + item.text, item.category,
      item.category === 'attacks');
  });
}
function pendingNotificationItems() {
  const items = [];
  (state.pendingAttacks || []).forEach(atk => {
    const planet = state.planets.find(pl => pl.id === atk.planetId);
    const race = GameCore.raceById(atk.raceId);
    items.push({ key:'attack:' + atk.raceId + ':' + atk.planetId + ':' + atk.power,
      category:'attacks', critical:true, tab:'army',
      text:'⚠ ' + (race ? race.name : 'AI') + ' míří na planetu ' +
        (planet ? planet.name : '?') + ', přílet za ' + fmtTime(atk.remainingSec) + '.' });
  });
  const camp = GameCore.campaignStatus(state);
  (camp.atlantis.cullings || []).forEach(culling => {
    const planet = state.planets.find(pl => pl.id === culling.planetId);
    items.push({ key:'culling:' + culling.id, category:'attacks', critical:true, tab:'campaign',
      text:'⚠ Sklizeň Wraithů míří na planetu ' + (planet ? planet.name : '?') +
        ', přílet za ' + fmtTime(culling.remainingSec) + '.' });
  });
  if (camp.replicators.incoming) {
    const planet = camp.replicators.target;
    items.push({ key:'replicator:' + camp.replicators.incoming.id, category:'attacks',
      critical:true, tab:'campaign',
      text:'⚠ Replikátorská loď míří na planetu ' + (planet ? planet.name : '?') +
        ', přílet za ' + fmtTime(camp.replicators.incoming.remainingSec) +
        '. Společná obrana v Kampani.' });
  }
  if (camp.replicators.dakaraReady)
    items.push({ key:'dakara-ready:' + camp.replicators.wave, category:'messages',
      tab:'campaign', text:'Zbraň Dakary je sestavená. Aktivuj ji v Kampani.' });
  if (camp.outposts.revealed)
    items.push({ key:'outpost:' + camp.outposts.revealed.id, category:'messages',
      tab:'campaign', text:'Základna Antiků odhalena: ' + camp.outposts.revealed.name +
        '. Expedici vyšli v Kampani.' });
  const pending = GameCore.pendingEvent(state);
  if (pending) items.push({ key:'event-pending:' + state.event.seq + ':' + pending.id,
    category:'messages', tab:'home', text:'Událost čeká na rozhodnutí: ' + pending.title + '.' });
  state.tasks.daily.concat([state.tasks.weekly]).forEach(task => {
    if (task.progress >= task.target && !task.claimed)
      items.push({ key:'task:' + state.tasks.day + ':' + state.tasks.week + ':' + task.id,
        category:'tasks', tab:'home', text:'Úkol splněn: ' + task.name + '. Odměna čeká na Domů.' });
  });
  GameCore.achievementStatus(state).forEach(a => {
    if (a.done && !a.claimed)
      items.push({ key:'achievement:' + a.id, category:'tasks', tab:'home',
        text:'Úspěch splněn: ' + a.name + '. Odměna čeká na Domů.' });
  });
  if (campaign.replicators.incoming) {
    attention.push({ label:'⚠ Replikátoři míří na ' +
      (campaign.replicators.target ? campaign.replicators.target.name : 'planetu'),
      detail:'Společná obrana a díly Dakary v Kampani.',
      action:() => switchTab('campaign') });
  }
  if (campaign.outposts.revealed) {
    attention.push({ label:'✦ Základna Antiků odhalena',
      detail:campaign.outposts.revealed.name + ' – expedice v Kampani.',
      action:() => switchTab('campaign') });
  }
  const galaxy = GameCore.galaxyStatus(state);
  if (galaxy.council.pending) items.push({ key:'council:' + galaxy.council.pending.id,
    category:'messages', tab:'home',
    text:'Galaktická rada hlasuje: ' + GameCore.COUNCIL_KINDS[galaxy.council.pending.kind] + '. Rozhodni na Domů.' });
  galaxy.requests.forEach(req => items.push({ key:'request:' + req.id,
    category:'messages', tab:'home', text:req.title + ' – rozhodni na Domů.' }));
  const season = GameCore.seasonStatus(state, Date.now());
  if (season.mode === 'ended') items.push({ key:'season-ended:' + season.number,
    category:'tasks', tab:'home', text:'Sezóna ' + season.number + ' skončila. Vyber si bonus odkazu na Domů.' });
  return items;
}
function processPendingNotifications(seedOnly) {
  if (!state) return;
  pendingNotificationItems().forEach(item => {
    if (seedOnly) GameCore.claimNotification(state, item.key, Date.now());
    else showGameNotification('Stellar Command', item.text, item.tab, item.key,
      item.category, item.critical);
  });
  if (seedOnly) saveGame();
}

async function loadGame() {
  let config = null;
  try {
    const response = await fetch('data.json', { cache: 'no-store' });
    if (response.ok) config = await response.json();
  } catch (error) { config = null; } // fallback: výchozí konfigurace v game-core
  gameConfig = config;
  let saved = null;
  try {
    const raw = localStorage.getItem(SAVE_KEY) || OLD_KEYS.map(k => localStorage.getItem(k)).find(Boolean);
    saved = raw ? JSON.parse(raw) : null;
  } catch (error) { saved = null; }
  state = GameCore.normalizeState(config, saved, Date.now());
  const events = GameCore.tick(state, Date.now());
  saveGame();
  initGame();
  processNotificationEvents(events, true);
  processPendingNotifications(true);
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
    if (!b.querySelector('svg')) b.prepend(svgIcon(b.dataset.tab, 'nav-icon'));
    b.addEventListener('click', () => switchTab(b.dataset.tab));
  });
  $('reset-button').addEventListener('click', resetGame);
  ui.tab = tabFromHash();
  if (window.history && window.history.replaceState)
    window.history.replaceState({ tab: ui.tab, scrollY: 0 }, '', '#' + ui.tab);
  renderAll();
  if (tickHandle) clearInterval(tickHandle);
  lastSignature = uiSignature();
  tickHandle = setInterval(() => {
    const events = GameCore.tick(state, Date.now());
    renderResources();
    updateLive();
    saveCounter++;
    if (saveCounter % 10 === 0) saveGame();
    /* Celou záložku překreslíme jen při skutečné změně struktury
       (událost, nová mise, změna vlastníka…), ne každých pár sekund.
       Odpočty a progress bary aktualizuje updateLive() cíleně. */
    const signature = uiSignature();
    processNotificationEvents(events, false);
    processPendingNotifications(false);
    if (events.length || signature !== lastSignature) {
      lastSignature = signature;
      if (events.length) notify(events[events.length - 1]);
      saveGame();
      renderTab(true);
    }
  }, 1000);
}
function resetGame() {
  if (!window.confirm('Opravdu chceš smazat uloženou pozici a začít znovu s výběrem rasy?')) return;
  localStorage.removeItem(SAVE_KEY);
  OLD_KEYS.forEach(k => localStorage.removeItem(k));
  location.reload();
}
const TAB_IDS = ['home', 'planets', 'buildings', 'army', 'research', 'heroes', 'ai', 'campaign'];
function tabFromHash() {
  const tab = (window.location.hash || '').replace('#', '');
  return TAB_IDS.includes(tab) ? tab : 'home';
}
function switchTab(tab, pushHistory) {
  if (ui.tab === tab && pushHistory !== false) { window.scrollTo(0, 0); return; }
  if (pushHistory !== false && window.history && window.history.pushState) {
    window.history.replaceState({ tab: ui.tab, scrollY: window.scrollY }, '', '#' + ui.tab);
    window.history.pushState({ tab: tab, scrollY: 0 }, '', '#' + tab);
  }
  ui.tab = tab; renderTab(); window.scrollTo(0, 0);
}
window.addEventListener('popstate', event => {
  const tab = event.state && TAB_IDS.includes(event.state.tab) ? event.state.tab : tabFromHash();
  ui.tab = tab;
  if (state) renderTab();
  window.scrollTo(0, event.state && event.state.scrollY ? event.state.scrollY : 0);
});
/* Podpis struktury obrazovky bez odpočtů a surovin – ty se mění každou sekundu
   a nesmí vyvolat překreslení celé stránky. */
function uiSignature() {
  if (!state) return '';
  return JSON.stringify([
    ui.tab, state.needsRaceChoice, state.raceId,
    state.planets.map(p => p.status + ':' + (p.ownerRaceId || '') + ':' + (p.scouted ? 1 : 0)).join(','),
    (state.missions || []).map(m => m.id + ':' + m.phase).join(','),
    state.pendingAttacks.map(a => a.raceId + ':' + a.planetId).join(','),
    state.anomalies.map(a => a.id).join(','),
    state.researchQueue.map(q => q.techId).join(','),
    GameCore.RESEARCH_KEYS.map(k => GameCore.researchLevel(state, k)).join(','),
    state.unitQueue.map(q => q.unit + 'x' + q.amount).join(','),
    GameCore.playerPlanets(state).map(p => p.buildQueue.map(q => q.building).join('+')).join(','),
    state.messages.length, state.messages.filter(m => m.status === 'pending').length,
    state.missionHistory ? state.missionHistory.length : 0,
    state.aiFactions.map(f => f.status + ':' + f.relation).join(','),
    Math.round(state.market.priceTrinium),
    state.heroes.map(h => h.id + ':' + h.level + ':' + h.assignment.type + ':' +
      Math.ceil((h.abilityCooldownSec || 0) / 60) + ':' + Math.ceil((h.injuredSec || 0) / 60) + ':' +
      Object.values(h.equipment || {}).join('/')).join(','),
    JSON.stringify([state.tasks, state.event && state.event.pending, state.stats,
      state.milestonesClaimed, state.achievementsClaimed, state.equipmentInventory,
      state.victory, state.difficulty, state.nextDifficulty, state.settings, state.ngPlus]),
    state.doctrine || '',
    JSON.stringify([state.exploration && state.exploration.discovered,
      state.governors && [state.governors.planets, state.governors.researchBranch,
        state.governors.reserveNaquadah, state.governors.reserveTrinium,
        state.governors.log && state.governors.log.length],
      state.challenge && state.challenge.seed, state.planets.length]),
    JSON.stringify([state.galaxy && state.galaxy.wars, state.galaxy && state.galaxy.blocs,
      state.galaxy && state.galaxy.council && state.galaxy.council.pending,
      state.galaxy && state.galaxy.requests,
      state.galaxy && state.galaxy.news && state.galaxy.news.slice(0, 3).map(n => n.id),
      state.season && [state.season.number, state.season.mode, state.season.claimedSubgoals,
        state.season.summary && state.season.summary.perkChosen]]),
    GameCore.scientistAllocation(state).military + '/' + GameCore.scientistAllocation(state).economy + '/' + GameCore.scientistAllocation(state).exploration,
    GameCore.PROJECT_KEYS.map(k => { const pr = GameCore.projectState(state, k); return pr.invested + ':' + pr.completions; }).join(','),
    state.planets.map(pl => (pl.labSpec || '') + ':' + (pl.spec || '') + ':' + GameCore.BUILDING_KEYS.map(k => pl.buildings[k] || 0).join('/')).join(','),
    Object.keys(state.reverseDiscounts || {}).sort().join(','),
    state.aiFactions.map(f => GameCore.aiResearchTotal(f)).join(','),
    state.rankingSnapshot ? state.rankingSnapshot.order.join(',') : '',
    (state.newRaces || []).map(r => r.id).join(','),
    state.pendingSecession ? state.pendingSecession.planetId : '',
    GameCore.UNIT_KEYS.map(k => GameCore.totalUnits(state, k)).join(','),
    state.fleets.map(f => GameCore.UNIT_KEYS.map(k => f.units[k]).join('/')).join(','),
    (() => { const cs = GameCore.campaignStatus(state); return [
      cs.stage, cs.atlantis.unlocked ? 1 : 0, cs.atlantis.expedition ? 1 : 0,
      cs.atlantis.zpm, Math.floor(cs.atlantis.shield / 10), cs.atlantis.drones,
      cs.atlantis.cullings.map(x => x.id + ':' + (x.evacuated ? 1 : 0)).join(','),
      cs.ascension.knowledge, cs.ascension.artifacts, cs.ascension.ascended ? 1 : 0,
      cs.ascension.priors.map(x => x.planetId).join(','),
      Object.keys(cs.ascension.faith).map(k => k + ':' + Math.floor(cs.ascension.faith[k] / 10)).join(','),
      cs.destiny.icarusBuilt ? 1 : 0, cs.destiny.icarusBuild ? 1 : 0,
      Math.floor(cs.destiny.icarusCharge / 50), cs.destiny.dialed ? 1 : 0,
      cs.destiny.jumps, cs.destiny.signal, cs.destiny.won ? 1 : 0,
      cs.pendingChoice ? cs.pendingChoice.id : ''
    ].join('|'); })()
  ]);
}
function renderTab(preserveScroll) {
  const scrollY = preserveScroll ? window.scrollY : 0;
  const active = document.activeElement;
  const focusLabel = preserveScroll && active && active.tagName === 'BUTTON' ? active.textContent : null;
  liveUpdaters = [];
  const picker = state.needsRaceChoice;
  $('race-picker').hidden = !picker;
  ['home', 'planets', 'buildings', 'army', 'research', 'heroes', 'ai', 'campaign'].forEach(t => {
    $('tab-' + t).hidden = picker || t !== ui.tab;
  });
  document.querySelectorAll('#bottom-nav button').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === ui.tab);
  });
  if (picker) { renderRacePicker(); return; }
  ({ home: renderHome, planets: renderPlanets, buildings: renderBuildings, army: renderArmy, research: renderResearch, heroes: renderHeroes, ai: renderAi, campaign: renderCampaign })[ui.tab]();
  lastSignature = uiSignature();
  if (preserveScroll) {
    window.scrollTo(0, scrollY);
    if (focusLabel) {
      const btn = Array.from(document.querySelectorAll('main button'))
        .find(b => b.textContent === focusLabel && !b.disabled);
      if (btn) btn.focus({ preventScroll: true });
    }
  }
}
function renderAll() { renderResources(); renderTab(true); }
function setText(id, value) {
  const el = $(id);
  if (el && el.textContent !== value) el.textContent = value;
}
function renderResources() {
  if (!state) return;
  setText('res-naquadah', fmt(state.resources.naquadah));
  setText('res-trinium', fmt(state.resources.trinium));
  setText('res-energy', fmt(state.resources.energy));
  setText('res-max-energy', fmt(GameCore.energyCapacity(state)));
  setText('res-morale', fmt(state.morale) + ' %');
  setText('res-fragments', fmt(state.techFragments));
  const race = GameCore.raceById(state.raceId);
  applyRaceAccent(race);
  setText('race-line', race ? 'Rasa: ' + race.name : 'Rasa zatím nezvolena');
  const prod = GameCore.productionPerMinute(state);
  setText('res-income', '+' + fmt1(prod.naquadah + GameCore.tradeRouteIncome(state) - GameCore.upkeepPerMinute(state)) + ' Naq/min');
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
  add(list, node('p', 'muted', 'Obtížnost nové hry (AI růst, agresivita, události a odměny):'));
  chips(list, Object.keys(GameCore.DIFFICULTIES).map(k => ({
    label: GameCore.DIFFICULTIES[k].name, value: k
  })), state.difficulty || 'normal', value => {
    GameCore.setDifficulty(state, value); saveGame(); renderTab(true);
  });
  GameCore.RACES.forEach(race => {
    const b = button('', () => {
      const result = GameCore.chooseRace(state, race.id);
      if (runAction(result, 'Vedeš rasu ' + race.name + '. Hodně štěstí, veliteli.')) switchTab('home');
    }, 'race-card');
    b.style.borderLeft = '6px solid ' + raceColor(race.id);
    add(b, node('strong', '', race.name));
    add(b, node('span', '', bonusText(race)));
    add(list, b);
  });
}


function rewardLabel(reward) {
  const parts = [];
  if (reward.naquadah) parts.push(fmt(reward.naquadah) + ' Naq');
  if (reward.trinium) parts.push(fmt(reward.trinium) + ' Tri');
  if (reward.fragments) parts.push(reward.fragments + ' fragmentů');
  return parts.join(', ');
}
function renderTasksHome(parent) {
  const c = card(parent, 'Úkoly a milníky');
  state.tasks.daily.concat([state.tasks.weekly]).forEach(task => {
    const line = add(c, node('div', 'task-line'));
    const body = add(line, node('div', 'task-body'));
    add(body, node('strong', '', task.name));
    add(body, node('span', 'muted', task.progress + ' / ' + task.target + ' · odměna ' + rewardLabel(task.reward)));
    const bar = add(body, node('div', 'progress'));
    add(bar, node('i', '')).style.width = Math.round(task.progress / task.target * 100) + '%';
    const btn = button(task.claimed ? 'Vyzvednuto' : 'Vyzvednout', () => {
      const r = GameCore.claimTask(state, task.id); runAction(r, r.ok ? r.text : '');
    }, 'task-claim');
    btn.disabled = task.claimed || task.progress < task.target;
    add(line, btn);
  });
  GameCore.milestoneStatus(state).filter(m => !m.claimed).slice(0, 4).forEach(m => {
    const line = add(c, node('div', 'task-line'));
    const body = add(line, node('div', 'task-body'));
    add(body, node('strong', '', 'Milník: ' + m.name));
    add(body, node('span', 'muted', fmt(m.value) + ' / ' + m.target + ' · odměna ' + rewardLabel(m.reward)));
    const btn = button('Vyzvednout', () => {
      const r = GameCore.claimMilestone(state, m.id); runAction(r, r.ok ? r.text : '');
    }, 'task-claim');
    btn.disabled = !m.done;
    add(line, btn);
  });
}
function renderEventHome(parent) {
  const pending = GameCore.pendingEvent(state);
  if (!pending) return;
  const c = card(parent, 'Událost: ' + pending.title);
  add(c, node('p', '', pending.text));
  liveText(c, 'muted', () => 'Rozhodni do ' + fmtTime(state.event.pending ? state.event.pending.expiresSec : 0) + ', jinak událost vyprší.');
  pending.options.forEach(opt => {
    add(c, button(opt.label + ' – ' + opt.desc, () => {
      const r = GameCore.chooseEvent(state, opt.id); runAction(r, r.ok ? r.text : '');
    }, 'primary'));
  });
}
function renderVictoryHome(parent) {
  if (!state.victory || !state.victory.achieved || state.victory.dismissed) return;
  const c = card(parent, '🏆 Vítězství impéria');
  add(c, node('p', '', 'Držíš aspoň polovinu planet a vedeš žebříček ras. Hra může pokračovat dál, nebo spusť New Game+ v Nastavení níže.'));
  add(c, button('Pokračovat ve hře', () => {
    GameCore.dismissVictory(state); saveGame(); renderAll(); notify('Hra pokračuje.');
  }, 'primary'));
}

/* ===== v35 Výzvy bez serveru: kódy se seedem a kontrolním součtem ===== */
function codeBox(parent, label, value) {
  add(parent, node('p', 'muted', label));
  const box = document.createElement('textarea');
  box.className = 'code-box'; box.readOnly = true; box.rows = 3; box.value = value;
  box.setAttribute('aria-label', label);
  add(parent, box);
  const btns = add(parent, node('div', 'btn-row'));
  add(btns, button('Kopírovat kód', () => {
    box.select();
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(value).then(
        () => notify('Kód zkopírován. Pošli ho druhému hráči.'),
        () => notify('Kód je označený, zkopíruj ho ručně.'));
    else notify('Kód je označený, zkopíruj ho ručně.');
  }));
  return box;
}
function renderChallengeHome(parent) {
  const status = GameCore.challengeStatus(state, Date.now());
  const c = card(parent, 'Výzvy bez serveru');
  if (status.challenge) {
    const race = GameCore.raceById(status.challenge.raceId);
    add(c, node('p', '', 'Hraješ výzvu: ' + (race ? race.name : '') + ', obtížnost ' +
      GameCore.DIFFICULTIES[status.challenge.difficulty].name + ', ' +
      GameCore.seasonTheme(status.challenge.themeId).name + ', seed mapy ' + status.challenge.seed + '.'));
  } else {
    add(c, node('p', 'muted', 'Pošli kód druhému hráči a hrajete stejnou mapu, rasu, obtížnost a sezónní téma. ' +
      'Bez serveru nejde ověřit podvádění – kódy jsou pro čestné srovnání.'));
  }
  codeBox(c, 'Kód výzvy (stejná mapa a podmínky):', status.code);
  codeBox(c, 'Tvůj výsledkový kód (skóre, hegemonie, planety, cíl):', status.resultCode);
  row(c, 'Tvé skóre teď', fmt(status.result.score) + ' · pořadí ' + status.result.rank + '/' +
    status.result.races + ' · hegemonie ' + fmt1(status.result.hegemony) + ' % · planet ' +
    status.result.planets + ' · cíl ' + status.result.progress + ' %');
  add(c, node('p', 'muted', 'Vložit kód výzvy od druhého hráče:'));
  const input = document.createElement('textarea');
  input.className = 'code-box'; input.rows = 3; input.value = ui.challengeCodeInput;
  input.placeholder = 'SGV1.…';
  input.setAttribute('aria-label', 'Kód výzvy');
  input.addEventListener('input', () => { ui.challengeCodeInput = input.value; });
  add(c, input);
  const btns = add(c, node('div', 'btn-row'));
  add(btns, button('Exportovat současnou hru před výzvou', () => {
    saveGame();
    const blob = new Blob([GameCore.exportSave(state)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'stellar-command-save.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    notify('Současná hra exportována. Teď můžeš bezpečně začít výzvu.');
  }));
  add(btns, button('Začít výzvu z kódu', () => {
    const parsed = GameCore.parseChallengeCode(ui.challengeCodeInput);
    if (!parsed.ok) { notify(parsed.reason); feedback(false); return; }
    const race = GameCore.raceById(parsed.challenge.raceId);
    if (!window.confirm('Začít výzvu? Rasa ' + race.name + ', obtížnost ' +
        GameCore.DIFFICULTIES[parsed.challenge.difficulty].name + ', ' +
        GameCore.seasonTheme(parsed.challenge.themeId).name +
        '. Současná pozice se nahradí novou hrou (nejdřív si ji případně exportuj tlačítkem vedle).')) return;
    const r = GameCore.startChallenge(gameConfig, ui.challengeCodeInput, Date.now(), state);
    if (!r.ok) { notify(r.reason); return; }
    state = r.state; ui.challengeCodeInput = ''; ui.comparedResult = null;
    saveGame(); renderAll(); notify(r.text); feedback(true);
  }, 'primary'));
  add(c, node('p', 'muted', 'Srovnat výsledkový kód druhého hráče:'));
  const rInput = document.createElement('textarea');
  rInput.className = 'code-box'; rInput.rows = 3; rInput.value = ui.resultCodeInput;
  rInput.placeholder = 'SGR1.…';
  rInput.setAttribute('aria-label', 'Výsledkový kód');
  rInput.addEventListener('input', () => { ui.resultCodeInput = rInput.value; });
  add(c, rInput);
  add(c, button('Srovnat výsledek', () => {
    const parsed = GameCore.parseResultCode(ui.resultCodeInput);
    if (!parsed.ok) { notify(parsed.reason); feedback(false); return; }
    ui.comparedResult = parsed.result; renderAll();
  }, 'primary'));
  if (ui.comparedResult) {
    const other = ui.comparedResult;
    const race = GameCore.raceById(other.raceId);
    const sameSeed = other.seed === status.result.seed;
    row(c, 'Druhý hráč', (race ? race.name : '') + ' · skóre ' + fmt(other.score) +
      ' · pořadí ' + other.rank + '/' + other.races + ' · hegemonie ' + fmt1(other.hegemony) +
      ' % · planet ' + other.planets + ' · cíl ' + other.progress + ' %' +
      (other.goalDone ? ' ✓' : ''));
    add(c, node('p', sameSeed ? 'muted' : 'locked-text', sameSeed
      ? (status.result.score >= other.score ? 'Vedeš o ' + fmt(status.result.score - other.score) + ' bodů.'
        : 'Prohráváš o ' + fmt(other.score - status.result.score) + ' bodů.')
      : '⚠ Výsledek je z jiného seedu mapy, srovnání není fér.'));
  }
}
function renderSettingsHome(parent) {
  const c = card(parent, 'Nastavení');
  row(c, 'Obtížnost', GameCore.DIFFICULTIES[state.difficulty].name);
  add(c, node('p', 'muted', 'Obtížnost pro další hru / New Game+:'));
  chips(c, Object.keys(GameCore.DIFFICULTIES).map(k => ({
    label: GameCore.DIFFICULTIES[k].name, value: k
  })), state.nextDifficulty || state.difficulty, value => {
    const r = GameCore.setDifficulty(state, value, true); runAction(r, r.ok ? r.text : '');
  });
  const toggles = add(c, node('div', 'btn-row'));
  add(toggles, button('Zvuk: ' + (state.settings.sound ? 'zapnutý' : 'vypnutý'), () => {
    GameCore.setSetting(state, 'sound', !state.settings.sound); saveGame(); renderAll();
  }));
  add(toggles, button('Vibrace: ' + (state.settings.vibration ? 'zapnuté' : 'vypnuté'), () => {
    GameCore.setSetting(state, 'vibration', !state.settings.vibration); saveGame(); renderAll();
  }));
  add(c, node('h3', '', 'Notifikace'));
  const perm = notificationPermission();
  row(c, 'Oprávnění', perm === 'granted' ? 'povoleno' : perm === 'denied'
    ? 'zakázáno v prohlížeči' : perm === 'unsupported' ? 'nepodporováno' : 'zatím nepovoleno');
  const notifBtns = add(c, node('div', 'btn-row'));
  if (perm === 'default') add(notifBtns, button('Povolit notifikace', () => {
    Notification.requestPermission().then(result => {
      notify(result === 'granted' ? 'Notifikace povoleny.' :
        'Notifikace nebyly povoleny. Můžeš je povolit v nastavení prohlížeče.');
      renderAll();
    }).catch(() => notify('Povolení notifikací se nezdařilo.'));
  }, 'primary'));
  add(notifBtns, button('Testovací notifikace', () => {
    if (notificationPermission() !== 'granted') {
      notify('Nejdřív povol notifikace tlačítkem výše nebo v nastavení prohlížeče.'); return;
    }
    showGameNotification('Stellar Command', 'Testovací notifikace – velitelství tě slyší.',
      'home', null, null, false, true)
      .then(ok => notify(ok ? 'Testovací notifikace odeslána.' : 'Notifikaci se nepodařilo zobrazit.'));
  }));
  Object.keys(GameCore.NOTIFICATION_CATEGORIES).forEach(key => {
    const enabled = state.settings.notifications[key];
    const line = add(c, node('div', 'row'));
    add(line, node('span', '', GameCore.NOTIFICATION_CATEGORIES[key]));
    add(line, button(enabled ? 'Zapnuto' : 'Vypnuto', () => {
      GameCore.setNotificationSetting(state, key, !enabled); saveGame(); renderAll();
    }));
  });
  const quiet = state.settings.notifications;
  const quietLine = add(c, node('div', 'row'));
  add(quietLine, node('span', '', 'Tichý režim v noci'));
  add(quietLine, button(quiet.quietEnabled ? 'Zapnuto' : 'Vypnuto', () => {
    GameCore.setNotificationSetting(state, 'quietEnabled', !quiet.quietEnabled);
    saveGame(); renderAll();
  }));
  if (quiet.quietEnabled) {
    add(c, node('p', 'muted', 'Ticho od hodiny:'));
    chips(c, [21, 22, 23, 0].map(h => ({ label: h + ':00', value: h })), quiet.quietStart,
      h => { GameCore.setNotificationSetting(state, 'quietStart', h); saveGame(); renderAll(); });
    add(c, node('p', 'muted', 'Ticho do hodiny:'));
    chips(c, [5, 6, 7, 8].map(h => ({ label: h + ':00', value: h })), quiet.quietEnd,
      h => { GameCore.setNotificationSetting(state, 'quietEnd', h); saveGame(); renderAll(); });
    const critLine = add(c, node('div', 'row'));
    add(critLine, node('span', '', 'Kritické útoky i v noci'));
    add(critLine, button(quiet.criticalAttacks ? 'Zapnuto' : 'Vypnuto', () => {
      GameCore.setNotificationSetting(state, 'criticalAttacks', !quiet.criticalAttacks);
      saveGame(); renderAll();
    }));
  }
  add(c, node('p', 'muted', 'Bez serveru na GitHub Pages není push při úplně zavřené hře. ' +
    'Notifikace chodí, když nainstalovaná hra běží na pozadí, a po znovuotevření přijde souhrn.'));
  add(c, node('p', 'muted', 'Přenos uložené hry (např. z Renderu na GitHub Pages): exportuj soubor a na nové adrese ho importuj. Import přepíše současnou pozici až po ověření souboru.'));
  const saveRow = add(c, node('div', 'btn-row'));
  add(saveRow, button('Exportovat uloženou hru', () => {
    saveGame();
    const blob = new Blob([GameCore.exportSave(state)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'stellar-command-save.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    notify('Uložená hra byla exportována do souboru stellar-command-save.json.');
  }));
  const fileInput = document.createElement('input');
  fileInput.type = 'file'; fileInput.accept = 'application/json,.json'; fileInput.hidden = true;
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    file.text().then(text => {
      const r = GameCore.importSave(gameConfig, text, Date.now());
      if (!r.ok) { notify(r.reason); return; }
      if (!window.confirm('Importovat uloženou pozici? Současná pozice na této adrese se přepíše.')) return;
      state = r.state; saveGame(); renderAll(); notify(r.text); feedback(true);
    }).catch(() => notify('Soubor se nepodařilo přečíst. Uložená hra zůstala beze změny.'));
    fileInput.value = '';
  });
  add(c, fileInput);
  add(saveRow, button('Importovat uloženou hru', () => fileInput.click()));
  add(c, node('p', 'muted', 'PWA: v prohlížeči zvol „Přidat na plochu / Nainstalovat aplikaci“. Po prvním načtení hra funguje i offline.'));
  if (state.victory.achieved || GameCore.campaignStatus(state).destiny.won) {
    add(c, button('New Game+ (úspěchy zůstanou)', () => {
      if (!window.confirm('Spustit New Game+? Současná pozice se nahradí novou hrou, úspěchy a nastavení zůstanou.')) return;
      const r = GameCore.newGamePlus(state, null, Date.now());
      if (!r.ok) { notify(r.reason); return; }
      state = r.state; saveGame(); renderAll(); notify(r.text); feedback(true);
    }, 'primary'));
  }
}
/* ===== v34 Živá galaxie + Sezóny: rozhodnutí na Domů, historie v AI ===== */
function renderSeasonHome(parent) {
  const status = GameCore.seasonStatus(state, Date.now());
  const c = card(parent, 'Sezóna ' + status.number + ' · ' + status.theme.name);
  if (status.mode === 'free') {
    add(c, node('p', 'muted', 'Hraješ volně bez sezóny. Odkaz: ' + status.legacyTotal +
      ' úrovní bonusů, ' + status.legacy.points + ' bodů.'));
    add(c, button('Začít novou sezónu (nový start, odkaz zůstane)', () => {
      if (!window.confirm('Nová sezóna znamená nový start s výběrem rasy. Odkaz, úspěchy a nastavení zůstanou, současná pozice se nahradí. Pokračovat?')) return;
      const r = GameCore.startNextSeason(state, gameConfig, Date.now());
      if (r.ok) { state = r.state; saveGame(); renderAll(); notify(r.text); }
    }, 'primary'));
    return;
  }
  if (status.mode === 'ended' && status.summary) {
    const sum = status.summary;
    add(c, node('p', '', (sum.goalDone ? '✓ Hlavní cíl splněn' : 'Hlavní cíl na ' + sum.progress + ' %') +
      ' · pořadí ' + sum.rank + ' z ' + sum.races + ' · dílčí cíle ' + sum.subgoalsDone +
      ' · +' + sum.points + ' bodů odkazu.'));
    if (!sum.perkChosen) {
      add(c, node('p', 'muted', 'Vyber si trvalý bonus odkazu (strop celkem 6 úrovní):'));
      const btns = add(c, node('div', 'btn-row'));
      sum.offeredPerks.forEach(perkId => {
        const def = GameCore.LEGACY_PERKS[perkId];
        add(btns, button(def.name + ' – ' + def.desc, () => {
          const r = GameCore.chooseLegacyPerk(state, perkId);
          runAction(r, r.ok ? r.text : '');
        }, 'primary'));
      });
    }
    const btns = add(c, node('div', 'btn-row'));
    add(btns, button('Nová sezóna (nový start, odkaz zůstane)', () => {
      if (!window.confirm('Nová sezóna znamená nový start s výběrem rasy. Odkaz, úspěchy a nastavení zůstanou, současná pozice se nahradí. Pokračovat?')) return;
      const r = GameCore.startNextSeason(state, gameConfig, Date.now());
      if (r.ok) { state = r.state; saveGame(); renderAll(); notify(r.text); }
    }, 'primary'));
    add(btns, button('Pokračovat volně', () => {
      const r = GameCore.continueFreePlay(state);
      runAction(r, r.ok ? r.text : '');
    }));
    return;
  }
  row(c, 'Den', status.day + ' / ' + status.days + ' · konec za ' +
    Math.max(0, Math.ceil(status.remainingMs / 86400000)) + ' dní');
  row(c, 'Hlavní cíl: ' + status.goalLabel, fmt(status.value) + ' / ' + fmt(status.target) +
    (status.goalDone ? ' ✓' : ''));
  liveProgress(c, () => GameCore.seasonStatus(state, Date.now()).progress);
  add(c, node('p', 'muted', 'Pravidlo sezóny: ' + status.theme.rule +
    ' Cíl je dosažitelný i při hraní po částech, offline čas se počítá.'));
  status.subgoals.forEach(sub => {
    const line = add(c, node('div', 'task-line'));
    const body = add(line, node('div', 'task-body'));
    add(body, node('strong', '', (sub.claimed ? '✓ ' : '') + sub.name));
    add(body, node('span', 'muted', fmt(Math.min(sub.value, sub.target)) + ' / ' + sub.target +
      ' · odměna ' + rewardLabel(sub.reward)));
    const btn = button(sub.claimed ? 'Vyzvednuto' : 'Vyzvednout', () => {
      const r = GameCore.claimSeasonSubgoal(state, sub.id);
      runAction(r, r.ok ? r.text : '');
    }, 'task-claim');
    btn.disabled = sub.claimed || !sub.done;
    add(line, btn);
  });
  if (status.legacyTotal)
    add(c, node('p', 'muted', 'Odkaz z minulých sezón: ' + status.legacyTotal + ' úrovní bonusů.'));
}
function galaxyDecisionButtons(parent) {
  const galaxy = GameCore.galaxyStatus(state);
  const pending = galaxy.council.pending;
  if (pending) {
    const target = GameCore.raceById(pending.targetRaceId);
    add(parent, node('p', '', '🏛 Rada hlasuje: ' + GameCore.COUNCIL_KINDS[pending.kind] +
      ' (' + (target ? target.name : '') + '). ' + pending.effect +
      ' Předběžně ' + pending.aiYes + ' pro, ' + pending.aiNo + ' proti, tvůj hlas má váhu 2.'));
    liveText(parent, 'muted', () => {
      const p = GameCore.galaxyStatus(state).council.pending;
      return p ? 'Rozhodni do ' + fmtTime(p.expiresSec) + ', jinak rada rozhodne bez tebe.' : '';
    });
    const btns = add(parent, node('div', 'btn-row'));
    add(btns, button('Hlasovat pro', () => {
      const r = GameCore.voteCouncil(state, 'yes'); runAction(r, r.ok ? r.text : '');
    }, 'primary'));
    add(btns, button('Hlasovat proti', () => {
      const r = GameCore.voteCouncil(state, 'no'); runAction(r, r.ok ? r.text : '');
    }));
  }
  galaxy.requests.forEach(req => {
    add(parent, node('p', '', '✉ ' + req.title + ': ' + req.text));
    liveText(parent, 'muted', () => {
      const r = GameCore.galaxyStatus(state).requests.find(x => x.id === req.id);
      return r ? 'Rozhodni do ' + fmtTime(r.expiresSec) + '.' : '';
    });
    const btns = add(parent, node('div', 'btn-row'));
    add(btns, button('Poslat suroviny (400 Naq / 200 Tri)', () => {
      const r = GameCore.answerRequest(state, req.id, 'resources');
      runAction(r, r.ok ? r.text : '');
    }, 'primary'));
    add(btns, button('Poslat flotilu', () => {
      const r = GameCore.answerRequest(state, req.id, 'fleet');
      runAction(r, r.ok ? r.text : '');
    }));
    add(btns, button('Odmítnout', () => {
      const r = GameCore.answerRequest(state, req.id, 'refuse');
      runAction(r, r.ok ? r.text : '');
    }));
  });
  return galaxy;
}
function renderGalaxyHome(parent) {
  const galaxy = GameCore.galaxyStatus(state);
  const c = card(parent, 'Zprávy z galaxie');
  if (galaxy.wars.length)
    galaxy.wars.forEach(war => {
      const a = GameCore.raceById(war.a), b = GameCore.raceById(war.b);
      const front = state.planets.find(p => p.id === war.frontPlanetId);
      row(c, '⚔ ' + (a ? a.name : war.a) + ' × ' + (b ? b.name : war.b),
        war.scoreA + ' : ' + war.scoreB + (front ? ' · fronta ' + front.name : ''));
    });
  galaxyDecisionButtons(c);
  const shown = galaxy.topNews.filter(n => !n.needsDecision).slice(0, 3);
  if (!shown.length && !galaxy.wars.length && !galaxy.decisions.length)
    add(c, node('p', 'muted', 'V galaxii je zatím klid. AI rasy ale jednají dál.'));
  shown.forEach(n => {
    const line = button('', () => {
      if (n.planetId) { ui.planetFilter = 'ai'; ui.selectedPlanetId = n.planetId; switchTab('planets'); }
      else if (n.raceId) { ui.aiTab = 'races'; ui.expandedRaceId = n.raceId; switchTab('ai'); }
      else { ui.aiTab = 'galaxy'; switchTab('ai'); }
    }, 'attention-line');
    const text = add(line, node('span', 'attention-text'));
    add(text, node('strong', '', n.title));
    add(text, node('span', 'muted', n.text));
    add(line, node('span', 'attention-chevron', '›'));
    add(c, line);
  });
  add(c, button('Celá galaxie: války, bloky a rada', () => {
    ui.aiTab = 'galaxy'; switchTab('ai');
  }, 'primary'));
}
function renderGalaxy(c) {
  const galaxy = GameCore.galaxyStatus(state);
  const head = card(c, 'Živá galaxie');
  add(head, node('p', 'muted', 'AI rasy válčí, spojují se do bloků a rada hlasuje. ' +
    'Rozhodnutí mají následky pro vztahy, fronty i tvou obranu.'));
  galaxyDecisionButtons(head);
  add(head, node('h4', 'ai-attention-title', 'Války AI ras'));
  if (!galaxy.wars.length) add(head, node('p', 'muted', 'Právě žádná válka neběží.'));
  galaxy.wars.forEach(war => {
    const a = GameCore.raceById(war.a), b = GameCore.raceById(war.b);
    const front = state.planets.find(p => p.id === war.frontPlanetId);
    row(head, (a ? a.name : war.a) + ' × ' + (b ? b.name : war.b),
      war.scoreA + ' : ' + war.scoreB);
    add(head, node('p', 'muted', 'Fronta: ' + (front ? front.name : '—') +
      ' · ztráty ' + fmt(war.lossesA) + ' / ' + fmt(war.lossesB) +
      ' · trvá ' + fmtTime(war.ageSec)));
  });
  add(head, node('h4', 'ai-attention-title', 'Mocenské bloky'));
  if (!galaxy.blocs.length) add(head, node('p', 'muted', 'Zatím žádný blok. Vznikají z aliancí mírumilovných ras.'));
  galaxy.blocs.forEach(bloc => {
    const mine = bloc.members.includes(state.raceId);
    row(head, bloc.name + (mine ? ' (jsi členem)' : ''),
      bloc.members.map(id => id === state.raceId ? 'ty' :
        ((GameCore.raceById(id) || {}).name || id)).join(', '));
    add(head, node('p', 'muted', 'Členové: obrana +5 % za spojence (max +15 %), obchodní trasy +5 % za spojence, AI na tebe útočí méně.'));
    if (mine) add(head, button('Opustit blok', () => {
      const r = GameCore.leaveBloc(state); runAction(r, r.ok ? r.text : '');
    }));
    else add(head, button('Přidat se k bloku', () => {
      const r = GameCore.joinBloc(state, bloc.id); runAction(r, r.ok ? r.text : '');
    }, 'primary'));
  });
  if (galaxy.council.history.length) {
    add(head, node('h4', 'ai-attention-title', 'Rozhodnutí rady'));
    galaxy.council.history.slice(0, 6).forEach(h =>
      add(head, node('p', 'muted', h.title + ': ' + h.text)));
  }
  add(head, node('h4', 'ai-attention-title', 'Historie zpráv z galaxie'));
  if (!galaxy.news.length) add(head, node('p', 'muted', 'Zatím žádné zprávy.'));
  galaxy.news.slice(0, 20).forEach(n => {
    const line = button('', () => {
      if (n.planetId) { ui.planetFilter = 'ai'; ui.selectedPlanetId = n.planetId; switchTab('planets'); }
      else if (n.raceId) { ui.aiTab = 'races'; ui.expandedRaceId = n.raceId; switchTab('ai'); }
    }, 'attention-line');
    const text = add(line, node('span', 'attention-text'));
    add(text, node('strong', '', (n.needsDecision ? '⚠ ' : '') + n.title));
    add(text, node('span', 'muted', n.text));
    add(line, node('span', 'attention-chevron', '›'));
    add(head, line);
  });
}
function renderHome() {
  const c = $('home-content');
  c.replaceChildren();
  const race = GameCore.raceById(state.raceId);
  const prod = GameCore.productionPerMinute(state);
  renderVictoryHome(c);
  renderSeasonHome(c);
  renderGalaxyHome(c);
  renderEventHome(c);
  const main = card(c, 'Stav impéria');
  const rankingTop = GameCore.raceRanking(state, 'score');
  row(main, 'Hegemonie', GameCore.hegemonyPercent(state) + ' % planet');
  row(main, 'Pořadí v žebříčku', rankingTop.playerRank + ' z ' + rankingTop.total +
    (rankingTop.leader ? ' · vede ' + rankingTop.leader.name : ''));
  row(main, 'Obtížnost', GameCore.DIFFICULTIES[state.difficulty].name +
    (state.ngPlus ? ' · New Game+ ' + state.ngPlus : ''));
  row(main, 'Rasa', race ? race.name : '—');
  row(main, 'Tvé planety', GameCore.playerPlanets(state).length + ' z ' + state.planets.length);
  row(main, 'Produkce Naquadahu', '+' + fmt1(prod.naquadah) + ' / min');
  row(main, 'Produkce Trinia', '+' + fmt1(prod.trinium) + ' / min');
  row(main, 'Žold armády', '−' + fmt1(GameCore.upkeepPerMinute(state)) + ' Naq / min');
  row(main, 'Morálka', fmt(state.morale) + ' %');
  const storage = GameCore.storageStatus(state);
  row(main, 'Sklad Naq / Tri', fmt(storage.naquadah.amount) + ' / ' + fmt(storage.naquadah.capacity) +
    ' · ' + fmt(storage.trinium.amount) + ' / ' + fmt(storage.trinium.capacity));
  if (storage.warning)
    add(main, node('p', 'locked-text', '⚠ Sklad je téměř plný – další produkce propadne. Postav sklad ve Stavbách.'));
  GameCore.playerPlanets(state).forEach(pl => {
    const e = GameCore.planetEnergy(pl);
    if (e.deficit) add(main, node('p', 'locked-text', '⚠ Energie na planetě ' + pl.name +
      ': dodávka ' + e.supply + ' / spotřeba ' + e.use + ' – produkce planety je snížená.'));
  });
  if (state.pendingAttacks.length) {
    state.pendingAttacks.forEach(atk => {
      const planet = state.planets.find(p => p.id === atk.planetId);
      const aiRace = GameCore.raceById(atk.raceId);
      liveText(main, '', () => '⚠ Radar: ' + (aiRace ? aiRace.name : 'AI') + ' míří na planetu ' +
        (planet ? planet.name : '?') + ' (' +
        (GameCore.radarPowerKnown(state) ? 'síla ~' + atk.power : 'síla neznámá, senzory lvl 2 ji odhalí') +
        '), přílet za ' + fmtTime(atk.remainingSec) +
        '. Tvá obrana: ' + fmt(GameCore.defensePower(state, planet)) + '.');
    });
    add(main, button('Poslat posilu / mise', () => { ui.armyTab = 'missions'; switchTab('army'); }, 'primary'));
  }
  renderTasksHome(c);
  if (state.pendingSecession) {
    const planet = state.planets.find(pl => pl.id === state.pendingSecession.planetId);
    const warn = card(c, '⚠ Hrozí odtržení kolonie');
    liveText(warn, '', () => 'Kolonie ' + (planet ? planet.name : '?') +
      ' vyhlásí nezávislost za ' + fmtTime(state.pendingSecession.remainingSec) +
      ' (' + state.pendingSecession.reason + '). Zasáhni, nebo vznikne nová rasa.');
    const btns = add(warn, node('div', 'btn-row'));
    add(btns, button('Autonomie a investice (400 Naq / 250 Tri)', () => {
      const r = GameCore.interveneSecession(state, 'autonomy');
      runAction(r, r.ok ? r.text : '');
    }, 'primary'));
    add(btns, button('Poslat posádku (30 energie)', () => {
      const r = GameCore.interveneSecession(state, 'garrison');
      runAction(r, r.ok ? r.text : '');
    }));
  }
  if (state.newRaces && state.newRaces.length) {
    const nr = card(c, 'Nové rasy');
    state.newRaces.forEach(r => {
      const faction = state.aiFactions.find(f => f.raceId === r.id);
      row(nr, r.name, r.originLabel + ' · domov ' + r.home +
        (faction ? ' · ' + GameCore.DIPLOMACY_STATES[faction.status] + ', vztah ' + faction.relation : ''));
    });
    add(nr, button('Rasy a žebříček', () => { ui.aiTab = 'races'; ui.expandedRaceId = state.newRaces[0] ? state.newRaces[0].id : null; switchTab('ai'); }, 'primary'));
  }
  renderCampaignHome(c);
  if (state.missions && state.missions.length) {
    const missionCard = card(c, 'Aktivní mise');
    state.missions.forEach(m => renderMissionLine(missionCard, m, false));
    add(missionCard, button('Spravovat mise a expedice', () => { ui.armyTab = 'missions'; switchTab('army'); }, 'primary'));
  }
  const heroCard = card(c, 'Aktivní hrdinové');
  const actives = GameCore.activeHeroes(state);
  if (!actives.length) add(heroCard, node('p', 'muted', 'Žádný hrdina není přiřazen. Přiřaď je v záložce Hrdinové.'));
  actives.forEach(h => add(heroCard, heroLine(h)));
  add(heroCard, button('Spravovat hrdiny', () => switchTab('heroes'), 'primary'));
  const researchCard = card(c, 'Výzkum');
  row(researchCard, 'Věda', fmt1(GameCore.sciencePerMinute(state)) + ' / min');
  row(researchCard, 'Doktrína', state.doctrine ? GameCore.DOCTRINES[state.doctrine].name : 'nezvolena – první volba zdarma ve Výzkumu');
  row(researchCard, 'Vědci', GameCore.scientistAssigned(state) + ' / ' + GameCore.scientistTotal(state) +
    ' přiřazeno' + (GameCore.scientistFree(state) ? ' (' + GameCore.scientistFree(state) + ' volných)' : ''));
  if (state.researchQueue && state.researchQueue.length) {
    const active = state.researchQueue[0];
    const def = GameCore.TECH_BY_ID[active.techId];
    liveText(researchCard, '', () => 'Probíhá: ' + (def ? def.name : active.techId) +
      ' – zbývá ' + fmtTime(active.remainingSec) +
      (state.researchQueue.length > 1 ? ' · ve frontě ' + (state.researchQueue.length - 1) : ''));
    liveProgress(researchCard, () => 1 - active.remainingSec / Math.max(1, active.totalSec));
  } else add(researchCard, node('p', 'muted', 'Žádný výzkum neběží. Vyber technologii ve stromu.'));
  add(researchCard, button('Otevřít strom výzkumu', () => switchTab('research'), 'primary'));
  const routes = GameCore.tradeRoutes(state);
  if (routes.length) {
    const routeCard = card(c, 'Obchodní trasy');
    routes.forEach(r => {
      const rr = GameCore.raceById(r.raceId);
      row(routeCard, rr ? rr.name : r.raceId, '+' + fmt(r.incomePerMinute) + ' Naq/min');
    });
    row(routeCard, 'Celkem', '+' + fmt(GameCore.tradeRouteIncome(state)) + ' Naq/min');
  }
  const heg = card(c, 'Hegemonie galaxií');
  const data = GameCore.hegemony(state);
  Object.keys(data).forEach(galaxy => {
    const h = data[galaxy];
    row(heg, galaxy, 'ty ' + h.player + ' · AI ' + h.ai + ' · volné ' + h.neutral + ' (z ' + h.total + ')');
  });
  const ranking = GameCore.raceRanking(state, 'score');
  const rankCard = card(c, 'Žebříček ras');
  row(rankCard, 'Tvoje pořadí', ranking.playerRank + ' z ' + ranking.total);
  row(rankCard, 'Vede', ranking.leader ? ranking.leader.name + ' (' + fmt(ranking.leader.score) + ' bodů)' : '—');
  add(rankCard, button('Otevřít žebříček', () => { ui.aiTab = 'ranking'; switchTab('ai'); }, 'primary'));
  const anomalies = card(c, 'Anomálie a expedice');
  add(anomalies, node('p', 'muted', 'Vyšli lodě na expedici: kořist, fragmenty, výzkum, ale i piráti a pasti.'));
  state.anomalies.forEach(a => {
    liveText(anomalies, '', () => a.name + ' (' + a.galaxy + ', riziko ' + GameCore.RISK_LABEL[a.risk] +
      ', kořist: ' + a.lootHint + ') – zmizí za ' + fmtTime(a.expiresInSec) + '. ' + a.desc);
  });
  add(anomalies, button('Vyslat expedici', () => { ui.armyTab = 'missions'; switchTab('army'); }, 'primary'));
  const queues = card(c, 'Fronty a další krok');
  const buildQueues = GameCore.allBuildQueues(state);
  if (!buildQueues.length && !state.researchQueue.length && !state.unitQueue.length)
    add(queues, node('p', 'muted', 'Žádná fronta neběží. Další krok: postav budovu, spusť výzkum nebo vyšli expedici.'));
  buildQueues.slice(0, 5).forEach(q => {
    liveText(queues, '', () => 'Stavba: ' + q.planetName + ' – ' + q.buildingName + ', zbývá ' + fmtTime(q.remainingSec));
  });
  if (state.researchQueue.length) {
    const active = state.researchQueue[0];
    liveText(queues, '', () => 'Výzkum: ' + (GameCore.TECH_BY_ID[active.techId] || {}).name + ', zbývá ' + fmtTime(active.remainingSec));
  }
  if (state.unitQueue.length) {
    const active = state.unitQueue[0];
    liveText(queues, '', () => 'Výroba: ' + active.amount + '× ' + GameCore.unitName(state, active.unit) + ', zbývá ' + fmtTime(active.remainingSec));
  }
  renderStatsHome(c);
  renderChallengeHome(c);
  renderSettingsHome(c);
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

/* ===== v26 kampaň: Atlantis / Povznesení a Ori / Destiny ===== */
function campaignWarnings(parent) {
  const camp = GameCore.campaignStatus(state);
  camp.atlantis.cullings.forEach(culling => {
    const planet = state.planets.find(p => p.id === culling.planetId);
    liveText(parent, '', () => '⚠ Sklizeň Wraithů míří na planetu ' + (planet ? planet.name : '?') +
      ' (síla ~' + culling.power + '), přílet za ' + fmtTime(culling.remainingSec) +
      '. Tvá obrana: ' + fmt(GameCore.defensePower(state, planet)) +
      (culling.evacuated ? '. Obyvatelstvo evakuováno.' : '. Evakuuj v Kampani, nebo posil obranu.'));
  });
  camp.ascension.priors.forEach(prior => {
    const planet = state.planets.find(p => p.id === prior.planetId);
    liveText(parent, '', () => '⚠ Převor Ori na planetě ' + (planet ? planet.name : '?') +
      ' šíří víru (' + fmt(state.campaign.ascension.faith[prior.planetId] || 0) +
      ' %). Při 100 % se planeta přidá k Ori – zasáhni v Kampani.');
  });
  if (camp.replicators.incoming) {
    const target = camp.replicators.target;
    liveText(parent, '', () => '⚠ Replikátorská loď (síla ~' +
      state.campaign.replicators.incoming.power + ') míří na planetu ' +
      (target ? target.name : '?') + ', přílet za ' +
      fmtTime(state.campaign.replicators.incoming.remainingSec) +
      '. Společná obrana: ' + fmt(GameCore.jointDefense(state, target).total) +
      '. Braň v Kampani, díly Dakary ' + camp.replicators.parts + ' / ' +
      camp.replicators.partsNeeded + '.');
  } else if (camp.replicators.active) {
    add(parent, node('p', '', '⚠ Replikátoři vlna ' + camp.replicators.wave +
      ': průměrná nákaza ' + camp.replicators.infectionTotal + ' %, díly Dakary ' +
      camp.replicators.parts + ' / ' + camp.replicators.partsNeeded + ' – řeš v Kampani.'));
  }
  if (camp.outposts.revealed)
    add(parent, node('p', '', '✦ ' + camp.outposts.revealed.name + ' odhalena (' +
      camp.outposts.revealed.galaxy + ', let od domovské ' +
      fmtTime(camp.outposts.revealed.info ? camp.outposts.revealed.info.travelSec : 0) +
      ') – expedice v Kampani.'));
  if (camp.pendingChoice)
    add(parent, node('p', '', 'Rozhodnutí čeká: ' + camp.pendingChoice.title + ' – rozhodni v Kampani.'));
  return camp;
}
function renderCampaignHome(parent) {
  const camp = campaignWarnings(parent);
  const c = card(parent, 'Kampaň');
  row(c, 'I. Atlantis', camp.atlantis.unlocked
    ? 'ZPM ' + camp.atlantis.zpm + ' · štít ' + camp.atlantis.shield + ' % · drony ' + camp.atlantis.drones
    : camp.atlantis.expedition ? 'expedice letí' : 'zatím nezískána');
  row(c, 'II. Povznesení a Ori', camp.ascension.unlocked
    ? 'poznání ' + camp.ascension.knowledge + ' %' + (camp.ascension.ascended ? ' · povzneseno' : '') +
      ' · artefakty ' + camp.ascension.artifacts
    : 'odemkne se po Atlantis');
  row(c, 'III. Destiny', camp.destiny.won ? 'signál rozluštěn – vítězství!'
    : camp.destiny.dialed ? 'signál ' + camp.destiny.signal + ' % · skoky ' + camp.destiny.jumps
    : camp.destiny.icarusBuilt ? 'Icarus stojí, náboj ' + camp.destiny.icarusCharge + '/' + camp.destiny.chargeNeeded
    : 'zatím zamčeno');
  row(c, 'IV. Replikátoři', camp.replicators.active
    ? 'vlna ' + camp.replicators.wave + ' · nákaza ' + camp.replicators.infectionTotal +
      ' % · díly Dakary ' + camp.replicators.parts + '/' + camp.replicators.partsNeeded
    : camp.replicators.wavesCleared ? 'vlny odraženy: ' + camp.replicators.wavesCleared
    : camp.replicators.unlocked ? 'probudí se po Atlantis' : 'odemkne se po Atlantis');
  row(c, 'V. Základny Antiků', camp.outposts.revealed
    ? 'odhalena: ' + camp.outposts.revealed.name
    : 'stopy ' + camp.outposts.clues + '/4 · obsazeno základen: ' + camp.outposts.completed);
  add(c, node('p', 'muted', 'Další krok: ' +
    (camp.replicators.active ? camp.replicators.next
      : camp.outposts.revealed ? camp.outposts.next
      : !camp.atlantis.unlocked ? camp.atlantis.next
      : !camp.destiny.dialed && camp.destiny.unlocked ? camp.destiny.next
      : camp.ascension.next)));
  add(c, button('Otevřít kampaň', () => switchTab('campaign'), 'primary'));
}
function renderCampaign() {
  const c = $('campaign-content');
  c.replaceChildren();
  const camp = GameCore.campaignStatus(state);
  const head = card(c, 'Kampaň – pět etap');
  add(head, node('p', 'muted',
    'I. Atlantis a Wraithové → II. Povznesení a Ori → III. Destiny → ' +
    'IV. Replikátoři a zbraň Dakary → V. Základny Antiků.'));
  row(head, 'Aktuální etapa', camp.replicators.active ? 'IV. Replikátoři, vlna ' + camp.replicators.wave
    : camp.destiny.won ? 'vítězství, hra pokračuje' : 'etapa ' + camp.stage + ' ze 5');
  campaignWarnings(head);
  if (camp.pendingChoice) {
    const choice = card(c, 'Rozhodnutí: ' + camp.pendingChoice.title);
    add(choice, node('p', '', camp.pendingChoice.text));
    camp.pendingChoice.options.forEach(opt => {
      add(choice, button(opt.label + ' – ' + opt.desc, () => {
        const r = GameCore.chooseCampaignOption(state, camp.pendingChoice.id, opt.id);
        runAction(r, r.ok ? r.text : '');
      }, 'primary'));
    });
  }

  /* I. Atlantis */
  const at = card(c, 'I. Atlantis a Wraithové');
  if (!camp.atlantis.unlocked && !camp.atlantis.expedition) {
    const req = GameCore.atlantisRequirements(state);
    add(at, node('p', '', 'Expedice do Pegasu získá město Antiků jako druhou základnu: ZPM, štít, ' +
      'drony a artefakt. Pozor, probudí Wraithy a začnou sklizně na tvé planety.'));
    row(at, 'Cena', fmt(req.cost.naquadah) + ' Naq · ' + fmt(req.cost.trinium) + ' Tri · ' +
      req.cost.fragments + ' fragmentů');
    row(at, 'Podmínka', 'výzkum Hyperpohon I');
    liveText(at, '', () => 'Let na Atlantis: ' + travelText(req.quote, false) + '.');
    if (req.missing.length) add(at, node('p', 'locked-text', 'Chybí: ' + req.missing.join(', ') + '.'));
    const b = add(at, button('Vyslat expedici na Atlantis', () => {
      const r = GameCore.launchAtlantisExpedition(state);
      runAction(r, 'Expedice na Atlantis vyrazila. Přílet za ' + fmtTime(r.travelSec || 0) + '.');
    }, 'primary'));
    b.disabled = !!req.missing.length;
  } else if (camp.atlantis.expedition) {
    liveText(at, '', () => 'Expedice letí na Atlantis, přílet za ' +
      fmtTime(state.campaign.atlantis.expedition.remainingSec) + ' (v ' +
      arrivalClock(state.campaign.atlantis.expedition.remainingSec) + ').');
    liveProgress(at, () => 1 - state.campaign.atlantis.expedition.remainingSec /
      Math.max(1, state.campaign.atlantis.expedition.totalSec));
  } else {
    const planet = state.planets.find(p => p.id === 'atlantis');
    row(at, 'ZPM', camp.atlantis.zpm + ' / 3 · náboj ' + camp.atlantis.zpmCharge + ' %');
    liveText(at, '', () => 'Štít města: ' + fmt(state.campaign.atlantis.shield) + ' % · drony: ' +
      state.campaign.atlantis.drones + ' · obrana Atlantis celkem: ' +
      fmt(GameCore.defensePower(state, planet)) + ' (štít+drony +' +
      fmt(GameCore.atlantisDefenseBonus(state)) + ').');
    liveProgress(at, () => state.campaign.atlantis.shield / 100);
    row(at, 'Odražených sklizní', String(camp.atlantis.cullingsSurvived));
    add(at, node('p', 'muted', 'Štít se dobíjí ze ZPM (5 %/h, ZPM se tím vybíjí). ' +
      'Další ZPM získáš z expedic a projektu ZPM stabilizace. Bez ZPM štít slábne, město ale neztratíš.'));
    const shieldRow = add(at, node('div', 'row'));
    add(shieldRow, node('span', '', 'Posílit štít energií'));
    add(shieldRow, stepper(ui.shieldEnergy, 10, 10, 100, v => { ui.shieldEnergy = v; renderCampaign(); }, ' energie'));
    add(at, button('Posílit štít (+' + Math.floor(ui.shieldEnergy / 2) + ' %)', () => {
      const r = GameCore.boostShield(state, ui.shieldEnergy);
      runAction(r, r.ok ? 'Štít Atlantis posílen na ' + fmt(r.shield) + ' %.' : '');
    }, 'primary'));
    const droneRow = add(at, node('div', 'row'));
    add(droneRow, node('span', '', 'Vyrobit drony'));
    add(droneRow, stepper(ui.droneQty, 5, 5, 50, v => { ui.droneQty = v; renderCampaign(); }, ' ks'));
    add(at, node('p', 'muted', 'Cena: ' + fmt(ui.droneQty * 40) + ' Naq · ' + fmt(ui.droneQty * 20) +
      ' Tri · ' + fmt(ui.droneQty * 2) + ' energie. Každý dron +4 obrany Atlantis.'));
    add(at, button('Vyrobit ' + ui.droneQty + ' dronů', () => {
      const r = GameCore.buildDrones(state, ui.droneQty);
      runAction(r, r.ok ? 'Drony vyrobeny, celkem ' + r.drones + '.' : '');
    }, 'primary'));
    camp.atlantis.cullings.forEach(culling => {
      const target = state.planets.find(p => p.id === culling.planetId);
      const warn = card(c, '⚠ Sklizeň – ' + (target ? target.name : '?'));
      liveText(warn, '', () => 'Úlové lodě Wraithů (síla ~' + culling.power + ') dorazí za ' +
        fmtTime(culling.remainingSec) + ' (v ' + arrivalClock(culling.remainingSec) +
        '). Tvá obrana: ' + fmt(GameCore.defensePower(state, target)) + '.');
      if (culling.evacuated)
        add(warn, node('p', 'muted', 'Obyvatelstvo je evakuováno (' + culling.evacuatedPop +
          ' tis.), po sklizni se vrátí.'));
      else
        add(warn, button('Evakuovat obyvatelstvo (20 energie)', () => {
          const r = GameCore.evacuatePlanet(state, culling.planetId);
          runAction(r, r.ok ? r.text : '');
        }, 'primary'));
      add(warn, button('Poslat posilu z Armády', () => {
        ui.armyTab = 'missions'; switchTab('army');
      }));
    });
  }

  /* II. Povznesení a Ori */
  const asc = card(c, 'II. Povznesení a Ori');
  if (!camp.ascension.unlocked) {
    add(asc, node('p', 'muted', 'Odemkne se po získání Atlantis. Poznání Antiků, artefakty, ' +
      'morální volby a převorové Ori šířící víru po planetách.'));
  } else {
    liveText(asc, '', () => 'Poznání Antiků: ' + fmt(state.campaign.ascension.knowledge) +
      ' % · artefakty: ' + state.campaign.ascension.artifacts +
      (state.campaign.ascension.ascended ? ' · POVZNESENO (produkce +10 %, věda +15 %)' : ''));
    liveProgress(asc, () => state.campaign.ascension.knowledge / 100);
    add(asc, node('p', 'muted', 'Poznání roste studiem artefaktů (+8), výzkumem (+1 za technologii) ' +
      'a volbami. Artefakty padají z expedic a projektů. Při 100 % nastane povznesení.'));
    const study = add(asc, button('Prostudovat artefakt (+8 % poznání)', () => {
      const r = GameCore.studyArtifact(state);
      runAction(r, r.ok ? r.text : '');
    }, 'primary'));
    study.disabled = camp.ascension.artifacts < 1;
    row(asc, 'Planety ztracené Ori', String(camp.ascension.convertedPlanets));
    row(asc, 'Vítězství nad Ori', String(camp.ascension.oriDefeated));
    const faithPlanets = Object.keys(camp.ascension.faith)
      .filter(id => camp.ascension.faith[id] > 0);
    if (faithPlanets.length) {
      add(asc, node('p', '', 'Víra Ori na planetách:'));
      faithPlanets.forEach(id => {
        const planet = state.planets.find(p => p.id === id);
        liveText(asc, '', () => (planet ? planet.name : id) + ': ' +
          fmt(state.campaign.ascension.faith[id] || 0) + ' %' +
          (camp.ascension.priors.some(pr => pr.planetId === id) ? ' (převor přítomen, roste)' : ' (klesá)'));
      });
    }
    camp.ascension.priors.forEach(prior => {
      const planet = state.planets.find(p => p.id === prior.planetId);
      const pc = card(c, '⚠ Převor Ori – ' + (planet ? planet.name : '?'));
      liveText(pc, '', () => 'Víra ' + fmt(state.campaign.ascension.faith[prior.planetId] || 0) +
        ' % a roste. Při 100 % se planeta přidá k Ori a posílí je.');
      add(pc, node('p', 'muted', 'Zásah týmem: 30 energie, riziko ztrát. Diplomacie: 300 Naq, ' +
        'poznání +. Síla flotil: víra −60, ale morálka −4 a válka s Ori.'));
      const btns = add(pc, node('div', 'btn-row'));
      add(btns, button('Tým a hrdinové', () => {
        const r = GameCore.intervenePrior(state, prior.planetId, 'team');
        runAction(r, r.ok ? r.text : '');
      }));
      add(btns, button('Diplomacie', () => {
        const r = GameCore.intervenePrior(state, prior.planetId, 'diplomacy');
        runAction(r, r.ok ? r.text : '');
      }));
      add(btns, button('Síla flotil', () => {
        const r = GameCore.intervenePrior(state, prior.planetId, 'force');
        runAction(r, r.ok ? r.text : '');
      }));
    });
    add(asc, node('p', 'muted', 'Sangraal – přímý střet s Ori: vyžaduje povznesení a 2 artefakty. ' +
      'Výhra srazí víru o 50 % a moc Ori na polovinu.'));
    add(asc, button('Použít Sangraal proti Ori', () => {
      const r = GameCore.confrontOri(state);
      runAction(r, r.ok ? r.text : '');
    }, 'primary'));
  }

  /* III. Destiny */
  const de = card(c, 'III. Destiny a devátý chevron');
  if (camp.destiny.won)
    add(de, node('p', '', '🏆 Signál z počátku vesmíru rozluštěn – vítězství kampaně! ' +
      'Hra pokračuje, Destiny dál skáče a nosí fragmenty a artefakty.'));
  if (!camp.destiny.dialed) {
    add(de, node('p', '', 'Základna Icarus, obrovská energie a 1 ZPM otevřou devátý chevron ' +
      'na loď Destiny. Podmínka: poznání Antiků aspoň 70 %.'));
    if (camp.destiny.missing.length)
      add(de, node('p', 'locked-text', 'Chybí: ' + camp.destiny.missing.join(', ') + '.'));
    if (!camp.destiny.icarusBuilt && !camp.destiny.icarusBuild) {
      row(de, 'Stavba Icaru', '3 000 Naq · 1 800 Tri · 10 fragmentů · 30 min');
      const b = add(de, button('Postavit základnu Icarus', () => {
        const r = GameCore.buildIcarus(state);
        runAction(r, r.ok ? 'Stavba Icaru začala, hotovo za ' + fmtTime(r.buildSec) + '.' : '');
      }, 'primary'));
      b.disabled = !camp.destiny.unlocked;
    } else if (camp.destiny.icarusBuild) {
      liveText(de, '', () => 'Icarus se staví, hotovo za ' +
        fmtTime(state.campaign.destiny.icarusBuild.remainingSec) + '.');
      liveProgress(de, () => 1 - state.campaign.destiny.icarusBuild.remainingSec /
        Math.max(1, state.campaign.destiny.icarusBuild.totalSec));
    } else {
      liveText(de, '', () => 'Náboj Icaru: ' + state.campaign.destiny.icarusCharge + ' / ' +
        camp.destiny.chargeNeeded + ' · ZPM: ' + camp.atlantis.zpm + ' (vytočení spotřebuje 1).');
      liveProgress(de, () => state.campaign.destiny.icarusCharge / camp.destiny.chargeNeeded);
      const chargeRow = add(de, node('div', 'row'));
      add(chargeRow, node('span', '', 'Nabít Icarus'));
      add(chargeRow, stepper(ui.icarusChargeQty, 50, 50, 400,
        v => { ui.icarusChargeQty = v; renderCampaign(); }, ' energie'));
      add(de, button('Přidat ' + ui.icarusChargeQty + ' energie do Icaru', () => {
        const r = GameCore.chargeIcarus(state, ui.icarusChargeQty);
        runAction(r, r.ok ? 'Náboj Icaru: ' + r.charge + ' / ' + camp.destiny.chargeNeeded + '.' : '');
      }, 'primary'));
      add(de, button('Vytočit devátý chevron', () => {
        const r = GameCore.dialNinthChevron(state);
        runAction(r, r.ok ? r.text : '');
      }, 'primary'));
    }
  } else {
    liveText(de, '', () => 'Posádka Destiny: ' + state.campaign.destiny.crew + ' lidí · skoky: ' +
      state.campaign.destiny.jumps + ' · další skok za ' +
      fmtTime(state.campaign.destiny.jumpTimerSec) + '.');
    liveText(de, '', () => 'Signál z počátku vesmíru: ' + fmt(state.campaign.destiny.signal) + ' %');
    liveProgress(de, () => state.campaign.destiny.signal / 100);
    liveText(de, '', () => 'Voda ' + fmt(state.campaign.destiny.water) + ' % · vzduch ' +
      fmt(state.campaign.destiny.air) + ' % · energie ' + fmt(state.campaign.destiny.energy) +
      ' %. Když zásoby dojdou, posádka umírá (min. 20 přežije, hra se nezasekne).');
    const supplyRow = add(de, node('div', 'row'));
    add(supplyRow, node('span', '', 'Balíčky zásob'));
    add(supplyRow, stepper(ui.destinySupplyQty, 1, 1, 5,
      v => { ui.destinySupplyQty = v; renderCampaign(); }, '×'));
    add(de, node('p', 'muted', 'Cena: ' + fmt(ui.destinySupplyQty * 100) + ' Naq · ' +
      fmt(ui.destinySupplyQty * 50) + ' Tri · ' + fmt(ui.destinySupplyQty * 10) +
      ' energie. Každý balíček voda +12 %, vzduch +10 %, energie +10 %.'));
    add(de, button('Poslat zásoby na Destiny', () => {
      const r = GameCore.resupplyDestiny(state, ui.destinySupplyQty);
      runAction(r, r.ok ? 'Zásoby doručeny: voda ' + fmt(r.water) + ' %, vzduch ' +
        fmt(r.air) + ' %, energie ' + fmt(r.energy) + ' %.' : '');
    }, 'primary'));
  }
  /* IV. Replikátoři a zbraň Dakary */
  const rp = camp.replicators;
  const rc = card(c, 'IV. Replikátoři a zbraň Dakary');
  if (!rp.unlocked) {
    add(rc, node('p', 'muted', 'Odemkne se po získání Atlantis. Replikátoři se šíří po ' +
      'planetách, spojenci pomáhají ve společné obraně a zbraň Dakary nákazu vyčistí.'));
  } else if (!rp.active) {
    add(rc, node('p', '', rp.wavesCleared
      ? 'Vlna Replikátorů odražena zbraní Dakary (celkem ' + rp.wavesCleared +
        '). Další, silnější vlna přijde později.'
      : 'Replikátoři se zatím neprobudili. Připrav spojence (blok, aliance, dobré vztahy) ' +
        'a díly Dakary z expedic a základen Antiků.'));
    row(rc, 'Díly Dakary', rp.parts + ' / ' + rp.partsNeeded);
    row(rc, 'Spojenecká obrana', rp.allies.length
      ? rp.allies.map(a => a.name + ' +' + a.contribution).join(', ') : 'žádní spojenci');
  } else {
    liveText(rc, '', () => 'Vlna ' + rp.wave + ' · průměrná nákaza ' +
      GameCore.infectionTotal(state) + ' % · díly Dakary ' +
      state.campaign.replicators.parts + ' / ' + rp.partsNeeded +
      ' · aktivace ' + rp.dakaraEnergy + ' energie.');
    liveProgress(rc, () => GameCore.infectionTotal(state) / 100);
    if (rp.infection.length) {
      add(rc, node('p', '', 'Nakažené planety (produkce klesá s nákazou):'));
      rp.infection.slice(0, 8).forEach(x => {
        liveText(rc, 'muted', () => x.planet.name + ' (' + x.planet.galaxy + '): nákaza ' +
          fmt(GameCore.infectionOf(state, x.planetId)) + ' %');
      });
    }
    add(rc, node('p', 'muted', 'Společná obrana – spojenci podle bloku, paktů a vztahů: ' +
      (rp.allies.length ? rp.allies.map(a => a.name + ' +' + a.contribution).join(', ')
        : 'žádní. Získej spojence v AI → Rasy/Galaxie.')));
    if (rp.incoming && rp.target) {
      const warn = card(c, '⚠ Replikátoři – ' + rp.target.name);
      liveText(warn, '', () => 'Replikátorská loď (síla ~' +
        state.campaign.replicators.incoming.power + ') dorazí za ' +
        fmtTime(state.campaign.replicators.incoming.remainingSec) + ' (v ' +
        arrivalClock(state.campaign.replicators.incoming.remainingSec) +
        '). Společná obrana: ' + fmt(GameCore.jointDefense(state, rp.target).total) +
        ' (tvá ' + fmt(GameCore.jointDefense(state, rp.target).own) + ' + spojenci ' +
        fmt(GameCore.jointDefense(state, rp.target).allies) + ').');
      chips(warn, state.fleets.map(f => ({
        label: f.name + ' (síla ' + fmt(GameCore.fleetPower(state, f)) + ')', value: f.id
      })), ui.defendFleetId, id => { ui.defendFleetId = id; renderCampaign(); });
      add(warn, button('Poslat flotilu do společné obrany', () => {
        const r = GameCore.defendPlanet(state, rp.target.id, ui.defendFleetId, 'home');
        runAction(r, r.ok ? r.text : '');
      }, 'primary'));
      if (rp.target.status === 'home' || rp.target.status === 'owned') {
        if (rp.incoming.evacuated)
          add(warn, node('p', 'muted', 'Obyvatelstvo je evakuováno (' +
            rp.incoming.evacuatedPop + ' tis.), po útoku se vrátí.'));
        else
          add(warn, button('Evakuovat obyvatelstvo (20 energie)', () => {
            const r = GameCore.evacuateReplicatorTarget(state);
            runAction(r, r.ok ? r.text : '');
          }));
      }
    }
    add(rc, node('p', 'muted', 'Díly Dakary padají z odražení Replikátorů, bojů o nakažené ' +
      'planety, expedic a základen Antiků. Aktivace vyčistí nákazu všude a dá odměnu, ' +
      'další vlna přijde později silnější.'));
    const dakaraBtn = add(rc, button('Aktivovat zbraň Dakary (' + rp.dakaraEnergy + ' energie)', () => {
      const r = GameCore.activateDakara(state);
      runAction(r, r.ok ? r.text : '');
    }, 'primary'));
    dakaraBtn.disabled = !rp.dakaraReady;
  }

  /* V. Základny Antiků */
  const op = camp.outposts;
  const oc = card(c, 'V. Základny Antiků');
  row(oc, 'Stopy', op.clues + ' / 4 · řetěz č. ' + op.chain +
    ' · obsazeno základen: ' + op.completed);
  liveProgress(oc, () => state.campaign.outposts.clues / 4);
  op.steps.forEach((step, i) => {
    add(oc, node('p', i < op.clues ? '' : 'muted',
      (i < op.clues ? '✓ ' : '○ ') + (i + 1) + '. ' + step));
  });
  add(oc, node('p', 'muted', 'Další krok: ' + op.next));
  if (op.clueLog.length)
    add(oc, node('p', 'muted', 'Poslední stopy: ' +
      op.clueLog.slice(0, 4).map(x => x.source).join(', ') + '.'));
  if (op.revealed) {
    const rev = op.revealed;
    add(oc, node('p', '', '✦ ' + rev.name + ' (' + rev.galaxy + ')'));
    row(oc, 'Let od domovské', fmtTime(rev.info ? rev.info.travelSec : 0) +
      ' · ' + (rev.info ? rev.info.band : ''));
    row(oc, 'Obrana drony', '~' + fmt(rev.droneDefense) + ' · riziko ' +
      GameCore.RISK_LABEL[rev.risk]);
    add(oc, node('p', 'muted', 'Odměna: ZPM (nebo fragmenty), díl Dakary, artefakt, ' +
      'poznání Antiků a trvalý bonus základny. Lodě k dispozici: ' +
      GameCore.expeditionShipsAvailable(state) + '.'));
    const shipRow = add(oc, node('div', 'row'));
    add(shipRow, node('span', '', 'Počet lodí'));
    add(shipRow, stepper(ui.outpostShips, 1, 1, 20,
      v => { ui.outpostShips = v; renderCampaign(); }, ' lodí'));
    add(oc, node('p', 'muted', 'Hrdina na expedici:'));
    chips(oc, [{ label: 'Bez hrdiny', value: '' }]
      .concat(state.heroes.map(h => ({ label: h.name + ' (lvl ' + h.level + ')', value: h.id }))),
      ui.outpostHeroId, id => { ui.outpostHeroId = id; renderCampaign(); });
    const btn = add(oc, button('Vyslat expedici na základnu (' + ui.outpostShips + ' lodí)', () => {
      const r = GameCore.launchOutpostExpedition(state, ui.outpostShips,
        ui.outpostHeroId || null, 'home');
      runAction(r, r.ok ? r.text : '');
    }, 'primary'));
    btn.disabled = GameCore.expeditionShipsAvailable(state) < ui.outpostShips;
  }
  op.bases.forEach(base => {
    const bc = card(c, '✦ ' + base.name);
    row(bc, 'Galaxie · let od domovské', base.galaxy + ' · ' +
      fmtTime(base.info ? base.info.travelSec : 0));
    row(bc, 'Bonus', (base.bonus === 'production' ? 'produkce +3 %' : 'věda +3 %') +
      ' · obrana planet +30');
    liveText(bc, '', () => 'Integrita základny: ' +
      fmt((state.campaign.outposts.bases.find(b => b.id === base.id) || {}).integrity || 0) +
      ' %' + (camp.replicators.active ? ' (Replikátoři ji pomalu poškozují)' : ''));
    const btns = add(bc, node('div', 'btn-row'));
    add(btns, button('Opravit (300 Naq, 20 energie)', () => {
      const r = GameCore.repairOutpost(state, base.id);
      runAction(r, r.ok ? r.text : '');
    }));
    add(btns, button('Poslat flotilu bránit základnu', () => {
      const r = GameCore.defendOutpost(state, base.id, ui.defendFleetId, 'home');
      runAction(r, r.ok ? r.text : '');
    }));
  });
}



/* ===== v33 Planety A+B: souhrn, rozbalovací mapa, kompaktní seznam =====
   V každém řádku je vpravo čas letu od domovské planety na první dobrou. */
function fmtTravelShort(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  if (!sec) return 'domovská';
  const min = Math.max(1, Math.round(sec / 60));
  if (min < 90) return min + ' min';
  if (min < 120) return '1 h ' + (min - 60) + ' min';
  return (Math.round(min / 6) / 10).toLocaleString('cs-CZ') + ' h';
}
function planetRowMeta(planet) {
  const status = planetStatus(planet);
  const parts = [status.label, planet.galaxy];
  if (planet.generated) parts.push('nový svět');
  if (planet.status === 'home' || planet.status === 'owned') {
    parts.push(planet.spec ? GameCore.PLANET_SPECS[planet.spec].name : 'bez specializace');
    if (planet.buildQueue && planet.buildQueue.length)
      parts.push('staví se ' + GameCore.BUILDINGS[planet.buildQueue[0].building].name);
  } else parts.push(planet.type);
  return parts.join(' · ');
}
function renderPlanetDetail(parent, planet, info) {
  const detail = add(parent, node('div', 'planet-detail'));
  add(detail, node('p', 'muted', planet.desc + ' ' + planetBonusText(planet) + '.'));
  row(detail, 'Vzdálenost od domovské (' + info.homeName + ')',
    info.isHome ? 'domovská planeta' : fmt1(info.distance) + ' · let ' + fmtTravelShort(info.travelSec) +
      ' · ' + info.band + ' · palivo ~' + info.fuel + ' Naq');
  row(detail, 'Galaxie / sektor', planet.galaxy + ' · sektor ' + planet.sector + ' · ' + planet.type);
  row(detail, 'Obyvatelé', fmt1(planet.population) + ' tis.');
  if (planet.status === 'home' || planet.status === 'owned') {
    const fields = GameCore.planetFields(planet);
    const energy = GameCore.planetEnergy(planet);
    const garrisonCount = GameCore.UNIT_KEYS.reduce((sum, k) =>
      sum + ((planet.garrison && planet.garrison[k]) || 0), 0);
    row(detail, 'Specializace', planet.spec ? GameCore.PLANET_SPECS[planet.spec].name : 'bez specializace');
    row(detail, 'Pole / energie', fields.used + ' / ' + fields.capacity + ' polí · energie ' +
      (energy.balance >= 0 ? '+' : '') + energy.balance);
    row(detail, 'Obrana planety', fmt(GameCore.defensePower(state, planet)) +
      (garrisonCount ? ' (posádka ' + garrisonCount + ' jednotek)' : ''));
    const btns = add(detail, node('div', 'btn-row'));
    add(btns, button('Stavby na této planetě', () => {
      ui.buildingPlanetId = planet.id; switchTab('buildings');
    }, 'primary'));
    if (!info.isHome) add(btns, button('Poslat posilu', () => {
      ui.reinforceTargetId = planet.id; ui.armyTab = 'missions'; switchTab('army');
    }));
  }
  if (planet.status === 'neutral' || planet.status === 'ai') {
    row(detail, 'Obrana', planet.scouted || GameCore.researchLevel(state, 'sensors') >= 2
      ? fmt(planet.defensePower) : 'neznámá (průzkum odhalí)');
  }
  if (planet.status === 'neutral') {
    const source = GameCore.playerPlanets(state).find(pl => pl.id === ui.colonizeSourceId) ||
      GameCore.playerPlanets(state)[0];
    const cost = GameCore.colonizeCost(state, planet, source);
    if (source && source.id !== info.homeId) {
      const q = GameCore.missionQuote(state, source.id, planet.id, {});
      row(detail, 'Let ze zdrojové planety ' + source.name, fmtTravelShort(q.travelSec) +
        ' · vzdálenost ' + fmt1(q.distance));
    }
    if (ui.colonizePlanetId === planet.id) renderColonizePanel(detail, planet, cost);
    else add(detail, button('Kolonizovat (' + fmt(cost.naquadah) + ' Naq / ' + fmt(cost.trinium) +
      ' Tri' + (cost.crossGalaxy ? ', jiná galaxie' : '') + ')', () => {
      ui.colonizePlanetId = planet.id; renderPlanets();
    }, 'primary'));
  }
  if (planet.status === 'ai') {
    const source = GameCore.playerPlanets(state).find(pl => pl.id === ui.attackSourceId) ||
      GameCore.playerPlanets(state)[0];
    if (source && source.id !== info.homeId) {
      const q = GameCore.missionQuote(state, source.id, planet.id, {});
      row(detail, 'Let ze zdrojové planety ' + source.name, fmtTravelShort(q.travelSec) +
        ' · vzdálenost ' + fmt1(q.distance));
    }
    const btns = add(detail, node('div', 'btn-row'));
    if (!planet.scouted) {
      const quote = GameCore.missionQuote(state, source.id, planet.id, {});
      add(btns, button('Průzkum (' + fmtTravelShort(quote.travelSec) + ', ' +
        GameCore.scoutCost(state) + ' energie)', () => {
        const r = GameCore.scoutPlanet(state, planet.id, source.id);
        runAction(r, 'Průzkumná sonda letí na ' + planet.name + ', přílet za ' +
          fmtTime(r.travelSec || 0) + '.');
      }));
    }
    add(btns, button(ui.attackPlanetId === planet.id ? 'Skrýt útok' : 'Zaútočit', () => {
      ui.attackPlanetId = ui.attackPlanetId === planet.id ? null : planet.id;
      renderPlanets();
    }));
    if (ui.attackPlanetId === planet.id) renderAttackPanel(detail, planet);
  }
}
function renderAnomalyDetail(parent, anomaly, info) {
  const detail = add(parent, node('div', 'planet-detail'));
  add(detail, node('p', 'muted', anomaly.desc));
  row(detail, 'Vzdálenost od domovské (' + info.homeName + ')',
    fmt1(info.distance) + ' · expedice ' + fmtTravelShort(info.travelSec) + ' · ' + info.band);
  row(detail, 'Galaxie / riziko', anomaly.galaxy + ' · riziko ' + GameCore.RISK_LABEL[anomaly.risk]);
  row(detail, 'Možná kořist', anomaly.lootHint);
  liveText(detail, 'muted', () => 'Anomálie zmizí za ' + fmtTime(anomaly.expiresInSec) + '.');
  add(detail, button('Vyslat expedici', () => {
    ui.armyTab = 'missions'; switchTab('army');
  }, 'primary'));
}
function renderPlanets() {
  const c = $('planets-content');
  c.replaceChildren();
  const home = GameCore.homePlanet(state);
  const mine = GameCore.playerPlanets(state).length;
  const neutral = state.planets.filter(p => p.status === 'neutral').length;
  const ai = state.planets.filter(p => p.status === 'ai').length;
  const summary = card(c, 'Planety');
  add(summary, node('p', 'muted', 'Domovská: ' + (home ? home.name : '—') +
    '. Čas vpravo v řádku je let od domovské planety. Řazeno od nejbližší.'));
  const stats = add(summary, node('div', 'ai-summary-stats'));
  [['Moje', mine], ['Neutrální', neutral], ['AI', ai], ['Anomálie', state.anomalies.length]]
    .forEach(item => {
      const stat = add(stats, node('div', 'building-stat'));
      add(stat, node('span', '', item[0]));
      add(stat, node('strong', '', String(item[1])));
    });
  chips(summary, [
    { label: 'Moje', value: 'mine' }, { label: 'Neutrální', value: 'neutral' },
    { label: 'AI', value: 'ai' }, { label: 'Anomálie', value: 'anomalies' }
  ], ui.planetFilter, value => { ui.planetFilter = value; renderPlanets(); });
  chips(summary, ['Vše', 'Mléčná dráha', 'Pegasus', 'Ida'].map(g => ({ label: g, value: g })),
    ui.galaxy, g => { ui.galaxy = g; renderPlanets(); });
  const mapToggle = button(ui.planetMapOpen ? 'Skrýt galaktickou mapu' : 'Zobrazit galaktickou mapu',
    () => { ui.planetMapOpen = !ui.planetMapOpen; renderPlanets(); }, 'building-toggle');
  mapToggle.setAttribute('aria-expanded', ui.planetMapOpen ? 'true' : 'false');
  add(summary, mapToggle);
  if (ui.planetMapOpen)
    add(c, galaxyMap(ui.galaxy === 'Vše' ? (home ? home.galaxy : 'Mléčná dráha') : ui.galaxy));


  /* v35 Nové světy: mlha, sektory a sondy. */
  const exploration = GameCore.explorationStatus(state);
  const worlds = card(c, 'Nové světy – neznámé sektory');
  add(worlds, node('p', 'muted', 'Objeveno sektorů ' + exploration.discoveredCount + '/' +
    exploration.totalSectors + ' · nových planet ' + exploration.generatedPlanets + '/' +
    exploration.generatedMax + '. Sonda (15 energie + palivo) sektor zmapuje a objeví 2 planety; ' +
    'někdy sektor odhalí i úspěšná expedice. Čas vpravo je let sondy od domovské.'));
  exploration.sectors
    .filter(sector => ui.galaxy === 'Vše' || sector.galaxy === ui.galaxy)
    .forEach(sector => {
      const line = add(worlds, node('div', 'race-item planet-item'));
      const main = add(line, node('div', 'race-main planet-main'));
      const dot = add(main, node('span', 'race-dot'));
      dot.style.background = sector.discovered ? '#4ade80' : '#64748b';
      const text = add(main, node('span', 'race-text'));
      add(text, node('strong', '', (sector.discovered ? '' : '? ') + sector.name));
      add(text, node('span', 'muted', sector.galaxy + ' · riziko ' + GameCore.RISK_LABEL[sector.risk] +
        (sector.discovered ? ' · objeveno: ' + sector.planets.map(id => {
            const pl = state.planets.find(x => x.id === id); return pl ? pl.name : id;
          }).join(', ')
          : sector.probeOutbound ? ' · sonda letí' : ' · v mlze')));
      const dist = add(main, node('span', 'planet-distance'));
      add(dist, node('strong', '', fmtTravelShort(sector.travelSec)));
      add(dist, node('span', 'muted', 'od domovské' + (sector.crossGalaxy ? ' · jiná galaxie' : '')));
      if (!sector.discovered) {
        const btn = button(sector.probeOutbound ? 'Sonda letí' :
          'Vyslat sondu (' + fmt(sector.fuel) + ' Naq + 15 energie)', () => {
          const r = GameCore.launchProbe(state, sector.id, home ? home.id : null);
          runAction(r, r.ok ? 'Sonda letí do sektoru ' + sector.name + ', přílet za ' +
            fmtTime(r.travelSec) + '.' : '');
        }, 'primary building-upgrade');
        btn.disabled = sector.probeOutbound;
        add(line, btn);
      }
    });

  const items = GameCore.planetList(state, ui.planetFilter, ui.galaxy);
  const list = card(c, '');
  list.classList.add('race-list', 'planet-list');
  if (!items.length) add(list, node('p', 'muted', 'V tomto filtru a galaxii nic není.'));
  items.forEach(item => {
    const isAnomaly = item.kind === 'anomaly';
    const target = isAnomaly ? item.anomaly : item.planet;
    const key = isAnomaly ? 'anomaly:' + target.id : target.id;
    const expanded = ui.selectedPlanetId === key;
    const wrap = add(list, node('div', 'race-item planet-item'));
    wrap.id = 'planet-row-' + target.id;
    const main = button('', () => {
      ui.selectedPlanetId = expanded ? null : key;
      if (!expanded && !isAnomaly && target.status !== 'neutral') ui.colonizePlanetId = null;
      renderPlanets();
    }, 'race-main planet-main');
    main.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    const dot = add(main, node('span', 'race-dot'));
    dot.style.background = isAnomaly ? '#facc15' : planetOwnerColor(target);
    const text = add(main, node('span', 'race-text'));
    add(text, node('strong', '', (isAnomaly ? '✦ ' : '') + target.name +
      (item.info && item.info.isHome ? ' · domovská' : '')));
    add(text, node('span', 'muted', isAnomaly
      ? 'Anomálie · ' + target.galaxy + ' · riziko ' + GameCore.RISK_LABEL[target.risk]
      : planetRowMeta(target)));
    const dist = add(main, node('span', 'planet-distance'));
    add(dist, node('strong', '', item.info ? fmtTravelShort(item.info.travelSec) : '—'));
    add(dist, node('span', 'muted', item.info
      ? (item.info.isHome ? 'domovská' : 'od domovské · ' + item.info.band) : ''));
    add(main, node('span', 'attention-chevron', expanded ? '▴' : '›'));
    add(wrap, main);
    if (expanded) {
      if (isAnomaly) renderAnomalyDetail(wrap, target, item.info);
      else renderPlanetDetail(wrap, target, item.info);
    }
  });
}

function renderColonizePanel(parent, planet, cost) {
  const panel = add(parent, node('div', ''));
  const quote = GameCore.missionQuote(state, ui.colonizeSourceId, planet.id, {});
  add(panel, node('p', '', 'Kolonizace planety ' + planet.name + ' za ' + fmt(cost.naquadah) + ' Naq / ' +
    fmt(cost.trinium) + ' Tri. Kolonizační loď: ' + travelText(quote, false) +
    '. Planeta bude tvoje až po příletu.'));
  add(panel, node('p', 'muted', 'Zdrojová planeta (odkud pojedou osadníci):'));
  chips(panel, GameCore.playerPlanets(state).map(p => ({ label: p.name + ' (' + fmt1(p.population) + ' tis.)', value: p.id })),
    ui.colonizeSourceId, id => { ui.colonizeSourceId = id; renderPlanets(); });
  const r = add(panel, node('div', 'row'));
  add(r, node('span', '', 'Osadníci'));
  add(r, stepper(ui.settlers, 5, 5, 30, v => { ui.settlers = v; renderPlanets(); }, ' tis.'));
  const btns = add(panel, node('div', 'btn-row'));
  add(btns, button('Vyslat kolonisty', () => {
    const result = GameCore.colonizePlanet(state, planet.id, ui.colonizeSourceId, ui.settlers);
    if (runAction(result, 'Kolonizační loď letí na ' + planet.name + ', přílet za ' + fmtTime(result.travelSec || 0) + '.')) {
      ui.colonizePlanetId = null;
    }
  }, 'primary'));
  add(btns, button('Zrušit', () => { ui.colonizePlanetId = null; renderPlanets(); }));
}

function renderAttackPanel(parent, planet) {
  const panel = add(parent, node('div', ''));
  const source = GameCore.playerPlanets(state).find(pl => pl.id === ui.attackSourceId) ||
    GameCore.playerPlanets(state)[0];
  add(panel, node('p', 'muted', 'Zdrojová planeta flotily:'));
  chips(panel, GameCore.playerPlanets(state).map(p => ({ label: p.name, value: p.id })),
    source.id, id => { ui.attackSourceId = id; renderPlanets(); });
  add(panel, node('p', 'muted', 'Flotila (po dobu mise nebude bránit domov):'));
  chips(panel, state.fleets.map(f => ({ label: f.name + ' (síla ' + fmt(GameCore.fleetPower(state, f)) + ')', value: f.id })),
    ui.attackFleetId, id => { ui.attackFleetId = id; renderPlanets(); });
  add(panel, node('p', 'muted', 'Strategie:'));
  chips(panel, GameCore.STRATEGIES.map(s => ({
    label: s.name + ' (' + (s.attack >= 1 ? '+' : '') + Math.round((s.attack - 1) * 100) + ' % útok)', value: s.id
  })), ui.strategyId, id => { ui.strategyId = id; renderPlanets(); });
  const fleet = state.fleets.find(f => f.id === ui.attackFleetId) || state.fleets[0];
  const quote = GameCore.missionQuote(state, source.id, planet.id, { units: fleet.units, fleetId: fleet.id });
  add(panel, node('p', '', 'Flotila z planety ' + source.name + ': ' + travelText(quote, true) +
    '. Boj proběhne po příletu, přeživší se vrátí. Flotilu lze cestou odvolat v Armádě → Mise.'));
  add(panel, button('Vyslat flotilu na ' + planet.name, () => {
    const result = GameCore.attackPlanet(state, planet.id, ui.attackFleetId, ui.strategyId, source.id);
    if (!result.ok) { notify(result.reason); return; }
    ui.attackPlanetId = null;
    saveGame(); renderAll();
    notify('Flotila letí na ' + planet.name + ' (' + result.strategy + '), přílet za ' +
      fmtTime(result.travelSec) + '.' + (result.brokePact ? ' Porušil jsi pakt!' : ''));
  }, 'primary'));
}

/* ===== v29 Stavby A+B: čipy planet, souhrn, kompaktní řádky v kategoriích ===== */
const BUILDING_CATEGORIES = [
  { name:'⛏ Těžba', keys:['mineNaquadah', 'mineTrinium'] },
  { name:'⚡ Energie a sklady', keys:['powerPlant', 'zpmReactor', 'warehouse', 'housing'] },
  { name:'🔬 Výzkum', keys:['researchLab'] },
  { name:'⚔ Armáda', keys:['barracks', 'shipyard'] },
  { name:'🛡 Obrana', keys:['defensePlatform'] },
  { name:'✦ Speciální', keys:['stargate', 'shieldGenerator', 'ancientArchive'] }
];
const BUILDING_SHORT_EFFECT = {
  mineNaquadah:'+2 Naq/min za úroveň', mineTrinium:'+1,2 Tri/min za úroveň',
  powerPlant:'+20 energie za úroveň', housing:'+20 tis. obyvatel za úroveň',
  barracks:'+40 míst pro pěchotu', shipyard:'+15 míst pro lodě',
  researchLab:'věda a 10 vědců za úroveň', stargate:'+10 % produkce planety',
  zpmReactor:'+60 energie, +5 % produkce', warehouse:'+4 000 Naq / +2 500 Tri skladu',
  shieldGenerator:'obrana Atlantis +150', ancientArchive:'věda +12 % za úroveň',
  defensePlatform:'obrana planety +120'
};
function shortBlockReason(reason) {
  if (!reason) return '';
  const r = reason.toLowerCase();
  if (r.includes('maxim') || r.includes('nejvyšší')) return 'Maximum';
  if (r.includes('atlantis')) return 'Jen Atlantis';
  if (r.includes('surovin') || r.includes('naquadah') || r.includes('trini')) return 'Chybí suroviny';
  if (r.includes('pole') || r.includes('plná') || r.includes('limit polí')) return 'Plná planeta';
  if (r.includes('denní') || r.includes('dnes')) return 'Denní limit';
  if (r.includes('front')) return 'Fronta plná';
  if (r.includes('výzkum') || r.includes('odemk') || r.includes('vyžaduje')) return 'Zamčeno';
  return 'Nelze stavět';
}
function buildingQueueStatus(planetId, key) {
  const planet = state.planets.find(p => p.id === planetId);
  if (!planet) return '';
  const idx = planet.buildQueue.findIndex(q => q.building === key);
  if (idx < 0) return '';
  const item = planet.buildQueue[idx];
  return (idx === 0 ? 'Staví se' : 'Ve frontě (' + (idx + 1) + '.)') + ' · zbývá ' + fmtTime(item.remainingSec);
}
function renderBuildingDetail(parent, planet, key) {
  const def = GameCore.BUILDINGS[key];
  const level = planet.buildings[key] || 0;
  const preview = GameCore.buildingUpgradePreview(state, planet.id, key);
  const detail = add(parent, node('div', 'building-detail'));
  add(detail, node('p', 'muted', def.desc));
  const breakdown = GameCore.planetProductionBreakdown(state, planet.id);
  const f = breakdown.factors;
  add(detail, node('p', 'muted', 'Produkce planety +' + fmt1(breakdown.naquadah) + ' Naq/min · +' +
    fmt1(breakdown.trinium) + ' Tri/min. Rozpad: základ ' + fmt1(f.baseNaquadah) + ' Naq / ' +
    fmt1(f.baseTrinium) + ' Tri · brána ×' + fmt1(f.gate) + ' · bonus planety ×' + fmt1(f.planetBonus) +
    ' · hrdina ×' + fmt1(f.hero) + ' · specializace ×' + fmt1(f.specialization) +
    ' · energie ×' + fmt1(f.energy) + ' · rasa ×' + fmt1(f.race) +
    ' · výzkum ×' + fmt1(f.research) + ' · doktrína ×' + fmt1(f.doctrine) +
    ' · morálka ×' + fmt1(f.morale) + '.'));
  row(detail, 'Další úroveň', preview.effect);
  row(detail, 'Cena a čas', fmt(preview.cost.naquadah) + ' Naq / ' + fmt(preview.cost.trinium) +
    ' Tri · ' + fmtTime(preview.cost.timeSec));
  row(detail, 'Pole a energie', 'pole ' + preview.fields +
    (def.energySupply ? ' · energie +' + def.energySupply : ' · spotřeba energie ' + (def.energyUse || 0)));
  if (preview.blockedReason) add(detail, node('p', 'locked-text', preview.blockedReason));
  if (key === 'researchLab' && level >= 1) {
    add(detail, node('p', 'muted', 'Zaměření laboratoře zrychlí danou větev výzkumu (až +35 %). ' +
      'Aktuální: ' + (planet.labSpec ? GameCore.TECH_BRANCHES[planet.labSpec].name : 'žádné') +
      '. Změna má cooldown 30 min.'));
    if (planet.labSpecCooldownSec > 0)
      liveText(detail, 'muted', () => 'Další změna zaměření za ' + fmtTime(planet.labSpecCooldownSec) + '.');
    chips(detail, [
      { label:'Žádné', value:'' }, { label:'Vojenská', value:'military' },
      { label:'Ekonomická', value:'economy' }, { label:'Průzkumná', value:'exploration' }
    ], planet.labSpec || '', branch => {
      const r = GameCore.setLabSpecialization(state, planet.id, branch || null);
      runAction(r, 'Laboratoř na planetě ' + planet.name + ' je zaměřená: ' +
        (branch ? GameCore.TECH_BRANCHES[branch].name : 'žádné') + '.');
    });
  }
  if (level >= 1) {
    add(detail, button('Zbourat úroveň ' + level, () => {
      if (!window.confirm('Zbourat ' + def.name + ' na planetě ' + planet.name +
          ' z úrovně ' + level + ' na ' + (level - 1) +
          '? Uvolní se ' + preview.fields + ' pole a vrátí se část surovin.')) return;
      const r = GameCore.demolishBuilding(state, planet.id, key);
      runAction(r, r.ok ? def.name + ' zbourána na úroveň ' + r.level +
        ', vráceno ' + r.added.naquadah + ' Naq a ' + r.added.trinium + ' Tri.' : '');
    }, 'danger-btn building-demolish'));
  }
}
function renderBuildings() {
  const c = $('buildings-content');
  c.replaceChildren();
  const mine = GameCore.playerPlanets(state);
  if (!mine.some(p => p.id === ui.buildingPlanetId)) ui.buildingPlanetId = mine[0] ? mine[0].id : 'home';
  chips(c, mine.map(p => ({ label:p.name, value:p.id })), ui.buildingPlanetId,
    id => { ui.buildingPlanetId = id; renderBuildings(); });
  const planet = mine.find(p => p.id === ui.buildingPlanetId);
  if (!planet) return;
  const fields = GameCore.planetFields(planet);
  const energy = GameCore.planetEnergy(planet);
  const storage = GameCore.storageStatus(state);
  const specName = planet.spec ? GameCore.PLANET_SPECS[planet.spec].name : 'bez specializace';

  /* Jeden souhrn vybrané planety; specializace a rozpad až po rozbalení. */
  const summary = card(c, planet.name);
  const stats = add(summary, node('div', 'building-summary-stats'));
  const stat = (label, value) => {
    const cell = add(stats, node('div', 'building-stat'));
    add(cell, node('span', '', label));
    add(cell, node('strong', '', value));
  };
  stat('Pole', fields.used + '/' + fields.capacity);
  stat('Energie', (energy.balance >= 0 ? '+' : '') + energy.balance +
    ' (' + energy.supply + '/' + energy.use + ')' + (energy.deficit ? ' ⚠' : ''));
  stat('Specializace', specName);
  stat('Sklad Naq', fmt(storage.naquadah.amount) + '/' + fmt(storage.naquadah.capacity) +
    (storage.naquadah.almostFull ? ' ⚠' : ''));
  stat('Sklad Tri', fmt(storage.trinium.amount) + '/' + fmt(storage.trinium.capacity) +
    (storage.trinium.almostFull ? ' ⚠' : ''));
  stat('Obyvatelé', fmt1(planet.population) + '/' + fmt(GameCore.housingCapacity(state, planet)) + ' tis.');
  if (planet.buildQueue.length) {
    planet.buildQueue.forEach((item, i) => {
      liveText(summary, 'building-queue-line', () => (i === 0 ? 'Staví se: ' : 'Ve frontě: ') +
        GameCore.BUILDINGS[item.building].name + ' · zbývá ' + fmtTime(item.remainingSec));
      if (i === 0) liveProgress(summary, () => 1 - item.remainingSec / Math.max(1, item.totalSec));
    });
  } else add(summary, node('p', 'muted', 'Žádná stavba neběží.'));
  if (fields.overLimit) add(summary, node('p', 'locked-text',
    'Planeta je přes limit polí – další stavby až po zbourání nebo růstu obyvatel.'));
  if (energy.deficit) add(summary, node('p', 'locked-text',
    '⚠ Deficit energie: produkce planety ×' + fmt1(energy.factor) + '. Postav elektrárnu.'));
  if (storage.warning) add(summary, node('p', 'locked-text',
    '⚠ Sklad je téměř plný – přebytek produkce propadá. Postav nebo vylepši sklad.'));
  const toggle = button(ui.buildingSummaryOpen ? 'Skrýt specializaci a detail' : 'Specializace a detail planety',
    () => { ui.buildingSummaryOpen = !ui.buildingSummaryOpen; renderBuildings(); }, 'building-toggle');
  toggle.setAttribute('aria-expanded', ui.buildingSummaryOpen ? 'true' : 'false');
  add(summary, toggle);
  if (ui.buildingSummaryOpen) {
    const breakdown = GameCore.planetProductionBreakdown(state, planet.id);
    const f = breakdown.factors;
    add(summary, node('p', 'muted', 'Produkce +' + fmt1(breakdown.naquadah) + ' Naq/min · +' +
      fmt1(breakdown.trinium) + ' Tri/min. Rozpad: základ ' + fmt1(f.baseNaquadah) + ' Naq / ' +
      fmt1(f.baseTrinium) + ' Tri · brána ×' + fmt1(f.gate) + ' · bonus planety ×' + fmt1(f.planetBonus) +
      ' · hrdina ×' + fmt1(f.hero) + ' · specializace ×' + fmt1(f.specialization) +
      ' · energie ×' + fmt1(f.energy) + ' · rasa ×' + fmt1(f.race) +
      ' · výzkum ×' + fmt1(f.research) + ' · doktrína ×' + fmt1(f.doctrine) +
      ' · morálka ×' + fmt1(f.morale) + '.'));
    add(summary, node('p', 'muted', 'První volba specializace je zdarma. Změna stojí ' +
      GameCore.SPEC_CHANGE_COST.naquadah + ' Naq a ' + GameCore.SPEC_CHANGE_COST.trinium +
      ' Tri, cooldown ' + fmtTime(GameCore.SPEC_COOLDOWN_SEC) + '.'));
    if (planet.specCooldownSec > 0)
      liveText(summary, 'muted', () => 'Další změna specializace za ' + fmtTime(planet.specCooldownSec) + '.');
    GameCore.PLANET_SPEC_KEYS.forEach(specId => {
      const def = GameCore.PLANET_SPECS[specId];
      const line = add(summary, node('div', 'spec-row'));
      const text = add(line, node('span', 'spec-text'));
      add(text, node('strong', '', def.name + (planet.spec === specId ? ' · aktivní' : '')));
      add(text, node('span', 'muted', def.desc + ' Postih: ' + def.penalty));
      const b = button(planet.spec === specId ? 'Aktivní' : 'Zvolit', () => {
        runAction(GameCore.setPlanetSpecialization(state, planet.id, specId),
          'Planeta ' + planet.name + ' je nyní ' + def.name.toLowerCase() + '.');
      }, planet.spec === specId ? 'spec-btn' : 'primary spec-btn');
      b.disabled = planet.spec === specId || planet.specCooldownSec > 0;
      add(line, b);
    });
  }


  /* v35 Správci: plán planety, rezerva, automatický výzkum a přehled. */
  const govStatus = GameCore.governorStatus(state);
  const govRow = govStatus.rows.find(r => r.planetId === planet.id);
  const gov = card(c, 'Správce planety ' + planet.name);
  add(gov, node('p', 'muted', 'Správce sám zařazuje jen stavby podle polí, energie a denního limitu. ' +
    'Armádu správce nevyrábí – jednotky si hromadně zařadíš v záložce Armáda. Nikdy neutratí pod rezervu, ' +
    'jeden slot fronty nechává tobě a nikdy neřeší diplomacii, útoky ani rozhodnutí. Kdykoli ho vypni nebo stav ručně.'));
  chips(gov, Object.keys(GameCore.GOVERNOR_PLANS).map(k => ({
    label: GameCore.GOVERNOR_PLANS[k].name, value: k
  })), govRow ? govRow.plan : 'off', plan => {
    const r = GameCore.setGovernor(state, planet.id, plan);
    runAction(r, r.ok ? r.text : '');
  });
  if (govRow) add(gov, node('p', 'muted', 'Plán: ' + GameCore.GOVERNOR_PLANS[govRow.plan].desc +
    ' · ' + govRow.next + (govRow.queue.length ? ' · ve frontě: ' + govRow.queue.join(', ') : '')));
  const reserveRowN = add(gov, node('div', 'row'));
  add(reserveRowN, node('span', '', 'Rezerva Naquadahu (správci pod ni nesmí)'));
  add(reserveRowN, stepper(govStatus.reserveNaquadah, 250, 0, 10000, v => {
    const r = GameCore.setGovernorSettings(state, { reserveNaquadah: v });
    runAction(r, r.ok ? r.text : '');
  }, ' Naq'));
  const reserveRowT = add(gov, node('div', 'row'));
  add(reserveRowT, node('span', '', 'Rezerva Trinia'));
  add(reserveRowT, stepper(govStatus.reserveTrinium, 100, 0, 10000, v => {
    const r = GameCore.setGovernorSettings(state, { reserveTrinium: v });
    runAction(r, r.ok ? r.text : '');
  }, ' Tri'));
  add(gov, node('p', 'muted', 'Automatický výzkum (jen když fronta stojí, bez fragmentových technologií):'));
  chips(gov, [
    { label: 'Vypnuto', value: 'off' }, { label: 'Vojenský', value: 'military' },
    { label: 'Ekonomika', value: 'economy' }, { label: 'Průzkum', value: 'exploration' }
  ], govStatus.researchBranch, branch => {
    const r = GameCore.setGovernorSettings(state, { researchBranch: branch });
    runAction(r, r.ok ? r.text : '');
  });
  add(gov, node('h4', 'ai-attention-title', 'Přehled správců'));
  govStatus.rows.forEach(r => {
    row(gov, r.name + ' · ' + GameCore.GOVERNOR_PLANS[r.plan].name, r.next);
  });
  if (govStatus.log.length) {
    add(gov, node('h4', 'ai-attention-title', 'Co správci udělali'));
    govStatus.log.slice(0, 5).forEach(entry =>
      add(gov, node('p', 'muted', entry.text)));
  }

  /* Kompaktní řádky budov v kategoriích; detail po ťuknutí na řádek. */
  BUILDING_CATEGORIES.forEach(category => {
    const keys = category.keys.filter(k => GameCore.BUILDINGS[k]);
    if (!keys.length) return;
    const section = card(c, category.name);
    section.classList.add('building-category');
    keys.forEach(key => {
      const def = GameCore.BUILDINGS[key];
      const level = planet.buildings[key] || 0;
      const preview = GameCore.buildingUpgradePreview(state, planet.id, key);
      const expanded = ui.expandedBuilding === key;
      const wrap = add(section, node('div', 'building-item' + (expanded ? ' expanded' : '')));
      const line = add(wrap, node('div', 'building-row'));
      const main = button('', () => {
        ui.expandedBuilding = expanded ? null : key;
        renderBuildings();
      }, 'building-main');
      main.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      add(main, svgIcon(key, 'building-icon'));
      const text = add(main, node('span', 'building-text'));
      add(text, node('strong', '', def.name + ' · lvl ' + level + (def.maxLevel ? '/' + def.maxLevel : '')));
      add(text, node('span', 'muted', BUILDING_SHORT_EFFECT[key] || def.desc));
      const status = liveSpan(text, 'building-status', () => buildingQueueStatus(planet.id, key));
      status.hidden = !buildingQueueStatus(planet.id, key);
      add(text, node('span', 'building-chevron', expanded ? '▴ detail' : '▾ detail'));
      add(line, main);
      const label = preview.blockedReason ? shortBlockReason(preview.blockedReason)
        : (level === 0 ? 'Postavit' : '↑ Vylepšit') + ' · ' + fmt(preview.cost.naquadah) +
          ' Naq / ' + fmt(preview.cost.trinium) + ' Tri';
      const up = button(label, () => {
        runAction(GameCore.startBuilding(state, planet.id, key),
          'Stavba zahájena: ' + def.name + ' na planetě ' + planet.name + '.');
      }, 'primary building-upgrade');
      up.disabled = !!preview.blockedReason;
      if (preview.blockedReason) up.title = preview.blockedReason;
      add(line, up);
      if (expanded) renderBuildingDetail(wrap, planet, key);
    });
  });

  /* Dole: fronty všech planet, šablony a hromadné vylepšení. */
  const overview = card(c, 'Fronty staveb – všechny planety');
  GameCore.allBuildQueues(state).forEach(q => {
    const line = add(overview, node('div', 'queue-overview-row'));
    add(line, node('strong', '', q.name));
    if (q.queue.length) {
      const span = add(line, node('span', 'muted', ''));
      q.queue.forEach((item, i) => {
        liveSpan(span, 'queue-overview-item', () => (i === 0 ? 'Staví se ' : 've frontě ') +
          item.name + ' · ' + fmtTime(item.remainingSec));
      });
    } else add(line, node('span', 'muted', 'nic neběží'));
  });
  const tools = card(c, 'Šablony a hromadné vylepšení');
  add(tools, node('p', 'muted', 'Šablona zařadí doporučené budovy na planetě ' + planet.name +
    ' podle polí, energie a surovin (max 3 ve frontě, denní limit platí).'));
  const toolBtns = add(tools, node('div', 'btn-row'));
  Object.keys(GameCore.BUILD_TEMPLATES).forEach(templateId => {
    add(toolBtns, button('Šablona: ' + GameCore.BUILD_TEMPLATES[templateId].name, () => {
      const r = GameCore.applyBuildingTemplate(state, planet.id, templateId);
      runAction(r, r.ok ? r.text : '');
    }));
  });
  add(tools, button('Vylepšit vše dostupné na této planetě', () => {
    const r = GameCore.upgradeAllBuildings(state, planet.id);
    runAction(r, r.ok ? r.text : '');
  }, 'primary'));
  add(tools, button('Vylepšit vše dostupné na všech planetách', () => {
    const r = GameCore.upgradeAllBuildings(state);
    runAction(r, r.ok ? r.text : '');
  }));
}

function techStatusLabel(status) {
  return { done:'Hotovo', available:'Dostupné', locked:'Zamčené', active:'Probíhá',
           queued:'Ve frontě', 'other-race':'Jiná rasa' }[status] || status;
}

function renderDoctrine(c) {
  const head = card(c, 'Doktrína impéria');
  add(head, node('p', 'muted', 'Doktrína určuje směr impéria: zrychlí svou větev výzkumu a dá bonus, ' +
    'ale jinde má postih. První volba je zdarma, změna stojí ' +
    GameCore.DOCTRINE_CHANGE_COST.naquadah + ' Naq a ' + GameCore.DOCTRINE_CHANGE_COST.trinium +
    ' Tri a má cooldown ' + fmtTime(GameCore.DOCTRINE_COOLDOWN_SEC) + '.'));
  row(head, 'Aktivní doktrína', state.doctrine ? GameCore.DOCTRINES[state.doctrine].name : 'zatím nezvolena');
  if (state.doctrineCooldownSec > 0)
    liveText(head, 'muted', () => 'Doktrínu lze znovu změnit za ' + fmtTime(state.doctrineCooldownSec) + '.');
  Object.keys(GameCore.DOCTRINES).forEach(id => {
    const def = GameCore.DOCTRINES[id];
    const cardEl = card(c, def.name + (state.doctrine === id ? ' · aktivní' : ''));
    if (state.doctrine === id) cardEl.classList.add('selected-card');
    add(cardEl, node('p', '', def.desc));
    add(cardEl, node('p', 'muted', 'Postih: ' + def.penalty));
    if (state.doctrine !== id) {
      const label = state.doctrine
        ? 'Změnit na tuto doktrínu (' + GameCore.DOCTRINE_CHANGE_COST.naquadah + ' Naq / ' +
          GameCore.DOCTRINE_CHANGE_COST.trinium + ' Tri)'
        : 'Zvolit zdarma: ' + def.name;
      const btn = button(label, () => {
        const r = GameCore.chooseDoctrine(state, id);
        runAction(r, 'Doktrína zvolena: ' + def.name + '.');
      }, 'primary');
      btn.disabled = state.doctrineCooldownSec > 0;
      add(cardEl, btn);
    }
  });
}
function renderProjects(c) {
  const head = card(c, 'Průlomové projekty');
  add(head, node('p', 'muted', 'Do projektů investuješ fragmenty z expedic a bitev. Dokončení dá silnou ' +
    'odměnu, další kolo je dražší. Fragmenty máš: ' + fmt(state.techFragments) + '.'));
  const r = add(head, node('div', 'row'));
  add(r, node('span', '', 'Investice najednou'));
  add(r, stepper(ui.projectInvest, 1, 1, 50, v => { ui.projectInvest = v; renderResearch(); }, ' fragmentů'));
  GameCore.PROJECT_KEYS.forEach(id => {
    const proj = GameCore.projectState(state, id);
    const cardEl = card(c, proj.name);
    add(cardEl, node('p', 'muted', proj.desc));
    row(cardEl, 'Odměna', proj.reward);
    row(cardEl, 'Dokončeno', proj.completions + '×');
    liveText(cardEl, '', () => 'Investováno ' + proj.invested + ' / ' + proj.cost +
      ' fragmentů (zbývá ' + proj.remaining + ')');
    liveProgress(cardEl, () => proj.cost ? proj.invested / proj.cost : 0);
    const amount = Math.min(ui.projectInvest, proj.remaining);
    const btn = button('Investovat ' + amount + ' fragmentů', () => {
      const result = GameCore.investProject(state, id, ui.projectInvest);
      runAction(result, result.completed
        ? 'Projekt ' + proj.name + ' dokončen! ' + result.rewardText
        : 'Investováno do projektu ' + proj.name + '.');
    }, 'primary');
    btn.disabled = state.techFragments < 1 || proj.remaining < 1;
    add(cardEl, btn);
  });
}
function renderResearchComparison(c) {
  const cmp = GameCore.researchComparison(state);
  const cardEl = card(c, 'Srovnání výzkumu s AI');
  row(cardEl, 'Tvůj výzkum celkem', cmp.player + ' úrovní');
  row(cardEl, 'Ras před tebou', String(cmp.ahead));
  cmp.rows.slice(0, 8).forEach(r => {
    row(cardEl, r.name + ' (' + GameCore.DOCTRINES[r.doctrine].name.replace(' doktrína', '') + ')',
      r.total + ' úrovní' + (r.aheadBy > 0 ? ' · před tebou o ' + r.aheadBy
        : r.aheadBy < 0 ? ' · za tebou o ' + (-r.aheadBy) : ' · stejně'));
  });
}
function renderScientists(c) {
  const head = card(c, 'Vědci');
  const total = GameCore.scientistTotal(state);
  const alloc = GameCore.scientistAllocation(state);
  const speeds = GameCore.branchSpeeds(state);
  add(head, node('p', 'muted', 'Laboratoře dávají vědce (10 za úroveň laboratoře). Rozděl je mezi větve: ' +
    'rovnoměrně = základní rychlost, soustředění větev zrychlí a ostatní zpomalí. ' +
    'ETA aktivního výzkumu se přepočítá hned.'));
  row(head, 'Vědci celkem', String(total));
  row(head, 'Volní vědci', String(GameCore.scientistFree(state)));
  GameCore.BRANCH_KEYS.forEach(branch => {
    const r = add(head, node('div', 'row'));
    add(r, node('span', '', GameCore.TECH_BRANCHES[branch].name +
      ' (' + fmt1(speeds[branch]) + ' vědy/min)'));
    add(r, stepper(alloc[branch], 1, 0, total, v => {
      const result = GameCore.setScientists(state, branch, v - alloc[branch]);
      if (!result.ok) { notify(result.reason); renderResearch(); return; }
      saveGame(); renderAll();
      notify('Vědci: ' + GameCore.TECH_BRANCHES[branch].name + ' má ' +
        result.allocation[branch] + ' vědců, rychlost ' + fmt1(result.speeds[branch]) + ' vědy/min.');
    }, ' vědců'));
  });
  const spec = card(c, 'Specializace laboratoří');
  const labs = GameCore.playerPlanets(state).filter(pl => (pl.buildings.researchLab || 0) >= 1);
  if (!labs.length) add(spec, node('p', 'muted', 'Žádná laboratoř. Postav výzkumnou laboratoř ve Stavbách.'));
  labs.forEach(pl => {
    add(spec, node('p', '', pl.name + ' · laboratoř úroveň ' + pl.buildings.researchLab +
      ' · zaměření: ' + (pl.labSpec ? GameCore.TECH_BRANCHES[pl.labSpec].name : 'žádné')));
    if (pl.labSpecCooldownSec > 0)
      liveText(spec, 'muted', () => 'Další změna zaměření za ' + fmtTime(pl.labSpecCooldownSec) + '.');
    chips(spec, [
      { label: 'Žádné', value: '' },
      { label: 'Vojenská', value: 'military' },
      { label: 'Ekonomická', value: 'economy' },
      { label: 'Průzkumná', value: 'exploration' }
    ], pl.labSpec || '', branch => {
      const result = GameCore.setLabSpecialization(state, pl.id, branch || null);
      runAction(result, 'Laboratoř na planetě ' + pl.name + ' je zaměřená: ' +
        (branch ? GameCore.TECH_BRANCHES[branch].name : 'žádné') + '.');
    });
  });
  renderResearchComparison(c);
}
function renderResearch() {
  const c = $('research-content');
  c.replaceChildren();
  const head = card(c, 'Výzkum');
  row(head, 'Věda', fmt1(GameCore.sciencePerMinute(state)) + ' / min');
  const speeds = GameCore.branchSpeeds(state);
  row(head, 'Rychlost větví', 'vojenský ' + fmt1(speeds.military) + ' · ekonomika ' +
    fmt1(speeds.economy) + ' · průzkum ' + fmt1(speeds.exploration) + ' vědy/min');
  row(head, 'Doktrína', state.doctrine ? GameCore.DOCTRINES[state.doctrine].name : 'nezvolena (první volba zdarma)');
  row(head, 'Vědci', GameCore.scientistAssigned(state) + ' / ' + GameCore.scientistTotal(state) +
    ' přiřazeno, ' + GameCore.scientistFree(state) + ' volných');
  row(head, 'Laboratoře (součet úrovní)', String(GameCore.labLevels(state)));
  add(head, node('p', 'muted', 'Rychlost větve určují přiřazení vědci, doktrína, specializace laboratoří, ' +
    'inženýr a bonus rasy. Platí se při zařazení. Zrušení z fronty vrací vše, zrušení aktivního výzkumu polovinu. ' +
    'Výzkum běží i po zavření hry.'));
  if (state.researchQueue && state.researchQueue.length) {
    state.researchQueue.forEach((item, index) => {
      const def = GameCore.TECH_BY_ID[item.techId];
      const line = add(head, node('div', 'queue-line'));
      const label = add(line, node('span', '', ''));
      const updateLabel = () => {
        const v = (index === 0 ? 'Probíhá: ' : 'Ve frontě ' + index + ': ') +
          (def ? def.name : item.techId) + ' – zbývá ' + fmtTime(item.remainingSec);
        if (label.isConnected && label.textContent !== v) label.textContent = v;
      };
      updateLabel(); liveUpdaters.push(updateLabel);
      add(line, button('Zrušit', () => {
        const r = GameCore.cancelResearch(state, index);
        runAction(r, 'Výzkum zrušen. Vráceno ' + fmt(r.refund.naquadah) + ' Naq / ' +
          fmt(r.refund.trinium) + ' Tri' + (r.refund.fragments ? ' / ' + r.refund.fragments + ' fragmentů' : '') + '.');
      }, 'secondary'));
      if (index === 0) liveProgress(head, () => 1 - item.remainingSec / Math.max(1, item.totalSec));
    });
  } else add(head, node('p', 'muted', 'Žádný výzkum neběží. Vyber technologii níže.'));

  chips(c, [
    { label: 'Strom', value: 'tree' },
    { label: 'Doktrína', value: 'doctrine' },
    { label: 'Projekty', value: 'projects' },
    { label: 'Vědci', value: 'scientists' }
  ], ui.researchTab, tab => { ui.researchTab = tab; renderResearch(); });
  if (ui.researchTab === 'doctrine') { renderDoctrine(c); return; }
  if (ui.researchTab === 'projects') { renderProjects(c); return; }
  if (ui.researchTab === 'scientists') { renderScientists(c); return; }

  chips(c, [
    { label: 'Vojenský', value: 'military' },
    { label: 'Ekonomika', value: 'economy' },
    { label: 'Průzkum', value: 'exploration' },
    { label: 'Speciální rasy', value: 'race' }
  ], ui.researchBranch, branch => { ui.researchBranch = branch; renderResearch(); });

  const techs = GameCore.TECHS.filter(def => ui.researchBranch === 'race'
    ? def.branch === 'race' && def.raceId === state.raceId
    : def.branch === ui.researchBranch);
  techs.forEach((def, index) => {
    if (index > 0) add(c, node('div', 'tech-arrow', '↓'));
    const info = GameCore.techStatus(state, def.id);
    const cost = GameCore.researchCost(state, def.id);
    const cardEl = card(c, '');
    cardEl.classList.add('tech-card', 'tech-' + info.status);
    const title = add(cardEl, node('p', 'icon-line'));
    add(title, svgIcon('research', 'inline-icon'));
    add(title, node('strong', '', def.name + ' · úroveň ' + info.level + '/' + def.maxLevel));
    const tags = add(cardEl, node('p', ''));
    add(tags, node('span', 'tag ' + (info.status === 'done' ? 'player' : info.status === 'locked' ? 'ai' : 'neutral'),
      techStatusLabel(info.status) + (info.queued ? ' (' + info.queued + '×)' : '')));
    if (def.unlock) add(tags, node('span', 'tag', 'Odemkne: ' + def.unlock));
    add(cardEl, node('p', 'muted', def.desc + '.'));
    row(cardEl, 'Účinek', def.effect);
    if (def.prereq.length) {
      row(cardEl, 'Předpoklady', def.prereq.map(pair =>
        GameCore.TECH_BY_ID[pair[0]].name + ' úroveň ' + pair[1] +
        ' (máš ' + GameCore.projectedResearchLevel(state, pair[0]) + ')').join(', '));
    }
    if (cost.reverseDiscount > 0 && info.status !== 'done')
      add(cardEl, node('p', 'muted', 'Reverzní inženýrství: sleva ' +
        Math.round(cost.reverseDiscount * 100) + ' % na cenu i čas této úrovně.'));
    if (info.status !== 'done') {
      row(cardEl, 'Další úroveň', fmt(cost.naquadah) + ' Naq / ' + fmt(cost.trinium) + ' Tri' +
        (cost.fragments ? ' / ' + cost.fragments + ' fragmentů' : '') + ' · ' + fmtTime(cost.timeSec));
      const canQueue = info.status !== 'locked' && info.projectedLevel < def.maxLevel &&
        state.researchQueue.length < 4;
      const label = !state.researchQueue.length ? 'Začít výzkum: ' + def.name
        : 'Přidat do fronty: ' + def.name;
      const btn = button(label, () => {
        const r = GameCore.enqueueResearch(state, def.id);
        runAction(r, (r.active ? 'Výzkum zahájen: ' : 'Přidáno do fronty výzkumu: ') + def.name +
          ' (' + fmtTime(r.cost.timeSec) + ').');
      }, 'primary');
      btn.disabled = !canQueue;
      add(cardEl, btn);
      if (info.status === 'locked') {
        add(cardEl, node('p', 'locked-text', 'Zamčené – chybí ' +
          info.missing.map(m => m.name + ' úroveň ' + m.level).join(', ') + '.'));
      }
    }
  });
}

function missionLabel(mission) {
  const target = state.planets.find(p => p.id === mission.targetId);
  const label = GameCore.MISSION_TYPES[mission.type] || 'Mise';
  if (mission.type === 'expedition') return label + ' – ' + (mission.anomalyName || 'anomálie');
  return label + ' – ' + (target ? target.name : '?');
}
function renderMissionLine(parent, mission, withRecall) {
  const wrap = add(parent, node('div', 'mission-line'));
  add(wrap, node('strong', '', missionLabel(mission)));
  const unitCount = GameCore.UNIT_KEYS.reduce((s, k) => s + ((mission.units && mission.units[k]) || 0), 0);
  liveText(wrap, 'muted', () => (mission.phase === 'returning'
      ? (mission.recalled ? 'Odvolána, návrat za ' : 'Návrat domů za ')
      : 'Přílet za ') + fmtTime(mission.remainingSec) +
    (unitCount ? ' · ' + unitCount + ' jednotek' : '') +
    (mission.settlers ? ' · ' + mission.settlers + ' tis. osadníků' : '') +
    (mission.risk ? ' · riziko ' + GameCore.RISK_LABEL[mission.risk] : ''));
  liveProgress(wrap, () => 1 - mission.remainingSec / Math.max(1, mission.totalSec));
  if (withRecall && mission.phase === 'outbound') {
    add(wrap, button('Odvolat flotilu', () => {
      const r = GameCore.recallMission(state, mission.id);
      runAction(r, 'Flotila odvolána, návrat za ' + fmtTime(r.returnSec || 0) + '. Palivo se nevrací.');
    }));
  }
  return wrap;
}
function renderMissions(c) {
  if (state.pendingAttacks.length) {
    const radar = card(c, 'Radar – cizí flotily');
    radar.classList.add('radar-warn');
    state.pendingAttacks.forEach(atk => {
      const planet = state.planets.find(p => p.id === atk.planetId);
      const aiRace = GameCore.raceById(atk.raceId);
      liveText(radar, '', () => '⚠ ' + (aiRace ? aiRace.name : 'AI') + ' míří na ' +
        (planet ? planet.name : '?') + ' (' +
        (GameCore.radarPowerKnown(state) ? 'síla ~' + atk.power : 'síla neznámá – senzory lvl 2') +
        '), přílet za ' + fmtTime(atk.remainingSec) +
        '. Tvá obrana: ' + fmt(GameCore.defensePower(state, planet)) +
        '. Pošli posilu níže, nebo vyjednávej v AI → Rasy.');
    });
  }
  const active = card(c, 'Aktivní mise');
  if (!state.missions.length) add(active, node('p', 'muted',
    'Žádná mise neběží. Útok, průzkum a kolonizace vysíláš v Planetách, expedice a posily tady.'));
  state.missions.forEach(m => renderMissionLine(active, m, true));

  const expeditions = card(c, 'Expedice k anomáliím');
  const available = GameCore.expeditionShipsAvailable(state);
  add(expeditions, node('p', 'muted', 'Lodě k dispozici (rezerva + flotily): ' + available +
    '. Silnější expedice a hrdina zvyšují kořist a snižují ztráty.'));
  const shipRow = add(expeditions, node('div', 'row'));
  add(shipRow, node('span', '', 'Počet lodí'));
  add(shipRow, stepper(ui.expeditionShips, 1, 1, 20,
    v => { ui.expeditionShips = v; renderArmy(); }, ' lodí'));
  add(expeditions, node('p', 'muted', 'Hrdina na expedici:'));
  chips(expeditions, [{ label: 'Bez hrdiny', value: '' }]
    .concat(state.heroes.map(h => ({ label: h.name + ' (lvl ' + h.level + ')', value: h.id }))),
    ui.expeditionHeroId, id => { ui.expeditionHeroId = id; renderArmy(); });
  const source = GameCore.playerPlanets(state)[0];
  state.anomalies.forEach(anomaly => {
    const quote = GameCore.travelQuote(state, GameCore.planetCoords(state, source.id),
      { x: anomaly.x, y: anomaly.y, galaxy: anomaly.galaxy },
      { heroId: ui.expeditionHeroId || null, expedition: true });
    add(expeditions, node('p', '', '✦ ' + anomaly.name + ' – ' + anomaly.desc));
    liveText(expeditions, 'muted', () => anomaly.galaxy + ' · riziko ' + GameCore.RISK_LABEL[anomaly.risk] +
      ' · možná kořist: ' + anomaly.lootHint + ' · ' + travelText(quote, true) +
      ' · zmizí za ' + fmtTime(anomaly.expiresInSec));
    const btn = button('Vyslat expedici (' + ui.expeditionShips + ' lodí)', () => {
      const r = GameCore.launchExpedition(state, anomaly.id, ui.expeditionShips,
        ui.expeditionHeroId || null, source.id);
      runAction(r, 'Expedice letí k ' + anomaly.name + ', přílet za ' + fmtTime(r.travelSec || 0) + '.');
    }, 'primary');
    btn.disabled = available < ui.expeditionShips;
    add(expeditions, btn);
  });

  const reinforce = card(c, 'Posila na vlastní planetu');
  add(reinforce, node('p', 'muted',
    'Přesune celou flotilu na tvou planetu, kde bude hlídat jako posádka. Cestou nebrání domov.'));
  chips(reinforce, state.fleets.map(f => ({
    label: f.name + ' (síla ' + fmt(GameCore.fleetPower(state, f)) + ')', value: f.id
  })), ui.reinforceFleetId, id => { ui.reinforceFleetId = id; renderArmy(); });
  const targets = GameCore.playerPlanets(state).filter(p => p.id !== source.id);
  if (!targets.length) add(reinforce, node('p', 'muted', 'Nejdřív kolonizuj další planetu.'));
  else {
    if (!targets.some(p => p.id === ui.reinforceTargetId)) ui.reinforceTargetId = targets[0].id;
    chips(reinforce, targets.map(p => ({ label: p.name, value: p.id })),
      ui.reinforceTargetId, id => { ui.reinforceTargetId = id; renderArmy(); });
    const fleet = state.fleets.find(f => f.id === ui.reinforceFleetId) || state.fleets[0];
    const quote = GameCore.missionQuote(state, source.id, ui.reinforceTargetId,
      { units: fleet.units, fleetId: fleet.id });
    add(reinforce, node('p', '', 'Posila: ' + travelText(quote, false) + '.'));
    add(reinforce, button('Vyslat posilu', () => {
      const r = GameCore.launchReinforce(state, ui.reinforceFleetId, ui.reinforceTargetId, source.id);
      runAction(r, 'Posila letí, přílet za ' + fmtTime(r.travelSec || 0) + '.');
    }, 'primary'));
  }
}
function renderMissionHistory(c) {
  const history = card(c, 'Historie misí');
  if (!state.missionHistory.length) add(history, node('p', 'muted',
    'Zatím žádné zprávy z misí. Výsledky expedic, průzkumů, útoků, kolonizací a obrany se objeví tady.'));
  state.missionHistory.slice(0, 30).forEach(entry => {
    const el = add(history, node('div', 'log-entry'));
    add(el, node('strong', '', entry.title));
    add(el, node('p', '', entry.text));
    const when = new Date(entry.time);
    if (!Number.isNaN(when.getTime())) add(el, node('small', '', when.toLocaleString('cs-CZ')));
  });
}

function renderArmy() {
  const c = $('army-content');
  c.replaceChildren();
  chips(c, [
    { label: 'Jednotky', value: 'units' },
    { label: 'Mise' + (state.missions.length ? ' (' + state.missions.length + ')' : ''), value: 'missions' },
    { label: 'Historie', value: 'history' }
  ], ui.armyTab, tab => { ui.armyTab = tab; renderArmy(); });
  if (ui.armyTab === 'missions') { renderMissions(c); return; }
  if (ui.armyTab === 'history') { renderMissionHistory(c); return; }
  const cap = GameCore.unitCapacity(state);
  const usedBarracks = GameCore.totalUnits(state, 'infantry');
  const usedShipyard = GameCore.totalUnits(state, 'universal') + GameCore.totalUnits(state, 'ship') + GameCore.totalUnits(state, 'capital');
  const head = card(c, 'Stav armády');
  row(head, 'Pěchota (kasárny)', usedBarracks + ' / ' + cap.barracks);
  row(head, 'Stroje a lodě (loděnice)', usedShipyard + ' / ' + cap.shipyard);
  row(head, 'Žold', fmt1(GameCore.upkeepPerMinute(state)) + ' Naq / min');
  row(head, 'Morálka', fmt(state.morale) + ' %');
  if (state.unitQueue.length) {
    state.unitQueue.forEach(item => {
      const planet = item.planetId ? state.planets.find(pl => pl.id === item.planetId) : null;
      liveText(head, '', () => 'Výroba: ' + item.amount + '× ' +
        GameCore.unitName(state, item.unit) + (planet ? ' (' + planet.name + ')' : '') +
        ' – zbývá ' + fmtTime(item.remainingSec));
      liveProgress(head, () => 1 - item.remainingSec / Math.max(1, item.totalSec));
    });
  }

  /* v35.1 Hromadná výroba: náhled ceny/kapacity/žoldu/času, jedno potvrzení. */
  const bulk = card(c, 'Hromadná výroba');
  add(bulk, node('p', 'muted', 'Správce budov armádu nevyrábí. Tady zařadíš celou dávku najednou, ' +
    'rozdělenou mezi vhodné planety, nebo na jednu vybranou. Nic se nezařadí částečně.'));
  chips(bulk, GameCore.UNIT_KEYS.map(key => ({
    label: GameCore.unitName(state, key), value: key
  })), ui.bulkUnit, key => { ui.bulkUnit = key; ui.bulkPlanetId = 'all'; renderArmy(); });
  const bulkDef = GameCore.UNITS[ui.bulkUnit];
  const bulkRow = add(bulk, node('div', 'row'));
  add(bulkRow, node('span', '', 'Množství'));
  add(bulkRow, stepper(ui.bulkQty, ui.bulkUnit === 'infantry' ? 5 : 1, 1, 500,
    v => { ui.bulkQty = v; renderArmy(); }, ' ks'));
  chips(bulk, [10, 25, 50, 100].map(n => ({ label: n + ' ks', value: n })),
    ui.bulkQty, n => { ui.bulkQty = n; renderArmy(); });
  const suitable = GameCore.bulkSuitablePlanets(state, ui.bulkUnit);
  chips(bulk, [{ label: 'Rozdělit mezi planety', value: 'all' }]
    .concat(suitable.map(pl => ({ label: pl.name, value: pl.id }))),
    ui.bulkPlanetId, id => { ui.bulkPlanetId = id; renderArmy(); });
  const quote = GameCore.bulkRecruitQuote(state, ui.bulkUnit, ui.bulkQty, ui.bulkPlanetId);
  row(bulk, 'Celková cena', fmt(quote.cost.naquadah) + ' Naq / ' + fmt(quote.cost.trinium) + ' Tri');
  if (quote.capacity) row(bulk, 'Kapacita (' + (bulkDef.cap === 'barracks' ? 'kasárny' : 'loděnice') + ')',
    quote.capacity.used + ' / ' + quote.capacity.cap + ' · volno ' + quote.capacity.free);
  row(bulk, 'Žold navíc', '+' + fmt1(quote.upkeepPerMinute) + ' Naq / min');
  row(bulk, 'Dokončení celé dávky za', fmtTime(quote.finishSec));
  if (quote.distribution.length)
    add(bulk, node('p', 'muted', 'Rozdělení: ' +
      quote.distribution.map(d => d.name + ' ' + d.amount + '×').join(', ') + '.'));
  if (!quote.ok) add(bulk, node('p', 'locked-text', quote.reason));
  const bulkBtn = button('Zařadit ' + ui.bulkQty + '× ' + GameCore.unitName(state, ui.bulkUnit) +
    ' (' + fmt(quote.cost.naquadah) + ' Naq / ' + fmt(quote.cost.trinium) + ' Tri)', () => {
    const r = GameCore.bulkRecruit(state, ui.bulkUnit, ui.bulkQty, ui.bulkPlanetId);
    runAction(r, r.ok ? r.text : '');
  }, 'primary');
  bulkBtn.disabled = !quote.ok;
  add(bulk, bulkBtn);

  const recruit = card(c, 'Budovat jednotky');
  GameCore.UNIT_KEYS.forEach(key => {
    const def = GameCore.UNITS[key];
    const qty = ui.recruitQty[key];
    const unitTitle = add(recruit, node('p', 'icon-line'));
    add(unitTitle, svgIcon(key, 'inline-icon'));
    add(unitTitle, node('strong', '', GameCore.unitName(state, key) + ' (' + def.name + ')'));
    add(recruit, node('p', 'muted', 'Útok ' + def.attack + ' · obrana ' + def.defense + ' · HP ' + def.hp +
      ' · ' + fmt(def.costN) + ' Naq / ' + fmt(def.costT) + ' Tri za kus · ' + fmtTime(def.timeSec) + ' / kus'));
    const unlocked = GameCore.isUnitUnlocked(state, key);
    if (!unlocked) add(recruit, node('p', 'locked-text', 'Zamčeno – vyzkoumej ' +
      GameCore.TECH_BY_ID[def.requiresTech].name + ' ve Výzkumu (vojenská větev).'));
    const r = add(recruit, node('div', 'row'));
    add(r, node('span', '', 'Počet'));
    add(r, stepper(qty, key === 'infantry' ? 5 : 1, 1, 50, v => { ui.recruitQty[key] = v; renderArmy(); }, ' ks'));
    const recruitBtn = button('Vyrobit ' + qty + '× ' + GameCore.unitName(state, key) +
      ' (' + fmt(def.costN * qty) + ' Naq / ' + fmt(def.costT * qty) + ' Tri)', () => {
      runAction(GameCore.recruitUnit(state, key, qty), 'Výroba zahájena: ' + qty + '× ' + GameCore.unitName(state, key) + '.');
    }, 'primary');
    recruitBtn.disabled = !unlocked;
    add(recruit, recruitBtn);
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
  add(fleets, node('p', 'muted', 'Útočit můžeš v záložce Planety. Flotila na misi nebrání domov, dokud se nevrátí.'));
}

function resourceName(key) { return key === 'naquadah' ? 'Naquadah' : 'Trinium'; }
function initials(name) {
  return name.replace(/[^A-Za-zÁ-Žá-ž ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2)
    .map(w => w[0].toUpperCase()).join('') || '?';
}
function heroBonusText(hero) {
  const def = GameCore.HERO_ROLES[hero.role];
  const scale = 1 + (hero.level - 1) * 0.25;
  const labels = { production:'výroba', buildSpeed:'rychlost staveb', recruitSpeed:'výroba jednotek',
    research:'výzkum', trade:'obchodní ceny', diplomacy:'diplomacie', attack:'útok',
    defense:'obrana', colonize:'sleva kolonizace' };
  const parts = Object.keys(labels).filter(k => def[k])
    .map(k => labels[k] + ' +' + Math.round(def[k] * scale * 100) + ' %');
  if (def.morale) parts.push('morálka +' + Math.round(def.morale * scale));
  return parts.join(' · ');
}
function assignmentText(hero) {
  const a = hero.assignment;
  if (a.type === 'empire') return 'celé impérium';
  if (a.type === 'planet') {
    const p = state.planets.find(pl => pl.id === a.targetId);
    return 'planeta ' + (p ? p.name : '?');
  }
  if (a.type === 'fleet') {
    const f = state.fleets.find(fl => fl.id === Number(a.targetId));
    return 'flotila ' + (f ? f.name : '?');
  }
  return 'nepřiřazen';
}

/* v32 portréty: 4 sprite sheety 5 sloupců (role) × 4 řádky (rasy), 80 tváří.
   Pořadí ras odpovídá řádkům sheetů; permutace sloupců jen ladí tvář ke jménu
   (např. Noxové Anteaus/Lya), každý hrdina rasy má vlastní tvář. */
const HERO_PORTRAIT_RACES = ['earth','goauld','wraith','tollan','optric','aschen','genii','travelers',
  'outcasts','asgard','ancient','ori','replicator','tokra','jaffa','nox'];
const HERO_PORTRAIT_COLS = {
  goauld:[1,0,3,2,4], wraith:[1,0,2,3,4], ancient:[1,0,2,3,4], ori:[1,2,3,0,4],
  replicator:[4,1,2,3,0], jaffa:[3,0,1,2,4], nox:[1,0,2,3,4]
};
function heroPortrait(hero) {
  const sheets = window.HERO_PORTRAITS || [];
  if (!sheets.length) return null;
  const raceId = hero.raceId || state.raceId || 'earth';
  let idx = HERO_PORTRAIT_RACES.indexOf(raceId);
  if (idx < 0) { /* nová/emergentní rasa: stabilní archetyp podle id, nikdy prázdno */
    let hash = 0;
    for (const ch of String(raceId)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    idx = hash % HERO_PORTRAIT_RACES.length;
  }
  const roleIdx = Math.max(0, GameCore.HERO_ROLE_KEYS.indexOf(hero.role));
  const cols = HERO_PORTRAIT_COLS[HERO_PORTRAIT_RACES[idx]];
  const col = cols ? cols[roleIdx] : roleIdx;
  const row = idx % 4;
  return { src: sheets[Math.floor(idx / 4)], col, row };
}
function heroAvatar(hero) {
  const avatar = node('div', 'avatar', initials(hero.name));
  avatar.style.backgroundColor = raceColor(state.raceId);
  avatar.setAttribute('role', 'img');
  avatar.setAttribute('aria-label', 'Portrét hrdiny ' + hero.name);
  const portrait = heroPortrait(hero);
  if (portrait) {
    avatar.classList.add('avatar-portrait');
    avatar.style.backgroundImage = 'url("' + portrait.src + '")';
    avatar.style.backgroundPosition = (portrait.col * 25) + '% ' + (portrait.row * 100 / 3) + '%';
    const probe = new Image();
    probe.onerror = () => { /* fallback: písmena na barevném kruhu */
      avatar.classList.remove('avatar-portrait');
      avatar.style.backgroundImage = '';
    };
    probe.src = portrait.src;
  }
  return avatar;
}
function heroLine(hero) {
  const wrap = node('div', 'hero-line');
  add(wrap, heroAvatar(hero));
  const body = add(wrap, node('div', 'hero-body'));
  add(body, node('strong', '', hero.name + ' · úroveň ' + hero.level));
  add(body, node('span', 'muted', GameCore.HERO_ROLES[hero.role].name + ' – ' + assignmentText(hero)));
  add(body, node('span', 'bonus-text', heroBonusText(hero)));
  const bar = add(body, node('div', 'progress'));
  const fill = add(bar, node('i', ''));
  fill.style.width = hero.level >= 10 ? '100%' : Math.round(hero.xp / (hero.level * 100) * 100) + '%';
  add(body, node('small', 'muted', hero.level >= 10 ? 'max. úroveň' : 'XP ' + Math.floor(hero.xp) + ' / ' + (hero.level * 100)));
  return wrap;
}
function renderHeroes() {
  const c = $('heroes-content');
  c.replaceChildren();
  const bonuses = GameCore.heroBonuses(state);
  const head = card(c, 'Tvoji hrdinové');
  add(head, node('p', 'muted', 'Aktivní mohou být nejvýš 3. Bonusy se skutečně počítají do výroby, staveb, výzkumu, obchodu i boje a rostou s úrovní.'));
  row(head, 'Aktivní', GameCore.activeHeroes(state).length + ' / 3');
  row(head, 'Bonus výroby (impérium)', '+' + Math.round(bonuses.production * 100) + ' %');
  row(head, 'Bonus výzkumu', '+' + Math.round(bonuses.research * 100) + ' %');
  row(head, 'Bonus obchodu', '+' + Math.round(bonuses.trade * 100) + ' %');
  state.heroes.forEach(hero => {
    const cardEl = card(c, '');
    add(cardEl, heroLine(hero));
    const ability = GameCore.HERO_ABILITIES[hero.role];
    if (hero.injuredSec > 0)
      liveText(cardEl, 'locked-text', () => 'Zraněný – odpočinek ještě ' + fmtTime(hero.injuredSec) + ', bonusy neplatí.');
    add(cardEl, node('p', 'muted', 'Schopnost: ' + ability.name + ' – ' + ability.desc));
    const abilityBtn = button(hero.abilityCooldownSec > 0
      ? 'Schopnost za ' + fmtTime(hero.abilityCooldownSec) : 'Použít: ' + ability.name, () => {
      const r = GameCore.useHeroAbility(state, hero.id); runAction(r, r.ok ? r.text : '');
    }, 'primary');
    abilityBtn.disabled = hero.injuredSec > 0 || hero.abilityCooldownSec > 0;
    add(cardEl, abilityBtn);
    const equipped = Object.keys(hero.equipment || {});
    add(cardEl, node('p', 'muted', equipped.length
      ? 'Vybavení: ' + equipped.map(slot => GameCore.EQUIPMENT[hero.equipment[slot]].name +
          ' (' + GameCore.EQUIPMENT[hero.equipment[slot]].desc + ')').join(' · ')
      : 'Vybavení: žádné. Získáš ho z expedic a schopnosti Průzkumníka.'));
    const equipBtns = add(cardEl, node('div', 'btn-row'));
    Object.keys(state.equipmentInventory || {}).forEach(itemKey => {
      add(equipBtns, button('Nasadit ' + GameCore.EQUIPMENT[itemKey].name + ' ×' + state.equipmentInventory[itemKey], () => {
        const r = GameCore.equipHero(state, hero.id, itemKey); runAction(r, r.ok ? r.text : '');
      }));
    });
    equipped.forEach(slot => {
      add(equipBtns, button('Sundat ' + GameCore.EQUIPMENT[hero.equipment[slot]].name, () => {
        const r = GameCore.unequipHero(state, hero.id, slot); runAction(r, r.ok ? r.text : '');
      }));
    });
    add(cardEl, node('p', 'muted', 'Přiřadit na:'));
    const options = [{ label: 'Impérium', value: 'empire:' }]
      .concat(GameCore.playerPlanets(state).map(p => ({ label: p.name, value: 'planet:' + p.id })))
      .concat(state.fleets.map(f => ({ label: f.name, value: 'fleet:' + f.id })))
      .concat([{ label: 'Odvolat', value: 'none:' }]);
    const current = hero.assignment.type + ':' + (hero.assignment.targetId || '');
    chips(cardEl, options, current, value => {
      const parts = value.split(':');
      runAction(GameCore.assignHero(state, hero.id, parts[0], parts[1] || null),
        hero.name + ' – přiřazení změněno.');
    });
  });
  const pool = GameCore.heroPool(state);
  if (pool.length) {
    const recruit = card(c, 'Naverbovat hrdinu');
    const cost = GameCore.heroRecruitCost(state);
    add(recruit, node('p', 'muted', 'Cena: ' + fmt(cost.naquadah) + ' Naq / ' + fmt(cost.trinium) + ' Tri' +
      (cost.fragments ? ' / ' + cost.fragments + ' fragmentů' : '') + '.'));
    pool.forEach(def => {
      const fake = { ...def, level: 1, xp: 0, assignment: { type: 'none', targetId: null } };
      add(recruit, heroLine(fake));
      add(recruit, button('Naverbovat: ' + def.name, () => {
        runAction(GameCore.recruitHero(state, def.id), def.name + ' se připojil k tvému impériu. Přiřaď ho výše.');
      }, 'primary'));
    });
  }
}

function relationClass(relation) { return relation >= 25 ? 'rel-good' : relation <= -25 ? 'rel-bad' : 'rel-mid'; }
function pendingOffers() {
  return state.messages.filter(msg => msg.offer && msg.status === 'pending');
}
function openAiSubtab(tab, raceId) {
  ui.aiTab = tab;
  if (raceId) ui.expandedRaceId = raceId;
  if (ui.tab === 'ai') renderAi();
  else switchTab('ai');
}
function renderAiSummary(c) {
  const ranking = GameCore.raceRanking(state, 'score');
  const wars = state.aiFactions.filter(f => f.status === 'war').length;
  const pacts = state.aiFactions.filter(f =>
    ['nonaggression', 'trade', 'alliance'].includes(f.status)).length;
  const offers = pendingOffers();
  const summary = card(c, 'Přehled AI');
  const stats = add(summary, node('div', 'ai-summary-stats'));
  [['Tvé pořadí', ranking.playerRank + ' z ' + ranking.total],
   ['Války', String(wars)],
   ['Pakty a aliance', String(pacts)],
   ['Nové zprávy', String(offers.length)]].forEach(item => {
    const stat = add(stats, node('div', 'building-stat'));
    add(stat, node('span', '', item[0]));
    add(stat, node('strong', '', item[1]));
  });

  const attention = [];
  state.pendingAttacks.forEach(atk => {
    const race = GameCore.raceById(atk.raceId);
    const planet = state.planets.find(p => p.id === atk.planetId);
    attention.push({
      label: '⚠ ' + (race ? race.name : 'AI rasa') + ' míří na ' + (planet ? planet.name : 'tvou planetu'),
      detail: () => 'Přílet za ' + fmtTime(Math.max(0, atk.remainingSec || 0)) + ' · obrana ' +
        fmt(GameCore.defensePower(state, planet)),
      action: () => { ui.armyTab = 'missions'; switchTab('army'); }
    });
  });
  offers.slice(0, 3).forEach(msg => {
    attention.push({
      label: '✉ ' + msg.title,
      detail: 'Čeká na přijetí, smlouvání nebo odmítnutí.',
      action: () => openAiSubtab('messages')
    });
  });
  if (state.pendingSecession) {
    const planet = state.planets.find(p => p.id === state.pendingSecession.planetId);
    attention.push({
      label: '⚠ Kolonie ' + (planet ? planet.name : '') + ' hrozí odtržením',
      detail: () => 'Rozhodni do ' + fmtTime(state.pendingSecession ? state.pendingSecession.remainingSec : 0) + ' na Domů.',
      action: () => switchTab('home')
    });
  }
  if (GameCore.pendingEvent(state)) {
    attention.push({
      label: '⚠ Událost čeká na rozhodnutí',
      detail: GameCore.pendingEvent(state).title,
      action: () => switchTab('home')
    });
  }
  const campaign = GameCore.campaignStatus(state);
  if (campaign.pendingChoice) {
    attention.push({
      label: '⚠ Kampaň čeká na rozhodnutí',
      detail: campaign.pendingChoice.title || 'Morální volba v kampani.',
      action: () => switchTab('campaign')
    });
  }
  const galaxy = GameCore.galaxyStatus(state);
  galaxy.decisions.forEach(d => attention.push({
    label: '⚠ ' + d.title, detail: d.text, action: () => switchTab('home') }));
  if (state.newRaces && state.newRaces.length) {
    const latest = state.newRaces[state.newRaces.length - 1];
    attention.push({
      label: '✦ Nová rasa: ' + latest.name,
      detail: latest.originLabel + ' · domov ' + latest.home,
      action: () => openAiSubtab('races', latest.id)
    });
  }

  add(summary, node('h4', 'ai-attention-title', 'Potřebuje pozornost'));
  if (!attention.length) {
    add(summary, node('p', 'muted', 'Nic nehrozí a žádné nabídky ani rozhodnutí nečekají.'));
    return;
  }
  attention.slice(0, 6).forEach(item => {
    const line = button('', item.action, 'attention-line');
    const text = add(line, node('span', 'attention-text'));
    add(text, node('strong', '', item.label));
    if (typeof item.detail === 'function') liveSpan(text, 'muted', item.detail);
    else add(text, node('span', 'muted', item.detail));
    add(line, node('span', 'attention-chevron', '›'));
    add(summary, line);
  });
  if (attention.length > 6)
    add(summary, node('p', 'muted', 'A dalších ' + (attention.length - 6) + ' upozornění v podzáložkách níže.'));
}
function renderAi() {
  const c = $('ai-content');
  c.replaceChildren();
  if (!['races', 'galaxy', 'trade', 'messages', 'ranking'].includes(ui.aiTab)) ui.aiTab = 'races';
  renderAiSummary(c);
  const subtabs = chips(c, [
    { label: 'Rasy', value: 'races' },
    { label: 'Galaxie', value: 'galaxy' },
    { label: 'Obchod', value: 'trade' },
    { label: 'Zprávy' + (pendingOffers().length ? ' (' + pendingOffers().length + ')' : ''), value: 'messages' },
    { label: 'Žebříček', value: 'ranking' }
  ], ui.aiTab, tab => { ui.aiTab = tab; renderAi(); });
  subtabs.classList.add('ai-subtabs');
  if (ui.aiTab === 'galaxy') renderGalaxy(c);
  else if (ui.aiTab === 'trade') renderTrade(c);
  else if (ui.aiTab === 'ranking') renderRanking(c);
  else if (ui.aiTab === 'messages') renderMessages(c);
  else renderRaces(c);
}

function renderRanking(c) {
  const head = card(c, 'Žebříček ras');
  const sortChips = chips(head, Object.keys(GameCore.RANKING_SORTS).map(k => ({
    label: GameCore.RANKING_SORTS[k], value: k
  })), ui.rankingSort, sort => { ui.rankingSort = sort; renderAi(); });
  sortChips.classList.add('ranking-sort-chips');
  const ranking = GameCore.raceRanking(state, ui.rankingSort);
  row(head, 'Tvoje pořadí', ranking.playerRank + ' z ' + ranking.total);
  row(head, 'Vede', ranking.leader ? ranking.leader.name : '—');
  ranking.rows.forEach(r => {
    const item = add(head, node('div', 'ranking-item' + (r.isPlayer ? ' selected-card' : '')));
    const line = add(item, node('div', 'ranking-line'));
    const dot = add(line, node('span', 'race-dot'));
    dot.style.background = raceColor(r.raceId);
    const trend = r.trend > 0 ? ' ▲' + r.trend : r.trend < 0 ? ' ▼' + Math.abs(r.trend) : '';
    add(line, node('span', 'ranking-name', r.rank + '. ' + r.name + (r.isPlayer ? ' (ty)' : '') + trend));
    add(line, node('strong', 'ranking-score', fmt(r.score) + ' b.'));
    add(item, node('p', 'muted ranking-detail', 'planety ' + r.planets + ' · obyvatelé ' + fmt(r.population) +
      ' tis. · armáda ' + fmt(r.army) + ' · výzkum ' + r.research +
      ' · ekonomika ' + fmt(r.economy) +
      (ui.rankingSort !== 'score' ? ' · celkové pořadí ' + r.scoreRank + '.' : '')));
  });
}

function renderStatsHome(parent) {
  const stats = GameCore.statistics(state);
  const head = card(parent, 'Statistiky a úspěchy');
  row(head, 'Hegemonie a pořadí', stats.hegemony + ' % · ' + stats.rank + ' z ' + stats.races);
  row(head, 'Bitvy', stats.battlesWon + ' výher / ' + stats.battlesLost + ' proher');
  row(head, 'Úspěchy', stats.achievements + ' / ' + GameCore.ACHIEVEMENTS.length);
  const toggle = button(ui.statsOpen ? 'Skrýt detail statistik' : 'Zobrazit detail statistik a úspěchů',
    () => { ui.statsOpen = !ui.statsOpen; renderHome(); }, 'building-toggle');
  toggle.setAttribute('aria-expanded', ui.statsOpen ? 'true' : 'false');
  add(head, toggle);
  if (!ui.statsOpen) return;
  row(head, 'Ztráty jednotek', fmt(stats.losses));
  row(head, 'Kolonizace / dobytí', stats.colonized + ' / ' + stats.conquered);
  row(head, 'Expedice', stats.expeditions);
  row(head, 'Výzkum dokončen', stats.research + ' (celkem ' + stats.researchTotal + ' úrovní)');
  row(head, 'Stavby dokončeny', stats.builds);
  row(head, 'Obchody', stats.trades);
  row(head, 'Úkoly vyzvednuty', stats.tasksClaimed);
  row(head, 'Události vyřešeny', stats.eventsResolved);
  row(head, 'Čas hry', fmtTime(stats.ageSec));
  row(head, 'Vítězství', state.victory.achieved ? 'dosaženo – hegemonie 50 % a 1. místo' : 'hegemonie 50 % a 1. místo v žebříčku');
  add(head, node('h4', 'ai-attention-title', 'Úspěchy'));
  GameCore.achievementStatus(state).forEach(a => {
    const line = add(head, node('div', 'task-line'));
    const body = add(line, node('div', 'task-body'));
    add(body, node('strong', '', (a.claimed ? '✓ ' : '') + a.name));
    add(body, node('span', 'muted', a.desc + ' ' + fmt(Math.min(a.value, a.target)) + ' / ' + a.target +
      ' · odměna ' + rewardLabel(a.reward)));
    const btn = button(a.claimed ? 'Vyzvednuto' : 'Vyzvednout', () => {
      const r = GameCore.claimAchievement(state, a.id); runAction(r, r.ok ? r.text : '');
    }, 'task-claim');
    btn.disabled = a.claimed || !a.done;
    add(line, btn);
  });
  if (state.event.history.length) {
    add(head, node('h4', 'ai-attention-title', 'Historie událostí'));
    state.event.history.slice(0, 10).forEach(h => {
      add(head, node('p', 'muted', h.title + ': ' + h.text));
    });
  }
}
function renderMessages(c) {
  const messages = card(c, 'Zprávy a nabídky');
  if (!state.messages.length) add(messages, node('p', 'muted', 'Zatím žádné zprávy. AI rasy se ozvou samy.'));
  state.messages.slice(0, 20).forEach(msg => {
    const pending = msg.offer && msg.status === 'pending';
    const entry = add(messages, node('div', 'message-item' + (pending ? ' message-pending' : '')));
    const titleLine = add(entry, node('div', 'message-title-line'));
    add(titleLine, node('strong', '', msg.title));
    if (pending) add(titleLine, node('span', 'tag neutral', 'čeká'));
    else if (msg.offer) add(titleLine, node('span', 'tag', msg.status === 'accepted' ? 'přijato' : 'odmítnuto'));
    add(entry, node('p', 'muted', msg.text));
    if (pending) {
      const btns = add(entry, node('div', 'btn-row'));
      add(btns, button(msg.offer.type === 'diplomacy' ? 'Přijmout návrh'
          : msg.offer.type === 'tech' ? 'Přijmout technologii' : 'Přijmout obchod',
        () => {
          const r = GameCore.acceptOffer(state, msg.id);
          runAction(r, r.tech ? 'Technologie ' + r.techName + ' převzata.' : 'Přijato.');
        }, 'primary'));
      if (msg.offer.type !== 'diplomacy' && msg.offer.type !== 'tech') {
        add(btns, button('Smlouvat o lepší cenu', () => {
          const r = GameCore.haggleOffer(state, msg.id);
          if (!r.ok) { notify(r.reason); return; }
          saveGame(); renderAll();
          notify(r.accepted ? 'Smlouvání uspělo – cena je lepší.' : r.text);
        }));
      }
      add(btns, button('Odmítnout', () => runAction(GameCore.declineOffer(state, msg.id), 'Nabídka odmítnuta.')));
    }
  });
}
function priceChart() {
  const history = state.market.history;
  const values = history.map(h => h.trinium);
  const min = Math.min(...values), max = Math.max(...values);
  const range = Math.max(1, max - min);
  const points = values.map((v, i) => {
    const x = values.length === 1 ? 0 : i / (values.length - 1) * 300;
    const y = 56 - (v - min) / range * 48;
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 300 64');
  svg.setAttribute('class', 'price-chart');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Graf vývoje ceny Trinia');
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  line.setAttribute('points', points);
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', 'currentColor');
  line.setAttribute('stroke-width', '3');
  svg.appendChild(line);
  return svg;
}
function renderTrade(c) {
  const prices = GameCore.marketPrices(state);
  const market = card(c, 'Obchodní trh');
  row(market, 'Trinium (za 100 ks)', fmt(prices.trinium) + ' Naq');
  row(market, 'Naquadah (za 100 ks)', fmt(prices.naquadah) + ' Tri');
  add(market, priceChart());
  chips(market, [
    { label: 'Trinium', value: 'trinium' }, { label: 'Naquadah', value: 'naquadah' }
  ], ui.marketResource, r => { ui.marketResource = r; renderAi(); });
  const r = add(market, node('div', 'row'));
  add(r, node('span', '', 'Množství'));
  add(r, stepper(ui.marketQty, 50, 10, 2000, v => { ui.marketQty = v; renderAi(); }, ' ks'));
  const buy = GameCore.marketQuote(state, ui.marketResource, 'buy', ui.marketQty);
  const sell = GameCore.marketQuote(state, ui.marketResource, 'sell', ui.marketQty);
  const btns = add(market, node('div', 'btn-row'));
  add(btns, button('Koupit ' + ui.marketQty + ' ' + resourceName(ui.marketResource) + ' za ' +
    fmt(buy.payAmount) + ' ' + resourceName(buy.payResource), () => {
    runAction(GameCore.marketTrade(state, ui.marketResource, 'buy', ui.marketQty), 'Nákup dokončen.');
  }, 'primary'));
  add(btns, button('Prodat ' + ui.marketQty + ' ' + resourceName(ui.marketResource) + ' za ' +
    fmt(sell.receiveAmount) + ' ' + resourceName(sell.receiveResource), () => {
    runAction(GameCore.marketTrade(state, ui.marketResource, 'sell', ui.marketQty), 'Prodej dokončen.');
  }));

  const routes = card(c, 'Obchodní trasy');
  const routeList = GameCore.tradeRoutes(state);
  if (!routeList.length) add(routes, node('p', 'muted', 'Žádná trasa – uzavři obchodní pakt nebo alianci v Rasy.'));
  routeList.forEach(route => {
    const race = GameCore.raceById(route.raceId);
    row(routes, (race ? race.name : route.raceId) + ' (' + GameCore.DIPLOMACY_STATES[route.status] + ')',
      '+' + fmt(route.incomePerMinute) + ' Naq/min');
  });
  if (routeList.length) row(routes, 'Celkový příjem tras', '+' + fmt(GameCore.tradeRouteIncome(state)) + ' Naq/min');

  const units = card(c, 'Nákup jednotek od AI');
  add(units, node('p', 'muted', 'Okamžité dodání do rezervy, musí se vejít do kasáren/loděnic.'));
  const qr = add(units, node('div', 'row'));
  add(qr, node('span', '', 'Počet'));
  add(qr, stepper(ui.buyUnitQty, 1, 1, 50, v => { ui.buyUnitQty = v; renderAi(); }, ' ks'));
  state.aiFactions.filter(f => f.status !== 'war')
    .slice().sort((a, b) => b.relation - a.relation).slice(0, 6).forEach(faction => {
      const race = GameCore.raceById(faction.raceId);
      const item = add(units, node('div', 'trade-unit-item'));
      const line = add(item, node('div', 'ranking-line'));
      const dot = add(line, node('span', 'race-dot'));
      dot.style.background = raceColor(faction.raceId);
      add(line, node('span', 'ranking-name', race ? race.name : faction.raceId));
      add(line, node('strong', relationClass(faction.relation), String(faction.relation)));
      const btns2 = add(item, node('div', 'trade-unit-buttons'));
      GameCore.UNIT_KEYS.forEach(key => {
        add(btns2, button(ui.buyUnitQty + '× ' + GameCore.UNITS[key].name, () => {
          const result = GameCore.buyUnitsFromAi(state, faction.raceId, key, ui.buyUnitQty);
          runAction(result, 'Jednotky dodány do rezervy.');
        }));
      });
    });
}
function renderRaceDetail(parent, faction, race, planets) {
  const detail = add(parent, node('div', 'race-detail'));
  const planetNames = state.planets
    .filter(p => p.status === 'ai' && p.ownerRaceId === faction.raceId)
    .map(p => p.name);
  row(detail, 'Planety', planets + (planetNames.length ? ' · ' + planetNames.join(', ') : ''));
  row(detail, 'Síla / tvoje', fmt(faction.power) + ' / ' + fmt(GameCore.playerPower(state)));
  const aiRes = faction.research || { military:0, economy:0, exploration:0 };
  const aheadBy = GameCore.aiResearchTotal(faction) - GameCore.playerResearchTotal(state);
  row(detail, 'Výzkum', GameCore.aiResearchTotal(faction) + ' (voj ' +
    (aiRes.military || 0) + ' · eko ' + (aiRes.economy || 0) +
    ' · průz ' + (aiRes.exploration || 0) + ')' +
    (aheadBy > 0 ? ' · +' + aheadBy + ' před tebou' : aheadBy < 0 ? ' · ' + aheadBy + ' za tebou' : ' · stejně'));
  row(detail, 'Doktrína', GameCore.DOCTRINES[faction.doctrine || GameCore.doctrineForRace(race)].name);
  const newRace = state.newRaces ? state.newRaces.find(r => r.id === faction.raceId) : null;
  if (newRace) {
    row(detail, 'Původ', newRace.originLabel + ' · domov ' + newRace.home);
    row(detail, 'Povaha', 'agrese ' + Math.round(newRace.aggression * 100) +
      ' % · těžba ×' + fmt1(newRace.mining) + ' · armáda ×' + fmt1(newRace.army) +
      ' · výzkum ×' + fmt1(newRace.research));
    const supportBtns = add(detail, node('div', 'btn-row ai-actions'));
    [['Uznat', 'recognize'], ['Dar 300/200', 'gift'],
     ['Spojenectví', 'alliance'], ['Tribut', 'tribute'],
     ['Potlačit', 'suppress']
    ].forEach(([label, action]) => {
      add(supportBtns, button(label, () => {
        const r = GameCore.supportNewRace(state, faction.raceId, action);
        runAction(r, r.ok ? r.text : '');
      }, action === 'suppress' ? 'danger-btn' : 'primary'));
    });
  }
  const relRow = add(detail, node('div', 'row'));
  add(relRow, node('span', '', 'Vztah'));
  add(relRow, node('strong', relationClass(faction.relation), String(faction.relation)));
  const bar = add(detail, node('div', 'progress relation-bar'));
  const fill = add(bar, node('i', relationClass(faction.relation)));
  fill.style.width = Math.round((faction.relation + 100) / 2) + '%';
  const actions = [];
  actions.push(['Dar 200/100', 'gift']);
  if (faction.status === 'war') actions.push(['Mír', 'offer_peace']);
  if (faction.status === 'neutral') {
    actions.push(['Pakt neútočení', 'propose_nonaggression']);
    actions.push(['Obchodní pakt', 'propose_trade']);
  }
  if (faction.status === 'nonaggression') actions.push(['Obchodní pakt', 'propose_trade']);
  if (faction.status === 'trade') actions.push(['Aliance', 'propose_alliance']);
  if (faction.status !== 'war') actions.push(['Tribut', 'demand_tribute']);
  if (faction.status !== 'war') actions.push(['Válka', 'declare_war']);
  const btns = add(detail, node('div', 'btn-row ai-actions'));
  actions.forEach(([label, action]) => {
    add(btns, button(label, () => {
      const result = GameCore.diplomacyAction(state, faction.raceId, action);
      if (!result.ok) { notify(result.reason); return; }
      saveGame(); renderAll(); notify(result.text);
    }, action === 'declare_war' ? 'danger-btn' : ''));
  });
  const quote = GameCore.techExchangeQuote(state, faction.raceId);
  if (quote.ok) {
    row(detail, 'Tech: ' + quote.techName + ' (AI ' + quote.aiLevel + ')',
      fmt(quote.cost.naquadah) + ' Naq · ' + fmt(quote.cost.trinium) + ' Tri · ' +
      quote.cost.fragments + ' frag.');
    const techBtns = add(detail, node('div', 'btn-row ai-actions'));
    const buyBtn = button('Vyměnit', () => {
      const result = GameCore.buyTechFromAi(state, faction.raceId);
      if (!result.ok) { notify(result.reason); return; }
      saveGame(); renderAll(); notify(result.text);
    }, 'primary');
    buyBtn.disabled = faction.status === 'war' || faction.relation < -20;
    add(techBtns, buyBtn);
    add(techBtns, button('Ukradnout (' + Math.round(GameCore.stealTechChance(state, faction) * 100) + ' %, 20 en.)', () => {
      const result = GameCore.stealTech(state, faction.raceId);
      if (!result.ok) { notify(result.reason); return; }
      saveGame(); renderAll(); notify(result.text);
    }, 'danger-btn'));
  }
}
function renderRaces(c) {
  const ranking = GameCore.raceRanking(state, 'score');
  const rankByRace = {};
  ranking.rows.forEach(r => { rankByRace[r.raceId] = r.scoreRank; });
  const statusOrder = { war:0, neutral:1, nonaggression:2, trade:3, alliance:4 };
  const list = card(c, '');
  list.classList.add('race-list');
  state.aiFactions.slice()
    .sort((a, b) => (statusOrder[a.status] - statusOrder[b.status]) ||
      a.relation - b.relation ||
      String((GameCore.raceById(a.raceId) || {}).name || a.raceId)
        .localeCompare(String((GameCore.raceById(b.raceId) || {}).name || b.raceId)))
    .forEach(faction => {
      const race = GameCore.raceById(faction.raceId);
      const planets = state.planets.filter(p => p.status === 'ai' && p.ownerRaceId === faction.raceId).length;
      const expanded = ui.expandedRaceId === faction.raceId;
      const item = add(list, node('div', 'race-item'));
      const main = button('', () => {
        ui.expandedRaceId = expanded ? null : faction.raceId;
        renderAi();
      }, 'race-main');
      main.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      const dot = add(main, node('span', 'race-dot'));
      dot.style.background = raceColor(faction.raceId);
      const text = add(main, node('span', 'race-text'));
      const newRace = state.newRaces ? state.newRaces.find(r => r.id === faction.raceId) : null;
      add(text, node('strong', '', (race ? race.name : faction.raceId) + (newRace ? ' ✦ nová' : '')));
      add(text, node('span', 'muted', GameCore.DIPLOMACY_STATES[faction.status] +
        ' · #' + (rankByRace[faction.raceId] || '—') + ' · ' + planets + ' planet · síla ' + fmt(faction.power)));
      add(main, node('strong', 'race-relation ' + relationClass(faction.relation),
        (faction.relation > 0 ? '+' : '') + faction.relation));
      add(main, node('span', 'attention-chevron', expanded ? '▴' : '›'));
      add(item, main);
      if (expanded) renderRaceDetail(item, faction, race, planets);
    });
}


window.addEventListener('DOMContentLoaded', loadGame);
if ('serviceWorker' in navigator) {
  let swReloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swReloaded || sessionStorage.getItem('sg-sw-reloaded')) return;
    swReloaded = true;
    try { sessionStorage.setItem('sg-sw-reloaded', '1'); } catch (e) { /* ignore */ }
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then(reg => reg.update())
      .catch(() => { /* offline je bonus */ });
  });
}
