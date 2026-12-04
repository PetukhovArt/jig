# Slots with running app instances

A **slot** is a worktree with packages installed and the dev server always running, bound to a number N that offsets every port: the dev server and the port the app opens for the app control tool. Slot 0 is the main checkout, left untouched. Slots 1 and up run at once and show branches. Ports come from N by a fixed formula (`parallel-no-app.md`, Slot math), so two slots never overlap. A slot gives ports and environment only: jig starts no app and writes no file for any app control tool.

## Config: the `slots` section of `.jig/config.jsonc`

A human edits it; `jig slot new` refuses without it. Then detect the values, propose the section and wait for the user to write it. Never hardcode ports or commands. Schema: `schema/config.schema.json`; the keys are listed in `docs/configuration.md`.

```jsonc
"slots": {
  "worktreesDir": "..",
  "install": "npm ci --prefer-offline --no-audit --no-fund",
  "ports": {
    "VITE_SERVER_PORT": { "base": 3000, "step": 10, "target": ".env" },
    "REMOTE_DEBUG_PORT": { "base": 9876, "step": 1, "target": ".env" }
  },
  "slotEnv": { "key": "SLOT", "target": ".env" },
  "clearCache": []
},
"worktree": { "seedExclude": [], "copyFiles": [], "depsPool": {} }
```

- `ports`: each entry takes `base` and `step` (both required) and `target` (default `.env`); `slot new` writes `base + N*step` into the target. `slotEnv` writes N itself, only when the dev script already derives its ports from a slot number.
- `ready`: a command that exits 0 once the app in a slot reaches its working screen, not only once a port answers (a page that renders its main list, a health route that checks the backend). `jig slot ready <N> [--timeout <s>]` runs it in the slot dir with the slot's ports and `JIG_SLOT` in the environment, every 2 s until it passes or the timeout (default 120 s) runs out. Run it after starting the app and before driving it; a verifier runs it before every check.
- `dev`, `runtime`, `verifyRuntime`, `linkedPackages`, `instance` are validated and never read: they are notes for the agent (the dev command, the app runtime, the runtime the control tool attaches to, local `npm link` deps, per-runtime identity). Nothing acts on them.
- `clearCache`: build-cache dirs wiped at `slot new`, for env baked at build time (Install and build cache). `worktree.copyFiles`: files inside a folder ignored in full that seed must copy too (`git ls-files --others --ignored --exclude-standard --directory` shows such folders as one `dir/` line). `worktree.seedExclude`: ignored files that must not reach another checkout. `worktree.depsPool`: `{}` for an npm or yarn project whose `node_modules` costs minutes to install.

