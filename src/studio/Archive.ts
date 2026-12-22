import { strToU8, zipSync } from 'fflate'
import { checkSize } from './Output'

// LibreOffice rejects streaming ZIP data descriptors in PPTX packages.
// Collect only encoded PNGs/XML, reserving space for local and directory
// headers. No duplicate raw frames or extra DEFLATE buffers are needed.
export class Archive {
  private files: Record<string,Uint8Array> = {}
  private size = 22

  add(path: string, contents: string | Uint8Array) {
    const data = typeof contents === 'string' ? strToU8(contents) : contents
    this.size += data.byteLength + 76 + 2 * path.length
    checkSize(this.size)
    this.files[path] = data
  }

  finish(type: string) {
    const data = zipSync(this.files, {level:0})
    this.files = {}
    return new Blob([data], {type})
  }
}
