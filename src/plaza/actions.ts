import type { Avatar } from './avatar'

export const durations = { jump: 1000, wave: 1850, cheer: 2050, dance: 4000 }
export type Move = keyof typeof durations
export type Gesture = { kind: Move; at: number }

// Room membership reads can outlast a jump. Keep its original timestamp as
// the event ID on the wire, even if the local animation has already ended.
export function recentGesture(action: Gesture | undefined, now: number) {
  if (action && Object.hasOwn(durations, action.kind) && action.at <= now && now - action.at <= 4000)
    return action
}

export function activeGesture(action: Gesture | undefined, now: number) {
  if (action && Object.hasOwn(durations, action.kind)) {
    const age = now - action.at
    if (age >= 0 && age < durations[action.kind]) return action
  }
}

// Jump height is relative to the path under the avatar, including bridge slopes.
// Horizontal movement still obeys the town's obstacle and water boundaries.
export function jumpHeight(seconds: number) {
  const flight = seconds - 0.1
  return Math.max(0, 0.5 * 9.81 * flight * (0.74 - flight))
}

const { sin, cos, PI } = Math
function blend(from: number, to: number, amount: number) {
  return from + (to - from) * amount
}

// Layer a finite action on top of this frame's walk or idle pose.
export function perform(rig: Avatar, kind: Move, ageMs: number, reduced: boolean) {
  const { arms, legs, hips, chest, head } = rig
  const t = ageMs / 1000
  const weight = Math.max(0, Math.min(1, ageMs / 135, (durations[kind] - ageMs) / 165))
  if (!weight) return
  if (kind === 'wave') {
    const { upper, lower } = arms[1]
    upper.rotation.z = blend(upper.rotation.z, 2.02, weight)
    upper.rotation.x = blend(upper.rotation.x, -0.24, weight)
    lower.rotation.x = blend(lower.rotation.x, -0.38, weight)
    lower.rotation.z = weight * (0.78 + (reduced ? 0 : 0.57 * sin(t * 15)))
    head.rotation.z -= weight * 0.14
    return
  }
  const jump = kind === 'jump'
  const dance = kind === 'dance'
  const beat = reduced ? 0 : sin(PI * 4 * t)
  const air = jump && !reduced ? Math.max(0, sin((PI * (t - 0.1)) / 0.74)) : 0
  let crouch = 0
  if (!reduced) {
    if (jump) {
      // Compress on push-off and absorb the landing before straightening.
      crouch = Math.max(0, 1 - Math.abs(t - 0.065) / 0.065, 1 - Math.abs(t - 0.875) / 0.12)
    } else {
      crouch = weight * (dance ? 0.45 : 0.28) * beat ** 2
      chest.rotation.z += weight * (dance ? 0.3 : 0.09) * beat
      head.rotation.y += weight * 0.19 * cos(PI * 4 * t)
    }
  }
  chest.rotation.x += crouch * 0.28
  hips.position.y -= crouch * 0.112
  for (let i = 0; i < 2; i++) {
    const side = i * 2 - 1
    const { upper, lower } = arms[i]
    const spread = jump ? 1.28 + air * 0.76 : dance ? 1.48 + side * beat : 2.46 + 0.22 * beat
    upper.rotation.z = blend(upper.rotation.z, side * spread, weight)
    upper.rotation.x = blend(upper.rotation.x, -0.24 + crouch, weight)
    lower.rotation.x = blend(lower.rotation.x, -0.4, weight)
    const { thigh, shin, foot } = legs[i]
    const bend = Math.acos(1 - (0.112 * crouch) / 0.46)
    const lift = dance ? Math.max(0, side * beat) * weight * 0.48 : air * (0.63 + side * 0.21)
    thigh.rotation.x -= bend + lift
    shin.rotation.x += 2 * bend + 1.6 * lift
    foot.rotation.x -= bend + 0.34 * lift
  }
}
