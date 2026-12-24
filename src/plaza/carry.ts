import * as T from 'three'
import type { Avatar } from './avatar'
import type { Pose } from './walk'
import { bridgeHeight } from './walk'

// A cached attachment point for each player. A style's skeleton is reused as soon
// as its instance matrices have been submitted, so it cannot own the parcel.
export function attachment() {
  return { position: new T.Vector3(), rotation: new T.Quaternion() }
}
export type Attachment = ReturnType<typeof attachment>

export function reach(rig: Avatar, amount: number) {
  for (const { upper, lower } of rig.arms) {
    upper.rotation.x += (-0.94 - upper.rotation.x) * amount
    upper.rotation.z *= 1 - amount
    lower.rotation.x += (-0.72 - lower.rotation.x) * amount
  }
  rig.head.rotation.x += 0.21 * amount
}

export function grip(progress: number, reduced: boolean) {
  if (reduced) return 0
  // Take the gift from the pack ahead of launch and put the received gift away.
  const phase = Math.max(0, Math.min(1, (progress + 0.28) * 5, (1.33 - progress) * 5))
  return phase * phase * (3 - 2 * phase)
}

export function attach(out: Attachment, rig: Avatar, amount: number) {
  const { position, rotation } = out
  // Bring the box around the outside of the shoulder, avoiding the torso.
  position.set(0.56 * Math.sin(amount * Math.PI), -0.22 + amount * 0.08, -0.42 + amount * 0.9)
  position.applyMatrix4(rig.chest.matrixWorld)
  rig.chest.getWorldQuaternion(rotation)
}

export function mapAttachment(out: Attachment, pose: Pose) {
  const angle = pose.heading
  out.position.set(pose.x, bridgeHeight(pose.x, pose.z) + 0.65, pose.z)
  out.rotation.set(0, Math.sin(angle / 2), 0, Math.cos(angle / 2))
}

// Recompute the endpoints in place so a late movement update never leaves a gift behind.
export function flight(curve: T.QuadraticBezierCurve3, from: Attachment, to: Attachment) {
  const { v0: a, v1: center, v2: b } = curve
  a.copy(from.position)
  b.copy(to.position)
  const distance = Math.hypot(b.z - a.z, b.x - a.x)
  const bend = Math.min(1.91, Math.max(0.72, distance * 0.34)) / Math.max(0.01, distance)
  center.lerpVectors(a, b, 0.5)
  center.x += (b.z - a.z) * bend
  center.z -= (b.x - a.x) * bend
  center.y += Math.min((9.81 * 1.54 ** 2) / 4, 0.9 + distance * 0.82)
}
