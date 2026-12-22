import type { Appearance, ExportJob } from './StudioTypes'

export const formats = {
  png: 'PNG · preview frame', gif: 'GIF · animated', mp4: 'MP4 · H.264',
  zip: 'ZIP · PNG per step', pptx: 'PowerPoint · slide per step',
} satisfies Record<ExportJob['format'], string>

const blank = { variables: false, frames: false, memory: false, heap: false, binary: false }
export const layouts = {
  'Code only': blank,
  'Code + variables': {...blank, variables: true},
  'Call stack': {...blank, frames: true, variables: true},
  Memory: {...blank, memory: true},
  'Stack + heap': {...blank, frames: true, heap: true},
  'Code + binary': {...blank, binary: true},
  Preprocessor: {...blank, variables: true},
}

export function customTheme(hex: string): Appearance['theme'] | undefined {
  const [r,g,b] = [1,3,5].map(i => {
    const x = parseInt(hex.slice(i,i+2),16)/255
    return x <= .04045 ? x/12.92 : ((x+.055)/1.055)**2.4
  })
  const luminance = .2126*r + .7152*g + .0722*b
  if (luminance < .07) return 'dark'
  if (luminance > .58) return 'light'
}

export function limit(format: ExportJob['format'], count: number, total: number, fps: number) {
  if ((format === 'zip' || format === 'pptx') && count > 200)
    return 'Select up to 200 steps for a sequence or deck.'
  if (format === 'gif' && (total > 60000 || total*fps > 1200000))
    return 'Keep GIFs within 60 seconds and 1,200 frames. Shorten the range or use Quick timing.'
  if (format === 'mp4' && total > 120000)
    return 'Keep videos within two minutes including the final hold.'
}

export function save(blob: Blob, name: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = name
  document.body.appendChild(link)
  try { link.click() }
  finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
}
