import { expect, it, vi, afterEach } from 'vitest'
import { load, save, validFiles } from '../app/preferences'

afterEach(() => vi.unstubAllGlobals())
it('restores complete projects and rejects damaged storage', () => {
  const data = new Map<string,string>()
  vi.stubGlobal('localStorage', {getItem: data.get.bind(data),setItem: data.set.bind(data)})
  const files = {'main.c':'', 'sample.h':'int value;'}
  expect(save('draft',files)).toBe(true)
  expect(load('draft',validFiles)).toEqual(files)
  for (const invalid of [null,{}, {'main.c':123}, {'main.c':'','../bad.c':''}]) {
    save('draft',invalid)
    expect(load('draft',validFiles)).toBeUndefined()
  }
})
it('keeps editing available when storage is blocked or full', () => {
  const fail = () => {throw Error('blocked')}
  vi.stubGlobal('localStorage',{getItem:fail,setItem:fail})
  expect(save('draft',{})).toBe(false)
  expect(load('draft',validFiles)).toBeUndefined()
})
