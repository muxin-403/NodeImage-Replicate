import type {
  BackupConfig,
  BackupStatus,
  Branding,
  ImageListResponse,
  Stats,
  StorageConfig,
  StorageTestResult,
  UploadResult,
  UserRecord,
  UserStatusResponse,
  VersionInfo,
} from './types'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown
  silent401?: boolean
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let message = response.statusText || '请求失败'
    try {
      const data = await response.json() as { message?: string; error?: string }
      message = data.message || data.error || message
    } catch {
      const text = await response.text().catch(() => '')
      if (text) message = text
    }
    if (response.status === 401 && !response.url.endsWith('/api/user/status')) {
      window.dispatchEvent(new CustomEvent('nodeimage:auth-expired'))
    }
    throw new ApiError(response.status, message)
  }
  if (response.status === 204) return undefined as T
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) return await response.text() as T
  return await response.json() as T
}

export async function request<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers)
  let body: BodyInit | undefined
  if (options.body instanceof FormData) {
    body = options.body
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body)
    headers.set('Content-Type', 'application/json')
  }
  const response = await fetch(url, {
    ...options,
    headers,
    body,
    credentials: 'include',
  })
  return parseResponse<T>(response)
}

export const api = {
  userStatus: () => request<UserStatusResponse>('/api/user/status'),

  login: (username: string, password: string) =>
    request<{ message: string; user: { username: string; level: number }; defaultCreds?: boolean }>(
      '/api/auth/login',
      { method: 'POST', body: { username, password } },
    ),

  register: (username: string, password: string) =>
    request<{ message: string; user: { username: string; level: number } }>(
      '/api/auth/register',
      { method: 'POST', body: { username, password } },
    ),

  logout: () => request<{ message: string }>('/api/auth/logout', { method: 'POST' }),

  updateCredentials: (oldPassword: string, newUsername: string, newPassword: string) =>
    request<{ message: string }>('/api/user/credentials', {
      method: 'POST',
      body: { oldPassword, newUsername, newPassword },
    }),

  branding: () => request<Branding>('/api/settings/branding'),

  saveBranding: (payload: Partial<Branding>) =>
    request<{ message: string; branding: Branding }>('/api/settings/branding', {
      method: 'POST',
      body: payload,
    }),

  apiKey: () => request<{ apiKey: string }>('/api/user/api-key'),

  regenerateApiKey: () =>
    request<{ apiKey: string }>('/api/user/regenerate-api-key', { method: 'POST' }),

  uploadImage: (formData: FormData) =>
    request<UploadResult>('/api/upload', { method: 'POST', body: formData }),

  images: (page = 1, limit = 12) =>
    request<ImageListResponse>(`/api/images?page=${page}&limit=${limit}`),

  deleteImages: (ids: string[]) =>
    request<{ message: string }>('/api/images/delete', { method: 'POST', body: { ids } }),

  stats: () => request<Stats>('/api/stats'),

  adminUsers: () => request<{ users: UserRecord[] }>('/api/admin/users'),

  updateUser: (id: string, username: string, password: string) =>
    request<{ message: string }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'POST',
      body: { username, password },
    }),

  deleteUser: (id: string) =>
    request<{ message: string }>(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  backupConfig: () => request<BackupConfig>('/api/settings/backup'),

  saveBackupConfig: (payload: BackupConfig) =>
    request<{ message: string; config: BackupConfig }>('/api/settings/backup', {
      method: 'POST',
      body: payload,
    }),

  testS3: () =>
    request<{ message: string }>('/api/settings/backup/test-s3', { method: 'POST' }),

  testWebhook: () =>
    request<{ message: string }>('/api/settings/backup/test-webhook', { method: 'POST' }),

  backupStatus: () => request<BackupStatus>('/api/backup/status'),

  triggerBackup: () =>
    request<{ success: boolean; message: string }>('/api/backup/auto', { method: 'POST' }),

  downloadBackup: async () => {
    const link = document.createElement('a')
    link.href = '/api/backup'
    link.download = `nodeimage-backup-${new Date().toISOString().slice(0, 10)}.tar.gz`
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
  },

  restoreBackup: (file: File) => {
    const formData = new FormData()
    formData.append('backup', file)
    return request<{ message: string }>('/api/backup/restore', {
      method: 'POST',
      body: formData,
    })
  },

  storageConfig: () => request<StorageConfig>('/api/settings/storage'),

  saveStorageConfig: (payload: {
    active: 'local' | 'webdav'
    webdav: {
      url: string
      rootPath: string
      username: string
      password?: string
      clearPassword?: boolean
      allowPrivateNetwork: boolean
    }
  }) =>
    request<{ message: string; storage: StorageConfig }>('/api/settings/storage', {
      method: 'POST',
      body: payload,
    }),

  testStorage: (payload: {
    active: 'local' | 'webdav'
    webdav: {
      url: string
      rootPath: string
      username: string
      password?: string
      clearPassword?: boolean
      allowPrivateNetwork: boolean
    }
  }) =>
    request<StorageTestResult>('/api/settings/storage/test', {
      method: 'POST',
      body: payload,
    }),

  version: () => request<VersionInfo>('/api/app/version', { cache: 'no-store' }),
}
