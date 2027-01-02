export const IMAGE_MAX_EDGE = 1920
export const IMAGE_MAX_PIXELS = 40_000_000
export const SUPPORTED_IMAGE_TYPES = new Set([
  'image/apng',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'image/avif',
])

export type OptimizationReason =
  | 'disabled'
  | 'server-watermark'
  | 'animated'
  | 'decode-failed'
  | 'too-large'
  | 'encoder-unavailable'
  | 'not-smaller'
  | 'optimized'

export type PreparedUploadImage = {
  file: File
  clientOptimized: boolean
  serverCompression: boolean
  reason: OptimizationReason
  originalSize: number
}

export class ImageOptimizationError extends Error {}

type OptimizeOptions = {
  enabled: boolean
  quality: number
  serverWatermark?: boolean
  maxEdge?: number
  maxPixels?: number
}

type DecodedImage = {
  source: CanvasImageSource
  width: number
  height: number
  close: () => void
}

function asciiAt(bytes: Uint8Array, offset: number, value: string) {
  if (offset < 0 || offset + value.length > bytes.length) return false
  for (let index = 0; index < value.length; index++) {
    if (bytes[offset + index] !== value.charCodeAt(index)) return false
  }
  return true
}

function containsAscii(bytes: Uint8Array, value: string) {
  const last = bytes.length - value.length
  for (let offset = 0; offset <= last; offset++) {
    if (asciiAt(bytes, offset, value)) return true
  }
  return false
}

export function hasAnimatedContainer(bytes: Uint8Array, type: string) {
  if (type === 'image/gif' || type === 'image/apng' || type === 'image/avif') return true
  if (type === 'image/png') return containsAscii(bytes, 'acTL')
  if (type === 'image/webp') return containsAscii(bytes, 'ANIM') || containsAscii(bytes, 'ANMF')
  return false
}

export function calculateTargetDimensions(width: number, height: number, maxEdge = IMAGE_MAX_EDGE) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('图片尺寸无效')
  }
  const scale = Math.min(1, maxEdge / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

async function isAnimated(file: File) {
  if (file.type === 'image/gif' || file.type === 'image/apng' || file.type === 'image/avif') return true
  if (file.type === 'image/png') return isAnimatedPng(file)
  if (file.type === 'image/webp') return isAnimatedWebp(file)
  return false
}

function readBlobBytes(blob: Blob) {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer().then(value => new Uint8Array(value))
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error || new Error('文件读取失败'))
    reader.readAsArrayBuffer(blob)
  })
}

function readRange(blob: Blob, start: number, end: number) {
  return readBlobBytes(blob.slice(start, end))
}

function byteAt(bytes: Uint8Array, offset: number) {
  return bytes[offset] ?? 0
}

function uint16be(bytes: Uint8Array, offset: number) {
  return (byteAt(bytes, offset) << 8) | byteAt(bytes, offset + 1)
}

function uint16le(bytes: Uint8Array, offset: number) {
  return byteAt(bytes, offset) | (byteAt(bytes, offset + 1) << 8)
}

function uint32be(bytes: Uint8Array, offset: number) {
  return ((byteAt(bytes, offset) << 24) | (byteAt(bytes, offset + 1) << 16) |
    (byteAt(bytes, offset + 2) << 8) | byteAt(bytes, offset + 3)) >>> 0
}

function uint32le(bytes: Uint8Array, offset: number) {
  return (byteAt(bytes, offset) | (byteAt(bytes, offset + 1) << 8) |
    (byteAt(bytes, offset + 2) << 16) | (byteAt(bytes, offset + 3) << 24)) >>> 0
}

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])

async function isAnimatedPng(file: File) {
  const signature = await readRange(file, 0, 8)
  if (signature.length < 8 || signature.some((value, index) => value !== PNG_SIGNATURE[index])) return true
  let offset = 8
  for (let chunks = 0; chunks < 10000 && offset + 12 <= file.size; chunks++) {
    const header = await readRange(file, offset, offset + 8)
    if (header.length < 8) return true
    const length = uint32be(header, 0)
    const type = String.fromCharCode(byteAt(header, 4), byteAt(header, 5), byteAt(header, 6), byteAt(header, 7))
    if (type === 'acTL') return true
    if (type === 'IDAT' || type === 'IEND') return false
    if (offset + 12 + length > file.size) return true
    offset += 12 + length
  }
  return true
}

