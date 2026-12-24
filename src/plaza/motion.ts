import type { Avatar } from './avatar'

const { sin, cos, min, max, PI } = Math
const walkWeight = (speed: number) => Math.sqrt(min(1, speed / 2.4))
const runWeight = (speed: number) => max(0, (speed - 2.4) / 3.1)
const strideLength = 1.08

export class Motion {
  private phase = 0
  private speed = 0
  private turn = 0

  update(dt: number, distanceMoved: number, turnRadians: number) {
    if (!(dt > 0)) return
    const speed = min(5.5, distanceMoved / dt)
    const ease = 1 - Math.exp(-16 * dt)
    this.speed += (speed - this.speed) * ease
    this.turn += (max(-1, min(1, turnRadians / (dt * 6))) - this.turn) * ease
    // Shorten slow steps. Above walking speed, lengthen the stride by adding flight time.
    const stride = strideLength * (walkWeight(speed) + runWeight(speed))
    if (stride > 0) this.phase = (this.phase + (speed * dt) / stride) % 1
  }

  apply(rig: Avatar, timeSeconds: number, reduced: boolean) {
    const { hips, chest, head, eyes, arms, legs } = rig
    const speed = reduced || this.speed < 0.00001 ? 0 : this.speed
    const walk = walkWeight(speed)
    const run = runWeight(speed)
    const turn = reduced ? 0 : this.turn
    const beat = this.phase * 2 * PI
    const swing = sin(beat) * walk
    const weight = cos(beat) * walk
    const idle = reduced ? 0 : 1 - walk
    const breath = sin(timeSeconds * 2.2) * idle
    const glance = sin(timeSeconds * 0.94) ** 7 * idle
    const blink = Math.abs((timeSeconds % 3.83) - 2.66)

    hips.position.y = 0.54 - walk * (0.07 + 0.008 * run + cos(beat * 2) * (0.08 * run - 0.043))
    chest.position.y = 0.1 + 0.009 * breath
    chest.rotation.set(
      0.07 * walk + 0.18 * run - 0.018 * breath,
      swing * (0.14 + 0.08 * run),
      0.065 * weight - turn * (0.05 + 0.17 * run),
    )
    head.rotation.set(
      -0.09 - chest.rotation.x * 0.8 + 0.028 * walk * sin(beat * 2),
      0.34 * glance + 0.29 * turn - chest.rotation.y * 0.75,
      -0.07 * glance - 0.4 * chest.rotation.z,
    )
    eyes.scale.y = reduced ? 1 : min(1, 0.08 + blink * 12)

    const contact = (0.27 - 0.04 * run) / (strideLength * (1 + run))
    for (let i = 0; i < 2; i++) {
      const { thigh, shin, foot } = legs[i]
      const p = (this.phase + i * 0.5) % 1
      // Travel backwards at ground speed during contact, ease forward only in the air.
      const u = max(0, min(1, (p - contact) / (1 - 2 * contact)))
      const z = (u * u * (3 - 2 * u) - p) * strideLength * (walk + run)
      const lift = sin(PI * u) * walk
      const drop = hips.position.y - 0.08 - lift * (0.13 + 0.1 * run)
      // Two equal leg segments. Close the chain at the ankle and level the shoe on contact.
      const bend = Math.acos(min(1, Math.hypot(z, drop) / 0.46))
      const angle = -Math.atan2(z, drop)
      thigh.rotation.x = angle - bend
      shin.rotation.x = 2 * bend
      foot.rotation.x = -angle - bend + lift * (0.18 + 0.42 * cos(PI * u))

      const { upper, lower, hand } = arms[i]
      const side = i * 2 - 1
      upper.rotation.set(
        0.06 + 0.23 * run + side * swing * (0.56 + 0.44 * run),
        0,
        side * (0.17 + 0.04 * walk + 0.025 * breath),
      )
      lower.rotation.set(-0.2 - 0.16 * walk - 0.64 * run - 0.13 * side * swing, 0, 0)
      hand.rotation.x = 0.1 * side * weight
    }
  }
}
