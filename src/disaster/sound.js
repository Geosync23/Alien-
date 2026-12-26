// Sound of tsunami, tornado, earthquake, and the warning sirens.
export class DisasterAudio { static name = 'DisasterAudio'; constructor(D) { this.D = D; } update(dt, S) { } siren(on) { this.D.part.NukeAudio?.siren?.(on); } }
