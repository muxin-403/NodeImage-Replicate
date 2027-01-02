export type User = {
  id: string
  username: string
  level: number
  dailyUploads?: number
  dailyUploadLimit?: number
  apiKey?: string
}

export type UserStatusResponse = {
  authenticated: boolean
  id?: string
  username?: string
  level?: number
  dailyUploads?: number
  dailyUploadLimit?: number
  apiKey?: string
}

export type Branding = {
  name: string
  subtitle: string
  icon: string
  registrationEnabled: boolean
  uploadMaxFileBytes: number
}

export type ImageItem = {
  id: string
  userId?: string
  filename: string
  thumbName?: string | null
  mime?: string
  size: number
  width?: number
  height?: number
  createdAt: number
  autoDelete?: number | boolean
  deleteAfterDays?: number | null
  storage?: 'local' | 'webdav'
  url: string
  thumbUrl: string
}

export type UploadResult = {
  id: string
  url: string
  thumbUrl: string
  size: number
  width: number
  height: number
  format: string
  markdown?: string
  html?: string
  bbcode?: string
  filename?: string
}

export type ImageListResponse = {
  items: ImageItem[]
  total: number
  totalPages: number
  currentPage: number
}

export type Stats = {
  total: number
  totalSize: number
  today: number
}

export type BackupConfig = {
  intervalHours: number
  keepCount: number
  s3Endpoint: string
  s3Region: string
  s3Bucket: string
  s3AccessKey: string
  s3SecretKey: string
  webhookUrl: string
}

export type StorageConfig = {
  active: 'local' | 'webdav'
  webdav: {
    url: string
    rootPath: string
    username: string
    passwordSet: boolean
    passwordSource?: 'environment' | 'encrypted' | 'unavailable' | 'request' | 'database' | 'none'
    allowPrivateNetwork: boolean
    configured: boolean
  }
  remoteImages: number
  environmentLocked: boolean
}

export type StorageTestResult = {
  message: string
  driver: 'local' | 'webdav'
}

export type VersionInfo = {
  projectUrl?: string
  currentVersion?: string
  revision?: string
  status?: string
  available?: boolean
  latest?: { tag: string; version: string; publishedAt: string; url?: string }
  checking?: boolean
  ignored?: boolean
}

export type UserRecord = {
  id: string
  username: string
  level: number
  createdAt: number
}

export type BackupStatus = {
  s3: { configured: boolean; endpoint: string | null; bucket: string | null }
  webhook: { configured: boolean; url: string | null }
  intervalHours: number
  keepCount: number
}
