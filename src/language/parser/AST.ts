import type { SourceRange } from '../lexer/Token'

export interface NodeInfo {
  id: number
  range: SourceRange
}

export type Expr = NodeInfo & (
  | { kind: 'Literal'; type: 'integer' | 'float' | 'character' | 'string'; raw: string }
  | { kind: 'Identifier'; name: string }
  | { kind: 'Group'; expression: Expr }
  | { kind: 'Cast'; target: TypeRef; operand: Expr }
  | { kind: 'Sizeof'; target?: TypeRef; dimensions?: Expr[]; operand?: Expr }
  | { kind: 'Conditional'; test: Expr; consequent: Expr; alternate: Expr }
  | { kind: 'Unary'; operator: string; operatorRange: SourceRange; operand: Expr; postfix: boolean }
  | { kind: 'Binary' | 'Assignment'; operator: string; operatorRange: SourceRange; left: Expr; right: Expr }
  | { kind: 'Member'; base: Expr; member: string; operator: '.' | '->'; operatorRange: SourceRange }
  | { kind: 'CompoundLiteral'; declaration: Declaration }
  | { kind: 'Call'; callee: Expr; args: Expr[] }
  | { kind: 'Subscript'; base: Expr; index: Expr }
)

export type TypeName = 'int' | 'unsigned int' | 'short' | 'long' | 'char' | 'float' | 'double' | 'void'
  | 'signed char' | 'unsigned char' | 'unsigned short' | 'unsigned long'
  | 'long long' | 'unsigned long long' | 'bool' | 'size_t'
  | `struct ${string}` | `union ${string}` | `enum ${string}` | `${string}(${string})`
export interface RecordField {
  name: string
  type: string
  dimensions?: number[]
  offset: number
}
export interface RecordLayout {
  type: string
  size: number
  align: number
  fields: RecordField[]
}
export interface TypeRef {
  type: TypeName
  pointers: number
  /** Level zero qualifies the base, each subsequent level a pointer from left to right. */
  constLevels?: number[]
}
export interface Declarator extends TypeRef {
  extern?: boolean
  static?: boolean
  name: string
  /** Outermost dimension first. Only the first extent may be omitted. */
  dimensions?: (Expr | null)[]
}
export type Parameter = NodeInfo & Declarator & { kind: 'Parameter' }
export type InitializerList = NodeInfo & { kind: 'InitializerList'; designators?: (string | number)[][]; elements: (Expr | InitializerList)[] }
export type Declaration = NodeInfo & Declarator & {
  kind: 'Declaration'
  declaratorRange: SourceRange
  arraySize?: Expr
  initializer?: Expr | InitializerList
}
export type Block = NodeInfo & { kind: 'Block'; statements: Stmt[] }
export type Stmt = Declaration | Block | (NodeInfo & (
  | { kind: 'ExpressionStatement'; expression?: Expr }
  | { kind: 'If'; test: Expr; consequent: Stmt; alternate?: Stmt; elseRange?: SourceRange }
  | { kind: 'While'; test: Expr; body: Stmt }
  | { kind: 'DoWhile'; body: Stmt; test: Expr }
  | { kind: 'Switch'; test: Expr; body: Block }
  | { kind: 'Case'; value?: Expr }
  | { kind: 'For'; init?: Declaration | Declaration[] | Expr; test?: Expr; update?: Expr; body: Stmt }
  | { kind: 'Return'; value?: Expr }
  | { kind: 'Break' | 'Continue' }
))
export type FunctionDefinition = NodeInfo & Declarator & {
  kind: 'Function'
  parameters: Parameter[]
  body: Block
}
export type Prototype = NodeInfo & Declarator & { kind: 'Prototype'; parameters: Parameter[] }
export type Include = NodeInfo & { kind: 'Include'; text: string; header: string }
export type Program = NodeInfo & {
  kind: 'Program'
  source: string
  records?: Record<string, RecordLayout>
  enums?: Record<string, Record<string, number>>
  items: (Include | Prototype | Declaration | FunctionDefinition)[]
}
export type ASTNode = Program | Program['items'][number] | Stmt | Parameter | InitializerList | Expr

export function children(node: ASTNode): ASTNode[] {
  // arraySize aliases dimensions[0] for one-dimensional consumers.
  if (node.kind === 'Declaration' && node.dimensions) {
    return [...node.dimensions.filter((d): d is Expr => d !== null), ...(node.initializer ? [node.initializer] : [])]
  }
  // Child fields are stored in source order. All other fields are scalars or ranges.
  return Object.values(node).flat().filter((value): value is ASTNode =>
    value && typeof value === 'object' && 'kind' in value)
}
