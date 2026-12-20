import { mkdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { pngSize } from './png'
import { EVIDENCE_PAGE } from '../dir'
import { writeFileAtomic } from '../../core/state'
import { renderPage } from './page'
import type { Report } from './report'
import type { ProveResult } from './result'

export function readEvidenceImage(directory: string, file: string): Buffer {
  if (/[:\\\x00-\x1f]/.test(file) || file.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('invalid evidence path')
  const root = realpathSync(directory)
  const path = realpathSync(resolve(root, file))
  const inside = relative(root, path)
  if (!inside || inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside) || !statSync(path).isFile()) throw new Error('image outside evidence directory')
  return readFileSync(path)
}

function embeddedPng(directory: string): (file?: string) => string {
  const images = new Map<string, string>()
  return file => {
    if (!file) return ''
    const known = images.get(file)
    if (known !== undefined) return known
    try {
      const image = readEvidenceImage(directory, file)
      pngSize(image)
      const url = 'data:image/png;base64,' + image.toString('base64')
      images.set(file, url)
      return url
    } catch {
      return ''
    }
  }
}

const restoreImages = `
const sources = JSON.parse(document.getElementById('jig-images').textContent)
const links = new Map()
function attach(root) {
  for (const element of root.querySelectorAll('[data-jig-src],[data-jig-href]')) {
    if (element.hasAttribute('data-jig-src')) {
      element.src = sources[element.dataset.jigSrc]
    } else {
      const id = element.dataset.jigHref
      if (!links.has(id)) {
        const bytes = Uint8Array.from(atob(sources[id].split(',')[1]), c => c.charCodeAt(0))
        links.set(id, URL.createObjectURL(new Blob([bytes], {type:'image/png'})))
      }
      element.href = links.get(id)
    }
  }
}
attach(document)
for (const template of document.querySelectorAll('template')) attach(template.content)
`

export function writeAcceptancePage(dir: string, result: ProveResult, deviations: string | undefined, report: Report): void {
  mkdirSync(dir, { recursive: true })
  const image = embeddedPng(dir)
  const sources = new Map<string, number>()
  const asset = (file?: string): string => {
    const url = image(file)
    if (!url) return ''
    const id = sources.get(url) ?? sources.size
    sources.set(url, id)
    return '#jig-png-' + id
  }
  const marker = '<!--jig-embedded-images-->'
  const page = renderPage(result, deviations, report, asset, marker)
    .replace(/\b(src|href)="#jig-png-(\d+)"/g, 'data-jig-$1="$2"')
  const embedded = sources.size ? `<script type="application/json" id="jig-images">${JSON.stringify([...sources.keys()])}</script><script>{${restoreImages}}</script>` : ''
  writeFileAtomic(resolve(dir, EVIDENCE_PAGE), page.replace(marker, () => embedded))
}
