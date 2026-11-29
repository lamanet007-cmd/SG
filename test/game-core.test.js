'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../public/game-core.js');
const defaults = require('../public/data.json');
function fresh(){return Core.createInitialState(defaults);}
test('produkce odpovídá hodnotám v konfiguraci',()=>{
 const s=fresh();Core.tickProduction(s);
 assert.equal(s.resources.naquadah,1002);assert.equal(s.resources.trinium,501);
});
test('validace uložené pozice opraví chybějící a záporná data',()=>{
 const s=Core.normalizeState(defaults,{resources:{naquadah:-99},fleets:[{id:1,units:{drone:-5}}]});
 assert.equal(s.resources.naquadah,1000);assert.equal(s.fleets[0].units.drone,0);
 assert.equal(s.fleets.length,3);
});
test('vylepšení budovy strhne cenu a zvýší úroveň',()=>{
 const s=fresh();const r=Core.upgradeBuilding(s,'mineNaquadah');
 assert.equal(r.ok,true);assert.equal(s.buildings.mineNaquadah.level,2);
 assert.equal(s.resources.naquadah,940);
});
test('výroba odečte suroviny a po čase přidá jednotky do rezervy',()=>{
 const s=fresh();assert.equal(Core.recruitUnit(s,'drone',2).ok,true);
 for(let i=0;i<20;i++)Core.tickProduction(s);
 assert.equal(s.reserveUnits.drone,2);assert.equal(s.queue.length,0);
});
test('výzkum zvyšuje bojovou sílu',()=>{
 const s=fresh();const before=Core.fleetPower(s.fleets[0],s.research);
 assert.equal(Core.applyResearch(s,'weapons').ok,true);
 assert.ok(Core.fleetPower(s.fleets[0],s.research)>before);
});
test('vítězství zaznamená kořist a ztráty jednotek',()=>{
 const s=fresh();const r=Core.resolveBattle(s,1,'Země',5);
 assert.equal(r.ok,true);assert.equal(r.won,true);
 assert.equal(s.resources.naquadah,1200);assert.equal(s.battleLogs.length,1);
});
test('neplatná nebo prázdná flotila nemůže zaútočit',()=>{
 const s=fresh();s.fleets[0].units.drone=0;
 assert.equal(Core.resolveBattle(s,1,'Mars',100).ok,false);
});
test('nasazení rezervních jednotek respektuje dostupný počet',()=>{
 const s=fresh();s.reserveUnits.cruiser=2;
 assert.equal(Core.deployUnit(s,'cruiser',3,1).ok,false);
 assert.equal(Core.deployUnit(s,'cruiser',2,1).ok,true);
 assert.equal(s.fleets[0].units.cruiser,2);
});