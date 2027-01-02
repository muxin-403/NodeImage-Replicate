import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, request, uploadImageWithProgress } from './api'

describe('request', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('sends JSON with credentials and parses JSON responses', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      JSON.stringify({ ok: true }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ))

    await expect(request('/api/example', { method: 'POST', body: { value: 1 } }))
      .resolves.toEqual({ ok: true })

    const [, options] = fetchMock.mock.calls[0]
    expect(options?.credentials).toBe('include')
    expect(options?.body).toBe(JSON.stringify({ value: 1 }))
    expect(new Headers(options?.headers).get('content-type')).toBe('application/json')
  })

  it('throws an ApiError with the server message', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      JSON.stringify({ message: '存储配置不完整' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    ))

    const error = await request('/api/settings/storage').catch((value) => value)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(400)
    expect(error.message).toBe('存储配置不完整')
  })

  it('preserves a non-JSON proxy error body', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      '<html><title>413 Request Entity Too Large</title></html>',
      { status: 413, headers: { 'Content-Type': 'text/html' } },
    ))

    const error = await request('/api/upload').catch((value) => value)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(413)
    expect(error.message).toContain('413 Request Entity Too Large')
  })

  it('does not force a JSON content type for FormData', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      JSON.stringify({ ok: true }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ))
    const form = new FormData()
    form.append('image', new Blob(['image']), 'a.webp')

    await request('/api/upload', { method: 'POST', body: form })

    const [, options] = fetchMock.mock.calls[0]
    expect(options?.body).toBe(form)
    expect(new Headers(options?.headers).has('content-type')).toBe(false)
  })

  it('uploads with credentials and exposes XHR byte progress', async () => {
    const progress = vi.fn()
    const result = {
      id: 'image-1',
      url: 'https://img.example.test/a.webp',
      thumbUrl: 'https://img.example.test/thumbs/a.webp',
      size: 10,
      width: 1,
      height: 1,
      format: 'webp',
    }

    class FakeTarget {
      listeners = new Map<string, (event: Event) => void>()
      addEventListener(type: string, listener: EventListener) {
        this.listeners.set(type, listener as (event: Event) => void)
      }
      send(type: string, event: Event) {
        this.listeners.get(type)?.(event)
      }
    }

    class FakeXhr {
      static current: FakeXhr
      upload = new FakeTarget()
      listeners = new Map<string, () => void>()
      status = 201
      statusText = 'Created'
      responseText = JSON.stringify(result)
      withCredentials = false
      timeout = 0
      sentBody: Document | XMLHttpRequestBodyInit | null = null
      open = vi.fn()
      constructor() { FakeXhr.current = this }
      addEventListener(type: string, listener: EventListener) {
        this.listeners.set(type, listener as () => void)
      }
      getResponseHeader() { return 'application/json' }
      send(body: Document | XMLHttpRequestBodyInit | null) {
        this.sentBody = body
        this.upload.send('progress', {
          lengthComputable: true,
          loaded: 40,
          total: 100,
        } as ProgressEvent)
        this.listeners.get('load')?.()
      }
    }

    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    const form = new FormData()
    form.append('image', new Blob(['image']), 'a.png')

    await expect(uploadImageWithProgress(form, progress)).resolves.toEqual(result)

    expect(FakeXhr.current.open).toHaveBeenCalledWith('POST', '/api/upload')
    expect(FakeXhr.current.withCredentials).toBe(true)
    expect(FakeXhr.current.sentBody).toBe(form)
    expect(progress).toHaveBeenCalledWith(40, 100)
  })
})
