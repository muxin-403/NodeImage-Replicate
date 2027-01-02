import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  calculateTargetDimensions,
  hasAnimatedContainer,
  optimizeImageForUpload,
  readImageDimensions,
} from './image-optimizer'

describe('image optimizer', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('scales the longest edge without enlarging small images', () => {
    expect(calculateTargetDimensions(4032, 3024)).toEqual({ width: 1920, height: 1440 })
    expect(calculateTargetDimensions(1000, 4000)).toEqual({ width: 480, height: 1920 })
    expect(calculateTargetDimensions(800, 600)).toEqual({ width: 800, height: 600 })
    expect(() => calculateTargetDimensions(0, 100)).toThrow()
  })

  it('detects animated PNG and WebP containers', () => {
    const encoder = new TextEncoder()
    expect(hasAnimatedContainer(encoder.encode('prefix-acTL-suffix'), 'image/png')).toBe(true)
    expect(hasAnimatedContainer(encoder.encode('RIFF....ANIM'), 'image/webp')).toBe(true)
    expect(hasAnimatedContainer(encoder.encode('plain-image'), 'image/png')).toBe(false)
    expect(hasAnimatedContainer(new Uint8Array(), 'image/gif')).toBe(true)
  })

  it('reads dimensions from common image headers', async () => {
    const png = new Uint8Array(24)
    png.set([137, 80, 78, 71, 13, 10, 26, 10])
    new DataView(png.buffer).setUint32(16, 1280)
    new DataView(png.buffer).setUint32(20, 720)
    await expect(readImageDimensions(new File([png], 'image.png', { type: 'image/png' })))
      .resolves.toEqual({ width: 1280, height: 720 })

    const gif = new Uint8Array(10)
    gif.set([71, 73, 70, 56, 57, 97])
    gif[6] = 0x40
    gif[7] = 0x01
    gif[8] = 0xf0
    gif[9] = 0x00
    await expect(readImageDimensions(new File([gif], 'image.gif', { type: 'image/gif' })))
      .resolves.toEqual({ width: 320, height: 240 })
  })

  it('rejects oversized pixel dimensions before decoding', async () => {
    const png = new Uint8Array(24)
    png.set([137, 80, 78, 71, 13, 10, 26, 10])
    new DataView(png.buffer).setUint32(16, 8000)
    new DataView(png.buffer).setUint32(20, 6000)
    const createImageBitmap = vi.fn()
    vi.stubGlobal('createImageBitmap', createImageBitmap)

    await expect(optimizeImageForUpload(
      new File([png], 'huge.png', { type: 'image/png' }),
      { enabled: true, quality: 0.95 },
    )).rejects.toThrow('4000 万像素')
    expect(createImageBitmap).not.toHaveBeenCalled()
  })

  it('finds an APNG animation marker after a large PNG metadata chunk', async () => {
    const chunk = (type: string, data: Uint8Array) => {
      const bytes = new Uint8Array(12 + data.length)
      new DataView(bytes.buffer).setUint32(0, data.length)
      bytes.set(new TextEncoder().encode(type), 4)
      bytes.set(data, 8)
      return bytes
    }
    const ihdr = new Uint8Array(13)
    new DataView(ihdr.buffer).setUint32(0, 100)
    new DataView(ihdr.buffer).setUint32(4, 100)
    const png = new Blob([
      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', ihdr),
      chunk('tEXt', new Uint8Array(70 * 1024)),
      chunk('acTL', new Uint8Array(8)),
    ], { type: 'image/png' })

    const result = await optimizeImageForUpload(
      new File([png], 'animation.png', { type: 'image/png' }),
      { enabled: true, quality: 0.95 },
    )
    expect(result.reason).toBe('animated')
    expect(result.file.size).toBe(png.size)
  })

  it('returns a smaller 1920px WebP and requests the configured quality', async () => {
    const close = vi.fn()
    let drawWidth = 0
    let drawHeight = 0
    let requestedQuality = 0

    class FakeOffscreenCanvas {
      constructor(public width: number, public height: number) {}
      getContext() {
        return {
          imageSmoothingEnabled: false,
          imageSmoothingQuality: 'low',
          drawImage: (_source: CanvasImageSource, _x: number, _y: number, width: number, height: number) => {
            drawWidth = width
            drawHeight = height
          },
        }
      }
      convertToBlob(options: ImageEncodeOptions) {
        requestedQuality = options.quality || 0
        return Promise.resolve(new Blob([new Uint8Array(20)], { type: 'image/webp' }))
      }
    }

    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({
      width: 4032,
      height: 3024,
      close,
    })))
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas)

    const source = new File([new Uint8Array(100)], 'photo.jpg', { type: 'image/jpeg' })
    const result = await optimizeImageForUpload(source, { enabled: true, quality: 0.95 })

    expect(result.clientOptimized).toBe(true)
    expect(result.serverCompression).toBe(false)
    expect(result.file.name).toBe('photo.webp')
    expect(result.file.type).toBe('image/webp')
    expect(result.file.size).toBe(20)
    expect([drawWidth, drawHeight]).toEqual([1920, 1440])
    expect(requestedQuality).toBe(0.95)
    expect(close).toHaveBeenCalledOnce()
  })

  it('keeps the original bytes when optimization does not reduce size', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({
      width: 1000,
      height: 800,
      close: vi.fn(),
    })))
    vi.stubGlobal('OffscreenCanvas', class {
      getContext() {
        return { drawImage: vi.fn() }
      }
      convertToBlob() {
        return Promise.resolve(new Blob([new Uint8Array(200)], { type: 'image/webp' }))
      }
    })

    const source = new File([new Uint8Array(100)], 'photo.jpg', { type: 'image/jpeg' })
    const result = await optimizeImageForUpload(source, { enabled: true, quality: 0.95 })

    expect(result).toMatchObject({
      clientOptimized: false,
      serverCompression: false,
      reason: 'not-smaller',
    })
    expect(result.file).toBe(source)
  })

  it('skips animated GIFs and server-watermark uploads', async () => {
    const gif = new File([new Uint8Array([71, 73, 70, 56, 57, 97])], 'anim.gif', { type: 'image/gif' })
    const animated = await optimizeImageForUpload(gif, { enabled: true, quality: 0.95 })
    expect(animated.reason).toBe('animated')
    expect(animated.serverCompression).toBe(false)

    const jpeg = new File([new Uint8Array(100)], 'photo.jpg', { type: 'image/jpeg' })
    const watermarked = await optimizeImageForUpload(jpeg, {
      enabled: true,
      quality: 0.95,
      serverWatermark: true,
    })
    expect(watermarked.reason).toBe('server-watermark')
    expect(watermarked.serverCompression).toBe(true)
  })
})
