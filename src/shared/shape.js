// Gives an object all its fields up front, decimals stored as decimals. A field that appears later, or turns from a whole number into a decimal in mid-battle, changes the object's hidden class
// and makes the browser throw away every compiled function that uses it: one long tick. Call at the end of a constructor; existing values stay as they are.
export const doubles = (o, ...names) => { for (const n of names) { const v = o[n] ?? 0; o[n] = .5; o[n] = v; } };
