import type { SourceRange } from '../lexer/Token'

export interface NodeInfo {
  id: number
  range: SourceRange
}

export type Expr = NodeInfo & (
  | { kind: 'Literal'; type: 'integer' | 'float' | 'character' | 'string'; raw: string }
  | { kind: 'Identifier'; name: string }
  | { kind: 'Group'; expression: Expr }
  | { kind: 'Unary'; operator: string; operatorRange: SourceRange; operand: Expr; postfix: boolean }
  | { kind: 'Binary' | 'Assignment'; operator: string; operatorRange: SourceRange; left: Expr; right: Expr }
  | { kind: 'Call'; callee: Expr; args: Expr[] }
  | { kind: 'Subscript'; base: Expr; index: Expr }
)

export type TypeName = 'int' | 'unsigned int' | 'short' | 'long' | 'char' | 'float' | 'double' | 'void'
export interface Declarator {
  type: TypeName
  pointers: number
  name: string
}
export type Parameter = NodeInfo & Declarator & { kind: 'Parameter' }
export type InitializerList = NodeInfo & { kind: 'InitializerList'; elements: Expr[] }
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
  | { kind: 'For'; init?: Declaration | Expr; test?: Expr; update?: Expr; body: Stmt }
  | { kind: 'Return'; value?: Expr }
  | { kind: 'Break' | 'Continue' }
))
export type FunctionDefinition = NodeInfo & Declarator & {
  kind: 'Function'
  parameters: Parameter[]
  body: Block
}
export type Include = NodeInfo & { kind: 'Include'; text: string }
export type Program = NodeInfo & {
  kind: 'Program'
  source: string
  items: (Include | Declaration | FunctionDefinition)[]
}
export type ASTNode = Program | Program['items'][number] | Stmt | Parameter | InitializerList | Expr

export function children(node: ASTNode): ASTNode[] {
  // Child fields are stored in source order. All other fields are scalars or ranges.
  return Object.values(node).flat().filter((value): value is ASTNode =>
    value && typeof value === 'object' && 'kind' in value)
}
