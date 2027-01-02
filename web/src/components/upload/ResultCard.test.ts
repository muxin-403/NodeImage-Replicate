import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ResultCard from './ResultCard.vue'

vi.mock('@/lib/notify', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
  notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))

describe('ResultCard', () => {
  it('shows the uploaded file and changes the generated format', async () => {
    const wrapper = mount(ResultCard, {
      props: {
        item: {
          id: 'abc123',
          url: 'https://img.example.test/uploads/2027/a.webp',
          thumbUrl: 'https://img.example.test/uploads/thumbs/a.webp',
          size: 2048,
          width: 800,
          height: 600,
          format: 'webp',
          filename: 'photo.webp',
        },
      },
    })

    expect(wrapper.text()).toContain('photo.webp')
    expect(wrapper.find('input').element.value).toBe('https://img.example.test/uploads/2027/a.webp')

    const markdownButton = wrapper.findAll('button').find((button) => button.text() === 'Markdown')
    expect(markdownButton).toBeTruthy()
    await markdownButton!.trigger('click')

    expect(wrapper.find('input').element.value).toBe('![image](https://img.example.test/uploads/2027/a.webp)')
  })
})
