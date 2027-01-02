import type { ImageItem, UploadResult } from './types'

export type LinkFormat = 'direct' | 'html' | 'markdown' | 'bbcode'

export function linkValue(item: ImageItem | UploadResult, format: LinkFormat) {
  switch (format) {
    case 'html':
      return `<img src="${item.url}" alt="image" />`
    case 'markdown':
      return `![image](${item.url})`
    case 'bbcode':
      return `[img]${item.url}[/img]`
    default:
      return item.url
  }
}
