import { useEffect, useState } from 'react'
import type { Files } from '../examples/projects'

const prefix = 'cimulator.v1.'
export const validName = (name: string) => /^[\w-][\w. -]*\.(c|h|inc|hpp)$/.test(name)
export function validFiles(value: unknown): value is Files {
  return !!value && typeof value === 'object' && Object.hasOwn(value,'main.c') &&
    Object.keys(value).length <= 33 && Object.entries(value).every(([name, text]) => validName(name) && typeof text === 'string')
}

export function load<T>(key: string, valid: (value: unknown) => value is T): T | undefined {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(prefix + key) ?? 'null')
    if (valid(value)) return value
  } catch { /* Private browsing or malformed data. */ }
}

export function save(key: string, value: unknown) {
  try {
    if (value === undefined) localStorage.removeItem(prefix + key)
    else localStorage.setItem(prefix + key, JSON.stringify(value))
    return true
  } catch { return false }
}

// Lesson titles also identify drafts. Preserve edited programs verbatim.
export function migrateBoardLesson() {
  const old = 'Meet STM32U5'
  const current = 'Meet CIM-32'
  const draft = load('draft.' + old, validFiles)
  if (draft && !load('draft.' + current, validFiles) && save('draft.' + current, draft)) {
    save('draft.' + old, undefined)
  }
  if (load('active', (value): value is typeof old => value === old)) save('active', current)
}

export function useSetting<T extends boolean | number | string>(key: string, initial: T, allowed?: readonly T[]) {
  const [value, change] = useState<T>(() => load(key, (v): v is T =>
    typeof v === typeof initial && (!allowed || allowed.includes(v as T))) ?? initial)
  useEffect(() => { save(key, value) }, [key, value])
  return [value, change] as const
}
