import { deviceMacros, deviceTypes } from './DeviceHeader'

export const headerIncludes: Record<string, string[]> = { 'cim32.h': ['stdint.h'], 'inttypes.h': ['stdint.h'] }
export const headerTypes: Record<string, string> = {
  'cim32.h': deviceTypes,
  'stdlib.h': ['int','long','long long'].map((type,i) =>
    'typedef struct { ' + type + ' quot, rem; } ' + 'l'.repeat(i) + 'div_t;').join('\n'),
  'time.h': [
    'typedef long time_t;', 'typedef long clock_t;',
    'struct timespec { time_t tv_sec; long tv_nsec; };',
    'struct tm {',
    '  int tm_sec, tm_min, tm_hour, tm_mday, tm_mon;',
    '  int tm_year, tm_wday, tm_yday, tm_isdst;',
    '};',
  ].join('\n'),
}

const widths: Record<string,string> = { SIZE_MAX:'18446744073709551615UL' }
const formats: Record<string,string> = {}
for (const bits of [8,16,32,64]) {
  const top = 1n << BigInt(bits-1)
  const max = String(top-1n) + (bits === 64 ? 'L' : '')
  widths['INT'+bits+'_MAX'] = max
  widths['INT'+bits+'_MIN'] = '(-'+max+'-1)'
  widths['UINT'+bits+'_MAX'] = String(2n*top-1n) + (bits===64?'UL':bits===32?'U':'')
  const length = bits===8?'hh':bits===16?'h':bits===64?'l':''
  for (const code of 'diuoxX') {
    formats['PRI'+code+bits] = '"'+length+code+'"'
    if (code !== 'X') formats['SCN'+code+bits] = '"'+length+code+'"'
  }
}
export const disabledAssertion = '((void)0)'
export const assertion = '__cim_assert(!!(expr), #expr, __FILE__, __LINE__)'

// The compiler and read-only teaching headers share this LP64 subset.
export function headerGuard(name: string) {
  return '_CIMULATOR_' + name.toUpperCase().replace('.', '_')
}

export const headerMacros: Record<string, Record<string, string>> = {
  'cim32.h': deviceMacros,
  'math.h': {},
  'time.h': { NULL:'0', CLOCKS_PER_SEC:'1000L', TIME_UTC:'1' },
  'errno.h': { EDOM:'33', ERANGE:'34', EILSEQ:'84', errno:'(*__cim_errno())' },
  'assert.h': { assert:assertion },
  'inttypes.h': formats,
  'float.h': {
    FLT_RADIX:'2', FLT_ROUNDS:'1', FLT_EVAL_METHOD:'0', DECIMAL_DIG:'17',
    FLT_DIG:'6', FLT_DECIMAL_DIG:'9', FLT_MANT_DIG:'24', FLT_MIN_EXP:'(-125)', FLT_MAX_EXP:'128',
    FLT_MIN_10_EXP:'(-37)', FLT_MAX_10_EXP:'38', FLT_HAS_SUBNORM:'1', FLT_TRUE_MIN:'1.40129846e-45F',
    FLT_EPSILON:'1.1920928955078125e-7F', FLT_MIN:'1.17549435e-38F', FLT_MAX:'3.402823466e38F',
    DBL_DIG:'15', DBL_DECIMAL_DIG:'17', DBL_MANT_DIG:'53', DBL_MIN_EXP:'(-1021)', DBL_MAX_EXP:'1024',
    DBL_MIN_10_EXP:'(-307)', DBL_MAX_10_EXP:'308', DBL_HAS_SUBNORM:'1', DBL_TRUE_MIN:'4.9406564584124654e-324',
    DBL_EPSILON:'2.220446049250313e-16', DBL_MIN:'2.2250738585072014e-308', DBL_MAX:'1.7976931348623157e308',
  },
  'ctype.h': {},
  'stdio.h': { NULL: '0', EOF: '(-1)' },
  'stdlib.h': { NULL: '0', EXIT_SUCCESS: '0', EXIT_FAILURE: '1', RAND_MAX:'2147483647', MB_CUR_MAX:'1' },
  'string.h': { NULL: '0' },
  'stddef.h': { NULL: '0' },
  'stdbool.h': { bool: '_Bool', true: '1', false: '0', __bool_true_false_are_defined: '1' },
  'limits.h': { CHAR_BIT: '8', MB_LEN_MAX:'1', CHAR_MIN: '(-127-1)', CHAR_MAX: '127', SCHAR_MIN: '(-127-1)',
    SCHAR_MAX: '127', UCHAR_MAX: '255', SHRT_MIN: '(-32767-1)', SHRT_MAX: '32767', USHRT_MAX: '65535',
    INT_MIN: '(-2147483647-1)', INT_MAX: '2147483647', UINT_MAX: '4294967295U',
    LONG_MIN: '(-9223372036854775807L-1)', LONG_MAX: '9223372036854775807L', ULONG_MAX: '18446744073709551615UL',
    LLONG_MIN: '(-9223372036854775807LL-1)', LLONG_MAX: '9223372036854775807LL', ULLONG_MAX: '18446744073709551615ULL' },
  'stdint.h': widths,
}
