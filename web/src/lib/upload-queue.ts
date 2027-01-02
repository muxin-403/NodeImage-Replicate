export type UploadPhase = 'waiting' | 'optimizing' | 'uploading' | 'retrying' | 'done' | 'error'

export type UploadProgressReport = {
  phase?: Exclude<UploadPhase, 'waiting' | 'done' | 'error'>
  loaded?: number
  total?: number
}

export type UploadQueueItem<T> = {
  id: string
  label: string
  size: number
  run: (report: (progress: UploadProgressReport) => void) => Promise<T>
}

export type UploadQueueSnapshot = {
  active: number
  completed: number
  total: number
  percent: number
  activeItems: Array<{ id: string; label: string; phase: UploadPhase }>
}

type UploadQueueOptions<T> = {
  concurrency?: number
  maxRetries?: number
  retryDelayMs?: number
  shouldRetry?: (error: unknown, attempt: number) => boolean
  onSnapshot?: (snapshot: UploadQueueSnapshot) => void
  onResult?: (result: T, item: UploadQueueItem<T>) => void | Promise<void>
  onError?: (error: unknown, item: UploadQueueItem<T>) => void
}

const wait = (milliseconds: number) => new Promise(resolve => window.setTimeout(resolve, milliseconds))

export async function runUploadQueue<T>(
  items: UploadQueueItem<T>[],
  options: UploadQueueOptions<T> = {},
) {
  const concurrency = Math.max(1, Math.floor(options.concurrency ?? 2))
  const maxRetries = Math.max(0, Math.floor(options.maxRetries ?? 1))
  const total = items.length
  const weights = items.map(item => Math.max(1, item.size))
  const totalWeight = weights.reduce((sum, value) => sum + value, 0)
  const loaded = new Map<string, number>()
  const phases = new Map<string, UploadPhase>()
  const activeIds = new Set<string>()
  let completed = 0
  let cursor = 0

  const emit = () => {
    const loadedWeight = items.reduce((sum, item, index) => sum + (weights[index] || 1) * (loaded.get(item.id) || 0), 0)
    const snapshot: UploadQueueSnapshot = {
      active: activeIds.size,
      completed,
      total,
      percent: total ? Math.round((loadedWeight / totalWeight) * 100) : 0,
      activeItems: [...activeIds].map(id => {
        const item = items.find(entry => entry.id === id)!
        return { id, label: item.label, phase: phases.get(id) || 'waiting' }
      }),
    }
    options.onSnapshot?.(snapshot)
  }

  const runItem = async (item: UploadQueueItem<T>) => {
    let attempt = 0
    while (true) {
      try {
        loaded.set(item.id, 0)
        phases.set(item.id, 'uploading')
        emit()
        const result = await item.run(progress => {
          if (progress.phase) phases.set(item.id, progress.phase)
          if (Number.isFinite(progress.total) && (progress.total || 0) > 0) {
            loaded.set(item.id, Math.min(1, Math.max(0, (progress.loaded || 0) / progress.total!)))
          }
          emit()
        })
        loaded.set(item.id, 1)
        phases.set(item.id, 'done')
        completed++
        emit()
        try { await options.onResult?.(result, item) }
        catch (error) { console.error('Upload result handler failed:', error) }
        return
      } catch (error) {
        const retry = attempt < maxRetries && options.shouldRetry?.(error, attempt) === true
        if (retry) {
          attempt++
          loaded.set(item.id, 0)
          phases.set(item.id, 'retrying')
          emit()
          await wait(Math.max(0, options.retryDelayMs ?? 800))
          continue
        }
        loaded.set(item.id, 1)
        phases.set(item.id, 'error')
        completed++
        emit()
        options.onError?.(error, item)
        return
      }
    }
  }

  const worker = async () => {
    while (true) {
      const index = cursor++
      if (index >= items.length) return
      const item = items[index]
      if (!item) return
      activeIds.add(item.id)
      phases.set(item.id, 'waiting')
      emit()
      await runItem(item)
      activeIds.delete(item.id)
      emit()
    }
  }

  emit()
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()))
  return { completed, total }
}
