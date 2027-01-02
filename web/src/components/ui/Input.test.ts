import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import Input from './Input.vue'

describe('Input', () => {
  it('emits updates for v-model', async () => {
    const update = vi.fn()
    const wrapper = mount(Input, {
      props: {
        modelValue: '',
        'onUpdate:modelValue': update,
      },
    })

    await wrapper.find('input').setValue('nodeimage')
    expect(update).toHaveBeenLastCalledWith('nodeimage')
  })

  it('supports the number v-model modifier', async () => {
    const update = vi.fn()
    const wrapper = mount(Input, {
      props: {
        modelValue: 1,
        modelModifiers: { number: true },
        'onUpdate:modelValue': update,
      },
    })

    await wrapper.find('input').setValue('42')
    expect(update).toHaveBeenLastCalledWith(42)
  })
})
