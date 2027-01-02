import { readonly, shallowReactive } from 'vue'

export type NotificationType = 'success' | 'info' | 'warning' | 'error'

export type NotificationAction = {
  label: string
  onClick: () => void
}

export type NotificationOptions = {
  duration?: number
  description?: string
  dismissible?: boolean
  action?: NotificationAction
}

export type NotificationItem = {
  id: string
  type: NotificationType
  message: string
  description?: string
  duration: number
  dismissible: boolean
  action?: NotificationAction
}

const DEFAULT_DURATION = 3200
const MAX_VISIBLE = 5
const items = shallowReactive<NotificationItem[]>([])
const timers = new Map<string, ReturnType<typeof setTimeout>>()
let sequence = 0

export const notificationItems = readonly(items)

function dismiss(id: string) {
  const index = items.findIndex((item) => item.id === id)
  if (index !== -1) items.splice(index, 1)

  const timer = timers.get(id)
  if (timer) clearTimeout(timer)
  timers.delete(id)
}

function clear() {
  for (const timer of timers.values()) clearTimeout(timer)
  timers.clear()
  items.splice(0)
}

function show(type: NotificationType, message: string, options: NotificationOptions = {}) {
  while (items.length >= MAX_VISIBLE) {
    const oldest = items[0]
    if (!oldest) break
    dismiss(oldest.id)
  }

  const duration = Math.max(0, options.duration ?? DEFAULT_DURATION)
  const item: NotificationItem = {
    id: `notification-${Date.now()}-${++sequence}`,
    type,
    message,
    description: options.description,
    duration,
    dismissible: options.dismissible ?? true,
    action: options.action,
  }
  items.push(item)

  if (duration > 0) {
    timers.set(
      item.id,
      setTimeout(() => dismiss(item.id), duration),
    )
  }

  return item.id
}

export const notify = {
  success: (message: string, options?: NotificationOptions) => show('success', message, options),
  info: (message: string, options?: NotificationOptions) => show('info', message, options),
  warning: (message: string, options?: NotificationOptions) => show('warning', message, options),
  error: (message: string, options?: NotificationOptions) => show('error', message, options),
  message: (message: string, options?: NotificationOptions & { type?: NotificationType }) =>
    show(options?.type ?? 'info', message, options),
  dismiss,
  clear,
}

export const toast = notify
export const dismissNotification = notify.dismiss
