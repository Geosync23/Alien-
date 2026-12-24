export class Director { constructor(world) { this.world = world; this.auto = false; } setAuto(on) { this.auto = on; } tick(dt) {} }
