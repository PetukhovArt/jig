import { execFileSync, spawnSync } from 'node:child_process'
import { delimiter, join } from 'node:path'

const args = process.argv.slice(2)
const WITH_VALUE = new Set(['-o', '-L', '-i', '-p'])
while (args[0]?.startsWith('-')) args.splice(0, WITH_VALUE.has(args[0]) ? 2 : 1)
const [host, ...command] = args
if (host === 'box.unreachable') {
  process.stderr.write(`ssh: Could not resolve hostname ${host}\n`)
  process.exit(255)
}
const gitExec = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim()
const bash = process.platform === 'win32' ? join(gitExec, '..', '..', '..', 'usr', 'bin', 'bash.exe') : 'bash'
const env = { ...process.env, PATH: `${gitExec}${delimiter}${process.env.PATH ?? ''}` }
const result = spawnSync(bash, ['-c', command.join(' ')], { stdio: 'inherit', env })
process.exit(result.status ?? 1)
