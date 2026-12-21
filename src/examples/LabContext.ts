import { createContext } from 'react'
import type { labFor } from './ubLab'

export const LabContext = createContext<{
  pair: NonNullable<ReturnType<typeof labFor>>
  hasDraft: boolean
  switchVersion: () => void
} | undefined>(undefined)
