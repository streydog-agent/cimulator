import type { TypeName } from './parser/AST'

// Exact-width aliases for the simulator's LP64 model, shared by the
// translation-unit parser and the read-only standard header.
export const fixedWidth: ReadonlyMap<string, TypeName> = new Map<string, TypeName>([
  ['int8_t','signed char'], ['uint8_t','unsigned char'], ['int16_t','short'], ['uint16_t','unsigned short'],
  ['int32_t','int'], ['uint32_t','unsigned int'], ['int64_t','long'], ['uint64_t','unsigned long'],
])