Rules for the proposal:
- Read port **base** values from the main checkout's real config or `.env`; never guess. If `.env` is unreadable, ask for the port values by name only and never echo other contents.
- `step` must exceed the count of ports one instance opens. Restate the math with real numbers so the user can check it ("slot 1 gives VITE_SERVER_PORT=3010, REMOTE_DEBUG_PORT=9877").
- Pick the control-port base away from 9222 (Chrome's own default) and from anything a local service listens on (`netstat` first).
- A dev script that already enables a debug port is a hint, not a launch: it usually hardcodes both ports, and a `cross-env` inside it overrides outer env. Read it for the mechanism, then build a per-slot launch (Instance isolation).
- For tauri the frontend port is usually a literal in `build.beforeDevCommand` plus `build.devUrl`: override both through a generated config file.

### Cross-project port bands

Slot math is per repo, so two projects with the same bases collide when both run slots: `EADDRINUSE`, or the control tool attaching to the other project's app. Before proposing a new section, glob `.jig/config.jsonc` across the checkout roots the user works in, read each `slots.ports` base and step, and treat `base` to `base + step * (highest plausible slot)` as occupied. Claim a free band, keep at least `10 × step` between bands of the same kind of port, and put a comment next to the port naming the bands it avoids: the next detection reads it.

## Provision

`jig slot new [--slug <s>] [--branch <b>]` prunes worktrees, takes the lowest free N, adds the worktree, seeds it, writes the ports and `slotEnv`, wipes `clearCache`, and installs (or fills `node_modules` from the dependency pool). It prints `slot <N> <path> ports <k=v ...>`; `slot ls` and `slot show` print the same ports. Then, inside the path:

1. **Relink** local `npm link` deps yourself: a plain `npm ci` reverts them to the registry copy.
2. **Env files**: check the dotenv path in the bundler config. An env file inside a folder ignored in full is not seeded, and the miss is silent: the build falls back to tracked defaults and the app points at the wrong backend with no error. Tell the user which `worktree.copyFiles` entry to add.
3. **Instance identity and launch.** Every slot runs its own app process beside the others. The main checkout's launch command reaches slot N's ports only when it reads them from the env files jig wrote. Otherwise bake the debug port and identity into the launch (Instance isolation). Provisioning is not complete until the multi-instance check passes.
4. Summarize: dir, branch, N, each dev port and URL, the control port, the dev command to run **from the slot dir**.

## Seed

`jig worktree seed <dir>` fills a worktree with what `git worktree add` leaves behind: every gitignored file, and every gitignored symlink (a link into the main checkout is re-pointed at the worktree). It copies no folder (`node_modules`, `dist`), skips `worktree.seedExclude`, never overwrites a file the branch tracks, and copies jig's own config when `.jig/` is ignored in full. Run it again at any time. On Windows a directory link needs Developer Mode; without it seed makes a junction.

## Show a branch

`jig slot show <N> <branch|commit>` checks the branch out detached, so the dev server reloads once, and installs when a lock file changed (with `depsPool`, from the pool). Only commits travel: commit in the feature worktree, then show again. It refuses a slot with tracked changes. Ownership and `--force`: `SKILL.md`. A dependency change can need a dev server restart that hot reload does not do.

## Install and build cache

**Own `node_modules` per slot, shared global package cache.** `--prefer-offline` pulls tarballs from the warm global cache (`~/.npm`, `%LocalAppData%\npm-cache`), `--no-audit --no-fund` cut slow round-trips.

**Dependency pool** (`worktree.depsPool`, `jig worktree deps <dir>`): later worktrees with the same lock file get a hardlink copy of an earlier install. Keys, gitignored lock files, `--save`, `--refresh` and `--prune`: `docs/configuration.md` and `docs/commands.md`. What bites an agent:
- A hardlinked file is one file in every worktree on that entry: a tool that edits `node_modules` in place (patch-package, a native rebuild) changes it everywhere.
- A reuse does not recreate what a postinstall build made outside `node_modules`: put that command in `depsPool.after`.
- `du` and Explorer count a hardlinked file per tree. Across volumes the files are copied.

If the lockfile pins stale integrity for republished private packages (`npm ci` fails with `EINTEGRITY`), install without it: `npm install --no-package-lock`. When a dependency's postinstall downloads a binary and the host drops the connection (`ECONNRESET`), install with `--ignore-scripts` and copy that package's folder from the main checkout, if the bundler does not need it at build time.

**Build cache must live inside the worktree.** Bundler caches default into `node_modules` (`node_modules/.cache/webpack`, `node_modules/.vite`) and die with any reinstall. Point them at a worktree-root dir (webpack `cache.cacheDirectory`, vite `cacheDir`, resolved from the config's `__dirname`).

**Baked env vs a stale cache.** When env is inlined at build time (webpack `DefinePlugin`, Vite `define`), a reused cache serves the old values even after the env file is fixed: webpack's cache keys on config and lock file, not on env files. Symptom: a correct env file, yet the app hits the old backend until the cache is cleared and the server restarted. Stopgap: `clearCache`. Durable fix, project side: derive `cache.name` or `cache.version` from the inlined env vars (`buildDependencies` tracks files, not `process.env`); then `clearCache` can be `[]`.

## Instance isolation

Two guarantees per slot N: its app process runs beside every other slot, and the control tool for slot N attaches only to that slot's app. That takes a distinct **identity** (so the OS single-instance lock and the data dirs differ) and a distinct **control port**.

jig adds no flags to anything it does not start: the debug port, user-data dir, identifier and frontend port must already be in the launch command or in the env files jig wrote. Point the tool at the slot's ports as `slot new`, `slot ls` or `slot show` print them, the way that tool takes a port (`skills/jig/SKILL.md`, App control).

### electron
- **Identity:** `--user-data-dir=<scratch>/userdata` or the project's user-data env var. `app.requestSingleInstanceLock()` hands off to the first instance and quits the second, and two instances sharing one `userData` corrupt each other.
- **Debug port:** `--remote-debugging-port=<port>`, when the tool attaches to the running app. Electron reads the switch only if the main process forwards it (`app.commandLine.appendSwitch`); `electron-vite` swallows CLI args passed through `npm run dev`, so the usual carrier is an env var the main process reads.

When the port or `userData` is hardcoded in tracked source, make it read env and keep the current value as fallback:
```js
app.commandLine.appendSwitch("remote-debugging-port", process.env.APP_DEBUG_PORT || "9333");
if (process.env.APP_USER_DATA_DIR) app.setPath("userData", path.resolve(process.env.APP_USER_DATA_DIR));
```
Put the second line before `requestSingleInstanceLock()`. Commit this once to the base branch, or apply it in the slot and `git update-index --skip-worktree <file>` (each worktree has its own index; re-apply if the file changes upstream). It must not ride on every task branch.

### tauri
`tauri.conf.json` lives in a varying dir (`src-tauri/`, `tauri/`): glob for it. Override identity, frontend port and debug port without touching tracked files, **through a generated config file, not the `TAURI_CONFIG` env var**: on the Tauri v2 CLI (verified on 2.10) that env patch is silently ignored, the slot inherits slot 0's `devUrl` and `beforeDevCommand`, and dies on `EADDRINUSE` for the main checkout's port. Write the patch to `<scratch>/tauri-slot-<N>.conf.json` and run `tauri dev --config <abs path>`.
- **Identity:** `com.acme.app` becomes `com.acme.app.s<N>` in the patch. `tauri-plugin-single-instance` keys on the identifier; without that plugin, instances already coexist.
- **Frontend port:** patch both `build.devUrl` and `build.beforeDevCommand` so they agree; patching one is the common miss.
- **Debug port (webview):** Windows env `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>`, Linux `WEBKIT_INSPECTOR_SERVER=127.0.0.1:<port>`.

Do not reuse an existing debug-port dev script as is: make it slot-aware once on the base branch (it reads `SLOT` and the port env keys, writes the patch file when `SLOT > 0`, execs `tauri dev --config`), or build the launch per slot (`npx cross-env APP_ENV=dev WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=... npx tauri dev --config <scratch>/tauri-slot-<N>.conf.json`). A script that spawns `tauri dev` once is safer: an auto-restarting supervisor that kills whatever holds "its" ports kills the main checkout's dev server from a slot with default ports.

### browser
- **Identity:** `--user-data-dir=<scratch>/chrome-profile`; without it Chrome's profile lock hands the URL to the running instance, on its debug port.
- **Debug port:** `--remote-debugging-port=<port>` in the same command.
- **Target:** the slot's own dev URL (`http://localhost:<base + N*step>/`). The three must agree; nothing validates it.

This is the case when the app ships as Electron or Tauri but verification drives Chrome against the dev server. The native-shell launch is a different path and must not run on the same ports at once. A bare node server has no window for the tool; it can carry `--inspect=<port>`.

### Multi-instance check (provisioning is not done until it passes)

1. Start the main checkout's app and leave it running.
2. From the slot dir, start slot N's app. Both windows must stay open: the second must not quit, hand off or hijack the first.
3. Ask the control tool for targets on the slot's port: exactly one. On slot 0's port: a different one.

A second instance that dies on launch has no isolated identity. A tool that finds nothing: start the app with the tool's own launcher; on a port conflict surface the owning PID and ask, never kill foreign processes.

## Run: which app instance does the check target?

One app process owns exactly one control port, so port and instance are 1:1: session cwd = slot dir `<repo>-s<N>-<slug>`, then its env files and `slot ls` row, then `base + N*step`, then that instance. Three invariants:
- **Never rely on a tool's default or inherited settings.** A tool config found by walking up from the cwd may belong to slot 0 and report success against the main app (a worktree inside the repo does exactly this: `native-worktrees.md`). Give the tool this slot's port explicitly and check which target it reached.
- Drive the tool only with this slot's ports, from the slot dir.
- The dev launch binds the same control port and identity the tool is given. Otherwise a manual `dev` spawns a second, port-less instance and the check attaches to another one than you develop in.

A tool that serves every checkout from one daemon can mix console and network logs between slots: keep each slot's log feed in its own scratch dir.

## Windows launch

Every detached launch typed into the agent's shell on Windows (`dev`, the control tool, a bare `webpack serve`) fails oddly from Git Bash: MSYS rewrites arguments before `cmd.exe` sees them (`cmd //c start "" /b` turns `/b` into `B:\`; `cmd /c start "title" ...` loses its quotes; `cmd /c "X:\a\b.cmd"` eats the backslashes). Each failure raises a **modal dialog** that blocks the shell until a human clicks OK. After the first timeout stop retrying the one-liner. Do not fix it with escaping: write two `.cmd` files with the agent's file-write tool (a quoted heredoc works too; `printf` and `node -e` read `\f`, `\U`, `\u` in Windows paths as escapes) into `<scratch>` = `%TEMP%\jig-slots\<repo>-s<N>\`, outside the worktree:

```cmd
:: <scratch>\slot-dev-run.cmd
@echo off
title slot<N> <worktreeDir> [<branch>] localhost:<devPort>
start "" /b cmd /c "ping -n 16 127.0.0.1 >nul & title slot<N> <worktreeDir> [<branch>] localhost:<devPort>"
cd /d <dir>
<the launch command with its port math substituted> > <scratch>\slot-dev.log 2>&1
```
```cmd
:: <scratch>\slot-dev-detach.cmd
@echo off
start "slot<N> <worktreeDir> [<branch>] localhost:<devPort>" /min cmd /c <scratch>\slot-dev-run.cmd
```

- The title is the slot number, the worktree dir name (no path), the branch in square brackets and the dev URL, so a human can tell the windows apart. No `|`, `&` or `>` in it: `title` is a `cmd` builtin.
- The delayed `title` line is required: `npx`, `cross-env` and the bundler rename the console, and every window ends up called `webpack`. The 16-ping delay (about 15 s) must outlast the dev server's startup output.
- Invoke with the absolute path in single quotes: from Git Bash `MSYS_NO_PATHCONV=1 cmd /c '<scratch>\slot-dev-detach.cmd'`, from PowerShell `cmd /c '<scratch>\slot-dev-detach.cmd'`. Expect `rc=0`, then prove liveness by port, never by exit code. A relative path failed.
- `cross-env` and other `node_modules/.bin` tools do not resolve bare in a launch run through `cmd`: use `npx cross-env`, the `.bin` path, or `cmd /c set "K=v"&& ...`.

## Teardown

A slot can have several launch paths alive: a native shell and a browser check are separate process trees on different control ports, and killing one leaves the other serving the dev port. Before declaring a slot stopped, list every port it can own (each dev port, each control port) and confirm all are free after a short delay.

1. Stop the slot's processes **by its ports** (`netstat -ano | findstr :<port>` then `taskkill /PID`; POSIX `lsof -ti :<port>`), never by process name: that hits the main checkout and every other slot. Never kill a port you did not provision.
2. Delete `<scratch>`.
3. `jig slot rm <N>` refuses while the worktree has tracked changes: stop and report; `--force` only when the user agrees. The branch stays unless the user asks.

## Guardrails

- A configured port already LISTENing before you start a dev server is not yours: report the owning PID and ask.
- **Changing a `ports` base or step does not migrate live slots.** Their env files keep the old numbers while the new math says otherwise. Rewrite each live slot's env files or remove the slot.
- jig marks a tracked env target `--skip-worktree`. An untracked, not ignored one goes into `.git/info/exclude`, so it stays out of task branches.
- Old slots: `jig worktree sweep` and the delete rule in `SKILL.md`; stop the slot's processes by port first.