async function isAnimatedWebp(file: File) {
  const header = await readRange(file, 0, 12)
  if (header.length < 12 || asciiAt(header, 0, 'RIFF') === false || asciiAt(header, 8, 'WEBP') === false) return true
  let offset = 12
  for (let chunks = 0; chunks < 10000 && offset + 8 <= file.size; chunks++) {
    const chunk = await readRange(file, offset, offset + 8)
    if (chunk.length < 8) return true
    const type = String.fromCharCode(byteAt(chunk, 0), byteAt(chunk, 1), byteAt(chunk, 2), byteAt(chunk, 3))
    const length = uint32le(chunk, 4)
    if (type === 'ANIM' || type === 'ANMF') return true
    if (type === 'VP8X') {
      const flags = await readRange(file, offset + 8, offset + 9)
      if (byteAt(flags, 0) & 0x02) return true
    }
    if (offset + 8 + length + (length & 1) > file.size) return true
    offset += 8 + length + (length & 1)
  }
  return false
}

async function jpegDimensions(file: File) {
  const bytes = await readRange(file, 0, Math.min(file.size, 512 * 1024))
  if (bytes.length < 4 || byteAt(bytes, 0) !== 0xff || byteAt(bytes, 1) !== 0xd8) return null
  let offset = 2
  while (offset + 4 <= bytes.length) {
    if (byteAt(bytes, offset) !== 0xff) { offset++; continue }
    while (byteAt(bytes, offset) === 0xff) offset++
    const marker = byteAt(bytes, offset++)
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (offset + 2 > bytes.length) return null
    const length = uint16be(bytes, offset)
    if (length < 2 || offset + length > bytes.length) return null
    const isStartOfFrame = [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)
    if (isStartOfFrame && length >= 7) {
      return { width: uint16be(bytes, offset + 5), height: uint16be(bytes, offset + 3) }
    }
    offset += length
  }
  return null
}

async function webpDimensions(file: File) {
  const bytes = await readRange(file, 0, Math.min(file.size, 64 * 1024))
  if (bytes.length < 20 || !asciiAt(bytes, 0, 'RIFF') || !asciiAt(bytes, 8, 'WEBP')) return null
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const type = String.fromCharCode(byteAt(bytes, offset), byteAt(bytes, offset + 1), byteAt(bytes, offset + 2), byteAt(bytes, offset + 3))
    const length = uint32le(bytes, offset + 4)
    const data = offset + 8
    if (data + length > bytes.length) return null
    if (type === 'VP8X' && length >= 10) {
      return {
        width: 1 + (byteAt(bytes, data + 4) | (byteAt(bytes, data + 5) << 8) | (byteAt(bytes, data + 6) << 16)),
        height: 1 + (byteAt(bytes, data + 7) | (byteAt(bytes, data + 8) << 8) | (byteAt(bytes, data + 9) << 16)),
      }
    }
    if (type === 'VP8L' && length >= 5 && byteAt(bytes, data) === 0x2f) {
      const packed = uint32le(bytes, data + 1)
      return { width: (packed & 0x3fff) + 1, height: ((packed >>> 14) & 0x3fff) + 1 }
    }
    if (type === 'VP8 ' && length >= 10 && byteAt(bytes, data + 3) === 0x9d &&
        byteAt(bytes, data + 4) === 0x01 && byteAt(bytes, data + 5) === 0x2a) {
      return {
        width: uint16le(bytes, data + 6) & 0x3fff,
        height: uint16le(bytes, data + 8) & 0x3fff,
      }
    }
    offset = data + length + (length & 1)
  }
  return null
}

async function avifDimensions(file: File) {
  const bytes = await readRange(file, 0, Math.min(file.size, 512 * 1024))
  for (let offset = 4; offset + 20 <= bytes.length; offset++) {
    if (!asciiAt(bytes, offset, 'ispe')) continue
    const width = uint32be(bytes, offset + 8)
    const height = uint32be(bytes, offset + 12)
    if (width > 0 && height > 0 && width < 1_000_000 && height < 1_000_000) return { width, height }
  }
  return null
}

