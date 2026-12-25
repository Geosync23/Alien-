# Defense mode
The player defends the city against an alien commander run by the computer. Rules and numbers: `src/shared/defense.js`. Logic: `src/sim/defense.js`. Interface: `src/core/defend.js`.

## The game
1. **Menu**: "Defend the city", then a difficulty (Recruit, Commander, Last stand).
2. **Plan**: no time limit. The starting stock buys placed battalions, artillery and forward bases (`PLACE_COST`). Undo and clear refund. Unspent stock carries over.
3. **Begin**: a countdown to the first mothership (`first` seconds).
4. **War**: orders cost supplies, power and manpower (`COST`). Income per minute comes from a small base amount plus the key sites that still stand, scaled by their health and by morale. Alien losses pay salvage, so fighting well funds reinforcements.
5. **Orbital laser** comes online after `orbitalAt` seconds of war, then has a cooldown (doubled while the uplink is lost). A mothership falls after three hits (`SHIP_HITS`). A nuke aimed at a mothership strikes its hull and counts as one hit; the city below is spared, so it costs no morale. Conventional attacks strip the shield; a ship without shield needs twice as long to ready its beam.
6. **Nuke** uses all three resources, has its own unlock time and cooldown, destroys part of the city and costs morale if it does.
7. **Morale** (0 to 100) falls when key sites, bases and districts are lost and when the beam fires; rises when motherships are hit or destroyed and when battles are won. Low morale cuts income.
8. **Defeat**: morale reaches zero. Once the destroyed share of the city passes `CITY_LIMIT`, morale collapses quickly. **Victory**: every mothership of the invasion is destroyed.

Site incomes in `SITE` are relative: each map's total is scaled to `SITE_INCOME`. Sites that are buildings lose health with their cells; landmarks through `LandmarkFall`; bases also through the combat side; any site also wears down while alien troops hold it.

## Commands
`{cmd:'defense', difficulty}` start (puts the sim into planning); `{cmd:'setup', on:false}` begin. All ordinary human commands work and are charged; `orbital` without a point aims at the weakest mothership. Refused orders change nothing and report a reason. Alien commands from the player are refused.
New in every mode: `{cmd:'moveShip', x, z}` reposition the nearest mothership; `{cmd:'nuke', x?, z?}`.

## `ops.defense` (null outside this mode; with `ops`, 4 times a second)
```
{ phase: 'plan'|'countdown'|'war'|'won'|'lost', difficulty, t (s of war), first (s until the first ship, countdown only),
  res: {supplies, power, manpower}, inc: {..per minute now}, store: {..limits}, morale (0..100), destroyed (0..1), limit (0..1),
  orbital: {ready: bool, wait: s, total: s, online: bool}, nuke: {ready, wait, total, online},
  ships: {total, down, active: [{i, x, z, hits, state}], next: s until the next arrives or -1},
  sites: [{id, kind, name, x, z, r, b (building or -1), hp 0..1, lost: bool}],
  log: [{id, t, kind, name?, morale}],      // newest last, at most 12: site_lost, base_lost, beam, ship_hit, ship_down, battle_won, battle_lost, collapse, nuke_city
  refuse: {id, cmd, reason} | null,          // last refused order; reason = key of REASON
  spent: {..}, earned: {..}, kills, losses }
```
## Nuke event
`EV.NUKE`: x, y, z ground zero; a = blast radius; b = duration of the wave; c = seconds of warning before detonation. The sim separately emits BLASTWAVE, CRATER and EXPLOSION at detonation.
## Flung bodies
`FL.FLUNG` together with `FL.DYING` on H_TROOP / A_TROOP: the body is thrown through the air; y is above ground, `aimPitch` is the tumble angle in radians (continuous), until it lands and becomes an ordinary corpse.
