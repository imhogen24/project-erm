import { crc32, inflateSync } from "node:zlib"

// Whether a picture's bytes are a JPG, which starts FF D8, or a PNG, which
// starts 89 "PNG".
export function isJpg(bytes: Buffer) {
  return bytes[0] === 0xff && bytes[1] === 0xd8
}

const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47])

export function isPng(bytes: Buffer) {
  return bytes.subarray(0, 4).equals(signature)
}

// How many numbers each colour type of a PNG has for one dot.
const channels = new Map([
  [0, 1],
  [2, 3],
  [3, 1],
  [4, 2],
  [6, 4],
])

// How wide a whole PNG is for its height.
export const widthForHeight = (png: Buffer) =>
  png.readUInt32BE(16) / png.readUInt32BE(20)

// Whether a whole PNG can be drawn. One that is cut short or damaged stops the PDF
// from being made, and not where it could be caught, so it is looked through first.
export function isDrawable(bytes: Buffer): boolean {
  if (!isPng(bytes)) {
    return false
  }

  const data: Buffer[] = []
  let header: Buffer | undefined
  let at = 8

  while (at + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(at)
    const end = at + 8 + length

    if (end + 4 > bytes.length) {
      return false
    }

    const type = bytes.toString("latin1", at + 4, at + 8)
    const content = bytes.subarray(at + 8, end)

    if (crc32(bytes.subarray(at + 4, end)) !== bytes.readUInt32BE(end)) {
      return false
    }

    if (type === "IHDR") {
      header = content
    } else if (type === "IDAT") {
      data.push(content)
    } else if (type === "IEND") {
      return header !== undefined && isWhole(header, data)
    }

    at = end + 4
  }

  return false
}

function isWhole(header: Buffer, data: readonly Buffer[]): boolean {
  if (header.length < 13) {
    return false
  }

  const width = header.readUInt32BE(0)
  const height = header.readUInt32BE(4)
  const bits = header[8]! * (channels.get(header[9]!) ?? 0)

  if (width === 0 || height === 0 || bits === 0) {
    return false
  }

  try {
    // Each line starts with a byte of its own. An interlaced picture has more.
    return (
      inflateSync(Buffer.concat(data)).length >=
      height * (1 + Math.ceil((width * bits) / 8))
    )
  } catch {
    return false
  }
}
