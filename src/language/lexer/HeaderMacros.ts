import { deviceMacros, deviceTypes } from './DeviceHeader'

export const headerIncludes: Record<string, string[]> = { 'stm32u5xx.h': ['stdint.h'] }
export const headerTypes: Record<string, string> = { 'stm32u5xx.h': deviceTypes }

// The compiler and read-only teaching headers share this LP64 subset.
export function headerGuard(name: string) {
  return '_CIMULATOR_' + name.toUpperCase().replace('.', '_')
}

export const headerMacros: Record<string, Record<string, string>> = {
  'stm32u5xx.h': deviceMacros,
  'math.h': {},
  'ctype.h': {},
  'stdio.h': { NULL: '0', EOF: '(-1)' },
  'stdlib.h': { NULL: '0', EXIT_SUCCESS: '0', EXIT_FAILURE: '1' },
  'string.h': { NULL: '0' },
  'stddef.h': { NULL: '0' },
  'stdbool.h': { bool: '_Bool', true: '1', false: '0', __bool_true_false_are_defined: '1' },
  'limits.h': { CHAR_BIT: '8', CHAR_MIN: '(-127-1)', CHAR_MAX: '127', SCHAR_MIN: '(-127-1)',
    SCHAR_MAX: '127', UCHAR_MAX: '255', SHRT_MIN: '(-32767-1)', SHRT_MAX: '32767', USHRT_MAX: '65535',
    INT_MIN: '(-2147483647-1)', INT_MAX: '2147483647', UINT_MAX: '4294967295U',
    LONG_MIN: '(-9223372036854775807L-1)', LONG_MAX: '9223372036854775807L', ULONG_MAX: '18446744073709551615UL',
    LLONG_MIN: '(-9223372036854775807LL-1)', LLONG_MAX: '9223372036854775807LL', ULLONG_MAX: '18446744073709551615ULL' },
  'stdint.h': { SIZE_MAX: '18446744073709551615UL' },
}
