import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notify, notificationItems, toast } from './notify'

describe('notifications', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    notify.clear()
  })

  afterEach(() => {
    notify.clear()
    vi.useRealTimers()
  })

  it('queues typed notifications with safe defaults', () => {
    notify.success('保存成功')
    notify.info('正在处理')
    notify.warning('空间不足')
    notify.error('操作失败')

    expect(notificationItems.map(({ type, message, duration, dismissible }) => ({
      type,
      message,
      duration,
      dismissible,
    }))).toEqual([
      { type: 'success', message: '保存成功', duration: 3200, dismissible: true },
      { type: 'info', message: '正在处理', duration: 3200, dismissible: true },
      { type: 'warning', message: '空间不足', duration: 3200, dismissible: true },
      { type: 'error', message: '操作失败', duration: 3200, dismissible: true },
    ])
  })

  it('dismisses notifications automatically after their duration', () => {
    const id = notify.success('很快消失', { duration: 500 })

    vi.advanceTimersByTime(499)
    expect(notificationItems.map((item) => item.id)).toContain(id)

    vi.advanceTimersByTime(1)
    expect(notificationItems.map((item) => item.id)).not.toContain(id)
  })

  it('keeps only the five newest notifications', () => {
    for (let index = 0; index < 7; index += 1) {
      notify.info(`通知 ${index}`)
    }

    expect(notificationItems).toHaveLength(5)
    expect(notificationItems[0].message).toBe('通知 2')
    expect(notificationItems[4].message).toBe('通知 6')
  })

  it('exports a vue-sonner compatible toast alias', () => {
    const id = toast.message('自定义类型', { type: 'warning', duration: 0 })
    const item = notificationItems.find((entry) => entry.id === id)

    expect(item).toMatchObject({
      type: 'warning',
      message: '自定义类型',
      duration: 0,
    })

    vi.runAllTimers()
    expect(notificationItems).toHaveLength(1)
  })
})
