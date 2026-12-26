// When does wind and water take something along? Shared by the people and cars of the simulation (actors.js) and the loose bodies on the page (bodies.js), so both sides agree. No THREE, no DOM.
export const LAW = {
  wade: .12, swept: .8, press: .75 /* m2/s: depth times speed that takes the legs away */, carWet: .32, carFloat: .6,
  lean: 18, knock: 35, lift: 60, carLift: 74, stagger: .1, crouch: .26 };
const f = (s, k) => { const v = Math.sin(s * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
/** a stable random share 0..1 of thing number s */ export const luck = f;
/** does a rooted tree of trunk seed s give way? depth m, water speed m/s, wind m/s */
export const treeFalls = (s, wet, sp, wind) => wet * sp * sp > 55 + 130 * f(s, 3) || wind > 46 + 34 * f(s, 5);
