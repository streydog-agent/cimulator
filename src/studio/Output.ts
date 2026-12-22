export function checkSize(size: number) {
  if (size > 64 * 1024 * 1024) throw Error('Export exceeds 64 MiB. Select fewer steps or lower the resolution.')
}

// Blob snapshots let the encoder reuse its frame buffer after each write.
export class Output {
  private parts: Blob[] = []
  private size = 0

  append(data: Uint8Array<ArrayBuffer>) {
    this.size += data.byteLength
    checkSize(this.size)
    this.parts.push(new Blob([data]))
  }

  finish(type: string) {
    return new Blob(this.parts, {type})
  }
}
