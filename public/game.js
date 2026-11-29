'use strict';
let gameState = null;
let activeFleetId = 1;
let tickHandle = null;
const SAVE_KEY = 'stellar_save_v18';
const $ = id => document.getElementById(id);
const fmt = n => Math.floor(Number(n) || 0).toLocaleString('cs-CZ');
function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = String(text);
  return el;
}
function makeButton(label, action, className) {
  const b = node('button', className || '', label);
  b.type = 'button'; b.addEventListener('click', action); return b;
}
function add(parent, child) { parent.appendChild(child); return child; }
function card(parent, heading) { const c = add(parent,node('article','card')); add(c,node('h3','',heading)); return c; }
function notify(message) { $('notice').textContent = message; }
async function loadGame() {
  try {
    const response = await fetch('data.json', { cache:'no-store' });
    if (!response.ok) throw new Error('Nepodařilo se načíst herní data.');
    const defaults = await response.json();
    let saved = null;
    try { const raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem('stellar_save_v17'); saved = raw ? JSON.parse(raw) : null; }
    catch (error) { console.warn('Uložená pozice je poškozená; spouštím novou hru.', error); }
    gameState = GameCore.normalizeState(defaults, saved);
    saveGame();
    initGame();
  } catch (error) { notify(error.message || 'Chyba při načítání hry.'); }
}
function saveGame() {
  try { gameState.lastSaved = new Date().toISOString(); localStorage.setItem(SAVE_KEY,JSON.stringify(gameState)); }
  catch (error) { notify('Uložení se nezdařilo. Zkontroluj volné místo v prohlížeči.'); }
}
function initGame() {
  renderAll();
  if (tickHandle) clearInterval(tickHandle);
  tickHandle = setInterval(() => {
    const completed = GameCore.tickProduction(gameState);
    saveGame(); renderResources();
    if (completed.length) { notify('Výroba dokončena: ' + completed.map(x => x.amount + '× ' + unitName(x.unit)).join(', ')); renderFleet(); }
  },1000);
}
function unitName(k) { return ({drone:'Dron',cruiser:'Křižník',battleship:'Bitevní loď'})[k] || k; }
function renderResources() {
  $('res-naquadah').textContent=fmt(gameState.resources.naquadah);
  $('res-trinium').textContent=fmt(gameState.resources.trinium);
  $('res-energy').textContent=fmt(gameState.resources.energy);
  $('res-max-energy').textContent=fmt(gameState.resources.maxEnergy);
  $('res-fragments').textContent=fmt(gameState.techFragments);
}
function showTab(id) {
  document.querySelectorAll('.tab-content').forEach(e => e.hidden = true);
  const target=$('tab-'+id); if(target) target.hidden=false;
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===id));
}
function switchTab(id) { showTab(id); }
function renderAll() { renderResources(); renderOverview(); renderBase(); renderGalaxy(); renderFleet(); renderAnomalies(); renderLogs(); }
function renderOverview() {
  const c=$('overview-content'); c.replaceChildren();
  const box=card(c,'Stav impéria');
  add(box,node('p','', 'Verze hry: v18'));
  add(box,node('p','', 'Technologické fragmenty: '+fmt(gameState.techFragments)));
  add(box,node('p','', 'Bojová hlášení: '+gameState.battleLogs.length));
  add(box,node('p','', 'Suroviny se těží automaticky každou sekundu.'));
  const stats=card(c,'Produkce za sekundu');
  add(stats,node('p','', 'Naquadah: +'+gameState.buildings.mineNaquadah.level*gameState.buildings.mineNaquadah.baseProd));
  add(stats,node('p','', 'Trinium: +'+gameState.buildings.mineTrinium.level*gameState.buildings.mineTrinium.baseProd));
}
function renderBase() {
  const c=$('base-content'); c.replaceChildren();
  const names={mineNaquadah:'Důl na Naquadah',mineTrinium:'Důl na Trinium',solarPlant:'Solární elektrárna',hangar:'Hangár',barracks:'Kasárna',researchLab:'Výzkumná laboratoř'};
  const b=card(c,'Budovy a vylepšení');
  Object.keys(names).forEach(key=>{
    const item=gameState.buildings[key], row=add(b,node('div','item-row'));
    const info=add(row,node('div','item-info'));
    add(info,node('strong','',names[key]+' – úroveň '+item.level));
    add(info,node('small','', 'Cena: '+fmt(item.costNaquadah)+' N / '+fmt(item.costTrinium)+' T'));
    add(row,makeButton('Vylepšit',()=>runAction(GameCore.upgradeBuilding(gameState,key),'Budova vylepšena.')));
  });
  const research=card(c,'Výzkum');
  const techNames={weapons:'Zbraňové systémy (+5 % síly za úroveň)',shields:'Energetické štíty (nižší ztráty)',hyperdrive:'Hyperpohon (strategický výzkum)'};
  Object.keys(techNames).forEach(key=>{
    const t=gameState.research[key], priceN=Math.ceil(t.costNaquadah*(1+t.level*.7)), priceT=Math.ceil(t.costTrinium*(1+t.level*.7));
    const row=add(research,node('div','item-row')); const info=add(row,node('div','item-info'));
    add(info,node('strong','',techNames[key]+' – úroveň '+t.level));
    add(info,node('small','', 'Cena: '+fmt(priceN)+' N / '+fmt(priceT)+' T'));
    add(row,makeButton('Zkoumat',()=>runAction(GameCore.applyResearch(gameState,key),'Výzkum dokončen.')));
  });
}
function runAction(result,success) { if(!result.ok){notify(result.reason);return;} saveGame(); renderAll(); notify(success); }
function renderGalaxy() {
  const c=$('galaxy-content'); c.replaceChildren();
  const worlds=[{name:'Země',desc:'Domovský svět – slabší obrana',power:120},{name:'Mars',desc:'Bohatý na Naquadah',power:180},{name:'Abydos',desc:'Starověké ruiny a silná obrana',power:260},{name:'Chulak',desc:'Goa’uldská základna',power:350}];
  const box=card(c,'Sektory galaxie');
  worlds.forEach(w=>{const row=add(box,node('div','item-row')); const info=add(row,node('div','item-info')); add(info,node('strong','',w.name)); add(info,node('small','',w.desc+' · Síla nepřítele '+w.power)); add(row,makeButton('Zaútočit',()=>battle(w.name,w.power)));});
}
function battle(target,power) {
  const result=GameCore.resolveBattle(gameState,activeFleetId,target,power);
  if(!result.ok){notify(result.reason);return;}
  saveGame();renderAll();
  const loss=GameCore.UNIT_KEYS.map(k=>unitName(k)+': '+result.losses[k]).join(', ');
  notify((result.won?'Vítězství':'Porážka')+' – '+target+'. Ztráty: '+loss+(result.won?'. Kořist: 200 N, 100 T, 2 fragmenty.':'.'));
}
function renderFleet() {
  const c=$('fleet-content'); c.replaceChildren();
  const selector=card(c,'Správa flotil');
  const select=add(selector,node('select')); select.id='active-fleet';
  gameState.fleets.forEach(f=>{const o=node('option','',f.name);o.value=f.id;select.appendChild(o);});
  select.value=String(activeFleetId); select.addEventListener('change',()=>{activeFleetId=Number(select.value);renderFleet();});
  const fleet=gameState.fleets.find(f=>f.id===activeFleetId)||gameState.fleets[0];
  const details=card(c,fleet.name);
  add(details,node('p','', 'Bojová síla: '+fmt(GameCore.fleetPower(fleet,gameState.research))));
  const tactic=add(details,node('select')); [['standard','Standardní'],['aggressive','Agresivní (+25 % útok, vyšší riziko)'],['retreat','Ústup při nevýhodě']].forEach(([v,l])=>{const o=node('option','',l);o.value=v;tactic.appendChild(o);});
  tactic.value=fleet.tactic;tactic.addEventListener('change',()=>{fleet.tactic=tactic.value;saveGame();notify('Taktika uložena.');});
  GameCore.UNIT_KEYS.forEach(k=>add(details,node('p','',unitName(k)+': '+fleet.units[k])));
  const reserves=card(c,'Rezervní jednotky');
  GameCore.UNIT_KEYS.forEach(k=>{
    const row=add(reserves,node('div','item-row'));const info=add(row,node('div','item-info'));
    add(info,node('strong','',unitName(k)+': '+gameState.reserveUnits[k]));
    const amount=add(row,node('input'));amount.type='number';amount.min='1';amount.max=String(gameState.reserveUnits[k]);amount.value='1';amount.className='compact-input';
    add(row,makeButton('Přidělit do flotily',()=>runAction(GameCore.deployUnit(gameState,k,Number(amount.value),activeFleetId),'Jednotky přiděleny.')));
  });
  const production=card(c,'Výroba jednotek');
  GameCore.UNIT_KEYS.forEach(k=>{
    const u=gameState.units[k],row=add(production,node('div','item-row'));const info=add(row,node('div','item-info'));
    add(info,node('strong','',unitName(k)));
    add(info,node('small','',fmt(u.costNaquadah)+' N / '+fmt(u.costTrinium)+' T · '+u.buildTime+' s / kus'));
    const amount=add(row,node('input'));amount.type='number';amount.min='1';amount.max='20';amount.value='1';amount.className='compact-input';
    add(row,makeButton('Vyrobit',()=>runAction(GameCore.recruitUnit(gameState,k,Number(amount.value)),'Jednotky zařazeny do výroby.')));
  });
  const q=card(c,'Výrobní fronta');
  if(!gameState.queue.length)add(q,node('p','muted','Fronta je prázdná.'));
  gameState.queue.forEach(item=>add(q,node('p','',item.amount+'× '+unitName(item.unit)+' – zbývá '+item.remaining+' s')));
}
function renderAnomalies() {
  const c=$('anomalies-content');c.replaceChildren();const box=card(c,'Dostupné anomálie');
  if(!gameState.anomalies.length){add(box,node('p','muted','Všechny dostupné anomálie byly prozkoumány.'));return;}
  gameState.anomalies.forEach(a=>{const row=add(box,node('div','item-row'));const info=add(row,node('div','item-info'));add(info,node('strong','',a.name));add(info,node('small','',a.desc));add(row,makeButton('Prozkoumat',()=>exploreAnomaly(a.id)));});
}
function exploreAnomaly(id) {
  const a=gameState.anomalies.find(x=>x.id===id);if(!a)return;
  if(a.rewardType==='techFragments')gameState.techFragments+=a.rewardValue;
  else if(a.rewardType==='naquadah'||a.rewardType==='trinium')gameState.resources[a.rewardType]+=a.rewardValue;
  gameState.anomalies=gameState.anomalies.filter(x=>x.id!==id);
  saveGame();renderAll();notify('Průzkum dokončen: '+a.name+'. Získáno '+a.rewardValue+' '+a.rewardType+'.');
}
function renderLogs() {
  const c=$('logs-content');c.replaceChildren();const box=card(c,'Historie střetnutí');
  if(!gameState.battleLogs.length){add(box,node('p','muted','Zatím žádná bojová hlášení.'));return;}
  gameState.battleLogs.forEach(log=>{
    const row=add(box,node('article','log-entry'));
    const when=new Date(log.time);add(row,node('strong','',(log.won?'Vítězství':'Porážka')+' – '+log.target));
    add(row,node('small','',Number.isNaN(when.getTime())?'Neznámý čas':when.toLocaleString('cs-CZ')));
    add(row,node('p','', 'Síla flotily '+log.fleetPower+' vs. nepřítel '+log.enemyPower));
    add(row,node('small','', 'Ztráty: '+GameCore.UNIT_KEYS.map(k=>unitName(k)+' '+(log.losses&&log.losses[k]||0)).join(', ')));
  });
}
function resetGame() {
  if(!window.confirm('Opravdu chceš smazat uloženou pozici a začít znovu?'))return;
  localStorage.removeItem(SAVE_KEY);localStorage.removeItem('stellar_save_v17');location.reload();
}
window.switchTab=switchTab;
window.addEventListener('DOMContentLoaded',loadGame);