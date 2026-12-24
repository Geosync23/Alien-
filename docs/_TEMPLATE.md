# <Subsystem>
One paragraph: what it does and why it exists. Then these sections, in this order (skip one only if truly empty):
1. **Files**: every file, one line each: responsibility, main exports.
2. **How it works**: the design from the top down: data flow, algorithms, state, threading, units and coordinate conventions. Enough for a newcomer to change it safely.
3. **Interfaces**: what others call or read, exact signatures, field layouts, flags, events consumed and emitted, ordering and lifetime rules.
4. **Tuning knobs**: constant, file, current value, effect, safe range. This is where most future requests will land.
5. **How to extend**: step-by-step recipes for the likely next requests.
6. **Invariants and traps**: what must stay true, what breaks silently, bugs already hit and their causes, approaches tried and rejected (and why).
7. **Performance**: budgets, measured numbers with conditions, where the time/memory/triangles go, ideas not yet tried.
8. **Testing**: commands with example arguments, what a good result looks like, known failures that are expected.
9. **Known gaps**.
Rules: verify every claim against the current code (read it, do not write from memory); name functions and constants rather than line numbers; mark anything unverified as such; plain words, complete sentences; no personal details, session ids, machine paths or worker letters (say "the city generator", not "Worker A").
