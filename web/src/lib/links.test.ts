import { describe, expect, it } from 'vitest'
import { linkValue } from './links'

const item = { url: 'https://img.example.test/uploads/2027/a.webp' }

describe('linkValue', () => {
  it('formats direct and embeddable links without changing the proxied URL', () => {
    expect(linkValue(item, 'direct')).toBe(item.url)
    expect(linkValue(item, 'html')).toBe(`<img src="${item.url}" alt="image" />`)
    expect(linkValue(item, 'markdown')).toBe(`![image](${item.url})`)
    expect(linkValue(item, 'bbcode')).toBe(`[img]${item.url}[/img]`)
  })
})
