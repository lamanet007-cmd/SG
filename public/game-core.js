'use strict';
/* Stellar Command v36 – čisté herní jádro (prohlížeč i Node testy).
   AI běží offline v prohlížeči, žádný server ani placené API. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.GameCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {

  const VERSION = 'v36';
  const UNIT_KEYS = ['infantry', 'universal', 'ship', 'capital'];
  const BUILDING_KEYS = ['mineNaquadah', 'mineTrinium', 'powerPlant', 'housing', 'barracks', 'shipyard', 'researchLab', 'stargate', 'zpmReactor', 'warehouse', 'shieldGenerator', 'ancientArchive', 'defensePlatform'];
  const LEGACY_RESEARCH_KEYS = ['weapons', 'shields', 'hyperdrive', 'urbanization', 'mining'];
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
    { id:'genii', x:30, y:45,      name:'Genii',                  home:'Genii Prime', mining:1.05, army:1.1, research:0.9, diplomacy:0.8, morale:0,  aggression:0.65, units:['Genijský voják','Genijský stíhač','Genijská loď'] },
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


  /* Hrdinové: role a jména podle rasy. Bonus roste s úrovní. */
  const HERO_ROLES = {
    engineer:{ name:'Inženýr', desc:'výzkum a rychlost staveb', research:0.08, buildSpeed:0.06 },
    commander:{ name:'Velitel', desc:'útok, obrana a morálka', attack:0.07, defense:0.07, morale:3 },
    diplomat:{ name:'Diplomat', desc:'obchodní ceny a vztahy', trade:0.06, diplomacy:0.10 },
    governor:{ name:'Správce', desc:'výroba surovin a jednotek', production:0.08, recruitSpeed:0.06 },
    explorer:{ name:'Průzkumník', desc:'levnější kolonizace a průzkum', colonize:0.05, production:0.03 }
  };
  const HERO_ROLE_KEYS = Object.keys(HERO_ROLES);
  const HERO_NAMES = {
    earth:['Samantha Carterová',"Jack O'Neill",'Daniel Jackson',"Teal'c",'Rodney McKay'],
    goauld:['Nirrti',"Ba'al",'Osiris','Apophis','Zipacna'],
    wraith:['Wraithská královna','Todd','Michael','Wraithský velitel','Wraithský lovec'],
    tollan:['Omoc','Narim','Travell','Tollánský kancléř','Tollánský průzkumník'],
    optric:['Optrický architekt','Optrický generál','Optrický vyslanec','Optrický správce','Optrický kartograf'],
    aschen:['Aschenský vědec','Aschenský maršál','Mollem','Aschenský ekonom','Aschenský zeměměřič'],
    genii:['Genijský technik','Acastus Kolya','Ladon Radim','Genijský intendat','Genijský zvěd'],
    travelers:['Larrin','Cestovatelský inženýr','Cestovatelský kapitán','Cestovatelský obchodník','Neera'],
    outcasts:['Vyvrhelský mechanik','Vyvrhelský pirát','Vyvrhelský překupník','Vyvrhelský správce','Vyvrhelský stopař'],
    asgard:['Heimdall','Thor','Freyr','Asgardský správce','Hermiod'],
    ancient:['Janus','Moros','Chaya Sar','Antický správce','Antický navigátor'],
    ori:['Doci','Adria','Prior','Ori správce','Ori misionář'],
    replicator:['Pátý','První','Replikátorská královna','Replikátorský uzel','Replikátorský roj'],
    tokra:['Selmak','Jacob Carter','Anise','Tok’ra správce','Martouf'],
    jaffa:['Bra’tac','Teal’c','Ishta','Jaffský správce','Rak’nor'],
    nox:['Anteaus','Lya','Ohper','Noxský zahradník','Noxský poutník']
  };
  const DIPLOMACY_STATES = {
    war:'Válka', neutral:'Neutrální', nonaggression:'Pakt o neútočení',
    trade:'Obchodní pakt', alliance:'Aliance'
  };

  const BUILDINGS = {
    mineNaquadah:{ name:'Důl na Naquadah', desc:'+2 Naquadahu/min za úroveň', costN:60,  costT:20,  timeSec:45, fields:1, energyUse:4 },
    mineTrinium: { name:'Důl na Trinium',  desc:'+1,2 Trinia/min za úroveň',  costN:80,  costT:40,  timeSec:45, fields:1, energyUse:4 },
    powerPlant:  { name:'Elektrárna',      desc:'+20 energie planety a kapacity za úroveň (lze stavět i na plné planetě)', costN:50, costT:30, timeSec:40, fields:1, energyUse:0, energySupply:20 },
    housing:     { name:'Bydlení',         desc:'+20 tis. kapacity obyvatel za úroveň', costN:70, costT:30, timeSec:50, fields:1, energyUse:2 },
    barracks:    { name:'Kasárny',         desc:'+40 míst pro pěchotu za úroveň', costN:150, costT:80, timeSec:90, fields:2, energyUse:3 },
    shipyard:    { name:'Loděnice',        desc:'+15 míst pro stroje a lodě za úroveň', costN:220, costT:140, timeSec:120, fields:2, energyUse:5 },
    researchLab: { name:'Výzkumná laboratoř', desc:'Umožní a zlevní výzkum, 10 vědců za úroveň', costN:300, costT:150, timeSec:120, fields:2, energyUse:6 },
    stargate:    { name:'Hvězdná brána',   desc:'+10 % produkce planety za úroveň', costN:400, costT:250, timeSec:180, fields:2, energyUse:4 },
    zpmReactor:  { name:'ZPM reaktor',     desc:'+60 energie a +5 % produkce planety za úroveň (odemkne výzkum ZPM reaktor)', costN:800, costT:500, timeSec:300, fields:2, energyUse:0, energySupply:60, requiresTech:'zpm' },
    warehouse:   { name:'Sklad',           desc:'+4 000 Naq a +2 500 Tri kapacity skladu za úroveň (na obchodní planetě +50 %)', costN:120, costT:80, timeSec:60, fields:1, energyUse:1 },
    shieldGenerator:{ name:'Štítový generátor', desc:'Jen Atlantis: obrana města +150 a štít účinnější za úroveň (max 3)', costN:700, costT:450, timeSec:300, fields:2, energyUse:8, maxLevel:3, unique:'atlantis' },
    ancientArchive:{ name:'Antický archiv', desc:'Věda/min +12 % za úroveň, vyžaduje získanou Atlantis (max 3)', costN:650, costT:400, timeSec:300, fields:2, energyUse:3, maxLevel:3, unique:'archive' },
    defensePlatform:{ name:'Obranná platforma', desc:'Obrana planety +120 za úroveň, vyžaduje Štíty I (max 5)', costN:450, costT:300, timeSec:240, fields:1, energyUse:4, maxLevel:5, requiresTech:'shields' }
  };

  /* Specializace planet v27: bonus i postih, první volba zdarma. */
  const PLANET_SPECS = {
    mining:{ name:'Těžební', desc:'Produkce planety +25 %.', penalty:'Věda z planety −10 %, výroba jednotek pomalejší.', production:1.25, science:0.90 },
    military:{ name:'Vojenská', desc:'Obrana planety +15 %, výroba jednotek rychlejší podle kasáren/loděnic.', penalty:'Produkce a věda planety −8 %.', production:0.92, science:0.92, defense:1.15 },
    research:{ name:'Výzkumná', desc:'Laboratoře planety dávají o 30 % víc vědy a vědců.', penalty:'Produkce planety −8 %.', production:0.92, science:1.30 },
    trade:{ name:'Obchodní', desc:'Obchodní trasy a ceny lepší, sklady planety +50 %.', penalty:'Produkce a věda planety −5 %.', production:0.95, science:0.95 }
  };
  const PLANET_SPEC_KEYS = Object.keys(PLANET_SPECS);
  const SPEC_CHANGE_COST = { naquadah:400, trinium:250 };
  const SPEC_COOLDOWN_SEC = 1800;
  const BUILD_TEMPLATES = {
    research:{ name:'Výzkumná planeta', spec:'research', priority:['powerPlant','researchLab','housing','warehouse','mineNaquadah','mineTrinium','ancientArchive','stargate'] },
    mining:{ name:'Těžební planeta', spec:'mining', priority:['powerPlant','mineNaquadah','mineTrinium','warehouse','housing','stargate','researchLab'] },
    military:{ name:'Vojenská planeta', spec:'military', priority:['powerPlant','barracks','shipyard','defensePlatform','housing','warehouse','mineNaquadah','mineTrinium'] }
  };
  function specForPlanetType(type) {
    return { 'těžební':'mining', 'průmyslová':'mining', 'pouštní':'mining',
      'vojenská':'military', 'výzkumná':'research', 'oceánská':'research',
      'zemědělská':'trade', 'lesní':'trade', 'posvátná':'trade' }[type] || 'trade';
  }

  const UNITS = {
    infantry: { name:'Pěchota',   attack:10,  defense:8,  hp:20,  costN:30,  costT:10,  timeSec:20,  upkeep:0.02, cap:'barracks' },
    universal:{ name:'Univerzál', attack:35,  defense:25, hp:60,  costN:120, costT:70,  timeSec:60,  upkeep:0.06, cap:'shipyard' },
    ship:     { name:'Loď',       attack:110, defense:90, hp:220, costN:380, costT:240, timeSec:180, upkeep:0.2,  cap:'shipyard' },
    capital:  { name:'Vlajková loď třídy Daedalus', attack:270, defense:230, hp:540, costN:900, costT:600, timeSec:420, upkeep:0.45, cap:'shipyard', requiresTech:'beams' }
  };

  /* Strom technologií v23: 3 větve, předpoklady, úrovně i jednorázové odemykací uzly.
     timeSec je nominální čas při vědě 10/min; skutečný čas škáluje sciencePerMinute. */
  const TECH_BRANCHES = {
    military:{ name:'Vojenský' }, economy:{ name:'Ekonomika' }, exploration:{ name:'Průzkum' }
  };
  const TECHS = [
    { id:'weapons', branch:'military', name:'Zbraně I', maxLevel:10, prereq:[], costN:120, costT:60, timeSec:120,
      desc:'+8 % útoku za úroveň', effect:'Útok flotil +8 % / úroveň' },
    { id:'shields', branch:'military', name:'Štíty I', maxLevel:10, prereq:[['weapons',1]], costN:120, costT:80, timeSec:150,
      desc:'+8 % obrany a nižší ztráty za úroveň', effect:'Obrana +8 % a ztráty −4 % / úroveň' },
    { id:'weapons2', branch:'military', name:'Zbraně II', maxLevel:5, prereq:[['shields',1]], costN:350, costT:220, timeSec:300,
      desc:'+6 % útoku za úroveň', effect:'Útok flotil +6 % / úroveň' },
    { id:'shields2', branch:'military', name:'Štíty II', maxLevel:5, prereq:[['weapons2',1]], costN:350, costT:260, timeSec:300,
      desc:'+6 % obrany a nižší ztráty za úroveň', effect:'Obrana +6 % a ztráty −3 % / úroveň' },
    { id:'beams', branch:'military', name:'Asgardské paprsky', maxLevel:1, prereq:[['shields2',1]], costN:900, costT:650, costF:3, timeSec:600,
      desc:'Odemkne vlajkovou loď třídy Daedalus a +10 % útoku', effect:'Útok +10 %', unlock:'Vlajková loď třídy Daedalus v Armádě' },
    { id:'defenseNet', branch:'military', name:'Obranná síť', maxLevel:5, prereq:[['beams',1]], costN:700, costT:500, timeSec:480,
      desc:'+8 % obrany planet za úroveň', effect:'Obrana planet +8 % / úroveň' },

    { id:'mining', branch:'economy', name:'Hlubinná těžba', maxLevel:10, prereq:[], costN:150, costT:80, timeSec:120,
      desc:'+10 % těžby za úroveň', effect:'Produkce surovin +10 % / úroveň' },
    { id:'urbanization', branch:'economy', name:'Urbanizace', maxLevel:10, prereq:[['mining',1]], costN:100, costT:60, timeSec:150,
      desc:'+15 % růstu obyvatel a kapacity bydlení za úroveň', effect:'Bydlení a růst obyvatel +15 % / úroveň' },
    { id:'automation', branch:'economy', name:'Automatizace dolů', maxLevel:5, prereq:[['urbanization',1]], costN:400, costT:250, timeSec:300,
      desc:'+6 % produkce a −4 % žoldu za úroveň', effect:'Produkce +6 %, žold −4 % / úroveň' },
    { id:'logistics', branch:'economy', name:'Logistika', maxLevel:5, prereq:[['automation',1]], costN:450, costT:300, timeSec:300,
      desc:'Stavby a výroba jednotek o 5 % rychlejší za úroveň', effect:'Rychlost staveb a výroby +5 % / úroveň' },
    { id:'tradeNetworks', branch:'economy', name:'Obchodní sítě', maxLevel:5, prereq:[['logistics',1]], costN:500, costT:350, timeSec:360,
      desc:'Obchodní trasy +8 % a lepší ceny za úroveň', effect:'Příjem tras +8 %, ceny trhu lepší / úroveň' },
    { id:'zpm', branch:'economy', name:'ZPM reaktor', maxLevel:1, prereq:[['tradeNetworks',1]], costN:1000, costT:700, costF:5, timeSec:720,
      desc:'Odemkne budovu ZPM reaktor a +50 kapacity energie', effect:'Kapacita energie +50', unlock:'Budova ZPM reaktor ve Stavbách' },
    { id:'supergate', branch:'economy', name:'Superbrána', maxLevel:1, prereq:[['zpm',1]], costN:1500, costT:1000, costF:8, timeSec:900,
      desc:'+15 % produkce a −10 % ceny kolonizace', effect:'Produkce +15 %, kolonizace −10 %' },

    { id:'sensors', branch:'exploration', name:'Senzory', maxLevel:5, prereq:[], costN:180, costT:120, timeSec:150,
      desc:'Průzkum obrany levnější, od úrovně 2 radar odhalí sílu cizích flotil a obranu AI', effect:'Cena průzkumu −20 % / úroveň, radar od úrovně 2' },
    { id:'hyperdrive', branch:'exploration', name:'Hyperpohon I', maxLevel:10, prereq:[['sensors',1]], costN:250, costT:200, timeSec:240,
      desc:'−5 % ceny kolonizace a rychlejší let flotil za úroveň', effect:'Cena kolonizace −5 %, rychlost letu +4 % / úroveň' },
    { id:'hyperdrive2', branch:'exploration', name:'Hyperpohon II', maxLevel:5, prereq:[['hyperdrive',2]], costN:600, costT:450, timeSec:420,
      desc:'−4 % ceny kolonizace, rychlejší let a průzkum zdarma', effect:'Cena kolonizace −4 %, rychlost letu +6 % / úroveň, průzkum zdarma' },
    { id:'colonizationModules', branch:'exploration', name:'Kolonizační moduly', maxLevel:5, prereq:[['hyperdrive2',1]], costN:550, costT:400, timeSec:360,
      desc:'−5 % ceny kolonizace za úroveň', effect:'Cena kolonizace −5 % / úroveň' },
    { id:'intergalacticBridge', branch:'exploration', name:'Mezigalaktický most', maxLevel:1, prereq:[['colonizationModules',1]], costN:1100, costT:800, costF:5, timeSec:720,
      desc:'Kolonizace v jiné galaxii bez příplatku a o 20 % levnější', effect:'Mezigalaktická kolonizace −20 %, bez příplatku +50 %', unlock:'Levná kolonizace jiných galaxií' },
    { id:'ancientDatabase', branch:'exploration', name:'Antické databáze', maxLevel:5, prereq:[['intergalacticBridge',1]], costN:900, costT:700, costF:2, timeSec:600,
      desc:'+10 % rychlosti výzkumu za úroveň', effect:'Věda/min +10 % / úroveň' }
  ];
  /* Speciální technologie každé rasy (jen pro hráčovu rasu). */
  const RACE_TECHS = {
    earth:{ name:'Iris štít brány', prereq:[['shields',1]], desc:'Obrana domovské planety +30 %' },
    goauld:{ name:'Sarcophagus', prereq:[['shields',1]], desc:'Morálka +10 a ztráty v boji −15 %' },
    wraith:{ name:'Žňové lodě', prereq:[['weapons',1]], desc:'Kořist z útoků +50 %' },
    tollan:{ name:'Fázová technologie', prereq:[['shields',1]], desc:'Obrana planet +15 %' },
    optric:{ name:'Průmyslové komplexy', prereq:[['mining',1]], desc:'Produkce surovin +12 %' },
    aschen:{ name:'Bioinženýrství', prereq:[['urbanization',1]], desc:'Kapacita a růst obyvatel +20 %' },
    genii:{ name:'Podzemní bunkry', prereq:[['shields',1]], desc:'Obrana planet +15 % a ztráty −10 %' },
    travelers:{ name:'Generační lodě', prereq:[['logistics',1]], desc:'Žold armády −20 %' },
    outcasts:{ name:'Pirátské sítě', prereq:[['weapons',1]], desc:'Kořist +35 % a obchodní trasy +15 %' },
    asgard:{ name:'Klonování posádky', prereq:[['sensors',1]], desc:'Výroba jednotek o 25 % rychlejší' },
    ancient:{ name:'ZPM mistrovství', prereq:[['sensors',1]], desc:'Energie +100 a produkce +10 %' },
    ori:{ name:'Priorové', prereq:[['weapons',1]], desc:'Morálka +15 a útok +10 %' },
    replicator:{ name:'Replikace', prereq:[['mining',1]], desc:'Výroba jednotek o 30 % rychlejší a produkce +10 %' },
    tokra:{ name:"Tok'ra infiltrace", prereq:[['sensors',1]], desc:'Průzkum zdarma a diplomacie výrazně lepší' },
    jaffa:{ name:'Jaffská čest', prereq:[['weapons',1]], desc:'Útok +12 % a morálka +10' },
    nox:{ name:'Noxské skrytí', prereq:[['sensors',1]], desc:'Obrana planet +20 % a diplomacie lepší' }
  };
  Object.keys(RACE_TECHS).forEach(raceId => {
    const rt = RACE_TECHS[raceId];
    TECHS.push({ id:'race_' + raceId, branch:'race', raceId, name:rt.name, maxLevel:1,
      prereq:rt.prereq, costN:650, costT:450, costF:3, timeSec:540,
      desc:rt.desc, effect:rt.desc, unlock:'Speciální technologie rasy' });
  });
  const TECH_BY_ID = Object.fromEntries(TECHS.map(t => [t.id, t]));
  const RESEARCH_KEYS = TECHS.map(t => t.id);
  const RESEARCH = TECH_BY_ID;
  const BRANCH_KEYS = ['military', 'economy', 'exploration'];

  /* Doktríny v25: volba směru impéria, bonus i postih, změna za cenu a cooldown. */
  const DOCTRINES = {
    military:{ name:'Vojenská doktrína', branch:'military',
      desc:'Vojenský výzkum o 30 % rychlejší a útok +10 %.',
      penalty:'Produkce surovin −5 % a ostatní větve výzkumu o 8 % pomalejší.' },
    scientific:{ name:'Vědecká doktrína', branch:null,
      desc:'Věda/min +20 %, všechny větve o 10 % rychlejší, expediční výzkumný bonus +50 %.',
      penalty:'Výroba a nákup jednotek o 10 % dražší.' },
    economic:{ name:'Ekonomická doktrína', branch:'economy',
      desc:'Ekonomický výzkum o 30 % rychlejší, produkce +8 % a obchodní trasy +10 %.',
      penalty:'Útok −5 % a ostatní větve výzkumu o 8 % pomalejší.' },
    exploration:{ name:'Průzkumná doktrína', branch:'exploration',
      desc:'Průzkumný výzkum o 30 % rychlejší, let flotil +12 %, kolonizace −5 %, průzkum levnější.',
      penalty:'Produkce surovin −3 % a ostatní větve výzkumu o 8 % pomalejší.' }
  };
  const DOCTRINE_CHANGE_COST = { naquadah:600, trinium:350 };
  const DOCTRINE_COOLDOWN_SEC = 3600;

  /* Průlomové projekty v25: investují se fragmenty z expedic, opakovatelné s rostoucí cenou. */
  const PROJECTS = {
    ancientArchive:{ name:'Antická databáze', baseFragments:20,
      desc:'Dlouhý projekt z fragmentů expedic.',
      reward:'Další dostupná technologie o úroveň zdarma + výzkumný bonus 10 min vědy.' },
    prometheus:{ name:'Projekt Prometheus', baseFragments:15,
      desc:'Vylepšení lodí a zbraní z nalezených technologií.',
      reward:'Trvale útok +5 % a obrana +3 % za dokončení (max 5×).' },
    zpmStabilization:{ name:'ZPM stabilizace', baseFragments:18,
      desc:'Stabilní odběr energie z nulového bodu.',
      reward:'Trvale kapacita energie +40 a produkce +4 % za dokončení (max 5×).' }
  };
  const PROJECT_KEYS = Object.keys(PROJECTS);
  function defaultProjects() {
    return Object.fromEntries(PROJECT_KEYS.map(k => [k, { invested:0, completions:0 }]));
  }
  function doctrineForRace(raceDef) {
    if (!raceDef) return 'scientific';
    if (raceDef.aggression >= 0.65) return 'military';
    if (raceDef.research >= 1.2) return 'scientific';
    if (raceDef.mining >= 1.12) return 'economic';
    return 'exploration';
  }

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
    { id:'home', x:18, y:18,        galaxy:'Mléčná dráha', sector:'Sol',     name:'Domovský svět', type:'mateřská planeta', bonus:{}, desc:'Srdce tvého impéria.', defense:120, population:48, owner:null },
    { id:'abydos', x:24, y:42,      galaxy:'Mléčná dráha', sector:'Kolos',   name:'Abydos',   type:'pouštní',   bonus:{mining:1.2}, desc:'Pouštní svět se starověkými ruinami.', defense:90, population:18, owner:null },
    { id:'chulak', x:47, y:38,      galaxy:'Mléčná dráha', sector:'Kolos',   name:'Chulak',   type:'vojenská',  bonus:{army:1.15}, desc:'Bývalá goa’uldská pevnost.', defense:350, population:40, owner:'goauld' },
    { id:'dakara', x:70, y:44,      galaxy:'Mléčná dráha', sector:'Kolos',   name:'Dakara',   type:'posvátná',  bonus:{morale:5}, desc:'Posvátné město Jaffů.', defense:220, population:30, owner:'jaffa' },
    { id:'tollana', x:40, y:12,     galaxy:'Mléčná dráha', sector:'Sol',     name:'Tollana',  type:'výzkumná',  bonus:{research:1.25}, desc:'Svět pokročilých Tollánů.', defense:200, population:32, owner:'tollan' },
    { id:'celestis', x:34, y:57,    galaxy:'Mléčná dráha', sector:'Okraj',   name:'Celestis', type:'posvátná',  bonus:{morale:5}, desc:'Město bohů Ori.', defense:420, population:45, owner:'ori' },
    { id:'p3x797', x:62, y:20,      galaxy:'Mléčná dráha', sector:'Sol',     name:'P3X-797',  type:'lesní',     bonus:{population:1.2}, desc:'Lesnatý svět s bohatou faunou.', defense:60, population:12, owner:null },
    { id:'langara', x:90, y:34,     galaxy:'Mléčná dráha', sector:'Okraj',   name:'Langara',  type:'těžební',   bonus:{mining:1.3}, desc:'Ložiska naquadrie.', defense:110, population:22, owner:null },
    { id:'atlantis', x:20, y:20,    galaxy:'Pegasus', sector:'Lantea',       name:'Atlantis', type:'oceánská',  bonus:{research:1.3}, desc:'Starověké město na oceánské planetě.', defense:260, population:25, owner:'ancient' },
    { id:'sateda', x:43, y:14,      galaxy:'Pegasus', sector:'Lantea',       name:'Sateda',   type:'vojenská',  bonus:{army:1.1}, desc:'Ruiny civilizace válečníků.', defense:280, population:20, owner:'wraith' },
    { id:'genii',       galaxy:'Pegasus', sector:'Genii',        name:'Genii Prime', type:'zemědělská', bonus:{population:1.25}, desc:'Skrytá civilizace pod povrchem.', defense:190, population:38, owner:'genii' },
    { id:'athos', x:66, y:22,       galaxy:'Pegasus', sector:'Lantea',       name:'Athos',    type:'lesní',     bonus:{population:1.15}, desc:'Domov Athosiánů.', defense:50, population:10, owner:null },
    { id:'manaria', x:55, y:41,     galaxy:'Pegasus', sector:'Genii',        name:'Manaria',  type:'těžební',   bonus:{mining:1.2}, desc:'Obchodní svět Pegasu.', defense:80, population:16, owner:null },
    { id:'hoff', x:86, y:16,        galaxy:'Pegasus', sector:'Lantea',       name:'Hoff',     type:'výzkumná',  bonus:{research:1.15}, desc:'Svět hledající lék proti Wraithům.', defense:70, population:15, owner:null },
    { id:'orilla', x:22, y:20,      galaxy:'Ida', sector:'Asgard',           name:'Orilla',   type:'těžební',   bonus:{mining:1.2}, desc:'Odlehlý svět s ložisky Trinia.', defense:210, population:18, owner:'asgard' },
    { id:'halla', x:49, y:16,       galaxy:'Ida', sector:'Asgard',           name:'Halla',    type:'průmyslová', bonus:{mining:1.15}, desc:'Svět ovládaný Replikátory.', defense:380, population:8, owner:'replicator' },
    { id:'othala', x:75, y:22,      galaxy:'Ida', sector:'Asgard',           name:'Othala',   type:'výzkumná',  bonus:{research:1.2}, desc:'Bývalý domov Asgardů.', defense:150, population:14, owner:null },
    { id:'ida-prime', x:34, y:47,   galaxy:'Ida', sector:'Hlubina',          name:'Ida Prime', type:'oceánská', bonus:{population:1.1}, desc:'Klidný oceánský svět.', defense:55, population:11, owner:null },
    { id:'kheb', x:64, y:57,        galaxy:'Mléčná dráha', sector:'Okraj',   name:'Kheb',     type:'lesní',     bonus:{morale:5}, desc:'Tajemný svět mnichů.', defense:65, population:9, owner:null },
    { id:'edora', x:84, y:14,       galaxy:'Mléčná dráha', sector:'Sol',     name:'Edora',    type:'zemědělská', bonus:{population:1.2}, desc:'Úrodná zemědělská planeta.', defense:45, population:14, owner:null },
    { id:'m7g677', x:79, y:47,      galaxy:'Pegasus', sector:'Genii',        name:'M7G-677',  type:'výzkumná',  bonus:{research:1.1}, desc:'Svět s antickým štítem.', defense:95, population:13, owner:null },
    { id:'taris', x:65, y:45,       galaxy:'Ida', sector:'Hlubina',          name:'Taris',    type:'pouštní',   bonus:{mining:1.25}, desc:'Pouštní svět bohatý na rudy.', defense:75, population:10, owner:null }
  ];

  const DEFAULT_CONFIG = {
    version: VERSION,
    startingResources: { naquadah: 1200, trinium: 650, energy: 60 },
    colonizeBase: { naquadah: 500, trinium: 250 },
    anomalies: [
      { name:'Starověká pevnost', desc:'Opuštěná základna plná technologií.', risk:'medium', lootHint:'fragmenty a výzkum' },
      { name:'Naleziště krystalů', desc:'Zóna bohatá na volný naquadah.', risk:'low', lootHint:'suroviny' },
      { name:'Anomální zóna', desc:'Nestabilní prostor prověří posádku.', risk:'high', lootHint:'velká kořist, velké riziko' },
      { name:'Vrak starověké lodě', desc:'Trosky s funkčními systémy.', risk:'medium', lootHint:'lodě a fragmenty' },
      { name:'Neznámý signál', desc:'Opakující se vysílání z prázdna.', risk:'low', lootHint:'suroviny nebo výzkum' },
      { name:'Pirátské doupě', desc:'Úkryt nájezdníků plný lupu.', risk:'high', lootHint:'velká kořist po boji' }
    ]
  };

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function num(v, fallback) { const n = Number(v); return Number.isFinite(n) ? n : (fallback || 0); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  let dynamicRaces = [];
  function registerNewRaces(state) {
    dynamicRaces = state && Array.isArray(state.newRaces) ? state.newRaces : [];
    return dynamicRaces;
  }
  function allRaces(state) {
    const extra = state && Array.isArray(state.newRaces) ? state.newRaces : dynamicRaces;
    return RACES.concat(extra.filter(r => !RACES.some(x => x.id === r.id)));
  }
  function raceById(id, state) {
    return RACES.find(r => r.id === id) ||
      (state && Array.isArray(state.newRaces) ? state.newRaces.find(r => r.id === id) : null) ||
      dynamicRaces.find(r => r.id === id) || null;
  }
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
      id:p.id, x:p.x, y:p.y, galaxy:p.galaxy, sector:p.sector, name:p.name, type:p.type, bonus:clone(p.bonus),
      desc:p.desc, defensePower:p.defense, population:p.population,
      status: p.id === 'home' ? 'home' : (p.owner ? 'ai' : 'neutral'),
      ownerRaceId: p.owner || null, scouted:false,
      buildings: defaultBuildings(p.id === 'home'), buildQueue:[], buildsToday:0, buildDay:'',
      garrison:{ infantry:0, universal:0, ship:0, capital:0 },
      labSpec:null, labSpecCooldownSec:0,
      spec: p.id === 'home' ? null : specForPlanetType(p.type), specCooldownSec:0
    }));
  }

  function createInitialState(config, nowMs, opts) {
    const cfg = config && typeof config === 'object' ? config : DEFAULT_CONFIG;
    const start = cfg.startingResources || DEFAULT_CONFIG.startingResources;
    const now = nowMs || Date.now();
    const state = {
      version: VERSION, raceId:null, needsRaceChoice:true,
      resources:{ naquadah:num(start.naquadah,1200), trinium:num(start.trinium,650), energy:num(start.energy,60) },
      morale:70, techFragments:0,
      planets:freshPlanets(),
      research:Object.fromEntries(RESEARCH_KEYS.map(k => [k,{level:0}])), researchQueue:[],
      reserveUnits:{ infantry:10, universal:2, ship:0, capital:0 },
      fleets:[
        { id:1, name:'Hlavní flotila', units:{ infantry:0, universal:0, ship:0, capital:0 } },
        { id:2, name:'Úderná jednotka', units:{ infantry:0, universal:0, ship:0, capital:0 } },
        { id:3, name:'Obranný štít', units:{ infantry:0, universal:0, ship:0, capital:0 } }
      ],
      unitQueue:[], aiFactions:[], messages:[], pendingAttacks:[], battleLogs:[], heroes:[],
      missions:[], aiMissions:[], missionHistory:[], missionSeq:1, anomalySeq:1, scienceBankSec:0,
      doctrine:null, doctrineCooldownSec:0, campaign:defaultCampaign(), rankingSnapshot:null,
      newRaces:[], newRaceSeq:1, newRaceCooldownSec:2700, pendingSecession:null,
      scientists:{ military:4, economy:3, exploration:3 },
      projects:defaultProjects(), reverseDiscounts:{},
      market:{ priceTrinium:142, history:[{ naquadah:70, trinium:142 }] },
      anomalies:[],
      ageSec:0, aiTimerSec:0, lastTickAt:now, createdAt:now, messageSeq:1,
      ...defaultV30(now),
      galaxy:defaultGalaxy(), season:defaultSeason(now, 1),
      worldSeed: sanitizeSeed(opts && opts.seed, now),
      exploration:defaultExploration(), governors:defaultGovernors(), challenge:null
    };
    ensureAnomalies(state, opts && opts.seed ? seededRng(state.worldSeed ^ 0x9e3779b9) : undefined);
    registerNewRaces(state);
    return state;
  }

  function initialRelation(raceDef) { return clamp(Math.round(30 - raceDef.aggression * 70), -100, 100); }
  function initialDiplomacy(raceDef) { return raceDef.aggression >= 0.85 ? 'war' : 'neutral'; }
  function initAiFactions(state) {
    state.aiFactions = RACES.filter(r => r.id !== state.raceId).map(r => ({
      raceId:r.id, power: Math.round(150 + r.aggression * 350),
      relation: initialRelation(r), status: initialDiplomacy(r),
      research:{ military:0, economy:0, exploration:0 }, researchProgress:0,
      doctrine: doctrineForRace(r), buildingsBuilt:0
    }));
  }
  function heroDef(raceId, role) {
    const names = HERO_NAMES[raceId] || HERO_NAMES.earth;
    const idx = HERO_ROLE_KEYS.indexOf(role);
    return { id: raceId + '-' + role, raceId, role, name: names[idx] || role };
  }
  function initHeroes(state) {
    if (!state.raceId || (state.heroes && state.heroes.length)) return;
    state.heroes = ['engineer','commander'].map((role, i) => {
      const def = heroDef(state.raceId, role);
      return { ...def, level:1, xp:0, abilityCooldownSec:0, injuredSec:0, equipment:{},
        assignment:{ type: i === 0 ? 'planet' : 'empire', targetId: i === 0 ? 'home' : null } };
    });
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
    initHeroes(state);
    updateRankingSnapshot(state, true);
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

  /* Součet bonusů hrdinů pro daný kontext {planetId, fleetId}. Empire platí všude,
     planeta na své planetě (a výrobu/výzkum impéria), flotila jen v boji. */
  function heroBonuses(state, ctx) {
    ctx = ctx || {};
    const out = { production:0, buildSpeed:0, recruitSpeed:0, research:0, trade:0,
                  diplomacy:0, attack:0, defense:0, morale:0, colonize:0 };
    (state.heroes || []).forEach(h => {
      if (num(h.injuredSec) > 0) return;
      const a = h.assignment || { type:'none' };
      if (a.type === 'none') return;
      const applies =
        a.type === 'empire' ||
        (a.type === 'planet' && (!ctx.planetId || a.targetId === ctx.planetId)) ||
        (a.type === 'fleet' && ctx.fleetId && Number(a.targetId) === Number(ctx.fleetId));
      if (!applies) return;
      const def = HERO_ROLES[h.role]; if (!def) return;
      const scale = 1 + (clamp(h.level,1,10) - 1) * 0.25;
      Object.keys(out).forEach(k => { if (def[k]) out[k] += def[k] * scale; });
      Object.values(h.equipment || {}).forEach(itemKey => {
        const item = EQUIPMENT[itemKey];
        if (item) Object.keys(out).forEach(k => { if (item.bonuses[k]) out[k] += item.bonuses[k]; });
      });
    });
    if (state.buffs) {
      if (num(state.buffs.attackSec) > 0) out.attack += 0.15;
      if (num(state.buffs.tradeSec) > 0) out.trade += 0.15;
      if (num(state.buffs.productionSec) > 0) out.production += 0.15;
    }
    return out;
  }
  function activeHeroes(state) {
    return (state.heroes || []).filter(h => h.assignment && h.assignment.type !== 'none');
  }
  function heroPool(state) {
    if (!state.raceId) return [];
    const owned = new Set((state.heroes || []).map(h => h.id));
    return HERO_ROLE_KEYS.map(role => heroDef(state.raceId, role)).filter(d => !owned.has(d.id));
  }
  function heroRecruitCost(state) {
    const owned = (state.heroes || []).length;
    return { naquadah: 400 + owned * 250, trinium: 200 + owned * 120, fragments: Math.max(0, owned - 1) * 3 };
  }
  function recruitHero(state, heroId) {
    const def = heroPool(state).find(d => d.id === heroId);
    if (!def) return { ok:false, reason:'Hrdina není k dispozici.' };
    const cost = heroRecruitCost(state);
    if (state.resources.naquadah < cost.naquadah || state.resources.trinium < cost.trinium || state.techFragments < cost.fragments)
      return { ok:false, reason:'Nábor vyžaduje ' + cost.naquadah + ' Naq, ' + cost.trinium + ' Tri' + (cost.fragments ? ' a ' + cost.fragments + ' fragmentů' : '') + '.' };
    state.resources.naquadah -= cost.naquadah; state.resources.trinium -= cost.trinium;
    state.techFragments -= cost.fragments;
    state.heroes.push({ ...def, level:1, xp:0, assignment:{ type:'none', targetId:null } });
    return { ok:true, cost, hero:def };
  }
  function assignHero(state, heroId, type, targetId) {
    const hero = (state.heroes || []).find(h => h.id === heroId);
    if (!hero) return { ok:false, reason:'Hrdina nebyl nalezen.' };
    if (num(hero.injuredSec) > 0 && type !== 'none') return { ok:false, reason:hero.name + ' je zraněný a odpočívá.' };
    if (!['none','empire','planet','fleet'].includes(type)) return { ok:false, reason:'Neplatné přiřazení.' };
    if (type === 'planet' && !playerPlanets(state).some(p => p.id === targetId))
      return { ok:false, reason:'Hrdinu lze přiřadit jen na tvou planetu.' };
    if (type === 'fleet' && !state.fleets.some(f => f.id === Number(targetId)))
      return { ok:false, reason:'Flotila nebyla nalezena.' };
    if (type !== 'none' && hero.assignment.type === 'none' && activeHeroes(state).length >= 3)
      return { ok:false, reason:'Aktivní mohou být nejvýš 3 hrdinové. Nejdřív někoho odvolej.' };
    hero.assignment = { type, targetId: type === 'planet' ? targetId : (type === 'fleet' ? Number(targetId) : null) };
    return { ok:true };
  }
  function gainHeroXp(state, roles, amount, ctx) {
    ctx = ctx || {};
    (state.heroes || []).forEach(h => {
      if (!roles.includes(h.role) || !h.assignment || h.assignment.type === 'none') return;
      if (ctx.planetId && h.assignment.type === 'planet' && h.assignment.targetId !== ctx.planetId) return;
      if (ctx.fleetId && h.assignment.type === 'fleet' && Number(h.assignment.targetId) !== Number(ctx.fleetId)) return;
      if (h.level >= 10) return;
      h.xp += amount;
      while (h.level < 10 && h.xp >= h.level * 100) { h.xp -= h.level * 100; h.level++; }
    });
  }
  function race(state) { return raceById(state.raceId) || RACES[0]; }

  /* ---------- Výzkum v23 ---------- */
  function researchLevel(state, id) {
    return clamp(Math.floor(num(state.research && state.research[id] && state.research[id].level)), 0, 30);
  }
  function queuedResearchCount(state, id) {
    return (state.researchQueue || []).filter(q => q.techId === id).length;
  }
  function projectedResearchLevel(state, id) { return researchLevel(state, id) + queuedResearchCount(state, id); }
  function hasTech(state, id, level) { return researchLevel(state, id) >= (level || 1); }
  function hasRaceTech(state) {
    return !!(state.raceId && hasTech(state, 'race_' + state.raceId, 1));
  }
  function doctrineOf(state) { return state && DOCTRINES[state.doctrine] ? state.doctrine : null; }
  function projectCompletions(state, id) {
    return clamp(Math.floor(num(state && state.projects && state.projects[id] && state.projects[id].completions)), 0, 5);
  }
  function techEffects(state) {
    const L = id => researchLevel(state, id);
    const special = hasRaceTech(state) ? state.raceId : null;
    const doctrine = doctrineOf(state);
    const prometheus = projectCompletions(state, 'prometheus');
    const camp = state && state.campaign ? state.campaign : null;
    const ascended = !!(camp && camp.ascension && camp.ascension.ascended);
    const destinyWon = !!(camp && camp.destiny && camp.destiny.won);
    const zpmStab = projectCompletions(state, 'zpmStabilization');
    return {
      attack: L('weapons') * 0.08 + L('weapons2') * 0.06 + (hasTech(state,'beams') ? 0.10 : 0)
        + (special === 'ori' ? 0.10 : 0) + (special === 'jaffa' ? 0.12 : 0)
        + (doctrine === 'military' ? 0.10 : 0) - (doctrine === 'economic' ? 0.05 : 0)
        + prometheus * 0.05,
      defense: L('shields') * 0.08 + L('shields2') * 0.06 + prometheus * 0.03,
      planetDefense: L('defenseNet') * 0.08 + (special === 'tollan' ? 0.15 : 0)
        + (special === 'genii' ? 0.15 : 0) + (special === 'nox' ? 0.20 : 0),
      homeDefense: special === 'earth' ? 0.30 : 0,
      lossFactor: clamp(1 - L('shields') * 0.04 - L('shields2') * 0.03
        - (special === 'goauld' ? 0.15 : 0) - (special === 'genii' ? 0.10 : 0), 0.35, 1),
      production: L('mining') * 0.10 + L('automation') * 0.06 + (hasTech(state,'supergate') ? 0.15 : 0)
        + (special === 'optric' ? 0.12 : 0) + (special === 'ancient' ? 0.10 : 0)
        + (special === 'replicator' ? 0.10 : 0)
        - (doctrine === 'military' ? 0.05 : 0) + (doctrine === 'economic' ? 0.08 : 0)
        - (doctrine === 'exploration' ? 0.03 : 0) + zpmStab * 0.04
        + (ascended ? 0.10 : 0) + (destinyWon ? 0.05 : 0),
      urbanization: L('urbanization') * 0.15 + (special === 'aschen' ? 0.20 : 0),
      upkeepFactor: clamp(1 - L('automation') * 0.04 - (special === 'travelers' ? 0.20 : 0), 0.5, 1),
      buildSpeed: L('logistics') * 0.05,
      recruitSpeed: L('logistics') * 0.05 + (special === 'asgard' ? 0.25 : 0) + (special === 'replicator' ? 0.30 : 0),
      trade: L('tradeNetworks') * 0.08 + (special === 'outcasts' ? 0.15 : 0) + (doctrine === 'economic' ? 0.10 : 0),
      market: L('tradeNetworks') * 0.01,
      energyBonus: (hasTech(state,'zpm') ? 50 : 0) + (special === 'ancient' ? 100 : 0) + zpmStab * 40,
      colonizeDiscount: clamp(L('hyperdrive') * 0.05 + L('hyperdrive2') * 0.04
        + L('colonizationModules') * 0.05 + (hasTech(state,'supergate') ? 0.10 : 0)
        + (doctrine === 'exploration' ? 0.05 : 0), 0, 0.65),
      scoutFactor: clamp(1 - L('sensors') * 0.20 - (doctrine === 'exploration' ? 0.25 : 0), 0, 1),
      scoutFree: L('hyperdrive2') >= 1 || special === 'tokra',
      loot: 1 + (special === 'wraith' ? 0.50 : 0) + (special === 'outcasts' ? 0.35 : 0),
      moraleBonus: (special === 'goauld' ? 10 : 0) + (special === 'ori' ? 15 : 0) + (special === 'jaffa' ? 10 : 0),
      diplomacyBonus: (special === 'tokra' ? 25 : 0) + (special === 'nox' ? 15 : 0),
      science: L('ancientDatabase') * 0.10 + (doctrine === 'scientific' ? 0.20 : 0)
        + (ascended ? 0.15 : 0),
      travelSpeed: L('hyperdrive') * 0.04 + L('hyperdrive2') * 0.06 + (hasTech(state,'intergalacticBridge') ? 0.10 : 0)
        + (doctrine === 'exploration' ? 0.12 : 0),
      radar: L('sensors') >= 2
    };
  }
  function labLevels(state) {
    return playerPlanets(state).reduce((s,pl) => s + (pl.buildings.researchLab || 0), 0);
  }
  function sciencePerMinute(state, branch) {
    const labs = effectiveLabLevels(state);
    const planetBonus = playerPlanets(state).reduce((s,pl) =>
      s + ((pl.bonus && pl.bonus.research) ? (pl.bonus.research - 1) : 0), 0);
    const base = 4 + labs * 6;
    const total = base * race(state).research * (1 + heroBonuses(state).research)
      * (1 + planetBonus) * (1 + techEffects(state).science + outpostBonus(state, 'science')) * (1 + archiveLevels(state) * 0.12)
      * seasonLegacyFactor(state, 'science');
    if (!branch) return Math.round(total * 10) / 10;
    return Math.round(total * branchScienceFactor(state, branch) * 10) / 10;
  }
  /* Vědci v25: laboratoře dávají vědce, hráč je rozdělí mezi větve. */
  function scientistTotal(state) { return Math.floor(effectiveLabLevels(state) * 10); }
  function scientistAllocation(state) {
    const a = (state && state.scientists) || {};
    return { military:Math.max(0, Math.floor(num(a.military))),
             economy:Math.max(0, Math.floor(num(a.economy))),
             exploration:Math.max(0, Math.floor(num(a.exploration))) };
  }
  function scientistAssigned(state) {
    const a = scientistAllocation(state);
    return a.military + a.economy + a.exploration;
  }
  function scientistFree(state) { return Math.max(0, scientistTotal(state) - scientistAssigned(state)); }
  /* Po ztrátě laboratoře/planety ořízni přiřazení, nikdy záporné ani nad součet. */
  function trimScientists(state) {
    state.scientists = scientistAllocation(state);
    let excess = scientistAssigned(state) - scientistTotal(state);
    while (excess > 0) {
      const branch = BRANCH_KEYS.slice().sort((a,b) => state.scientists[b] - state.scientists[a])[0];
      if (state.scientists[branch] <= 0) break;
      const cut = Math.min(excess, state.scientists[branch]);
      state.scientists[branch] -= cut; excess -= cut;
    }
    return state.scientists;
  }
  function labSpecLevels(state, branch) {
    return playerPlanets(state).reduce((s,pl) =>
      s + (pl.labSpec === branch ? (pl.buildings.researchLab || 0) : 0), 0);
  }
  /* Faktor rychlosti větve: rovnoměrné rozdělení vědců = 1, vše do jedné ≈ 1,9, žádní = 0,55. */
  function branchScienceFactor(state, branch) {
    if (branch === 'race') branch = null;
    const total = scientistTotal(state);
    const assigned = branch ? scientistAllocation(state)[branch] : scientistAssigned(state) / 3;
    let factor = total > 0 ? 0.55 + 1.35 * (assigned / total) : 1;
    const doctrine = doctrineOf(state);
    if (doctrine === 'scientific') factor *= 1.10;
    else if (doctrine && branch) factor *= DOCTRINES[doctrine].branch === branch ? 1.30 : 0.92;
    if (branch) factor *= 1 + Math.min(0.35, labSpecLevels(state, branch) * 0.04);
    return factor;
  }
  function branchSpeeds(state) {
    return { military:sciencePerMinute(state, 'military'),
             economy:sciencePerMinute(state, 'economy'),
             exploration:sciencePerMinute(state, 'exploration') };
  }
  /* Po změně vědců/doktríny/specializace přepočítej ETA fronty podle nové rychlosti. */
  function rescaleResearchQueue(state, oldSpeeds) {
    (state.researchQueue || []).forEach(item => {
      const def = TECH_BY_ID[item.techId]; if (!def) return;
      const branch = BRANCH_KEYS.includes(def.branch) ? def.branch : null;
      const oldSpeed = branch ? oldSpeeds[branch] : sciencePerMinute(state);
      const newSpeed = branch ? sciencePerMinute(state, branch) : sciencePerMinute(state);
      if (oldSpeed > 0 && newSpeed > 0 && Math.abs(oldSpeed - newSpeed) > 0.001) {
        item.remainingSec = Math.max(5, Math.round(item.remainingSec * oldSpeed / newSpeed));
        item.totalSec = Math.max(item.remainingSec, Math.round(item.totalSec * oldSpeed / newSpeed));
      }
    });
  }
  function researchCost(state, id) {
    const def = TECH_BY_ID[id];
    if (!def) return { naquadah:0, trinium:0, fragments:0, timeSec:0 };
    const level = projectedResearchLevel(state, id);
    const lab = playerPlanets(state).reduce((s,pl) => Math.max(s, pl.buildings.researchLab || 0), 0);
    const discount = clamp(1 - lab * 0.03, 0.75, 1) / (1 + heroBonuses(state).research * 0.5);
    const reverseDiscount = clamp(num(state.reverseDiscounts && state.reverseDiscounts[id]), 0, 0.5);
    const factor = Math.pow(1.55, level) * discount * (1 - reverseDiscount);
    const science = Math.max(1, sciencePerMinute(state, def.branch));
    return {
      naquadah: Math.ceil(def.costN * factor),
      trinium: Math.ceil(def.costT * factor),
      fragments: Math.ceil((def.costF || 0) * (level + 1) * (1 - reverseDiscount)),
      timeSec: Math.max(20, Math.round(def.timeSec * Math.pow(1.45, level) * 10 / science * (1 - reverseDiscount))),
      reverseDiscount
    };
  }
  function techMissingPrereq(state, id, useProjected) {
    const def = TECH_BY_ID[id]; if (!def) return [];
    return def.prereq.filter(pair => {
      const have = useProjected ? projectedResearchLevel(state, pair[0]) : researchLevel(state, pair[0]);
      return have < pair[1];
    }).map(pair => ({ id:pair[0], name:TECH_BY_ID[pair[0]].name, level:pair[1],
                      have: useProjected ? projectedResearchLevel(state, pair[0]) : researchLevel(state, pair[0]) }));
  }
  function techStatus(state, id) {
    const def = TECH_BY_ID[id];
    if (!def) return { status:'unknown', level:0, maxLevel:0, missing:[] };
    const level = researchLevel(state, id);
    const queued = queuedResearchCount(state, id);
    const missing = techMissingPrereq(state, id, true);
    let status = 'available';
    if (def.branch === 'race' && def.raceId !== state.raceId) status = 'other-race';
    else if (level >= def.maxLevel) status = 'done';
    else if ((state.researchQueue || []).length && state.researchQueue[0].techId === id) status = 'active';
    else if (queued > 0) status = 'queued';
    else if (missing.length) status = 'locked';
    return { status, level, maxLevel:def.maxLevel, queued, missing,
             projectedLevel: level + queued };
  }
  function enqueueResearch(state, id) {
    const def = TECH_BY_ID[id];
    if (!def) return { ok:false, reason:'Neznámá technologie.' };
    if (def.branch === 'race' && def.raceId !== state.raceId)
      return { ok:false, reason:'Tuto technologii má jen rasa ' + (raceById(def.raceId) || {}).name + '.' };
    if (labLevels(state) < 1) return { ok:false, reason:'Chybí výzkumná laboratoř.' };
    if (projectedResearchLevel(state, id) >= def.maxLevel)
      return { ok:false, reason:'Technologie je na maximální úrovni.' };
    const missing = techMissingPrereq(state, id, true);
    if (missing.length)
      return { ok:false, reason:'Nejdřív vyzkoumej: ' + missing.map(m => m.name + ' úroveň ' + m.level).join(', ') + '.' };
    state.researchQueue = state.researchQueue || [];
    if (state.researchQueue.length >= 4)
      return { ok:false, reason:'Fronta výzkumu je plná (1 aktivní + 3 ve frontě).' };
    const cost = researchCost(state, id);
    if (state.resources.naquadah < cost.naquadah || state.resources.trinium < cost.trinium || state.techFragments < cost.fragments)
      return { ok:false, reason:'Výzkum vyžaduje ' + cost.naquadah + ' Naq, ' + cost.trinium + ' Tri' +
        (cost.fragments ? ' a ' + cost.fragments + ' fragmentů' : '') + '. Platí se při zařazení.' };
    state.resources.naquadah -= cost.naquadah;
    state.resources.trinium -= cost.trinium;
    state.techFragments -= cost.fragments;
    if (state.reverseDiscounts && state.reverseDiscounts[id]) delete state.reverseDiscounts[id];
    let researchTime = cost.timeSec;
    if (state.scienceBankSec > 0) {
      const usedBank = Math.min(state.scienceBankSec, Math.max(0, researchTime - 20));
      researchTime -= usedBank; state.scienceBankSec -= usedBank;
    }
    const item = { techId:id, remainingSec:researchTime, totalSec:researchTime,
                   paid:{ naquadah:cost.naquadah, trinium:cost.trinium, fragments:cost.fragments } };
    state.researchQueue.push(item);
    return { ok:true, cost, active: state.researchQueue.length === 1, queueLength: state.researchQueue.length };
  }
  /* Zpětná kompatibilita: staré applyResearch teď výzkum zařadí, nedokončí okamžitě. */
  function applyResearch(state, id) { return enqueueResearch(state, id); }
  function cancelResearch(state, index) {
    const queue = state.researchQueue || [];
    index = Math.floor(num(index));
    if (index < 0 || index >= queue.length) return { ok:false, reason:'Ve frontě takový výzkum není.' };
    const item = queue[index];
    const paid = item.paid || { naquadah:0, trinium:0, fragments:0 };
    const refundFactor = index === 0 ? 0.5 : 1;
    const refund = { naquadah:Math.floor(paid.naquadah * refundFactor),
                     trinium:Math.floor(paid.trinium * refundFactor),
                     fragments:Math.floor((paid.fragments || 0) * refundFactor) };
    state.resources.naquadah += refund.naquadah;
    state.resources.trinium += refund.trinium;
    state.techFragments += refund.fragments;
    queue.splice(index, 1);
    /* Po zrušení předpokladu zruš i navazující výzkumy ve frontě s plnou náhradou. */
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < queue.length; i++) {
        /* Předpoklad musí splňovat hotové úrovně + dřívější položky fronty. */
        const def = TECH_BY_ID[queue[i].techId];
        const okPrereq = def.prereq.every(pair =>
          researchLevel(state, pair[0]) + queue.slice(0, i).filter(q => q.techId === pair[0]).length >= pair[1]);
        if (!okPrereq) {
          const p = queue[i].paid || {};
          state.resources.naquadah += p.naquadah || 0;
          state.resources.trinium += p.trinium || 0;
          state.techFragments += p.fragments || 0;
          queue.splice(i, 1); changed = true; break;
        }
      }
    }
    return { ok:true, refund, active: index === 0 };
  }
  function isUnitUnlocked(state, key) {
    const def = UNITS[key];
    return !!def && (!def.requiresTech || hasTech(state, def.requiresTech, 1));
  }
  function isBuildingUnlocked(state, key, planet) {
    const def = BUILDINGS[key];
    if (!def) return false;
    if (def.requiresTech && !hasTech(state, def.requiresTech, 1)) return false;
    const camp = state.campaign && state.campaign.atlantis;
    if (def.unique === 'atlantis') return !!(camp && camp.unlocked && planet && planet.id === 'atlantis');
    if (def.unique === 'archive') return !!(camp && camp.unlocked);
    return true;
  }
  function buildingLockReason(state, key, planet) {
    const def = BUILDINGS[key];
    if (!def) return 'Neznámá budova.';
    if (def.requiresTech && !hasTech(state, def.requiresTech, 1))
      return 'Budova je zamčená. Nejdřív vyzkoumej ' + TECH_BY_ID[def.requiresTech].name + '.';
    const camp = state.campaign && state.campaign.atlantis;
    if (def.unique === 'atlantis' && !(camp && camp.unlocked))
      return 'Štítový generátor vyžaduje získanou Atlantis (kampaň etapa I).';
    if (def.unique === 'atlantis' && (!planet || planet.id !== 'atlantis'))
      return 'Štítový generátor lze postavit jen na Atlantis.';
    if (def.unique === 'archive' && !(camp && camp.unlocked))
      return 'Antický archiv vyžaduje získanou Atlantis (kampaň etapa I).';
    return null;
  }
  function aiResearchTotal(faction) {
    const r = (faction && faction.research) || {};
    return (r.military || 0) + (r.economy || 0) + (r.exploration || 0);
  }

  /* ---------- Výzkum do hloubky v25 ---------- */
  function chooseDoctrine(state, doctrineId) {
    const def = DOCTRINES[doctrineId];
    if (!def) return { ok:false, reason:'Neznámá doktrína.' };
    if (state.doctrine === doctrineId) return { ok:false, reason:'Tato doktrína už platí.' };
    if (num(state.doctrineCooldownSec) > 0)
      return { ok:false, reason:'Doktrínu lze znovu změnit za ' + Math.ceil(state.doctrineCooldownSec / 60) + ' min.' };
    const first = !state.doctrine;
    if (!first) {
      if (state.resources.naquadah < DOCTRINE_CHANGE_COST.naquadah
          || state.resources.trinium < DOCTRINE_CHANGE_COST.trinium)
        return { ok:false, reason:'Změna doktríny vyžaduje ' + DOCTRINE_CHANGE_COST.naquadah +
          ' Naq a ' + DOCTRINE_CHANGE_COST.trinium + ' Tri.' };
      state.resources.naquadah -= DOCTRINE_CHANGE_COST.naquadah;
      state.resources.trinium -= DOCTRINE_CHANGE_COST.trinium;
    }
    const oldSpeeds = branchSpeeds(state);
    state.doctrine = doctrineId;
    state.doctrineCooldownSec = first ? 900 : DOCTRINE_COOLDOWN_SEC;
    rescaleResearchQueue(state, oldSpeeds);
    pushMessage(state, null, 'Doktrína zvolena',
      def.name + ': ' + def.desc + ' Postih: ' + def.penalty, 'event');
    return { ok:true, doctrine:doctrineId, first, cost:first ? { naquadah:0, trinium:0 } : DOCTRINE_CHANGE_COST };
  }

  function setScientists(state, branch, delta) {
    if (!BRANCH_KEYS.includes(branch)) return { ok:false, reason:'Neznámá větev výzkumu.' };
    delta = Math.floor(num(delta));
    if (!delta) return { ok:false, reason:'Zadej změnu počtu vědců.' };
    trimScientists(state);
    const oldSpeeds = branchSpeeds(state);
    if (delta > 0) {
      const free = scientistFree(state);
      if (free <= 0) return { ok:false, reason:'Žádní volní vědci. Postav nebo vylepši laboratoř, nebo odeber vědce z jiné větve.' };
      delta = Math.min(delta, free);
      state.scientists[branch] += delta;
    } else {
      delta = -Math.min(-delta, state.scientists[branch]);
      if (!delta) return { ok:false, reason:'V této větvi žádní vědci nejsou.' };
      state.scientists[branch] += delta;
    }
    rescaleResearchQueue(state, oldSpeeds);
    return { ok:true, branch, delta, allocation:scientistAllocation(state),
             total:scientistTotal(state), free:scientistFree(state), speeds:branchSpeeds(state) };
  }

  function setLabSpecialization(state, planetId, branch) {
    const planet = state.planets.find(pl => pl.id === planetId);
    if (!planet || (planet.status !== 'home' && planet.status !== 'owned'))
      return { ok:false, reason:'Specializovat lze jen laboratoř na tvé planetě.' };
    if (branch !== null && !BRANCH_KEYS.includes(branch))
      return { ok:false, reason:'Neznámé zaměření laboratoře.' };
    if ((planet.buildings.researchLab || 0) < 1)
      return { ok:false, reason:'Na planetě ' + planet.name + ' není výzkumná laboratoř.' };
    if ((planet.labSpec || null) === branch)
      return { ok:false, reason:'Toto zaměření už laboratoř má.' };
    if (num(planet.labSpecCooldownSec) > 0)
      return { ok:false, reason:'Zaměření laboratoře lze změnit za ' +
        Math.ceil(planet.labSpecCooldownSec / 60) + ' min.' };
    const oldSpeeds = branchSpeeds(state);
    planet.labSpec = branch;
    planet.labSpecCooldownSec = 1800;
    rescaleResearchQueue(state, oldSpeeds);
    return { ok:true, planetId, branch, speeds:branchSpeeds(state) };
  }

  function projectCost(state, id) {
    const def = PROJECTS[id]; if (!def) return 0;
    const done = projectCompletions(state, id);
    return Math.ceil(def.baseFragments * Math.pow(1.6, done));
  }
  function projectState(state, id) {
    const def = PROJECTS[id]; if (!def) return null;
    const proj = (state.projects && state.projects[id]) || { invested:0, completions:0 };
    const cost = projectCost(state, id);
    return { id, name:def.name, desc:def.desc, reward:def.reward,
             invested:clamp(Math.floor(num(proj.invested)), 0, cost), cost,
             completions:clamp(Math.floor(num(proj.completions)), 0, 5),
             remaining:Math.max(0, cost - Math.floor(num(proj.invested))) };
  }
  function grantFreeTechLevel(state) {
    const candidates = TECHS.filter(def => def.branch !== 'race'
      && projectedResearchLevel(state, def.id) < def.maxLevel
      && !techMissingPrereq(state, def.id, true).length)
      .sort((a,b) => researchCost(state, a.id).timeSec - researchCost(state, b.id).timeSec);
    if (!candidates.length) return null;
    const def = candidates[0];
    if (!state.research[def.id]) state.research[def.id] = { level:0 };
    state.research[def.id].level = Math.min(def.maxLevel, state.research[def.id].level + 1);
    return def;
  }
  function investProject(state, id, amount) {
    const def = PROJECTS[id];
    if (!def) return { ok:false, reason:'Neznámý projekt.' };
    amount = Math.floor(num(amount));
    if (amount < 1) return { ok:false, reason:'Investuj aspoň 1 fragment.' };
    if (!state.projects) state.projects = defaultProjects();
    if (!state.projects[id]) state.projects[id] = { invested:0, completions:0 };
    const proj = state.projects[id];
    const cost = projectCost(state, id);
    const needed = Math.max(0, cost - Math.floor(num(proj.invested)));
    if (needed <= 0) return { ok:false, reason:'Projekt je připraven k dokončení.' };
    amount = Math.min(amount, needed);
    if (state.techFragments < amount)
      return { ok:false, reason:'Nemáš tolik fragmentů (máš ' + state.techFragments + ', potřeba ' + amount + '). Fragmenty získáš z expedic a bitev.' };
    state.techFragments -= amount;
    proj.invested = Math.floor(num(proj.invested)) + amount;
    let completed = false, rewardText = '';
    if (proj.invested >= cost) {
      completed = true;
      proj.invested = 0;
      proj.completions = clamp(Math.floor(num(proj.completions)) + 1, 0, 5);
      if (id === 'ancientArchive') {
        const free = grantFreeTechLevel(state);
        state.scienceBankSec = (state.scienceBankSec || 0) + 600;
        rewardText = free
          ? 'Technologie ' + free.name + ' úroveň ' + state.research[free.id].level + ' zdarma a výzkumný bonus 10 min vědy.'
          : 'Všechny dostupné technologie máš – místo toho výzkumný bonus 10 min vědy navíc.';
        ensureCampaign(state).ascension.artifacts += 1;
        rewardText += ' Navíc artefakt Antiků (studuj ho v Kampani).';
        if (!free) state.scienceBankSec += 600;
      } else if (id === 'prometheus') {
        rewardText = 'Trvale útok +5 % a obrana +3 % (dokončeno ' + proj.completions + '×).';
      } else if (id === 'zpmStabilization') {
        rewardText = 'Trvale kapacita energie +40 a produkce +4 % (dokončeno ' + proj.completions + '×).';
        const campZpm = ensureCampaign(state);
        if (campZpm.atlantis.unlocked && campZpm.atlantis.zpm < CAMPAIGN.zpmMax) {
          campZpm.atlantis.zpm++;
          if (!campZpm.atlantis.zpmCharge) campZpm.atlantis.zpmCharge = 100;
          rewardText += ' Atlantis získala další ZPM (celkem ' + campZpm.atlantis.zpm + ').';
        }
      }
      const text = 'Průlomový projekt ' + def.name + ' dokončen. ' + rewardText;
      pushMessage(state, null, 'Projekt dokončen', text, 'event');
      pushMissionHistory(state, { type:'research', title:'Projekt – ' + def.name, text, won:true });
    }
    return { ok:true, invested:amount, completed, rewardText, project:projectState(state, id) };
  }

  /* Reverzní inženýrství: pokrok ke konkrétní technologii bez přeskočení předpokladů. */
  function reverseCandidate(state, branch) {
    const pool = TECHS.filter(def => def.branch !== 'race'
      && (!branch || def.branch === branch)
      && projectedResearchLevel(state, def.id) < def.maxLevel
      && !techMissingPrereq(state, def.id, true).length);
    return pool[0] || null;
  }
  function attemptReverseEngineering(state, branch, rng, sourceLabel) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const candidate = reverseCandidate(state, branch) || reverseCandidate(state, null);
    if (!candidate) return { ok:false, reason:'Žádná dostupná technologie k reverznímu inženýrství.' };
    const chance = 0.45;
    if (rng() >= chance) return { ok:true, gained:false, techId:candidate.id };
    const queued = (state.researchQueue || []).find(q => q.techId === candidate.id);
    let text;
    if (queued) {
      const cut = Math.round(queued.remainingSec * 0.25);
      queued.remainingSec = Math.max(5, queued.remainingSec - cut);
      text = 'Reverzní inženýrství (' + (sourceLabel || 'nález') + '): výzkum ' + candidate.name +
        ' je o ' + Math.ceil(cut / 60) + ' min rychlejší.';
    } else {
      if (!state.reverseDiscounts) state.reverseDiscounts = {};
      const current = clamp(num(state.reverseDiscounts[candidate.id]), 0, 0.5);
      state.reverseDiscounts[candidate.id] = clamp(current + 0.25, 0, 0.5);
      text = 'Reverzní inženýrství (' + (sourceLabel || 'nález') + '): technologie ' + candidate.name +
        ' bude o ' + Math.round(state.reverseDiscounts[candidate.id] * 100) + ' % levnější a rychlejší.';
    }
    pushMissionHistory(state, { type:'research', title:'Reverzní inženýrství – ' + candidate.name, text, won:true });
    pushMessage(state, null, 'Reverzní inženýrství', text, 'event');
    return { ok:true, gained:true, techId:candidate.id, text };
  }

  /* Jaké technologie AI zná: odvozeno z jejího výzkumu větví (prahy podle pořadí v řetězu). */
  function aiKnownTechLevel(faction, techId) {
    const def = TECH_BY_ID[techId];
    if (!def || def.branch === 'race' || !faction) return 0;
    const branchTechs = TECHS.filter(d => d.branch === def.branch);
    const index = branchTechs.findIndex(d => d.id === techId);
    const thresholds = [1, 2, 4, 6, 8, 10, 12];
    const threshold = thresholds[index] !== undefined ? thresholds[index] : 12 + index * 2;
    const count = (faction.research && faction.research[def.branch]) || 0;
    if (count < threshold) return 0;
    return clamp(1 + Math.floor((count - threshold) / 4), 1, def.maxLevel);
  }
  function techTradeCandidate(state, faction) {
    if (!faction) return null;
    const pool = TECHS.filter(def => def.branch !== 'race'
      && aiKnownTechLevel(faction, def.id) > projectedResearchLevel(state, def.id)
      && projectedResearchLevel(state, def.id) < def.maxLevel
      && !techMissingPrereq(state, def.id, true).length);
    return pool[0] || null;
  }
  function techExchangeQuote(state, raceId) {
    const faction = factionOf(state, raceId);
    const aiRace = raceById(raceId);
    if (!faction || !aiRace) return { ok:false, reason:'Rasa nebyla nalezena.' };
    const def = techTradeCandidate(state, faction);
    if (!def) return { ok:false, reason:aiRace.name + ' nemají technologii, kterou bys mohl převzít (chybí ti předpoklady, nebo už ji máš).' };
    const base = researchCost(state, def.id);
    const relationFactor = clamp(1.25 - Math.max(0, faction.relation) / 250
      - (faction.status === 'alliance' ? 0.2 : faction.status === 'trade' ? 0.1 : 0), 0.6, 1.4);
    return { ok:true, techId:def.id, techName:def.name, branch:def.branch,
             aiLevel:aiKnownTechLevel(faction, def.id),
             cost:{ naquadah:Math.ceil(base.naquadah * 1.2 * relationFactor),
                    trinium:Math.ceil(base.trinium * 1.2 * relationFactor),
                    fragments:Math.max(1, base.fragments) } };
  }
  function grantTechLevel(state, techId) {
    const def = TECH_BY_ID[techId]; if (!def) return false;
    if (!state.research[techId]) state.research[techId] = { level:0 };
    if (state.research[techId].level >= def.maxLevel) return false;
    state.research[techId].level++;
    return true;
  }
  function buyTechFromAi(state, raceId) {
    const faction = factionOf(state, raceId);
    const aiRace = raceById(raceId);
    if (!faction || !aiRace) return { ok:false, reason:'Rasa nebyla nalezena.' };
    if (faction.status === 'war') return { ok:false, reason:'S rasou ve válce technologie nevyměníš. Zkus krádež, nebo nejdřív mír.' };
    if (faction.relation < -20) return { ok:false, reason:aiRace.name + ' ti kvůli špatným vztahům (' + faction.relation + ') technologii neprodají. Zlepši vztahy darem.' };
    const quote = techExchangeQuote(state, raceId);
    if (!quote.ok) return quote;
    if (state.resources.naquadah < quote.cost.naquadah || state.resources.trinium < quote.cost.trinium
        || state.techFragments < quote.cost.fragments)
      return { ok:false, reason:'Výměna technologie ' + quote.techName + ' vyžaduje ' + quote.cost.naquadah +
        ' Naq, ' + quote.cost.trinium + ' Tri a ' + quote.cost.fragments + ' fragmentů.' };
    state.resources.naquadah -= quote.cost.naquadah;
    state.resources.trinium -= quote.cost.trinium;
    state.techFragments -= quote.cost.fragments;
    grantTechLevel(state, quote.techId);
    faction.relation = clamp(faction.relation + 5, -100, 100);
    gainHeroXp(state, ['diplomat','engineer'], 15);
    const text = aiRace.name + ' ti předali technologii ' + quote.techName + ' úroveň ' +
      state.research[quote.techId].level + '. Vztahy se zlepšily na ' + faction.relation + '.';
    pushMessage(state, raceId, 'Výměna technologií', text, 'diplomacy');
    pushMissionHistory(state, { type:'research', title:'Technologie od AI – ' + quote.techName, text, won:true });
    return { ok:true, techId:quote.techId, techName:quote.techName, cost:quote.cost, text };
  }
  function stealTechChance(state, faction) {
    if (!faction) return 0;
    const powerRatio = faction.power / Math.max(1, playerPower(state));
    let chance = 0.35 + researchLevel(state, 'sensors') * 0.07
      + (hasRaceTech(state) && state.raceId === 'tokra' ? 0.2 : 0)
      + heroBonuses(state).diplomacy * 0.3
      - clamp((powerRatio - 1) * 0.12, -0.1, 0.25);
    return clamp(Math.round(chance * 100) / 100, 0.1, 0.8);
  }
  function stealTech(state, raceId, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const faction = factionOf(state, raceId);
    const aiRace = raceById(raceId);
    if (!faction || !aiRace) return { ok:false, reason:'Rasa nebyla nalezena.' };
    const def = techTradeCandidate(state, faction);
    if (!def) return { ok:false, reason:aiRace.name + ' nemají technologii, kterou bys mohl ukrást (chybí ti předpoklady, nebo už ji máš).' };
    if (state.resources.energy < 20) return { ok:false, reason:'Krádež technologie vyžaduje 20 energie na infiltraci.' };
    state.resources.energy -= 20;
    const chance = stealTechChance(state, faction);
    const roll = rng();
    if (roll < chance) {
      grantTechLevel(state, def.id);
      faction.relation = clamp(faction.relation - 5, -100, 100);
      const text = 'Infiltrace uspěla: ukradl jsi technologii ' + def.name + ' úroveň ' +
        state.research[def.id].level + ' rase ' + aiRace.name + ', aniž by tě odhalili.';
      pushMessage(state, null, 'Krádež technologie', text, 'event');
      pushMissionHistory(state, { type:'research', title:'Ukradená technologie – ' + def.name, text, won:true });
      return { ok:true, stolen:true, detected:false, techId:def.id, techName:def.name, chance, text };
    }
    const detected = roll > 0.85;
    faction.relation = clamp(faction.relation - (detected ? 35 : 12), -100, 100);
    let war = false;
    if (detected && faction.status !== 'war' && (aiRace.aggression >= 0.6 || faction.relation <= -50)) {
      setDiplomacy(state, faction, 'war', 0); war = true;
    }
    const text = detected
      ? aiRace.name + ' tvou infiltraci odhalili. Vztahy klesly na ' + faction.relation + (war ? ' a jste ve válce.' : '.')
      : 'Krádež technologie ' + def.name + ' se nezdařila, ale neodhalili tě. Vztahy klesly na ' + faction.relation + '.';
    pushMessage(state, raceId, 'Krádež technologie', text, 'warning');
    return { ok:true, stolen:false, detected, war, techId:def.id, techName:def.name, chance, text };
  }
  function playerResearchTotal(state) {
    return RESEARCH_KEYS.reduce((s,k) => s + researchLevel(state, k), 0);
  }
  function researchComparison(state) {
    const player = playerResearchTotal(state);
    const rows = state.aiFactions.map(f => {
      const raceDef = raceById(f.raceId);
      const total = aiResearchTotal(f);
      return { raceId:f.raceId, name:raceDef ? raceDef.name : f.raceId, total,
               military:(f.research && f.research.military) || 0,
               economy:(f.research && f.research.economy) || 0,
               exploration:(f.research && f.research.exploration) || 0,
               doctrine:f.doctrine || doctrineForRace(raceDef),
               aheadBy: total - player };
    }).sort((a,b) => b.total - a.total);
    return { player, rows, ahead:rows.filter(r => r.aheadBy > 0).length };
  }


  /* ---------- Stavby v27: specializace, pole, energie, sklady ---------- */
  function planetSpec(planet) { return planet && PLANET_SPECS[planet.spec] ? planet.spec : null; }
  function specFactor(planet, kind) {
    const def = planet && PLANET_SPECS[planet.spec];
    return def && def[kind] ? def[kind] : 1;
  }
  function buildingFields(key) { return (BUILDINGS[key] && BUILDINGS[key].fields) || 1; }
  function planetFieldsUsed(planet, includeQueue) {
    let used = BUILDING_KEYS.reduce((sum,k) => sum + (planet.buildings[k] || 0) * buildingFields(k), 0);
    if (includeQueue !== false) (planet.buildQueue || []).forEach(q => { used += buildingFields(q.building); });
    return used;
  }
  function planetFieldsBase(planet) {
    const byType = { 'mateřská planeta':30, 'oceánská':26, 'průmyslová':28, 'vojenská':26,
      'těžební':24, 'výzkumná':24, 'posvátná':22, 'zemědělská':24, 'lesní':20, 'pouštní':20 };
    return (byType[planet.type] || 22) + Math.min(10, Math.floor(num(planet.population) / 10));
  }
  /* Grandfathering: planeta přes limit po migraci o nic nepřijde, jen nemůže dál stavět
     (kromě elektrárny), dokud nezbourá nebo nevyroste obyvatelstvo. */
  function planetFieldsCapacity(planet) {
    return Math.max(planetFieldsBase(planet), planetFieldsUsed(planet, true));
  }
  function planetFields(planet) {
    const used = planetFieldsUsed(planet, true);
    const capacity = planetFieldsCapacity(planet);
    return { used, capacity, free:Math.max(0, capacity - used), base:planetFieldsBase(planet),
             overLimit: used > planetFieldsBase(planet) };
  }
  function planetEnergy(planet, extraBuilding) {
    let supply = 10, use = 0;
    BUILDING_KEYS.forEach(k => {
      const lvl = (planet.buildings[k] || 0) + (extraBuilding === k ? 1 : 0);
      supply += lvl * ((BUILDINGS[k] && BUILDINGS[k].energySupply) || 0);
      use += lvl * ((BUILDINGS[k] && BUILDINGS[k].energyUse) || 0);
    });
    (planet.buildQueue || []).forEach(q => {
      supply += (BUILDINGS[q.building] && BUILDINGS[q.building].energySupply) || 0;
      use += (BUILDINGS[q.building] && BUILDINGS[q.building].energyUse) || 0;
    });
    const balance = supply - use;
    const factor = use <= supply ? 1 : clamp(supply / Math.max(1, use), 0.35, 1);
    return { supply, use, balance, factor, deficit: balance < 0 };
  }
  function storageCapacity(state) {
    let naq = 6000, tri = 4000;
    playerPlanets(state).forEach(p => {
      const mult = planetSpec(p) === 'trade' ? 1.5 : 1;
      naq += (p.buildings.warehouse || 0) * 4000 * mult;
      tri += (p.buildings.warehouse || 0) * 2500 * mult;
    });
    return { naquadah:Math.round(naq), trinium:Math.round(tri) };
  }
  function storageStatus(state) {
    const cap = storageCapacity(state);
    const out = { capacity:cap };
    ['naquadah','trinium'].forEach(k => {
      out[k] = { amount:Math.floor(state.resources[k]), capacity:cap[k],
        free:Math.max(0, cap[k] - Math.floor(state.resources[k])),
        pct: cap[k] ? state.resources[k] / cap[k] : 1,
        almostFull: state.resources[k] >= cap[k] * 0.9, full: state.resources[k] >= cap[k],
        overCapacity: state.resources[k] > cap[k] };
    });
    out.warning = out.naquadah.almostFull || out.trinium.almostFull;
    return out;
  }
  /* Přidání suroviny se stropem skladu; existující zásoba nad stropem se nemaže,
     jen další přírůstek propadne. Záporná delta (žold) projde vždy. */
  function addResourceCapped(state, key, delta) {
    if (delta <= 0) { state.resources[key] = Math.max(0, state.resources[key] + delta); return delta; }
    const cap = storageCapacity(state)[key];
    const room = Math.max(0, cap - state.resources[key]);
    const added = Math.min(delta, room);
    state.resources[key] += added;
    return added;
  }
  function setPlanetSpecialization(state, planetId, specId) {
    const planet = state.planets.find(p => p.id === planetId);
    if (!planet || (planet.status !== 'home' && planet.status !== 'owned'))
      return { ok:false, reason:'Specializovat lze jen tvou planetu.' };
    if (specId !== null && !PLANET_SPECS[specId]) return { ok:false, reason:'Neznámá specializace.' };
    if ((planet.spec || null) === specId) return { ok:false, reason:'Tuto specializaci planeta už má.' };
    if (num(planet.specCooldownSec) > 0)
      return { ok:false, reason:'Specializaci lze znovu změnit za ' + Math.ceil(planet.specCooldownSec / 60) + ' min.' };
    const first = !planet.spec;
    if (!first) {
      if (state.resources.naquadah < SPEC_CHANGE_COST.naquadah || state.resources.trinium < SPEC_CHANGE_COST.trinium)
        return { ok:false, reason:'Změna specializace vyžaduje ' + SPEC_CHANGE_COST.naquadah + ' Naq a ' + SPEC_CHANGE_COST.trinium + ' Tri.' };
      state.resources.naquadah -= SPEC_CHANGE_COST.naquadah;
      state.resources.trinium -= SPEC_CHANGE_COST.trinium;
    }
    planet.spec = specId;
    planet.specCooldownSec = SPEC_COOLDOWN_SEC;
    return { ok:true, planetId, spec:specId, first, cost:first ? { naquadah:0, trinium:0 } : SPEC_CHANGE_COST };
  }
  function militarySpecBonus(state) {
    const levels = playerPlanets(state).filter(p => planetSpec(p) === 'military')
      .reduce((s,p) => s + (p.buildings.barracks || 0) + (p.buildings.shipyard || 0), 0);
    return Math.min(0.30, levels * 0.04);
  }
  function tradeSpecBonus(state) {
    const planets = playerPlanets(state).filter(p => planetSpec(p) === 'trade');
    const warehouses = planets.reduce((s,p) => s + (p.buildings.warehouse || 0), 0);
    return Math.min(0.30, planets.length * 0.06 + warehouses * 0.02);
  }
  function archiveLevels(state) {
    return playerPlanets(state).reduce((s,p) => s + (p.buildings.ancientArchive || 0), 0);
  }
  function effectiveLabLevels(state) {
    return playerPlanets(state).reduce((s,p) =>
      s + (p.buildings.researchLab || 0) * specFactor(p, 'science') * planetEnergy(p).factor, 0);
  }

  function productionPerMinute(state) {
    const r = race(state);
    const miningBonus = r.mining * (1 + techEffects(state).production);
    let naq = 0, tri = 0;
    playerPlanets(state).forEach(p => {
      const gate = 1 + (p.buildings.stargate || 0) * 0.1 + (p.buildings.zpmReactor || 0) * 0.05;
      const planetMining = (p.bonus && p.bonus.mining) || 1;
      const heroProd = 1 + heroBonuses(state, { planetId:p.id }).production;
      const specEnergy = specFactor(p, 'production') * planetEnergy(p).factor
        * (1 - Math.min(0.5, infectionOf(state, p.id) / 200));
      naq += p.buildings.mineNaquadah * 2 * gate * planetMining * heroProd * specEnergy;
      tri += p.buildings.mineTrinium * 1.2 * gate * planetMining * heroProd * specEnergy;
    });
    const moraleFactor = 0.8 + state.morale / 250; // 70 morálky ≈ 1.08
    const seasonFactor = seasonLegacyFactor(state, 'production');
    const outpostFactor = 1 + outpostBonus(state, 'production');
    return { naquadah: naq * miningBonus * moraleFactor * seasonFactor * outpostFactor, trinium: tri * miningBonus * moraleFactor * seasonFactor * outpostFactor };
  }

  function energyCapacity(state) {
    return 50 + techEffects(state).energyBonus
      + playerPlanets(state).reduce((s,p) => s + p.buildings.powerPlant * 20 + (p.buildings.zpmReactor || 0) * 60, 0);
  }
  function housingCapacity(state, planet) {
    return Math.round((20 + planet.buildings.housing * 20) * (1 + techEffects(state).urbanization) * ((planet.bonus && planet.bonus.population) || 1));
  }
  function unitCapacity(state) {
    let barracks = 20, shipyard = 5;
    playerPlanets(state).forEach(p => { barracks += p.buildings.barracks * 40; shipyard += p.buildings.shipyard * 15; });
    return { barracks, shipyard };
  }
  function totalUnits(state, key) {
    let n = state.reserveUnits[key] || 0;
    state.fleets.forEach(f => { n += f.units[key] || 0; });
    (state.missions || []).forEach(m => { n += (m.units && m.units[key]) || 0; });
    state.planets.forEach(pl => { n += (pl.garrison && pl.garrison[key]) || 0; });
    state.unitQueue.forEach(q => { if (q.unit === key) n += q.amount; });
    return n;
  }
  function upkeepPerMinute(state) {
    return UNIT_KEYS.reduce((s,k) => s + totalUnits(state,k) * UNITS[k].upkeep, 0) * techEffects(state).upkeepFactor;
  }
  function unitsPower(state, units, attacking) {
    const r = race(state);
    const raw = UNIT_KEYS.reduce((s,k) => s + (units[k]||0) * (attacking ? UNITS[k].attack : UNITS[k].defense), 0);
    const fx = techEffects(state);
    const tech = attacking ? 1 + fx.attack : 1 + fx.defense;
    return Math.floor(raw * r.army * tech);
  }
  function fleetPower(state, fleet) {
    if (!fleet) return 0;
    return Math.floor(unitsPower(state, fleet.units, true) * (1 + heroBonuses(state, { fleetId:fleet.id }).attack));
  }
  function defensePower(state, planet) {
    const fleetDef = state.fleets.reduce((s,f) => s + unitsPower(state, f.units, false), 0);
    const reserveDef = unitsPower(state, state.reserveUnits, false);
    const garrisonDef = planet && planet.garrison ? unitsPower(state, planet.garrison, false) : 0;
    const base = planet ? planet.defensePower : 0;
    const heroDef = 1 + heroBonuses(state, { planetId: planet ? planet.id : null }).defense;
    const fx = techEffects(state);
    const techDef = 1 + fx.planetDefense + (planet && planet.status === 'home' ? fx.homeDefense : 0);
    const atlantisBonus = planet && planet.id === 'atlantis' ? atlantisDefenseBonus(state) : 0;
    const platform = planet ? (planet.buildings.defensePlatform || 0) * 120 : 0;
    const blocBonus = 1 + Math.min(0.15, playerBlocAllies(state).length * 0.05);
    const outpostDef = ensureCampaign(state).outposts.bases.length * 30;
    return outpostDef + Math.floor((base + fleetDef + reserveDef + garrisonDef) * (0.8 + state.morale / 250) * heroDef * techDef * specFactor(planet, 'defense') * blocBonus * seasonLegacyFactor(state, 'defense')) + atlantisBonus + platform;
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
             timeSec: Math.max(5, Math.round(def.timeSec * (1 + level * 0.7) / (1 + heroBonuses(state, { planetId:planet.id }).buildSpeed + techEffects(state).buildSpeed))) };
  }

  function buildingBlockReason(state, planet, key, nowMs, opts) {
    opts = opts || {};
    const def = BUILDINGS[key];
    if (!def) return 'Neznámá budova.';
    const lock = buildingLockReason(state, key, planet);
    if (lock) return lock;
    const queuedSame = (planet.buildQueue || []).filter(q => q.building === key).length;
    const level = (planet.buildings[key] || 0) + queuedSame;
    if (def.maxLevel && level >= def.maxLevel) return def.name + ' je na maximální úrovni ' + def.maxLevel + '.';
    const today = dayKey(nowMs);
    const buildsToday = planet.buildDay === today ? planet.buildsToday : 0;
    if (buildsToday >= DAILY_BUILD_LIMIT) return 'Denní limit staveb (' + DAILY_BUILD_LIMIT + ') na této planetě je vyčerpán.';
    if (planet.buildQueue.length >= 3) return 'Fronta staveb je plná (max 3).';
    /* Pole: elektrárna je výjimka, aby nikdy nevznikl soft-lock bez energie. */
    if (key !== 'powerPlant') {
      const fields = planetFields(planet);
      if (fields.free < buildingFields(key))
        return 'Planeta je plná: pole ' + fields.used + '/' + fields.capacity +
          ' (budova potřebuje ' + buildingFields(key) + '). Zbouraj budovu, nebo nech vyrůst obyvatelstvo.';
    }
    if (opts.respectEnergy && key !== 'powerPlant' && key !== 'zpmReactor') {
      const e = planetEnergy(planet, key);
      if (e.use > e.supply * 1.2)
        return 'Energie planety nestačí (' + e.supply + ' dodávka / ' + e.use + ' spotřeba). Nejdřív elektrárna.';
    }
    const cost = buildingCost(state, planet, key);
    if (state.resources.naquadah < cost.naquadah || state.resources.trinium < cost.trinium)
      return 'Nedostatek surovin: potřeba ' + cost.naquadah + ' Naq a ' + cost.trinium + ' Tri.';
    return null;
  }
  function startBuilding(state, planetId, key, nowMs, opts) {
    const planet = state.planets.find(p => p.id === planetId);
    if (!planet || (planet.status !== 'home' && planet.status !== 'owned')) return { ok:false, reason:'Stavět lze jen na tvé planetě.' };
    const reason = buildingBlockReason(state, planet, key, nowMs, opts);
    if (reason) return { ok:false, reason };
    const today = dayKey(nowMs);
    if (planet.buildDay !== today) { planet.buildDay = today; planet.buildsToday = 0; }
    const cost = buildingCost(state, planet, key);
    state.resources.naquadah -= cost.naquadah; state.resources.trinium -= cost.trinium;
    planet.buildsToday++;
    planet.buildQueue.push({ building:key, remainingSec:cost.timeSec, totalSec:cost.timeSec });
    return { ok:true, cost };
  }
  function demolishBuilding(state, planetId, key) {
    const planet = state.planets.find(p => p.id === planetId);
    if (!planet || (planet.status !== 'home' && planet.status !== 'owned')) return { ok:false, reason:'Bourat lze jen na tvé planetě.' };
    const def = BUILDINGS[key];
    if (!def) return { ok:false, reason:'Neznámá budova.' };
    const level = planet.buildings[key] || 0;
    if (level < 1) return { ok:false, reason:def.name + ' na planetě ' + planet.name + ' nestojí.' };
    if ((planet.buildQueue || []).some(q => q.building === key))
      return { ok:false, reason:def.name + ' se právě staví – počkej na dokončení.' };
    if (key === 'stargate' && planet.status === 'home' && level <= 1)
      return { ok:false, reason:'Hvězdnou bránu na domovské planetě nelze zbourat.' };
    if (key === 'housing' && planet.population > 20 && level <= 1)
      return { ok:false, reason:'Poslední bydlení nelze zbourat, obyvatelé by neměli kde žít.' };
    /* Náhrada 40 % ceny současné úrovně, strop skladu platí. */
    const savedLevel = planet.buildings[key];
    planet.buildings[key] = level - 1;
    const levelCost = buildingCost(state, planet, key);
    const refund = { naquadah:Math.floor(levelCost.naquadah * 0.4), trinium:Math.floor(levelCost.trinium * 0.4) };
    const addedN = addResourceCapped(state, 'naquadah', refund.naquadah);
    const addedT = addResourceCapped(state, 'trinium', refund.trinium);
    if (key === 'researchLab') trimScientists(state);
    return { ok:true, building:key, level:planet.buildings[key], freedFields:buildingFields(key),
      refund, added:{ naquadah:Math.floor(addedN), trinium:Math.floor(addedT) } };
  }
  function applyBuildingTemplate(state, planetId, templateId, nowMs) {
    const template = BUILD_TEMPLATES[templateId];
    const planet = state.planets.find(p => p.id === planetId);
    if (!template) return { ok:false, reason:'Neznámá šablona.' };
    if (!planet || (planet.status !== 'home' && planet.status !== 'owned')) return { ok:false, reason:'Šablonu lze použít jen na tvé planetě.' };
    const queued = [];
    let lastReason = null;
    let guard = 0;
    while (planet.buildQueue.length < 3 && guard++ < 12) {
      let progressed = false;
      for (const key of template.priority) {
        if (planet.buildQueue.length >= 3) break;
        const r = startBuilding(state, planetId, key, nowMs, { respectEnergy:true });
        if (r.ok) { queued.push(key); progressed = true; break; }
        lastReason = r.reason;
      }
      if (!progressed) break;
    }
    if (!queued.length) return { ok:false, reason:lastReason || 'Šablona nemohla zařadit žádnou stavbu.', queued };
    return { ok:true, template:templateId, queued,
      text:'Šablona ' + template.name + ' na planetě ' + planet.name + ': zařazeno ' +
        queued.map(k => BUILDINGS[k].name).join(', ') + '.' };
  }
  function upgradeAllBuildings(state, planetId, nowMs) {
    const planets = planetId
      ? playerPlanets(state).filter(p => p.id === planetId)
      : playerPlanets(state);
    if (!planets.length) return { ok:false, reason:'Planeta nebyla nalezena.', queued:[] };
    const queued = [];
    planets.forEach(planet => {
      let guard = 0;
      while (planet.buildQueue.length < 3 && guard++ < 12) {
        const candidates = BUILDING_KEYS
          .filter(k => !buildingBlockReason(state, planet, k, nowMs, { respectEnergy:true }))
          .sort((a,b) => {
            const ca = buildingCost(state, planet, a), cb = buildingCost(state, planet, b);
            return (ca.naquadah + ca.trinium) - (cb.naquadah + cb.trinium);
          });
        if (!candidates.length) break;
        const r = startBuilding(state, planet.id, candidates[0], nowMs, { respectEnergy:true });
        if (!r.ok) break;
        queued.push({ planetId:planet.id, building:candidates[0] });
      }
    });
    if (!queued.length) return { ok:false, reason:'Žádná stavba není dostupná (suroviny, pole, energie, denní limit nebo fronta).', queued };
    return { ok:true, queued, count:queued.length,
      text:'Hromadné vylepšení zařadilo ' + queued.length + ' staveb.' };
  }
  function allBuildQueues(state) {
    return playerPlanets(state).map(planet => ({
      planetId:planet.id, name:planet.name, spec:planetSpec(planet),
      fields:planetFields(planet), energy:planetEnergy(planet),
      buildsToday: planet.buildDay === dayKey(Date.now()) ? planet.buildsToday : 0,
      dailyLimit:DAILY_BUILD_LIMIT,
      queue:(planet.buildQueue || []).map((q,i) => ({ building:q.building,
        name:BUILDINGS[q.building] ? BUILDINGS[q.building].name : q.building,
        remainingSec:q.remainingSec, totalSec:q.totalSec, active:i === 0 }))
    }));
  }
  function buildingUpgradePreview(state, planetId, key, nowMs) {
    const planet = state.planets.find(p => p.id === planetId);
    if (!planet || !BUILDINGS[key]) return null;
    const def = BUILDINGS[key];
    const level = planet.buildings[key] || 0;
    const cost = buildingCost(state, planet, key);
    const energyNow = planetEnergy(planet);
    const energyNext = planetEnergy(planet, key);
    let effect = def.desc;
    if (key === 'mineNaquadah') effect = 'Produkce Naq planety +' + (2 * specFactor(planet,'production') * energyNext.factor).toFixed(1) + '/min (před bonusy rasy a výzkumu)';
    if (key === 'mineTrinium') effect = 'Produkce Tri planety +' + (1.2 * specFactor(planet,'production') * energyNext.factor).toFixed(1) + '/min (před bonusy rasy a výzkumu)';
    if (key === 'warehouse') effect = 'Sklad +' + Math.round(4000 * (planetSpec(planet)==='trade'?1.5:1)) + ' Naq a +' + Math.round(2500 * (planetSpec(planet)==='trade'?1.5:1)) + ' Tri';
    return { building:key, name:def.name, level, nextLevel:level + 1, maxLevel:def.maxLevel || null,
      cost, fields:buildingFields(key), fieldsNow:planetFields(planet),
      energyUse:def.energyUse || 0, energySupply:def.energySupply || 0,
      energyNow, energyNext, effect,
      blockedReason: (planet.status === 'home' || planet.status === 'owned')
        ? buildingBlockReason(state, planet, key, nowMs) : 'Stavět lze jen na tvé planetě.' };
  }
  function planetProductionBreakdown(state, planetId) {
    const planet = state.planets.find(p => p.id === planetId);
    if (!planet) return null;
    const gate = 1 + (planet.buildings.stargate || 0) * 0.1 + (planet.buildings.zpmReactor || 0) * 0.05;
    const doctrine = doctrineOf(state);
    const doctrineFactor = doctrine === 'military' ? 0.95 : doctrine === 'economic' ? 1.08 : doctrine === 'exploration' ? 0.97 : 1;
    const fx = techEffects(state);
    const factors = {
      baseNaquadah:(planet.buildings.mineNaquadah || 0) * 2,
      baseTrinium:(planet.buildings.mineTrinium || 0) * 1.2,
      gate, planetBonus:(planet.bonus && planet.bonus.mining) || 1,
      hero:1 + heroBonuses(state, { planetId:planet.id }).production,
      specialization:specFactor(planet, 'production'),
      energy:planetEnergy(planet).factor,
      race:race(state).mining,
      research:1 + fx.production - (doctrineFactor - 1),
      doctrine:doctrineFactor,
      morale:0.8 + state.morale / 250
    };
    const mult = factors.gate * factors.planetBonus * factors.hero * factors.specialization *
      factors.energy * factors.race * factors.research * factors.doctrine * factors.morale;
    return { planetId:planet.id, name:planet.name, spec:planetSpec(planet), factors,
      naquadah:factors.baseNaquadah * mult, trinium:factors.baseTrinium * mult,
      energy:planetEnergy(planet), fields:planetFields(planet) };
  }

  function recruitCost(state, key, amount) {
    const doctrineCost = doctrineOf(state) === 'scientific' ? 1.1 : 1;
    return { naquadah:Math.ceil(UNITS[key].costN * amount * doctrineCost),
             trinium:Math.ceil(UNITS[key].costT * amount * doctrineCost) };
  }
  function recruitTimeFor(state, key, amount) {
    return Math.max(5, Math.round(UNITS[key].timeSec * amount /
      (1 + heroBonuses(state).recruitSpeed + techEffects(state).recruitSpeed + militarySpecBonus(state))));
  }
  function recruitUnit(state, key, amount, opts) {
    const unit = UNITS[key]; amount = Math.floor(num(amount));
    if (!unit || amount < 1 || amount > 50) return { ok:false, reason:'Neplatný počet jednotek.' };
    if (!isUnitUnlocked(state, key))
      return { ok:false, reason:'Jednotka je zamčená. Nejdřív vyzkoumej ' + TECH_BY_ID[unit.requiresTech].name + '.' };
    const cap = unitCapacity(state);
    const capKey = unit.cap;
    const used = UNIT_KEYS.filter(k => UNITS[k].cap === capKey).reduce((s,k) => s + totalUnits(state,k), 0);
    if (used + amount > cap[capKey]) return { ok:false, reason:'Nedostatečná kapacita (' + (capKey === 'barracks' ? 'kasárny' : 'loděnice') + ' ' + used + '/' + cap[capKey] + ').' };
    const cost = recruitCost(state, key, amount);
    if (state.resources.naquadah < cost.naquadah || state.resources.trinium < cost.trinium) return { ok:false, reason:'Nedostatek surovin.' };
    if (state.unitQueue.length >= 10) return { ok:false, reason:'Fronta výroby je plná.' };
    const planetId = opts && opts.planetId ? opts.planetId : null;
    if (planetId) {
      const planet = playerPlanets(state).find(pl => pl.id === planetId);
      if (!planet || (planet.buildings[unit.cap] || 0) < 1)
        return { ok:false, reason:'Planeta nemá ' + (unit.cap === 'barracks' ? 'kasárny' : 'loděnici') + ' pro tuto jednotku.' };
    }
    state.resources.naquadah -= cost.naquadah; state.resources.trinium -= cost.trinium;
    const recruitTime = recruitTimeFor(state, key, amount);
    state.unitQueue.push({ unit:key, amount, remainingSec: recruitTime, totalSec: recruitTime, planetId });
    return { ok:true };
  }

  /* v35.1 Hromadná výroba v Armádě: náhled i zařazení celé dávky najednou.
     Rozdělení mezi vhodné planety váží úrovní kasáren/loděnice; každá planeta
     má vlastní výrobní frontu, takže dávky běží souběžně. */
  function bulkSuitablePlanets(state, key) {
    const unit = UNITS[key];
    if (!unit) return [];
    return playerPlanets(state).filter(pl => (pl.buildings[unit.cap] || 0) >= 1);
  }
  function bulkDistribution(state, key, amount, planetId) {
    const unit = UNITS[key];
    let planets = bulkSuitablePlanets(state, key);
    if (planetId && planetId !== 'all') planets = planets.filter(pl => pl.id === planetId);
    if (!planets.length) return [];
    const weights = planets.map(pl => Math.max(1, pl.buildings[unit.cap] || 0));
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const raw = weights.map(w => amount * w / totalWeight);
    const amounts = raw.map(x => Math.floor(x));
    let rest = amount - amounts.reduce((a, b) => a + b, 0);
    raw.map((x, i) => [x - amounts[i], i]).sort((a, b) => b[0] - a[0])
      .forEach(pair => { if (rest > 0) { amounts[pair[1]]++; rest--; } });
    return planets.map((pl, i) => ({ planetId:pl.id, name:pl.name, amount:amounts[i] }))
      .filter(x => x.amount > 0);
  }
  function bulkRecruitQuote(state, key, amount, planetId) {
    const unit = UNITS[key];
    amount = Math.floor(num(amount));
    const base = { unit:key, amount, planetId:planetId || 'all', distribution:[],
      cost:{ naquadah:0, trinium:0 }, upkeepPerMinute:0, finishSec:0, queueItems:0, maxAmount:0 };
    if (!unit || amount < 1 || amount > 500)
      return { ...base, ok:false, reason:'Počet musí být 1 až 500.' };
    if (!isUnitUnlocked(state, key))
      return { ...base, ok:false, reason:'Jednotka je zamčená. Nejdřív vyzkoumej ' + TECH_BY_ID[unit.requiresTech].name + '.' };
    const suitable = bulkSuitablePlanets(state, key);
    if (planetId && planetId !== 'all' && !suitable.some(pl => pl.id === planetId))
      return { ...base, ok:false, reason:'Vybraná planeta nemá ' + (unit.cap === 'barracks' ? 'kasárny' : 'loděnici') + ' pro tuto jednotku.' };
    if (!suitable.length)
      return { ...base, ok:false, reason:'Žádná tvá planeta nemá ' + (unit.cap === 'barracks' ? 'kasárny' : 'loděnici') + '. Postav je ve Stavbách.' };
    const cap = unitCapacity(state);
    const used = UNIT_KEYS.filter(k => UNITS[k].cap === unit.cap)
      .reduce((sum, k) => sum + totalUnits(state, k), 0);
    const capFree = Math.max(0, cap[unit.cap] - used);
    const per = recruitCost(state, key, 1);
    const resourceMax = Math.min(
      per.naquadah > 0 ? Math.floor(state.resources.naquadah / per.naquadah) : 500,
      per.trinium > 0 ? Math.floor(state.resources.trinium / per.trinium) : 500);
    const slotsFree = Math.max(0, 10 - state.unitQueue.length);
    let maxAmount = Math.min(500, capFree, resourceMax);
    /* Fronta: dávka se dělí na položky po max 50 ks na planetu. */
    while (maxAmount > 0) {
      const items = bulkDistribution(state, key, maxAmount, planetId)
        .reduce((sum, d) => sum + Math.ceil(d.amount / 50), 0);
      if (items <= slotsFree) break;
      maxAmount--;
    }
    const distribution = bulkDistribution(state, key, amount, planetId).map(d => {
      const backlog = state.unitQueue.filter(q => q.planetId === d.planetId)
        .reduce((sum, q) => sum + num(q.remainingSec), 0);
      return { ...d, finishSec: backlog + recruitTimeFor(state, key, d.amount) };
    });
    const quote = { ...base, distribution, cost:recruitCost(state, key, amount),
      upkeepPerMinute: amount * unit.upkeep * techEffects(state).upkeepFactor,
      finishSec: distribution.reduce((m, d) => Math.max(m, d.finishSec), 0),
      queueItems: distribution.reduce((sum, d) => sum + Math.ceil(d.amount / 50), 0),
      capacity:{ used, cap:cap[unit.cap], free:capFree }, maxAmount };
    if (amount > capFree)
      return { ...quote, ok:false, reason:'Nedostatečná kapacita (' + used + '/' + cap[unit.cap] +
        '). Maximum je ' + maxAmount + ' ks.' };
    if (amount > resourceMax)
      return { ...quote, ok:false, reason:'Nedostatek surovin. Maximum je ' + maxAmount + ' ks.' };
    if (quote.queueItems > slotsFree)
      return { ...quote, ok:false, reason:'Fronta výroby nemá dost volných míst (' + slotsFree +
        '). Maximum je ' + maxAmount + ' ks.' };
    return { ...quote, ok:true, reason:'' };
  }
  function bulkRecruit(state, key, amount, planetId) {
    const quote = bulkRecruitQuote(state, key, amount, planetId);
    if (!quote.ok) return { ok:false, reason:quote.reason, maxAmount:quote.maxAmount };
    state.resources.naquadah -= quote.cost.naquadah;
    state.resources.trinium -= quote.cost.trinium;
    quote.distribution.forEach(d => {
      let left = d.amount;
      while (left > 0) {
        const chunk = Math.min(50, left);
        const time = recruitTimeFor(state, key, chunk);
        state.unitQueue.push({ unit:key, amount:chunk, remainingSec:time, totalSec:time, planetId:d.planetId });
        left -= chunk;
      }
    });
    return { ok:true, quote, text:'Hromadná výroba zařazena: ' + quote.amount + '× ' + unitName(state, key) +
      ' (' + quote.distribution.map(d => d.name + ' ' + d.amount + '×').join(', ') + ').' };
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

  /* ---------- Mise a expedice v24 ---------- */
  const RACE_SPEED = { travelers:1.25, asgard:1.15, ancient:1.15, replicator:1.1,
    wraith:1.05, tokra:1.05, nox:0.9, goauld:0.95 };
  const MISSION_TYPES = { attack:'Útok', scout:'Průzkum', colonize:'Kolonizace',
    expedition:'Expedice', reinforce:'Posila', probe:'Sonda do sektoru',
    defend:'Společná obrana', outpost:'Expedice na základnu Antiků' };
  const ANOMALY_TEMPLATES = DEFAULT_CONFIG.anomalies;
  const RISK_LABEL = { low:'nízké', medium:'střední', high:'vysoké' };

  function planetCoords(state, planetId) {
    const p = state.planets.find(pl => pl.id === planetId);
    if (!p) return null;
    return { x:num(p.x, 50), y:num(p.y, 34), galaxy:p.galaxy, name:p.name, planetId:p.id };
  }
  function distanceBetween(a, b) {
    if (!a || !b) return 0;
    const dx = num(a.x, 50) - num(b.x, 50), dy = num(a.y, 34) - num(b.y, 34);
    let dist = Math.sqrt(dx * dx + dy * dy);
    if (a.galaxy && b.galaxy && a.galaxy !== b.galaxy) dist += 130;
    return Math.round(dist * 10) / 10;
  }
  function heroSpeedBonus(state, opts) {
    opts = opts || {};
    let bonus = 0;
    (state.heroes || []).forEach(h => {
      if (!h.assignment || h.assignment.type === 'none') return;
      const relevant = h.role === 'commander' || h.role === 'explorer';
      if (!relevant) return;
      const applies = h.assignment.type === 'empire'
        || (h.assignment.type === 'fleet' && opts.fleetId && Number(h.assignment.targetId) === Number(opts.fleetId))
        || (opts.heroId && h.id === opts.heroId);
      if (applies) bonus += 0.05 + (clamp(h.level, 1, 10) - 1) * 0.015;
    });
    return clamp(bonus, 0, 0.35);
  }
  /* Čas letu a palivo mezi dvěma body (planeta/anomálie). opts: units, fleetId, heroId, raceId. */
  function travelQuote(state, from, to, opts) {
    opts = opts || {};
    const dist = distanceBetween(from, to);
    const raceDef = raceById(opts.raceId) || race(state);
    const isPlayer = !opts.raceId || opts.raceId === state.raceId;
    const speed = (RACE_SPEED[raceDef.id] || 1)
      * (1 + (isPlayer ? techEffects(state).travelSpeed + heroSpeedBonus(state, opts) : 0))
      * (isPlayer ? seasonLegacyFactor(state, 'travel') : 1);
    /* Škála jako v původním SGWG: blízko minuty, daleko desítky minut, jiná galaxie hodiny.
       dist ~10 → ~9 min, ~25 → ~19 min, ~50 → ~35 min, ~80 → ~76 min,
       jiná galaxie dist ~150 → ~2,9 h, ~200 → ~4 h (před bonusy rychlosti).
       Expedice jsou o něco rychlejší než vojenské flotily. */
    let baseSec = 180 + dist * 38 + Math.max(0, dist - 50) * 45;
    if (opts.expedition) baseSec *= 0.65;
    const travelSec = clamp(Math.round(baseSec / speed), 300, 16200);
    const unitCount = opts.units ? UNIT_KEYS.reduce((s, k) => s + (opts.units[k] || 0), 0) : 0;
    const fuel = Math.ceil(20 + dist * 1.1 + unitCount * 1.5);
    return { distance:dist, travelSec, fuel, speed:Math.round(speed * 100) / 100,
             crossGalaxy: !!(from && to && from.galaxy !== to.galaxy) };
  }
  function missionQuote(state, sourceId, targetId, opts) {
    return travelQuote(state, planetCoords(state, sourceId), planetCoords(state, targetId), opts);
  }
  function homePlanet(state) {
    return state.planets.find(p => p.status === 'home') || playerPlanets(state)[0] || state.planets[0] || null;
  }
  /* Vzdálenost a čas letu od domovské planety – stejný výpočet jako skutečná mise
     včetně výzkumu, hrdinů a rasy. U anomálie expediční rychlost. */
  function distanceFromHome(state, target, opts) {
    const home = homePlanet(state);
    if (!home || !target) return null;
    const to = target.galaxy && target.x !== undefined
      ? { x:num(target.x, 50), y:num(target.y, 34), galaxy:target.galaxy, name:target.name }
      : planetCoords(state, target.id || target);
    const quote = travelQuote(state, planetCoords(state, home.id), to,
      Object.assign({}, opts || {}, target.risk ? { expedition:true } : {}));
    const isHome = target.id === home.id;
    const band = isHome ? 'domovská' : quote.crossGalaxy ? 'jiná galaxie'
      : quote.distance <= 25 ? 'blízko' : quote.distance <= 55 ? 'daleko' : 'velmi daleko';
    return { homeId:home.id, homeName:home.name, isHome, distance:quote.distance,
      travelSec:isHome ? 0 : quote.travelSec, fuel:quote.fuel,
      crossGalaxy:quote.crossGalaxy, band };
  }
  function planetList(state, filter, galaxy) {
    const wantedGalaxy = galaxy && galaxy !== 'Vše' ? galaxy : null;
    let items = [];
    if (filter === 'anomalies') {
      items = (state.anomalies || []).filter(a => !wantedGalaxy || a.galaxy === wantedGalaxy)
        .map(a => ({ kind:'anomaly', id:a.id, anomaly:a, info:distanceFromHome(state, a) }));
    } else {
      items = state.planets.filter(p => {
        if (wantedGalaxy && p.galaxy !== wantedGalaxy) return false;
        if (filter === 'mine') return p.status === 'home' || p.status === 'owned';
        if (filter === 'neutral') return p.status === 'neutral';
        if (filter === 'ai') return p.status === 'ai';
        return true;
      }).map(p => ({ kind:'planet', id:p.id, planet:p, info:distanceFromHome(state, p) }));
    }
    return items.sort((a, b) => {
      const ah = a.info && a.info.isHome ? 0 : 1, bh = b.info && b.info.isHome ? 0 : 1;
      return ah - bh || ((a.info ? a.info.travelSec : 0) - (b.info ? b.info.travelSec : 0)) ||
        String(a.planet ? a.planet.name : a.anomaly.name)
          .localeCompare(String(b.planet ? b.planet.name : b.anomaly.name));
    });
  }
  function pushMissionHistory(state, entry) {
    state.missionHistory = state.missionHistory || [];
    state.missionHistory.unshift({ id: state.missionSeq ? state.missionSeq++ : state.missionHistory.length + 1,
      time: Date.now(), type:entry.type || 'event', title:String(entry.title || '').slice(0, 90),
      text:String(entry.text || '').slice(0, 320), planetId:entry.planetId || null,
      losses:entry.losses || null, loot:entry.loot || null, won:entry.won });
    state.missionHistory = state.missionHistory.slice(0, 50);
  }
  function emptyUnits() { return { infantry:0, universal:0, ship:0, capital:0 }; }
  function unitsCount(units) { return UNIT_KEYS.reduce((s, k) => s + ((units && units[k]) || 0), 0); }
  function addUnits(target, units) { UNIT_KEYS.forEach(k => { target[k] = (target[k] || 0) + ((units && units[k]) || 0); }); }
  function newMission(state, fields) {
    const mission = Object.assign({ id: state.missionSeq++, phase:'outbound', recalled:false,
      units:emptyUnits(), settlers:0, heroId:null, fleetId:null, strategyId:null,
      anomalyId:null, anomalyName:null, risk:null }, fields);
    mission.totalSec = mission.travelSec;
    mission.remainingSec = mission.travelSec;
    state.missions.push(mission);
    return mission;
  }
  function checkMissionCapacity(state) {
    return (state.missions || []).length < 6;
  }

  function spawnAnomaly(state, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const template = ANOMALY_TEMPLATES[Math.floor(rng() * ANOMALY_TEMPLATES.length) % ANOMALY_TEMPLATES.length];
    const anchor = PLANETS[Math.floor(rng() * PLANETS.length) % PLANETS.length];
    const anomaly = { id: state.anomalySeq++, name:template.name, desc:template.desc,
      risk:template.risk, lootHint:template.lootHint, galaxy:anchor.galaxy,
      x: clamp(Math.round(anchor.x + (rng() - 0.5) * 16), 6, 94),
      y: clamp(Math.round(anchor.y + (rng() - 0.5) * 14), 8, 60),
      nearPlanetId:anchor.id, expiresInSec: Math.round(1800 + rng() * 3600) };
    state.anomalies.push(anomaly);
    return anomaly;
  }
  function ensureAnomalies(state, rng) {
    state.anomalies = Array.isArray(state.anomalies) ? state.anomalies : [];
    state.anomalySeq = Math.max(1, Math.floor(num(state.anomalySeq, 1)));
    let guard = 0;
    while (state.anomalies.length < 3 && guard++ < 10) spawnAnomaly(state, rng);
  }

  function colonizeCost(state, planet, source) {
    const colonies = playerPlanets(state).length - 1;
    const fx = techEffects(state);
    let scale = (1 + Math.max(0, colonies) * 0.25)
      * clamp(1 - fx.colonizeDiscount, 0.35, 1)
      * clamp(1 - heroBonuses(state).colonize, 0.7, 1);
    const crossGalaxy = planet && source && planet.galaxy !== source.galaxy;
    if (crossGalaxy) scale *= hasTech(state, 'intergalacticBridge') ? 0.8 : 1.5;
    return { naquadah: Math.ceil(500 * scale), trinium: Math.ceil(250 * scale), crossGalaxy: !!crossGalaxy };
  }
  /* v24: kolonizace je mise – osadníci letí, planeta je tvoje až po příletu. */
  function colonizePlanet(state, planetId, sourceId, settlers) {
    const planet = state.planets.find(p => p.id === planetId);
    const source = state.planets.find(p => p.id === sourceId) || playerPlanets(state)[0];
    settlers = Math.floor(num(settlers, 10));
    if (!planet) return { ok:false, reason:'Planeta nebyla nalezena.' };
    if (planet.status !== 'neutral') return { ok:false, reason:'Kolonizovat lze jen neutrální planetu.' };
    if (!source || (source.status !== 'home' && source.status !== 'owned')) return { ok:false, reason:'Vyber zdrojovou planetu.' };
    if (settlers < 5 || settlers > 30) return { ok:false, reason:'Osadníků musí být 5–30 tisíc.' };
    if (source.population - settlers < 10) return { ok:false, reason:'Na zdrojové planetě musí zůstat aspoň 10 tis. obyvatel.' };
    if ((state.missions || []).some(m => m.type === 'colonize' && m.targetId === planetId && m.phase === 'outbound'))
      return { ok:false, reason:'Kolonizační loď už k této planetě letí.' };
    if (!checkMissionCapacity(state)) return { ok:false, reason:'Máš příliš mnoho aktivních misí (max 6).' };
    const cost = colonizeCost(state, planet, source);
    const quote = missionQuote(state, source.id, planet.id, {});
    if (state.resources.naquadah < cost.naquadah + quote.fuel || state.resources.trinium < cost.trinium)
      return { ok:false, reason:'Kolonizace vyžaduje ' + cost.naquadah + ' Naquadahu + ' + quote.fuel + ' paliva a ' + cost.trinium + ' Trinia.' };
    state.resources.naquadah -= cost.naquadah + quote.fuel;
    state.resources.trinium -= cost.trinium;
    source.population -= settlers;
    const mission = newMission(state, { type:'colonize', sourceId:source.id, targetId:planet.id,
      settlers, travelSec:quote.travelSec, fuel:quote.fuel, cost });
    return { ok:true, mission, cost, travelSec:quote.travelSec, fuel:quote.fuel };
  }

  function scoutCost(state) {
    const fx = techEffects(state);
    return fx.scoutFree ? 0
      : Math.max(1, Math.round(10 * fx.scoutFactor * (1 - heroBonuses(state).colonize)));
  }
  /* v24: průzkumná sonda letí, obrana se odhalí až po příletu. */
  function scoutPlanet(state, planetId, sourceId) {
    const planet = state.planets.find(p => p.id === planetId);
    const source = state.planets.find(p => p.id === sourceId && (p.status === 'home' || p.status === 'owned'))
      || playerPlanets(state)[0];
    if (!planet) return { ok:false, reason:'Planeta nebyla nalezena.' };
    if (!source) return { ok:false, reason:'Nemáš žádnou planetu.' };
    if (planet.scouted) return { ok:true, alreadyScouted:true, defensePower: planet.defensePower };
    if ((state.missions || []).some(m => m.type === 'scout' && m.targetId === planetId && m.phase === 'outbound'))
      return { ok:false, reason:'Průzkumná sonda už k této planetě letí.' };
    if (!checkMissionCapacity(state)) return { ok:false, reason:'Máš příliš mnoho aktivních misí (max 6).' };
    const cost = scoutCost(state);
    const quote = missionQuote(state, source.id, planet.id, {});
    if (state.resources.energy < cost) return { ok:false, reason:'Průzkum vyžaduje ' + cost + ' energie.' };
    if (state.resources.naquadah < quote.fuel) return { ok:false, reason:'Palivo na průzkum: ' + quote.fuel + ' Naquadahu.' };
    state.resources.energy -= cost;
    state.resources.naquadah -= quote.fuel;
    const mission = newMission(state, { type:'scout', sourceId:source.id, targetId:planet.id,
      travelSec:quote.travelSec, fuel:quote.fuel });
    return { ok:true, mission, travelSec:quote.travelSec, fuel:quote.fuel, energyCost:cost };
  }

  /* v24: útok je mise – flotila odletí z obrany, boj proběhne po příletu. */
  function attackPlanet(state, planetId, fleetId, strategyId, sourceId) {
    const planet = state.planets.find(p => p.id === planetId);
    const fleet = state.fleets.find(f => f.id === Number(fleetId));
    const strategy = STRATEGIES.find(s => s.id === strategyId) || STRATEGIES[1];
    const source = state.planets.find(p => p.id === sourceId && (p.status === 'home' || p.status === 'owned'))
      || playerPlanets(state)[0];
    if (!planet) return { ok:false, reason:'Planeta nebyla nalezena.' };
    if (planet.status !== 'ai') return { ok:false, reason:'Zaútočit lze jen na planetu AI rasy.' };
    if (!fleet || fleetPower(state, fleet) <= 0) return { ok:false, reason:'Flotila nemá žádné jednotky.' };
    if (!source) return { ok:false, reason:'Nemáš žádnou planetu.' };
    if (!checkMissionCapacity(state)) return { ok:false, reason:'Máš příliš mnoho aktivních misí (max 6).' };
    const quote = missionQuote(state, source.id, planet.id, { units:fleet.units, fleetId:fleet.id });
    if (state.resources.naquadah < quote.fuel)
      return { ok:false, reason:'Palivo na útok: ' + quote.fuel + ' Naquadahu.' };
    const ownerFaction = state.aiFactions.find(f => f.raceId === planet.ownerRaceId);
    let brokePact = false;
    if (ownerFaction && ['nonaggression','trade','alliance'].includes(ownerFaction.status)) {
      brokePact = true;
      ownerFaction.status = 'war';
      ownerFaction.relation = clamp(ownerFaction.relation - 50, -100, 100);
      state.aiFactions.forEach(f => { if (f !== ownerFaction) f.relation = clamp(f.relation - 10, -100, 100); });
      pushMessage(state, planet.ownerRaceId, 'Porušení paktu',
        'Vyslali jsi flotilu na rasu v paktu. Vztahy se všemi rasami se zhoršily a jste ve válce.', 'warning');
    }
    state.resources.naquadah -= quote.fuel;
    const units = clone(fleet.units);
    fleet.units = emptyUnits();
    const mission = newMission(state, { type:'attack', sourceId:source.id, targetId:planet.id,
      fleetId:fleet.id, strategyId:strategy.id, units, travelSec:quote.travelSec, fuel:quote.fuel });
    return { ok:true, mission, travelSec:quote.travelSec, fuel:quote.fuel, brokePact, strategy:strategy.name };
  }

  /* Posila: přesun celé flotily na vlastní planetu, po příletu hlídá jako posádka. */
  function launchReinforce(state, fleetId, targetId, sourceId) {
    const fleet = state.fleets.find(f => f.id === Number(fleetId));
    const target = state.planets.find(p => p.id === targetId);
    const source = state.planets.find(p => p.id === sourceId && (p.status === 'home' || p.status === 'owned'))
      || playerPlanets(state)[0];
    if (!fleet || unitsCount(fleet.units) <= 0) return { ok:false, reason:'Flotila nemá žádné jednotky.' };
    if (!target || (target.status !== 'home' && target.status !== 'owned'))
      return { ok:false, reason:'Posilu lze poslat jen na tvou planetu.' };
    if (!source) return { ok:false, reason:'Nemáš žádnou planetu.' };
    if (source.id === target.id) return { ok:false, reason:'Vyber jinou cílovou planetu než zdrojovou.' };
    if (!checkMissionCapacity(state)) return { ok:false, reason:'Máš příliš mnoho aktivních misí (max 6).' };
    const quote = missionQuote(state, source.id, target.id, { units:fleet.units, fleetId:fleet.id });
    if (state.resources.naquadah < quote.fuel)
      return { ok:false, reason:'Palivo na posilu: ' + quote.fuel + ' Naquadahu.' };
    state.resources.naquadah -= quote.fuel;
    const units = clone(fleet.units);
    fleet.units = emptyUnits();
    const mission = newMission(state, { type:'reinforce', sourceId:source.id, targetId:target.id,
      fleetId:fleet.id, units, travelSec:quote.travelSec, fuel:quote.fuel });
    return { ok:true, mission, travelSec:quote.travelSec, fuel:quote.fuel };
  }

  function expeditionShipsAvailable(state) {
    let n = 0;
    ['universal','ship','capital'].forEach(k => { n += state.reserveUnits[k] || 0; });
    state.fleets.forEach(f => ['universal','ship','capital'].forEach(k => { n += f.units[k] || 0; }));
    return n;
  }
  /* Expedice k anomálii: lodě se berou z rezervy a flotil, po návratu jdou do rezervy. */
  function launchExpedition(state, anomalyId, shipCount, heroId, sourceId) {
    const anomaly = (state.anomalies || []).find(a => a.id === Number(anomalyId));
    const source = state.planets.find(p => p.id === sourceId && (p.status === 'home' || p.status === 'owned'))
      || playerPlanets(state)[0];
    shipCount = Math.floor(num(shipCount, 1));
    if (!anomaly) return { ok:false, reason:'Anomálie už zmizela.' };
    if (!source) return { ok:false, reason:'Nemáš žádnou planetu.' };
    if (shipCount < 1 || shipCount > 20) return { ok:false, reason:'Počet lodí musí být 1–20.' };
    if (expeditionShipsAvailable(state) < shipCount)
      return { ok:false, reason:'Nemáš tolik lodí (univerzál/loď/vlajková). K dispozici: ' + expeditionShipsAvailable(state) + '.' };
    const hero = heroId ? (state.heroes || []).find(h => h.id === heroId) : null;
    if (heroId && !hero) return { ok:false, reason:'Hrdina nebyl nalezen.' };
    if (!checkMissionCapacity(state)) return { ok:false, reason:'Máš příliš mnoho aktivních misí (max 6).' };
    /* Složení: přednostně lodě, pak univerzály, nakonec vlajkové. */
    const units = emptyUnits();
    let need = shipCount;
    const pools = [state.reserveUnits].concat(state.fleets.map(f => f.units));
    ['ship','universal','capital'].forEach(k => {
      pools.forEach(pool => {
        const take = Math.min(need, pool[k] || 0);
        if (take > 0) { pool[k] -= take; units[k] += take; need -= take; }
      });
    });
    const quote = travelQuote(state, planetCoords(state, source.id),
      { x:anomaly.x, y:anomaly.y, galaxy:anomaly.galaxy }, { units, heroId:hero ? hero.id : null, expedition:true });
    if (state.resources.naquadah < quote.fuel) {
      addUnits(state.reserveUnits, units);
      return { ok:false, reason:'Palivo na expedici: ' + quote.fuel + ' Naquadahu.' };
    }
    state.resources.naquadah -= quote.fuel;
    state.anomalies = state.anomalies.filter(a => a.id !== anomaly.id);
    const mission = newMission(state, { type:'expedition', sourceId:source.id, targetId:null,
      anomalyId:anomaly.id, anomalyName:anomaly.name, risk:anomaly.risk,
      targetX:anomaly.x, targetY:anomaly.y, targetGalaxy:anomaly.galaxy,
      heroId:hero ? hero.id : null, units, travelSec:quote.travelSec, fuel:quote.fuel });
    return { ok:true, mission, travelSec:quote.travelSec, fuel:quote.fuel };
  }

  function recallMission(state, missionId) {
    const mission = (state.missions || []).find(m => m.id === Number(missionId));
    if (!mission) return { ok:false, reason:'Mise nebyla nalezena.' };
    if (mission.phase !== 'outbound') return { ok:false, reason:'Flotila už je na cestě zpět, odvolat ji nelze.' };
    const flown = Math.max(0, mission.totalSec - mission.remainingSec);
    mission.phase = 'returning';
    mission.recalled = true;
    mission.remainingSec = Math.max(5, Math.round(flown));
    mission.totalSec = mission.remainingSec;
    return { ok:true, mission, returnSec:mission.remainingSec };
  }

  function missionTargetCoords(state, mission) {
    if (mission.type === 'expedition' || mission.type === 'probe' || mission.type === 'outpost' || mission.type === 'defend')
      return { x:num(mission.targetX, 50), y:num(mission.targetY, 34), galaxy:mission.targetGalaxy || '' };
    return planetCoords(state, mission.targetId);
  }
  function missionProgress(mission) {
    if (!mission || !mission.totalSec) return 0;
    const flown = clamp(1 - mission.remainingSec / mission.totalSec, 0, 1);
    return mission.phase === 'returning' ? 1 - flown : flown;
  }
  function radarPowerKnown(state) { return researchLevel(state, 'sensors') >= 2; }

  function applyLosses(units, ratio, keepAtLeastOne) {
    const losses = emptyUnits();
    UNIT_KEYS.forEach(k => {
      losses[k] = Math.min(units[k] || 0, Math.floor((units[k] || 0) * ratio));
      units[k] = (units[k] || 0) - losses[k];
    });
    if (keepAtLeastOne && unitsCount(units) === 0 && unitsCount(losses) > 0) {
      const key = UNIT_KEYS.find(k => losses[k] > 0);
      losses[key]--; units[key]++;
    }
    return losses;
  }

  function resolveAttackArrival(state, mission, rng, events) {
    const planet = state.planets.find(p => p.id === mission.targetId);
    const strategy = STRATEGIES.find(s => s.id === mission.strategyId) || STRATEGIES[1];
    if (!planet || planet.status !== 'ai') {
      const text = 'Útok zrušen: planeta ' + (planet ? planet.name : '?') + ' už není v rukou AI. Flotila se vrací.';
      pushMissionHistory(state, { type:'attack', title:'Útok zrušen', text, planetId:mission.targetId });
      events.push(text);
      return;
    }
    const formerOwnerId = planet.ownerRaceId;
    const heroAttack = 1 + heroBonuses(state, { fleetId:mission.fleetId }).attack;
    const attack = Math.floor(unitsPower(state, mission.units, true) * heroAttack * strategy.attack * (0.9 + rng() * 0.2));
    const enemy = planet.defensePower;
    const won = attack >= enemy;
    const shieldFactor = techEffects(state).lossFactor;
    const ratio = won
      ? clamp(enemy / Math.max(1, attack) * 0.25, 0.02, 0.35) * strategy.losses * shieldFactor
      : clamp(0.3 + enemy / Math.max(1, attack) * 0.25, 0.3, 0.85) * strategy.losses * shieldFactor;
    const losses = applyLosses(mission.units, ratio, false);
    let loot = null;
    if (won) {
      loot = { naquadah: Math.round((200 + enemy) * strategy.loot * techEffects(state).loot),
               trinium: Math.round((100 + enemy / 2) * strategy.loot * techEffects(state).loot), fragments: 2 };
      state.resources.naquadah += loot.naquadah; state.resources.trinium += loot.trinium;
      state.techFragments += loot.fragments;
      const formerOwner = planet.ownerRaceId;
      planet.status = 'owned'; planet.ownerRaceId = state.raceId; planet.scouted = true;
      planet.buildings = defaultBuildings(false); planet.buildQueue = []; planet.spec = null; planet.specCooldownSec = 0;
      planet.garrison = emptyUnits(); planet.defensePower = 60;
      const faction = state.aiFactions.find(f => f.raceId === formerOwner);
      if (faction) { faction.power = Math.max(50, faction.power - 120); faction.relation = clamp(faction.relation - 25, -100, 100); if (faction.status !== 'war') faction.status = 'war'; }
      state.morale = clamp(state.morale + 3, 10, 100);
    } else {
      state.morale = clamp(state.morale - 4, 10, 100);
    }
    recordAction(state, won ? 'battleWin' : 'battleLoss', 1);
    if (won) recordAction(state, 'conquer', 1);
    if (won && formerOwnerId === 'wraith') recordAction(state, 'wraithWin', 1);
    state.stats.losses += unitsCount(losses);
    if (!won && rng() < 0.4) {
      const commander = (state.heroes || []).find(h => h.role === 'commander' && h.assignment.type === 'fleet' && Number(h.assignment.targetId) === Number(mission.fleetId));
      injureHero(state, commander, 1800, events);
    }
    state.battleLogs.unshift({ time:new Date().toISOString(), target:planet.name, won, fleetPower:attack, enemyPower:enemy, losses, strategy:strategy.name });
    state.battleLogs = state.battleLogs.slice(0, 30);
    gainHeroXp(state, ['commander'], won ? 30 : 12, { fleetId:mission.fleetId });
    const text = (won ? 'Vítězství' : 'Porážka') + ' u planety ' + planet.name + ' (síla ' + attack +
      ' vs. obrana ' + enemy + ', ' + strategy.name + ').' +
      (won ? ' Kořist ' + loot.naquadah + ' Naq, ' + loot.trinium + ' Tri. Planeta je tvoje, flotila se vrací.' : ' Přeživší se vrací domů.');
    pushMissionHistory(state, { type:'attack', title:(won ? 'Vítězství' : 'Porážka') + ' – ' + planet.name,
      text, planetId:planet.id, losses, loot, won });
    if (won && (formerOwnerId === 'replicator' || infectionOf(state, planet.id) > 0)) {
      setInfection(state, planet.id, Math.max(0, infectionOf(state, planet.id) - 40));
      gainDakaraPart(state, 'bitva u ' + planet.name, events);
    } else if (won && rng() < 0.2) {
      gainOutpostClue(state, 'bitva u ' + planet.name, events);
    }
    if (won) {
      const enemyFaction = state.aiFactions.find(f => f.raceId === formerOwnerId);
      const branch = enemyFaction && enemyFaction.research
        ? BRANCH_KEYS.slice().sort((a,b) => (enemyFaction.research[b] || 0) - (enemyFaction.research[a] || 0))[0]
        : 'military';
      attemptReverseEngineering(state, branch, rng, 'bitva u ' + planet.name);
    }
    pushMessage(state, null, won ? 'Planeta dobyta' : 'Útok odražen', text, won ? 'event' : 'warning');
    events.push(text);
  }

  function resolveExpeditionArrival(state, mission, rng, events) {
    const risk = mission.risk || 'medium';
    const riskMult = risk === 'high' ? 3 : risk === 'medium' ? 1.8 : 1;
    const hero = mission.heroId ? (state.heroes || []).find(h => h.id === mission.heroId) : null;
    const heroBonus = hero ? 0.04 + (clamp(hero.level, 1, 10) - 1) * 0.015 : 0;
    const power = unitsPower(state, mission.units, true);
    const strength = clamp(power / 350, 0, 1.4);
    const roll = rng() - strength * 0.12 - heroBonus;
    const thresholds = risk === 'high' ? { trap:0.18, pirates:0.45, empty:0.58, loot:0.88 }
      : risk === 'medium' ? { trap:0.10, pirates:0.30, empty:0.45, loot:0.82 }
      : { trap:0.05, pirates:0.18, empty:0.35, loot:0.80 };
    const name = mission.anomalyName || 'Anomálie';
    let title, text, loot = null, losses = emptyUnits(), won = true;
    if (roll < thresholds.trap) {
      const ratio = clamp((risk === 'high' ? 0.35 : risk === 'medium' ? 0.2 : 0.1) - strength * 0.05, 0.03, 0.4);
      losses = applyLosses(mission.units, ratio, risk === 'low');
      title = 'Past – ' + name; won = false;
      text = 'Expedice u ' + name + ' narazila na past. Ztráty: ' + unitsCount(losses) + ' lodí, kořist žádná. Přeživší se vrací.';
    } else if (roll < thresholds.pirates) {
      const enemy = Math.round((risk === 'high' ? 700 : risk === 'medium' ? 350 : 150) * (0.8 + rng() * 0.4));
      const wonFight = power * (0.9 + rng() * 0.2) >= enemy;
      const ratio = wonFight ? clamp(enemy / Math.max(1, power) * 0.2, 0.02, 0.3)
                             : clamp(0.3 + enemy / Math.max(1, power) * 0.2, 0.3, 0.7);
      losses = applyLosses(mission.units, ratio * techEffects(state).lossFactor, risk === 'low');
      if (wonFight) {
        loot = { naquadah:Math.round(350 * riskMult), trinium:Math.round(180 * riskMult), fragments:Math.round(3 * riskMult) };
        state.resources.naquadah += loot.naquadah; state.resources.trinium += loot.trinium;
        state.techFragments += loot.fragments;
        title = 'Piráti poraženi – ' + name;
        text = 'Expedice porazila piráty u ' + name + ' (síla ' + power + ' vs. ' + enemy + '). Kořist ' +
          loot.naquadah + ' Naq, ' + loot.trinium + ' Tri, ' + loot.fragments + ' fragmentů.';
      } else {
        title = 'Piráti – ' + name; won = false;
        text = 'Piráti u ' + name + ' expedici přemohli (síla ' + power + ' vs. ' + enemy + '). Ztráty: ' +
          unitsCount(losses) + ' lodí, přeživší se vrací.';
      }
    } else if (roll < thresholds.empty) {
      title = 'Prázdný nález – ' + name;
      text = 'Expedice u ' + name + ' nic cenného nenašla. Lodě se vrací bez ztrát.';
    } else if (roll < thresholds.loot) {
      loot = { naquadah:Math.round((250 + rng() * 250) * riskMult),
               trinium:Math.round((120 + rng() * 120) * riskMult),
               fragments:Math.round((2 + rng() * 3) * riskMult) };
      state.resources.naquadah += loot.naquadah; state.resources.trinium += loot.trinium;
      state.techFragments += loot.fragments;
      let foundShip = '';
      if (rng() < 0.3) { mission.units.universal = (mission.units.universal || 0) + 1; foundShip = ' Navíc našli opuštěnou loď, která se vrací s expedicí.'; }
      title = 'Kořist – ' + name;
      text = 'Expedice u ' + name + ' získala ' + loot.naquadah + ' Naq, ' + loot.trinium + ' Tri a ' +
        loot.fragments + ' fragmentů.' + foundShip;
    } else {
      const bankSec = Math.round(240 * riskMult * (doctrineOf(state) === 'scientific' ? 1.5 : 1));
      loot = { fragments:Math.round(4 * riskMult), scienceBankSec:bankSec };
      state.techFragments += loot.fragments;
      if (state.researchQueue && state.researchQueue.length) {
        const active = state.researchQueue[0];
        active.remainingSec = Math.max(5, active.remainingSec - bankSec);
        loot.scienceBankSec = 0;
      } else state.scienceBankSec = (state.scienceBankSec || 0) + bankSec;
      title = 'Antický archiv – ' + name;
      text = 'Expedice objevila archiv u ' + name + ': ' + loot.fragments + ' fragmentů a výzkumný bonus ' +
        Math.round(bankSec / 60) + ' min vědy.';
    }
    if (won && loot) attemptReverseEngineering(state, 'exploration', rng, 'expedice u ' + name);
    if (won && loot) {
      const campExp = ensureCampaign(state);
      if (rng() < 0.35) {
        campExp.ascension.artifacts += 1;
        loot.artifacts = 1;
        text += ' Navíc artefakt Antiků (studuj ho v Kampani).';
      }
      if (campExp.atlantis.unlocked && campExp.atlantis.zpm < CAMPAIGN.zpmMax && rng() < 0.18) {
        campExp.atlantis.zpm++;
        if (!campExp.atlantis.zpmCharge) campExp.atlantis.zpmCharge = 100;
        loot.zpm = 1;
        text += ' A hlavně: funkční ZPM pro Atlantis (celkem ' + campExp.atlantis.zpm + ')!';
      }
    }
    if (won && loot) {
      if (ensureCampaign(state).atlantis.unlocked && rng() < 0.35)
        gainDakaraPart(state, 'expedice u ' + name, events);
      if (rng() < 0.4) gainOutpostClue(state, 'expedice u ' + name, events);
    }
    recordAction(state, 'expedition', 1);
    state.stats.losses += unitsCount(losses);
    if (won && loot && rng() < 0.35) {
      const itemKey = gainEquipment(state, rng);
      loot.equipment = itemKey;
      text += ' Nalezeno vybavení ' + EQUIPMENT[itemKey].name + ' (nasadíš v Hrdinech).';
    }
    if (!won && hero && rng() < 0.5) injureHero(state, hero, 1800, events);
    if (hero) {
      hero.xp += won ? 25 : 10;
      while (hero.level < 10 && hero.xp >= hero.level * 100) { hero.xp -= hero.level * 100; hero.level++; }
    }
    gainHeroXp(state, ['explorer'], 15);
    pushMissionHistory(state, { type:'expedition', title, text, losses, loot, won });
    pushMessage(state, null, title, text, won ? 'event' : 'warning');
    events.push(text);
    if (won && rng() < 0.30) {
      const found = discoverNextSector(state, mission.targetGalaxy, events, 'expedice u ' + name);
      if (found) text += ' Expedice navíc odhalila nový sektor ' + found.name + ' (Planety → Nové světy).';
    }
    if (won && rng() < 0.08 && num(state.newRaceCooldownSec) <= 0) {
      const neutral = state.planets.filter(pl => pl.status === 'neutral');
      if (neutral.length) {
        const planet = neutral[Math.floor(rng() * neutral.length) % neutral.length];
        spawnNewRace(state, { planetId:planet.id, kind:'expedition', originRaceId:state.raceId }, rng, events);
      }
    }
  }

  function resolveMissionArrival(state, mission, rng, events) {
    const planet = state.planets.find(p => p.id === mission.targetId);
    if (mission.type === 'attack') { resolveAttackArrival(state, mission, rng, events); return 'return'; }
    if (mission.type === 'outpost') { resolveOutpostArrival(state, mission, rng, events); return 'return'; }
    if (mission.type === 'defend') {
      const rep36 = ensureCampaign(state).replicators;
      const power36 = unitsPower(state, mission.units, false);
      if (mission.outpostId) {
        const base = ensureCampaign(state).outposts.bases.find(b => b.id === mission.outpostId);
        if (base) base.integrity = clamp(base.integrity + 40, 0, 100);
        const text = 'Flotila posílila základnu Antiků' + (base ? ' ' + base.name : '') +
          ' (integrita ' + (base ? Math.round(base.integrity) : 0) + ' %) a vrací se domů.';
        pushMissionHistory(state, { type:'defend', title:'Obrana základny Antiků', text, won:true });
        events.push(text);
      } else if (rep36.incoming && rep36.incoming.planetId === mission.targetId) {
        rep36.incoming.allyBonus = (rep36.incoming.allyBonus || 0) + power36;
        const text = 'Společná obrana dorazila na planetu ' + (planet ? planet.name : '?') +
          ': tvá flotila přidává ' + power36 + ' obrany proti Replikátorům a vrací se domů.';
        pushMissionHistory(state, { type:'defend', title:'Společná obrana – ' + (planet ? planet.name : '?'),
          text, planetId:mission.targetId, won:true });
        events.push(text);
      } else {
        const text = 'Flotila dorazila na planetu ' + (planet ? planet.name : '?') +
          ', Replikátoři tam už ale nemíří. Flotila se vrací.';
        pushMissionHistory(state, { type:'defend', title:'Společná obrana', text,
          planetId:mission.targetId, won:true });
        events.push(text);
      }
      return 'return';
    }
    if (mission.type === 'expedition') { resolveExpeditionArrival(state, mission, rng, events); return 'return'; }
    if (mission.type === 'probe') {
      const sector = SECTORS.find(x => x.id === mission.sectorId);
      if (sector) {
        const found = discoverSector(state, sector.id, events, 'průzkumná sonda');
        if (!found) events.push('Sonda dorazila do sektoru ' + sector.name + ', ten už je ale zmapovaný.');
      }
      return 'return';
    }
    if (mission.type === 'scout') {
      if (planet) {
        planet.scouted = true;
        const owner = planet.ownerRaceId ? raceById(planet.ownerRaceId) : null;
        const faction = planet.ownerRaceId ? factionOf(state, planet.ownerRaceId) : null;
        const text = 'Průzkum planety ' + planet.name + ': obrana ' + planet.defensePower +
          (owner ? ', drží ji ' + owner.name : '') +
          (faction ? ', výzkum AI celkem ' + aiResearchTotal(faction) : '') + '. Sonda se vrací.';
        recordAction(state, 'scout', 1);
        pushMissionHistory(state, { type:'scout', title:'Průzkum – ' + planet.name, text, planetId:planet.id });
        events.push(text);
      }
      return 'return';
    }
    if (mission.type === 'colonize') {
      if (planet && planet.status === 'neutral') {
        planet.status = 'owned'; planet.ownerRaceId = state.raceId;
        planet.population = mission.settlers;
        planet.buildings = defaultBuildings(false); planet.buildQueue = []; planet.spec = null; planet.specCooldownSec = 0;
        planet.garrison = emptyUnits(); planet.scouted = true; planet.defensePower = 60;
        gainHeroXp(state, ['explorer','governor'], 30); recordAction(state, 'colonize', 1);
        const text = 'Planeta ' + planet.name + ' byla kolonizována (' + mission.settlers + ' tis. osadníků).';
        pushMissionHistory(state, { type:'colonize', title:'Kolonizace – ' + planet.name, text, planetId:planet.id, won:true });
        pushMessage(state, null, 'Nová kolonie', text, 'event');
        events.push(text);
        return 'done';
      }
      const text = 'Kolonizace selhala: planetu ' + (planet ? planet.name : '?') +
        ' mezitím obsadil někdo jiný. Osadníci se vrací domů.';
      pushMissionHistory(state, { type:'colonize', title:'Kolonizace selhala', text, planetId:mission.targetId, won:false });
      events.push(text);
      return 'return';
    }
    if (mission.type === 'reinforce') {
      if (planet && (planet.status === 'home' || planet.status === 'owned')) {
        planet.garrison = planet.garrison || emptyUnits();
        addUnits(planet.garrison, mission.units);
        mission.units = emptyUnits();
        const text = 'Posila dorazila na planetu ' + planet.name + ' a hlídá ji jako posádka. Obrana: ' +
          defensePower(state, planet) + '.';
        pushMissionHistory(state, { type:'reinforce', title:'Posila – ' + planet.name, text, planetId:planet.id, won:true });
        events.push(text);
        return 'done';
      }
      const text = 'Posila se vrací: planeta ' + (planet ? planet.name : '?') + ' už není tvoje.';
      pushMissionHistory(state, { type:'reinforce', title:'Posila se vrací', text, planetId:mission.targetId, won:false });
      events.push(text);
      return 'return';
    }
    return 'done';
  }

  function finishMissionReturn(state, mission, events) {
    if (mission.type === 'colonize' && mission.settlers > 0) {
      const source = state.planets.find(p => p.id === mission.sourceId);
      if (source && (source.status === 'home' || source.status === 'owned')) source.population += mission.settlers;
    }
    if (unitsCount(mission.units) > 0) {
      const fleet = mission.fleetId ? state.fleets.find(f => f.id === Number(mission.fleetId)) : null;
      if (fleet && mission.type !== 'expedition') addUnits(fleet.units, mission.units);
      else addUnits(state.reserveUnits, mission.units);
    }
    const target = state.planets.find(p => p.id === mission.targetId);
    const label = MISSION_TYPES[mission.type] || 'Mise';
    const text = label + (mission.anomalyName ? ' u ' + mission.anomalyName : target ? ' – ' + target.name : '') +
      (mission.recalled ? ' byla odvolána a flotila je zpět doma.' : ': flotila se vrátila domů.');
    pushMissionHistory(state, { type:mission.type, title:label + ' – návrat', text, planetId:mission.targetId });
    events.push(text);
  }

  /* Posun misí o elapsed sekund; přílety se vyhodnotí jednou, i offline. */
  function processMissions(state, elapsedSec, rng, events) {
    rng = typeof rng === 'function' ? rng : Math.random;
    state.missions = state.missions || [];
    let left = elapsedSec;
    let guard = 0;
    while (left > 0 && state.missions.length && guard++ < 100) {
      const step = Math.min(left, Math.min.apply(null, state.missions.map(m => Math.max(0, m.remainingSec))));
      state.missions.forEach(m => { m.remainingSec -= step; });
      left -= step;
      const arrived = state.missions.filter(m => m.remainingSec <= 0);
      if (!arrived.length) break;
      arrived.forEach(mission => {
        if (mission.phase === 'outbound') {
          const outcome = resolveMissionArrival(state, mission, rng, events);
          if (outcome === 'return') {
            mission.phase = 'returning';
            mission.totalSec = mission.travelSec;
            mission.remainingSec = mission.travelSec;
          } else {
            state.missions = state.missions.filter(m => m !== mission);
          }
        } else {
          finishMissionReturn(state, mission, events);
          state.missions = state.missions.filter(m => m !== mission);
        }
      });
      if (step === 0 && !arrived.length) break;
    }
  }

  function processAiMissions(state, elapsedSec, events) {
    state.aiMissions = state.aiMissions || [];
    state.aiMissions = state.aiMissions.filter(m => {
      m.remainingSec -= elapsedSec;
      if (m.remainingSec > 0) return true;
      const planet = state.planets.find(p => p.id === m.targetId);
      const aiRace = raceById(m.raceId);
      const faction = factionOf(state, m.raceId);
      if (!planet || !aiRace) return false;
      if (m.type === 'colonize' && planet.status === 'neutral') {
        planet.status = 'ai'; planet.ownerRaceId = m.raceId;
        if (!planetSpec(planet)) planet.spec = specForPlanetType(planet.type);
        planet.defensePower = Math.max(planet.defensePower, Math.round(120 + (faction ? faction.power : 200) * 0.3));
        planet.population = Math.max(planet.population, 15);
        if (faction) faction.power += 40;
        const text = aiRace.name + ' kolonizovali planetu ' + planet.name + ' (' + planet.galaxy + ').';
        pushMessage(state, m.raceId, 'AI kolonizace', text, 'event');
        events.push(text);
      } else if (m.type === 'conquer' && planet.status === 'ai' && planet.ownerRaceId !== m.raceId
                 && m.power > planet.defensePower * 1.4) {
        const former = factionOf(state, planet.ownerRaceId);
        planet.ownerRaceId = m.raceId;
        planet.defensePower = Math.round(m.power * 0.4);
        if (former) former.power = Math.max(50, former.power - 100);
        const text = aiRace.name + ' dobyli planetu ' + planet.name + '.';
        pushMessage(state, m.raceId, 'Válka ras', text, 'event');
        events.push(text);
      }
      return false;
    });
  }


  /* ---------- Obchod a diplomacie ---------- */
  function factionOf(state, raceId) { return state.aiFactions.find(f => f.raceId === raceId) || null; }
  function playerPower(state) {
    const units = UNIT_KEYS.reduce((sum,k) => sum + totalUnits(state,k) * (UNITS[k].attack + UNITS[k].defense), 0);
    const researchTotal = RESEARCH_KEYS.reduce((sum,k) => sum + researchLevel(state,k), 0);
    return Math.round(playerPlanets(state).length * 220 + units + researchTotal * 15
      + (state.resources.naquadah + state.resources.trinium) / 20);
  }

  /* ---------- Žebříček ras v27 ---------- */
  const RANKING_SORTS = { score:'Celkové skóre', planets:'Planety', army:'Armáda',
    research:'Výzkum', economy:'Ekonomika' };
  function raceRanking(state, sortBy) {
    sortBy = RANKING_SORTS[sortBy] ? sortBy : 'score';
    const prod = productionPerMinute(state);
    const playerArmy = UNIT_KEYS.reduce((sum,k) =>
      sum + totalUnits(state,k) * (UNITS[k].attack + UNITS[k].defense), 0);
    const rows = allRaces(state).map(raceDef => {
      const isPlayer = raceDef.id === state.raceId;
      const planets = state.planets.filter(pl => isPlayer
        ? (pl.status === 'home' || pl.status === 'owned')
        : (pl.status === 'ai' && pl.ownerRaceId === raceDef.id));
      const population = planets.reduce((sum,pl) => sum + num(pl.population), 0);
      const faction = isPlayer ? null : factionOf(state, raceDef.id);
      const army = isPlayer ? playerArmy : Math.round(num(faction && faction.power));
      const research = isPlayer ? playerResearchTotal(state) : aiResearchTotal(faction || {});
      const economy = isPlayer
        ? Math.round((prod.naquadah + prod.trinium) * 30 + tradeRouteIncome(state) * 20 +
            (state.resources.naquadah + state.resources.trinium) / 50)
        : Math.round(planets.length * 140 + population * 3 + army * 0.15 +
            (faction ? num(faction.buildingsBuilt) * 8 : 0));
      const components = {
        planets: Math.round(planets.length * 300 + population * 4),
        army: Math.round(army),
        research: Math.round(research * 60),
        economy
      };
      const score = components.planets + components.army + components.research + components.economy;
      return { raceId:raceDef.id, name:raceDef.name, isPlayer, score, components,
        planets:planets.length, population:Math.round(population), army:Math.round(army),
        research, economy };
    });
    const byScore = rows.slice().sort((a,b) => b.score - a.score || a.name.localeCompare(b.name));
    byScore.forEach((row,i) => { row.scoreRank = i + 1; });
    const prev = state.rankingSnapshot && Array.isArray(state.rankingSnapshot.order)
      ? state.rankingSnapshot.order : [];
    rows.forEach(row => {
      const prevRank = prev.indexOf(row.raceId);
      row.previousRank = prevRank >= 0 ? prevRank + 1 : null;
      row.trend = row.previousRank ? row.previousRank - row.scoreRank : 0;
    });
    const keyOf = row => sortBy === 'score' ? row.score
      : sortBy === 'planets' ? row.components.planets
      : sortBy === 'army' ? row.army
      : sortBy === 'research' ? row.research
      : row.economy;
    const sorted = rows.slice().sort((a,b) => keyOf(b) - keyOf(a) || b.score - a.score || a.name.localeCompare(b.name));
    sorted.forEach((row,i) => { row.rank = i + 1; });
    const player = rows.find(r => r.isPlayer) || null;
    return { sortBy, rows:sorted, playerRank: player ? player.scoreRank : null,
      leader: byScore[0] || null, total:rows.length };
  }
  /* Snapshot pořadí pro trend: obnoví se nejvýš jednou za hodinu herního času. */
  function updateRankingSnapshot(state, force) {
    if (!state.raceId) return;
    const snap = state.rankingSnapshot;
    if (!force && snap && num(state.ageSec) - num(snap.ageSec) < 3600) return;
    const ranking = raceRanking(state, 'score');
    state.rankingSnapshot = { order: ranking.rows.map(r => r.raceId), ageSec: num(state.ageSec) };
  }

  function tradeRoutes(state) {
    return state.aiFactions
      .filter(f => f.status === 'trade' || f.status === 'alliance')
      .map(f => {
        const aiPlanets = state.planets.filter(pl => pl.status === 'ai' && pl.ownerRaceId === f.raceId).length;
        const base = f.status === 'alliance' ? 14 : 9;
        const income = Math.round((base + aiPlanets * 3) * (1 + Math.max(0, f.relation) / 200) * (1 + heroBonuses(state).trade + techEffects(state).trade + tradeSpecBonus(state)));
        return { raceId:f.raceId, status:f.status, relation:f.relation, planets:aiPlanets, incomePerMinute:income };
      });
  }
  function tradeRouteIncome(state) {
    const embargo = (state.galaxy && state.galaxy.embargo) || {};
    const blocBonus = 1 + Math.min(0.20, playerBlocAllies(state).length * 0.05);
    return Math.round(tradeRoutes(state)
      .filter(r => !embargo[r.raceId])
      .reduce((sum,r) => sum + r.incomePerMinute, 0) * blocBonus * seasonLegacyFactor(state, 'trade'));
  }

  /* Cena Trinia v Naquadahu za 100 ks; cena Naquadahu je převrácená. */
  function marketPrices(state) {
    const tri = clamp(num(state.market && state.market.priceTrinium, 142), 60, 320);
    return { trinium: Math.round(tri), naquadah: Math.round(10000 / tri) };
  }
  function marketQuote(state, resource, side, amount) {
    amount = Math.floor(num(amount));
    const prices = marketPrices(state);
    const pacts = state.aiFactions.filter(f => f.status === 'trade' || f.status === 'alliance').length;
    const improvement = clamp(heroBonuses(state).trade + techEffects(state).market + tradeSpecBonus(state) * 0.5 + pacts * 0.02, 0, 0.35);
    const spread = 0.05 - improvement * 0.5;
    const other = resource === 'trinium' ? 'naquadah' : 'trinium';
    const unitPrice = prices[resource] / 100; // v druhé surovině za 1 ks
    const total = side === 'buy'
      ? Math.ceil(amount * unitPrice * (1 + spread))
      : Math.floor(amount * unitPrice * (1 - spread));
    return { resource, side, amount, payResource: side === 'buy' ? other : resource,
             receiveResource: side === 'buy' ? resource : other,
             payAmount: side === 'buy' ? total : amount,
             receiveAmount: side === 'buy' ? amount : total,
             pricePer100: prices[resource] };
  }
  function marketTrade(state, resource, side, amount) {
    amount = Math.floor(num(amount));
    if (!['naquadah','trinium'].includes(resource) || !['buy','sell'].includes(side) || amount < 10 || amount > 5000)
      return { ok:false, reason:'Neplatný obchod (10–5000 ks).' };
    const quote = marketQuote(state, resource, side, amount);
    if (state.resources[quote.payResource] < quote.payAmount)
      return { ok:false, reason:'Nedostatek suroviny: potřeba ' + quote.payAmount + '.' };
    if (state.resources[quote.receiveResource] + quote.receiveAmount > storageCapacity(state)[quote.receiveResource])
      return { ok:false, reason:'Sklad je plný – postav sklad, nebo obchoduj menší množství.' };
    state.resources[quote.payResource] -= quote.payAmount;
    state.resources[quote.receiveResource] += quote.receiveAmount;
    /* Dopad na cenu: nákup Trinia ji zvedá, prodej sráží (a naopak u Naquadahu). */
    const impact = clamp(amount / 100 * 0.012, 0.002, 0.08);
    const triDirection = (resource === 'trinium') === (side === 'buy') ? 1 : -1;
    state.market.priceTrinium = clamp(state.market.priceTrinium * (1 + triDirection * impact), 60, 320);
    gainHeroXp(state, ['diplomat'], 10); recordAction(state, 'trade', 1);
    return { ok:true, quote, prices: marketPrices(state) };
  }
  function updateMarket(state, rng) {
    if (!state.market) state.market = { priceTrinium:142, history:[] };
    const wars = state.aiFactions.filter(f => f.status === 'war').length;
    const alliances = state.aiFactions.filter(f => f.status === 'alliance' || f.status === 'trade').length;
    const target = 142 + wars * 4 - alliances * 3;
    const drift = (target - state.market.priceTrinium) * 0.03 + (rng() - 0.5) * 6;
    state.market.priceTrinium = clamp(state.market.priceTrinium + drift, 60, 320);
    const prices = marketPrices(state);
    state.market.history.push(prices);
    state.market.history = state.market.history.slice(-48);
  }
  function buyUnitsFromAi(state, raceId, unitKey, amount) {
    const faction = factionOf(state, raceId);
    const unit = UNITS[unitKey]; amount = Math.floor(num(amount));
    if (!faction || !unit || amount < 1 || amount > 50) return { ok:false, reason:'Neplatný nákup jednotek.' };
    if (!isUnitUnlocked(state, unitKey))
      return { ok:false, reason:'Jednotka je zamčená. Nejdřív vyzkoumej ' + TECH_BY_ID[unit.requiresTech].name + '.' };
    if (faction.status === 'war') return { ok:false, reason:'S rasou ve válce jednotky nekoupíš.' };
    const cap = unitCapacity(state);
    const used = UNIT_KEYS.filter(k => UNITS[k].cap === unit.cap).reduce((sum,k) => sum + totalUnits(state,k), 0);
    if (used + amount > cap[unit.cap])
      return { ok:false, reason:'Jednotky se nevejdou: kapacita ' + used + '/' + cap[unit.cap] + '. Postav kasárny/loděnice.' };
    const relationDiscount = clamp(1 - Math.max(0, faction.relation) / 500 - heroBonuses(state).trade, 0.7, 1.15);
    const doctrineCost = doctrineOf(state) === 'scientific' ? 1.1 : 1;
    const costN = Math.ceil(unit.costN * 1.35 * amount * relationDiscount * doctrineCost);
    const costT = Math.ceil(unit.costT * 1.35 * amount * relationDiscount * doctrineCost);
    if (state.resources.naquadah < costN || state.resources.trinium < costT)
      return { ok:false, reason:'Nákup vyžaduje ' + costN + ' Naq a ' + costT + ' Tri.' };
    state.resources.naquadah -= costN; state.resources.trinium -= costT;
    state.reserveUnits[unitKey] += amount;
    faction.relation = clamp(faction.relation + 3, -100, 100);
    gainHeroXp(state, ['diplomat'], 8); recordAction(state, 'trade', 1);
    return { ok:true, cost:{ naquadah:costN, trinium:costT } };
  }

  function diplomacyScore(state, faction) {
    const aiRace = raceById(faction.raceId);
    const powerRatio = playerPower(state) / Math.max(1, faction.power);
    return faction.relation + techEffects(state).diplomacyBonus
      + heroBonuses(state).diplomacy * 100
      + (race(state).diplomacy - 1) * 30
      + clamp((powerRatio - 1) * 18, -25, 35)
      - (aiRace ? aiRace.aggression * 28 : 0);
  }
  function setDiplomacy(state, faction, status, relationDelta) {
    faction.status = status;
    faction.relation = clamp(faction.relation + (relationDelta || 0), -100, 100);
    if (status !== 'war') {
      state.pendingAttacks = state.pendingAttacks.filter(a => a.raceId !== faction.raceId);
    }
  }
  function diplomacyAction(state, raceId, action, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const faction = factionOf(state, raceId);
    const aiRace = raceById(raceId);
    if (!faction || !aiRace) return { ok:false, reason:'Rasa nebyla nalezena.' };
    const score = diplomacyScore(state, faction);
    const roll = rng() * 100 - 50; // -50..50
    const answer = (accepted, text) => {
      pushMessage(state, raceId, 'Diplomacie – ' + aiRace.name, text, 'diplomacy');
      gainHeroXp(state, ['diplomat'], accepted ? 18 : 6);
      return { ok:true, accepted, status:faction.status, relation:faction.relation, text };
    };
    if (action === 'gift') {
      if (state.resources.naquadah < 200 || state.resources.trinium < 100)
        return { ok:false, reason:'Dar vyžaduje 200 Naquadahu a 100 Trinia.' };
      state.resources.naquadah -= 200; state.resources.trinium -= 100;
      faction.relation = clamp(faction.relation + 10 + Math.round(heroBonuses(state).diplomacy * 40), -100, 100);
      return answer(true, aiRace.name + ' přijali tvůj dar. Vztahy se zlepšily na ' + faction.relation + '.');
    }
    if (action === 'declare_war') {
      const broke = ['nonaggression','trade','alliance'].includes(faction.status);
      setDiplomacy(state, faction, 'war', broke ? -50 : -30);
      if (broke) state.aiFactions.forEach(f => { if (f !== faction) f.relation = clamp(f.relation - 10, -100, 100); });
      return answer(true, 'Vyhlásil jsi válku rase ' + aiRace.name + (broke ? ' a porušil pakt – ostatní rasy to zaznamenaly.' : '.'));
    }
    if (action === 'demand_tribute') {
      const strongEnough = playerPower(state) > faction.power * 1.25;
      if (strongEnough && score + roll > -45) {
        const lootN = 250, lootT = 120;
        state.resources.naquadah += lootN; state.resources.trinium += lootT;
        faction.relation = clamp(faction.relation - 15, -100, 100);
        return answer(true, aiRace.name + ' zaplatili tribut ' + lootN + ' Naq a ' + lootT + ' Tri. Vztahy klesly na ' + faction.relation + '.');
      }
      faction.relation = clamp(faction.relation - 10, -100, 100);
      if (aiRace.aggression > 0.75 && faction.status !== 'war') setDiplomacy(state, faction, 'war', 0);
      return answer(false, aiRace.name + ' tribut odmítli' + (faction.status === 'war' ? ' a vyhlásili válku.' : '.'));
    }
    const proposals = {
      propose_nonaggression:{ status:'nonaggression', need:-25, label:'pakt o neútočení' },
      propose_trade:{ status:'trade', need:5, label:'obchodní pakt' },
      propose_alliance:{ status:'alliance', need:45, label:'alianci' },
      offer_peace:{ status:'neutral', need:-35, label:'mír' }
    };
    const proposal = proposals[action];
    if (!proposal) return { ok:false, reason:'Neznámá diplomatická akce.' };
    if (action === 'offer_peace' && faction.status !== 'war')
      return { ok:false, reason:'Nejste ve válce.' };
    if (action !== 'offer_peace' && faction.status === 'war')
      return { ok:false, reason:'Nejdřív nabídni mír, pak teprve pakt.' };
    if (faction.status === proposal.status)
      return { ok:false, reason:'Tento stav už platí.' };
    const accepted = score + roll >= proposal.need;
    if (accepted) {
      setDiplomacy(state, faction, proposal.status, action === 'offer_peace' ? 12 : 8);
      return answer(true, aiRace.name + ' přijali ' + proposal.label + '. Vztahy: ' + faction.relation + '.');
    }
    faction.relation = clamp(faction.relation - 3, -100, 100);
    return answer(false, aiRace.name + ' odmítli ' + proposal.label + '. Zlepši vztahy darem nebo posil svou moc.');
  }

  function acceptOffer(state, messageId) {
    const msg = state.messages.find(m => m.id === Number(messageId));
    if (!msg || !msg.offer || msg.status !== 'pending') return { ok:false, reason:'Nabídka už není platná.' };
    if (msg.offer.type === 'tech') {
      const faction = factionOf(state, msg.fromRaceId);
      const def = TECH_BY_ID[msg.offer.techId];
      if (!faction || !def) return { ok:false, reason:'Nabídka technologie už není platná.' };
      if (projectedResearchLevel(state, def.id) >= def.maxLevel
          || techMissingPrereq(state, def.id, true).length)
        return { ok:false, reason:'Technologii ' + def.name + ' teď nemůžeš převzít (předpoklady nebo maximum).' };
      const cost = msg.offer.cost || { naquadah:0, trinium:0, fragments:0 };
      if (state.resources.naquadah < cost.naquadah || state.resources.trinium < cost.trinium
          || state.techFragments < (cost.fragments || 0))
        return { ok:false, reason:'Výměna vyžaduje ' + cost.naquadah + ' Naq, ' + cost.trinium +
          ' Tri a ' + (cost.fragments || 0) + ' fragmentů.' };
      state.resources.naquadah -= cost.naquadah;
      state.resources.trinium -= cost.trinium;
      state.techFragments -= cost.fragments || 0;
      grantTechLevel(state, def.id);
      msg.status = 'accepted';
      faction.relation = clamp(faction.relation + 5, -100, 100);
      gainHeroXp(state, ['diplomat','engineer'], 15);
      return { ok:true, tech:true, techId:def.id, techName:def.name };
    }
    if (msg.offer.type === 'diplomacy') {
      const faction = factionOf(state, msg.fromRaceId);
      if (!faction) return { ok:false, reason:'Rasa už neexistuje.' };
      setDiplomacy(state, faction, msg.offer.status, 8);
      msg.status = 'accepted';
      gainHeroXp(state, ['diplomat'], 15);
      return { ok:true, diplomacy:true, status:faction.status };
    }
    const give = msg.offer.give, want = msg.offer.want;
    if (state.resources[want.resource] < want.amount) return { ok:false, reason:'Nemáš dostatek suroviny na výměnu.' };
    state.resources[want.resource] -= want.amount;
    state.resources[give.resource] += give.amount;
    msg.status = 'accepted';
    const faction = state.aiFactions.find(f => f.raceId === msg.fromRaceId);
    if (faction) faction.relation = clamp(faction.relation + 8, -100, 100);
    gainHeroXp(state, ['diplomat'], 10);
    return { ok:true };
  }
  function declineOffer(state, messageId) {
    const msg = state.messages.find(m => m.id === Number(messageId));
    if (!msg || msg.status !== 'pending') return { ok:false, reason:'Nabídka už není platná.' };
    msg.status = 'declined';
    const faction = state.aiFactions.find(f => f.raceId === msg.fromRaceId);
    if (faction) faction.relation = clamp(faction.relation - 3, -100, 100);
    return { ok:true };
  }
  function haggleOffer(state, messageId, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const msg = state.messages.find(m => m.id === Number(messageId));
    if (!msg || !msg.offer || msg.offer.type === 'diplomacy' || msg.offer.type === 'tech' || msg.status !== 'pending')
      return { ok:false, reason:'O této nabídce nelze smlouvat.' };
    const rounds = msg.offer.haggleRounds || 0;
    if (rounds >= 2) return { ok:false, reason:'Smlouvání je vyčerpáno (max 2 kola).' };
    const faction = factionOf(state, msg.fromRaceId);
    const aiRace = raceById(msg.fromRaceId);
    const score = faction ? diplomacyScore(state, faction) : 0;
    const accepted = score + (rng() * 100 - 50) >= -10 - rounds * 15;
    msg.offer.haggleRounds = rounds + 1;
    if (accepted) {
      msg.offer.want.amount = Math.max(10, Math.round(msg.offer.want.amount * 0.85));
      msg.text = 'Po smlouvání: nabízíme ' + msg.offer.give.amount + ' ' +
        (msg.offer.give.resource === 'naquadah' ? 'Naquadahu' : 'Trinia') + ' za ' + msg.offer.want.amount + ' ' +
        (msg.offer.want.resource === 'naquadah' ? 'Naquadahu' : 'Trinia') + '.';
      if (faction) faction.relation = clamp(faction.relation + 2, -100, 100);
      gainHeroXp(state, ['diplomat'], 8);
      return { ok:true, accepted:true, offer:msg.offer };
    }
    if (faction) faction.relation = clamp(faction.relation - 4, -100, 100);
    return { ok:true, accepted:false, offer:msg.offer,
             text:(aiRace ? aiRace.name : 'AI') + ' lepší cenu odmítli. Původní nabídka platí.' };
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

  /* AI staví podle specializace planety, respektuje pole a energii. */
  function aiBuildStep(state, faction, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const own = state.planets.filter(p => p.status === 'ai' && p.ownerRaceId === faction.raceId);
    if (!own.length) return null;
    const planet = own[Math.floor(rng() * own.length) % own.length];
    if (!planetSpec(planet)) planet.spec = specForPlanetType(planet.type);
    const priority = { mining:['mineNaquadah','mineTrinium','warehouse','powerPlant'],
      military:['barracks','shipyard','defensePlatform','powerPlant'],
      research:['researchLab','powerPlant','warehouse'],
      trade:['warehouse','housing','mineNaquadah','powerPlant'] }[planet.spec];
    for (const key of priority) {
      if ((planet.buildings[key] || 0) >= 8) continue;
      if (key !== 'powerPlant' && planetFields(planet).free < buildingFields(key)) continue;
      const e = planetEnergy(planet, key);
      if (key !== 'powerPlant' && e.use > e.supply) continue;
      planet.buildings[key] = (planet.buildings[key] || 0) + 1;
      faction.buildingsBuilt = Math.floor(num(faction.buildingsBuilt)) + 1;
      const gain = planet.spec === 'military' ? 14 : planet.spec === 'mining' ? 8 : 6;
      faction.power += gain;
      planet.defensePower += planet.spec === 'military' ? 16 : 6;
      return { planetId:planet.id, building:key, spec:planet.spec };
    }
    return null;
  }

  /* ---------- Vznik nových ras v27 ---------- */
  const NEW_RACE_MAX = 6;
  const NEW_RACE_COOLDOWN_SEC = 5400;
  const NEW_RACE_COLORS = ['#f472b6','#22d3ee','#a3e635','#fb923c','#e879f9','#facc15'];
  function newRaceName(state, kind, originRaceId, planet) {
    const p = planet ? planet.name : 'neznámého světa';
    const pool = {
      secession:['Nezávislá kolonie ' + p, 'Svobodný ' + p, 'Republika ' + p],
      split: originRaceId === 'goauld' ? ['Svobodní Jaffové z ' + p, "Tok'ra buňka " + p]
        : originRaceId === 'wraith' ? ['Wraithský klan ' + p, 'Odtržený úl ' + p]
        : originRaceId === 'ori' ? ['Ori konvertité z ' + p, 'Odpadlíci Ori z ' + p]
        : ['Odtržená frakce ' + p, 'Svobodný ' + p],
      liberated:['Osvobození z ' + p, 'Svobodní lidé ' + p, 'Republika ' + p],
      expedition:['Lidé z ' + p, 'Civilizace ' + p, 'Kmen ' + p]
    }[kind] || ['Nová rasa z ' + p];
    const taken = new Set(allRaces(state).map(r => r.name));
    for (const name of pool) if (!taken.has(name)) return name;
    let i = 2;
    while (taken.has(pool[0] + ' ' + i)) i++;
    return pool[0] + ' ' + i;
  }
  function spawnNewRace(state, opts, rng, events) {
    opts = opts || {}; rng = typeof rng === 'function' ? rng : Math.random;
    state.newRaces = Array.isArray(state.newRaces) ? state.newRaces : [];
    if (state.newRaces.length >= NEW_RACE_MAX)
      return { ok:false, reason:'Strop nových ras (' + NEW_RACE_MAX + ') je naplněn.' };
    const planet = state.planets.find(pl => pl.id === opts.planetId);
    if (!planet) return { ok:false, reason:'Planeta nebyla nalezena.' };
    if (planet.id === 'home' || planet.status === 'home' || planet.id === 'atlantis')
      return { ok:false, reason:'Domovská planeta ani Atlantis se nikdy neodtrhnou.' };
    const kind = ['secession','split','liberated','expedition'].includes(opts.kind) ? opts.kind : 'split';
    const originRaceId = opts.originRaceId || planet.ownerRaceId || state.raceId;
    if ((planet.status === 'owned') && !opts.fromWarning)
      return { ok:false, reason:'Tvá kolonie se může odtrhnout jen po předchozím varování.' };
    if (state.aiFactions.some(f => f.raceId && planet.ownerRaceId === f.raceId &&
        state.planets.filter(pl => pl.status === 'ai' && pl.ownerRaceId === f.raceId).length <= 1) &&
        kind === 'split')
      return { ok:false, reason:'Frakce se nemůže odtrhnout od poslední planety rasy.' };
    const origin = raceById(originRaceId, state) || race(state);
    const seq = Math.max(1, Math.floor(num(state.newRaceSeq, 1)));
    state.newRaceSeq = seq + 1;
    const jitter = () => Math.round((rng() - 0.5) * 20) / 100;
    const def = {
      id:'new-' + seq, name:newRaceName(state, kind, originRaceId, planet),
      home:planet.name, homePlanetId:planet.id, originRaceId, kind,
      originLabel: kind === 'secession' ? 'nezávislá kolonie hráče'
        : kind === 'liberated' ? 'osvobozená od ' + origin.name
        : kind === 'expedition' ? 'objevená expedicí'
        : 'odtržená frakce od ' + origin.name,
      color: NEW_RACE_COLORS[(seq - 1) % NEW_RACE_COLORS.length],
      mining:clamp(origin.mining + jitter(), 0.7, 1.4),
      army:clamp(origin.army + jitter(), 0.7, 1.4),
      research:clamp(origin.research + jitter(), 0.7, 1.45),
      diplomacy:clamp(origin.diplomacy + jitter(), 0.4, 1.5),
      morale:clamp(Math.round(origin.morale + (rng() - 0.5) * 10), -10, 20),
      aggression:clamp(origin.aggression + (kind === 'liberated' ? -0.25 : kind === 'secession' ? 0.1 : 0) + (rng() - 0.5) * 0.2, 0.05, 0.95),
      units:['Voják ' + planet.name, 'Kluzák ' + planet.name, 'Loď ' + planet.name],
      createdAgeSec: Math.floor(num(state.ageSec))
    };
    state.newRaces.push(def);
    registerNewRaces(state);
    const formerOwner = planet.ownerRaceId;
    planet.status = 'ai'; planet.ownerRaceId = def.id; planet.scouted = true;
    planet.spec = specForPlanetType(planet.type); planet.specCooldownSec = 0;
    planet.buildQueue = []; planet.garrison = emptyUnits();
    planet.defensePower = Math.max(180, Math.round(num(planet.defensePower, 120)));
    planet.population = Math.max(10, num(planet.population, 15));
    const relation = kind === 'liberated' ? 40 : kind === 'expedition' ? 20
      : kind === 'secession' ? -20 : Math.round(20 - def.aggression * 50);
    const faction = { raceId:def.id, power:Math.round(220 + def.aggression * 250),
      relation, status: def.aggression >= 0.85 && kind === 'secession' ? 'war' : 'neutral',
      research:{ military:1, economy:1, exploration:1 }, researchProgress:0,
      doctrine:doctrineForRace(def), buildingsBuilt:0, isNewRace:true };
    state.aiFactions.push(faction);
    const former = formerOwner && formerOwner !== state.raceId ? factionOf(state, formerOwner) : null;
    if (former) { former.power = Math.max(50, former.power - 100); }
    if (kind === 'secession') state.morale = clamp(state.morale - 5, 10, 100);
    state.newRaceCooldownSec = NEW_RACE_COOLDOWN_SEC;
    if (state.pendingSecession && state.pendingSecession.planetId === planet.id) state.pendingSecession = null;
    const text = 'Vznikla nová rasa: ' + def.name + ' (' + def.originLabel + ', domov ' + planet.name +
      '). Řídí ji AI jako ostatní rasy – najdeš ji v diplomacii a žebříčku. ' +
      'Můžeš ji podpořit, nebo potlačit v AI → Rasy.';
    pushMessage(state, def.id, 'Nová rasa: ' + def.name, text, 'event');
    pushMissionHistory(state, { type:'new-race', title:'Nová rasa – ' + def.name, text, planetId:planet.id });
    if (events) events.push(text);
    return { ok:true, race:def, faction, planetId:planet.id, text };
  }
  function supportNewRace(state, raceId, action) {
    const def = (state.newRaces || []).find(r => r.id === raceId);
    const faction = factionOf(state, raceId);
    if (!def || !faction) return { ok:false, reason:'Tato rasa nevznikla během hry.' };
    if (action === 'recognize') {
      faction.relation = clamp(faction.relation + 45, -100, 100);
      if (faction.status === 'war') faction.status = 'neutral';
      state.morale = clamp(state.morale + 2, 10, 100);
      return { ok:true, text:'Uznáváš nezávislost rasy ' + def.name + '. Vztahy výrazně rostou.' };
    }
    if (action === 'gift') {
      if (state.resources.naquadah < 300 || state.resources.trinium < 200)
        return { ok:false, reason:'Dar vyžaduje 300 Naq a 200 Tri.' };
      state.resources.naquadah -= 300; state.resources.trinium -= 200;
      faction.relation = clamp(faction.relation + 20, -100, 100);
      faction.power += 40;
      return { ok:true, text:'Dar pro ' + def.name + ' dorazil. Vztahy i síla nové rasy rostou.' };
    }
    if (action === 'alliance') {
      if (faction.relation < 30)
        return { ok:false, reason:'Na spojenectví je potřeba vztah aspoň +30 (teď ' + faction.relation + '). Nejdřív uznej nezávislost nebo pošli dar.' };
      faction.status = 'alliance';
      faction.relation = clamp(faction.relation + 10, -100, 100);
      return { ok:true, text:'Spojenectví s rasou ' + def.name + ' uzavřeno, obchodní trasa běží.' };
    }
    if (action === 'suppress') {
      faction.status = 'war';
      faction.relation = clamp(faction.relation - 40, -100, 100);
      state.morale = clamp(state.morale - 3, 10, 100);
      return { ok:true, text:'Potlačuješ rasu ' + def.name + ' – jste ve válce, morálka klesá. Útočit můžeš v Planetách.' };
    }
    if (action === 'tribute') {
      if (playerPower(state) > faction.power * 1.5) {
        const lootN = 250, lootT = 150;
        addResourceCapped(state, 'naquadah', lootN);
        addResourceCapped(state, 'trinium', lootT);
        faction.relation = clamp(faction.relation - 30, -100, 100);
        faction.power = Math.max(50, faction.power - 40);
        return { ok:true, text:def.name + ' zaplatili tribut ' + lootN + ' Naq a ' + lootT + ' Tri. Vztahy klesly.' };
      }
      faction.relation = clamp(faction.relation - 15, -100, 100);
      return { ok:true, text:def.name + ' tribut odmítli – nejsi dost silný. Vztahy klesly.' };
    }
    return { ok:false, reason:'Neznámá akce.' };
  }
  function interveneSecession(state, action) {
    const pending = state.pendingSecession;
    if (!pending) return { ok:false, reason:'Žádná kolonie nehrozí odtržením.' };
    const planet = state.planets.find(p => p.id === pending.planetId);
    if (action === 'autonomy') {
      if (state.resources.naquadah < 400 || state.resources.trinium < 250)
        return { ok:false, reason:'Autonomie a investice vyžadují 400 Naq a 250 Tri.' };
      state.resources.naquadah -= 400; state.resources.trinium -= 250;
      state.morale = clamp(state.morale + 6, 10, 100);
      state.pendingSecession = null;
      return { ok:true, text:'Kolonie ' + (planet ? planet.name : '') + ' dostala autonomii a investice, odtržení je odvráceno.' };
    }
    if (action === 'garrison') {
      if (state.resources.energy < 30) return { ok:false, reason:'Posádka vyžaduje 30 energie.' };
      state.resources.energy -= 30;
      state.morale = clamp(state.morale - 2, 10, 100);
      state.pendingSecession = null;
      return { ok:true, text:'Posádka na kolonii ' + (planet ? planet.name : '') + ' odtržení potlačila, morálka mírně klesá.' };
    }
    return { ok:false, reason:'Neznámý zásah.' };
  }
  function processNewRaces(state, elapsedSec, rng, events) {
    rng = typeof rng === 'function' ? rng : Math.random;
    state.newRaces = Array.isArray(state.newRaces) ? state.newRaces : [];
    state.newRaceCooldownSec = Math.max(0, num(state.newRaceCooldownSec) - elapsedSec);
    /* Varování před odtržením vlastní kolonie – nikdy bez varování. */
    if (state.pendingSecession) {
      state.pendingSecession.remainingSec -= elapsedSec;
      const planet = state.planets.find(p => p.id === state.pendingSecession.planetId);
      if (!planet || planet.status !== 'owned' || planet.id === 'atlantis') state.pendingSecession = null;
      else if (state.pendingSecession.remainingSec <= 0) {
        spawnNewRace(state, { planetId:planet.id, kind:'secession',
          originRaceId:state.raceId, fromWarning:true }, rng, events);
        return;
      }
    }
    if (!state.raceId || state.needsRaceChoice) return;
    if (!state.pendingSecession && state.newRaces.length < NEW_RACE_MAX) {
      const colonies = playerPlanets(state).filter(p => p.status === 'owned' && p.id !== 'atlantis');
      const risk = colonies.length >= 3 && (state.morale < 45 || (colonies.length >= 6 && state.morale < 60));
      if (risk && rng() < elapsedSec / 7200) {
        const planet = colonies[Math.floor(rng() * colonies.length) % colonies.length];
        state.pendingSecession = { planetId:planet.id, remainingSec:1800,
          reason: state.morale < 45 ? 'nízká morálka' : 'velké impérium a vzdálenost' };
        const text = '⚠ Kolonie ' + planet.name + ' hrozí vyhlášením nezávislosti (' +
          state.pendingSecession.reason + ') za 30 min. Zasáhni na Domů: autonomie, nebo posádka.';
        pushMessage(state, null, 'Hrozí odtržení kolonie', text, 'warning');
        if (events) events.push(text);
        return;
      }
    }
    if (state.newRaceCooldownSec > 0 || state.ageSec < 2700 || state.newRaces.length >= NEW_RACE_MAX) return;
    if (rng() >= elapsedSec / 7200) return;
    /* Události: odtržení od AI / osvobození od Ori a Wraithů / objevení na neutrální planetě. */
    const aiPlanets = state.planets.filter(p => p.status === 'ai');
    const liberated = aiPlanets.filter(p => ['ori','wraith'].includes(p.ownerRaceId));
    const splittable = aiPlanets.filter(p =>
      state.planets.filter(x => x.status === 'ai' && x.ownerRaceId === p.ownerRaceId).length >= 2);
    const neutral = state.planets.filter(p => p.status === 'neutral');
    const options = [];
    if (splittable.length) options.push({ kind:'split', planets:splittable });
    if (liberated.length) options.push({ kind:'liberated', planets:liberated });
    if (neutral.length) options.push({ kind:'expedition', planets:neutral });
    if (!options.length) return;
    const opt = options[Math.floor(rng() * options.length) % options.length];
    const planet = opt.planets[Math.floor(rng() * opt.planets.length) % opt.planets.length];
    spawnNewRace(state, { planetId:planet.id, kind:opt.kind,
      originRaceId: planet.ownerRaceId || state.raceId }, rng, events);
  }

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
      if (!(state.aiMissions || []).some(m => m.targetId === planet.id)) {
        const source = ownPlanets[0] || planet;
        const quote = travelQuote(state, planetCoords(state, source.id), planetCoords(state, planet.id), { raceId:faction.raceId });
        state.aiMissions = state.aiMissions || [];
        state.aiMissions.push({ raceId:faction.raceId, type:'colonize', sourceId:source.id,
          targetId:planet.id, power:faction.power, remainingSec:quote.travelSec, totalSec:quote.travelSec });
        events.push(aiRace.name + ' vyslali kolonizační loď k planetě ' + planet.name + '.');
      }
    } else if (roll < 0.55) {
      aiBuildStep(state, faction, rng);
      const embargoFactor = state.galaxy && state.galaxy.embargo && state.galaxy.embargo[faction.raceId] ? 0.5 : 1;
      const gain = Math.round((25 + aiRace.army * 35 + rng() * 30) * difficultyDef(state).aiGrowth * embargoFactor);
      faction.power += gain;
      ownPlanets.forEach(p => { p.defensePower += Math.round(gain * 0.15); });
      events.push(aiRace.name + ' posílili armádu.');
    } else if (roll < 0.75) {
      const pending = state.messages.filter(m => m.status === 'pending').length;
      const techQuote = pending < 3 && faction.status !== 'war' && faction.relation >= -20
        ? techExchangeQuote(state, faction.raceId) : null;
      if (techQuote && techQuote.ok && rng() < 0.45) {
        const text = 'Nabízíme technologii ' + techQuote.techName + ' (naše úroveň ' + techQuote.aiLevel +
          ') za ' + techQuote.cost.naquadah + ' Naquadahu, ' + techQuote.cost.trinium +
          ' Trinia a ' + techQuote.cost.fragments + ' fragmentů.';
        pushMessage(state, faction.raceId, 'Výměna technologií – ' + aiRace.name, text, 'trade',
          { type:'tech', techId:techQuote.techId, cost:techQuote.cost });
        events.push('Nabídka technologie od ' + aiRace.name + ': ' + techQuote.techName + '.');
      } else if (pending < 3) {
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
        if (faction.power > planet.defensePower * 1.4
            && !(state.aiMissions || []).some(m => m.targetId === planet.id)) {
          const source = ownPlanets[0] || planet;
          const quote = travelQuote(state, planetCoords(state, source.id), planetCoords(state, planet.id), { raceId:faction.raceId });
          state.aiMissions = state.aiMissions || [];
          state.aiMissions.push({ raceId:faction.raceId, type:'conquer', sourceId:source.id,
            targetId:planet.id, power:faction.power, remainingSec:quote.travelSec, totalSec:quote.travelSec });
          events.push(aiRace.name + ' vyslali flotilu na planetu ' + planet.name + '.');
        } else { faction.power += 20; }
      } else { faction.power += 20; }
    } else {
      /* Útok na hráče: jen po ochranné lhůtě, vždy s varováním předem. */
      const colonies = playerPlanets(state).filter(p => p.status === 'owned');
      const canAttack = state.ageSec > 1800 && colonies.length > 0 && !state.pendingAttacks.length;
      const seasonAggro = state.season && state.season.mode === 'season' ? (seasonTheme(state.season.themeId).modifier.aiAggression || 0) : 0;
      const blocDeterrence = playerBlocAllies(state).length ? 0.7 : 1;
      if (canAttack && rng() < (aiRace.aggression + seasonAggro) * difficultyDef(state).aggression * blocDeterrence && (faction.status === 'war' || (faction.status === 'neutral' && faction.relation < -30))) {
        if (faction.status === 'neutral') setDiplomacy(state, faction, 'war', -20);
        const planet = colonies[Math.floor(rng() * colonies.length)];
        const power = Math.round(faction.power * (0.55 + rng() * 0.3));
        const source = ownPlanets[0] || state.planets.find(pl => pl.galaxy === planet.galaxy) || planet;
        const quote = travelQuote(state, planetCoords(state, source.id), planetCoords(state, planet.id), { raceId:faction.raceId });
        const travelSec = Math.max(600, quote.travelSec);
        state.pendingAttacks.push({ raceId:faction.raceId, planetId:planet.id, sourceId:source.id,
          power, remainingSec:travelSec, totalSec:travelSec });
        const text = aiRace.name + ' vyslali flotilu' +
          (radarPowerKnown(state) ? ' (síla ~' + power + ')' : ' (síla neznámá – senzory úroveň 2 ji odhalí)') +
          ' na tvou planetu ' + planet.name + '. Dorazí za ' + Math.ceil(travelSec / 60) +
          ' min – pošli posilu v Armádě → Mise, nebo vyjednávej.';
        pushMessage(state, faction.raceId, 'Varování: útok AI', text, 'warning');
        events.push(text);
      } else {
        const pendingDiplomacy = state.messages.some(m => m.status === 'pending' && m.offer && m.offer.type === 'diplomacy' && m.fromRaceId === faction.raceId);
        if (!pendingDiplomacy && rng() < 0.5) {
          let proposal = null;
          if (faction.status === 'war' && faction.relation > -60) proposal = { status:'neutral', label:'mír' };
          else if (faction.status === 'neutral' && faction.relation >= 15) proposal = { status:'trade', label:'obchodní pakt' };
          else if (faction.status === 'neutral' && faction.relation >= -10) proposal = { status:'nonaggression', label:'pakt o neútočení' };
          else if (faction.status === 'trade' && faction.relation >= 45) proposal = { status:'alliance', label:'alianci' };
          if (proposal) {
            pushMessage(state, faction.raceId, 'Návrh diplomacie – ' + aiRace.name,
              aiRace.name + ' navrhují ' + proposal.label + '. Přijmeš?', 'diplomacy',
              { type:'diplomacy', status:proposal.status });
            events.push(aiRace.name + ' navrhují ' + proposal.label + '.');
            return events;
          }
        }
        const greetings = ['Zdravíme tvé impérium a přejeme klidné hvězdy.', 'Naše průzkumníky zaujala tvá expanze.', 'Mír mezi našimi rasami prospívá obchodu.'];
        pushMessage(state, faction.raceId, 'Diplomatická zpráva – ' + aiRace.name, greetings[Math.floor(rng() * greetings.length)], 'diplomacy');
        faction.relation = clamp(faction.relation + 2, -100, 100);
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
        planet.spec = specForPlanetType(planet.type); planet.specCooldownSec = 0;
        planet.defensePower = Math.round(atk.power * 0.4);
        state.morale = clamp(state.morale - 8, 10, 100);
        const text = (aiRace ? aiRace.name : 'AI') + ' dobyli tvou planetu ' + planet.name + ' (útok ' + atk.power + ' vs. obrana ' + defense + ').';
        pushMessage(state, atk.raceId, 'Planeta ztracena', text, 'warning');
        pushMissionHistory(state, { type:'defense', title:'Planeta ztracena – ' + planet.name, text, planetId:planet.id, won:false });
        recordAction(state, 'defenseLoss', 1);
        state.battleLogs.unshift({ time:new Date().toISOString(), target:planet.name, won:false, fleetPower:defense, enemyPower:atk.power, losses:{}, strategy:'Obrana' });
        events.push(text);
      } else {
        state.morale = clamp(state.morale + 4, 10, 100);
        state.resources.naquadah += 100;
        const text = 'Útok na planetu ' + planet.name + ' byl odražen (útok ' + atk.power + ' vs. obrana ' + defense + '). Kořist 100 Naquadahu.';
        pushMessage(state, atk.raceId, 'Útok odražen', text, 'event');
        pushMissionHistory(state, { type:'defense', title:'Útok odražen – ' + planet.name, text, planetId:planet.id, won:true });
        recordAction(state, 'defenseWin', 1);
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
    ensureV30(state, now);
    state.doctrineCooldownSec = Math.max(0, num(state.doctrineCooldownSec) - capped);
    playerPlanets(state).forEach(pl => {
      pl.labSpecCooldownSec = Math.max(0, num(pl.labSpecCooldownSec) - capped);
      pl.specCooldownSec = Math.max(0, num(pl.specCooldownSec) - capped);
    });
    trimScientists(state);
    updateRankingSnapshot(state);

    const prod = productionPerMinute(state);
    const upkeep = upkeepPerMinute(state);
    addResourceCapped(state, 'naquadah', (prod.naquadah + tradeRouteIncome(state) - upkeep) * capped / 60);
    addResourceCapped(state, 'trinium', prod.trinium * capped / 60);
    state.resources.energy = clamp(state.resources.energy + capped / 10, 0, energyCapacity(state));
    if (prod.naquadah < upkeep) state.morale = clamp(state.morale - capped / 600, 10, 100);
    else state.morale = clamp(state.morale + (70 + race(state).morale + heroBonuses(state).morale + techEffects(state).moraleBonus - state.morale) * Math.min(1, capped / 3600), 10, 100);

    /* Růst obyvatel ke kapacitě bydlení. */
    playerPlanets(state).forEach(p => {
      const cap = housingCapacity(state, p);
      if (p.population < cap) p.population = Math.min(cap, p.population + capped / 3600 * (1 + techEffects(state).urbanization));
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
          gainHeroXp(state, ['engineer','governor'], 15, { planetId:p.id }); recordAction(state, 'build', 1);
          events.push('Stavba dokončena: ' + BUILDINGS[item.building].name + ' na planetě ' + p.name + ' (úroveň ' + p.buildings[item.building] + ').');
        }
      }
    });

    /* Fronta výroby jednotek: každá planeta (a stará globální fronta) běží souběžně. */
    const unitLanes = {};
    state.unitQueue.forEach(item => {
      const lane = item.planetId || 'global';
      (unitLanes[lane] = unitLanes[lane] || []).push(item);
    });
    Object.keys(unitLanes).forEach(lane => {
      let leftUnits = capped;
      const items = unitLanes[lane];
      while (items.length && leftUnits > 0) {
        const item = items[0];
        const used = Math.min(leftUnits, item.remainingSec);
        item.remainingSec -= used; leftUnits -= used;
        if (item.remainingSec <= 0) {
          items.shift();
          state.unitQueue.splice(state.unitQueue.indexOf(item), 1);
          state.reserveUnits[item.unit] += item.amount;
          gainHeroXp(state, ['governor','commander'], 12); recordAction(state, 'units', item.amount);
          events.push('Výroba dokončena: ' + item.amount + '× ' + unitName(state, item.unit) + '.');
        }
      }
    });

    /* Fronta výzkumu – běží i po zavření hry, další výzkum navazuje automaticky. */
    let leftResearch = capped;
    state.researchQueue = state.researchQueue || [];
    while (state.researchQueue.length && leftResearch > 0) {
      const item = state.researchQueue[0];
      const used = Math.min(leftResearch, item.remainingSec);
      item.remainingSec -= used; leftResearch -= used;
      if (item.remainingSec <= 0) {
        state.researchQueue.shift();
        if (!state.research[item.techId]) state.research[item.techId] = { level:0 };
        state.research[item.techId].level = Math.min(
          TECH_BY_ID[item.techId].maxLevel, state.research[item.techId].level + 1);
        gainHeroXp(state, ['engineer'], 25); recordAction(state, 'research', 1);
        gainKnowledge(state, 1, events);
        if ((typeof rng === 'function' ? rng : Math.random)() <
            (TECH_BY_ID[item.techId].branch === 'exploration' ? 0.5 : 0.25))
          gainOutpostClue(state, 'výzkum ' + TECH_BY_ID[item.techId].name, events);
        events.push('Výzkum dokončen: ' + TECH_BY_ID[item.techId].name +
          ' úroveň ' + state.research[item.techId].level + '.' +
          (TECH_BY_ID[item.techId].unlock ? ' Odemčeno: ' + TECH_BY_ID[item.techId].unlock + '.' : ''));
      }
    }

    processMissions(state, capped, rng, events);
    processAiMissions(state, capped, events);
    /* Anomálie expirují a nahrazují se novými (AI expedice neřeší). */
    state.anomalies = (state.anomalies || []).filter(a => {
      a.expiresInSec = num(a.expiresInSec, 3600) - capped;
      return a.expiresInSec > 0;
    });
    ensureAnomalies(state, rng);

    resolvePendingAttacks(state, capped, events);
    processCampaign(state, capped, rng, events);
    processNewRaces(state, capped, rng, events);
    processV30(state, capped, typeof rng === 'function' ? rng : Math.random, events);
    processGalaxy(state, capped, typeof rng === 'function' ? rng : Math.random, events, now);
    processGovernors(state, capped, events, now);

    /* AI tah každou minutu, offline strop 1 hodina. */
    state.aiTimerSec += Math.min(elapsed, AI_OFFLINE_CAP_SEC);
    let guard = 0;
    while (state.aiTimerSec >= 60 && guard < 70) {
      state.aiTimerSec -= 60; guard++;
      updateMarket(state, typeof rng === 'function' ? rng : Math.random);
      /* Vztahy se pomalu vrací k přirozené úrovni rasy. */
      state.aiFactions.forEach(f => {
        const base = initialRelation(raceById(f.raceId) || RACES[0]);
        if (f.relation < base) f.relation = Math.min(base, f.relation + 0.2);
        else if (f.relation > base && f.status === 'neutral') f.relation = Math.max(base, f.relation - 0.1);
      });
      /* AI výzkum: každá rasa postupuje větví podle povahy. */
      state.aiFactions.forEach(f => {
        const def = raceById(f.raceId); if (!def) return;
        if (!f.research) f.research = { military:0, economy:0, exploration:0 };
        if (!DOCTRINES[f.doctrine]) f.doctrine = doctrineForRace(def);
        const doctrineSpeed = f.doctrine === 'scientific' ? 1.25 : 1;
        f.researchProgress = num(f.researchProgress) + def.research * doctrineSpeed * difficultyDef(state).aiGrowth;
        if (f.researchProgress >= 30) {
          f.researchProgress -= 30;
          const doctrineBranch = DOCTRINES[f.doctrine] && DOCTRINES[f.doctrine].branch;
          const branch = doctrineBranch || (def.aggression >= 0.65 ? 'military'
            : def.diplomacy >= 1.05 ? 'exploration' : 'economy');
          if ((f.research[branch] || 0) < 20) {
            f.research[branch]++;
            f.power += (branch === 'military' ? 35 : branch === 'economy' ? 18 : 12)
              + (f.doctrine === 'military' ? 10 : f.doctrine === 'economic' ? 6 : 0);
            if (branch === 'military') {
              state.planets.filter(pl => pl.status === 'ai' && pl.ownerRaceId === f.raceId)
                .forEach(pl => { pl.defensePower += 12; });
            }
          }
        }
      });
      aiTurn(state, rng).forEach(e => { if (events.length < 12) events.push(e); });
    }
    gainHeroXp(state, HERO_ROLE_KEYS, Math.min(48, capped / 600));
    return events;
  }

  const CAPITAL_NAMES = {
    earth:'Vlajková loď třídy Daedalus', goauld:'Vlajkový Ha’tak', wraith:'Superúlový křižník',
    tollan:'Vlajkový iontový křižník', asgard:'Vlajková loď třídy O’Neill', ancient:'Vlajková Aurora',
    ori:'Vlajková válečná loď Ori', replicator:'Vlajkový replikátorský křižník'
  };
  function unitName(state, key) {
    const r = race(state);
    if (key === 'capital') return CAPITAL_NAMES[r.id] || ('Vlajková loď – ' + r.name);
    const idx = UNIT_KEYS.indexOf(key);
    return (r.units && r.units[idx]) || UNITS[key].name;
  }
  /* Migrace výzkumu: úrovně zachovej a doplň předpoklady, ať hráč neztratí bonusy. */
  function grantResearchPrereqs(state) {
    let changed = true;
    while (changed) {
      changed = false;
      TECHS.forEach(def => {
        if (researchLevel(state, def.id) < 1) return;
        def.prereq.forEach(pair => {
          if (researchLevel(state, pair[0]) < pair[1]) {
            state.research[pair[0]].level = pair[1]; changed = true;
          }
        });
      });
    }
  }

  function exploreAnomaly(state, id) {
    return { ok:false, reason:'Anomálii prozkoumá expedice – vyšli lodě v Armádě → Mise.' };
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
    p.garrison = sanitizeUnits(saved.garrison);
    p.labSpec = BRANCH_KEYS.includes(saved.labSpec) ? saved.labSpec : null;
    p.labSpecCooldownSec = clamp(Math.round(num(saved.labSpecCooldownSec)), 0, 86400);
    p.spec = PLANET_SPECS[saved.spec] ? saved.spec
      : (p.status === 'ai' ? specForPlanetType(p.type) : null);
    p.specCooldownSec = clamp(Math.round(num(saved.specCooldownSec)), 0, 86400);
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
    LEGACY_RESEARCH_KEYS.forEach(k => {
      if (saved.research && saved.research[k])
        state.research[k].level = clamp(Math.floor(num(saved.research[k].level)), 0, TECH_BY_ID[k].maxLevel);
    });
    grantResearchPrereqs(state);
    /* Staré jednotky: drone→pěchota, cruiser→univerzál, battleship→loď (rezerva + flotily). */
    const map = { drone:'infantry', cruiser:'universal', battleship:'ship' };
    state.reserveUnits = { infantry:0, universal:0, ship:0, capital:0 };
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
    /* Staré anomálie se nahradí novými expedičními cíli v24. */
    /* Rasa se vybere při prvním spuštění, postup se neztratí. Hrdinové se inicializují po výběru rasy. */
    state.needsRaceChoice = true; state.raceId = null;
    return state;
  }

  function normalizeState(config, saved, nowMs) {
    const now = nowMs || Date.now();
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return createInitialState(config, now);
    if (![VERSION, 'v35.1', 'v35', 'v34', 'v33', 'v32.1', 'v32', 'v31.1', 'v31', 'v30', 'v29.1', 'v29', 'v28', 'v27', 'v26', 'v25', 'v24', 'v23', 'v21', 'v20'].includes(saved.version)) return migrateOldSave(config, saved, now);
    const fromV20 = saved.version === 'v20';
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
    state.newRaces = Array.isArray(saved.newRaces)
      ? saved.newRaces.filter(r => r && typeof r.id === 'string' && r.id.startsWith('new-') &&
            typeof r.name === 'string' && r.name)
          .slice(0, NEW_RACE_MAX).map((r, i) => ({
            id:r.id.slice(0, 30), name:r.name.slice(0, 60),
            home: typeof r.home === 'string' ? r.home.slice(0, 40) : '',
            homePlanetId: typeof r.homePlanetId === 'string' ? r.homePlanetId : null,
            originRaceId: typeof r.originRaceId === 'string' ? r.originRaceId.slice(0, 30) : null,
            kind: ['secession','split','liberated','expedition'].includes(r.kind) ? r.kind : 'split',
            originLabel: typeof r.originLabel === 'string' ? r.originLabel.slice(0, 80) : 'nová rasa',
            color: typeof r.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.color) ? r.color : NEW_RACE_COLORS[i % NEW_RACE_COLORS.length],
            mining:clamp(num(r.mining, 1), 0.7, 1.4), army:clamp(num(r.army, 1), 0.7, 1.4),
            research:clamp(num(r.research, 1), 0.7, 1.45), diplomacy:clamp(num(r.diplomacy, 1), 0.4, 1.5),
            morale:clamp(Math.round(num(r.morale)), -10, 20),
            aggression:clamp(num(r.aggression, 0.4), 0.05, 0.95),
            units: Array.isArray(r.units) ? r.units.slice(0,3).map(u => String(u).slice(0,40)) : ['Voják','Kluzák','Loď'],
            createdAgeSec: clamp(Math.floor(num(r.createdAgeSec)), 0, 1e9)
          }))
          .filter((r,i,arr) => arr.findIndex(x => x.id === r.id) === i)
      : [];
    registerNewRaces(state);
    state.newRaceSeq = Math.max(1, Math.floor(num(saved.newRaceSeq, state.newRaces.length + 1)));
    state.newRaceCooldownSec = clamp(Math.round(num(saved.newRaceCooldownSec, 2700)), 0, 86400);
    state.pendingSecession = (saved.pendingSecession && typeof saved.pendingSecession === 'object' &&
        state.planets.some(pl => pl.id === saved.pendingSecession.planetId) &&
        saved.pendingSecession.planetId !== 'atlantis' && num(saved.pendingSecession.remainingSec) > 0)
      ? { planetId:saved.pendingSecession.planetId,
          remainingSec:clamp(Math.round(num(saved.pendingSecession.remainingSec)), 1, 86400),
          reason: typeof saved.pendingSecession.reason === 'string' ? saved.pendingSecession.reason.slice(0,60) : 'nespokojenost' }
      : null;
    const templates = freshPlanets();
    state.planets = templates.map(t => sanitizePlanet(
      { ...t, ownerRaceId: (PLANETS.find(p => p.id === t.id) || {}).owner || null },
      Array.isArray(saved.planets) ? saved.planets.find(p => p && p.id === t.id) : null));
    /* v35: procedurální planety z objevených sektorů (strop, dedup, validace). */
    if (Array.isArray(saved.planets)) {
      const seenGen = new Set(state.planets.map(pl => pl.id));
      saved.planets.filter(pl => pl && typeof pl.id === 'string' && pl.id.startsWith('gen-') && !seenGen.has(pl.id))
        .slice(0, GENERATED_PLANET_MAX).forEach(pl => {
          seenGen.add(pl.id);
          const galaxy = ['Mléčná dráha','Pegasus','Ida'].includes(pl.galaxy) ? pl.galaxy : 'Mléčná dráha';
          const type = PLANET_TYPES.includes(pl.type) ? pl.type : 'lesní';
          const bonus = {};
          ['mining','research','army','population','morale'].forEach(k => {
            if (pl.bonus && Number.isFinite(pl.bonus[k])) bonus[k] = clamp(num(pl.bonus[k]), 0.8, 1.5);
          });
          const template = { id:pl.id.slice(0, 40), x:clamp(num(pl.x, 50), 2, 98), y:clamp(num(pl.y, 34), 4, 64),
            galaxy, sector: typeof pl.sector === 'string' ? pl.sector.slice(0, 40) : 'Neznámý sektor',
            name: typeof pl.name === 'string' && pl.name ? pl.name.slice(0, 40) : 'Neznámý svět',
            type, bonus, desc: typeof pl.desc === 'string' ? pl.desc.slice(0, 160) : 'Nově objevený svět.',
            defensePower:clamp(Math.round(num(pl.defensePower, 90)), 0, 100000),
            population:clamp(num(pl.population, 12), 0, 10000),
            status:'neutral', ownerRaceId:null, scouted:false,
            buildings:defaultBuildings(false), buildQueue:[], buildsToday:0, buildDay:'',
            garrison:emptyUnits(), labSpec:null, labSpecCooldownSec:0,
            spec:specForPlanetType(type), specCooldownSec:0, generated:true,
            sectorId: SECTORS.some(x => x.id === pl.sectorId) ? pl.sectorId : null };
          const clean = sanitizePlanet(template, pl);
          clean.generated = true; clean.sectorId = template.sectorId;
          clean.x = template.x; clean.y = template.y; clean.galaxy = galaxy;
          clean.sector = template.sector; clean.type = type; clean.bonus = bonus;
          state.planets.push(clean);
        });
    }
    RESEARCH_KEYS.forEach(k => {
      if (saved.research && saved.research[k])
        state.research[k].level = clamp(Math.floor(num(saved.research[k].level)), 0, TECH_BY_ID[k].maxLevel);
    });
    /* Speciální technologii smí mít jen vlastní rasa. */
    TECHS.filter(def => def.branch === 'race' && def.raceId !== state.raceId)
      .forEach(def => { state.research[def.id].level = 0; });
    grantResearchPrereqs(state);
    state.researchQueue = [];
    if (Array.isArray(saved.researchQueue)) {
      saved.researchQueue.slice(0, 4).forEach(q => {
        if (!q || !TECH_BY_ID[q.techId] || num(q.remainingSec) <= 0) return;
        const def = TECH_BY_ID[q.techId];
        if (def.branch === 'race' && def.raceId !== state.raceId) return;
        if (projectedResearchLevel(state, q.techId) >= def.maxLevel) return;
        if (techMissingPrereq(state, q.techId, true).length) return;
        const paid = q.paid && typeof q.paid === 'object' ? q.paid : {};
        state.researchQueue.push({ techId:q.techId,
          remainingSec: clamp(num(q.remainingSec), 1, 86400),
          totalSec: clamp(num(q.totalSec, q.remainingSec), 1, 86400),
          paid:{ naquadah:clamp(Math.round(num(paid.naquadah)),0,1000000),
                 trinium:clamp(Math.round(num(paid.trinium)),0,1000000),
                 fragments:clamp(Math.round(num(paid.fragments)),0,10000) } });
      });
    }
    state.reserveUnits = sanitizeUnits(saved.reserveUnits);
    if (Array.isArray(saved.fleets)) {
      state.fleets = state.fleets.map((f, i) => {
        const old = saved.fleets.find(x => x && x.id === f.id) || saved.fleets[i] || {};
        return { id:f.id, name: typeof old.name === 'string' && old.name ? old.name.slice(0,40) : f.name, units:sanitizeUnits(old.units) };
      });
    }
    state.unitQueue = Array.isArray(saved.unitQueue)
      ? saved.unitQueue.filter(q => q && UNITS[q.unit] && num(q.remainingSec) > 0 && num(q.amount) > 0)
          .slice(0,10).map(q => ({ unit:q.unit, amount:clamp(Math.floor(num(q.amount)),1,50), remainingSec:num(q.remainingSec), totalSec:num(q.totalSec, q.remainingSec), planetId: state.planets.some(pl => pl.id === q.planetId) ? q.planetId : null }))
      : [];
    state.aiFactions = Array.isArray(saved.aiFactions)
      ? saved.aiFactions.filter(f => f && raceById(f.raceId) && f.raceId !== state.raceId)
          .map(f => {
            const def = raceById(f.raceId);
            const aiResearch = f.research && typeof f.research === 'object' ? f.research : {};
            return { raceId:f.raceId, power:clamp(Math.round(num(f.power,200)),0,100000),
              research:{ military:clamp(Math.floor(num(aiResearch.military)),0,20),
                         economy:clamp(Math.floor(num(aiResearch.economy)),0,20),
                         exploration:clamp(Math.floor(num(aiResearch.exploration)),0,20) },
              researchProgress: clamp(num(f.researchProgress), 0, 29),
              doctrine: DOCTRINES[f.doctrine] ? f.doctrine : doctrineForRace(def),
              buildingsBuilt: clamp(Math.floor(num(f.buildingsBuilt)), 0, 100000), isNewRace: f.isNewRace === true,
              relation: fromV20
                ? clamp(Math.round(num(f.relation,50)) * 2 - 100, -100, 100)
                : clamp(Math.round(num(f.relation, initialRelation(def))), -100, 100),
              status: (!fromV20 && DIPLOMACY_STATES[f.status]) ? f.status : initialDiplomacy(def) };
          })
      : [];
    if (state.raceId && !state.aiFactions.length) initAiFactions(state);
    state.messages = Array.isArray(saved.messages)
      ? saved.messages.filter(m => m && typeof m === 'object').slice(0,40).map(m => ({
          id: Math.floor(num(m.id, 1)), time: num(m.time, now),
          fromRaceId: raceById(m.fromRaceId) ? m.fromRaceId : null,
          title: String(m.title || '').slice(0,80), text: String(m.text || '').slice(0,300),
          kind: ['trade','diplomacy','warning','event'].includes(m.kind) ? m.kind : 'event',
          offer: (m.offer && m.offer.type === 'tech' && TECH_BY_ID[m.offer.techId]
                    && TECH_BY_ID[m.offer.techId].branch !== 'race')
            ? { type:'tech', techId:m.offer.techId,
                cost:{ naquadah:clamp(Math.round(num(m.offer.cost && m.offer.cost.naquadah)),0,1000000),
                       trinium:clamp(Math.round(num(m.offer.cost && m.offer.cost.trinium)),0,1000000),
                       fragments:clamp(Math.round(num(m.offer.cost && m.offer.cost.fragments)),0,10000) } }
            : (m.offer && m.offer.type === 'diplomacy' && DIPLOMACY_STATES[m.offer.status])
            ? { type:'diplomacy', status:m.offer.status }
            : (m.offer && m.offer.give && m.offer.want &&
                  ['naquadah','trinium'].includes(m.offer.give.resource) &&
                  ['naquadah','trinium'].includes(m.offer.want.resource))
            ? { give:{ resource:m.offer.give.resource, amount:clamp(Math.round(num(m.offer.give.amount)),0,100000) },
                want:{ resource:m.offer.want.resource, amount:clamp(Math.round(num(m.offer.want.amount)),0,100000) },
                haggleRounds: clamp(Math.floor(num(m.offer.haggleRounds)), 0, 2) } : null,
          status: ['pending','accepted','declined','read'].includes(m.status) ? m.status : 'read'
        }))
      : [];
    state.messageSeq = Math.max(1, Math.floor(num(saved.messageSeq, state.messages.length + 1)));
    state.pendingAttacks = Array.isArray(saved.pendingAttacks)
      ? saved.pendingAttacks.filter(a => a && raceById(a.raceId) && state.planets.some(p => p.id === a.planetId) && num(a.remainingSec) > 0)
          .slice(0,3).map(a => ({ raceId:a.raceId, planetId:a.planetId, power:clamp(Math.round(num(a.power)),0,100000), remainingSec:num(a.remainingSec) }))
      : [];
    state.battleLogs = Array.isArray(saved.battleLogs) ? saved.battleLogs.filter(x => x && typeof x === 'object').slice(0,30) : [];
    state.anomalies = Array.isArray(saved.anomalies)
      ? saved.anomalies.filter(a => a && typeof a === 'object' && RISK_LABEL[a.risk] && num(a.expiresInSec) > 0)
          .slice(0,6).map(a => ({ id:Math.max(1, Math.floor(num(a.id, 1))),
            name:String(a.name || 'Anomálie').slice(0,60), desc:String(a.desc || '').slice(0,160),
            risk:a.risk, lootHint:String(a.lootHint || '').slice(0,80),
            galaxy:['Mléčná dráha','Pegasus','Ida'].includes(a.galaxy) ? a.galaxy : 'Mléčná dráha',
            x:clamp(num(a.x,50),0,100), y:clamp(num(a.y,34),0,68),
            nearPlanetId: state.planets.some(pl => pl.id === a.nearPlanetId) ? a.nearPlanetId : null,
            expiresInSec:clamp(num(a.expiresInSec),1,86400) }))
      : [];
    state.anomalySeq = Math.max(1, Math.floor(num(saved.anomalySeq, 1)),
      state.anomalies.reduce((s,a) => Math.max(s, a.id + 1), 1));
    ensureAnomalies(state);
    state.scienceBankSec = clamp(Math.round(num(saved.scienceBankSec)), 0, 86400);
    state.missions = Array.isArray(saved.missions)
      ? saved.missions.filter(m => m && MISSION_TYPES[m.type])
          .slice(0,6).map(m => ({ id:Math.max(1, Math.floor(num(m.id,1))), type:m.type,
            phase:m.phase === 'returning' ? 'returning' : 'outbound', recalled:m.recalled === true,
            sourceId: state.planets.some(pl => pl.id === m.sourceId) ? m.sourceId : 'home',
            targetId: state.planets.some(pl => pl.id === m.targetId) ? m.targetId : null,
            fleetId: state.fleets.some(f => f.id === Number(m.fleetId)) ? Number(m.fleetId) : null,
            strategyId: STRATEGIES.some(s => s.id === m.strategyId) ? m.strategyId : null,
            heroId: typeof m.heroId === 'string' ? m.heroId.slice(0,60) : null,
            outpostId: typeof m.outpostId === 'string' ? m.outpostId.slice(0,40) : null,
            anomalyId: m.anomalyId ? Math.floor(num(m.anomalyId)) : null,
            sectorId: typeof m.sectorId === 'string' ? m.sectorId.slice(0, 40) : null,
            anomalyName: m.anomalyName ? String(m.anomalyName).slice(0,60) : null,
            risk: RISK_LABEL[m.risk] ? m.risk : null,
            targetX:clamp(num(m.targetX,50),0,100), targetY:clamp(num(m.targetY,34),0,68),
            targetGalaxy: typeof m.targetGalaxy === 'string' ? m.targetGalaxy.slice(0,30) : null,
            units:sanitizeUnits(m.units), settlers:clamp(Math.floor(num(m.settlers)),0,30),
            travelSec:clamp(Math.round(num(m.travelSec,300)),30,86400),
            totalSec:clamp(Math.round(num(m.totalSec, m.travelSec || 300)),30,86400),
            remainingSec:clamp(Math.round(num(m.remainingSec, m.travelSec || 300)),1,86400),
            fuel:clamp(Math.round(num(m.fuel)),0,100000) }))
          .filter(m => ['expedition','probe','outpost','defend'].includes(m.type) || m.targetId)
      : [];
    state.aiMissions = Array.isArray(saved.aiMissions)
      ? saved.aiMissions.filter(m => m && raceById(m.raceId) && ['colonize','conquer'].includes(m.type)
            && state.planets.some(pl => pl.id === m.targetId) && num(m.remainingSec) > 0)
          .slice(0,10).map(m => ({ raceId:m.raceId, type:m.type,
            sourceId: state.planets.some(pl => pl.id === m.sourceId) ? m.sourceId : null,
            targetId:m.targetId, power:clamp(Math.round(num(m.power)),0,100000),
            remainingSec:clamp(num(m.remainingSec),1,86400), totalSec:clamp(num(m.totalSec, m.remainingSec),1,86400) }))
      : [];
    state.missionHistory = Array.isArray(saved.missionHistory)
      ? saved.missionHistory.filter(h => h && typeof h === 'object').slice(0,50)
          .map(h => ({ id:Math.floor(num(h.id,1)), time:num(h.time, now),
            type:String(h.type || 'event').slice(0,30), title:String(h.title || '').slice(0,90),
            text:String(h.text || '').slice(0,320),
            planetId: state.planets.some(pl => pl.id === h.planetId) ? h.planetId : null,
            losses: h.losses && typeof h.losses === 'object' ? sanitizeUnits(h.losses) : null,
            loot: h.loot && typeof h.loot === 'object' ? h.loot : null, won:h.won }))
      : [];
    state.missionSeq = Math.max(1, Math.floor(num(saved.missionSeq, 1)),
      state.missions.reduce((s,m) => Math.max(s, m.id + 1), 1),
      state.missionHistory.reduce((s,h) => Math.max(s, h.id + 1), 1));
    state.heroes = Array.isArray(saved.heroes)
      ? saved.heroes.filter(h => h && h.raceId === state.raceId && HERO_ROLES[h.role])
          .slice(0,5).map(h => {
            const def = heroDef(state.raceId, h.role);
            const a = h.assignment && typeof h.assignment === 'object' ? h.assignment : { type:'none' };
            const type = ['none','empire','planet','fleet'].includes(a.type) ? a.type : 'none';
            return { ...def, level:clamp(Math.floor(num(h.level,1)),1,10),
              xp:clamp(Math.floor(num(h.xp)),0,10000),
              abilityCooldownSec:clamp(Math.round(num(h.abilityCooldownSec)),0,86400),
              injuredSec:clamp(Math.round(num(h.injuredSec)),0,86400),
              equipment: h.equipment && typeof h.equipment === 'object' ? h.equipment : {},
              assignment:{ type,
                targetId: type === 'planet' && state.planets.some(pl => pl.id === a.targetId) ? a.targetId
                        : type === 'fleet' && state.fleets.some(fl => fl.id === Number(a.targetId)) ? Number(a.targetId) : null } };
          })
      : [];
    /* Dedup rolí a strop 3 aktivních po poškozeném savu. */
    state.heroes = state.heroes.filter((h,i,arr) => arr.findIndex(x => x.id === h.id) === i);
    let activeCount = 0;
    state.heroes.forEach(h => {
      if (h.assignment.type !== 'none') { activeCount++; if (activeCount > 3) h.assignment = { type:'none', targetId:null }; }
      if (h.assignment.type === 'planet' && !h.assignment.targetId) h.assignment = { type:'empire', targetId:null };
      if (h.assignment.type === 'fleet' && !h.assignment.targetId) h.assignment = { type:'none', targetId:null };
    });
    if (state.raceId && !state.heroes.length) initHeroes(state);
    state.market = {
      priceTrinium: clamp(num(saved.market && saved.market.priceTrinium, 142), 60, 320),
      history: Array.isArray(saved.market && saved.market.history)
        ? saved.market.history.filter(x => x && typeof x === 'object').slice(-48)
            .map(x => ({ naquadah:clamp(Math.round(num(x.naquadah,70)),1,1000), trinium:clamp(Math.round(num(x.trinium,142)),60,320) }))
        : [{ naquadah:70, trinium:142 }]
    };
    if (!state.market.history.length) state.market.history = [{ naquadah:70, trinium:142 }];
    /* v25: doktrína, vědci, projekty, reverzní slevy. Starší save: doktrína nevolená,
       vědci rovnoměrně, projekty na nule. */
    state.doctrine = DOCTRINES[saved.doctrine] ? saved.doctrine : null;
    state.doctrineCooldownSec = clamp(Math.round(num(saved.doctrineCooldownSec)), 0, 86400);
    if (saved.scientists && typeof saved.scientists === 'object') {
      state.scientists = { military:clamp(Math.floor(num(saved.scientists.military)),0,10000),
                           economy:clamp(Math.floor(num(saved.scientists.economy)),0,10000),
                           exploration:clamp(Math.floor(num(saved.scientists.exploration)),0,10000) };
    } else {
      const total = scientistTotal(state);
      const each = Math.floor(total / 3);
      state.scientists = { military:each + (total - each * 3), economy:each, exploration:each };
    }
    trimScientists(state);
    state.projects = defaultProjects();
    if (saved.projects && typeof saved.projects === 'object') {
      PROJECT_KEYS.forEach(k => {
        const proj = saved.projects[k];
        if (proj && typeof proj === 'object') {
          state.projects[k] = {
            completions: clamp(Math.floor(num(proj.completions)), 0, 5),
            invested: clamp(Math.floor(num(proj.invested)), 0, projectCost(state, k))
          };
          /* invested se ořízne až po nastavení completions kvůli ceně dalšího kola */
          state.projects[k].invested = clamp(state.projects[k].invested, 0, projectCost(state, k));
        }
      });
    }
    state.reverseDiscounts = {};
    if (saved.reverseDiscounts && typeof saved.reverseDiscounts === 'object') {
      Object.keys(saved.reverseDiscounts).forEach(k => {
        if (TECH_BY_ID[k] && TECH_BY_ID[k].branch !== 'race')
          state.reverseDiscounts[k] = clamp(num(saved.reverseDiscounts[k]), 0, 0.5);
      });
    }
    state.campaign = sanitizeCampaign(saved.campaign, state);
    state.rankingSnapshot = (saved.rankingSnapshot && Array.isArray(saved.rankingSnapshot.order))
      ? { order: saved.rankingSnapshot.order.filter(id => raceById(id, state)).slice(0, 22),
          ageSec: clamp(num(saved.rankingSnapshot.ageSec), 0, 1e9) }
      : null;
    if (state.raceId && !state.rankingSnapshot) updateRankingSnapshot(state, true);
    state.ageSec = Math.max(0, num(saved.ageSec));
    state.aiTimerSec = clamp(num(saved.aiTimerSec), 0, 59);
    state.lastTickAt = num(saved.lastTickAt, now) || now;
    state.createdAt = num(saved.createdAt, now) || now;
    ['difficulty','nextDifficulty','settings','stats','tasks','milestonesClaimed',
     'achievementsClaimed','equipmentInventory','event','buffs','victory','ngPlus','notificationSeen','galaxy','season','worldSeed','exploration','governors','challenge']
      .forEach(k => { if (saved[k] !== undefined) state[k] = saved[k]; });
    ensureV30(state, now);
    ensureGalaxy(state); ensureSeason(state, now);
    ensureExploration(state); ensureGovernors(state); ensureChallenge(state);
    if (!state.pendingSecession && saved.pendingSecession && typeof saved.pendingSecession === 'object' &&
        state.planets.some(pl => pl.id === saved.pendingSecession.planetId) &&
        saved.pendingSecession.planetId !== 'atlantis' && num(saved.pendingSecession.remainingSec) > 0)
      state.pendingSecession = { planetId:saved.pendingSecession.planetId,
        remainingSec:clamp(Math.round(num(saved.pendingSecession.remainingSec)), 1, 86400),
        reason: typeof saved.pendingSecession.reason === 'string' ? saved.pendingSecession.reason.slice(0,60) : 'nespokojenost' };
    return state;
  }

  /* ---------- Kampaň v26: I Atlantis/Wraithové, II Povznesení/Ori, III Destiny ----------
     Etapy se odemykají v pořadí. Vše běží offline v jádru, bez serveru a placeného API. */
  const CAMPAIGN = {
    atlantisCost: { naquadah:1200, trinium:600, fragments:5 },
    atlantisRequiresTech: 'hyperdrive',
    zpmMax: 3, droneMax: 300, droneCost: { naquadah:40, trinium:20, energy:2 },
    knowledgeForDestiny: 70,
    icarusCost: { naquadah:3000, trinium:1800, fragments:10 },
    icarusBuildSec: 1800, icarusChargeNeeded: 400, icarusChargeMax: 600,
    destinyJumpSec: 1200
  };
  const CAMPAIGN_CHOICES = [
    { id:'refugees', kind:'ascension', title:'Uprchlíci před Wraithy',
      text:'Na Atlantis dorazili uprchlíci ze sklizeného světa. Přijmeš je, i když to zatíží zásoby?',
      options:[
        { id:'accept', label:'Přijmout uprchlíky', desc:'Morálka +6, poznání +4, −300 Naq' },
        { id:'turn', label:'Odmítnout', desc:'Morálka −6, +200 Naq z ušetřených zásob' } ] },
    { id:'ancientWeapon', kind:'ascension', title:'Antická zbraň',
      text:'V databázi Atlantis je návod na zbraň, která by mohla zničit celé flotily. Použiješ ji?',
      options:[
        { id:'study', label:'Jen studovat', desc:'Poznání +7, artefakt +1' },
        { id:'deploy', label:'Nasadit zbraň', desc:'Útok posílen (drony +40), morálka −4, poznání +2' } ] },
    { id:'priorVillage', kind:'ascension', title:'Vesnice a převor',
      text:'Převor Ori káže v osadě na tvé planetě. Lidé ho poslouchají.',
      options:[
        { id:'debate', label:'Poslat diplomata', desc:'Poznání +5, víra Ori na planetách −10' },
        { id:'expel', label:'Vyhnat převora silou', desc:'Víra Ori −25, morálka −3, vztahy s Ori −15' } ] },
    { id:'wraithPrisoner', kind:'ascension', title:'Zajatý Wraith',
      text:'Zajali jste Wraitha, který zná polohy úlových lodí. Nabízí dohodu.',
      options:[
        { id:'deal', label:'Uzavřít dohodu', desc:'Další sklizeň o polovinu slabší, morálka −3' },
        { id:'refuse', label:'Odmítnout', desc:'Morálka +3, poznání +3' } ] },
    { id:'destinyDerelict', kind:'destiny', title:'Vrak u Destiny',
      text:'Destiny minula vrak staré lodi Antiků. Průzkum je riskantní, ale může nést artefakt.',
      options:[
        { id:'explore', label:'Prozkoumat vrak', desc:'Artefakt +1 a signál +6, energie Destiny −15' },
        { id:'skip', label:'Nechat být', desc:'Posádka si odpočine, voda/vzduch +5' } ] },
    { id:'destinyRation', kind:'destiny', title:'Zásoby na Destiny',
      text:'Zásoby vody klesají. Kapitán navrhuje přídělový systém.',
      options:[
        { id:'ration', label:'Zavést příděly', desc:'Voda +15, vzduch +10, morálka −3' },
        { id:'feast', label:'Nechat posádku v klidu', desc:'Morálka +4, voda −10' } ] },
    { id:'destinySignal', kind:'destiny', title:'Signál z počátku vesmíru',
      text:'Senzory Destiny zachytily vzor v kosmickém pozadí. Vědci chtějí přesměrovat energii na analýzu.',
      options:[
        { id:'analyze', label:'Analyzovat signál', desc:'Signál +10, energie Destiny −20' },
        { id:'conserve', label:'Šetřit energii', desc:'Energie Destiny +15' } ] }
  ];
  function defaultCampaign() {
    return {
      seq:1,
      atlantis:{ unlocked:false, expedition:null, zpm:0, zpmCharge:0, shield:0, drones:0,
        wraithAwake:false, cullTimerSec:0, cullings:[], cullingsSurvived:0, evacuatedTotal:0,
        nextCullWeak:1 },
      ascension:{ knowledge:0, artifacts:0, ascended:false, faith:{}, priors:[],
        priorTimerSec:0, convertedPlanets:0, oriDefeated:0, confrontCooldownSec:0 },
      destiny:{ icarusBuilt:false, icarusBuild:null, icarusCharge:0, dialed:false,
        crew:0, water:0, air:0, energy:0, jumps:0, signal:0, won:false, jumpTimerSec:0 },
      pendingChoice:null, choiceTimerSec:1800,
      replicators:defaultReplicators(), outposts:defaultOutposts()
    };
  }
  function ensureCampaign(state) {
    if (!state.campaign || typeof state.campaign !== 'object') state.campaign = defaultCampaign();
    const d = defaultCampaign();
    ['atlantis','ascension','destiny','replicators','outposts'].forEach(k => {
      if (!state.campaign[k] || typeof state.campaign[k] !== 'object') state.campaign[k] = d[k];
    });
    if (!Array.isArray(state.campaign.atlantis.cullings)) state.campaign.atlantis.cullings = [];
    if (!Array.isArray(state.campaign.ascension.priors)) state.campaign.ascension.priors = [];
    if (!state.campaign.ascension.faith || typeof state.campaign.ascension.faith !== 'object')
      state.campaign.ascension.faith = {};
    const rp = state.campaign.replicators;
    if (!rp.infection || typeof rp.infection !== 'object') rp.infection = {};
    if (!Array.isArray(rp.allies)) rp.allies = [];
    const op = state.campaign.outposts;
    if (!Array.isArray(op.bases)) op.bases = [];
    if (!Array.isArray(op.clueLog)) op.clueLog = [];
    return state.campaign;
  }
  function atlantisPlanet(state) { return state.planets.find(p => p.id === 'atlantis') || null; }
  function campaignStage(state) {
    const c = ensureCampaign(state);
    if (c.destiny.dialed) return 3;
    if (c.atlantis.unlocked) return 2;
    return 1;
  }
  function gainKnowledge(state, amount, events) {
    const c = ensureCampaign(state);
    if (!c.atlantis.unlocked) return 0;
    const before = c.ascension.knowledge;
    c.ascension.knowledge = clamp(before + num(amount), 0, 100);
    if (c.ascension.knowledge >= 100 && !c.ascension.ascended) {
      c.ascension.ascended = true;
      const text = 'Povznesení dosaženo: tvůj lid pochopil cestu Antiků. Trvale produkce +10 % a věda +15 %. ' +
        'Teď můžeš čelit Ori přímo (Sangraal) a znalosti stačí na devátý chevron.';
      pushMessage(state, null, 'Povznesení', text, 'event');
      pushMissionHistory(state, { type:'campaign', title:'Povznesení', text, won:true });
      if (events) events.push(text);
    }
    return c.ascension.knowledge - before;
  }
  function atlantisRequirements(state) {
    const c = ensureCampaign(state);
    const missing = [];
    if (researchLevel(state, CAMPAIGN.atlantisRequiresTech) < 1)
      missing.push('výzkum ' + TECH_BY_ID[CAMPAIGN.atlantisRequiresTech].name + ' úroveň 1');
    if (state.techFragments < CAMPAIGN.atlantisCost.fragments)
      missing.push(CAMPAIGN.atlantisCost.fragments + ' fragmentů (máš ' + state.techFragments + ')');
    if (state.resources.naquadah < CAMPAIGN.atlantisCost.naquadah)
      missing.push(CAMPAIGN.atlantisCost.naquadah + ' Naq');
    if (state.resources.trinium < CAMPAIGN.atlantisCost.trinium)
      missing.push(CAMPAIGN.atlantisCost.trinium + ' Tri');
    return { ok: !c.atlantis.unlocked && !c.atlantis.expedition && !missing.length,
      missing, cost: CAMPAIGN.atlantisCost,
      quote: missionQuote(state, 'home', 'atlantis', { expedition:true }) };
  }
  function launchAtlantisExpedition(state) {
    const c = ensureCampaign(state);
    if (c.atlantis.unlocked) return { ok:false, reason:'Atlantis už je tvou druhou základnou.' };
    if (c.atlantis.expedition) return { ok:false, reason:'Expedice na Atlantis už letí.' };
    const req = atlantisRequirements(state);
    if (req.missing.length)
      return { ok:false, reason:'Expedice na Atlantis vyžaduje: ' + req.missing.join(', ') + '.' };
    state.resources.naquadah -= CAMPAIGN.atlantisCost.naquadah;
    state.resources.trinium -= CAMPAIGN.atlantisCost.trinium;
    state.techFragments -= CAMPAIGN.atlantisCost.fragments;
    const travelSec = Math.max(1800, req.quote.travelSec);
    c.atlantis.expedition = { remainingSec:travelSec, totalSec:travelSec };
    const text = 'Expedice na Atlantis vyrazila do Pegasu. Přílet za ' + Math.ceil(travelSec / 60) + ' min.';
    pushMessage(state, null, 'Expedice Atlantis', text, 'event');
    return { ok:true, travelSec, cost:CAMPAIGN.atlantisCost };
  }
  function unlockAtlantis(state, events) {
    const c = ensureCampaign(state);
    const planet = atlantisPlanet(state);
    c.atlantis.unlocked = true; c.atlantis.expedition = null;
    c.atlantis.zpm = Math.max(1, c.atlantis.zpm);
    c.atlantis.zpmCharge = Math.max(60, c.atlantis.zpmCharge);
    c.atlantis.shield = Math.max(60, c.atlantis.shield);
    c.atlantis.drones = Math.max(60, c.atlantis.drones);
    c.atlantis.wraithAwake = true;
    if (!c.atlantis.cullTimerSec) c.atlantis.cullTimerSec = 5400;
    if (!c.ascension.priorTimerSec) c.ascension.priorTimerSec = 3600;
    if (planet && planet.status !== 'home') {
      const wasOwned = planet.status === 'owned';
      planet.status = 'owned'; planet.ownerRaceId = state.raceId; planet.scouted = true;
      planet.population = Math.max(planet.population, 25);
      planet.defensePower = Math.max(planet.defensePower, 260);
      if (!wasOwned) {
        planet.buildings = defaultBuildings(false);
        planet.buildings.researchLab = 2; planet.buildings.stargate = 1;
        planet.buildings.housing = 2; planet.buildings.powerPlant = 2;
        planet.buildings.mineNaquadah = 1; planet.buildings.mineTrinium = 1;
        planet.buildQueue = []; planet.garrison = emptyUnits();
      }
    }
    c.ascension.artifacts += 1;
    gainKnowledge(state, 10, events);
    const text = 'Atlantis je tvoje: město Antiků v Pegasu je druhou základnou (1 ZPM, štít ' +
      Math.round(c.atlantis.shield) + ' %, ' + c.atlantis.drones + ' dronů, artefakt a poznání +10). ' +
      'Ale probudili jste Wraithy – sklizně na tvé planety přijdou s varováním předem.';
    pushMessage(state, null, 'Atlantis získána', text, 'event');
    pushMissionHistory(state, { type:'campaign', title:'Atlantis získána', text, planetId:'atlantis', won:true });
    if (events) events.push(text);
    return text;
  }
  function atlantisDefenseBonus(state) {
    const c = state && state.campaign;
    if (!c || !c.atlantis || !c.atlantis.unlocked) return 0;
    const planet = atlantisPlanet(state);
    const gen = planet ? (planet.buildings.shieldGenerator || 0) : 0;
    return Math.round(num(c.atlantis.shield) * (8 + gen * 2) + num(c.atlantis.drones) * 4 + gen * 150);
  }
  function boostShield(state, energyAmount) {
    const c = ensureCampaign(state);
    energyAmount = Math.floor(num(energyAmount));
    if (!c.atlantis.unlocked) return { ok:false, reason:'Nejdřív získej Atlantis (etapa I).' };
    const atlantis = atlantisPlanet(state);
    if (!atlantis || (atlantis.status !== 'owned' && atlantis.status !== 'home'))
      return { ok:false, reason:'Atlantis není v tvých rukou – dobyj ji zpět.' };
    if (c.atlantis.zpm < 1) return { ok:false, reason:'Štít města potřebuje aspoň 1 ZPM. Další získáš z expedic a projektu ZPM stabilizace.' };
    if (energyAmount < 10) return { ok:false, reason:'Přidej aspoň 10 energie.' };
    if (c.atlantis.shield >= 100) return { ok:false, reason:'Štít Atlantis je na 100 %.' };
    if (state.resources.energy < energyAmount)
      return { ok:false, reason:'Nemáš tolik energie (máš ' + Math.floor(state.resources.energy) + ').' };
    const gain = Math.min(100 - c.atlantis.shield, energyAmount / 2);
    state.resources.energy -= Math.ceil(gain * 2);
    c.atlantis.shield += gain;
    return { ok:true, shield:c.atlantis.shield, gained:gain };
  }
  function buildDrones(state, count) {
    const c = ensureCampaign(state);
    count = Math.floor(num(count));
    if (!c.atlantis.unlocked) return { ok:false, reason:'Drony umí vyrobit jen Atlantis (etapa I).' };
    const atlantis = atlantisPlanet(state);
    if (!atlantis || (atlantis.status !== 'owned' && atlantis.status !== 'home'))
      return { ok:false, reason:'Atlantis není v tvých rukou – dobyj ji zpět.' };
    if (count < 1) return { ok:false, reason:'Zadej aspoň 1 dron.' };
    count = Math.min(count, CAMPAIGN.droneMax - c.atlantis.drones);
    if (count < 1) return { ok:false, reason:'Sklad dronů je plný (' + CAMPAIGN.droneMax + ').' };
    const cost = { naquadah:CAMPAIGN.droneCost.naquadah * count,
      trinium:CAMPAIGN.droneCost.trinium * count, energy:CAMPAIGN.droneCost.energy * count };
    if (state.resources.naquadah < cost.naquadah || state.resources.trinium < cost.trinium ||
        state.resources.energy < cost.energy)
      return { ok:false, reason:'Výroba ' + count + ' dronů vyžaduje ' + cost.naquadah + ' Naq, ' +
        cost.trinium + ' Tri a ' + cost.energy + ' energie.' };
    state.resources.naquadah -= cost.naquadah;
    state.resources.trinium -= cost.trinium;
    state.resources.energy -= cost.energy;
    c.atlantis.drones += count;
    return { ok:true, drones:c.atlantis.drones, cost };
  }
  function evacuatePlanet(state, planetId) {
    const c = ensureCampaign(state);
    const planet = state.planets.find(p => p.id === planetId);
    const culling = c.atlantis.cullings.find(x => x.planetId === planetId && !x.evacuated);
    if (!planet || (planet.status !== 'home' && planet.status !== 'owned'))
      return { ok:false, reason:'Evakuovat lze jen tvou planetu.' };
    if (!culling) return { ok:false, reason:'Na planetu ' + planet.name + ' nemíří žádná sklizeň, evakuace není potřeba.' };
    if (state.resources.energy < 20) return { ok:false, reason:'Evakuace vyžaduje 20 energie na transporty.' };
    state.resources.energy -= 20;
    const moved = Math.floor(planet.population * 0.7);
    planet.population = Math.max(1, planet.population - moved);
    culling.evacuated = true; culling.evacuatedPop = moved;
    c.atlantis.evacuatedTotal += moved;
    state.morale = clamp(state.morale - 3, 10, 100);
    const text = 'Evakuace planety ' + planet.name + ': ' + moved + ' tis. obyvatel je v bezpečí, ' +
      'produkce a morálka dočasně klesají, lidé se po sklizni vrátí.';
    pushMissionHistory(state, { type:'campaign', title:'Evakuace – ' + planet.name, text, planetId, won:true });
    return { ok:true, moved, text };
  }
  function scheduleCulling(state, rng, events) {
    const c = ensureCampaign(state);
    const targets = playerPlanets(state);
    if (!targets.length) return null;
    const pegasus = targets.filter(p => p.galaxy === 'Pegasus');
    const pool = pegasus.length && rng() < 0.7 ? pegasus : targets;
    const planet = pool[Math.floor(rng() * pool.length) % pool.length];
    const wraith = factionOf(state, 'wraith');
    const basePower = 500 + (wraith ? wraith.power * 0.5 : 200) + c.atlantis.cullingsSurvived * 60;
    const power = Math.round(basePower * (0.8 + rng() * 0.5) * num(c.atlantis.nextCullWeak, 1));
    c.atlantis.nextCullWeak = 1;
    const quote = travelQuote(state, planetCoords(state, 'sateda'), planetCoords(state, planet.id),
      { raceId:'wraith' });
    const travelSec = Math.max(1800, quote.travelSec);
    const culling = { id:c.seq++, planetId:planet.id, power,
      remainingSec:travelSec, totalSec:travelSec, evacuated:false, evacuatedPop:0 };
    c.atlantis.cullings.push(culling);
    const text = '⚠ Sklizeň Wraithů: úlové lodě (síla ~' + power + ') míří na planetu ' + planet.name +
      ', přílet za ' + Math.ceil(travelSec / 60) + ' min. Tvá obrana: ' + defensePower(state, planet) +
      '. Evakuuj obyvatelstvo, nebo posil obranu' + (planet.id === 'atlantis' ? ' štítem a drony' : '') + '.';
    pushMessage(state, 'wraith', 'Varování: sklizeň Wraithů', text, 'warning');
    if (events) events.push(text);
    return culling;
  }
  function resolveCulling(state, culling, rng, events) {
    const c = ensureCampaign(state);
    const planet = state.planets.find(p => p.id === culling.planetId);
    if (!planet || (planet.status !== 'home' && planet.status !== 'owned')) return;
    const defense = defensePower(state, planet);
    let text, won;
    if (defense >= culling.power) {
      won = true;
      c.atlantis.cullingsSurvived++;
      state.techFragments += 3;
      state.morale = clamp(state.morale + 4, 10, 100);
      if (planet.id === 'atlantis') {
        const droneLoss = Math.min(c.atlantis.drones, Math.round(culling.power / 60));
        const shieldLoss = Math.min(c.atlantis.shield, Math.round(culling.power / 80));
        c.atlantis.drones -= droneLoss; c.atlantis.shield -= shieldLoss;
        text = 'Sklizeň odražena: štít a drony Atlantis zahnaly Wraithy (obrana ' + defense +
          ' vs. ' + culling.power + '). Ztráty: ' + droneLoss + ' dronů, štít −' + shieldLoss +
          ' %. Kořist 3 fragmenty.';
      } else {
        text = 'Sklizeň na planetě ' + planet.name + ' odražena (obrana ' + defense + ' vs. ' +
          culling.power + '). Kořist 3 fragmenty.';
      }
    } else {
      won = false;
      const ratio = clamp((culling.power - defense) / Math.max(1, culling.power), 0.1, 0.6);
      const popLoss = Math.max(1, Math.round(planet.population * ratio * (culling.evacuated ? 0.25 : 1)));
      planet.population = Math.max(1, planet.population - popLoss);
      const stolen = Math.min(Math.floor(state.resources.naquadah), Math.round(200 * ratio * 2));
      state.resources.naquadah -= stolen;
      state.morale = clamp(state.morale - (culling.evacuated ? 3 : 8), 10, 100);
      const wraith = factionOf(state, 'wraith');
      if (wraith) wraith.power += 60;
      text = 'Wraithové sklidili planetu ' + planet.name + ' (obrana ' + defense + ' vs. ' + culling.power +
        '): −' + popLoss + ' tis. obyvatel' + (culling.evacuated ? ' (evakuace většinu zachránila)' : '') +
        ', ukradeno ' + stolen + ' Naq. Planeta zůstává tvoje.';
      if (planet.id === 'atlantis') {
        c.atlantis.shield = Math.max(0, c.atlantis.shield - Math.round(30 + ratio * 60));
        if (c.atlantis.shield <= 0) {
          /* Štít padl: město je poškozené, ale ne ztracené – žádný soft-lock. */
          c.atlantis.shield = 10;
          if (c.atlantis.zpm > 0) { c.atlantis.zpm--; c.atlantis.zpmCharge = c.atlantis.zpm > 0 ? 50 : 0; }
          if (planet.buildings.researchLab > 1) planet.buildings.researchLab--;
          text += ' Štít Atlantis padl a město je poškozené (laboratoř −1, ZPM spotřebováno), ' +
            'nouzový štít drží na 10 %. Město nepadlo – oprav štít a sežeň další ZPM z expedic.';
        } else {
          text += ' Štít Atlantis klesl na ' + Math.round(c.atlantis.shield) + ' %.';
        }
      }
    }
    if (culling.evacuatedPop > 0) {
      planet.population += culling.evacuatedPop;
      text += ' Evakuovaní obyvatelé se vrátili domů.';
    }
    pushMessage(state, 'wraith', won ? 'Sklizeň odražena' : 'Sklizeň Wraithů', text, won ? 'event' : 'warning');
    pushMissionHistory(state, { type:'campaign', title:(won ? 'Sklizeň odražena – ' : 'Sklizeň – ') + planet.name,
      text, planetId:planet.id, won });
    events.push(text);
  }
  function studyArtifact(state) {
    const c = ensureCampaign(state);
    if (!c.atlantis.unlocked) return { ok:false, reason:'Artefakty Antiků pochopíš až po získání Atlantis (etapa I).' };
    if (c.ascension.artifacts < 1)
      return { ok:false, reason:'Nemáš žádný artefakt. Získáš je z expedic, projektů a Destiny.' };
    c.ascension.artifacts--;
    const gained = gainKnowledge(state, 8);
    gainHeroXp(state, ['engineer','explorer'], 20);
    return { ok:true, knowledge:c.ascension.knowledge, gained,
      text:'Artefakt prostudován: poznání Antiků ' + Math.round(c.ascension.knowledge) + ' %.' };
  }
  function oriFaithTotal(state) {
    const c = ensureCampaign(state);
    return Object.keys(c.ascension.faith).reduce((s,k) => s + num(c.ascension.faith[k]), 0);
  }
  function spawnPrior(state, rng, events) {
    const c = ensureCampaign(state);
    const pool = state.planets.filter(p =>
      (p.status === 'owned' || p.status === 'neutral') &&
      !c.ascension.priors.some(pr => pr.planetId === p.id));
    if (!pool.length) return null;
    const planet = pool[Math.floor(rng() * pool.length) % pool.length];
    c.ascension.priors.push({ id:c.seq++, planetId:planet.id });
    c.ascension.faith[planet.id] = Math.max(num(c.ascension.faith[planet.id]), 15);
    const text = '⚠ Převor Ori dorazil na planetu ' + planet.name + ' a šíří víru (' +
      Math.round(c.ascension.faith[planet.id]) + ' %). Při 100 % se planeta přidá k Ori. ' +
      'Zasáhni v Kampani – týmem, diplomacií, nebo silou.';
    pushMessage(state, 'ori', 'Převor Ori', text, 'warning');
    if (events) events.push(text);
    return planet;
  }
  function intervenePrior(state, planetId, mode, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const c = ensureCampaign(state);
    const planet = state.planets.find(p => p.id === planetId);
    const prior = c.ascension.priors.find(pr => pr.planetId === planetId);
    if (!planet || !prior) return { ok:false, reason:'Na této planetě žádný převor Ori není.' };
    const faith = num(c.ascension.faith[planetId]);
    let power, costText;
    if (mode === 'diplomacy') {
      if (state.resources.naquadah < 300) return { ok:false, reason:'Diplomatická mise vyžaduje 300 Naq.' };
      state.resources.naquadah -= 300;
      power = 250 + heroBonuses(state).diplomacy * 400 + c.ascension.knowledge * 3;
      costText = 'diplomacie';
    } else if (mode === 'force') {
      const fleetDef = state.fleets.reduce((s,f) => s + fleetPower(state, f), 0);
      if (fleetDef < 100) return { ok:false, reason:'Silový zásah vyžaduje flotily o síle aspoň 100 (máš ' + fleetDef + ').' };
      power = fleetDef;
      costText = 'síla flotil';
    } else {
      mode = 'team';
      if (state.resources.energy < 30) return { ok:false, reason:'Zásah týmu vyžaduje 30 energie.' };
      state.resources.energy -= 30;
      power = 150 + unitsPower(state, state.reserveUnits, true) +
        activeHeroes(state).reduce((s,h) => s + h.level * 25, 0) + c.ascension.knowledge * 2;
      costText = 'tým a hrdinové';
    }
    const chance = clamp(0.35 + power / (power + 200 + faith * 6), 0.2, 0.95);
    const success = rng() < chance;
    let text;
    if (success) {
      c.ascension.priors = c.ascension.priors.filter(pr => pr !== prior);
      c.ascension.faith[planetId] = Math.max(0, faith - (mode === 'force' ? 60 : 40));
      gainKnowledge(state, mode === 'diplomacy' ? 4 : 2);
      if (mode === 'force') {
        state.morale = clamp(state.morale - 4, 10, 100);
        const ori = factionOf(state, 'ori');
        if (ori) setDiplomacy(state, ori, 'war', -25);
      }
      gainHeroXp(state, ['commander','diplomat'], 20);
      text = 'Převor Ori na planetě ' + planet.name + ' zastaven (' + costText + ', šance ' +
        Math.round(chance * 100) + ' %). Víra klesla na ' + Math.round(c.ascension.faith[planetId]) + ' %.';
    } else {
      c.ascension.faith[planetId] = clamp(faith + 10, 0, 100);
      state.morale = clamp(state.morale - 3, 10, 100);
      if (mode === 'team') {
        const losses = applyLosses(state.reserveUnits, 0.15, true);
        text = 'Zásah proti převorovi na planetě ' + planet.name + ' selhal (šance ' +
          Math.round(chance * 100) + ' %). Tým ztratil ' + unitsCount(losses) +
          ' jednotek a víra vzrostla na ' + Math.round(c.ascension.faith[planetId]) + ' %. Zkus diplomacii, silnější flotilu, nebo vyšší poznání.';
      } else {
        text = 'Zásah proti převorovi na planetě ' + planet.name + ' selhal (šance ' +
          Math.round(chance * 100) + ' %). Víra vzrostla na ' + Math.round(c.ascension.faith[planetId]) + ' %.';
      }
    }
    pushMissionHistory(state, { type:'campaign', title:'Převor Ori – ' + planet.name, text,
      planetId, won:success });
    pushMessage(state, 'ori', success ? 'Převor zastaven' : 'Převor odolal', text, success ? 'event' : 'warning');
    return { ok:true, success, chance, faith:c.ascension.faith[planetId], text };
  }
  function confrontOri(state, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const c = ensureCampaign(state);
    if (!c.ascension.ascended)
      return { ok:false, reason:'Přímý střet s Ori (Sangraal) vyžaduje povznesení – poznání 100 % (máš ' +
        Math.round(c.ascension.knowledge) + ' %).' };
    if (c.ascension.artifacts < 2)
      return { ok:false, reason:'Sangraal vyžaduje 2 artefakty Antiků (máš ' + c.ascension.artifacts + ').' };
    if (c.ascension.confrontCooldownSec > 0)
      return { ok:false, reason:'Sangraal se nabíjí, další střet za ' +
        Math.ceil(c.ascension.confrontCooldownSec / 60) + ' min.' };
    c.ascension.artifacts -= 2;
    c.ascension.confrontCooldownSec = 3600;
    const ori = factionOf(state, 'ori');
    const oriPower = (ori ? ori.power : 400) + oriFaithTotal(state) * 4;
    const power = playerPower(state) + c.ascension.knowledge * 8 + atlantisDefenseBonus(state);
    const success = power * (0.85 + rng() * 0.3) >= oriPower;
    let text;
    if (success) {
      c.ascension.oriDefeated++;
      Object.keys(c.ascension.faith).forEach(k => { c.ascension.faith[k] = Math.max(0, c.ascension.faith[k] - 50); });
      c.ascension.priors = [];
      if (ori) ori.power = Math.max(50, Math.round(ori.power * 0.5));
      state.morale = clamp(state.morale + 8, 10, 100);
      text = 'Sangraal účinkuje: Ori byli zasaženi na své úrovni (síla ' + Math.round(power) +
        ' vs. ' + Math.round(oriPower) + '). Víra na planetách klesla o 50 %, převorové zmizeli a moc Ori je poloviční.';
    } else {
      state.morale = clamp(state.morale - 6, 10, 100);
      text = 'Střet s Ori nevyšel (síla ' + Math.round(power) + ' vs. ' + Math.round(oriPower) +
        '). Artefakty jsou pryč, ale povznesení ti zůstává – posil impérium a zkus to znovu.';
    }
    pushMessage(state, 'ori', success ? 'Ori poraženi' : 'Střet s Ori', text, success ? 'event' : 'warning');
    pushMissionHistory(state, { type:'campaign', title:'Sangraal – střet s Ori', text, won:success });
    return { ok:true, success, text };
  }
  function destinyRequirements(state) {
    const c = ensureCampaign(state);
    const missing = [];
    if (!c.atlantis.unlocked) missing.push('nejdřív etapa I (Atlantis)');
    if (c.ascension.knowledge < CAMPAIGN.knowledgeForDestiny)
      missing.push('poznání Antiků ' + CAMPAIGN.knowledgeForDestiny + ' % (máš ' +
        Math.round(c.ascension.knowledge) + ' %)');
    return { ok:!missing.length, missing };
  }
  function buildIcarus(state) {
    const c = ensureCampaign(state);
    if (c.destiny.icarusBuilt) return { ok:false, reason:'Základna Icarus už stojí.' };
    if (c.destiny.icarusBuild) return { ok:false, reason:'Základna Icarus se už staví.' };
    const req = destinyRequirements(state);
    if (!req.ok) return { ok:false, reason:'Icarus vyžaduje: ' + req.missing.join(', ') + '.' };
    if (state.resources.naquadah < CAMPAIGN.icarusCost.naquadah ||
        state.resources.trinium < CAMPAIGN.icarusCost.trinium ||
        state.techFragments < CAMPAIGN.icarusCost.fragments)
      return { ok:false, reason:'Stavba Icaru vyžaduje ' + CAMPAIGN.icarusCost.naquadah + ' Naq, ' +
        CAMPAIGN.icarusCost.trinium + ' Tri a ' + CAMPAIGN.icarusCost.fragments + ' fragmentů.' };
    state.resources.naquadah -= CAMPAIGN.icarusCost.naquadah;
    state.resources.trinium -= CAMPAIGN.icarusCost.trinium;
    state.techFragments -= CAMPAIGN.icarusCost.fragments;
    c.destiny.icarusBuild = { remainingSec:CAMPAIGN.icarusBuildSec, totalSec:CAMPAIGN.icarusBuildSec };
    return { ok:true, buildSec:CAMPAIGN.icarusBuildSec, cost:CAMPAIGN.icarusCost };
  }
  function chargeIcarus(state, amount) {
    const c = ensureCampaign(state);
    amount = Math.floor(num(amount));
    if (!c.destiny.icarusBuilt) return { ok:false, reason:'Nejdřív postav základnu Icarus.' };
    if (c.destiny.dialed) return { ok:false, reason:'Devátý chevron už byl vytočen, Destiny letí.' };
    if (amount < 10) return { ok:false, reason:'Přidej aspoň 10 energie.' };
    amount = Math.min(amount, CAMPAIGN.icarusChargeMax - c.destiny.icarusCharge);
    if (amount < 1) return { ok:false, reason:'Icarus je nabitý na maximum (' + CAMPAIGN.icarusChargeMax + ').' };
    if (state.resources.energy < amount)
      return { ok:false, reason:'Nemáš tolik energie (máš ' + Math.floor(state.resources.energy) + ').' };
    state.resources.energy -= amount;
    c.destiny.icarusCharge += amount;
    return { ok:true, charge:c.destiny.icarusCharge };
  }
  function dialNinthChevron(state) {
    const c = ensureCampaign(state);
    if (c.destiny.dialed) return { ok:false, reason:'Devátý chevron už byl vytočen, Destiny letí.' };
    if (!c.destiny.icarusBuilt) return { ok:false, reason:'Nejdřív postav základnu Icarus.' };
    const req = destinyRequirements(state);
    if (!req.ok) return { ok:false, reason:'Devátý chevron vyžaduje: ' + req.missing.join(', ') + '.' };
    if (c.destiny.icarusCharge < CAMPAIGN.icarusChargeNeeded)
      return { ok:false, reason:'Icarus potřebuje náboj ' + CAMPAIGN.icarusChargeNeeded +
        ' (máš ' + c.destiny.icarusCharge + '). Nabij ho energií.' };
    if (c.atlantis.zpm < 1)
      return { ok:false, reason:'Devátý chevron spotřebuje 1 ZPM. Další získáš z expedic a projektu ZPM stabilizace.' };
    c.atlantis.zpm--; c.atlantis.zpmCharge = c.atlantis.zpm > 0 ? 50 : 0;
    c.destiny.icarusCharge = 0;
    c.destiny.dialed = true;
    c.destiny.crew = 80; c.destiny.water = 70; c.destiny.air = 70; c.destiny.energy = 70;
    c.destiny.jumps = 0; c.destiny.signal = 0; c.destiny.jumpTimerSec = CAMPAIGN.destinyJumpSec;
    const text = 'Devátý chevron zapadl. Posádka 80 lidí prošla na Destiny, loď Antiků na cestě mezi ' +
      'galaxiemi. Udržuj vodu, vzduch a energii a sleduj signál z počátku vesmíru (0 %).';
    pushMessage(state, null, 'Destiny', text, 'event');
    pushMissionHistory(state, { type:'campaign', title:'Devátý chevron – Destiny', text, won:true });
    return { ok:true, text };
  }
  function resupplyDestiny(state, amount) {
    const c = ensureCampaign(state);
    amount = Math.floor(num(amount));
    if (!c.destiny.dialed) return { ok:false, reason:'Destiny ještě neletí – vytoč devátý chevron.' };
    if (amount < 1) return { ok:false, reason:'Zadej aspoň 1 balíček zásob.' };
    const cost = { naquadah:100 * amount, trinium:50 * amount, energy:10 * amount };
    if (state.resources.naquadah < cost.naquadah || state.resources.trinium < cost.trinium ||
        state.resources.energy < cost.energy)
      return { ok:false, reason:'Zásobování Destiny (' + amount + '×) vyžaduje ' + cost.naquadah +
        ' Naq, ' + cost.trinium + ' Tri a ' + cost.energy + ' energie.' };
    state.resources.naquadah -= cost.naquadah;
    state.resources.trinium -= cost.trinium;
    state.resources.energy -= cost.energy;
    c.destiny.water = clamp(c.destiny.water + 12 * amount, 0, 100);
    c.destiny.air = clamp(c.destiny.air + 10 * amount, 0, 100);
    c.destiny.energy = clamp(c.destiny.energy + 10 * amount, 0, 100);
    return { ok:true, cost, water:c.destiny.water, air:c.destiny.air, energy:c.destiny.energy };
  }
  function campaignChoiceDef(id) { return CAMPAIGN_CHOICES.find(x => x.id === id) || null; }
  function makeCampaignChoice(state, kind, rng) {
    const pool = CAMPAIGN_CHOICES.filter(x => x.kind === kind);
    const def = pool[Math.floor(rng() * pool.length) % pool.length];
    const c = ensureCampaign(state);
    c.pendingChoice = { id:def.id, kind:def.kind };
    const text = def.title + ': ' + def.text + ' Rozhodni v Kampani.';
    pushMessage(state, null, 'Rozhodnutí – ' + def.title, text, 'event');
    return def;
  }
  function chooseCampaignOption(state, choiceId, optionId) {
    const c = ensureCampaign(state);
    if (!c.pendingChoice || c.pendingChoice.id !== choiceId)
      return { ok:false, reason:'Tato volba už není aktuální.' };
    const def = campaignChoiceDef(choiceId);
    const opt = def && def.options.find(o => o.id === optionId);
    if (!def || !opt) return { ok:false, reason:'Neznámá volba.' };
    let text = def.title + ' – ' + opt.label + '. ';
    if (choiceId === 'refugees' && optionId === 'accept') {
      state.resources.naquadah = Math.max(0, state.resources.naquadah - 300);
      state.morale = clamp(state.morale + 6, 10, 100); gainKnowledge(state, 4);
      text += 'Uprchlíci našli domov, morálka i poznání rostou.';
    } else if (choiceId === 'refugees') {
      state.resources.naquadah += 200; state.morale = clamp(state.morale - 6, 10, 100);
      text += 'Zásoby ušetřeny, ale lidé si to pamatují.';
    } else if (choiceId === 'ancientWeapon' && optionId === 'study') {
      gainKnowledge(state, 7); c.ascension.artifacts += 1;
      text += 'Zbraň zůstala v databázi, poznání a artefakt získány.';
    } else if (choiceId === 'ancientWeapon') {
      c.atlantis.drones = Math.min(CAMPAIGN.droneMax, c.atlantis.drones + 40);
      state.morale = clamp(state.morale - 4, 10, 100); gainKnowledge(state, 2);
      text += 'Atlantis má o 40 dronů víc, ale strach z Antiků roste.';
    } else if (choiceId === 'priorVillage' && optionId === 'debate') {
      gainKnowledge(state, 5);
      Object.keys(c.ascension.faith).forEach(k => {
        c.ascension.faith[k] = Math.max(0, c.ascension.faith[k] - 10); });
      text += 'Diplomat přesvědčil osadu, víra Ori klesá.';
    } else if (choiceId === 'priorVillage') {
      Object.keys(c.ascension.faith).forEach(k => {
        c.ascension.faith[k] = Math.max(0, c.ascension.faith[k] - 25); });
      state.morale = clamp(state.morale - 3, 10, 100);
      const ori = factionOf(state, 'ori');
      if (ori) ori.relation = clamp(ori.relation - 15, -100, 100);
      text += 'Převor vyhnán, Ori zuří.';
    } else if (choiceId === 'wraithPrisoner' && optionId === 'deal') {
      c.atlantis.nextCullWeak = 0.5; state.morale = clamp(state.morale - 3, 10, 100);
      text += 'Další sklizeň bude o polovinu slabší.';
    } else if (choiceId === 'wraithPrisoner') {
      state.morale = clamp(state.morale + 3, 10, 100); gainKnowledge(state, 3);
      text += 'Dohoda odmítnuta, morálka i poznání rostou.';
    } else if (choiceId === 'destinyDerelict' && optionId === 'explore') {
      c.ascension.artifacts += 1; c.destiny.signal = clamp(c.destiny.signal + 6, 0, 100);
      c.destiny.energy = clamp(c.destiny.energy - 15, 0, 100);
      text += 'Ve vraku byl artefakt a část signálu.';
    } else if (choiceId === 'destinyDerelict') {
      c.destiny.water = clamp(c.destiny.water + 5, 0, 100);
      c.destiny.air = clamp(c.destiny.air + 5, 0, 100);
      text += 'Posádka si odpočinula a opravila recyklaci.';
    } else if (choiceId === 'destinyRation' && optionId === 'ration') {
      c.destiny.water = clamp(c.destiny.water + 15, 0, 100);
      c.destiny.air = clamp(c.destiny.air + 10, 0, 100);
      state.morale = clamp(state.morale - 3, 10, 100);
      text += 'Příděly drží zásoby, nálada klesá.';
    } else if (choiceId === 'destinyRation') {
      state.morale = clamp(state.morale + 4, 10, 100);
      c.destiny.water = clamp(c.destiny.water - 10, 0, 100);
      text += 'Posádka je v klidu, vody ubývá.';
    } else if (choiceId === 'destinySignal' && optionId === 'analyze') {
      c.destiny.signal = clamp(c.destiny.signal + 10, 0, 100);
      c.destiny.energy = clamp(c.destiny.energy - 20, 0, 100);
      text += 'Vzor signálu je jasnější.';
      checkDestinyVictory(state, null);
    } else if (choiceId === 'destinySignal') {
      c.destiny.energy = clamp(c.destiny.energy + 15, 0, 100);
      text += 'Energie ušetřena na další skok.';
    }
    c.pendingChoice = null;
    c.choiceTimerSec = 1800;
    pushMissionHistory(state, { type:'campaign', title:'Rozhodnutí – ' + def.title, text, won:true });
    pushMessage(state, null, 'Rozhodnutí – ' + def.title, text, 'event');
    return { ok:true, text };
  }
  function checkDestinyVictory(state, events) {
    const c = ensureCampaign(state);
    if (!c.destiny.dialed || c.destiny.won || c.destiny.signal < 100) return false;
    c.destiny.won = true;
    state.morale = clamp(state.morale + 10, 10, 100);
    const text = 'Signál z počátku vesmíru rozluštěn. Posádka Destiny našla vzor ukrytý v kosmickém ' +
      'pozadí – důkaz, že vesmír má smysl a tvé impérium ho poznalo. VÍTĚZSTVÍ kampaně! ' +
      'Trvale produkce +5 %. Hra pokračuje dál, Destiny skáče mezi galaxiemi a nosí fragmenty a artefakty.';
    pushMessage(state, null, 'Vítězství – Destiny', text, 'event');
    pushMissionHistory(state, { type:'campaign', title:'Vítězství – signál Destiny', text, won:true });
    if (events) events.push(text);
    return true;
  }
  function processCampaign(state, elapsedSec, rng, events) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const c = ensureCampaign(state);
    const atlantis = atlantisPlanet(state);
    if (!c.atlantis.unlocked && !c.atlantis.expedition && atlantis && atlantis.status === 'owned')
      unlockAtlantis(state, events);
    let left = elapsedSec;
    let guard = 0;
    /* Události kampaně se zpracují po krocích podle nejbližšího časovače,
       aby offline doběhnutí nic neduplikovalo ani nepřeskočilo. */
    while (left > 0 && guard++ < 200) {
      const timers = [];
      if (c.atlantis.expedition) timers.push(c.atlantis.expedition.remainingSec);
      c.atlantis.cullings.forEach(x => timers.push(x.remainingSec));
      if (c.atlantis.unlocked && c.atlantis.wraithAwake && !c.atlantis.cullings.length)
        timers.push(Math.max(1, c.atlantis.cullTimerSec));
      if (c.atlantis.unlocked && c.ascension.priors.length < 2)
        timers.push(Math.max(1, c.ascension.priorTimerSec));
      if (c.destiny.icarusBuild) timers.push(c.destiny.icarusBuild.remainingSec);
      if (c.destiny.dialed) timers.push(Math.max(1, c.destiny.jumpTimerSec));
      if ((c.atlantis.unlocked || c.destiny.dialed) && !c.pendingChoice)
        timers.push(Math.max(1, c.choiceTimerSec));
      if (!timers.length) {
        /* Jen průběžné změny bez časovačů. */
        applyCampaignDrift(state, left, events);
        break;
      }
      const step = Math.min(left, Math.max(0, Math.min.apply(null, timers)));
      applyCampaignDrift(state, step, events);
      left -= step;
      let fired = false;
      if (c.atlantis.expedition) {
        c.atlantis.expedition.remainingSec -= step;
        if (c.atlantis.expedition.remainingSec <= 0) { unlockAtlantis(state, events); fired = true; }
      }
      if (c.atlantis.cullings.length) {
        c.atlantis.cullings.forEach(x => { x.remainingSec -= step; });
        const arrived = c.atlantis.cullings.filter(x => x.remainingSec <= 0);
        if (arrived.length) {
          c.atlantis.cullings = c.atlantis.cullings.filter(x => x.remainingSec > 0);
          arrived.forEach(x => resolveCulling(state, x, rng, events));
          c.atlantis.cullTimerSec = 7200 + Math.floor(rng() * 7200);
          fired = true;
        }
      } else if (c.atlantis.unlocked && c.atlantis.wraithAwake) {
        c.atlantis.cullTimerSec -= step;
        if (c.atlantis.cullTimerSec <= 0) { scheduleCulling(state, rng, events); fired = true; }
      }
      if (c.atlantis.unlocked) {
        if (c.ascension.priors.length < 2) {
          c.ascension.priorTimerSec -= step;
          if (c.ascension.priorTimerSec <= 0) {
            spawnPrior(state, rng, events);
            c.ascension.priorTimerSec = 5400 + Math.floor(rng() * 5400);
            fired = true;
          }
        }
        c.ascension.confrontCooldownSec = Math.max(0, c.ascension.confrontCooldownSec - step);
      }
      if (c.destiny.icarusBuild) {
        c.destiny.icarusBuild.remainingSec -= step;
        if (c.destiny.icarusBuild.remainingSec <= 0) {
          c.destiny.icarusBuild = null; c.destiny.icarusBuilt = true;
          const text = 'Základna Icarus dostavěna. Nabij ji energií (' + CAMPAIGN.icarusChargeNeeded +
            ') a připrav 1 ZPM, pak vytoč devátý chevron.';
          pushMessage(state, null, 'Icarus hotov', text, 'event');
          events.push(text); fired = true;
        }
      }
      if (c.destiny.dialed) {
        c.destiny.jumpTimerSec -= step;
        if (c.destiny.jumpTimerSec <= 0) {
          c.destiny.jumpTimerSec = CAMPAIGN.destinyJumpSec;
          c.destiny.jumps++;
          const gain = 7 + Math.floor(rng() * 6);
          c.destiny.signal = clamp(c.destiny.signal + gain, 0, 100);
          c.destiny.energy = clamp(c.destiny.energy - 8, 0, 100);
          let text = 'Destiny skočila do další galaxie (skok č. ' + c.destiny.jumps +
            '). Signál z počátku vesmíru: ' + Math.round(c.destiny.signal) + ' %.';
          if (c.destiny.won) {
            state.techFragments += 2;
            if (rng() < 0.4) { c.ascension.artifacts += 1; text += ' Posádka našla artefakt a 2 fragmenty.'; }
            else text += ' Posádka poslala 2 fragmenty.';
          } else if (rng() < 0.35) {
            state.techFragments += 1; text += ' Cestou našla fragment technologie.';
          }
          pushMissionHistory(state, { type:'campaign', title:'Destiny – skok ' + c.destiny.jumps, text, won:true });
          events.push(text);
          checkDestinyVictory(state, events);
          fired = true;
        }
      }
      if ((c.atlantis.unlocked || c.destiny.dialed) && !c.pendingChoice) {
        c.choiceTimerSec -= step;
        if (c.choiceTimerSec <= 0) {
          const kind = c.destiny.dialed && rng() < 0.5 ? 'destiny' : 'ascension';
          const def = makeCampaignChoice(state, kind, rng);
          events.push('Rozhodnutí čeká: ' + def.title + ' (Kampaň).');
          fired = true;
        }
      }
      if (!fired && step <= 0) break;
      if (step <= 0 && !fired) break;
    }
    processReplicators(state, elapsedSec, rng, events);
  }
  function applyCampaignDrift(state, sec, events) {
    if (sec <= 0) return;
    const c = ensureCampaign(state);
    const hours = sec / 3600;
    if (c.atlantis.unlocked) {
      /* Štít se dobíjí ze ZPM, bez ZPM pomalu slábne, ale nikdy město neztratíš. */
      if (c.atlantis.zpm > 0 && c.atlantis.zpmCharge > 0 && c.atlantis.shield < 100) {
        const regen = Math.min(100 - c.atlantis.shield, 5 * hours, c.atlantis.zpmCharge);
        c.atlantis.shield += regen;
        c.atlantis.zpmCharge -= regen;
        if (c.atlantis.zpmCharge <= 0) {
          c.atlantis.zpm--;
          c.atlantis.zpmCharge = c.atlantis.zpm > 0 ? 100 : 0;
          const text = c.atlantis.zpm > 0
            ? 'Jedno ZPM Atlantis se vybilo, přepnuto na další (zbývá ' + c.atlantis.zpm + ').'
            : 'Poslední ZPM Atlantis se vybilo. Štít bude slábnout – sežeň další ZPM z expedic nebo projektu ZPM stabilizace.';
          pushMessage(state, null, 'ZPM Atlantis', text, 'warning');
          events.push(text);
        }
      } else if (c.atlantis.zpm < 1) {
        c.atlantis.shield = Math.max(0, c.atlantis.shield - 2 * hours);
      }
      /* Víra Ori roste tam, kde je převor, jinde pomalu klesá. */
      const priorPlanets = c.ascension.priors.map(pr => pr.planetId);
      Object.keys(c.ascension.faith).forEach(planetId => {
        if (priorPlanets.includes(planetId))
          c.ascension.faith[planetId] = clamp(c.ascension.faith[planetId] + 6 * hours, 0, 100);
        else
          c.ascension.faith[planetId] = Math.max(0, c.ascension.faith[planetId] - 2 * hours);
      });
      /* Planeta s vírou 100 % se přidá k Ori (domovská nikdy – žádný soft-lock). */
      Object.keys(c.ascension.faith).forEach(planetId => {
        if (c.ascension.faith[planetId] < 100) return;
        const planet = state.planets.find(p => p.id === planetId);
        if (!planet) { delete c.ascension.faith[planetId]; return; }
        if (planet.status === 'home') {
          c.ascension.faith[planetId] = 95;
          state.morale = clamp(state.morale - 2, 10, 100);
          return;
        }
        if (planet.status === 'owned' || planet.status === 'neutral') {
          const wasPlayer = planet.status === 'owned';
          planet.status = 'ai'; planet.ownerRaceId = 'ori'; planet.scouted = false;
          planet.defensePower = Math.max(planet.defensePower, 300);
          c.ascension.priors = c.ascension.priors.filter(pr => pr.planetId !== planetId);
          c.ascension.faith[planetId] = 60;
          c.ascension.convertedPlanets++;
          const ori = factionOf(state, 'ori');
          if (ori) { ori.power += 150; if (wasPlayer) setDiplomacy(state, ori, 'war', -20); }
          if (wasPlayer) state.morale = clamp(state.morale - 8, 10, 100);
          const text = 'Planeta ' + planet.name + ' se přidala k Ori. Víra dosáhla 100 % a převor ' +
            'získal celý svět pro své bohy. Moc Ori roste' +
            (wasPlayer ? ' a planeta už není tvoje – můžeš ji dobýt zpět.' : '.');
          pushMessage(state, 'ori', 'Planeta padla k Ori', text, 'warning');
          pushMissionHistory(state, { type:'campaign', title:'Ori získali ' + planet.name, text,
            planetId, won:false });
          events.push(text);
        }
      });
    }
    if (c.destiny.dialed) {
      c.destiny.water = clamp(c.destiny.water - 1.2 * hours, 0, 100);
      c.destiny.air = clamp(c.destiny.air - 1.0 * hours, 0, 100);
      c.destiny.energy = clamp(c.destiny.energy - 1.5 * hours, 0, 100);
      const critical = Math.min(c.destiny.water, c.destiny.air, c.destiny.energy);
      if (critical <= 0 && c.destiny.crew > 20) {
        const loss = Math.min(c.destiny.crew - 20, Math.ceil(hours * 2));
        if (loss > 0) {
          c.destiny.crew -= loss;
          const text = 'Na Destiny docházejí zásoby (voda ' + Math.round(c.destiny.water) +
            ' %, vzduch ' + Math.round(c.destiny.air) + ' %, energie ' + Math.round(c.destiny.energy) +
            ' %). Posádka klesla na ' + c.destiny.crew + ' – pošli zásoby z Kampaně.';
          pushMessage(state, null, 'Destiny v nouzi', text, 'warning');
          events.push(text);
        }
      }
    }
  }
  /* ---------- v36 A: Replikátoři + zbraň Dakary ---------- */
  const REPLICATOR = { firstDelaySec:3600, nextWaveSec:86400, spreadSec:7200,
    dakaraEnergy:150, dakaraEnergyOwned:75 };
  function defaultReplicators() {
    return { wave:0, active:false, infection:{}, incoming:null,
      timerSec:REPLICATOR.firstDelaySec, spreadTimerSec:REPLICATOR.spreadSec,
      parts:0, wavesCleared:0, planetsOccupied:0, allies:[] };
  }
  function replicatorPartsNeeded(state) {
    return 2 + Math.max(1, ensureCampaign(state).replicators.wave);
  }
  function infectionOf(state, planetId) {
    const c = state && state.campaign;
    if (!c || !c.replicators || !c.replicators.infection) return 0;
    return clamp(num(c.replicators.infection[planetId]), 0, 100);
  }
  function setInfection(state, planetId, value) {
    const rp = ensureCampaign(state).replicators;
    const planet = state.planets.find(p => p.id === planetId);
    let cap = 100;
    if (planet && planet.status === 'home') cap = 80;
    if (planetId === 'atlantis') cap = 85;
    const v = clamp(num(value), 0, cap);
    if (v <= 0) delete rp.infection[planetId];
    else rp.infection[planetId] = Math.round(v * 10) / 10;
    return v;
  }
  function infectionTotal(state) {
    const rp = ensureCampaign(state).replicators;
    const vals = Object.values(rp.infection);
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
  }
  /* AI spojenci do společné obrany: blok, aliance/obchodní pakt nebo dobré vztahy.
     Replikátoři a rasy ve válce s hráčem se nepřidají. */
  function replicatorAllies(state) {
    const bloc = playerBlocAllies(state);
    return (state.aiFactions || [])
      .filter(f => f.raceId !== 'replicator' && f.raceId !== state.raceId && f.status !== 'war' &&
        (bloc.includes(f.raceId) || f.status === 'alliance' || f.status === 'trade' ||
         f.status === 'nonaggression' || f.relation >= 40))
      .map(f => {
        const def = raceById(f.raceId, state);
        const weight = bloc.includes(f.raceId) || f.status === 'alliance' ? 0.12
          : f.status === 'trade' || f.status === 'nonaggression' ? 0.08 : 0.05;
        return { raceId:f.raceId, name:def ? def.name : f.raceId, relation:f.relation,
          status:f.status, inBloc:bloc.includes(f.raceId),
          contribution:Math.round(num(f.power) * weight) };
      })
      .sort((a, b) => b.contribution - a.contribution);
  }
  function jointDefense(state, planet) {
    if (!planet) return { total:0, own:0, allies:0, allyList:[] };
    const own = (planet.status === 'home' || planet.status === 'owned')
      ? defensePower(state, planet)
      : planet.defensePower + Math.round(num((factionOf(state, planet.ownerRaceId) || {}).power) * 0.3);
    const allyList = replicatorAllies(state);
    const allies = allyList.reduce((s, a) => s + a.contribution, 0);
    const rp = ensureCampaign(state).replicators;
    const fleetBonus = rp.incoming && rp.incoming.planetId === planet.id
      ? num(rp.incoming.allyBonus) : 0;
    return { total:own + allies + fleetBonus, own, allies, fleetBonus, allyList };
  }
  function gainDakaraPart(state, source, events) {
    const c = ensureCampaign(state);
    if (!c.atlantis.unlocked) return false;
    const rp = c.replicators;
    const cap = replicatorPartsNeeded(state) + 2;
    if (rp.parts >= cap) return false;
    rp.parts++;
    const text = 'Díl zbraně Dakary získán (' + source + '): ' + rp.parts + ' / ' +
      replicatorPartsNeeded(state) + '. Po sestavení a nabití energií zbraň vyčistí nákazu Replikátorů.';
    pushMessage(state, null, 'Díl zbraně Dakary', text, 'event');
    pushMissionHistory(state, { type:'campaign', title:'Díl zbraně Dakary', text, won:true });
    if (events) events.push(text);
    return true;
  }
  function replicatorTarget(state, rng) {
    const rp = ensureCampaign(state).replicators;
    const candidates = state.planets.filter(p => p.id !== 'halla' &&
      !(rp.incoming && rp.incoming.planetId === p.id));
    const asgard = candidates.filter(p => p.ownerRaceId === 'asgard');
    const mine = candidates.filter(p => p.status === 'owned' && p.id !== 'atlantis');
    const ai = candidates.filter(p => p.status === 'ai' && p.ownerRaceId !== 'replicator');
    const pool = rp.wave <= 1 && asgard.length ? asgard
      : mine.length && rng() < 0.6 ? mine
      : ai.length ? ai : candidates.filter(p => p.status !== 'home');
    return pool.length ? pool[Math.floor(rng() * pool.length) % pool.length] : null;
  }
  function scheduleReplicatorTarget(state, rng, events) {
    const c = ensureCampaign(state);
    const rp = c.replicators;
    const planet = replicatorTarget(state, rng);
    if (!planet) return null;
    const quote = travelQuote(state, planetCoords(state, 'halla'),
      planetCoords(state, planet.id), { raceId:'replicator' });
    const travelSec = Math.max(3600, quote.travelSec);
    const power = Math.round((600 + rp.wave * 350 + playerPower(state) * 0.12) *
      difficultyDef(state).aggression * (0.85 + rng() * 0.3));
    rp.incoming = { id:c.seq++, planetId:planet.id, power,
      remainingSec:travelSec, totalSec:travelSec, evacuated:false, evacuatedPop:0, allyBonus:0 };
    const joint = jointDefense(state, planet);
    const text = '⚠ Replikátorská loď (síla ~' + power + ') míří na planetu ' + planet.name +
      ' (' + planet.galaxy + '), přílet za ' + Math.ceil(travelSec / 60) +
      ' min. Společná obrana: ' + joint.total + ' (tvá ' + joint.own +
      ' + spojenci ' + joint.allies + '). Pošli flotilu do společné obrany v Kampani' +
      (planet.status === 'owned' ? ', evakuuj obyvatelstvo,' : '') +
      ' nebo sestav zbraň Dakary.';
    pushMessage(state, 'replicator', 'Varování: Replikátoři', text, 'warning');
    pushGalaxyNews(state, 'Replikátoři míří na ' + planet.name, text, 'replicators',
      'replicator', planet.id, true);
    if (events) events.push(text);
    return rp.incoming;
  }
  function startReplicatorWave(state, rng, events) {
    const c = ensureCampaign(state);
    const rp = c.replicators;
    rp.wave++;
    rp.active = true;
    rp.spreadTimerSec = REPLICATOR.spreadSec;
    rp.allies = replicatorAllies(state).map(a => a.raceId);
    if (state.planets.some(p => p.id === 'halla'))
      setInfection(state, 'halla', Math.max(60, infectionOf(state, 'halla')));
    const text = 'Replikátoři se probudili (vlna ' + rp.wave + '): nákaza se šíří z Hally po ' +
      'planetách a galaxiích. Asgardi žádají pomoc. Sestav zbraň Dakary z ' +
      replicatorPartsNeeded(state) + ' dílů (boje, expedice, základny Antiků) a nabij ji ' +
      REPLICATOR.dakaraEnergy + ' energie. Domovská planeta nikdy trvale nepadne.';
    pushMessage(state, 'replicator', 'Replikátoři – vlna ' + rp.wave, text, 'warning');
    pushGalaxyNews(state, 'Replikátoři – vlna ' + rp.wave, text, 'replicators', 'replicator', 'halla', true);
    pushMissionHistory(state, { type:'campaign', title:'Replikátoři – vlna ' + rp.wave, text, won:false });
    if (events) events.push(text);
    scheduleReplicatorTarget(state, rng, events);
    return rp;
  }
  function resolveReplicatorArrival(state, rng, events) {
    const c = ensureCampaign(state);
    const rp = c.replicators;
    const incoming = rp.incoming;
    rp.incoming = null;
    if (!incoming) return;
    const planet = state.planets.find(p => p.id === incoming.planetId);
    if (!planet) return;
    const joint = jointDefense(state, planet);
    let text, won;
    if (joint.total >= incoming.power) {
      won = true;
      setInfection(state, planet.id, infectionOf(state, planet.id) - 30);
      state.techFragments += 3;
      state.morale = clamp(state.morale + 4, 10, 100);
      text = 'Replikátoři odraženi u planety ' + planet.name + ': společná obrana ' + joint.total +
        ' (tvá ' + joint.own + ' + spojenci ' + joint.allies + ') vs. ' + incoming.power +
        '. Nákaza planety klesla na ' + Math.round(infectionOf(state, planet.id)) +
        ' %, kořist 3 fragmenty.';
      gainDakaraPart(state, 'odražení Replikátorů u ' + planet.name, events);
    } else {
      won = false;
      const before = infectionOf(state, planet.id);
      const after = setInfection(state, planet.id, before + 45);
      const popLoss = Math.max(1, Math.round(planet.population * 0.15 *
        (incoming.evacuated ? 0.25 : 1)));
      planet.population = Math.max(1, planet.population - popLoss);
      state.morale = clamp(state.morale - (incoming.evacuated ? 3 : 7), 10, 100);
      text = 'Replikátoři asimilovali část planety ' + planet.name + ' (společná obrana ' +
        joint.total + ' vs. ' + incoming.power + '): nákaza ' + Math.round(before) + ' → ' +
        Math.round(after) + ' %, −' + popLoss + ' tis. obyvatel' +
        (incoming.evacuated ? ' (evakuace většinu zachránila)' : '') +
        '. Produkce nakažené planety klesá, dokud nákazu nevyčistí Dakara.';
      if (after >= 100 && planet.status === 'owned' && planet.id !== 'atlantis') {
        planet.status = 'ai'; planet.ownerRaceId = 'replicator'; planet.scouted = true;
        planet.defensePower = Math.max(planet.defensePower, 400);
        planet.buildQueue = [];
        rp.planetsOccupied++;
        setInfection(state, planet.id, 70);
        text += ' Planeta ' + planet.name + ' je dočasně obsazená Replikátory – po aktivaci ' +
          'Dakary ji můžeš dobýt zpět. Domovská planeta takto nikdy nepadne.';
      } else if (planet.id === 'atlantis') {
        c.atlantis.shield = Math.max(10, c.atlantis.shield - 25);
        text += ' Štít Atlantis klesl na ' + Math.round(c.atlantis.shield) + ' %, město drží.';
      }
    }
    if (incoming.evacuatedPop > 0) {
      planet.population += incoming.evacuatedPop;
      text += ' Evakuovaní obyvatelé se vrátili.';
    }
    pushMessage(state, 'replicator', won ? 'Replikátoři odraženi' : 'Asimilace Replikátorů',
      text, won ? 'event' : 'warning');
    pushGalaxyNews(state, won ? 'Replikátoři odraženi u ' + planet.name
      : 'Asimilace planety ' + planet.name, text, 'replicators', 'replicator', planet.id, false);
    pushMissionHistory(state, { type:'campaign',
      title:(won ? 'Replikátoři odraženi – ' : 'Asimilace – ') + planet.name,
      text, planetId:planet.id, won });
    if (events) events.push(text);
    rp.spreadTimerSec = Math.min(rp.spreadTimerSec, 3600);
  }
  function spreadInfection(state, rng, events) {
    const rp = ensureCampaign(state).replicators;
    const infected = Object.keys(rp.infection).filter(id => rp.infection[id] >= 30);
    if (!infected.length) return;
    const sourceId = infected[Math.floor(rng() * infected.length) % infected.length];
    const source = state.planets.find(p => p.id === sourceId);
    if (!source) return;
    const candidates = state.planets.filter(p => p.id !== sourceId && p.id !== 'halla' &&
      infectionOf(state, p.id) < 30);
    if (!candidates.length) return;
    const sameGalaxy = candidates.filter(p => p.galaxy === source.galaxy);
    const pool = sameGalaxy.length && rng() < 0.75 ? sameGalaxy : candidates;
    const planet = pool[Math.floor(rng() * pool.length) % pool.length];
    setInfection(state, planet.id, infectionOf(state, planet.id) + 15);
    const text = 'Nákaza Replikátorů se rozšířila z planety ' + source.name + ' na planetu ' +
      planet.name + ' (' + planet.galaxy + ', nákaza ' +
      Math.round(infectionOf(state, planet.id)) + ' %). Produkce planety klesá.';
    pushMessage(state, 'replicator', 'Nákaza se šíří', text, 'warning');
    pushGalaxyNews(state, 'Nákaza na planetě ' + planet.name, text, 'replicators',
      'replicator', planet.id, false);
    if (events) events.push(text);
  }
  function processReplicators(state, elapsedSec, rng, events) {
    rng = typeof rng === 'function' ? rng : Math.random;
    const c = ensureCampaign(state);
    const rp = c.replicators;
    if (!state.raceId || elapsedSec <= 0) return;
    if (!rp.active) {
      if (!c.atlantis.unlocked) return;
      rp.timerSec -= elapsedSec;
      if (rp.timerSec <= 0) startReplicatorWave(state, rng, events);
      return;
    }
    /* Offline dopočet po krocích podle časovačů, strop kroků proti duplicitám.
       Nákaza roste nejvýš o 24 % za jeden offline dopočet a obsazení planety
       nastane jen po varování a příletu lodi, nikdy z pouhého růstu. */
    let left = elapsedSec;
    let growthBudget = 24;
    let guard = 0;
    while (left > 0 && guard++ < 24) {
      const timers = [Math.max(1, rp.spreadTimerSec)];
      if (rp.incoming) timers.push(Math.max(1, rp.incoming.remainingSec));
      const step = Math.min(left, Math.min.apply(null, timers));
      const hours = step / 3600;
      const allySlow = 1 - Math.min(0.4, replicatorAllies(state).length * 0.05);
      const growth = Math.min(growthBudget, (2 + rp.wave) * hours * allySlow);
      growthBudget -= growth;
      Object.keys(rp.infection).forEach(id => {
        if (id !== 'halla') setInfection(state, id, infectionOf(state, id) + growth);
      });
      ensureCampaign(state).outposts.bases.forEach(b => {
        b.integrity = clamp(num(b.integrity, 100) - hours * 2, 20, 100);
      });
      left -= step;
      rp.spreadTimerSec -= step;
      let fired = false;
      if (rp.incoming) {
        rp.incoming.remainingSec -= step;
        if (rp.incoming.remainingSec <= 0) { resolveReplicatorArrival(state, rng, events); fired = true; }
      }
      if (rp.spreadTimerSec <= 0) {
        rp.spreadTimerSec = REPLICATOR.spreadSec;
        spreadInfection(state, rng, events);
        if (!rp.incoming) scheduleReplicatorTarget(state, rng, events);
        fired = true;
      }
      if (!fired && step <= 0) break;
    }
  }
  function evacuateReplicatorTarget(state) {
    const rp = ensureCampaign(state).replicators;
    const planet = rp.incoming
      ? state.planets.find(p => p.id === rp.incoming.planetId) : null;
    if (!planet || (planet.status !== 'home' && planet.status !== 'owned'))
      return { ok:false, reason:'Evakuovat lze jen tvou ohroženou planetu.' };
    if (rp.incoming.evacuated) return { ok:false, reason:'Obyvatelstvo už je evakuované.' };
    if (state.resources.energy < 20) return { ok:false, reason:'Evakuace vyžaduje 20 energie.' };
    state.resources.energy -= 20;
    const moved = Math.floor(planet.population * 0.7);
    planet.population = Math.max(1, planet.population - moved);
    rp.incoming.evacuated = true; rp.incoming.evacuatedPop = moved;
    state.morale = clamp(state.morale - 3, 10, 100);
    const text = 'Evakuace planety ' + planet.name + ' před Replikátory: ' + moved +
      ' tis. obyvatel je v bezpečí, po útoku se vrátí.';
    pushMissionHistory(state, { type:'campaign', title:'Evakuace – ' + planet.name,
      text, planetId:planet.id, won:true });
    return { ok:true, moved, text };
  }
  /* Flotila do společné obrany ohrožené planety (i cizí), po příletu přidá obranu. */
  function defendPlanet(state, planetId, fleetId, sourceId) {
    const fleet = state.fleets.find(f => f.id === Number(fleetId));
    const target = state.planets.find(p => p.id === planetId);
    const source = state.planets.find(p => p.id === sourceId &&
        (p.status === 'home' || p.status === 'owned')) || playerPlanets(state)[0];
    if (!fleet || unitsCount(fleet.units) <= 0) return { ok:false, reason:'Flotila nemá žádné jednotky.' };
    if (!target) return { ok:false, reason:'Planeta nebyla nalezena.' };
    if (!source) return { ok:false, reason:'Nemáš žádnou planetu.' };
    if (source.id === target.id)
      return { ok:false, reason:'Flotila už je u cílové planety, její obrana se počítá.' };
    if (!checkMissionCapacity(state)) return { ok:false, reason:'Máš příliš mnoho aktivních misí (max 6).' };
    const quote = missionQuote(state, source.id, target.id, { units:fleet.units, fleetId:fleet.id });
    if (state.resources.naquadah < quote.fuel)
      return { ok:false, reason:'Palivo na společnou obranu: ' + quote.fuel + ' Naquadahu.' };
    state.resources.naquadah -= quote.fuel;
    const units = clone(fleet.units);
    fleet.units = emptyUnits();
    const mission = newMission(state, { type:'defend', sourceId:source.id, targetId:target.id,
      fleetId:fleet.id, units, travelSec:quote.travelSec, fuel:quote.fuel });
    return { ok:true, mission, travelSec:quote.travelSec, fuel:quote.fuel,
      text:'Flotila letí do společné obrany planety ' + target.name + ', přílet za ' +
        Math.ceil(quote.travelSec / 60) + ' min.' };
  }
  function dakaraEnergyCost(state) {
    const dakara = state.planets.find(p => p.id === 'dakara');
    return dakara && (dakara.status === 'home' || dakara.status === 'owned')
      ? REPLICATOR.dakaraEnergyOwned : REPLICATOR.dakaraEnergy;
  }
  function activateDakara(state, events) {
    const c = ensureCampaign(state);
    const rp = c.replicators;
    if (!rp.active) return { ok:false, reason:'Žádná vlna Replikátorů právě neběží.' };
    const needed = replicatorPartsNeeded(state);
    if (rp.parts < needed)
      return { ok:false, reason:'Zbraň Dakary potřebuje ' + needed + ' dílů, máš ' + rp.parts +
        '. Díly padají z bojů s Replikátory, expedic a základen Antiků.' };
    const energy = dakaraEnergyCost(state);
    if (state.resources.energy < energy)
      return { ok:false, reason:'Aktivace Dakary vyžaduje ' + energy + ' energie' +
        (energy === REPLICATOR.dakaraEnergy ? ' (s Dakara planetou jen ' +
          REPLICATOR.dakaraEnergyOwned + ')' : '') + '.' };
    rp.parts -= needed;
    state.resources.energy -= energy;
    const cleared = Object.keys(rp.infection).length;
    rp.infection = {};
    state.planets.forEach(p => {
      if (p.ownerRaceId === 'replicator' && p.id !== 'halla')
        p.defensePower = Math.max(60, Math.round(p.defensePower / 2));
    });
    rp.active = false;
    rp.incoming = null;
    rp.wavesCleared++;
    rp.timerSec = REPLICATOR.nextWaveSec;
    const reward = { naquadah:1500 + rp.wave * 500, trinium:900 + rp.wave * 300, fragments:8 };
    addResourceCapped(state, 'naquadah', reward.naquadah);
    addResourceCapped(state, 'trinium', reward.trinium);
    state.techFragments += reward.fragments;
    c.ascension.artifacts += 1;
    state.morale = clamp(state.morale + 10, 10, 100);
    replicatorAllies(state).forEach(a => {
      const f = factionOf(state, a.raceId);
      if (f) f.relation = clamp(f.relation + 10, -100, 100);
    });
    const text = 'Zbraň Dakary aktivována: vlna Replikátorů č. ' + rp.wave +
      ' je zničena, nákaza vyčištěna na ' + cleared + ' planetách. Odměna ' + reward.naquadah +
      ' Naq, ' + reward.trinium + ' Tri, ' + reward.fragments +
      ' fragmentů a artefakt. Obsazené planety můžeš dobýt zpět. Další vlna přijde později, silnější.';
    pushMessage(state, null, 'Zbraň Dakary', text, 'event');
    pushGalaxyNews(state, 'Zbraň Dakary zničila Replikátory', text, 'replicators', null, 'dakara', false);
    pushMissionHistory(state, { type:'campaign', title:'Zbraň Dakary – vlna ' + rp.wave,
      text, planetId:'dakara', won:true });
    if (events) events.push(text);
    return { ok:true, reward, cleared, text };
  }
  function replicatorStatus(state) {
    const c = ensureCampaign(state);
    const rp = c.replicators;
    const infected = Object.keys(rp.infection)
      .map(id => ({ planetId:id, infection:Math.round(rp.infection[id]),
        planet:state.planets.find(p => p.id === id) || null }))
      .filter(x => x.planet && x.infection > 0)
      .sort((a, b) => b.infection - a.infection);
    const target = rp.incoming
      ? state.planets.find(p => p.id === rp.incoming.planetId) : null;
    return { unlocked:c.atlantis.unlocked, active:rp.active, wave:rp.wave,
      wavesCleared:rp.wavesCleared, timerSec:Math.max(0, Math.round(rp.timerSec)),
      infection:infected, infectionTotal:infectionTotal(state),
      incoming:rp.incoming, target,
      joint:target ? jointDefense(state, target) : null,
      allies:replicatorAllies(state),
      parts:rp.parts, partsNeeded:replicatorPartsNeeded(state),
      dakaraEnergy:dakaraEnergyCost(state),
      dakaraReady:rp.active && rp.parts >= replicatorPartsNeeded(state),
      next: !c.atlantis.unlocked ? 'Odemkne se po získání Atlantis.'
        : rp.active && rp.parts >= replicatorPartsNeeded(state)
          ? 'Zbraň Dakary je sestavená. Nabij ji ' + dakaraEnergyCost(state) + ' energie a aktivuj.'
        : rp.active ? 'Sbírej díly Dakary (' + rp.parts + ' / ' + replicatorPartsNeeded(state) +
            ') z bojů, expedic a základen Antiků a braň ohrožené planety společně se spojenci.'
        : rp.wavesCleared ? 'Vlna odražena. Další, silnější vlna přijde později – připrav díly Dakary a spojence.'
          : 'Po Atlantis se probudí Replikátoři. Připrav spojence a hledej díly Dakary.' };
  }

  /* ---------- v36 C: Základny Antiků ---------- */
  const OUTPOST_CLUE_STEPS = [
    'Fragment mapy z nového světa ukazuje směr.',
    'Expediční záznam potvrzuje antický signál.',
    'Výzkum rozluštil část adresy základny.',
    'Poslední stopa určila přesné souřadnice.'
  ];
  function defaultOutposts() {
    return { clues:0, chain:1, revealed:null, bases:[], completed:0, clueLog:[] };
  }
  function outpostBonus(state, kind) {
    const c = state && state.campaign;
    if (!c || !c.outposts || !Array.isArray(c.outposts.bases)) return 0;
    const n = c.outposts.bases.filter(b => b.bonus === kind && num(b.integrity, 100) > 20).length;
    return Math.min(0.15, n * 0.03);
  }
  function revealOutpost(state, events) {
    const op = ensureCampaign(state).outposts;
    if (op.revealed) return op.revealed;
    const rng = seededRng((num(state.worldSeed, 1) ^ (op.chain * 0x85ebca6b)) >>> 0);
    const galaxies = ['Mléčná dráha', 'Pegasus', 'Ida'];
    const galaxy = galaxies[(op.chain - 1) % galaxies.length];
    op.revealed = { id:'outpost-' + op.chain,
      name:'Ztracená základna Antiků ' + op.chain, galaxy,
      x:Math.round(10 + rng() * 80), y:Math.round(8 + rng() * 48),
      sector:'Neznámý sektor', droneDefense:500 + op.chain * 250,
      risk:op.chain >= 3 ? 'high' : op.chain === 2 ? 'medium' : 'low' };
    const info = distanceFromHome(state, op.revealed);
    const text = 'Řetěz stop dokončen: odhalena ' + op.revealed.name + ' (' + galaxy +
      '), let od domovské ' + Math.ceil((info ? info.travelSec : 0) / 60) +
      ' min. Základnu brání drony (síla ~' + op.revealed.droneDefense +
      '). Vyšli expedici z Kampaně.';
    pushMessage(state, null, 'Základna Antiků odhalena', text, 'event');
    pushGalaxyNews(state, 'Odhalena základna Antiků', text, 'discovery', null, null, false);
    pushMissionHistory(state, { type:'campaign', title:'Základna Antiků odhalena', text, won:true });
    if (events) events.push(text);
    return op.revealed;
  }
  function gainOutpostClue(state, source, events) {
    const op = ensureCampaign(state).outposts;
    if (op.revealed || op.clues >= 4) return false;
    op.clues++;
    op.clueLog.unshift({ source:String(source || 'nález').slice(0, 60), clues:op.clues });
    op.clueLog = op.clueLog.slice(0, 8);
    const text = 'Stopa k základně Antiků ' + op.clues + ' / 4 (' + source + '): ' +
      OUTPOST_CLUE_STEPS[op.clues - 1] +
      (op.clues < 4 ? ' Další stopu hledej v nových světech, expedicích a výzkumu.' : '');
    pushMessage(state, null, 'Stopa k základně Antiků', text, 'event');
    if (events) events.push(text);
    if (op.clues >= 4) revealOutpost(state, events);
    return true;
  }
  function launchOutpostExpedition(state, shipCount, heroId, sourceId) {
    const op = ensureCampaign(state).outposts;
    const target = op.revealed;
    const source = state.planets.find(p => p.id === sourceId &&
        (p.status === 'home' || p.status === 'owned')) || playerPlanets(state)[0];
    shipCount = Math.floor(num(shipCount, 1));
    if (!target) return { ok:false, reason:'Základna Antiků ještě není odhalená. Nasbírej 4 stopy.' };
    if (!source) return { ok:false, reason:'Nemáš žádnou planetu.' };
    if (shipCount < 1 || shipCount > 20) return { ok:false, reason:'Počet lodí musí být 1–20.' };
    if ((state.missions || []).some(m => m.type === 'outpost' && m.phase === 'outbound'))
      return { ok:false, reason:'Expedice na základnu Antiků už letí.' };
    if (expeditionShipsAvailable(state) < shipCount)
      return { ok:false, reason:'Nemáš tolik lodí. K dispozici: ' + expeditionShipsAvailable(state) + '.' };
    const hero = heroId ? (state.heroes || []).find(h => h.id === heroId) : null;
    if (heroId && !hero) return { ok:false, reason:'Hrdina nebyl nalezen.' };
    if (!checkMissionCapacity(state)) return { ok:false, reason:'Máš příliš mnoho aktivních misí (max 6).' };
    const units = emptyUnits();
    let need = shipCount;
    const pools = [state.reserveUnits].concat(state.fleets.map(f => f.units));
    ['ship','universal','capital'].forEach(k => {
      pools.forEach(pool => {
        const take = Math.min(need, pool[k] || 0);
        if (take > 0) { pool[k] -= take; units[k] += take; need -= take; }
      });
    });
    const quote = travelQuote(state, planetCoords(state, source.id),
      { x:target.x, y:target.y, galaxy:target.galaxy },
      { units, heroId:hero ? hero.id : null, expedition:true });
    if (state.resources.naquadah < quote.fuel) {
      addUnits(state.reserveUnits, units);
      return { ok:false, reason:'Palivo na expedici: ' + quote.fuel + ' Naquadahu.' };
    }
    state.resources.naquadah -= quote.fuel;
    const mission = newMission(state, { type:'outpost', sourceId:source.id, targetId:null,
      outpostId:target.id, anomalyName:target.name, risk:target.risk,
      targetX:target.x, targetY:target.y, targetGalaxy:target.galaxy,
      heroId:hero ? hero.id : null, units, travelSec:quote.travelSec, fuel:quote.fuel });
    return { ok:true, mission, travelSec:quote.travelSec, fuel:quote.fuel,
      text:'Expedice na ' + target.name + ' vyrazila, přílet za ' +
        Math.ceil(quote.travelSec / 60) + ' min. Obrana drony ~' + target.droneDefense + '.' };
  }
  function resolveOutpostArrival(state, mission, rng, events) {
    const c = ensureCampaign(state);
    const op = c.outposts;
    const target = op.revealed;
    if (!target || target.id !== mission.outpostId) {
      const text = 'Expedice dorazila, základna Antiků už ale není na souřadnicích. Lodě se vrací.';
      pushMissionHistory(state, { type:'outpost', title:'Základna Antiků nenalezena', text, won:false });
      events.push(text);
      return;
    }
    const hero = mission.heroId ? (state.heroes || []).find(h => h.id === mission.heroId) : null;
    const heroBonus = hero ? 1 + 0.04 + (clamp(hero.level, 1, 10) - 1) * 0.015 : 1;
    const power = Math.floor(unitsPower(state, mission.units, true) * heroBonus * (0.9 + rng() * 0.2));
    const defense = target.droneDefense;
    const won = power >= defense;
    let text, loot = null;
    if (won) {
      const bonus = op.completed % 2 === 0 ? 'production' : 'science';
      const base = { id:target.id, name:target.name, galaxy:target.galaxy,
        x:target.x, y:target.y, bonus, integrity:100 };
      op.bases.push(base);
      op.completed++;
      op.clues = 0;
      op.chain++;
      op.revealed = null;
      loot = { naquadah:800, trinium:500, fragments:6 };
      addResourceCapped(state, 'naquadah', loot.naquadah);
      addResourceCapped(state, 'trinium', loot.trinium);
      state.techFragments += loot.fragments;
      c.ascension.artifacts += 1;
      gainKnowledge(state, 6, events);
      let zpmText = '';
      if (c.atlantis.unlocked && c.atlantis.zpm < CAMPAIGN.zpmMax) {
        c.atlantis.zpm++;
        if (!c.atlantis.zpmCharge) c.atlantis.zpmCharge = 100;
        loot.zpm = 1;
        zpmText = ' Funkční ZPM pro Atlantis (celkem ' + c.atlantis.zpm + ')!';
      } else {
        state.techFragments += 4;
        loot.fragments += 4;
        zpmText = ' ZPM stopa navíc: +4 fragmenty (ZPM už máš maximum).';
      }
      text = 'Základna Antiků obsazena: ' + base.name + ' (' + base.galaxy +
        ', síla ' + power + ' vs. drony ' + defense + '). Trvalý bonus ' +
        (bonus === 'production' ? 'produkce +3 %' : 'věda +3 %') +
        ', obrana planet +30, kořist ' + loot.naquadah + ' Naq, ' + loot.trinium + ' Tri, ' +
        loot.fragments + ' fragmentů a artefakt.' + zpmText +
        ' Další řetěz stop začíná v nových světech, expedicích a výzkumu.';
      gainDakaraPart(state, 'základna Antiků ' + base.name, events);
      recordAction(state, 'expedition', 1);
    } else {
      const ratio = clamp(0.15 + defense / Math.max(1, power) * 0.15, 0.15, 0.5);
      const losses = applyLosses(mission.units, ratio * techEffects(state).lossFactor, false);
      target.droneDefense = Math.max(100, Math.round(target.droneDefense * 0.8));
      text = 'Drony základny Antiků expedici odrazily (síla ' + power + ' vs. ' + defense +
        '). Ztráty: ' + unitsCount(losses) + ' lodí. Obrana drony zeslábla na ~' +
        target.droneDefense + ', zkus to znovu se silnější flotilou.';
      if (hero && rng() < 0.4) injureHero(state, hero, 1800, events);
      state.stats.losses += unitsCount(losses);
    }
    if (hero) {
      hero.xp += won ? 30 : 10;
      while (hero.level < 10 && hero.xp >= hero.level * 100) { hero.xp -= hero.level * 100; hero.level++; }
    }
    pushMessage(state, null, won ? 'Základna Antiků obsazena' : 'Základna Antiků bráněna',
      text, won ? 'event' : 'warning');
    pushGalaxyNews(state, won ? 'Obsazena základna Antiků' : 'Expedice na základnu odražena',
      text, 'discovery', null, null, false);
    pushMissionHistory(state, { type:'outpost',
      title:(won ? 'Základna obsazena – ' : 'Základna bráněna – ') + target.name,
      text, loot, won });
    events.push(text);
  }
  function repairOutpost(state, baseId) {
    const op = ensureCampaign(state).outposts;
    const base = op.bases.find(b => b.id === baseId);
    if (!base) return { ok:false, reason:'Základna Antiků nebyla nalezena.' };
    if (num(base.integrity, 100) >= 100) return { ok:false, reason:'Základna je v plné integritě.' };
    if (state.resources.naquadah < 300 || state.resources.energy < 20)
      return { ok:false, reason:'Oprava základny vyžaduje 300 Naq a 20 energie.' };
    state.resources.naquadah -= 300;
    state.resources.energy -= 20;
    base.integrity = clamp(num(base.integrity, 100) + 50, 0, 100);
    return { ok:true, integrity:Math.round(base.integrity),
      text:'Základna ' + base.name + ' opravena na integritu ' + Math.round(base.integrity) + ' %.' };
  }
  function defendOutpost(state, baseId, fleetId, sourceId) {
    const op = ensureCampaign(state).outposts;
    const base = op.bases.find(b => b.id === baseId);
    if (!base) return { ok:false, reason:'Základna Antiků nebyla nalezena.' };
    const fleet = state.fleets.find(f => f.id === Number(fleetId));
    const source = state.planets.find(p => p.id === sourceId &&
        (p.status === 'home' || p.status === 'owned')) || playerPlanets(state)[0];
    if (!fleet || unitsCount(fleet.units) <= 0) return { ok:false, reason:'Flotila nemá žádné jednotky.' };
    if (!source) return { ok:false, reason:'Nemáš žádnou planetu.' };
    if (!checkMissionCapacity(state)) return { ok:false, reason:'Máš příliš mnoho aktivních misí (max 6).' };
    const quote = travelQuote(state, planetCoords(state, source.id),
      { x:base.x, y:base.y, galaxy:base.galaxy }, { units:fleet.units, fleetId:fleet.id });
    if (state.resources.naquadah < quote.fuel)
      return { ok:false, reason:'Palivo na obranu základny: ' + quote.fuel + ' Naquadahu.' };
    state.resources.naquadah -= quote.fuel;
    const units = clone(fleet.units);
    fleet.units = emptyUnits();
    const mission = newMission(state, { type:'defend', sourceId:source.id, targetId:null,
      outpostId:base.id, anomalyName:base.name, fleetId:fleet.id, units,
      travelSec:quote.travelSec, fuel:quote.fuel,
      targetX:base.x, targetY:base.y, targetGalaxy:base.galaxy });
    return { ok:true, mission, travelSec:quote.travelSec, fuel:quote.fuel,
      text:'Flotila letí bránit základnu ' + base.name + ', přílet za ' +
        Math.ceil(quote.travelSec / 60) + ' min.' };
  }
  function outpostStatus(state) {
    const op = ensureCampaign(state).outposts;
    const revealed = op.revealed
      ? { ...op.revealed, info:distanceFromHome(state, op.revealed) } : null;
    return { clues:op.clues, cluesNeeded:4, chain:op.chain, completed:op.completed,
      steps:OUTPOST_CLUE_STEPS, clueLog:op.clueLog, revealed,
      bases:op.bases.map(b => ({ ...b, integrity:Math.round(num(b.integrity, 100)),
        info:distanceFromHome(state, b) })),
      productionBonus:outpostBonus(state, 'production'),
      scienceBonus:outpostBonus(state, 'science'),
      next: revealed ? 'Vyšli expedici na ' + revealed.name + ' (drony ~' +
          revealed.droneDefense + ', let od domovské ' +
          Math.ceil((revealed.info ? revealed.info.travelSec : 0) / 60) + ' min).'
        : 'Stopa ' + op.clues + ' / 4. Další krok: ' +
          (op.clues === 0 ? 'objev nový sektor sondou (Planety → Nové světy).'
            : op.clues === 1 ? 'dokonči expedici k anomálii.'
            : op.clues === 2 ? 'dokonči výzkum, nejlépe průzkumný.'
            : 'objev sektor, expedici nebo výzkum – poslední stopa odhalí souřadnice.') };
  }

  function campaignStatus(state) {
    const c = ensureCampaign(state);
    const req = atlantisRequirements(state);
    const dReq = destinyRequirements(state);
    return {
      stage: campaignStage(state),
      atlantis: { unlocked:c.atlantis.unlocked, expedition:c.atlantis.expedition,
        zpm:c.atlantis.zpm, zpmCharge:Math.round(c.atlantis.zpmCharge),
        shield:Math.round(c.atlantis.shield), drones:c.atlantis.drones,
        wraithAwake:c.atlantis.wraithAwake, cullings:c.atlantis.cullings,
        cullingsSurvived:c.atlantis.cullingsSurvived,
        next: c.atlantis.unlocked ? 'Braň Atlantis a planety před sklizněmi, sháněj ZPM a artefakty.'
          : c.atlantis.expedition ? 'Expedice letí na Atlantis, přílet za ' +
              Math.ceil(c.atlantis.expedition.remainingSec / 60) + ' min.'
          : req.missing.length ? 'Chybí: ' + req.missing.join(', ') + '.'
          : 'Můžeš vyslat expedici na Atlantis (' + CAMPAIGN.atlantisCost.naquadah + ' Naq, ' +
              CAMPAIGN.atlantisCost.trinium + ' Tri, ' + CAMPAIGN.atlantisCost.fragments + ' fragmentů).' },
      ascension: { unlocked:c.atlantis.unlocked, knowledge:Math.round(c.ascension.knowledge),
        artifacts:c.ascension.artifacts, ascended:c.ascension.ascended,
        priors:c.ascension.priors, faith:c.ascension.faith,
        convertedPlanets:c.ascension.convertedPlanets, oriDefeated:c.ascension.oriDefeated,
        next: !c.atlantis.unlocked ? 'Odemkne se po získání Atlantis.'
          : c.ascension.ascended ? 'Povznesení dosaženo. Čel Ori Sangraalem a připrav Destiny.'
          : 'Studuj artefakty, dělej volby a zastavuj převory. Poznání ' +
              Math.round(c.ascension.knowledge) + ' / 100 %.' },
      destiny: { unlocked:dReq.ok, missing:dReq.missing, icarusBuilt:c.destiny.icarusBuilt,
        icarusBuild:c.destiny.icarusBuild, icarusCharge:c.destiny.icarusCharge,
        chargeNeeded:CAMPAIGN.icarusChargeNeeded, dialed:c.destiny.dialed,
        crew:c.destiny.crew, water:Math.round(c.destiny.water), air:Math.round(c.destiny.air),
        energy:Math.round(c.destiny.energy), jumps:c.destiny.jumps,
        signal:Math.round(c.destiny.signal), won:c.destiny.won,
        next: c.destiny.won ? 'Vítězství dosaženo, hra pokračuje. Destiny dál skáče a nosí kořist.'
          : c.destiny.dialed ? 'Udržuj zásoby Destiny, signál ' + Math.round(c.destiny.signal) + ' / 100 %.'
          : !dReq.ok ? 'Chybí: ' + dReq.missing.join(', ') + '.'
          : !c.destiny.icarusBuilt && !c.destiny.icarusBuild ? 'Postav základnu Icarus.'
          : c.destiny.icarusBuild ? 'Icarus se staví, hotovo za ' +
              Math.ceil(c.destiny.icarusBuild.remainingSec / 60) + ' min.'
          : 'Nabij Icarus na ' + CAMPAIGN.icarusChargeNeeded + ' a připrav 1 ZPM, pak vytoč devátý chevron.' },
      pendingChoice: c.pendingChoice ? campaignChoiceDef(c.pendingChoice.id) : null,
      replicators: replicatorStatus(state), outposts: outpostStatus(state)
    };
  }
  function sanitizeCampaign(saved, state) {
    const c = defaultCampaign();
    if (!saved || typeof saved !== 'object') {
      /* Hráč, který Atlantis dobyl už ve v25, etapu I rovnou vlastní. */
      const planet = atlantisPlanet(state);
      if (planet && planet.status === 'owned') {
        c.atlantis.unlocked = true; c.atlantis.zpm = 1; c.atlantis.zpmCharge = 60;
        c.atlantis.shield = 60; c.atlantis.drones = 60; c.atlantis.wraithAwake = true;
        c.atlantis.cullTimerSec = 5400; c.ascension.knowledge = 10; c.ascension.artifacts = 1;
        c.ascension.priorTimerSec = 3600;
      }
      return c;
    }
    const a = saved.atlantis && typeof saved.atlantis === 'object' ? saved.atlantis : {};
    const s = saved.ascension && typeof saved.ascension === 'object' ? saved.ascension : {};
    const d = saved.destiny && typeof saved.destiny === 'object' ? saved.destiny : {};
    c.seq = Math.max(1, Math.floor(num(saved.seq, 1)));
    c.atlantis.unlocked = a.unlocked === true;
    c.atlantis.expedition = (!c.atlantis.unlocked && a.expedition && num(a.expedition.remainingSec) > 0)
      ? { remainingSec:clamp(num(a.expedition.remainingSec), 1, 86400),
          totalSec:clamp(num(a.expedition.totalSec, a.expedition.remainingSec), 1, 86400) } : null;
    c.atlantis.zpm = clamp(Math.floor(num(a.zpm)), 0, CAMPAIGN.zpmMax);
    c.atlantis.zpmCharge = c.atlantis.zpm > 0 ? clamp(num(a.zpmCharge, 50), 0, 100) : 0;
    c.atlantis.shield = clamp(num(a.shield), 0, 100);
    c.atlantis.drones = clamp(Math.floor(num(a.drones)), 0, CAMPAIGN.droneMax);
    c.atlantis.wraithAwake = c.atlantis.unlocked && a.wraithAwake !== false;
    c.atlantis.cullTimerSec = clamp(Math.round(num(a.cullTimerSec, 5400)), 0, 86400);
    c.atlantis.cullingsSurvived = clamp(Math.floor(num(a.cullingsSurvived)), 0, 100000);
    c.atlantis.evacuatedTotal = clamp(Math.floor(num(a.evacuatedTotal)), 0, 1000000);
    c.atlantis.nextCullWeak = [0.5, 1].includes(num(a.nextCullWeak)) ? num(a.nextCullWeak) : 1;
    const seenCull = new Set();
    c.atlantis.cullings = Array.isArray(a.cullings)
      ? a.cullings.filter(x => x && state.planets.some(p => p.id === x.planetId) &&
            num(x.remainingSec) > 0 && !seenCull.has(x.planetId) && seenCull.add(x.planetId))
          .slice(0, 3).map(x => ({ id:Math.max(1, Math.floor(num(x.id, c.seq++))),
            planetId:x.planetId, power:clamp(Math.round(num(x.power, 500)), 1, 100000),
            remainingSec:clamp(num(x.remainingSec), 1, 86400),
            totalSec:clamp(num(x.totalSec, x.remainingSec), 1, 86400),
            evacuated:x.evacuated === true,
            evacuatedPop:clamp(Math.floor(num(x.evacuatedPop)), 0, 10000) }))
      : [];
    c.ascension.knowledge = c.atlantis.unlocked ? clamp(num(s.knowledge), 0, 100) : 0;
    c.ascension.artifacts = clamp(Math.floor(num(s.artifacts)), 0, 10000);
    c.ascension.ascended = c.ascension.knowledge >= 100;
    c.ascension.convertedPlanets = clamp(Math.floor(num(s.convertedPlanets)), 0, 1000);
    c.ascension.oriDefeated = clamp(Math.floor(num(s.oriDefeated)), 0, 1000);
    c.ascension.confrontCooldownSec = clamp(Math.round(num(s.confrontCooldownSec)), 0, 86400);
    c.ascension.priorTimerSec = clamp(Math.round(num(s.priorTimerSec, 3600)), 0, 86400);
    if (s.faith && typeof s.faith === 'object') {
      Object.keys(s.faith).forEach(k => {
        if (state.planets.some(p => p.id === k))
          c.ascension.faith[k] = clamp(num(s.faith[k]), 0, 100);
      });
    }
    const seenPrior = new Set();
    c.ascension.priors = Array.isArray(s.priors)
      ? s.priors.filter(x => x && state.planets.some(p => p.id === x.planetId) &&
            !seenPrior.has(x.planetId) && seenPrior.add(x.planetId))
          .slice(0, 2).map(x => ({ id:Math.max(1, Math.floor(num(x.id, c.seq++))), planetId:x.planetId }))
      : [];
    c.destiny.icarusBuilt = d.icarusBuilt === true;
    c.destiny.icarusBuild = (!c.destiny.icarusBuilt && d.icarusBuild && num(d.icarusBuild.remainingSec) > 0)
      ? { remainingSec:clamp(num(d.icarusBuild.remainingSec), 1, 86400),
          totalSec:clamp(num(d.icarusBuild.totalSec, d.icarusBuild.remainingSec), 1, 86400) } : null;
    c.destiny.icarusCharge = clamp(Math.floor(num(d.icarusCharge)), 0, CAMPAIGN.icarusChargeMax);
    c.destiny.dialed = d.dialed === true && c.atlantis.unlocked;
    c.destiny.crew = c.destiny.dialed ? clamp(Math.floor(num(d.crew, 80)), 20, 1000) : 0;
    c.destiny.water = clamp(num(d.water), 0, 100);
    c.destiny.air = clamp(num(d.air), 0, 100);
    c.destiny.energy = clamp(num(d.energy), 0, 100);
    c.destiny.jumps = clamp(Math.floor(num(d.jumps)), 0, 100000);
    c.destiny.signal = clamp(num(d.signal), 0, 100);
    c.destiny.won = c.destiny.dialed && (d.won === true || c.destiny.signal >= 100);
    if (c.destiny.won) c.destiny.signal = 100;
    c.destiny.jumpTimerSec = c.destiny.dialed
      ? clamp(Math.round(num(d.jumpTimerSec, CAMPAIGN.destinyJumpSec)), 1, 86400) : 0;
    const rp36 = saved.replicators && typeof saved.replicators === 'object' ? saved.replicators : {};
    c.replicators.wave = clamp(Math.floor(num(rp36.wave)), 0, 999);
    c.replicators.active = rp36.active === true && c.atlantis.unlocked;
    c.replicators.timerSec = clamp(Math.round(num(rp36.timerSec, REPLICATOR.firstDelaySec)), 0, 604800);
    c.replicators.spreadTimerSec = clamp(Math.round(num(rp36.spreadTimerSec, REPLICATOR.spreadSec)), 1, 86400);
    c.replicators.parts = clamp(Math.floor(num(rp36.parts)), 0, 20);
    c.replicators.wavesCleared = clamp(Math.floor(num(rp36.wavesCleared)), 0, 999);
    c.replicators.planetsOccupied = clamp(Math.floor(num(rp36.planetsOccupied)), 0, 999);
    c.replicators.allies = Array.isArray(rp36.allies)
      ? rp36.allies.filter(id => raceById(id, state)).slice(0, 22) : [];
    if (rp36.infection && typeof rp36.infection === 'object') {
      Object.keys(rp36.infection).forEach(k => {
        if (state.planets.some(pl => pl.id === k))
          setInfection({ ...state, campaign:c }, k, num(rp36.infection[k]));
      });
    }
    c.replicators.incoming = (c.replicators.active && rp36.incoming &&
        state.planets.some(pl => pl.id === rp36.incoming.planetId) &&
        num(rp36.incoming.remainingSec) > 0)
      ? { id:Math.max(1, Math.floor(num(rp36.incoming.id, c.seq++))),
          planetId:rp36.incoming.planetId,
          power:clamp(Math.round(num(rp36.incoming.power, 800)), 1, 1000000),
          remainingSec:clamp(num(rp36.incoming.remainingSec), 1, 86400),
          totalSec:clamp(num(rp36.incoming.totalSec, rp36.incoming.remainingSec), 1, 86400),
          evacuated:rp36.incoming.evacuated === true,
          evacuatedPop:clamp(Math.floor(num(rp36.incoming.evacuatedPop)), 0, 10000),
          allyBonus:clamp(Math.round(num(rp36.incoming.allyBonus)), 0, 1000000) }
      : null;
    const op36 = saved.outposts && typeof saved.outposts === 'object' ? saved.outposts : {};
    c.outposts.clues = clamp(Math.floor(num(op36.clues)), 0, 4);
    c.outposts.chain = clamp(Math.floor(num(op36.chain, 1)), 1, 999);
    c.outposts.completed = clamp(Math.floor(num(op36.completed)), 0, 999);
    c.outposts.clueLog = Array.isArray(op36.clueLog)
      ? op36.clueLog.filter(x => x && typeof x === 'object').slice(0, 8)
          .map(x => ({ source:String(x.source || 'nález').slice(0, 60),
            clues:clamp(Math.floor(num(x.clues)), 0, 4) })) : [];
    const cleanBase = b => (b && typeof b.id === 'string' && b.id.startsWith('outpost-'))
      ? { id:b.id.slice(0, 40),
          name:typeof b.name === 'string' && b.name ? b.name.slice(0, 60) : 'Základna Antiků',
          galaxy:['Mléčná dráha','Pegasus','Ida'].includes(b.galaxy) ? b.galaxy : 'Mléčná dráha',
          x:clamp(num(b.x, 50), 2, 98), y:clamp(num(b.y, 34), 4, 64),
          bonus:b.bonus === 'science' ? 'science' : 'production',
          integrity:clamp(num(b.integrity, 100), 0, 100) } : null;
    c.outposts.bases = Array.isArray(op36.bases)
      ? op36.bases.map(cleanBase).filter(Boolean).slice(0, 12)
          .filter((b, i, arr) => arr.findIndex(x => x.id === b.id) === i) : [];
    c.outposts.revealed = (op36.revealed && typeof op36.revealed === 'object' &&
        typeof op36.revealed.id === 'string' && op36.revealed.id.startsWith('outpost-') &&
        !c.outposts.bases.some(b => b.id === op36.revealed.id))
      ? { id:op36.revealed.id.slice(0, 40),
          name:typeof op36.revealed.name === 'string' && op36.revealed.name
            ? op36.revealed.name.slice(0, 60) : 'Ztracená základna Antiků',
          galaxy:['Mléčná dráha','Pegasus','Ida'].includes(op36.revealed.galaxy)
            ? op36.revealed.galaxy : 'Mléčná dráha',
          x:clamp(num(op36.revealed.x, 50), 2, 98), y:clamp(num(op36.revealed.y, 34), 4, 64),
          sector:'Neznámý sektor',
          droneDefense:clamp(Math.round(num(op36.revealed.droneDefense, 750)), 50, 1000000),
          risk:RISK_LABEL[op36.revealed.risk] ? op36.revealed.risk : 'medium' }
      : null;
    if (c.outposts.revealed) c.outposts.clues = 4;
    c.pendingChoice = (saved.pendingChoice && campaignChoiceDef(saved.pendingChoice.id))
      ? { id:saved.pendingChoice.id, kind:campaignChoiceDef(saved.pendingChoice.id).kind } : null;
    c.choiceTimerSec = clamp(Math.round(num(saved.choiceTimerSec, 1800)), 0, 86400);
    /* Atlantis dobytá mimo kampaň (útokem) etapu I také odemkne. */
    const planet = atlantisPlanet(state);
    if (!c.atlantis.unlocked && planet && planet.status === 'owned') {
      c.atlantis.unlocked = true; c.atlantis.expedition = null;
      c.atlantis.zpm = Math.max(1, c.atlantis.zpm);
      c.atlantis.zpmCharge = Math.max(60, c.atlantis.zpmCharge);
      c.atlantis.shield = Math.max(60, c.atlantis.shield);
      c.atlantis.drones = Math.max(60, c.atlantis.drones);
      c.atlantis.wraithAwake = true;
      if (!c.atlantis.cullTimerSec) c.atlantis.cullTimerSec = 5400;
      c.ascension.knowledge = Math.max(10, c.ascension.knowledge);
      c.ascension.artifacts = Math.max(1, c.ascension.artifacts);
      if (!c.ascension.priorTimerSec) c.ascension.priorTimerSec = 3600;
    }
    return c;
  }


  /* ---------- v30: úkoly, události, hrdinové do hloubky, statistiky, obtížnost, NG+ ---------- */
  const DIFFICULTIES = {
    easy:{ name:'Lehká', aiGrowth:0.75, aggression:0.65, eventFreq:0.7, reward:0.9 },
    normal:{ name:'Normální', aiGrowth:1, aggression:1, eventFreq:1, reward:1 },
    hard:{ name:'Těžká', aiGrowth:1.35, aggression:1.3, eventFreq:1.35, reward:1.35 }
  };
  function difficultyOf(state) { return DIFFICULTIES[state && state.difficulty] ? state.difficulty : 'normal'; }
  function difficultyDef(state) { return DIFFICULTIES[difficultyOf(state)]; }
  function defaultStats() {
    return { builds:0, research:0, units:0, battlesWon:0, battlesLost:0, losses:0,
      colonized:0, conquered:0, expeditions:0, trades:0, scouts:0, defensesWon:0,
      defensesLost:0, wraithWins:0, eventsResolved:0, tasksClaimed:0 };
  }
  const TASK_DEFS = [
    { id:'build3', action:'build', name:'Postav nebo vylepši 3 budovy', target:3, reward:{ naquadah:350, trinium:180 } },
    { id:'research1', action:'research', name:'Dokonči 1 výzkum', target:1, reward:{ naquadah:250, trinium:150, fragments:2 } },
    { id:'battle1', action:'battleWin', name:'Vyhraj 1 bitvu', target:1, reward:{ naquadah:500, trinium:250, fragments:2 } },
    { id:'trade2', action:'trade', name:'Obchoduj 2× (trh nebo AI)', target:2, reward:{ naquadah:300, trinium:200 } },
    { id:'expedition1', action:'expedition', name:'Dokonči 1 expedici', target:1, reward:{ naquadah:350, trinium:200, fragments:3 } },
    { id:'units10', action:'units', name:'Vyrob 10 jednotek', target:10, reward:{ naquadah:300, trinium:250 } },
    { id:'scout1', action:'scout', name:'Prozkoumej 1 planetu', target:1, reward:{ naquadah:200, trinium:150 } }
  ];
  const WEEKLY_TASK = { id:'weekly', action:'build', name:'Týdenní: postav nebo vylepši 12 budov', target:12,
    reward:{ naquadah:1500, trinium:900, fragments:6 } };
  function weekKey(nowMs) {
    const d = new Date(nowMs || Date.now());
    const day = (d.getDay() + 6) % 7;
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
    return dayKey(monday.getTime());
  }
  function pickDailyTasks(nowMs) {
    const key = dayKey(nowMs);
    let hash = 0; for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    const pool = TASK_DEFS.slice();
    const picked = [];
    while (picked.length < 3 && pool.length) picked.push(pool.splice(hash % pool.length, 1)[0]);
    return picked.map(def => ({ ...clone(def), progress:0, claimed:false }));
  }
  function defaultTasks(nowMs) {
    return { day:dayKey(nowMs), daily:pickDailyTasks(nowMs), week:weekKey(nowMs),
      weekly:{ ...clone(WEEKLY_TASK), progress:0, claimed:false } };
  }
  const MILESTONES = [
    { id:'planets3', name:'3 planety', metric:'planets', target:3, reward:{ naquadah:600, trinium:350 } },
    { id:'planets5', name:'5 planet', metric:'planets', target:5, reward:{ naquadah:1200, trinium:700, fragments:4 } },
    { id:'alliance1', name:'První aliance', metric:'alliances', target:1, reward:{ naquadah:800, trinium:400, fragments:3 } },
    { id:'hegemony25', name:'Hegemonie 25 %', metric:'hegemony', target:25, reward:{ naquadah:1000, trinium:600, fragments:4 } },
    { id:'hegemony50', name:'Hegemonie 50 %', metric:'hegemony', target:50, reward:{ naquadah:2500, trinium:1500, fragments:10 } },
    { id:'wraith1', name:'Poraz Wraithy v bitvě', metric:'wraithWins', target:1, reward:{ naquadah:1000, trinium:600, fragments:5 } },
    { id:'research10', name:'10 úrovní výzkumu', metric:'researchTotal', target:10, reward:{ naquadah:900, trinium:600, fragments:5 } },
    { id:'rank1', name:'První místo v žebříčku', metric:'rank1', target:1, reward:{ naquadah:2000, trinium:1200, fragments:8 } }
  ];
  const ACHIEVEMENTS = [
    { id:'firstColony', name:'První kolonie', desc:'Kolonizuj planetu.', metric:'colonized', target:1, reward:{ naquadah:400, trinium:200 } },
    { id:'conqueror', name:'Dobyvatel', desc:'Dobij 3 planety AI.', metric:'conquered', target:3, reward:{ naquadah:1200, trinium:700, fragments:5 } },
    { id:'explorer', name:'Průzkumník galaxie', desc:'Dokonči 5 expedic.', metric:'expeditions', target:5, reward:{ naquadah:900, trinium:500, fragments:6 } },
    { id:'builder', name:'Stavitel impéria', desc:'Dokonči 50 staveb.', metric:'builds', target:50, reward:{ naquadah:1500, trinium:900 } },
    { id:'scientist', name:'Vědec', desc:'Dokonči 20 výzkumů.', metric:'research', target:20, reward:{ naquadah:1200, trinium:800, fragments:8 } },
    { id:'trader', name:'Obchodník', desc:'Obchoduj 20×.', metric:'trades', target:20, reward:{ naquadah:1000, trinium:1000 } },
    { id:'defender', name:'Obránce', desc:'Odraz 3 útoky AI.', metric:'defensesWon', target:3, reward:{ naquadah:1000, trinium:600, fragments:4 } },
    { id:'ascended', name:'Povznesený', desc:'Dosáhni povznesení v kampani.', metric:'ascended', target:1, reward:{ naquadah:2000, trinium:1200, fragments:10 } },
    { id:'destiny', name:'Signál Destiny', desc:'Rozlušti signál z počátku vesmíru.', metric:'destinyWon', target:1, reward:{ naquadah:3000, trinium:1800, fragments:12 } },
    { id:'dakara', name:'Zbraň Dakary', desc:'Aktivuj zbraň Dakary proti Replikátorům.', metric:'dakaraWaves', target:1, reward:{ naquadah:2500, trinium:1500, fragments:10 } },
    { id:'outpost', name:'Základna Antiků', desc:'Obsad ztracenou základnu Antiků.', metric:'outposts', target:1, reward:{ naquadah:1800, trinium:1100, fragments:8 } }
  ];
  const EVENT_DEFS = [
    { id:'replicators', title:'Replikátoři', text:'Replikátoři napadli tvou loděnici. Zničit je, nebo je studovat?',
      options:[
        { id:'fight', label:'Bojovat', desc:'Morálka +4, kořist 400 Naq, riziko ztrát jednotek' },
        { id:'study', label:'Studovat', desc:'Fragmenty +4 a výzkumný bonus, morálka −2' },
        { id:'ignore', label:'Ignorovat', desc:'Morálka −5' } ] },
    { id:'tokraAgent', title:"Tok'ra agent", text:"Tok'ra agent nabízí informace o AI rasách za podporu.",
      options:[
        { id:'pay', label:'Zaplatit 300 Naq', desc:'Vztahy se všemi +5, fragmenty +2' },
        { id:'refuse', label:'Odmítnout', desc:'Bez následků' } ] },
    { id:'colonyUnrest', title:'Nepokoje v kolonii', text:'Kolonisté žádají lepší podmínky a zásoby.',
      options:[
        { id:'invest', label:'Investovat 400 Naq / 200 Tri', desc:'Morálka +8' },
        { id:'suppress', label:'Potlačit', desc:'Morálka −8, +200 Naq' },
        { id:'listen', label:'Vyslechnout', desc:'Morálka +2' } ] },
    { id:'solarStorm', title:'Sluneční bouře', text:'Bouře míří na tvé planety a může poškodit energetiku.',
      options:[
        { id:'shield', label:'Přesměrovat 30 energie', desc:'Bez škod, morálka +2' },
        { id:'ride', label:'Nechat projít', desc:'Ztráta surovin a morálky' } ] },
    { id:'ancientDiscovery', title:'Antický objev', text:'Průzkumníci našli antické zařízení.',
      options:[
        { id:'study', label:'Prostudovat', desc:'Artefakt +1 a fragmenty +3' },
        { id:'sell', label:'Prodat nález', desc:'+700 Naq a +350 Tri' } ] },
    { id:'refugees', title:'Uprchlíci', text:'Uprchlíci před válkou ras žádají azyl.',
      options:[
        { id:'accept', label:'Přijmout', desc:'Morálka +6, obyvatelé domova +3 tis., −250 Naq' },
        { id:'turn', label:'Odmítnout', desc:'Morálka −5' } ] }
  ];
  const HERO_ABILITIES = {
    engineer:{ name:'Technický zázrak', desc:'Zkrátí všechny fronty staveb a výzkumu o 10 min.', cooldownSec:3600 },
    commander:{ name:'Válečný pokřik', desc:'Morálka +10 a útok flotil +15 % na 30 min.', cooldownSec:3600 },
    diplomat:{ name:'Diplomatická ofenziva', desc:'Vztahy se všemi +6 a obchod +15 % na 30 min.', cooldownSec:3600 },
    governor:{ name:'Mobilizace výroby', desc:'Produkce +15 % na 30 min a +300 Naq.', cooldownSec:3600 },
    explorer:{ name:'Průzkumný instinkt', desc:'Fragmenty +3, energie +30 a šance na vybavení.', cooldownSec:3600 }
  };
  const EQUIPMENT = {
    scanner:{ name:'Antický skener', slot:'device', desc:'Výzkum +6 %', bonuses:{ research:0.06 } },
    zpmModule:{ name:'ZPM modul', slot:'device', desc:'Výroba +6 %', bonuses:{ production:0.06 } },
    shieldArmor:{ name:'Štítová zbroj', slot:'armor', desc:'Obrana +8 %', bonuses:{ defense:0.08 } },
    commandArmor:{ name:'Velitelská zbroj', slot:'armor', desc:'Útok +8 %', bonuses:{ attack:0.08 } },
    naqTool:{ name:'Naquadahové nářadí', slot:'tool', desc:'Rychlost staveb +8 %', bonuses:{ buildSpeed:0.08 } },
    tradeSeal:{ name:'Obchodní pečeť', slot:'tool', desc:'Obchod +8 % a diplomacie +5 %', bonuses:{ trade:0.08, diplomacy:0.05 } }
  };
  const EQUIPMENT_KEYS = Object.keys(EQUIPMENT);
  function defaultV30(nowMs) {
    return { difficulty:'normal', nextDifficulty:'normal',
      settings:{ sound:true, vibration:true, notifications:defaultNotificationSettings() }, stats:defaultStats(), tasks:defaultTasks(nowMs),
      milestonesClaimed:{}, achievementsClaimed:{}, equipmentInventory:{},
      event:{ pending:null, cooldownSec:1200, history:[], seq:1 },
      buffs:{ attackSec:0, tradeSec:0, productionSec:0 },
      victory:{ achieved:false, dismissed:false, atAgeSec:0 }, ngPlus:0 };
  }
  function ensureV30(state, nowMs) {
    const now = nowMs || state.lastTickAt || Date.now();
    const d = defaultV30(now);
    if (!DIFFICULTIES[state.difficulty]) state.difficulty = 'normal';
    if (!DIFFICULTIES[state.nextDifficulty]) state.nextDifficulty = state.difficulty;
    const oldSettings = state.settings && typeof state.settings === 'object' ? state.settings : {};
    state.settings = { sound: oldSettings.sound !== false,
      vibration: oldSettings.vibration !== false,
      notifications: normalizeNotificationSettings(oldSettings.notifications) };
    if (!state.notificationSeen || typeof state.notificationSeen !== 'object' || Array.isArray(state.notificationSeen))
      state.notificationSeen = {};
    Object.keys(state.notificationSeen).forEach(k => {
      if (!Number.isFinite(state.notificationSeen[k])) delete state.notificationSeen[k];
    });
    const stats = defaultStats();
    if (state.stats && typeof state.stats === 'object')
      Object.keys(stats).forEach(k => { stats[k] = clamp(Math.floor(num(state.stats[k])), 0, 1000000); });
    state.stats = stats;
    if (!state.tasks || typeof state.tasks !== 'object') state.tasks = d.tasks;
    if (state.tasks.day !== dayKey(now) || !Array.isArray(state.tasks.daily) || state.tasks.daily.length !== 3)
      { state.tasks.day = dayKey(now); state.tasks.daily = pickDailyTasks(now); }
    else state.tasks.daily = state.tasks.daily.map(t => {
      const def = TASK_DEFS.find(x => x.id === t.id) || TASK_DEFS[0];
      return { ...clone(def), progress:clamp(Math.floor(num(t.progress)), 0, def.target), claimed:t.claimed === true };
    });
    if (state.tasks.week !== weekKey(now) || !state.tasks.weekly)
      { state.tasks.week = weekKey(now); state.tasks.weekly = { ...clone(WEEKLY_TASK), progress:0, claimed:false }; }
    else state.tasks.weekly = { ...clone(WEEKLY_TASK),
      progress:clamp(Math.floor(num(state.tasks.weekly.progress)), 0, WEEKLY_TASK.target),
      claimed:state.tasks.weekly.claimed === true };
    ['milestonesClaimed','achievementsClaimed'].forEach(key => {
      const src = state[key] && typeof state[key] === 'object' ? state[key] : {};
      const out = {}; Object.keys(src).forEach(k => { if (src[k] === true) out[k] = true; });
      state[key] = out;
    });
    const inv = {};
    if (state.equipmentInventory && typeof state.equipmentInventory === 'object')
      EQUIPMENT_KEYS.forEach(k => { const n = clamp(Math.floor(num(state.equipmentInventory[k])), 0, 99); if (n) inv[k] = n; });
    state.equipmentInventory = inv;
    if (!state.event || typeof state.event !== 'object') state.event = d.event;
    const pending = state.event.pending;
    state.event.pending = (pending && EVENT_DEFS.some(e => e.id === pending.id) && num(pending.expiresSec) > 0)
      ? { id:pending.id, expiresSec:clamp(Math.round(num(pending.expiresSec)), 1, 86400) } : null;
    state.event.cooldownSec = clamp(Math.round(num(state.event.cooldownSec, 1200)), 0, 86400);
    state.event.seq = Math.max(1, Math.floor(num(state.event.seq, 1)));
    state.event.history = Array.isArray(state.event.history)
      ? state.event.history.filter(h => h && typeof h === 'object').slice(0, 20)
          .map(h => ({ title:String(h.title || '').slice(0,80), text:String(h.text || '').slice(0,300) }))
      : [];
    if (!state.buffs || typeof state.buffs !== 'object') state.buffs = d.buffs;
    ['attackSec','tradeSec','productionSec'].forEach(k => {
      state.buffs[k] = clamp(Math.round(num(state.buffs[k])), 0, 86400); });
    if (!state.victory || typeof state.victory !== 'object') state.victory = d.victory;
    state.victory = { achieved:state.victory.achieved === true,
      dismissed:state.victory.dismissed === true,
      atAgeSec:clamp(Math.floor(num(state.victory.atAgeSec)), 0, 1e9) };
    state.ngPlus = clamp(Math.floor(num(state.ngPlus)), 0, 99);
    (state.heroes || []).forEach(h => {
      h.abilityCooldownSec = clamp(Math.round(num(h.abilityCooldownSec)), 0, 86400);
      h.injuredSec = clamp(Math.round(num(h.injuredSec)), 0, 86400);
      const eq = h.equipment && typeof h.equipment === 'object' ? h.equipment : {};
      h.equipment = {};
      ['device','armor','tool'].forEach(slot => {
        if (EQUIPMENT[eq[slot]] && EQUIPMENT[eq[slot]].slot === slot) h.equipment[slot] = eq[slot];
      });
    });
    return state;
  }
  function rewardText(reward) {
    const parts = [];
    if (reward.naquadah) parts.push(reward.naquadah + ' Naq');
    if (reward.trinium) parts.push(reward.trinium + ' Tri');
    if (reward.fragments) parts.push(reward.fragments + ' fragmentů');
    return parts.join(', ');
  }
  function grantReward(state, reward) {
    const mult = difficultyDef(state).reward;
    const granted = { naquadah:Math.round(num(reward.naquadah) * mult),
      trinium:Math.round(num(reward.trinium) * mult),
      fragments:Math.round(num(reward.fragments) * mult) };
    addResourceCapped(state, 'naquadah', granted.naquadah);
    addResourceCapped(state, 'trinium', granted.trinium);
    state.techFragments += granted.fragments;
    return granted;
  }
  function recordAction(state, action, amount) {
    ensureV30(state);
    amount = Math.max(0, Math.floor(num(amount, 1)));
    if (!amount) return;
    if (state.stats[action] !== undefined) state.stats[action] += amount;
    const statMap = { build:'builds', research:'research', battleWin:'battlesWon',
      battleLoss:'battlesLost', expedition:'expeditions', trade:'trades', scout:'scouts',
      colonize:'colonized', conquer:'conquered', units:'units', defenseWin:'defensesWon',
      defenseLoss:'defensesLost', wraithWin:'wraithWins' };
    if (statMap[action] && statMap[action] !== action) state.stats[statMap[action]] += amount;
    state.tasks.daily.concat([state.tasks.weekly]).forEach(task => {
      if (task.action === action && !task.claimed)
        task.progress = Math.min(task.target, task.progress + amount);
    });
  }
  function claimTask(state, taskId) {
    ensureV30(state);
    const task = state.tasks.daily.concat([state.tasks.weekly]).find(t => t.id === taskId);
    if (!task) return { ok:false, reason:'Úkol nebyl nalezen.' };
    if (task.claimed) return { ok:false, reason:'Odměna už byla vyzvednuta.' };
    if (task.progress < task.target)
      return { ok:false, reason:'Úkol ještě není hotový (' + task.progress + '/' + task.target + ').' };
    task.claimed = true;
    const granted = grantReward(state, task.reward);
    state.stats.tasksClaimed++;
    return { ok:true, reward:granted, text:'Úkol splněn: ' + task.name + '. Odměna ' + rewardText(granted) + '.' };
  }
  function hegemonyPercent(state) {
    const player = playerPlanets(state).length;
    return state.planets.length ? Math.round(player / state.planets.length * 100) : 0;
  }
  function metricValue(state, metric) {
    ensureV30(state);
    if (metric === 'planets') return playerPlanets(state).length;
    if (metric === 'alliances') return state.aiFactions.filter(f => f.status === 'alliance').length;
    if (metric === 'hegemony') return hegemonyPercent(state);
    if (metric === 'researchTotal') return playerResearchTotal(state);
    if (metric === 'rank1') return raceRanking(state, 'score').playerRank === 1 ? 1 : 0;
    if (metric === 'ascended') return ensureCampaign(state).ascension.ascended ? 1 : 0;
    if (metric === 'destinyWon') return ensureCampaign(state).destiny.won ? 1 : 0;
    if (metric === 'dakaraWaves') return ensureCampaign(state).replicators.wavesCleared;
    if (metric === 'outposts') return ensureCampaign(state).outposts.completed;
    return num(state.stats[metric]);
  }
  function milestoneStatus(state) {
    ensureV30(state);
    return MILESTONES.map(def => ({ ...clone(def), value:metricValue(state, def.metric),
      done:metricValue(state, def.metric) >= def.target, claimed:state.milestonesClaimed[def.id] === true }));
  }
  function achievementStatus(state) {
    ensureV30(state);
    return ACHIEVEMENTS.map(def => ({ ...clone(def), value:metricValue(state, def.metric),
      done:metricValue(state, def.metric) >= def.target, claimed:state.achievementsClaimed[def.id] === true }));
  }
  function claimMilestone(state, id) {
    ensureV30(state);
    const def = MILESTONES.find(m => m.id === id);
    if (!def) return { ok:false, reason:'Milník nebyl nalezen.' };
    if (state.milestonesClaimed[id]) return { ok:false, reason:'Odměna za milník už byla vyzvednuta.' };
    if (metricValue(state, def.metric) < def.target) return { ok:false, reason:'Milník ještě není splněný.' };
    state.milestonesClaimed[id] = true;
    const granted = grantReward(state, def.reward);
    return { ok:true, reward:granted, text:'Milník ' + def.name + ' splněn. Odměna ' + rewardText(granted) + '.' };
  }
  function claimAchievement(state, id) {
    ensureV30(state);
    const def = ACHIEVEMENTS.find(m => m.id === id);
    if (!def) return { ok:false, reason:'Úspěch nebyl nalezen.' };
    if (state.achievementsClaimed[id]) return { ok:false, reason:'Odměna za úspěch už byla vyzvednuta.' };
    if (metricValue(state, def.metric) < def.target) return { ok:false, reason:'Úspěch ještě není splněný.' };
    state.achievementsClaimed[id] = true;
    const granted = grantReward(state, def.reward);
    return { ok:true, reward:granted, text:'Úspěch ' + def.name + ' splněn. Odměna ' + rewardText(granted) + '.' };
  }
  function statistics(state) {
    ensureV30(state);
    const ranking = raceRanking(state, 'score');
    return { ...clone(state.stats), hegemony:hegemonyPercent(state),
      planets:playerPlanets(state).length, rank:ranking.playerRank, races:ranking.total,
      researchTotal:playerResearchTotal(state), ageSec:Math.floor(num(state.ageSec)),
      difficulty:difficultyOf(state), ngPlus:state.ngPlus,
      achievements:Object.keys(state.achievementsClaimed).length,
      milestones:Object.keys(state.milestonesClaimed).length };
  }
  function checkVictory(state, events) {
    ensureV30(state);
    if (state.victory.achieved || !state.raceId) return false;
    if (hegemonyPercent(state) >= 50 && raceRanking(state, 'score').playerRank === 1) {
      state.victory = { achieved:true, dismissed:false, atAgeSec:Math.floor(num(state.ageSec)) };
      const text = 'Vítězství impéria: držíš aspoň polovinu planet a vedeš žebříček ras. ' +
        'Můžeš pokračovat ve hře, nebo v Domů spustit New Game+ se zachovanými úspěchy.';
      pushMessage(state, null, 'Vítězství impéria', text, 'event');
      if (events) events.push(text);
      return true;
    }
    return false;
  }
  function dismissVictory(state) {
    ensureV30(state); state.victory.dismissed = true; return { ok:true };
  }
  function spawnEvent(state, rng, events) {
    ensureV30(state);
    if (state.event.pending || !state.raceId) return null;
    const def = EVENT_DEFS[Math.floor(rng() * EVENT_DEFS.length) % EVENT_DEFS.length];
    state.event.pending = { id:def.id, expiresSec:86400 };
    state.event.seq++;
    const text = 'Událost čeká na Domů: ' + def.title + '.';
    pushMessage(state, null, 'Událost: ' + def.title, def.text, 'event');
    if (events) events.push(text);
    return def;
  }
  function pendingEvent(state) {
    ensureV30(state);
    if (!state.event.pending) return null;
    const def = EVENT_DEFS.find(e => e.id === state.event.pending.id);
    return def ? { ...clone(def), expiresSec:state.event.pending.expiresSec } : null;
  }
  function chooseEvent(state, optionId, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    ensureV30(state);
    const pending = pendingEvent(state);
    if (!pending) return { ok:false, reason:'Žádná událost nečeká.' };
    const option = pending.options.find(o => o.id === optionId);
    if (!option) return { ok:false, reason:'Neznámá volba události.' };
    const key = pending.id + ':' + optionId;
    let text = '';
    if (key === 'replicators:fight') {
      const loss = rng() < 0.4 ? Math.min(3, state.reserveUnits.infantry || 0) : 0;
      state.reserveUnits.infantry -= loss; state.stats.losses += loss;
      state.morale = clamp(state.morale + 4, 10, 100);
      addResourceCapped(state, 'naquadah', 400);
      text = 'Replikátoři zničeni. Kořist 400 Naq, morálka +4' + (loss ? ', ztráty ' + loss + ' pěchoty.' : ', bez ztrát.');
    } else if (key === 'replicators:study') {
      state.techFragments += 4; state.scienceBankSec = num(state.scienceBankSec) + 600;
      state.morale = clamp(state.morale - 2, 10, 100);
      text = 'Studium Replikátorů: +4 fragmenty a výzkumný bonus 10 min, morálka −2.';
    } else if (key === 'replicators:ignore') {
      state.morale = clamp(state.morale - 5, 10, 100); text = 'Replikátoři zmizeli, lidé jsou znepokojeni. Morálka −5.';
    } else if (key === 'tokraAgent:pay') {
      if (state.resources.naquadah < 300) return { ok:false, reason:'Zaplatit agentovi vyžaduje 300 Naq.' };
      state.resources.naquadah -= 300; state.techFragments += 2;
      state.aiFactions.forEach(f => { f.relation = clamp(f.relation + 5, -100, 100); });
      text = "Tok'ra agent pomohl: vztahy se všemi +5, +2 fragmenty.";
    } else if (key === 'tokraAgent:refuse') text = 'Agent odešel bez následků.';
    else if (key === 'colonyUnrest:invest') {
      if (state.resources.naquadah < 400 || state.resources.trinium < 200)
        return { ok:false, reason:'Investice vyžaduje 400 Naq a 200 Tri.' };
      state.resources.naquadah -= 400; state.resources.trinium -= 200;
      state.morale = clamp(state.morale + 8, 10, 100); text = 'Investice uklidnila kolonii. Morálka +8.';
    } else if (key === 'colonyUnrest:suppress') {
      state.morale = clamp(state.morale - 8, 10, 100); addResourceCapped(state, 'naquadah', 200);
      text = 'Nepokoje potlačeny. Morálka −8, +200 Naq.';
    } else if (key === 'colonyUnrest:listen') {
      state.morale = clamp(state.morale + 2, 10, 100); text = 'Kolonisté byli vyslechnuti. Morálka +2.';
    } else if (key === 'solarStorm:shield') {
      if (state.resources.energy < 30) return { ok:false, reason:'Ochrana před bouří vyžaduje 30 energie.' };
      state.resources.energy -= 30; state.morale = clamp(state.morale + 2, 10, 100);
      text = 'Bouře prošla bez škod. Morálka +2.';
    } else if (key === 'solarStorm:ride') {
      const lostN = Math.min(state.resources.naquadah, 300);
      const lostT = Math.min(state.resources.trinium, 150);
      state.resources.naquadah -= lostN; state.resources.trinium -= lostT;
      state.morale = clamp(state.morale - 4, 10, 100);
      text = 'Bouře poškodila zásoby: −' + Math.round(lostN) + ' Naq, −' + Math.round(lostT) + ' Tri, morálka −4.';
    } else if (key === 'ancientDiscovery:study') {
      ensureCampaign(state).ascension.artifacts += 1; state.techFragments += 3;
      text = 'Antické zařízení prostudováno: artefakt +1, fragmenty +3.';
    } else if (key === 'ancientDiscovery:sell') {
      addResourceCapped(state, 'naquadah', 700); addResourceCapped(state, 'trinium', 350);
      text = 'Nález prodán: +700 Naq a +350 Tri.';
    } else if (key === 'refugees:accept') {
      if (state.resources.naquadah < 250) return { ok:false, reason:'Přijetí uprchlíků vyžaduje 250 Naq na zásoby.' };
      state.resources.naquadah -= 250; state.morale = clamp(state.morale + 6, 10, 100);
      const home = playerPlanets(state)[0]; if (home) home.population += 3;
      text = 'Uprchlíci přijati. Morálka +6, obyvatelé domova +3 tis.';
    } else if (key === 'refugees:turn') {
      state.morale = clamp(state.morale - 5, 10, 100); text = 'Uprchlíci odmítnuti. Morálka −5.';
    } else return { ok:false, reason:'Neznámá volba události.' };
    state.event.pending = null;
    state.event.cooldownSec = Math.round((2700 + rng() * 2700) / difficultyDef(state).eventFreq);
    state.event.history.unshift({ title:pending.title, text });
    state.event.history = state.event.history.slice(0, 20);
    state.stats.eventsResolved++;
    pushMessage(state, null, 'Událost: ' + pending.title, text, 'event');
    return { ok:true, text };
  }
  function gainEquipment(state, rng) {
    ensureV30(state);
    const key = EQUIPMENT_KEYS[Math.floor(rng() * EQUIPMENT_KEYS.length) % EQUIPMENT_KEYS.length];
    state.equipmentInventory[key] = (state.equipmentInventory[key] || 0) + 1;
    return key;
  }
  function equipHero(state, heroId, itemKey) {
    ensureV30(state);
    const hero = (state.heroes || []).find(h => h.id === heroId);
    const item = EQUIPMENT[itemKey];
    if (!hero || !item) return { ok:false, reason:'Hrdina nebo vybavení nebylo nalezeno.' };
    if (!(state.equipmentInventory[itemKey] > 0)) return { ok:false, reason:'Toto vybavení nemáš v inventáři.' };
    const old = hero.equipment[item.slot];
    if (old === itemKey) return { ok:false, reason:'Hrdina už toto vybavení má.' };
    state.equipmentInventory[itemKey]--;
    if (!state.equipmentInventory[itemKey]) delete state.equipmentInventory[itemKey];
    if (old) state.equipmentInventory[old] = (state.equipmentInventory[old] || 0) + 1;
    hero.equipment[item.slot] = itemKey;
    return { ok:true, text:hero.name + ' má vybavení ' + item.name + ' (' + item.desc + ').' };
  }
  function unequipHero(state, heroId, slot) {
    ensureV30(state);
    const hero = (state.heroes || []).find(h => h.id === heroId);
    if (!hero || !hero.equipment[slot]) return { ok:false, reason:'V tomto slotu nic není.' };
    const itemKey = hero.equipment[slot];
    delete hero.equipment[slot];
    state.equipmentInventory[itemKey] = (state.equipmentInventory[itemKey] || 0) + 1;
    return { ok:true, text:EQUIPMENT[itemKey].name + ' vráceno do inventáře.' };
  }
  function injureHero(state, hero, sec, events) {
    if (!hero || num(hero.injuredSec) > 0) return false;
    hero.injuredSec = sec || 1800;
    const text = hero.name + ' byl zraněn a odpočívá ' + Math.ceil(hero.injuredSec / 60) +
      ' min. Do té doby nedává bonusy.';
    pushMessage(state, null, 'Zraněný hrdina', text, 'warning');
    if (events) events.push(text);
    return true;
  }
  function useHeroAbility(state, heroId, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    ensureV30(state);
    const hero = (state.heroes || []).find(h => h.id === heroId);
    if (!hero) return { ok:false, reason:'Hrdina nebyl nalezen.' };
    if (hero.injuredSec > 0)
      return { ok:false, reason:hero.name + ' je zraněný, odpočinek ještě ' + Math.ceil(hero.injuredSec / 60) + ' min.' };
    if (hero.abilityCooldownSec > 0)
      return { ok:false, reason:'Schopnost se nabíjí, zbývá ' + Math.ceil(hero.abilityCooldownSec / 60) + ' min.' };
    const ability = HERO_ABILITIES[hero.role];
    let text = '';
    if (hero.role === 'engineer') {
      playerPlanets(state).forEach(p => p.buildQueue.forEach(q => { q.remainingSec = Math.max(5, q.remainingSec - 600); }));
      state.researchQueue.forEach(q => { q.remainingSec = Math.max(5, q.remainingSec - 600); });
      text = hero.name + ': fronty staveb a výzkumu zkráceny o 10 min.';
    } else if (hero.role === 'commander') {
      state.morale = clamp(state.morale + 10, 10, 100); state.buffs.attackSec = 1800;
      text = hero.name + ': morálka +10 a útok flotil +15 % na 30 min.';
    } else if (hero.role === 'diplomat') {
      state.aiFactions.forEach(f => { f.relation = clamp(f.relation + 6, -100, 100); });
      state.buffs.tradeSec = 1800;
      text = hero.name + ': vztahy se všemi +6 a obchod +15 % na 30 min.';
    } else if (hero.role === 'governor') {
      state.buffs.productionSec = 1800; addResourceCapped(state, 'naquadah', 300);
      text = hero.name + ': produkce +15 % na 30 min a +300 Naq.';
    } else {
      state.techFragments += 3;
      state.resources.energy = clamp(state.resources.energy + 30, 0, energyCapacity(state));
      text = hero.name + ': +3 fragmenty a +30 energie.';
      if (rng() < 0.5) {
        const itemKey = gainEquipment(state, rng);
        text += ' Našel vybavení ' + EQUIPMENT[itemKey].name + '.';
      }
    }
    hero.abilityCooldownSec = ability.cooldownSec;
    gainHeroXp(state, [hero.role], 15);
    pushMessage(state, null, 'Schopnost: ' + ability.name, text, 'event');
    return { ok:true, text, ability:ability.name };
  }
  /* ---------- Notifikace v33: kategorie, tichý režim, deduplikace ---------- */
  const NOTIFICATION_CATEGORIES = {
    attacks:'Útoky a sklizeň Wraithů', missions:'Dokončené mise a expedice',
    buildings:'Stavby, výzkum a výroba', messages:'Zprávy, nabídky a události',
    tasks:'Úkoly a úspěchy'
  };
  function defaultNotificationSettings() {
    return { attacks:true, missions:true, buildings:false, messages:true, tasks:false,
      quietEnabled:true, quietStart:22, quietEnd:7, criticalAttacks:true };
  }
  function normalizeNotificationSettings(src) {
    const d = defaultNotificationSettings();
    const o = src && typeof src === 'object' ? src : {};
    Object.keys(NOTIFICATION_CATEGORIES).forEach(k => { d[k] = o[k] === undefined ? d[k] : o[k] === true; });
    d.quietEnabled = o.quietEnabled === undefined ? d.quietEnabled : o.quietEnabled === true;
    d.criticalAttacks = o.criticalAttacks === undefined ? d.criticalAttacks : o.criticalAttacks === true;
    d.quietStart = clamp(Math.floor(num(o.quietStart, d.quietStart)), 0, 23);
    d.quietEnd = clamp(Math.floor(num(o.quietEnd, d.quietEnd)), 0, 23);
    return d;
  }
  function classifyNotification(text) {
    const t = String(text || '');
    if (/sklizeň|míří na|radar|útok|napadl|převor|odtržení|ztracena|padla|replikátor|nákaza|asimil/i.test(t)) return 'attacks';
    if (/základna Antiků|stopa|Dakara/i.test(t)) return 'messages';
    if (/^Stavba dokončena|^Výroba dokončena|^Výzkum dokončen/i.test(t)) return 'buildings';
    if (/úkol|úspěch|milník|odměna/i.test(t)) return 'tasks';
    if (/nabídka|zpráva|událost|navrhují|diplomat|nová rasa|rozhodnutí čeká/i.test(t)) return 'messages';
    if (/mise|expedice|průzkum|koloniz|flotila|bitv|vrátil|dorazil/i.test(t)) return 'missions';
    return null;
  }
  function notificationDecision(state, category, nowMs, critical) {
    ensureV30(state, nowMs);
    const n = state.settings.notifications;
    if (!NOTIFICATION_CATEGORIES[category] || !n[category])
      return { notify:false, reason:'category-off' };
    if (n.quietEnabled && !(critical && n.criticalAttacks)) {
      const hour = new Date(nowMs || Date.now()).getHours();
      const quiet = n.quietStart === n.quietEnd ? false
        : n.quietStart < n.quietEnd ? hour >= n.quietStart && hour < n.quietEnd
        : hour >= n.quietStart || hour < n.quietEnd;
      if (quiet) return { notify:false, reason:'quiet' };
    }
    return { notify:true, reason:'ok' };
  }
  /* Každá událost jen jednou, i po reloadu: klíč se uloží do savu. */
  function claimNotification(state, key, nowMs) {
    ensureV30(state, nowMs);
    const k = String(key || '').slice(0, 180);
    if (!k || state.notificationSeen[k]) return false;
    state.notificationSeen[k] = Math.floor(nowMs || Date.now());
    const keys = Object.keys(state.notificationSeen);
    if (keys.length > 240) keys.sort((a, b) => state.notificationSeen[a] - state.notificationSeen[b])
      .slice(0, keys.length - 240).forEach(old => delete state.notificationSeen[old]);
    return true;
  }
  function setNotificationSetting(state, key, value) {
    ensureV30(state);
    const n = state.settings.notifications;
    if (Object.keys(NOTIFICATION_CATEGORIES).includes(key) ||
        ['quietEnabled','criticalAttacks'].includes(key)) n[key] = value === true;
    else if (key === 'quietStart' || key === 'quietEnd')
      n[key] = clamp(Math.floor(num(value, n[key])), 0, 23);
    else return { ok:false, reason:'Neznámé nastavení notifikací.' };
    return { ok:true, notifications:clone(n) };
  }
  function setDifficulty(state, difficultyId, forNext) {
    ensureV30(state);
    if (!DIFFICULTIES[difficultyId]) return { ok:false, reason:'Neznámá obtížnost.' };
    if (forNext && !state.needsRaceChoice) {
      state.nextDifficulty = difficultyId;
      return { ok:true, text:'Obtížnost pro další hru: ' + DIFFICULTIES[difficultyId].name + '.' };
    }
    state.difficulty = difficultyId; state.nextDifficulty = difficultyId;
    return { ok:true, text:'Obtížnost: ' + DIFFICULTIES[difficultyId].name + '.' };
  }
  function setSetting(state, key, value) {
    ensureV30(state);
    if (!['sound','vibration'].includes(key)) return { ok:false, reason:'Neznámé nastavení.' };
    state.settings[key] = value === true;
    return { ok:true, settings:clone(state.settings) };
  }
  function newGamePlus(state, config, nowMs) {
    ensureV30(state, nowMs);
    const campaignWon = ensureCampaign(state).destiny.won;
    if (!state.victory.achieved && !campaignWon)
      return { ok:false, reason:'New Game+ se odemkne po vítězství impéria nebo kampaně Destiny.' };
    const next = createInitialState(config, nowMs || Date.now());
    next.ngPlus = state.ngPlus + 1;
    next.difficulty = state.nextDifficulty || state.difficulty;
    next.nextDifficulty = next.difficulty;
    next.settings = clone(state.settings);
    next.achievementsClaimed = clone(state.achievementsClaimed);
    ensureSeason(state, nowMs);
    next.season = defaultSeason(nowMs || Date.now(), state.season.number, state.season.legacy);
    next.season.history = clone(state.season.history);
    next.resources.naquadah += 500 * next.ngPlus;
    next.resources.trinium += 300 * next.ngPlus;
    next.techFragments += 3 * next.ngPlus;
    ensureV30(next, nowMs);
    return { ok:true, state:next,
      text:'New Game+ ' + next.ngPlus + ': úspěchy zachovány, startovní bonus +' +
        (500 * next.ngPlus) + ' Naq, +' + (300 * next.ngPlus) + ' Tri a +' +
        (3 * next.ngPlus) + ' fragmentů. Zvol si rasu.' };
  }
  function processV30(state, elapsedSec, rng, events) {
    ensureV30(state);
    if (elapsedSec <= 0) return;
    ['attackSec','tradeSec','productionSec'].forEach(k => {
      state.buffs[k] = Math.max(0, state.buffs[k] - elapsedSec); });
    (state.heroes || []).forEach(h => {
      h.abilityCooldownSec = Math.max(0, num(h.abilityCooldownSec) - elapsedSec);
      if (num(h.injuredSec) > 0) {
        h.injuredSec = Math.max(0, h.injuredSec - elapsedSec);
        if (!h.injuredSec) {
          const text = h.name + ' se uzdravil a znovu dává bonusy.';
          pushMessage(state, null, 'Hrdina uzdraven', text, 'event');
          if (events) events.push(text);
        }
      }
    });
    if (state.event.pending) {
      state.event.pending.expiresSec -= elapsedSec;
      if (state.event.pending.expiresSec <= 0) {
        const def = EVENT_DEFS.find(e => e.id === state.event.pending.id);
        state.event.pending = null;
        state.event.cooldownSec = 2700;
        state.morale = clamp(state.morale - 2, 10, 100);
        const text = 'Událost ' + (def ? def.title : '') + ' vypršela bez rozhodnutí. Morálka −2.';
        state.event.history.unshift({ title:def ? def.title : 'Událost', text });
        if (events) events.push(text);
      }
    } else if (state.raceId && state.ageSec > 900) {
      state.event.cooldownSec -= elapsedSec;
      if (state.event.cooldownSec <= 0) spawnEvent(state, rng, events);
    }
    checkVictory(state, events);
  }

  /* ---------- v34: Živá galaxie + Sezóny a vítězství ----------
     AI rasy válčí a spojují se mezi sebou, rada hlasuje, oběti žádají o pomoc.
     Sezóna dává týdnu cíl a konec; odkaz je trvalý, ale se stropem. */
  const SEASON_DAYS = 7;
  const SEASON_THEMES = [
    { id:'hegemony', name:'Sezóna hegemonie', goal:'hegemony', goalLabel:'Hegemonie planet',
      rule:'Produkce +15 %, ale AI je útočnější.', modifier:{ production:0.15, aiAggression:0.15 } },
    { id:'threat', name:'Sezóna hrozby', goal:'victories', goalLabel:'Vyhrané bitvy a obrany',
      rule:'Obrana planet +15 %, války AI jsou častější.', modifier:{ defense:0.15, warChance:0.15 } },
    { id:'research', name:'Sezóna poznání', goal:'research', goalLabel:'Nové úrovně výzkumu',
      rule:'Věda +20 %.', modifier:{ science:0.20 } },
    { id:'diplomacy', name:'Sezóna diplomacie', goal:'alliances', goalLabel:'Pakty a aliance',
      rule:'Obchodní trasy +25 %, rada zasedá častěji.', modifier:{ trade:0.25, council:0.5 } },
    { id:'expansion', name:'Sezóna expanze', goal:'planets', goalLabel:'Tvé planety',
      rule:'Lety flotil o 15 % rychlejší.', modifier:{ travel:0.15 } }
  ];
  const LEGACY_PERKS = {
    production:{ name:'Odkaz těžařů', desc:'Produkce +3 % za úroveň' },
    science:{ name:'Odkaz vědců', desc:'Věda +3 % za úroveň' },
    defense:{ name:'Odkaz obránců', desc:'Obrana planet +3 % za úroveň' },
    trade:{ name:'Odkaz obchodníků', desc:'Obchodní trasy +4 % za úroveň' },
    start:{ name:'Odkaz zakladatelů', desc:'Start sezóny +400 Naq a +250 Tri za úroveň' }
  };
  const LEGACY_PERK_MAX = 3, LEGACY_TOTAL_MAX = 6;
  const COUNCIL_KINDS = {
    sanctions:'Sankce proti agresorovi', embargo:'Obchodní embargo',
    aid:'Pomoc napadené rase', recognize:'Uznání nové rasy',
    weaponsBan:'Zákaz těžkých zbraní'
  };
  function seasonTheme(id) { return SEASON_THEMES.find(t => t.id === id) || SEASON_THEMES[0]; }
  function defaultGalaxy() {
    return { wars:[], blocs:[], playerBlocId:null, council:{ pending:null, cooldownSec:3600, history:[] },
      requests:[], news:[], seq:1, timerSec:0, embargo:{} };
  }
  function seasonBaseline(state) {
    const stats = (state && state.stats) || {};
    return { hegemony: state ? hegemonyPercent(state) : 0,
      victories: num(stats.battlesWon) + num(stats.defenseWins),
      research: state ? playerResearchTotal(state) : 0,
      alliances: state ? state.aiFactions.filter(f => ['trade','alliance'].includes(f.status)).length : 0,
      planets: state ? playerPlanets(state).length : 1,
      builds:num(stats.builds), trades:num(stats.trades), expeditions:num(stats.expeditions) };
  }
  function defaultSeason(nowMs, number, legacy) {
    const now = nowMs || Date.now();
    const numSeason = Math.max(1, Math.floor(num(number, 1)));
    return { number:numSeason, themeId:SEASON_THEMES[(numSeason - 1) % SEASON_THEMES.length].id,
      mode:'season', startedAtMs:now, endsAtMs:now + SEASON_DAYS * 86400000,
      baseline:null, claimedSubgoals:{}, summary:null,
      legacy: legacy && typeof legacy === 'object'
        ? { points:Math.max(0, Math.floor(num(legacy.points))),
            perks:Object.assign({}, legacy.perks || {}) }
        : { points:0, perks:{} },
      history:[] };
  }
  function ensureGalaxy(state) {
    if (!state.galaxy || typeof state.galaxy !== 'object') state.galaxy = defaultGalaxy();
    const g = state.galaxy;
    const validRace = id => !!raceById(id, state);
    g.wars = Array.isArray(g.wars) ? g.wars.filter(w => w && validRace(w.a) && validRace(w.b) && w.a !== w.b)
      .slice(0, 6).map(w => ({ id:Math.max(1, Math.floor(num(w.id, 1))), a:w.a, b:w.b,
        frontPlanetId: state.planets.some(p => p.id === w.frontPlanetId) ? w.frontPlanetId : null,
        scoreA:clamp(Math.round(num(w.scoreA)), 0, 999), scoreB:clamp(Math.round(num(w.scoreB)), 0, 999),
        lossesA:clamp(Math.round(num(w.lossesA)), 0, 100000), lossesB:clamp(Math.round(num(w.lossesB)), 0, 100000),
        ageSec:clamp(Math.round(num(w.ageSec)), 0, 864000) })) : [];
    g.blocs = Array.isArray(g.blocs) ? g.blocs.filter(b => b && Array.isArray(b.members))
      .slice(0, 5).map(b => ({ id:String(b.id || ('bloc-' + Math.floor(num(b.seq, 1)))).slice(0, 30),
        name:String(b.name || 'Mocenský blok').slice(0, 50),
        members:b.members.filter(id => id === state.raceId || validRace(id)).slice(0, 8) }))
      .filter(b => b.members.length >= 2) : [];
    g.playerBlocId = g.blocs.some(b => b.id === g.playerBlocId && b.members.includes(state.raceId))
      ? g.playerBlocId : null;
    if (!g.council || typeof g.council !== 'object') g.council = { pending:null, cooldownSec:3600, history:[] };
    const cp = g.council.pending;
    g.council.pending = (cp && COUNCIL_KINDS[cp.kind] && validRace(cp.targetRaceId) && num(cp.expiresSec) > 0)
      ? { id:Math.max(1, Math.floor(num(cp.id, 1))), kind:cp.kind, targetRaceId:cp.targetRaceId,
          proposerRaceId: validRace(cp.proposerRaceId) ? cp.proposerRaceId : null,
          expiresSec:clamp(Math.round(num(cp.expiresSec)), 1, 86400),
          aiYes:clamp(Math.floor(num(cp.aiYes)), 0, 30), aiNo:clamp(Math.floor(num(cp.aiNo)), 0, 30),
          playerVote: ['yes','no'].includes(cp.playerVote) ? cp.playerVote : null,
          effect:String(cp.effect || '').slice(0, 220) } : null;
    g.council.cooldownSec = clamp(Math.round(num(g.council.cooldownSec, 3600)), 0, 86400);
    g.council.history = Array.isArray(g.council.history)
      ? g.council.history.filter(h => h && typeof h === 'object').slice(0, 12)
          .map(h => ({ title:String(h.title || '').slice(0, 80), text:String(h.text || '').slice(0, 260) })) : [];
    g.requests = Array.isArray(g.requests)
      ? g.requests.filter(r => r && validRace(r.fromRaceId) && num(r.expiresSec) > 0).slice(0, 3)
          .map(r => ({ id:Math.max(1, Math.floor(num(r.id, 1))),
            kind:['aid','refugees','betrayal','threat'].includes(r.kind) ? r.kind : 'aid',
            fromRaceId:r.fromRaceId, againstRaceId: validRace(r.againstRaceId) ? r.againstRaceId : null,
            warId: r.warId ? Math.floor(num(r.warId)) : null,
            expiresSec:clamp(Math.round(num(r.expiresSec)), 1, 86400),
            title:String(r.title || 'Žádost o pomoc').slice(0, 80),
            text:String(r.text || '').slice(0, 280) })) : [];
    g.news = Array.isArray(g.news)
      ? g.news.filter(n => n && typeof n === 'object').slice(0, 30)
          .map(n => ({ id:Math.max(1, Math.floor(num(n.id, 1))), time:num(n.time, Date.now()),
            title:String(n.title || '').slice(0, 90), text:String(n.text || '').slice(0, 300),
            kind:String(n.kind || 'galaxy').slice(0, 20),
            raceId: validRace(n.raceId) ? n.raceId : null,
            planetId: state.planets.some(p => p.id === n.planetId) ? n.planetId : null,
            needsDecision:n.needsDecision === true })) : [];
    const oldEmbargo = g.embargo && typeof g.embargo === 'object' ? g.embargo : {};
    g.embargo = {};
    Object.keys(oldEmbargo).forEach(id => {
      if (validRace(id) && num(oldEmbargo[id]) > 0) g.embargo[id] = clamp(Math.round(num(oldEmbargo[id])), 1, 86400);
    });
    g.seq = Math.max(1, Math.floor(num(g.seq, 1)),
      g.news.reduce((s, n) => Math.max(s, n.id + 1), 1),
      g.wars.reduce((s, w) => Math.max(s, w.id + 1), 1));
    g.timerSec = clamp(Math.round(num(g.timerSec)), 0, 3600);
    return g;
  }
  function ensureSeason(state, nowMs) {
    const now = nowMs || state.lastTickAt || Date.now();
    if (!state.season || typeof state.season !== 'object') state.season = defaultSeason(now, 1);
    const s = state.season;
    s.number = clamp(Math.floor(num(s.number, 1)), 1, 999);
    if (!SEASON_THEMES.some(t => t.id === s.themeId))
      s.themeId = SEASON_THEMES[(s.number - 1) % SEASON_THEMES.length].id;
    s.mode = ['season','ended','free'].includes(s.mode) ? s.mode : 'season';
    s.startedAtMs = num(s.startedAtMs, now) || now;
    s.endsAtMs = num(s.endsAtMs, s.startedAtMs + SEASON_DAYS * 86400000) || (now + SEASON_DAYS * 86400000);
    if (!s.baseline || typeof s.baseline !== 'object') s.baseline = seasonBaseline(state);
    const base = seasonBaseline(state);
    Object.keys(base).forEach(k => { s.baseline[k] = clamp(num(s.baseline[k], base[k]), 0, 1000000); });
    if (!s.claimedSubgoals || typeof s.claimedSubgoals !== 'object') s.claimedSubgoals = {};
    Object.keys(s.claimedSubgoals).forEach(k => { if (s.claimedSubgoals[k] !== true) delete s.claimedSubgoals[k]; });
    if (!s.legacy || typeof s.legacy !== 'object') s.legacy = { points:0, perks:{} };
    s.legacy.points = clamp(Math.floor(num(s.legacy.points)), 0, 999);
    if (!s.legacy.perks || typeof s.legacy.perks !== 'object') s.legacy.perks = {};
    let total = 0;
    Object.keys(LEGACY_PERKS).forEach(k => {
      s.legacy.perks[k] = clamp(Math.floor(num(s.legacy.perks[k])), 0, LEGACY_PERK_MAX);
      total += s.legacy.perks[k];
    });
    if (total > LEGACY_TOTAL_MAX) { /* strop proti power creepu: ořízni od konce */
      Object.keys(LEGACY_PERKS).reverse().forEach(k => {
        while (total > LEGACY_TOTAL_MAX && s.legacy.perks[k] > 0) { s.legacy.perks[k]--; total--; }
      });
    }
    s.history = Array.isArray(s.history)
      ? s.history.filter(h => h && typeof h === 'object').slice(0, 12)
          .map(h => ({ number:clamp(Math.floor(num(h.number, 1)), 1, 999),
            theme:String(h.theme || '').slice(0, 60), result:String(h.result || '').slice(0, 200) })) : [];
    if (s.summary && typeof s.summary !== 'object') s.summary = null;
    return s;
  }
  function legacyTotal(state) {
    const perks = (state.season && state.season.legacy && state.season.legacy.perks) || {};
    return Object.keys(LEGACY_PERKS).reduce((sum, k) => sum + clamp(Math.floor(num(perks[k])), 0, LEGACY_PERK_MAX), 0);
  }
  function seasonLegacyFactor(state, kind) {
    const season = state && state.season;
    let factor = 1;
    if (season && season.mode === 'season') {
      const mod = seasonTheme(season.themeId).modifier || {};
      if (mod[kind]) factor *= 1 + mod[kind];
    }
    const perks = (season && season.legacy && season.legacy.perks) || {};
    const per = { production:0.03, science:0.03, defense:0.03, trade:0.04 }[kind] || 0;
    factor *= 1 + per * clamp(Math.floor(num(perks[kind])), 0, LEGACY_PERK_MAX);
    return factor;
  }
  function seasonGoalTarget(state) {
    const s = ensureSeason(state);
    const base = s.baseline;
    switch (seasonTheme(s.themeId).goal) {
      case 'hegemony': return Math.min(60, Math.max(35, base.hegemony + 10));
      case 'victories': return base.victories + 5;
      case 'research': return base.research + 8;
      case 'alliances': return Math.min(8, Math.max(3, base.alliances + 2));
      case 'planets': return Math.min(state.planets.length, base.planets + 3);
      default: return base.hegemony + 10;
    }
  }
  function seasonGoalValue(state) {
    const goal = seasonTheme(ensureSeason(state).themeId).goal;
    const now = seasonBaseline(state);
    return goal === 'hegemony' ? now.hegemony : goal === 'victories' ? now.victories
      : goal === 'research' ? now.research : goal === 'alliances' ? now.alliances : now.planets;
  }
  function seasonSubgoals(state) {
    const s = ensureSeason(state);
    const now = seasonBaseline(state);
    const defs = [
      { id:'builds', name:'Postav nebo vylepši 6 budov', value:now.builds - s.baseline.builds, target:6, reward:{ naquadah:500, trinium:250 } },
      { id:'trades', name:'Uzavři 4 obchody', value:now.trades - s.baseline.trades, target:4, reward:{ naquadah:400 } },
      { id:'expeditions', name:'Dokonči 3 expedice', value:now.expeditions - s.baseline.expeditions, target:3, reward:{ fragments:3 } },
      { id:'research', name:'Dokonči 4 výzkumy', value:now.research - s.baseline.research, target:4, reward:{ trinium:350, fragments:2 } }
    ];
    return defs.map(d => ({ ...d, value:Math.max(0, Math.floor(d.value)),
      done:d.value >= d.target, claimed:s.claimedSubgoals[d.id] === true }));
  }
  function seasonStatus(state, nowMs) {
    const s = ensureSeason(state, nowMs);
    const now = nowMs || Date.now();
    const theme = seasonTheme(s.themeId);
    const target = seasonGoalTarget(state);
    const value = seasonGoalValue(state);
    const baseValue = theme.goal === 'hegemony' ? s.baseline.hegemony
      : theme.goal === 'victories' ? s.baseline.victories
      : theme.goal === 'research' ? s.baseline.research
      : theme.goal === 'alliances' ? s.baseline.alliances : s.baseline.planets;
    const progress = target > baseValue
      ? clamp((value - baseValue) / (target - baseValue), 0, 1)
      : (value >= target ? 1 : clamp(value / Math.max(1, target), 0, 1));
    const day = clamp(Math.floor((now - s.startedAtMs) / 86400000) + 1, 1, SEASON_DAYS);
    const subgoals = seasonSubgoals(state);
    return { number:s.number, theme, mode:s.mode, day, days:SEASON_DAYS,
      endsAtMs:s.endsAtMs, remainingMs:Math.max(0, s.endsAtMs - now),
      goalLabel:theme.goalLabel, value, target, progress, goalDone:value >= target,
      subgoals, nextSubgoal:subgoals.find(x => !x.claimed) || null,
      legacy:s.legacy, legacyTotal:legacyTotal(state), summary:s.summary, history:s.history };
  }
  function claimSeasonSubgoal(state, id) {
    const sub = seasonSubgoals(state).find(x => x.id === id);
    if (!sub) return { ok:false, reason:'Dílčí cíl nebyl nalezen.' };
    if (sub.claimed) return { ok:false, reason:'Odměna už byla vyzvednuta.' };
    if (!sub.done) return { ok:false, reason:'Dílčí cíl ještě není hotový (' + sub.value + '/' + sub.target + ').' };
    state.season.claimedSubgoals[id] = true;
    const granted = grantReward(state, sub.reward);
    return { ok:true, reward:granted, text:'Sezónní cíl splněn: ' + sub.name + '. Odměna ' + rewardText(granted) + '.' };
  }
  function finishSeason(state, nowMs, events) {
    const s = ensureSeason(state, nowMs);
    if (s.mode !== 'season') return null;
    const status = seasonStatus(state, nowMs);
    const ranking = raceRanking(state, 'score');
    const subDone = status.subgoals.filter(x => x.done).length;
    const points = subDone + (status.goalDone ? 3 : status.progress >= 0.5 ? 1 : 0);
    s.legacy.points += points;
    s.mode = 'ended';
    s.summary = { number:s.number, theme:status.theme.name, goalDone:status.goalDone,
      progress:Math.round(status.progress * 100), value:status.value, target:status.target,
      rank:ranking.playerRank, races:ranking.total, subgoalsDone:subDone,
      points, perkChosen:false,
      offeredPerks:Object.keys(LEGACY_PERKS).filter(k => (s.legacy.perks[k] || 0) < LEGACY_PERK_MAX)
        .slice(0, 3) };
    if (!s.summary.offeredPerks.length) s.summary.offeredPerks = Object.keys(LEGACY_PERKS).slice(0, 3);
    s.history.unshift({ number:s.number, theme:status.theme.name,
      result:(status.goalDone ? 'cíl splněn' : 'cíl ' + s.summary.progress + ' %') +
        ', pořadí ' + ranking.playerRank + '/' + ranking.total + ', +' + points + ' bodů odkazu' });
    s.history = s.history.slice(0, 12);
    const text = 'Sezóna ' + s.number + ' (' + status.theme.name + ') skončila: ' +
      (status.goalDone ? 'hlavní cíl splněn' : 'hlavní cíl na ' + s.summary.progress + ' %') +
      ', pořadí ' + ranking.playerRank + ' z ' + ranking.total +
      '. Získáváš ' + points + ' bodů odkazu – vyber si trvalý bonus na Domů.';
    pushMessage(state, null, 'Konec sezóny', text, 'event');
    pushGalaxyNews(state, 'Konec sezóny ' + s.number, text, 'season', null, null, true);
    if (events) events.push(text);
    return s.summary;
  }
  function chooseLegacyPerk(state, perkId) {
    const s = ensureSeason(state);
    if (!LEGACY_PERKS[perkId]) return { ok:false, reason:'Neznámý bonus odkazu.' };
    if (s.mode !== 'ended' || !s.summary || s.summary.perkChosen)
      return { ok:false, reason:'Bonus odkazu se vybírá po konci sezóny.' };
    if ((s.legacy.perks[perkId] || 0) >= LEGACY_PERK_MAX)
      return { ok:false, reason:'Tento bonus už je na maximu.' };
    if (legacyTotal(state) >= LEGACY_TOTAL_MAX)
      return { ok:false, reason:'Odkaz je na stropu ' + LEGACY_TOTAL_MAX + ' úrovní, další bonus už se nevejde.' };
    s.legacy.perks[perkId] = (s.legacy.perks[perkId] || 0) + 1;
    s.summary.perkChosen = true;
    return { ok:true, text:'Odkaz posílen: ' + LEGACY_PERKS[perkId].name +
      ' úroveň ' + s.legacy.perks[perkId] + ' (' + LEGACY_PERKS[perkId].desc + ').' };
  }
  function continueFreePlay(state) {
    const s = ensureSeason(state);
    s.mode = 'free'; s.summary = null;
    return { ok:true, text:'Pokračuješ volně bez sezóny. Novou sezónu můžeš začít kdykoli na Domů.' };
  }
  function startNextSeason(state, config, nowMs) {
    const s = ensureSeason(state, nowMs);
    const now = nowMs || Date.now();
    const next = createInitialState(config, now);
    next.difficulty = state.nextDifficulty || state.difficulty;
    next.nextDifficulty = next.difficulty;
    next.settings = clone(state.settings);
    next.achievementsClaimed = clone(state.achievementsClaimed);
    next.ngPlus = state.ngPlus || 0;
    next.worldSeed = sanitizeSeed((state.worldSeed ^ Math.imul(s.number + 1, 2654435761)) >>> 0, now);
    next.season = defaultSeason(now, s.number + 1, s.legacy);
    next.season.history = clone(s.history);
    const startLvl = clamp(Math.floor(num(s.legacy.perks.start)), 0, LEGACY_PERK_MAX);
    next.resources.naquadah += 400 * startLvl;
    next.resources.trinium += 250 * startLvl;
    ensureV30(next, now); ensureGalaxy(next); ensureSeason(next, now);
    return { ok:true, state:next,
      text:'Sezóna ' + next.season.number + ': ' + seasonTheme(next.season.themeId).name +
        '. Odkaz, úspěchy a nastavení zůstávají. Zvol si rasu.' };
  }
  function pushGalaxyNews(state, title, text, kind, raceId, planetId, needsDecision) {
    const g = ensureGalaxy(state);
    const item = { id:g.seq++, time:Date.now(), title:String(title).slice(0, 90),
      text:String(text).slice(0, 300), kind:kind || 'galaxy',
      raceId:raceId || null, planetId:planetId || null, needsDecision:needsDecision === true };
    g.news.unshift(item); g.news = g.news.slice(0, 30);
    return item;
  }
  function blocOf(state, raceId) {
    return ensureGalaxy(state).blocs.find(b => b.members.includes(raceId)) || null;
  }
  function playerBlocAllies(state) {
    const bloc = blocOf(state, state.raceId);
    return bloc ? bloc.members.filter(id => id !== state.raceId) : [];
  }
  function joinBloc(state, blocId) {
    const g = ensureGalaxy(state);
    const bloc = g.blocs.find(b => b.id === blocId);
    if (!bloc) return { ok:false, reason:'Blok nebyl nalezen.' };
    if (bloc.members.includes(state.raceId)) return { ok:false, reason:'V tomto bloku už jsi.' };
    const hostile = bloc.members.find(id => { const f = factionOf(state, id); return f && f.status === 'war'; });
    if (hostile) return { ok:false, reason:'S členem bloku ' + (raceById(hostile, state) || {}).name + ' jsi ve válce.' };
    const old = blocOf(state, state.raceId);
    if (old) old.members = old.members.filter(id => id !== state.raceId);
    /* blocOf znovu normalizuje galaxii, proto blok najdi znovu na aktuálním objektu. */
    const current = g.blocs.find(b => b.id === blocId);
    current.members.push(state.raceId);
    g.playerBlocId = current.id;
    current.members.forEach(id => { const f = factionOf(state, id);
      if (f) f.relation = clamp(f.relation + 8, -100, 100); });
    const text = 'Přidal ses k bloku ' + bloc.name + '. Členové ti pomáhají v obraně a obchodu, společní nepřátelé tě berou vážněji.';
    pushGalaxyNews(state, 'Vstup do bloku', text, 'bloc', null, null, false);
    return { ok:true, text };
  }
  function leaveBloc(state) {
    const g = ensureGalaxy(state);
    const bloc = blocOf(state, state.raceId);
    if (!bloc) return { ok:false, reason:'V žádném bloku nejsi.' };
    bloc.members = bloc.members.filter(id => id !== state.raceId);
    g.playerBlocId = null;
    bloc.members.forEach(id => { const f = factionOf(state, id);
      if (f) f.relation = clamp(f.relation - 6, -100, 100); });
    return { ok:true, text:'Opustil jsi blok ' + bloc.name + '. Vztahy s bývalými spojenci klesly.' };
  }
  function galaxyStatus(state) {
    const g = ensureGalaxy(state);
    const decisions = [];
    if (g.council.pending) decisions.push({ kind:'council',
      title:'Rada hlasuje: ' + COUNCIL_KINDS[g.council.pending.kind],
      text:g.council.pending.effect, expiresSec:g.council.pending.expiresSec });
    g.requests.forEach(r => decisions.push({ kind:'request', id:r.id, title:r.title,
      text:r.text, expiresSec:r.expiresSec, raceId:r.fromRaceId }));
    return { wars:g.wars, blocs:g.blocs, playerBlocId:g.playerBlocId,
      council:g.council, requests:g.requests, news:g.news, decisions,
      topNews:g.news.slice().sort((a, b) =>
        (b.needsDecision ? 1 : 0) - (a.needsDecision ? 1 : 0) || b.id - a.id).slice(0, 3) };
  }
  function voteCouncil(state, choice) {
    const g = ensureGalaxy(state);
    const pending = g.council.pending;
    if (!pending) return { ok:false, reason:'Rada právě o ničem nehlasuje.' };
    if (!['yes','no'].includes(choice)) return { ok:false, reason:'Hlasuj ano, nebo ne.' };
    pending.playerVote = choice;
    return resolveCouncil(state, []);
  }
  function resolveCouncil(state, events) {
    const g = ensureGalaxy(state);
    const pending = g.council.pending;
    if (!pending) return { ok:false, reason:'Rada právě o ničem nehlasuje.' };
    const yes = pending.aiYes + (pending.playerVote === 'yes' ? 2 : 0);
    const no = pending.aiNo + (pending.playerVote === 'no' ? 2 : 0);
    const passed = yes > no;
    const target = factionOf(state, pending.targetRaceId);
    const targetName = (raceById(pending.targetRaceId, state) || {}).name || 'rasa';
    let effect = 'Návrh neprošel (' + yes + ' : ' + no + '), nic se nemění.';
    if (passed && target) {
      if (pending.kind === 'sanctions') {
        target.power = Math.max(50, Math.round(target.power * 0.88));
        effect = 'Sankce prošly (' + yes + ' : ' + no + '): síla rasy ' + targetName + ' klesla o 12 %.';
      } else if (pending.kind === 'embargo') {
        g.embargo[pending.targetRaceId] = 7200;
        effect = 'Embargo prošlo (' + yes + ' : ' + no + '): ' + targetName + ' 2 hodiny neobchoduje a roste pomaleji.';
      } else if (pending.kind === 'aid') {
        target.power += 180;
        const war = g.wars.find(w => w.a === pending.targetRaceId || w.b === pending.targetRaceId);
        if (war) { if (war.a === pending.targetRaceId) war.scoreA += 2; else war.scoreB += 2; }
        effect = 'Pomoc prošla (' + yes + ' : ' + no + '): ' + targetName + ' dostala posily a její fronta sílí.';
      } else if (pending.kind === 'recognize') {
        target.relation = clamp(target.relation + 15, -100, 100);
        if (target.status === 'war') setDiplomacy(state, target, 'neutral', 10);
        effect = 'Rada uznala rasu ' + targetName + ' (' + yes + ' : ' + no + '), vztahy se zlepšily.';
      } else if (pending.kind === 'weaponsBan') {
        state.aiFactions.forEach(f => { f.power = Math.max(50, Math.round(f.power * 0.95)); });
        effect = 'Zákaz těžkých zbraní prošel (' + yes + ' : ' + no + '): všechny AI flotily oslabily o 5 %.';
      }
      if (pending.playerVote === 'yes' && ['sanctions','embargo'].includes(pending.kind))
        target.relation = clamp(target.relation - 10, -100, 100);
      if (pending.playerVote === 'yes' && ['aid','recognize'].includes(pending.kind))
        target.relation = clamp(target.relation + 10, -100, 100);
    }
    g.council.history.unshift({ title:COUNCIL_KINDS[pending.kind] + ' – ' + targetName, text:effect });
    g.council.history = g.council.history.slice(0, 12);
    g.council.pending = null;
    g.council.cooldownSec = 5400;
    pushGalaxyNews(state, 'Rada rozhodla', effect, 'council', pending.targetRaceId, null, false);
    pushMessage(state, pending.targetRaceId, 'Galaktická rada', effect, 'diplomacy');
    if (events) events.push(effect);
    return { ok:true, passed, text:effect };
  }
  function answerRequest(state, requestId, optionId) {
    const g = ensureGalaxy(state);
    const req = g.requests.find(r => r.id === Number(requestId));
    if (!req) return { ok:false, reason:'Žádost už neplatí.' };
    const faction = factionOf(state, req.fromRaceId);
    const name = (raceById(req.fromRaceId, state) || {}).name || 'rasa';
    const war = g.wars.find(w => w.id === req.warId);
    let text = '';
    if (optionId === 'resources') {
      if (state.resources.naquadah < 400 || state.resources.trinium < 200)
        return { ok:false, reason:'Potřebuješ 400 Naq a 200 Tri.' };
      state.resources.naquadah -= 400; state.resources.trinium -= 200;
      if (faction) { faction.power += 150; faction.relation = clamp(faction.relation + 18, -100, 100); }
      if (war) { if (war.a === req.fromRaceId) war.scoreA += 3; else war.scoreB += 3; }
      state.morale = clamp(state.morale + 3, 10, 100);
      text = 'Poslal jsi suroviny rase ' + name + '. Jejich fronta sílí a vztahy rostou.';
    } else if (optionId === 'fleet') {
      const power = playerPower(state);
      if (power < 400) return { ok:false, reason:'Tvá flotila je zatím slabá (síla aspoň 400).' };
      if (faction) { faction.power += 260; faction.relation = clamp(faction.relation + 25, -100, 100);
        if (faction.status !== 'alliance') setDiplomacy(state, faction, 'alliance', 15); }
      if (war) { if (war.a === req.fromRaceId) war.scoreA += 5; else war.scoreB += 5; }
      state.morale = clamp(state.morale + 5, 10, 100);
      text = 'Tvá flotila pomohla rase ' + name + '. Stali jste se spojenci a válka se obrací.';
    } else if (optionId === 'refuse') {
      if (faction) faction.relation = clamp(faction.relation - 14, -100, 100);
      state.morale = clamp(state.morale - 3, 10, 100);
      text = 'Odmítl jsi pomoc rase ' + name + '. Vztahy klesly.';
    } else return { ok:false, reason:'Neznámá volba.' };
    g.requests = g.requests.filter(r => r.id !== req.id);
    pushGalaxyNews(state, 'Rozhodnutí: ' + req.title, text, 'request', req.fromRaceId, null, false);
    recordAction(state, 'event', 1);
    return { ok:true, text };
  }
  function startAiWar(state, rng, events) {
    const g = ensureGalaxy(state);
    if (g.wars.length >= 3) return false;
    const candidates = state.aiFactions.filter(f => {
      const def = raceById(f.raceId, state);
      return def && state.planets.some(p => p.status === 'ai' && p.ownerRaceId === f.raceId);
    });
    if (candidates.length < 2) return false;
    const seasonMod = state.season && state.season.mode === 'season'
      ? (seasonTheme(state.season.themeId).modifier.warChance || 0) : 0;
    for (let attempt = 0; attempt < 6; attempt++) {
      const a = candidates[Math.floor(rng() * candidates.length)];
      const b = candidates[Math.floor(rng() * candidates.length)];
      if (!a || !b || a.raceId === b.raceId) continue;
      if (g.wars.some(w => [w.a, w.b].includes(a.raceId) && [w.a, w.b].includes(b.raceId))) continue;
      const blocA = blocOf(state, a.raceId), blocB = blocOf(state, b.raceId);
      if (blocA && blocB && blocA.id === blocB.id) continue;
      const defA = raceById(a.raceId, state);
      if (rng() > defA.aggression + seasonMod) continue;
      const front = state.planets.find(p => p.status === 'ai' && p.ownerRaceId === b.raceId) || null;
      const war = { id:g.seq++, a:a.raceId, b:b.raceId, frontPlanetId:front ? front.id : null,
        scoreA:0, scoreB:0, lossesA:0, lossesB:0, ageSec:0 };
      g.wars.push(war);
      const text = defA.name + ' vyhlásili válku rase ' + (raceById(b.raceId, state) || {}).name +
        (front ? ', fronta u planety ' + front.name : '') + '.';
      pushGalaxyNews(state, 'Válka ras', text, 'war', a.raceId, war.frontPlanetId, false);
      pushMessage(state, a.raceId, 'Válka ras', text, 'warning');
      if (events) events.push(text);
      /* Oběť může požádat hráče o pomoc. */
      if (!g.requests.length && rng() < 0.75) {
        g.requests.push({ id:g.seq++, kind:'aid', fromRaceId:b.raceId, againstRaceId:a.raceId,
          warId:war.id, expiresSec:3600,
          title:'Žádost o pomoc: ' + (raceById(b.raceId, state) || {}).name,
          text:(raceById(b.raceId, state) || {}).name + ' čelí útoku rasy ' + defA.name +
            ' a žádají o suroviny, nebo flotilu. Rozhodni do hodiny.' });
        pushGalaxyNews(state, 'Žádost o pomoc', g.requests[g.requests.length - 1].text,
          'request', b.raceId, war.frontPlanetId, true);
      }
      return true;
    }
    return false;
  }
  function progressAiWars(state, rng, events) {
    const g = ensureGalaxy(state);
    g.wars = g.wars.filter(war => {
      war.ageSec += 300;
      const fa = factionOf(state, war.a), fb = factionOf(state, war.b);
      if (!fa || !fb) return false;
      const nameA = (raceById(war.a, state) || {}).name || war.a;
      const nameB = (raceById(war.b, state) || {}).name || war.b;
      const strengthA = fa.power * (0.8 + rng() * 0.4);
      const strengthB = fb.power * (0.8 + rng() * 0.4);
      const lossA = Math.round(15 + rng() * 35), lossB = Math.round(15 + rng() * 35);
      fa.power = Math.max(50, fa.power - lossA); fb.power = Math.max(50, fb.power - lossB);
      war.lossesA += lossA; war.lossesB += lossB;
      if (strengthA > strengthB) war.scoreA++; else war.scoreB++;
      const front = state.planets.find(p => p.id === war.frontPlanetId);
      const leader = war.scoreA > war.scoreB ? war.a : war.scoreB > war.scoreA ? war.b : null;
      if (leader && Math.abs(war.scoreA - war.scoreB) >= 3 && front && front.status === 'ai'
          && front.ownerRaceId !== leader) {
        const loserPlanets = state.planets.filter(p => p.status === 'ai' && p.ownerRaceId === front.ownerRaceId);
        if (loserPlanets.length > 1) {
          const former = front.ownerRaceId;
          front.ownerRaceId = leader;
          front.defensePower = Math.max(80, Math.round(front.defensePower * 0.7));
          const text = (raceById(leader, state) || {}).name + ' dobyli planetu ' + front.name +
            ' od rasy ' + (raceById(former, state) || {}).name + ' (skóre války ' +
            war.scoreA + ' : ' + war.scoreB + ').';
          pushGalaxyNews(state, 'Fronta se posunula', text, 'war', leader, front.id, false);
          if (events) events.push(text);
          const nextFront = state.planets.find(p => p.status === 'ai' &&
            (p.ownerRaceId === war.a || p.ownerRaceId === war.b) && p.id !== front.id);
          war.frontPlanetId = nextFront ? nextFront.id : front.id;
          war.scoreA = Math.floor(war.scoreA / 2); war.scoreB = Math.floor(war.scoreB / 2);
        }
      }
      const exhausted = fa.power <= 90 || fb.power <= 90;
      if (war.ageSec >= 7200 || exhausted || Math.abs(war.scoreA - war.scoreB) >= 6) {
        const winner = war.scoreA === war.scoreB ? null : war.scoreA > war.scoreB ? nameA : nameB;
        const text = 'Válka ' + nameA + ' × ' + nameB + ' skončila příměřím' +
          (winner ? ', navrch měla rasa ' + winner : '') + ' (skóre ' + war.scoreA + ' : ' + war.scoreB +
          ', ztráty ' + war.lossesA + ' / ' + war.lossesB + ').';
        pushGalaxyNews(state, 'Příměří', text, 'war', war.a, war.frontPlanetId, false);
        pushMessage(state, war.a, 'Příměří', text, 'diplomacy');
        if (events) events.push(text);
        return false;
      }
      return true;
    });
  }
  function formBloc(state, rng, events) {
    const g = ensureGalaxy(state);
    if (g.blocs.length >= 3) return false;
    const peaceful = state.aiFactions.filter(f => {
      const def = raceById(f.raceId, state);
      return def && def.aggression < 0.6 && !blocOf(state, f.raceId);
    });
    if (peaceful.length < 2) return false;
    const first = peaceful[Math.floor(rng() * peaceful.length)];
    const second = peaceful.find(f => f.raceId !== first.raceId);
    if (!second) return false;
    const names = ['Blok Svobodných světů', 'Galaktická dohoda', 'Obranný pakt hvězd', 'Rada míru'];
    const bloc = { id:'bloc-' + (g.seq++), name:names[g.blocs.length % names.length],
      members:[first.raceId, second.raceId] };
    g.blocs.push(bloc);
    const text = (raceById(first.raceId, state) || {}).name + ' a ' +
      (raceById(second.raceId, state) || {}).name + ' založili ' + bloc.name +
      '. Můžeš se přidat v AI → Rasy.';
    pushGalaxyNews(state, 'Nový mocenský blok', text, 'bloc', first.raceId, null, false);
    if (events) events.push(text);
    return true;
  }
  function spawnCouncil(state, rng, events) {
    const g = ensureGalaxy(state);
    if (g.council.pending || !state.aiFactions.length) return false;
    const war = g.wars[0];
    const newRace = (state.newRaces || [])[0];
    let kind, targetId;
    if (newRace && rng() < 0.4) { kind = 'recognize'; targetId = newRace.id; }
    else if (war) {
      kind = ['sanctions','embargo','aid'][Math.floor(rng() * 3)];
      targetId = kind === 'aid' ? war.b : war.a;
    } else {
      kind = rng() < 0.5 ? 'weaponsBan' : 'embargo';
      const strongest = state.aiFactions.slice().sort((a, b) => b.power - a.power)[0];
      targetId = strongest.raceId;
    }
    const target = factionOf(state, targetId);
    if (!target) return false;
    let aiYes = 0, aiNo = 0;
    state.aiFactions.forEach(f => {
      if (f.raceId === targetId) { aiNo++; return; }
      const def = raceById(f.raceId, state);
      const sympathy = kind === 'aid' || kind === 'recognize'
        ? (def && def.diplomacy > 0.9 ? 0.7 : 0.4)
        : (def && def.aggression < 0.5 ? 0.65 : 0.35);
      if (rng() < sympathy) aiYes++; else aiNo++;
    });
    const targetName = (raceById(targetId, state) || {}).name || targetId;
    const effects = {
      sanctions:'Pokud projde, síla rasy ' + targetName + ' klesne o 12 %.',
      embargo:'Pokud projde, ' + targetName + ' 2 hodiny neobchoduje a roste pomaleji.',
      aid:'Pokud projde, ' + targetName + ' dostane posily a její fronta sílí.',
      recognize:'Pokud projde, vztahy s rasou ' + targetName + ' se zlepší a válka s ní skončí.',
      weaponsBan:'Pokud projde, všechny AI flotily oslabí o 5 % (cíleno na nejsilnější: ' + targetName + ').'
    };
    g.council.pending = { id:g.seq++, kind, targetRaceId:targetId,
      proposerRaceId:null, expiresSec:3600, aiYes, aiNo, playerVote:null, effect:effects[kind] };
    const text = 'Galaktická rada hlasuje: ' + COUNCIL_KINDS[kind] + ' (' + targetName + '). ' +
      effects[kind] + ' Předběžně ' + aiYes + ' pro, ' + aiNo + ' proti; tvůj hlas má váhu 2.';
    pushGalaxyNews(state, 'Hlasování rady', text, 'council', targetId, null, true);
    pushMessage(state, targetId, 'Galaktická rada', text, 'diplomacy');
    if (events) events.push(text);
    return true;
  }
  function spawnCrisisRequest(state, rng, events) {
    const g = ensureGalaxy(state);
    if (g.requests.length >= 2 || !state.aiFactions.length) return false;
    const friendly = state.aiFactions.filter(f => f.status !== 'war');
    if (!friendly.length) return false;
    const faction = friendly[Math.floor(rng() * friendly.length)];
    const name = (raceById(faction.raceId, state) || {}).name || faction.raceId;
    const kinds = [
      { kind:'refugees', title:'Uprchlíci: ' + name,
        text:'Uprchlíci z rasy ' + name + ' žádají o zásoby a útočiště. Pomoc zvedne morálku i vztahy.' },
      { kind:'threat', title:'Společná hrozba: ' + name,
        text:name + ' hlásí společnou hrozbu na hranici a žádají o společnou flotilu, nebo zásoby.' },
      { kind:'betrayal', title:'Zrada spojence: ' + name,
        text:'Spojenci rasy ' + name + ' je zradili. Žádají o pomoc, než padne jejich obrana.' }
    ];
    const pick = kinds[Math.floor(rng() * kinds.length)];
    g.requests.push({ id:g.seq++, kind:pick.kind, fromRaceId:faction.raceId,
      againstRaceId:null, warId:null, expiresSec:3600, title:pick.title, text:pick.text });
    pushGalaxyNews(state, pick.title, pick.text, 'request', faction.raceId, null, true);
    if (events) events.push(pick.text);
    return true;
  }
  function processGalaxy(state, elapsedSec, rng, events, nowMs) {
    if (!state.raceId || state.needsRaceChoice) return;
    const g = ensureGalaxy(state);
    ensureSeason(state, nowMs);
    /* Embargo a expirace rozhodnutí běží podle herního času, offline strop je v ticku. */
    Object.keys(g.embargo).forEach(id => {
      g.embargo[id] = Math.max(0, num(g.embargo[id]) - elapsedSec);
      if (!g.embargo[id]) delete g.embargo[id];
    });
    if (g.council.pending) {
      g.council.pending.expiresSec -= elapsedSec;
      if (g.council.pending.expiresSec <= 0) resolveCouncil(state, events);
    } else g.council.cooldownSec = Math.max(0, g.council.cooldownSec - elapsedSec);
    g.requests = g.requests.filter(req => {
      req.expiresSec -= elapsedSec;
      if (req.expiresSec > 0) return true;
      const faction = factionOf(state, req.fromRaceId);
      if (faction) faction.relation = clamp(faction.relation - 6, -100, 100);
      const text = 'Žádost rasy ' + ((raceById(req.fromRaceId, state) || {}).name || '') +
        ' vypršela bez odpovědi. Vztahy klesly.';
      pushGalaxyNews(state, 'Žádost vypršela', text, 'request', req.fromRaceId, null, false);
      if (events) events.push(text);
      return false;
    });
    /* Dění galaxie po 5 minutách herního času, nejvýš 12 kroků najednou,
       ať offline návrat nezpůsobí nekontrolovaný snowball. */
    g.timerSec += elapsedSec;
    let steps = 0;
    while (g.timerSec >= 300 && steps < 12) {
      g.timerSec -= 300; steps++;
      progressAiWars(state, rng, events);
      const roll = rng();
      if (roll < 0.30) startAiWar(state, rng, events);
      else if (roll < 0.42) formBloc(state, rng, events);
      else if (roll < 0.52 && g.council.cooldownSec <= 0) spawnCouncil(state, rng, events);
      else if (roll < 0.62) spawnCrisisRequest(state, rng, events);
      else if (roll < 0.70) {
        /* Zrada: spojenec hráče s nízkými vztahy pakt zruší, ale s varováním ve zprávách. */
        const ally = state.aiFactions.find(f => f.status === 'alliance' && f.relation < 0);
        if (ally) {
          setDiplomacy(state, ally, 'neutral', -10);
          const text = (raceById(ally.raceId, state) || {}).name +
            ' zrušili alianci s tebou kvůli nízkým vztahům. Neútočí, ale už nepomohou.';
          pushGalaxyNews(state, 'Zrada spojence', text, 'bloc', ally.raceId, null, true);
          pushMessage(state, ally.raceId, 'Aliance zrušena', text, 'warning');
          if (events) events.push(text);
        }
      }
    }
    if (g.timerSec > 3600) g.timerSec = 3600;
    /* Konec sezóny podle reálného času; offline čas se počítá, nic se nemaže. */
    if (state.season.mode === 'season' && nowMs && nowMs >= state.season.endsAtMs)
      finishSeason(state, nowMs, events);
  }

  /* ---------- v35: Nové světy + Správci + Výzvy bez serveru ----------
     B: mlha a procedurální sektory ze seedu savu (strop 9 sektorů / 18 planet).
     C: guvernéři staví/vyrábějí/zkoumají podle plánu a rezervy, nikdy diplomacie/útoky.
     D: kódy výzvy a výsledku s kontrolním součtem, bez účtů a serveru. */
  const GENERATED_PLANET_MAX = 18;
  const PLANET_TYPES = ['těžební','průmyslová','pouštní','vojenská','výzkumná','oceánská','zemědělská','lesní','posvátná'];
  const SECTORS = [
    { id:'mw-aurelia', galaxy:'Mléčná dráha', name:'Sektor Aurelia', x:12, y:56, risk:'low' },
    { id:'mw-kael', galaxy:'Mléčná dráha', name:'Sektor Kael', x:56, y:62, risk:'medium' },
    { id:'mw-veyra', galaxy:'Mléčná dráha', name:'Sektor Veyra', x:94, y:58, risk:'high' },
    { id:'peg-lantea-edge', galaxy:'Pegasus', name:'Lantejský okraj', x:10, y:52, risk:'low' },
    { id:'peg-genii-deep', galaxy:'Pegasus', name:'Hlubina Genii', x:48, y:60, risk:'medium' },
    { id:'peg-wraith-reach', galaxy:'Pegasus', name:'Dosah Wraithů', x:92, y:54, risk:'high' },
    { id:'ida-asgard-shade', galaxy:'Ida', name:'Stín Asgardů', x:14, y:58, risk:'low' },
    { id:'ida-deep', galaxy:'Ida', name:'Hlubina Idy', x:52, y:62, risk:'medium' },
    { id:'ida-replicator', galaxy:'Ida', name:'Replikátorský okraj', x:90, y:56, risk:'high' }
  ];
  function hashString(str) {
    let h = 2166136261 >>> 0;
    const text = String(str || '');
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function sanitizeSeed(value, fallbackMs) {
    const n = Math.floor(num(value));
    if (n > 0) return n >>> 0;
    return (hashString('stellar-' + Math.floor(num(fallbackMs, Date.now()))) || 123456789) >>> 0;
  }
  function seededRng(seed) {
    let a = sanitizeSeed(seed, 1) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function defaultExploration() { return { discovered:[], probesSent:0, discoveries:0 }; }
  function ensureExploration(state) {
    state.worldSeed = sanitizeSeed(state.worldSeed, state.createdAt);
    if (!state.exploration || typeof state.exploration !== 'object') state.exploration = defaultExploration();
    const e = state.exploration;
    e.discovered = Array.isArray(e.discovered)
      ? e.discovered.filter((id, i, arr) => SECTORS.some(x => x.id === id) && arr.indexOf(id) === i).slice(0, SECTORS.length)
      : [];
    /* Objevený sektor bez planet (poškozený save) se deterministicky dogeneruje. */
    e.discovered.forEach(id => {
      if (!state.planets.some(pl => pl.sectorId === id) &&
          state.planets.filter(pl => pl.generated).length < GENERATED_PLANET_MAX)
        generateSectorPlanets(state, SECTORS.find(x => x.id === id)).forEach(pl => state.planets.push(pl));
    });
    e.probesSent = clamp(Math.floor(num(e.probesSent)), 0, 10000);
    e.discoveries = clamp(Math.floor(num(e.discoveries, e.discovered.length)), 0, SECTORS.length);
    return e;
  }
  const GEN_NAME_A = ['Astra','Bel','Cor','Dra','Ely','Fen','Gal','Hel','Ith','Kel','Lor','Mir','Nor','Ost','Pel','Ryn','Sel','Tor','Vel','Zan'];
  const GEN_NAME_B = ['ara','ion','os','ek','ia','un','ath','or','is','ea'];
  function generateSectorPlanets(state, sector) {
    if (!sector) return [];
    const rng = seededRng((state.worldSeed ^ hashString(sector.id)) >>> 0);
    const taken = new Set(state.planets.map(pl => pl.name));
    const aiRaces = RACES.filter(r => r.id !== state.raceId);
    const planets = [];
    for (let i = 0; i < 2; i++) {
      let name = '';
      for (let guard = 0; guard < 40 && !name; guard++) {
        const candidate = GEN_NAME_A[Math.floor(rng() * GEN_NAME_A.length)] +
          GEN_NAME_B[Math.floor(rng() * GEN_NAME_B.length)] + (guard > 12 ? ' ' + (guard - 11) : '');
        if (!taken.has(candidate)) name = candidate;
      }
      if (!name) name = sector.name + ' ' + (i + 1);
      taken.add(name);
      const type = PLANET_TYPES[Math.floor(rng() * PLANET_TYPES.length)];
      const bonus = {};
      if (['těžební','průmyslová','pouštní'].includes(type)) bonus.mining = Math.round((1.1 + rng() * 0.25) * 100) / 100;
      else if (['výzkumná','oceánská'].includes(type)) bonus.research = Math.round((1.1 + rng() * 0.25) * 100) / 100;
      else if (type === 'vojenská') bonus.army = Math.round((1.05 + rng() * 0.2) * 100) / 100;
      else if (type === 'posvátná') bonus.morale = 5;
      else bonus.population = Math.round((1.1 + rng() * 0.2) * 100) / 100;
      const riskBoost = sector.risk === 'high' ? 1.7 : sector.risk === 'medium' ? 1.25 : 1;
      const aiOwned = i === 1 && rng() < (sector.risk === 'high' ? 0.65 : sector.risk === 'medium' ? 0.45 : 0.25);
      const owner = aiOwned ? aiRaces[Math.floor(rng() * aiRaces.length)] : null;
      planets.push({
        id:'gen-' + sector.id + '-' + (i + 1),
        x:clamp(Math.round(sector.x + (rng() - 0.5) * 14), 4, 96),
        y:clamp(Math.round(sector.y + (rng() - 0.5) * 10), 6, 64),
        galaxy:sector.galaxy, sector:sector.name, sectorId:sector.id, generated:true,
        name, type, bonus,
        desc:'Nově objevený ' + type + ' svět v sektoru ' + sector.name + '.',
        defensePower:Math.round((55 + rng() * 150) * riskBoost * (owner ? 1.5 : 1)),
        population:Math.round(8 + rng() * 26),
        status: owner ? 'ai' : 'neutral', ownerRaceId: owner ? owner.id : null,
        scouted:false, buildings:defaultBuildings(false), buildQueue:[],
        buildsToday:0, buildDay:'', garrison:emptyUnits(),
        labSpec:null, labSpecCooldownSec:0, spec:specForPlanetType(type), specCooldownSec:0
      });
    }
    return planets;
  }
  function explorationStatus(state) {
    const e = ensureExploration(state);
    const home = homePlanet(state);
    const sectors = SECTORS.map(sector => {
      const discovered = e.discovered.includes(sector.id);
      const quote = home ? travelQuote(state, planetCoords(state, home.id),
        { x:sector.x, y:sector.y, galaxy:sector.galaxy }, { expedition:true }) : null;
      return { ...sector, discovered,
        planets: state.planets.filter(pl => pl.sectorId === sector.id).map(pl => pl.id),
        travelSec: quote ? quote.travelSec : 0, fuel: quote ? quote.fuel : 0,
        distance: quote ? quote.distance : 0, crossGalaxy: quote ? quote.crossGalaxy : false,
        probeOutbound: (state.missions || []).some(m => m.type === 'probe' && m.sectorId === sector.id && m.phase === 'outbound') };
    });
    return { seed:state.worldSeed, sectors, discoveredCount:e.discovered.length,
      totalSectors:SECTORS.length,
      generatedPlanets:state.planets.filter(pl => pl.generated).length,
      generatedMax:GENERATED_PLANET_MAX,
      next:sectors.find(x => !x.discovered) || null };
  }
  function discoverSector(state, sectorId, events, sourceLabel) {
    const e = ensureExploration(state);
    const sector = SECTORS.find(x => x.id === sectorId);
    if (!sector || e.discovered.includes(sector.id)) return null;
    if (state.planets.filter(pl => pl.generated).length >= GENERATED_PLANET_MAX) return null;
    const planets = generateSectorPlanets(state, sector)
      .filter(pl => !state.planets.some(x => x.id === pl.id));
    if (!planets.length) return null;
    planets.forEach(pl => state.planets.push(pl));
    e.discovered.push(sector.id);
    e.discoveries = e.discovered.length;
    const reward = { naquadah: sector.risk === 'high' ? 600 : sector.risk === 'medium' ? 400 : 250,
      trinium: sector.risk === 'high' ? 350 : sector.risk === 'medium' ? 220 : 140, fragments:2 };
    addResourceCapped(state, 'naquadah', reward.naquadah);
    addResourceCapped(state, 'trinium', reward.trinium);
    state.techFragments += reward.fragments;
    recordAction(state, 'discovery', 1);
    const text = 'Objeven ' + sector.name + ' (' + sector.galaxy + ')' +
      (sourceLabel ? ' – ' + sourceLabel : '') + ': planety ' +
      planets.map(pl => pl.name + (pl.status === 'ai' ? ' (drží AI)' : ' (neutrální)')).join(' a ') +
      '. Odměna ' + reward.naquadah + ' Naq, ' + reward.trinium + ' Tri, ' + reward.fragments +
      ' fragmenty. Nové světy najdeš v Planetách.';
    pushMessage(state, null, 'Nový sektor: ' + sector.name, text, 'event');
    pushMissionHistory(state, { type:'discovery', title:'Objeven ' + sector.name, text, planetId:planets[0].id, loot:reward, won:true });
    pushGalaxyNews(state, 'Objeven ' + sector.name, text, 'discovery', null, planets[0].id, false);
    if (events) events.push(text);
    gainOutpostClue(state, 'nový sektor ' + sector.name, events);
    return { ...sector, planets:planets.map(pl => pl.id), reward, text };
  }
  function discoverNextSector(state, galaxy, events, sourceLabel) {
    const e = ensureExploration(state);
    const candidates = SECTORS.filter(x => !e.discovered.includes(x.id));
    const sector = candidates.find(x => x.galaxy === galaxy) || candidates[0];
    return sector ? discoverSector(state, sector.id, events, sourceLabel) : null;
  }
  function launchProbe(state, sectorId, sourceId) {
    const e = ensureExploration(state);
    const sector = SECTORS.find(x => x.id === sectorId);
    const source = state.planets.find(p => p.id === sourceId && (p.status === 'home' || p.status === 'owned'))
      || playerPlanets(state)[0];
    if (!sector) return { ok:false, reason:'Sektor nebyl nalezen.' };
    if (e.discovered.includes(sector.id)) return { ok:false, reason:'Sektor ' + sector.name + ' už je zmapovaný.' };
    if (!source) return { ok:false, reason:'Nemáš žádnou planetu.' };
    if ((state.missions || []).some(m => m.type === 'probe' && m.sectorId === sector.id && m.phase === 'outbound'))
      return { ok:false, reason:'Sonda do sektoru ' + sector.name + ' už letí.' };
    if (!checkMissionCapacity(state)) return { ok:false, reason:'Máš příliš mnoho aktivních misí (max 6).' };
    const quote = travelQuote(state, planetCoords(state, source.id),
      { x:sector.x, y:sector.y, galaxy:sector.galaxy }, { expedition:true });
    const energyCost = 15;
    if (state.resources.energy < energyCost) return { ok:false, reason:'Sonda vyžaduje ' + energyCost + ' energie.' };
    if (state.resources.naquadah < quote.fuel) return { ok:false, reason:'Palivo na sondu: ' + quote.fuel + ' Naquadahu.' };
    state.resources.energy -= energyCost;
    state.resources.naquadah -= quote.fuel;
    e.probesSent++;
    const mission = newMission(state, { type:'probe', sourceId:source.id, targetId:null,
      sectorId:sector.id, anomalyName:sector.name, risk:sector.risk,
      targetX:sector.x, targetY:sector.y, targetGalaxy:sector.galaxy,
      travelSec:quote.travelSec, fuel:quote.fuel });
    return { ok:true, mission, sector, travelSec:quote.travelSec, fuel:quote.fuel, energyCost };
  }

  const GOVERNOR_PLANS = {
    off:{ name:'Vypnuto', desc:'Správce nic nedělá.' },
    mining:{ name:'Těžba', desc:'Doly, sklad, bydlení a brána.' },
    research:{ name:'Výzkum', desc:'Laboratoře a zázemí pro vědu.' },
    defense:{ name:'Obrana', desc:'Kasárny, loděnice a obranné budovy. Armádu správce nevyrábí.' },
    trade:{ name:'Obchod', desc:'Sklady, bydlení a produkce pro trasy.' },
    balanced:{ name:'Vyvážený', desc:'Od všeho trochu podle nejnižších úrovní. Armádu správce nevyrábí.' }
  };
  const GOVERNOR_PRIORITY = {
    mining:['powerPlant','mineNaquadah','mineTrinium','warehouse','housing','stargate','researchLab'],
    research:['powerPlant','researchLab','housing','warehouse','mineNaquadah','mineTrinium','ancientArchive','stargate'],
    defense:['powerPlant','barracks','shipyard','defensePlatform','housing','mineNaquadah','mineTrinium','warehouse'],
    trade:['warehouse','housing','mineNaquadah','mineTrinium','powerPlant','stargate','researchLab'],
    balanced:['powerPlant','housing','mineNaquadah','mineTrinium','researchLab','barracks','shipyard','warehouse','stargate']
  };
  function defaultGovernors() {
    return { planets:{}, researchBranch:'off', reserveNaquadah:500, reserveTrinium:300, timerSec:0, log:[] };
  }
  function ensureGovernors(state) {
    if (!state.governors || typeof state.governors !== 'object') state.governors = defaultGovernors();
    const g = state.governors;
    if (!g.planets || typeof g.planets !== 'object') g.planets = {};
    Object.keys(g.planets).forEach(id => {
      /* v35.1: starý plán armáda se převede na obranné budovy, jednotky už správce nevyrábí. */
      if (g.planets[id] === 'army') g.planets[id] = 'defense';
      if (!GOVERNOR_PLANS[g.planets[id]] || g.planets[id] === 'off' ||
          !state.planets.some(pl => pl.id === id)) delete g.planets[id];
    });
    g.researchBranch = ['off','military','economy','exploration'].includes(g.researchBranch) ? g.researchBranch : 'off';
    g.reserveNaquadah = clamp(Math.round(num(g.reserveNaquadah, 500)), 0, 1000000);
    g.reserveTrinium = clamp(Math.round(num(g.reserveTrinium, 300)), 0, 1000000);
    g.timerSec = clamp(num(g.timerSec), 0, 3600);
    g.log = Array.isArray(g.log) ? g.log.filter(x => x && typeof x === 'object' && !/zařadil výrobu/.test(String(x.text || ''))).slice(0, 20)
      .map(x => ({ time:num(x.time, Date.now()), text:String(x.text || '').slice(0, 220) })) : [];
    return g;
  }
  function governorPlanOf(state, planetId) {
    const g = ensureGovernors(state);
    return GOVERNOR_PLANS[g.planets[planetId]] ? g.planets[planetId] : 'off';
  }
  function setGovernor(state, planetId, plan) {
    const planet = state.planets.find(pl => pl.id === planetId);
    if (!planet || (planet.status !== 'home' && planet.status !== 'owned'))
      return { ok:false, reason:'Správce lze nastavit jen na tvé planetě.' };
    if (plan === 'army') plan = 'defense';
    if (!GOVERNOR_PLANS[plan]) return { ok:false, reason:'Neznámý plán správce.' };
    const g = ensureGovernors(state);
    if (plan === 'off') delete g.planets[planetId];
    else g.planets[planetId] = plan;
    return { ok:true, plan, text:'Správce planety ' + planet.name + ': ' + GOVERNOR_PLANS[plan].name + '.' };
  }
  function setGovernorSettings(state, settings) {
    const g = ensureGovernors(state);
    settings = settings || {};
    if (settings.reserveNaquadah !== undefined)
      g.reserveNaquadah = clamp(Math.round(num(settings.reserveNaquadah)), 0, 1000000);
    if (settings.reserveTrinium !== undefined)
      g.reserveTrinium = clamp(Math.round(num(settings.reserveTrinium)), 0, 1000000);
    if (settings.researchBranch !== undefined) {
      if (!['off','military','economy','exploration'].includes(settings.researchBranch))
        return { ok:false, reason:'Neznámá větev výzkumu pro správce.' };
      g.researchBranch = settings.researchBranch;
    }
    return { ok:true, text:'Správci: rezerva ' + g.reserveNaquadah + ' Naq / ' + g.reserveTrinium +
      ' Tri, automatický výzkum ' + (g.researchBranch === 'off' ? 'vypnutý' : TECH_BRANCHES[g.researchBranch].name) + '.' };
  }
  function governorCanAfford(state, cost) {
    const g = ensureGovernors(state);
    return state.resources.naquadah - num(cost.naquadah) >= g.reserveNaquadah &&
      state.resources.trinium - num(cost.trinium) >= g.reserveTrinium;
  }
  function governorNextBuilding(state, planet, nowMs) {
    const plan = governorPlanOf(state, planet.id);
    if (plan === 'off') return null;
    if (planet.buildQueue.length >= 2) return null; /* jeden slot nechává hráči */
    const priority = GOVERNOR_PRIORITY[plan] || [];
    const keys = plan === 'balanced'
      ? priority.slice().sort((a, b) => ((planet.buildings[a] || 0) - (planet.buildings[b] || 0)) ||
          priority.indexOf(a) - priority.indexOf(b))
      : priority;
    for (const key of keys) {
      if (buildingBlockReason(state, planet, key, nowMs, { respectEnergy:true })) continue;
      const cost = buildingCost(state, planet, key);
      if (!governorCanAfford(state, cost)) continue;
      return { building:key, cost };
    }
    return null;
  }
  function governorLog(state, text) {
    const g = ensureGovernors(state);
    g.log.unshift({ time:Date.now(), text:String(text).slice(0, 220) });
    g.log = g.log.slice(0, 20);
  }
  function processGovernors(state, elapsedSec, events, nowMs) {
    const g = ensureGovernors(state);
    if (state.needsRaceChoice) return [];
    g.timerSec += Math.max(0, num(elapsedSec));
    const actions = [];
    let steps = 0;
    while (g.timerSec >= 60 && steps < 30) {
      g.timerSec -= 60; steps++;
      let acted = false;
      /* Stavby: max jedna za planetu a krok, fronta max 2, rezerva se nikdy neporuší. */
      playerPlanets(state).forEach(planet => {
        const next = governorNextBuilding(state, planet, nowMs);
        if (!next) return;
        const r = startBuilding(state, planet.id, next.building, nowMs, { respectEnergy:true });
        if (r.ok) {
          acted = true;
          const text = 'Správce (' + planet.name + ', ' + GOVERNOR_PLANS[governorPlanOf(state, planet.id)].name +
            ') zařadil stavbu ' + BUILDINGS[next.building].name + '.';
          actions.push(text); governorLog(state, text);
        }
      });
      /* Výzkum: jen když fronta stojí, bez fragmentových technologií. */
      if (g.researchBranch !== 'off' && !(state.researchQueue || []).length && labLevels(state) >= 1) {
        const candidates = TECHS.filter(def => def.branch === g.researchBranch && !def.costF &&
            projectedResearchLevel(state, def.id) < def.maxLevel &&
            !techMissingPrereq(state, def.id, true).length)
          .map(def => ({ def, cost:researchCost(state, def.id) }))
          .filter(x => governorCanAfford(state, x.cost))
          .sort((a, b) => (a.cost.naquadah + a.cost.trinium) - (b.cost.naquadah + b.cost.trinium));
        if (candidates.length) {
          const r = enqueueResearch(state, candidates[0].def.id);
          if (r.ok) {
            acted = true;
            const text = 'Správce výzkumu zařadil ' + candidates[0].def.name + ' (' +
              TECH_BRANCHES[g.researchBranch].name + ').';
            actions.push(text); governorLog(state, text);
          }
        }
      }
      if (!acted) break;
    }
    if (g.timerSec > 3600) g.timerSec = 3600;
    state.resources.naquadah = Math.max(0, state.resources.naquadah);
    state.resources.trinium = Math.max(0, state.resources.trinium);
    if (actions.length && events)
      events.push(actions.length === 1 ? actions[0]
        : 'Správci provedli ' + actions.length + ' akcí: ' + actions[0]);
    return actions;
  }
  function governorStatus(state, nowMs) {
    const g = ensureGovernors(state);
    return { plans:GOVERNOR_PLANS, researchBranch:g.researchBranch,
      reserveNaquadah:g.reserveNaquadah, reserveTrinium:g.reserveTrinium, log:g.log,
      rows:playerPlanets(state).map(planet => {
        const plan = governorPlanOf(state, planet.id);
        const next = plan === 'off' ? null : governorNextBuilding(state, planet, nowMs);
        return { planetId:planet.id, name:planet.name, plan,
          queue:planet.buildQueue.map(q => BUILDINGS[q.building].name),
          next: plan === 'off' ? 'vypnuto'
            : next ? 'další: ' + BUILDINGS[next.building].name + ' (' + next.cost.naquadah + ' Naq / ' + next.cost.trinium + ' Tri)'
            : planet.buildQueue.length >= 2 ? 'čeká na frontu (slot pro tebe volný)'
            : 'čeká na suroviny nad rezervou, pole, energii nebo denní limit' };
      }) };
  }

  function encodeCode(prefix, payload) {
    const json = JSON.stringify(payload);
    const b64 = (typeof btoa === 'function'
      ? btoa(unescape(encodeURIComponent(json)))
      : Buffer.from(json, 'utf8').toString('base64'))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const check = hashString(prefix + '.' + b64).toString(16).padStart(8, '0');
    return prefix + '.' + b64 + '.' + check;
  }
  function decodeCode(text, prefix) {
    const raw = String(text || '').trim().replace(/\s+/g, '');
    const parts = raw.split('.');
    if (parts.length !== 3 || parts[0] !== prefix || !parts[1] || !/^[0-9a-f]{8}$/i.test(parts[2]))
      return { ok:false, reason:'Kód nemá správný tvar. Zkopíruj ho celý, včetně teček.' };
    if (hashString(prefix + '.' + parts[1]).toString(16).padStart(8, '0') !== parts[2].toLowerCase())
      return { ok:false, reason:'Kontrolní součet kódu nesedí – někde je chyba v přepisu. Hra zůstala beze změny.' };
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const json = typeof atob === 'function'
        ? decodeURIComponent(escape(atob(b64)))
        : Buffer.from(b64, 'base64').toString('utf8');
      const payload = JSON.parse(json);
      if (!payload || typeof payload !== 'object' || payload.v !== 1)
        return { ok:false, reason:'Kód je z jiné verze hry.' };
      return { ok:true, payload };
    } catch (e) {
      return { ok:false, reason:'Kód se nepodařilo přečíst. Hra zůstala beze změny.' };
    }
  }
  function createChallengeCode(state) {
    ensureExploration(state); ensureSeason(state);
    return encodeCode('SGV1', { v:1, kind:'challenge', seed:state.worldSeed,
      raceId:state.raceId, difficulty:difficultyOf(state),
      themeId:state.season.themeId, days:SEASON_DAYS });
  }
  function parseChallengeCode(text) {
    const decoded = decodeCode(text, 'SGV1');
    if (!decoded.ok) return decoded;
    const p = decoded.payload;
    if (p.kind !== 'challenge' || !raceById(p.raceId) || !DIFFICULTIES[p.difficulty] ||
        !SEASON_THEMES.some(t => t.id === p.themeId) || !(num(p.seed) > 0))
      return { ok:false, reason:'Kód výzvy obsahuje neplatné podmínky. Hra zůstala beze změny.' };
    return { ok:true, challenge:{ seed:sanitizeSeed(p.seed, 1), raceId:p.raceId,
      difficulty:p.difficulty, themeId:p.themeId, days:clamp(Math.floor(num(p.days, SEASON_DAYS)), 1, 30) } };
  }
  function startChallenge(config, codeText, nowMs, keepFrom) {
    const parsed = parseChallengeCode(codeText);
    if (!parsed.ok) return parsed;
    const now = nowMs || Date.now();
    const ch = parsed.challenge;
    const next = createInitialState(config, now, { seed:ch.seed });
    next.difficulty = ch.difficulty; next.nextDifficulty = ch.difficulty;
    if (keepFrom) {
      next.settings = clone(keepFrom.settings);
      next.achievementsClaimed = clone(keepFrom.achievementsClaimed);
    }
    next.season = defaultSeason(now, 1, keepFrom && keepFrom.season ? keepFrom.season.legacy : null);
    next.season.themeId = ch.themeId;
    next.season.endsAtMs = now + ch.days * 86400000;
    next.challenge = { seed:ch.seed, raceId:ch.raceId, difficulty:ch.difficulty,
      themeId:ch.themeId, days:ch.days, startedAtMs:now };
    ensureV30(next, now); ensureGalaxy(next); ensureSeason(next, now);
    ensureExploration(next); ensureGovernors(next);
    chooseRace(next, ch.raceId);
    return { ok:true, state:next, challenge:next.challenge,
      text:'Výzva začala: rasa ' + raceById(ch.raceId).name + ', obtížnost ' +
        DIFFICULTIES[ch.difficulty].name + ', ' + seasonTheme(ch.themeId).name +
        ', stejný seed mapy. Hodně štěstí, veliteli.' };
  }
  function ensureChallenge(state) {
    const c = state.challenge;
    if (!c || typeof c !== 'object' || !raceById(c.raceId) || !(num(c.seed) > 0)) {
      state.challenge = null; return null;
    }
    state.challenge = { seed:sanitizeSeed(c.seed, 1), raceId:c.raceId,
      difficulty:DIFFICULTIES[c.difficulty] ? c.difficulty : 'normal',
      themeId:SEASON_THEMES.some(t => t.id === c.themeId) ? c.themeId : SEASON_THEMES[0].id,
      days:clamp(Math.floor(num(c.days, SEASON_DAYS)), 1, 30),
      startedAtMs:num(c.startedAtMs, state.createdAt) || state.createdAt };
    return state.challenge;
  }
  function resultPayload(state, nowMs) {
    const status = seasonStatus(state, nowMs);
    const ranking = raceRanking(state, 'score');
    const player = ranking.rows.find(r => r.isPlayer) || { score:playerPower(state) };
    return { v:1, kind:'result', seed:state.worldSeed, raceId:state.raceId,
      difficulty:difficultyOf(state), themeId:state.season.themeId,
      season:status.number, score:Math.round(player.score), rank:ranking.playerRank,
      races:ranking.total, hegemony:Math.round(hegemonyPercent(state) * 10) / 10,
      planets:playerPlanets(state).length, goalDone:status.goalDone,
      progress:Math.round(status.progress * 100),
      ageSec:Math.floor(num(state.ageSec)),
      discovered:ensureExploration(state).discovered.length };
  }
  function createResultCode(state, nowMs) {
    return encodeCode('SGR1', resultPayload(state, nowMs));
  }
  function parseResultCode(text) {
    const decoded = decodeCode(text, 'SGR1');
    if (!decoded.ok) return decoded;
    const p = decoded.payload;
    if (p.kind !== 'result' || !raceById(p.raceId) || !Number.isFinite(p.score))
      return { ok:false, reason:'Výsledkový kód obsahuje neplatná data.' };
    return { ok:true, result:{ seed:sanitizeSeed(p.seed, 1), raceId:p.raceId,
      difficulty:DIFFICULTIES[p.difficulty] ? p.difficulty : 'normal',
      themeId:SEASON_THEMES.some(t => t.id === p.themeId) ? p.themeId : SEASON_THEMES[0].id,
      season:clamp(Math.floor(num(p.season, 1)), 1, 999),
      score:clamp(Math.round(num(p.score)), 0, 100000000),
      rank:clamp(Math.floor(num(p.rank, 0)), 0, 99), races:clamp(Math.floor(num(p.races, 0)), 0, 99),
      hegemony:clamp(num(p.hegemony), 0, 100), planets:clamp(Math.floor(num(p.planets)), 0, 99),
      goalDone:p.goalDone === true, progress:clamp(Math.round(num(p.progress)), 0, 100),
      ageSec:clamp(Math.floor(num(p.ageSec)), 0, 100000000),
      discovered:clamp(Math.floor(num(p.discovered)), 0, SECTORS.length) } };
  }
  function challengeStatus(state, nowMs) {
    return { challenge:ensureChallenge(state), code:createChallengeCode(state),
      resultCode:createResultCode(state, nowMs), result:resultPayload(state, nowMs) };
  }

  function exportSave(state, nowMs) {
    return JSON.stringify({ app: 'stellar-command', kind: 'save', version: VERSION,
      exportedAt: new Date(nowMs || Date.now()).toISOString(), state: state }, null, 2);
  }
  function importSave(config, text, nowMs) {
    let data;
    try { data = JSON.parse(String(text || '')); } catch (e) {
      return { ok: false, reason: 'Soubor/kód není platný JSON. Uložená hra zůstala beze změny.' };
    }
    const saved = data && data.app === 'stellar-command' && data.state ? data.state : data;
    const known = [VERSION, 'v35.1', 'v35', 'v34', 'v33', 'v32.1', 'v32', 'v31.1', 'v31', 'v30', 'v29.1', 'v29', 'v28', 'v27', 'v26', 'v25', 'v24', 'v23', 'v21', 'v20'];
    if (!saved || typeof saved !== 'object' || Array.isArray(saved) || !known.includes(saved.version) ||
        !Array.isArray(saved.planets) || !saved.planets.length ||
        !saved.resources || typeof saved.resources !== 'object' ||
        !Number.isFinite(saved.resources.naquadah) || !Number.isFinite(saved.resources.trinium))
      return { ok: false, reason: 'Tohle není uložená pozice Stellar Command. Uložená hra zůstala beze změny.' };
    try {
      const state = normalizeState(config, clone(saved), nowMs || Date.now());
      if (!state || !Array.isArray(state.planets) || !state.planets.length)
        return { ok: false, reason: 'Pozici se nepodařilo načíst. Uložená hra zůstala beze změny.' };
      return { ok: true, state: state, text: 'Uložená pozice byla importována.' };
    } catch (e) {
      return { ok: false, reason: 'Pozici se nepodařilo načíst. Uložená hra zůstala beze změny.' };
    }
  }
  return {
    VERSION, UNIT_KEYS, BUILDING_KEYS, RESEARCH_KEYS, LEGACY_RESEARCH_KEYS, RACES, BUILDINGS, UNITS, RESEARCH,
    TECH_BRANCHES, TECHS, TECH_BY_ID, RACE_TECHS, BRANCH_KEYS,
    DOCTRINES, DOCTRINE_CHANGE_COST, DOCTRINE_COOLDOWN_SEC, PROJECTS, PROJECT_KEYS,
    PLANET_SPECS, PLANET_SPEC_KEYS, SPEC_CHANGE_COST, SPEC_COOLDOWN_SEC, BUILD_TEMPLATES,
    STRATEGIES, PLANETS, DEFAULT_CONFIG, DAILY_BUILD_LIMIT,
    HERO_ROLES, HERO_ROLE_KEYS, HERO_NAMES, DIPLOMACY_STATES,
    clone, raceById, createInitialState, normalizeState, chooseRace, exportSave, importSave,
    playerPlanets, productionPerMinute, energyCapacity, housingCapacity, unitCapacity,
    totalUnits, upkeepPerMinute, fleetPower, defensePower, hegemony,
    buildingCost, startBuilding, demolishBuilding, applyBuildingTemplate, upgradeAllBuildings,
    allBuildQueues, buildingUpgradePreview, planetProductionBreakdown, buildingBlockReason, buildingLockReason,
    planetSpec, setPlanetSpecialization, planetFields, planetFieldsUsed, planetFieldsCapacity, planetEnergy,
    storageCapacity, storageStatus, addResourceCapped, militarySpecBonus, tradeSpecBonus, archiveLevels,
    effectiveLabLevels, aiBuildStep, researchCost, applyResearch, enqueueResearch, cancelResearch,
    researchLevel, projectedResearchLevel, hasTech, hasRaceTech, techEffects, techStatus,
    techMissingPrereq, sciencePerMinute, labLevels, isUnitUnlocked, isBuildingUnlocked, aiResearchTotal,
    recruitUnit, bulkRecruit, bulkRecruitQuote, bulkSuitablePlanets, deployUnit, colonizeCost, colonizePlanet, scoutPlanet, scoutCost, attackPlanet,
    MISSION_TYPES, RISK_LABEL, planetCoords, distanceBetween, travelQuote, missionQuote,
    launchReinforce, launchExpedition, expeditionShipsAvailable, recallMission,
    missionTargetCoords, missionProgress, homePlanet, distanceFromHome, planetList, radarPowerKnown, ensureAnomalies, processMissions,
    acceptOffer, declineOffer, haggleOffer, exchange, aiTurn, tick, unitName, exploreAnomaly,
    heroDef, heroPool, heroBonuses, activeHeroes, heroRecruitCost, recruitHero, assignHero, gainHeroXp,
    factionOf, playerPower, allRaces, registerNewRaces, spawnNewRace, supportNewRace, interveneSecession, processNewRaces, NEW_RACE_MAX, NEW_RACE_COOLDOWN_SEC, raceRanking, updateRankingSnapshot, RANKING_SORTS, tradeRoutes, tradeRouteIncome, marketPrices, marketQuote, marketTrade,
    buyUnitsFromAi, diplomacyAction,
    doctrineOf, doctrineForRace, chooseDoctrine,
    scientistTotal, scientistAllocation, scientistAssigned, scientistFree, trimScientists,
    setScientists, setLabSpecialization, labSpecLevels, branchScienceFactor, branchSpeeds,
    projectCost, projectState, investProject,
    attemptReverseEngineering, reverseCandidate,
    aiKnownTechLevel, techTradeCandidate, techExchangeQuote, buyTechFromAi,
    stealTechChance, stealTech, playerResearchTotal, researchComparison,
    CAMPAIGN, CAMPAIGN_CHOICES, defaultCampaign, ensureCampaign, campaignStage, campaignStatus,
    atlantisRequirements, launchAtlantisExpedition, atlantisDefenseBonus, boostShield, buildDrones,
    evacuatePlanet, studyArtifact, gainKnowledge, oriFaithTotal, intervenePrior, confrontOri,
    destinyRequirements, buildIcarus, chargeIcarus, dialNinthChevron, resupplyDestiny,
    chooseCampaignOption, processCampaign,
    REPLICATOR, OUTPOST_CLUE_STEPS, infectionOf, infectionTotal, replicatorAllies,
    jointDefense, gainDakaraPart, replicatorPartsNeeded, startReplicatorWave,
    processReplicators, evacuateReplicatorTarget, defendPlanet, dakaraEnergyCost,
    activateDakara, replicatorStatus, gainOutpostClue, revealOutpost,
    launchOutpostExpedition, repairOutpost, defendOutpost, outpostStatus, outpostBonus,
    DIFFICULTIES, TASK_DEFS, WEEKLY_TASK, MILESTONES, ACHIEVEMENTS, EVENT_DEFS,
    HERO_ABILITIES, EQUIPMENT, EQUIPMENT_KEYS, ensureV30, recordAction, claimTask,
    milestoneStatus, achievementStatus, claimMilestone, claimAchievement, statistics,
    hegemonyPercent, checkVictory, dismissVictory, pendingEvent, chooseEvent, spawnEvent,
    gainEquipment, equipHero, unequipHero, useHeroAbility, injureHero,
    setDifficulty, setSetting, NOTIFICATION_CATEGORIES, defaultNotificationSettings,
    normalizeNotificationSettings, classifyNotification, notificationDecision, claimNotification,
    setNotificationSetting, newGamePlus, processV30, difficultyOf,
    SEASON_THEMES, SEASON_DAYS, LEGACY_PERKS, COUNCIL_KINDS, ensureGalaxy, ensureSeason,
    seasonStatus, seasonSubgoals, claimSeasonSubgoal, finishSeason, chooseLegacyPerk,
    continueFreePlay, startNextSeason, galaxyStatus, joinBloc, leaveBloc, blocOf,
    voteCouncil, resolveCouncil, answerRequest, startAiWar, processGalaxy, seasonLegacyFactor,
    SECTORS, GENERATED_PLANET_MAX, PLANET_TYPES, explorationStatus, launchProbe, discoverSector,
    discoverNextSector, ensureExploration, seededRng, hashString,
    GOVERNOR_PLANS, governorStatus, setGovernor, setGovernorSettings, processGovernors, ensureGovernors,
    createChallengeCode, parseChallengeCode, startChallenge, createResultCode, parseResultCode,
    challengeStatus, ensureChallenge
  };
});
