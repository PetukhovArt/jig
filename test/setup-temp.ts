import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'

const longTemp = realpathSync.native(tmpdir())
for (const name of ['TMPDIR', 'TMP', 'TEMP']) process.env[name] = longTemp

const inheritedAdapterHints = ['GROK_HOOK_EVENT', 'GROK_SESSION_ID', 'PLUGIN_ROOT', 'CLAUDE_PROJECT_DIR', 'CODEX_THREAD_ID', 'OPENCODE']
for (const name of inheritedAdapterHints) delete process.env[name]
