import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, request } from './api'

describe('request', () => {
  afterEach(() => vi.restoreAllMocks())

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
})
