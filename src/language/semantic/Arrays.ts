import { maxArrayElements } from '../Types'
import { decodeLiteral, literalByteRanges } from '../lexer/Lexer'
import type { ASTNode, Declaration, Expr, InitializerList, Parameter } from '../parser/AST'

type StringLiteral = Extract<Expr, { kind: 'Literal' }>
function stringLiteral(value: Expr | InitializerList): value is StringLiteral {
  return value.kind === 'Literal' && value.type === 'string'
}

export function arrayLayout(
  node: Declaration | Parameter,
  constant: (expr: Expr) => number,
  fail: (node: ASTNode, message: string) => never,
) {
  const initializers: (Expr | undefined)[] = []
  const dimensions = (node.dimensions ?? []).map(expr => {
    if (!expr) return 0
    const size = constant(expr)
    if (!Number.isSafeInteger(size) || size <= 0) fail(expr, 'Array size must be a positive integer constant.')
    return size
  })
  const layout = { dimensions, initializers }
  const rank = dimensions.length
  if (!rank) return layout

  // strides[d] counts scalar elements per subobject selected by a subscript at d.
  const strides = new Array<number>(rank)
  let count = 1
  for (let d = rank - 1; d >= 0; d--) {
    strides[d] = count
    count *= dimensions[d]
    if (!Number.isSafeInteger(count)) fail(node, 'Array size is too large.')
  }
  if (node.kind === 'Parameter') {
    dimensions[0] = 0
    return layout
  }
  const init = node.initializer
  if (!init) {
    if (!count) fail(node, 'Provide an array size or initializer.')
    return layout
  }

  const chars = !node.pointers && ['char', 'signed char', 'unsigned char'].includes(node.type)
  const checkSize = (size: number) => {
    if (size > maxArrayElements) fail(node, 'Initialized array exceeds the ' + maxArrayElements + ' element limit.')
  }
  checkSize(count)

  function writeString(value: StringLiteral, start: number, width: number, direct = false) {
    const text = decodeLiteral(value.raw)
    if (width && text.length > width) fail(value, 'String initializer is too long for ' + node.name + '.')
    const used = width || text.length + 1
    checkSize(start + used)
    // The VM copies a direct string in one operation. Inside braces it visits
    // scalar entries, with the terminator and padding supplied by zero fill.
    if (!direct) {
      const ranges = literalByteRanges(value.raw, value.range)
      for (let i = 0; i < text.length; i++) {
        const byte = text.charCodeAt(i)
        const raw = String(byte >= 128 && node.type !== 'unsigned char' ? byte - 256 : byte)
        initializers[start + i] = {
          kind: 'Literal', type: 'integer', raw,
          id: -(value.id * maxArrayElements + i), range: ranges[i] ?? value.range,
        }
      }
    }
    return used
  }

  function fill(list: InitializerList, depth: number, start: number, size: number) {
    let offset = 0
    let high = 0
    for (const [i, element] of list.elements.entries()) {
      const path = list.designators?.[i] ?? []
      if (path.length) {
        offset = 0
        for (const [level, subscript] of path.entries()) {
          const axis = depth + level
          if (axis >= rank || typeof subscript !== 'number' || !Number.isSafeInteger(subscript) ||
              subscript < 0 || (dimensions[axis] && subscript >= dimensions[axis])) {
            fail(element, 'Invalid array designator for ' + node.name + '.')
          }
          offset += subscript * strides[axis]
        }
      }
      if (size && offset >= size) fail(element, 'Too many values in array initializer.')
      const index = start + offset
      checkSize(index + 1)
      if (element.kind === 'InitializerList') {
        // A brace at a subarray boundary initializes that entire subarray.
        // Otherwise it surrounds the current scalar or smaller subobject.
        let d = depth + Math.max(0, path.length - 1)
        while (d < rank && offset % strides[d]) d++
        const width = strides[d] ?? 1
        fill(element, d + 1, index, width)
        offset += width
      } else if (chars && stringLiteral(element) && depth < rank) {
        if (depth === rank - 1 && list.elements.length !== 1)
          fail(element, 'A string initializes the entire character array.')
        const width = dimensions[rank - 1]
        if (width && index % width) fail(element, 'Expected a string at the start of a character array.')
        offset += writeString(element, index, width)
      } else {
        initializers[index] = element
        offset++
      }
      checkSize(start + offset)
      high = Math.max(high, offset)
    }
    return high
  }

  let used: number
  if (init.kind === 'InitializerList') used = fill(init, 0, 0, count)
  else if (chars && rank === 1 && stringLiteral(init)) used = writeString(init, 0, count, true)
  else return fail(init, 'Use a brace initializer or a string for a character array.')
  if (!count) dimensions[0] = Math.ceil(used / strides[0])
  count = dimensions[0] * strides[0]
  checkSize(count)
  if (init.kind === 'InitializerList') initializers.length = count
  return layout
}
