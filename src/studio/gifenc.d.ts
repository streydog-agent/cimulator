declare module 'gifenc' {
  type Palette = number[][]
  export function quantize(data: Uint8ClampedArray, count: number): Palette
  export function applyPalette(data: Uint8ClampedArray, palette: Palette): Uint8Array
  export function GIFEncoder(options: {auto: boolean}): {
    writeHeader(): void
    writeFrame(indices: Uint8Array, width: number, height: number, options: {
      first: boolean, palette: Palette, delay: number, repeat: number, dispose: number
    }): void
    bytesView(): Uint8Array<ArrayBuffer>
    reset(): void
    finish(): void
  }
}
