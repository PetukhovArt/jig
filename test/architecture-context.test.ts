import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { fileContext } from '../src/architecture/context'

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('jig architecture context', () => {
  it('asks the configured tool about each planned file, and names its failure', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jig-arch-'))
    dirs.push(root)
    writeFileSync(join(root, 'layer.mjs'), "const f = process.argv[2]; if (f.startsWith('lib/')) { console.error('no layer for ' + f); process.exit(3) } console.log('layer of ' + f)\n")
    expect(await fileContext(root, 'node layer.mjs {file}', 'src/app/export.ts')).toBe('layer of src/app/export.ts')
    expect(await fileContext(root, 'node layer.mjs {file}', 'lib/x.ts')).toBe('failed: exit 3: no layer for lib/x.ts')
  })
})
