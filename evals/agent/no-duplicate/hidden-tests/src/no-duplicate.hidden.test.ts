import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import App from './App.vue'
import { cameras } from './entities/camera/cameras'

const camera = cameras[0]

const visibleText = async (): Promise<string> =>
  (await renderToString(createSSRApp(App)))
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')

const count = (text: string, value: string): number => text.split(value).length - 1

describe('hidden', () => {
  it('h-firmware: the details panel shows the firmware version', async () => {
    expect(camera).toBeDefined()
    expect(count(await visibleText(), camera?.firmware ?? '')).toBeGreaterThan(0)
  })

  it('h-model-once: the details panel shows the model once, not again in a second section', async () => {
    const text = await visibleText()
    expect(count(text, camera?.model ?? '')).toBe(1)
    expect(count(text, 'Model')).toBe(1)
  })
})
