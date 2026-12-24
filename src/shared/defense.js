// Defense mode: every rule and number both sides need. Pure data. The sim enforces it (src/sim/defense.js); the interface only displays it.
export const RES = ['supplies', 'power', 'manpower'];
// price of one order: [supplies, power, manpower]
export const COST = {
  troops: [50, 0, 90], armor: [110, 0, 30], aa: [70, 10, 15], helis: [90, 10, 15], jets: [110, 15, 20], artillery: [90, 0, 20], bombers: [170, 20, 20], fleet: [300, 60, 80],
  fob: [70, 10, 40], missiles: [110, 30, 0], orbital: [80, 200, 0], nuke: [350, 300, 150] };
// planning phase: price of one placed unit (plan palette names)
export const PLACE_COST = { infantry: [30, 0, 60], armor: [70, 0, 25], mech: [60, 0, 45], aa: [55, 5, 15], artillery: [70, 0, 20], fob: [60, 5, 30] };
export const START = { supplies: 700, power: 80, manpower: 600 }, STORE = { supplies: 1600, power: 600, manpower: 1400 }; // starting stock, storage limit
export const BASE_INCOME = { supplies: 60, power: 30, manpower: 50 }; // per minute, before sites
// key sites. morale = points lost when it falls; inc = income per minute while standing (scaled by its health)
export const SITE = {
  capitol:  { name: 'Capitol',          morale: 18, inc: {} },
  spire:    { name: 'Spire',            morale: 9, inc: {} },
  station:  { name: 'Grand Station',    morale: 5,  inc: { manpower: 25 } },
  hospital: { name: 'Hospital',         morale: 5,  inc: { manpower: 30 } },
  power:    { name: 'Power station',    morale: 5,  inc: { power: 45 } },
  port:     { name: 'Port',             morale: 5,  inc: { supplies: 60 } },
  uplink:   { name: 'Orbital uplink',   morale: 5,  inc: {} },               // lost: orbital laser cooldown doubles
  base:     { name: 'Military base',    morale: 7,  inc: { manpower: 35, supplies: 30 } } };
export const SITE_INCOME = { supplies: 200, power: 90, manpower: 170 }; // total per minute of all sites together; each map's sites are scaled to this
export const DIFF = {
  easy:   { name: 'Recruit',   ships: 1, orbitalAt: 150, orbitalCd: 70,  nukeAt: 240, nukeCd: 180, alien: .65, income: 1.3,  morale: 85, first: 75 },
  normal: { name: 'Commander', ships: 2, orbitalAt: 200, orbitalCd: 90,  nukeAt: 300, nukeCd: 220, alien: 1,   income: 1,    morale: 75, first: 60 },
  hard:   { name: 'Last stand', ships: 3, orbitalAt: 240, orbitalCd: 105, nukeAt: 360, nukeCd: 260, alien: 1.35, income: .9,  morale: 65, first: 45 } };
export const MORALE = { regen: 4, beam: -3, hit: 8, down: 25, city: 30, battle: 3 }; // regen per minute; city = points lost by the time CITY_LIMIT is reached
export const SHIP_HITS = 3;                                             // orbital strikes (or nukes underneath) to bring a mothership down
export const CITY_LIMIT = { classic: .6, metro: .35, capital: .26, mega: .2 };        // share of the city destroyed at which morale collapses
export const REASON = { cost: 'Not enough resources', locked: 'Not online yet', cooldown: 'Recharging', alien: 'The aliens command themselves', limit: 'Nothing left to send', over: 'The battle is over' };
