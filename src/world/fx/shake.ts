/** Global camera-shake trauma (0..1), consumed by CameraShake. */
export const shake = {
  trauma: 0,
  add(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount)
  },
}
