import { maxArrayElements, sizeOf, typeName, unqualified, isRecord, displayType } from '../Types'
import { decodeLiteral, literalByteRanges } from '../lexer/Lexer'
import type { Declaration, Expr, InitializerList, RecordLayout } from '../parser/AST'
import { fail } from './Diagnostics'

export interface RecordInitializer {
  name: string
  type: string
  offset: number
  expr?: Expr
  unions: { type: string; offset: number; member: string; width?: number }[]
}

interface Subobject extends RecordInitializer {
  dimensions: number[]
  parent?: Subobject
  index: number
  children: Map<number, Subobject>
  active?: number
  initialized?: boolean
  depth: number
}

// C brace elision advances through subobjects, but an explicit list, string or
// record-valued expression consumes an entire subobject. Designators reset the
// cursor relative to the current braces. Only selected union fields are emitted.
export function recordLayout(node: Declaration, records: Record<string, RecordLayout>,
  types: Map<number, string>, dimensions: number[],
  compatible: (target: string, expr: Expr, declaration: Declaration) => void) {
  const root: Subobject = { type: typeName(node), name: '', offset: 0, dimensions,
    depth: 0, index: 0, children: new Map(), unions: [] }
  const infer = dimensions[0] === 0
  let allocated = 0
  const layout = (obj: Subobject) => obj.dimensions.length ? undefined : records[unqualified(obj.type)]
  const union = (obj: Subobject) => layout(obj)?.type.startsWith('union ')
  function child(obj: Subobject, index: number, at: Expr | InitializerList) {
    if (obj === root && infer) dimensions[0] = Math.max(dimensions[0], index + 1)
    const field = layout(obj)?.fields[index]
    if (!Number.isSafeInteger(index) || index < 0 || (!field && !(index < obj.dimensions[0])))
      fail(at, 'Invalid initializer index for ' + node.name + obj.name + '.')
    if (union(obj)) {
      if (obj.active !== index) obj.children.clear()
      obj.active = index
    }
    const prior = obj.children.get(index)
    if (prior) return prior
    if (obj.depth >= 128) fail(node, 'Record initializer nesting exceeds 128 levels.')
    if (++allocated > 4 * maxArrayElements) fail(node, 'Too many subobjects in record initializer.')
    const stride = obj.dimensions.slice(1).reduce((n, d) => n * d, sizeOf(obj.type))
    const unions = union(obj) && field ? [...obj.unions, {
      type: unqualified(obj.type), offset: obj.offset, member: field.name,
      width: (field.dimensions ?? []).reduce((n,d) => n*d, sizeOf(field.type)),
    }] : obj.unions
    const sub: Subobject = {
      name: obj.name + (field ? '.' + field.name : '[' + index + ']'),
      type: field?.type ?? obj.type, dimensions: field ? field.dimensions ?? [] : obj.dimensions.slice(1),
      offset: obj.offset + (field?.offset ?? stride * index), index, parent: obj, depth: obj.depth + 1, children: new Map(),
      unions,
    }
    obj.children.set(index, sub)
    return sub
  }
  function next(obj: Subobject, stop: Subobject, at: Expr | InitializerList) {
    for (; obj !== stop; obj = obj.parent!) {
      const parent = obj.parent!
      if (union(parent)) continue
      if (parent === root && infer || obj.index + 1 < (parent.dimensions[0] ?? layout(parent)!.fields.length))
        return child(parent, obj.index + 1, at)
    }
  }
  function fill(obj: Subobject, list: InitializerList) {
    let last: Subobject | undefined
    for (const [i, element] of list.elements.entries()) {
      const path = list.designators?.[i]
      let target: Subobject = obj
      if (path?.length) {
        for (const part of path) {
          if (typeof part === 'number') {
            if (!target.dimensions.length) fail(element, 'An index designator requires an array.')
            target = child(target, part, element)
          } else {
            const index = layout(target)?.fields.findIndex(f => f.name === part)
            if (index === undefined || index < 0) fail(element, displayType(target.type) + ' has no member named ' + part + '.')
            target = child(target, index, element)
          }
        }
      } else if (last) {
        const following = next(last, obj, element)
        if (!following) fail(element, 'Too many values in initializer for ' + node.name + obj.name + '.')
        target = following
      } else if (obj.dimensions.length || layout(obj)) target = child(obj, 0, element)
      while (element.kind !== 'InitializerList' && (target.dimensions.length || layout(target))) {
        if (target.dimensions.length === 1 && element.kind === 'Literal' && element.type === 'string'
          && ['char', 'unsigned char', 'signed char'].includes(unqualified(target.type))) break
        if (!target.dimensions.length && isRecord(types.get(element.id)!)) break
        target = child(target, 0, element)
      }
      target.initialized = true
      target.active = undefined
      target.expr = undefined
      target.children.clear()
      if (element.kind === 'InitializerList') fill(target, element)
      else if (target.dimensions.length && element.kind === 'Literal' && element.type === 'string') {
        const text = decodeLiteral(element.raw)
        if (text.length > target.dimensions[0]) fail(element, 'String initializer is too long for ' + target.name + '.')
        const ranges = literalByteRanges(element.raw, element.range)
        for (let j = 0; j < text.length; j++) {
          const byte = text.charCodeAt(j)
          child(target, j, element).expr = { kind: 'Literal', type: 'integer', id: -(element.id * maxArrayElements + j),
            range: ranges[j] ?? element.range, raw: String(byte >= 128 && unqualified(target.type) !== 'unsigned char' ? byte - 256 : byte) }
        }
      } else {
        compatible(target.type, element, node)
        target.expr = element
      }
      last = target
    }
  }
  const entries: RecordInitializer[] = []
  const init = node.initializer!
  function emit(obj: Subobject, copied = false) {
    // An earlier whole-object copy supplies the default values for any fields
    // subsequently overridden by a nested designator.
    if (copied && !obj.initialized) {
      for (const sub of obj.children.values()) emit(sub, true)
      return
    }
    const fields = layout(obj)?.fields
    if (obj.expr || (!obj.dimensions.length && !fields)) {
      if (entries.length >= maxArrayElements) fail(node, 'Too many fields in record initializer.')
      const { name, type, offset, expr, unions } = obj
      entries.push({ name, type, offset, expr, unions })
      for (const sub of obj.children.values()) emit(sub, true)
    } else if (union(obj)) emit(child(obj, obj.active ?? 0, init))
    else {
      const count = obj.dimensions[0] ?? fields!.length
      for (let i = 0; i < count; i++) emit(child(obj, i, init))
    }
  }
  if (init.kind === 'InitializerList') fill(root, init)
  else {
    if (dimensions.length) fail(init, 'An array of records requires a brace initializer.')
    compatible(root.type, init, node)
    root.expr = init
  }
  emit(root)
  return entries
}
