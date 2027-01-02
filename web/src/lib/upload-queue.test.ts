import { describe, expect, it, vi } from 'vitest'
import { runUploadQueue, type UploadQueueSnapshot } from './upload-queue'

const wait = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds))

describe('upload queue', () => {
  it('never exceeds the configured concurrency and reports weighted progress', async () => {
    let active = 0
    let maximum = 0
    const snapshots: UploadQueueSnapshot[] = []
    const items = Array.from({ length: 5 }, (_, index) => ({
      id: String(index),
      label: `image-${index}.jpg`,
      size: (index + 1) * 100,
      run: async (report: (progress: { phase?: 'uploading'; loaded?: number; total?: number }) => void) => {
        active++
        maximum = Math.max(maximum, active)
        report({ phase: 'uploading', loaded: 0, total: 100 })
        await wait(10)
        report({ phase: 'uploading', loaded: 100, total: 100 })
        active--
        return index
      },
    }))

    const result = await runUploadQueue(items, {
      concurrency: 2,
      onSnapshot: snapshot => snapshots.push(snapshot),
    })

    expect(maximum).toBe(2)
    expect(result).toEqual({ completed: 5, total: 5 })
    expect(snapshots.at(-1)?.percent).toBe(100)
    expect(snapshots.at(-1)?.completed).toBe(5)
  })

  it('retries a retryable error without blocking other files', async () => {
    let attempts = 0
    const results: string[] = []
    const errors: string[] = []
    const items = [
      {
        id: 'retry',
        label: 'retry.jpg',
        size: 1,
        run: async () => {
          attempts++
          if (attempts === 1) throw new Error('busy')
          return 'retry-ok'
        },
      },
      {
        id: 'other',
        label: 'other.jpg',
        size: 1,
        run: async () => 'other-ok',
      },
    ]

    await runUploadQueue(items, {
      concurrency: 2,
      maxRetries: 1,
      retryDelayMs: 0,
      shouldRetry: () => true,
      onResult: result => { results.push(result) },
      onError: error => { errors.push((error as Error).message) },
    })

    expect(attempts).toBe(2)
    expect(results.sort()).toEqual(['other-ok', 'retry-ok'])
    expect(errors).toEqual([])
  })

  it('isolates terminal failures and still completes the batch', async () => {
    const onError = vi.fn()
    const items = [
      { id: 'bad', label: 'bad.jpg', size: 1, run: async () => { throw new Error('broken') } },
      { id: 'good', label: 'good.jpg', size: 1, run: async () => 'ok' },
    ]

    const result = await runUploadQueue(items, {
      concurrency: 2,
      maxRetries: 0,
      onError,
    })

    expect(result.completed).toBe(2)
    expect(onError).toHaveBeenCalledOnce()
  })
})
