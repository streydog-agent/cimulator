import type { RuntimeValue } from './Values'

export interface Scope {
  id: number
  variables: Map<string, RuntimeValue | null>
}

export function resolve(scopes: Scope[], name: string) {
  for (let i = scopes.length - 1; i >= 0; i--) {
    if (scopes[i].variables.has(name)) return scopes[i]
  }
  throw new Error(name + ' has not been declared.')
}

export function read(scopes: Scope[], name: string) {
  const value = resolve(scopes, name).variables.get(name)
  if (!value) throw new Error(name + ' was declared but has not been initialized.')
  return value
}
