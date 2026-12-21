export const defaultLimits = { steps: 10000, depth: 64, memoryKiB: 64, consoleKiB: 64, historyMiB: 32 }
export const maxLimits = { steps: 50000, depth: 128, memoryKiB: 64, consoleKiB: 64, historyMiB: 64 }
export type Limits = typeof defaultLimits

export function validLimits(value: unknown): value is Limits {
  return !!value && typeof value === 'object' && (Object.keys(maxLimits) as (keyof Limits)[]).every(key => {
    const n = (value as Limits)[key]
    return Number.isInteger(n) && n >= 1 && n <= maxLimits[key]
  })
}