export async function readImageDimensions(file: File) {
  try {
    if (file.type === 'image/jpeg' || file.type === 'image/jpg') return await jpegDimensions(file)
    if (file.type === 'image/png' || file.type === 'image/apng') {
      const bytes = await readRange(file, 0, 24)
      if (bytes.length < 24 || bytes.some((value, index) => index < 8 && value !== PNG_SIGNATURE[index])) return null
      return { width: uint32be(bytes, 16), height: uint32be(bytes, 20) }
    }
    if (file.type === 'image/gif') {
      const bytes = await readRange(file, 0, 10)
      return bytes.length >= 10 ? { width: uint16le(bytes, 6), height: uint16le(bytes, 8) } : null
    }
    if (file.type === 'image/webp') return await webpDimensions(file)
    if (file.type === 'image/avif') return await avifDimensions(file)
  } catch {}
  return null
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof globalThis.createImageBitmap === 'function') {
    const bitmap = await globalThis.createImageBitmap(file, { imageOrientation: 'from-image' })
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    }
  }

  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('图片解码失败'))
      image.src = url
    })
    return {
      source: image,
      width: image.naturalWidth || image.width,
      height: image.naturalHeight || image.height,
      close: () => URL.revokeObjectURL(url),
    }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

async function encodeWebp(
  source: CanvasImageSource,
  width: number,
  height: number,
  quality: number,
) {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('无法创建图片画布')
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, 0, 0, width, height)
    return canvas.convertToBlob({ type: 'image/webp', quality })
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('无法创建图片画布')
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, width, height)
  return new Promise<Blob | null>(resolve => {
    canvas.toBlob(resolve, 'image/webp', quality)
  })
}

function originalPlan(file: File, serverCompression: boolean, reason: OptimizationReason): PreparedUploadImage {
  return {
    file,
    clientOptimized: false,
    serverCompression,
    reason,
    originalSize: file.size,
  }
}

export async function optimizeImageForUpload(file: File, options: OptimizeOptions): Promise<PreparedUploadImage> {
  if (!options.enabled) return originalPlan(file, false, 'disabled')
  if (options.serverWatermark) return originalPlan(file, true, 'server-watermark')
  const maxEdge = options.maxEdge ?? IMAGE_MAX_EDGE
  const maxPixels = options.maxPixels ?? IMAGE_MAX_PIXELS
  const quality = Math.min(1, Math.max(0.1, options.quality))
  const dimensions = await readImageDimensions(file)
  if (dimensions && dimensions.width * dimensions.height > maxPixels) {
    throw new ImageOptimizationError('图片像素尺寸过大，最大支持 4000 万像素')
  }
  try {
    if (await isAnimated(file)) return originalPlan(file, false, 'animated')
  } catch {
    return originalPlan(file, true, 'decode-failed')
  }

  let decoded: DecodedImage | undefined

  try {
    decoded = await decodeImage(file)
    if (decoded.width * decoded.height > maxPixels) {
      throw new ImageOptimizationError('图片像素尺寸过大，最大支持 4000 万像素')
    }
    const target = calculateTargetDimensions(decoded.width, decoded.height, maxEdge)
    const blob = await encodeWebp(decoded.source, target.width, target.height, quality)
    if (!blob || blob.type !== 'image/webp') return originalPlan(file, true, 'encoder-unavailable')
    if (blob.size >= file.size) return originalPlan(file, false, 'not-smaller')
    const filename = `${file.name.replace(/\.[^/.]+$/, '') || 'image'}.webp`
    return {
      file: new File([blob], filename, { type: 'image/webp', lastModified: file.lastModified }),
      clientOptimized: true,
      serverCompression: false,
      reason: 'optimized',
      originalSize: file.size,
    }
  } catch (error) {
    if (error instanceof ImageOptimizationError) throw error
    return originalPlan(file, true, decoded ? 'encoder-unavailable' : 'decode-failed')
  } finally {
    decoded?.close()
  }
}
