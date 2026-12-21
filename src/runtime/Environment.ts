export interface Scope {
  id: number
  variables: Map<string, number>
}

export function resolve(scopes: Scope[], name: string) {
  for (let i = scopes.length - 1; i >= 0; i--) {
    const address = scopes[i].variables.get(name)
    if (address !== undefined) return address
  }
  throw new Error(name + ' has not been declared.')
}
