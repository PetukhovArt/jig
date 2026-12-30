#!/usr/bin/env node

// package.json
var version = "0.10.0";

// src/adapters/install.ts
import { existsSync as existsSync3, mkdirSync as mkdirSync3, readFileSync as readFileSync3, rmSync as rmSync2, writeFileSync as writeFileSync3 } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { dirname as dirname2, join as join3 } from "node:path";

// src/core/paths.ts
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

// src/adapters/project-dir.ts
var JIG_PROJECT_DIR = "JIG_PROJECT_DIR";
var AGENT_PROJECT_DIRS = { claude: "CLAUDE_PROJECT_DIR" };
var PROJECT_DIR_ENVS = [JIG_PROJECT_DIR, ...Object.values(AGENT_PROJECT_DIRS)];

// src/core/git.ts
import { spawnSync } from "node:child_process";
var MAX_BUFFER = 64 * 1024 * 1024;
var git = (args, cwd, input) => {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: MAX_BUFFER,
    ...input === void 0 ? {} : { input }
  });
  if (result.error) {
    return { ok: false, code: null, stdout: "", stderr: result.error.message };
  }
  return { ok: result.status === 0, code: result.status, stdout: result.stdout, stderr: result.stderr };
};
var firstLine = (text6) => {
  const line = text6.split("\n")[0]?.trim();
  return line === "" ? void 0 : line;
};
var gitToplevel = (cwd) => {
  const result = git(["rev-parse", "--show-toplevel"], cwd);
  return result.ok ? firstLine(result.stdout) : void 0;
};
var gitStatus = (cwd, paths = []) => {
  const result = git(["status", "--porcelain=v1", "-z", "--untracked-files=all", ...paths.length > 0 ? ["--", ...paths] : []], cwd);
  if (!result.ok) return void 0;
  const tokens = result.stdout.split("\0");
  const entries = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index] ?? "";
    if (token.length < 4) continue;
    const status = token.slice(0, 2);
    entries.push({ status, path: token.slice(3) });
    const hasOriginalPath = status.includes("R") || status.includes("C");
    if (hasOriginalPath) {
      index++;
    }
  }
  return entries;
};
var gitCurrentBranch = (cwd) => {
  const result = git(["symbolic-ref", "--quiet", "--short", "HEAD"], cwd);
  return result.ok ? firstLine(result.stdout) : void 0;
};
var gitShortSha = (cwd, length = 7) => {
  const result = git(["rev-parse", `--short=${length}`, "HEAD"], cwd);
  return result.ok ? firstLine(result.stdout) : void 0;
};

// src/core/paths.ts
var LOCAL_CONFIG = "config.local.jsonc";
var JIG_IGNORED = ["journal/", "runs/", "cache/", "ui/", LOCAL_CONFIG];
var JIG_GITIGNORE = `${JIG_IGNORED.join("\n")}
`;
var resolveProjectRoot = (cwd, env = process.env, names = PROJECT_DIR_ENVS) => {
  const fromEnv = names.map((name) => env[name]).find(Boolean);
  if (fromEnv) return resolve(fromEnv);
  return resolve(gitToplevel(cwd) ?? cwd);
};
var resolvePluginRoot = (env = process.env, entry = process.argv[1]) => {
  const fromEnv = env["CLAUDE_PLUGIN_ROOT"] || env["PLUGIN_ROOT"];
  if (fromEnv) return resolve(fromEnv);
  if (entry === void 0) return process.cwd();
  return dirname(dirname(resolve(entry)));
};
var jigPaths = (projectRoot) => {
  const dir2 = join(projectRoot, ".jig");
  const cache = join(dir2, "cache");
  return {
    dir: dir2,
    config: join(dir2, "config.jsonc"),
    localConfig: join(dir2, "config.local.jsonc"),
    gitignore: join(dir2, ".gitignore"),
    journal: join(dir2, "journal"),
    runs: join(dir2, "runs"),
    cache,
    ui: join(dir2, "ui"),
    sessions: join(cache, "sessions"),
    plan: join(cache, "plan.json"),
    heavyLock: join(cache, "heavy.lock"),
    tscCache: join(cache, "tsc"),
    eslintCache: join(cache, "eslint")
  };
};
var ensureJigDir = (projectRoot) => {
  const paths = jigPaths(projectRoot);
  mkdirSync(paths.dir, { recursive: true });
  if (!existsSync(paths.gitignore)) {
    writeFileSync(paths.gitignore, JIG_GITIGNORE);
    return paths;
  }
  const current = readFileSync(paths.gitignore, "utf8");
  const lines2 = current.split(/\r?\n/);
  const missing = [LOCAL_CONFIG, "ui/"].filter((line) => !lines2.includes(line));
  if (missing.length > 0) {
    appendFileSync(paths.gitignore, `${current === "" || current.endsWith("\n") ? "" : "\n"}${missing.join("\n")}
`);
  }
  return paths;
};
var toSlash = (path2) => path2.replace(/\\/g, "/");
var toProjectPath = (projectRoot, file, cwd = projectRoot) => {
  const absolute = isAbsolute(file) ? file : resolve(cwd, file);
  return toSlash(relative(projectRoot, absolute));
};

// src/adapters/agy-plugin.ts
import { cpSync, existsSync as existsSync2, mkdirSync as mkdirSync2, readdirSync, readFileSync as readFileSync2, rmSync, writeFileSync as writeFileSync2 } from "node:fs";
import { homedir } from "node:os";
import { join as join2 } from "node:path";
var MODEL_MAP = {
  opus: "pro",
  sonnet: "flash",
  haiku: "flash_lite"
};
var TOOL_MAP = {
  Read: "read_file",
  Edit: "edit_file",
  MultiEdit: "edit_file",
  Write: "write_file",
  Bash: "run_command",
  PowerShell: "run_command",
  TaskOutput: "manage_task",
  Agent: "invoke_subagent",
  Task: "invoke_subagent"
};
var MARKER_FILE = ".jig-managed";
var agyHome = (env = process.env) => env["AGY_HOME"] ?? join2(homedir(), ".gemini", "config");
var agyPluginDir = (env = process.env) => join2(agyHome(env), "plugins", "jig");
var mapTools = (raw) => {
  const cleaned2 = raw.trim().replace(/^\[|\]$/g, "");
  const mapped = [];
  for (const part of cleaned2.split(",")) {
    const token = part.trim().replace(/^['"]|['"]$/g, "");
    if (token === "") continue;
    const agyTool = TOOL_MAP[token];
    if (agyTool !== void 0 && !mapped.includes(agyTool)) mapped.push(agyTool);
  }
  return mapped;
};
var transformAgentForAgy = (markdown) => {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---(\n[\s\S]*)$/.exec(normalized);
  if (match === null) return markdown;
  const [, rawFrontmatter = "", body = ""] = match;
  const out = [];
  for (const line of rawFrontmatter.split("\n")) {
    const pair = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (pair === null) {
      out.push(line);
      continue;
    }
    const [, key = "", value = ""] = pair;
    if (key === "model") {
      const mapped = MODEL_MAP[value.trim()] ?? value.trim();
      out.push(`model: ${mapped}`);
    } else if (key === "tools" || key === "disallowedTools") {
      const mapped = mapTools(value);
      if (mapped.length > 0) out.push(`${key}: [${mapped.join(", ")}]`);
    } else {
      out.push(line);
    }
  }
  return `---
${out.join("\n")}
---${body}`;
};
var hookCmd = (pluginRoot, hook) => `node "${toSlash(join2(pluginRoot, "bin", "jig.mjs"))}" hook ${hook} --agent agy`;
var agyHooksJson = (pluginRoot) => ({
  jig: {
    SessionStart: [{ type: "command", command: hookCmd(pluginRoot, "session-start"), timeout: 15 }],
    PreInvocation: [{ type: "command", command: hookCmd(pluginRoot, "pre-invocation"), timeout: 10 }],
    PreToolUse: [
      {
        matcher: "write_file|edit_file",
        hooks: [{ type: "command", command: hookCmd(pluginRoot, "pre-edit"), timeout: 10 }]
      },
      {
        matcher: "run_command|.*create_(pull|merge)_request$",
        hooks: [{ type: "command", command: hookCmd(pluginRoot, "pre-shell"), timeout: 10 }]
      },
      {
        matcher: "invoke_subagent",
        hooks: [{ type: "command", command: hookCmd(pluginRoot, "pre-spawn"), timeout: 10 }]
      }
    ],
    PostToolUse: [
      {
        matcher: "write_file|edit_file",
        hooks: [{ type: "command", command: hookCmd(pluginRoot, "post-edit"), timeout: 30 }]
      },
      {
        matcher: "read_file|view_file",
        hooks: [{ type: "command", command: hookCmd(pluginRoot, "touch"), timeout: 10 }]
      },
      {
        matcher: "run_command",
        hooks: [{ type: "command", command: hookCmd(pluginRoot, "post-shell"), timeout: 10 }]
      }
    ],
    Stop: [{ type: "command", command: hookCmd(pluginRoot, "stop"), timeout: 120 }]
  }
});
var agyPluginManifest = () => ({
  name: "jig",
  version,
  author: {
    name: "PetukhovArt",
    url: "https://github.com/PetukhovArt"
  },
  homepage: "https://github.com/PetukhovArt/jig",
  repository: "https://github.com/PetukhovArt/jig"
});
var installAgyPlugin = (pluginRoot, targetDir) => {
  mkdirSync2(targetDir, { recursive: true });
  writeFileSync2(join2(targetDir, MARKER_FILE), `${toSlash(pluginRoot)}
`);
  writeFileSync2(join2(targetDir, "plugin.json"), `${JSON.stringify(agyPluginManifest(), null, 2)}
`);
  writeFileSync2(join2(targetDir, "hooks.json"), `${JSON.stringify(agyHooksJson(pluginRoot), null, 2)}
`);
  const agentsSrc = join2(pluginRoot, "agents");
  const agentsDst = join2(targetDir, "agents");
  rmSync(agentsDst, { recursive: true, force: true });
  if (existsSync2(agentsSrc)) {
    mkdirSync2(agentsDst, { recursive: true });
    for (const file of readdirSync(agentsSrc)) {
      if (!file.endsWith(".md")) continue;
      writeFileSync2(join2(agentsDst, file), transformAgentForAgy(readFileSync2(join2(agentsSrc, file), "utf8")));
    }
  }
  const skillsSrc = join2(pluginRoot, "skills");
  const skillsDst = join2(targetDir, "skills");
  rmSync(skillsDst, { recursive: true, force: true });
  if (existsSync2(skillsSrc)) {
    cpSync(skillsSrc, skillsDst, { recursive: true });
  }
  const binSrc = join2(pluginRoot, "bin");
  const binDst = join2(targetDir, "bin");
  rmSync(binDst, { recursive: true, force: true });
  if (existsSync2(binSrc)) {
    cpSync(binSrc, binDst, { recursive: true });
  }
};
var uninstallAgyPlugin = (targetDir) => {
  if (!existsSync2(join2(targetDir, MARKER_FILE))) return false;
  rmSync(targetDir, { recursive: true, force: true });
  return true;
};

// src/adapters/install.ts
var CODEX_HOOKS = [
  { event: "SessionStart", hook: "session-start", timeout: 15 },
  { event: "UserPromptSubmit", hook: "user-prompt-submit", timeout: 10 },
  { event: "PreToolUse", matcher: "apply_patch|Edit|Write", hook: "pre-edit", timeout: 10 },
  { event: "PreToolUse", matcher: "Bash|PowerShell|exec_command|shell_command|.*create_(pull|merge)_request$", hook: "pre-shell", timeout: 10 },
  { event: "PostToolUse", matcher: "apply_patch|Edit|Write", hook: "post-edit", timeout: 30 },
  { event: "PostToolUse", matcher: "Bash|PowerShell|exec_command|shell_command", hook: "post-shell", timeout: 10 },
  { event: "PostCompact", hook: "compact", timeout: 10 },
  { event: "SubagentStart", hook: "subagent-start", timeout: 10 },
  { event: "Stop", hook: "stop", timeout: 120 }
];
var MARKER = "_jigManaged";
var LEGACY_OPENCODE_EXPORT = "export { JigPlugin } from ";
var OPENCODE_PINNED = "const PINNED_ROOT = ";
var OPENCODE_EXPORT = "export const JigPlugin = ";
var codexHome = () => process.env["CODEX_HOME"] ?? join3(homedir2(), ".codex");
var commandFor = (pluginRoot, hook) => `node "${toSlash(join3(pluginRoot, "bin", "jig.mjs"))}" hook ${hook} --agent codex`;
var entriesFor = (pluginRoot) => {
  const byEvent = {};
  for (const spec2 of CODEX_HOOKS) {
    const entry = {
      [MARKER]: true,
      ...spec2.matcher === void 0 ? {} : { matcher: spec2.matcher },
      hooks: [{ type: "command", command: commandFor(pluginRoot, spec2.hook), timeout: spec2.timeout }]
    };
    byEvent[spec2.event] = [...byEvent[spec2.event] ?? [], entry];
  }
  return byEvent;
};
var readHooks = (path2) => {
  if (!existsSync3(path2)) return {};
  const value = JSON.parse(readFileSync3(path2, "utf8"));
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${path2} is not a JSON object`);
  return value;
};
var withoutJig = (hooks) => Object.fromEntries(
  Object.entries(hooks).map(([event, entries]) => [event, entries.filter((entry) => entry[MARKER] !== true)]).filter(([, entries]) => entries.length > 0)
);
var opencodeHome = () => process.env["OPENCODE_CONFIG_DIR"] ?? join3(homedir2(), ".config", "opencode");
var opencodeLoader = (pluginRoot) => {
  const body = readFileSync3(join3(pluginRoot, "opencode", "loader.mjs"), "utf8").replace(/^export /gm, "");
  return `${OPENCODE_PINNED}${JSON.stringify(toSlash(pluginRoot))}
${body}
${OPENCODE_EXPORT}await loadJig(PINNED_ROOT)
`;
};
var isJigFile = (text6) => text6.startsWith(OPENCODE_PINNED) || text6.startsWith(LEGACY_OPENCODE_EXPORT);
var writeCodexHooks = (path2, pluginRoot) => {
  const file = readHooks(path2);
  const kept = withoutJig(file.hooks ?? {});
  const entries = pluginRoot === void 0 ? void 0 : entriesFor(pluginRoot);
  const hooks = entries === void 0 ? kept : Object.fromEntries(
    [.../* @__PURE__ */ new Set([...Object.keys(kept), ...Object.keys(entries)])].map((event) => [
      event,
      [...kept[event] ?? [], ...entries[event] ?? []]
    ])
  );
  mkdirSync3(dirname2(path2), { recursive: true });
  writeFileSync3(path2, `${JSON.stringify({ ...file, hooks }, null, 2)}
`);
};
var codexInstaller = {
  noun: "jig hooks",
  render: (pluginRoot) => `${JSON.stringify({ hooks: entriesFor(pluginRoot) }, null, 2)}
`,
  target: () => join3(codexHome(), "hooks.json"),
  install: (pluginRoot, target) => writeCodexHooks(target, pluginRoot),
  uninstall: (target) => writeCodexHooks(target, void 0)
};
var opencodeInstaller = {
  noun: "the jig plugin",
  render: opencodeLoader,
  target: () => join3(opencodeHome(), "plugin", "jig.js"),
  install: (pluginRoot, target) => {
    mkdirSync3(dirname2(target), { recursive: true });
    writeFileSync3(target, opencodeLoader(pluginRoot));
  },
  uninstall: (target) => {
    if (existsSync3(target) && isJigFile(readFileSync3(target, "utf8"))) rmSync2(target);
  }
};
var agyInstaller = {
  noun: "the jig plugin",
  render: (pluginRoot) => `${JSON.stringify(agyHooksJson(pluginRoot), null, 2)}
`,
  target: agyPluginDir,
  install: installAgyPlugin,
  uninstall: uninstallAgyPlugin
};
var HOOK_INSTALLERS = {
  codex: codexInstaller,
  opencode: opencodeInstaller,
  agy: agyInstaller
};
var USAGE = `usage: jig hooks ${Object.keys(HOOK_INSTALLERS).join("|")} [--install | --uninstall]`;
var runHooks = (args) => {
  const [agent, action] = args;
  const installer = agent !== void 0 && Object.hasOwn(HOOK_INSTALLERS, agent) ? HOOK_INSTALLERS[agent] : void 0;
  if (installer === void 0) throw new Error(USAGE);
  const pluginRoot = resolvePluginRoot();
  if (action === void 0) {
    process.stdout.write(installer.render(pluginRoot));
    return 0;
  }
  if (action !== "--install" && action !== "--uninstall") throw new Error(USAGE);
  const target = installer.target();
  if (action === "--install") {
    installer.install(pluginRoot, target);
  } else {
    installer.uninstall(target);
  }
  const verb = action === "--install" ? `installed ${installer.noun} in` : `removed ${installer.noun} from`;
  process.stdout.write(`${verb} ${toSlash(target)}
`);
  return 0;
};

// src/core/plan.ts
import { createHash as createHash2 } from "node:crypto";
import { mkdirSync as mkdirSync8, readFileSync as readFileSync13, statSync as statSync5 } from "node:fs";
import { dirname as dirname8, join as join11 } from "node:path";

// src/core/glob.ts
var REGEX_SPECIAL = /[.*+?^${}()|[\]\\/]/;
var escapeChar = (char) => REGEX_SPECIAL.test(char) ? `\\${char}` : char;
var translateClass = (glob, start) => {
  let index = start + 1;
  let negated = false;
  if (glob[index] === "!" || glob[index] === "^") {
    negated = true;
    index++;
  }
  let body = "";
  if (glob[index] === "]") {
    body += "\\]";
    index++;
  }
  while (index < glob.length && glob[index] !== "]") {
    const char = glob[index] ?? "";
    if (char === "\\" && index + 1 < glob.length) {
      body += `\\${glob[index + 1]}`;
      index += 2;
      continue;
    }
    body += char === "[" || char === "^" ? `\\${char}` : char;
    index++;
  }
  if (index >= glob.length) return void 0;
  return { source: negated ? `[^/${body}]` : `[${body}]`, end: index + 1 };
};
var globToRegExpSource = (glob) => {
  let source2 = "";
  let braceDepth = 0;
  let index = 0;
  while (index < glob.length) {
    const char = glob[index] ?? "";
    if (char === "*") {
      const isGlobstar = glob[index + 1] === "*";
      if (!isGlobstar) {
        source2 += "[^/]*";
        index++;
        continue;
      }
      const isDirectoryGlobstar = glob[index + 2] === "/";
      source2 += isDirectoryGlobstar ? "(?:.*/)?" : ".*";
      index += isDirectoryGlobstar ? 3 : 2;
      continue;
    }
    if (char === "?") {
      source2 += "[^/]";
      index++;
      continue;
    }
    if (char === "[") {
      const charClass = translateClass(glob, index);
      source2 += charClass?.source ?? "\\[";
      index = charClass?.end ?? index + 1;
      continue;
    }
    if (char === "{") {
      braceDepth++;
      source2 += "(?:";
      index++;
      continue;
    }
    if (char === "}" && braceDepth > 0) {
      braceDepth--;
      source2 += ")";
      index++;
      continue;
    }
    if (char === "," && braceDepth > 0) {
      source2 += "|";
      index++;
      continue;
    }
    if (char === "\\" && index + 1 < glob.length) {
      source2 += escapeChar(glob[index + 1] ?? "");
      index += 2;
      continue;
    }
    source2 += escapeChar(char);
    index++;
  }
  return source2 + ")".repeat(braceDepth);
};
var createMatcher = (globs) => {
  if (globs.length === 0) return () => false;
  const pattern = new RegExp(`^(?:${globs.map(globToRegExpSource).join("|")})$`);
  return (path2) => pattern.test(path2.replace(/\\/g, "/"));
};
var matchGlob = (path2, glob) => createMatcher(typeof glob === "string" ? [glob] : glob)(path2);

// src/catalog/lockfiles.json
var lockfiles_default = [
  { file: "package-lock.json", install: "npm ci", resolve: "npm install", deps: "node_modules", manifest: "package.json", stamp: ["node_modules/.package-lock.json"] },
  { file: "npm-shrinkwrap.json", install: "npm ci", resolve: "npm install", deps: "node_modules", manifest: "package.json", stamp: ["node_modules/.package-lock.json"] },
  { file: "pnpm-lock.yaml", install: "pnpm install --frozen-lockfile" },
  { file: "yarn.lock", install: "yarn install --frozen-lockfile", resolve: "yarn install", deps: "node_modules", manifest: "package.json", stamp: ["node_modules/.yarn-integrity", "node_modules/.yarn-state.yml"] },
  { file: "bun.lock", install: "bun install --frozen-lockfile" },
  { file: "bun.lockb", install: "bun install --frozen-lockfile" },
  { file: "deno.lock", install: "deno install --frozen" },
  { file: "uv.lock", install: "uv sync --frozen" },
  { file: "poetry.lock", install: "poetry install --no-root" },
  { file: "Pipfile.lock", install: "pipenv sync" },
  { file: "Gemfile.lock", install: "bundle install" },
  { file: "composer.lock", install: "composer install" },
  { file: "go.sum", install: "go mod download" },
  { file: "Cargo.lock", install: "cargo fetch --locked" },
  { file: "packages.lock.json", install: "dotnet restore --locked-mode" }
];

// src/catalog/tools/directives.ts
var DIRECTIVE_ONLY_TOOLS = [
  { name: "biome", comments: { suppressions: [/\bbiome-ignore\b/] } },
  {
    name: "roslyn",
    comments: {
      suppressions: [/^#\s*pragma\s+warning\s+disable\b/, /^#\s*nullable\s+disable\b/],
      allowed: [/^#\s*nullable\b/]
    }
  },
  { name: "resharper", comments: { suppressions: [/\bReSharper\s+disable\b/] } }
];

// src/catalog/tools/eslint.ts
import { dirname as dirname5, resolve as resolve4 } from "node:path";

// src/tools/tool.ts
import { statSync as statSync2 } from "node:fs";
import { dirname as dirname4, join as join5, relative as relative3, resolve as resolve3 } from "node:path";

// src/core/proc.ts
import { spawn, spawnSync as spawnSync2 } from "node:child_process";
import { existsSync as existsSync4, mkdirSync as mkdirSync4, readFileSync as readFileSync4, realpathSync, rmSync as rmSync3, statSync, writeFileSync as writeFileSync4 } from "node:fs";
import { setPriority } from "node:os";
import { basename, delimiter, dirname as dirname3, extname, isAbsolute as isAbsolute2, join as join4, relative as relative2, resolve as resolve2 } from "node:path";
var LOW_PRIORITY = 10;
var LOCK_WAIT_MS = 15e3;
var LOCK_STALE_MS = 5 * 60 * 1e3;
var LOCK_POLL_MS = 200;
var KILL_GRACE_MS = 1e3;
var MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
var readPackageJson = (path2) => {
  try {
    return JSON.parse(readFileSync4(path2, "utf8"));
  } catch {
    return void 0;
  }
};
var packageBinName = (pkg) => pkg.split("/").pop() ?? pkg;
var isWithin = (parent, child) => {
  const path2 = relative2(parent, child);
  return path2 === "" || !path2.startsWith("..") && !isAbsolute2(path2);
};
var realPath = (path2) => {
  try {
    return realpathSync.native(path2);
  } catch {
    return resolve2(path2);
  }
};
var searchDirs = (projectRoot) => {
  const start = realPath(projectRoot);
  const gitTop = gitToplevel(start);
  const top = gitTop === void 0 ? void 0 : realPath(gitTop);
  if (top === void 0 || !isWithin(top, start)) return [start];
  const dirs = [start];
  let dir2 = start;
  while (relative2(top, dir2) !== "") {
    const parent = dirname3(dir2);
    if (parent === dir2) break;
    dirs.push(parent);
    dir2 = parent;
  }
  return dirs;
};
var packageBinIn = (dir2, pkg, binName) => {
  const packageDir = join4(dir2, "node_modules", ...pkg.split("/"));
  const manifest = readPackageJson(join4(packageDir, "package.json"));
  const bin = typeof manifest?.bin === "string" ? manifest.bin : manifest?.bin?.[binName];
  if (bin === void 0) return void 0;
  const script = resolve2(packageDir, bin);
  return existsSync4(script) ? [process.execPath, script] : void 0;
};
var resolvePackageBin = (projectRoot, pkg, binName = packageBinName(pkg)) => {
  for (const dir2 of searchDirs(projectRoot)) {
    const bin = packageBinIn(dir2, pkg, binName);
    if (bin !== void 0) return bin;
  }
  return void 0;
};
var isFile = (path2) => {
  try {
    return statSync(path2).isFile();
  } catch {
    return false;
  }
};
var findInPath = (name, env = process.env) => {
  const isWindows2 = process.platform === "win32";
  const pathValue = env["PATH"] ?? env["Path"] ?? "";
  const extensions = isWindows2 && extname(name) === "" ? (env["PATHEXT"] ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean) : [""];
  for (const dir2 of pathValue.split(delimiter).filter(Boolean)) {
    for (const extension of extensions) {
      const candidate = join4(dir2, name + extension.toLowerCase());
      if (isFile(candidate)) return candidate;
    }
  }
  return void 0;
};
var SHIM_EXTENSIONS = /* @__PURE__ */ new Set([".cmd", ".bat"]);
var SCRIPT_EXTENSIONS = /* @__PURE__ */ new Set([".js", ".mjs", ".cjs"]);
var SHIM_TARGET = /"%(?:~dp0|dp0%)\\([^"%]+)"/gi;
var SHIM_VARIABLE = /^\s*SET\s+"(\w+)=%~dp0\\([^"%]+)"/gim;
var SHIM_VARIABLE_USE = /"%NODE_EXE%"\s+"%(\w+)%"/gi;
var NODE_EXECUTABLE = /^node(?:\.exe)?$/i;
var isShim = (path2) => SHIM_EXTENSIONS.has(extname(path2).toLowerCase());
var readText = (path2) => {
  try {
    return readFileSync4(path2, "utf8");
  } catch {
    return void 0;
  }
};
var shimVariables = (text6) => new Map([...text6.matchAll(SHIM_VARIABLE)].map((match) => [(match[1] ?? "").toUpperCase(), match[2] ?? ""]));
var variableTargets = (text6) => {
  const variables = shimVariables(text6);
  return [...text6.matchAll(SHIM_VARIABLE_USE)].flatMap((match) => variables.get((match[1] ?? "").toUpperCase()) ?? []);
};
var resolveShimTarget = (shimPath) => {
  const text6 = readText(shimPath) ?? "";
  const direct = [...text6.matchAll(SHIM_TARGET)].map((match) => match[1] ?? "");
  const targets = [...direct, ...variableTargets(text6)].map((target2) => target2.replace(/\\/g, "/")).filter((target2) => !NODE_EXECUTABLE.test(basename(target2)));
  const target = targets.at(-1);
  if (target === void 0) return void 0;
  const absolute = resolve2(dirname3(shimPath), target);
  if (!isFile(absolute)) return void 0;
  const extension = extname(absolute).toLowerCase();
  if (SCRIPT_EXTENSIONS.has(extension)) return [process.execPath, absolute];
  return extension === ".exe" ? [absolute] : void 0;
};
var isPathCommand = (command) => isAbsolute2(command) || /[\\/]/.test(command);
var resolvePathCommand = (projectRoot, command) => {
  const path2 = resolve2(projectRoot, command);
  if (!isFile(path2)) return void 0;
  if (isShim(path2)) return resolveShimTarget(path2);
  return SCRIPT_EXTENSIONS.has(extname(path2).toLowerCase()) ? [process.execPath, path2] : [path2];
};
var resolveBin = (projectRoot, pkgs, command) => {
  if (isPathCommand(command)) return resolvePathCommand(projectRoot, command);
  for (const pkg of pkgs) {
    const bin = resolvePackageBin(projectRoot, pkg, command);
    if (bin !== void 0) return bin;
  }
  const local = searchDirs(projectRoot).map((dir2) => findInPath(command, { PATH: join4(dir2, "node_modules", ".bin"), PATHEXT: ".CMD" })).find((path2) => path2 !== void 0);
  if (local !== void 0) return isShim(local) ? resolveShimTarget(local) : [local];
  const found = findInPath(command);
  if (found === void 0) return void 0;
  return isShim(found) ? resolveShimTarget(found) : [found];
};
var findUnresolvedShim = (name, env = process.env) => {
  const found = findInPath(name, env);
  const isUnresolved = found !== void 0 && isShim(found) && resolveShimTarget(found) === void 0;
  return isUnresolved ? found : void 0;
};
var lowerPriority = (pid) => {
  if (pid === void 0) return;
  try {
    setPriority(pid, LOW_PRIORITY);
  } catch {
    return;
  }
};
var isWindows = process.platform === "win32";
var killTree = (child, signal) => {
  if (child.pid === void 0) return;
  if (isWindows) {
    spawnSync2("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
};
var run = (argv, options) => {
  const [command, ...args] = argv;
  const startedAt = Date.now();
  if (command === void 0) {
    return Promise.resolve({ code: null, stdout: "", stderr: "", timedOut: false, error: "empty argv", durationMs: 0 });
  }
  return new Promise((resolveRun) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      detached: !isWindows
    });
    lowerPriority(child.pid);
    const stdout = [];
    const stderr = [];
    let outputBytes = 0;
    let timedOut = false;
    let spawnError;
    const collect2 = (target) => (chunk2) => {
      outputBytes += chunk2.length;
      if (outputBytes <= MAX_OUTPUT_BYTES) {
        target.push(chunk2);
      }
    };
    child.stdout.on("data", collect2(stdout));
    child.stderr.on("data", collect2(stderr));
    child.stdin.on("error", () => void 0);
    child.stdin.end(options.input ?? "");
    let isSettled = false;
    const settle = (code) => {
      if (isSettled) return;
      isSettled = true;
      clearTimeout(timer);
      const result = {
        code,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
        timedOut,
        durationMs: Date.now() - startedAt
      };
      resolveRun(spawnError === void 0 ? result : { ...result, error: spawnError });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child, "SIGTERM");
      if (!isWindows) setTimeout(() => killTree(child, "SIGKILL"), KILL_GRACE_MS).unref();
    }, options.timeoutMs);
    child.on("error", (error) => {
      spawnError = error.message;
    });
    child.on("exit", (code) => {
      setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
        settle(code);
      }, KILL_GRACE_MS).unref();
    });
    child.on("close", settle);
  });
};
var isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};
var readLock = (path2) => {
  try {
    const value = JSON.parse(readFileSync4(path2, "utf8"));
    const isValid = typeof value.pid === "number" && typeof value.at === "number";
    return isValid ? { pid: value.pid, at: value.at } : void 0;
  } catch {
    return void 0;
  }
};
var lockFileAge = (path2, now) => {
  try {
    return now - statSync(path2).mtimeMs;
  } catch {
    return void 0;
  }
};
var isLockAbandoned = (path2, now = Date.now()) => {
  const info = readLock(path2);
  if (info !== void 0) return now - info.at > LOCK_STALE_MS || !isAlive(info.pid);
  const age = lockFileAge(path2, now);
  return age !== void 0 && age > LOCK_STALE_MS;
};
var tryCreateLock = (path2) => {
  try {
    writeFileSync4(path2, JSON.stringify({ pid: process.pid, at: Date.now() }), { flag: "wx" });
    return true;
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  }
};
var transferLock = (path2, pid) => {
  writeFileSync4(path2, JSON.stringify({ pid, at: Date.now() }));
};
var sleep = (ms) => new Promise((done) => setTimeout(done, ms));
var acquireLock = async (path2, waitMs = LOCK_WAIT_MS) => {
  mkdirSync4(dirname3(path2), { recursive: true });
  const deadline = Date.now() + waitMs;
  for (; ; ) {
    if (tryCreateLock(path2)) {
      return { path: path2, release: () => rmSync3(path2, { force: true }) };
    }
    if (isLockAbandoned(path2)) {
      rmSync3(path2, { force: true });
      continue;
    }
    if (Date.now() >= deadline) return void 0;
    await sleep(LOCK_POLL_MS);
  }
};

// src/tools/tool.ts
var defineTool = (definition) => ({
  ...definition,
  rule: `gate/${definition.name}`
});
var isFile2 = (path2) => {
  try {
    return statSync2(path2).isFile();
  } catch {
    return false;
  }
};
var nearestMarker = (projectRoot, file, markers) => {
  const top = resolve3(projectRoot);
  let dir2 = dirname4(resolve3(top, file));
  for (; ; ) {
    const found = markers.map((name) => join5(dir2, name)).find(isFile2);
    if (found !== void 0) return found;
    const parent = dirname4(dir2);
    if (relative3(top, dir2) === "" || parent === dir2 || relative3(top, parent).startsWith("..")) return void 0;
    dir2 = parent;
  }
};
var groupByMarker = (projectRoot, files, markers) => {
  const byMarker = /* @__PURE__ */ new Map();
  const skipped = [];
  for (const file of files) {
    const marker = nearestMarker(projectRoot, file, markers);
    if (marker === void 0) {
      skipped.push(file);
      continue;
    }
    byMarker.set(marker, [...byMarker.get(marker) ?? [], file]);
  }
  return { groups: [...byMarker].map(([marker, groupFiles2]) => ({ marker, files: groupFiles2 })), skipped };
};
var withMarker = (entry, marker) => entry === void 0 || marker === void 0 ? void 0 : { bin: entry.bin, config: marker };
var FAILURE_DETAIL_MAX = 200;
var HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;
var firstOutputLine = (text6) => text6.trim().split("\n")[0]?.slice(0, FAILURE_DETAIL_MAX) ?? "";
var settleExit = (invocation, exited) => {
  const { tool, okCodes, parse: parse3 } = invocation;
  const failed2 = (failure2) => ({ tool, findings: [], durationMs: exited.durationMs, failure: failure2 });
  const isOkCode = exited.code !== null && okCodes.includes(exited.code);
  if (!isOkCode) return failed2(`exit ${exited.code}: ${firstOutputLine(exited.errorOutput || exited.output)}`);
  try {
    return { tool, findings: parse3(exited.output), durationMs: exited.durationMs };
  } catch (error) {
    return failed2(error instanceof Error ? error.message : String(error));
  }
};
var runTool = async (invocation) => {
  const { tool, argv, cwd, timeoutMs } = invocation;
  const result = await run(argv, { cwd, timeoutMs });
  if (result.timedOut) return { tool, findings: [], durationMs: result.durationMs, failure: `timeout after ${timeoutMs} ms` };
  if (result.error !== void 0) return { tool, findings: [], durationMs: result.durationMs, failure: result.error };
  return settleExit(invocation, { code: result.code, output: result.stdout, errorOutput: result.stderr, durationMs: result.durationMs });
};
var parseDiffLines = (diff) => {
  const lines2 = /* @__PURE__ */ new Map();
  let current;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) {
      const path2 = line.slice(4).trimEnd();
      current = path2 === "/dev/null" ? void 0 : /* @__PURE__ */ new Set();
      if (current !== void 0) {
        lines2.set(path2, current);
      }
      continue;
    }
    const hunk = HUNK_HEADER.exec(line);
    if (hunk === null || current === void 0) continue;
    const start = Number(hunk[1]);
    const count = hunk[2] === void 0 ? 1 : Number(hunk[2]);
    for (let at2 = start; at2 < start + count; at2++) {
      current.add(at2);
    }
  }
  return lines2;
};
var changedLines = (projectRoot, files, base = "HEAD") => {
  const result = /* @__PURE__ */ new Map();
  if (files.length === 0) return result;
  const listed2 = git(["ls-files", "-z", "--", ...files], projectRoot);
  const tracked = new Set(listed2.ok ? listed2.stdout.split("\0").filter(Boolean) : []);
  const diff = git(
    ["-c", "core.quotePath=false", "diff", "--no-color", "--no-ext-diff", "--unified=0", "--relative", "--no-prefix", base, "--", ...files],
    projectRoot
  );
  const diffLines = diff.ok ? parseDiffLines(diff.stdout) : /* @__PURE__ */ new Map();
  for (const file of files) {
    const isWholeFile = !diff.ok || !tracked.has(file);
    result.set(file, isWholeFile ? "all" : diffLines.get(file) ?? /* @__PURE__ */ new Set());
  }
  return result;
};
var isOnChangedLine = (lines2, line) => lines2 === "all" || lines2?.has(line) === true;
var keepOnChangedLines = (projectRoot, findings) => {
  if (findings.length === 0) return [];
  const lines2 = changedLines(projectRoot, [...new Set(findings.map((finding) => finding.file))]);
  return findings.filter((finding) => isOnChangedLine(lines2.get(finding.file), finding.line));
};

// src/catalog/languages/index.ts
import { readFileSync as readFileSync5 } from "node:fs";
import { extname as extname2, join as join6 } from "node:path";

// src/catalog/languages/lexer.ts
var WORD = /[\p{L}\p{N}_$]/u;
var countNewlines = (text6, from, to) => {
  let count = 0;
  for (let index = from; index < to; index++) {
    if (text6[index] === "\n") {
      count++;
    }
  }
  return count;
};
var lineEnd = (text6, index) => {
  const end = text6.indexOf("\n", index);
  return end === -1 ? text6.length : end;
};
var blockEnd = (text6, index) => {
  const end = text6.indexOf("*/", index + 2);
  return end === -1 ? text6.length : end + 2;
};
var skipQuoted = (text6, from, quote2, escapes = true, multiline = false) => {
  let index = from + 1;
  while (index < text6.length && text6[index] !== quote2) {
    if (text6[index] === "\n" && !multiline) return index;
    index += escapes && text6[index] === "\\" ? 2 : 1;
  }
  return index + 1;
};
var blankShebang = (source2) => {
  if (!source2.startsWith("#!")) return source2;
  const end = lineEnd(source2, 0);
  return " ".repeat(end) + source2.slice(end);
};
var kindOf = (text6) => text6.startsWith("/*") || text6.startsWith("<!--") ? "block" : "line";
var commentLexer = (lex) => (source2) => {
  const code = blankShebang(source2);
  const ranges = lex(code).sort((left, right) => left.start - right.start);
  let line = 1;
  let counted = 0;
  return ranges.map(({ start, end }) => {
    line += countNewlines(code, counted, start);
    counted = start;
    const text6 = code.slice(start, end).replace(/\r$/, "");
    return { text: text6, line, kind: kindOf(text6) };
  });
};

// src/catalog/languages/c-style-lexer.ts
var RUST_RAW_STRING = /^b?r(#*)"/;
var RUST_CHAR = /^'(?:\\(?:u\{[0-9a-fA-F]+\}|x[0-9a-fA-F]{2}|.)|[^\\'])'/u;
var nestedBlockEnd = (text6, from) => {
  let depth = 0;
  let i = from;
  while (i < text6.length) {
    const pair = text6.slice(i, i + 2);
    if (pair === "/*") depth++;
    else if (pair === "*/") depth--;
    i += pair === "/*" || pair === "*/" ? 2 : 1;
    if (depth === 0) return i;
  }
  return text6.length;
};
var cStyleRanges = (nested, literalEnd) => (text6) => {
  const found = [];
  let i = 0;
  while (i < text6.length) {
    const c = text6[i];
    const d = text6[i + 1];
    if (c === "/" && (d === "/" || d === "*")) {
      const end = d === "/" ? lineEnd(text6, i) : nested ? nestedBlockEnd(text6, i) : blockEnd(text6, i);
      found.push({ start: i, end });
      i = end;
    } else i = literalEnd(text6, i) ?? i + 1;
  }
  return found;
};
var goLiteralEnd = (text6, i) => {
  const c = text6[i];
  if (c === '"' || c === "'") return skipQuoted(text6, i, c);
  if (c === "`") return skipQuoted(text6, i, "`", false, true);
  return void 0;
};
var rustLiteralEnd = (text6, i) => {
  const c = text6[i];
  if ((c === "r" || c === "b") && !WORD.test(text6[i - 1] ?? "")) {
    const raw = RUST_RAW_STRING.exec(text6.slice(i, i + 260));
    if (raw !== null) {
      const hashes = raw[1] ?? "";
      const close = text6.indexOf(`"${hashes}`, i + raw[0].length);
      return close === -1 ? text6.length : close + 1 + hashes.length;
    }
  }
  if (c === '"') return skipQuoted(text6, i, '"', true, true);
  if (c === "'") return i + (RUST_CHAR.exec(text6.slice(i, i + 12))?.[0].length ?? 1);
  return void 0;
};
var lexRust = commentLexer(cStyleRanges(true, rustLiteralEnd));
var lexGo = commentLexer(cStyleRanges(false, goLiteralEnd));

// src/catalog/languages/csharp-lexer.ts
var MESSAGE_DIRECTIVE = /^#\s*(?:error|warning)\b/;
var REGION_DIRECTIVE = /^#\s*(?:region|endregion)\b/;
var CHECK_DIRECTIVE = /^#\s*(?:pragma|nullable)\b/;
var TRAILING_COMMENT = /\s*\/\/.*$/;
var CSharpLexer = class {
  constructor(source2) {
    this.source = source2;
  }
  source;
  index = 0;
  line = 1;
  comments = [];
  run() {
    this.scanCode(0);
    return this.comments;
  }
  at(offset = 0) {
    return this.source[this.index + offset] ?? "";
  }
  advance() {
    if (this.source[this.index] === "\n") {
      this.line++;
    }
    this.index++;
  }
  runLength(char) {
    let length = 0;
    while (this.at(length) === char) {
      length++;
    }
    return length;
  }
  lineEnd() {
    const newline = this.source.indexOf("\n", this.index);
    return newline === -1 ? this.source.length : newline;
  }
  scanCode(closingBraces) {
    let depth = 0;
    while (this.index < this.source.length) {
      const char = this.at();
      if (char === "}" && depth === 0 && closingBraces > 0) {
        this.index += Math.min(this.runLength("}"), closingBraces);
        return;
      }
      if (char === "{") {
        depth++;
      } else if (char === "}") {
        depth--;
      }
      this.scanToken(char);
    }
  }
  scanToken(char) {
    if (char === "/" && this.at(1) === "/") {
      this.scanLineComment();
      return;
    }
    if (char === "/" && this.at(1) === "*") {
      this.scanBlockComment();
      return;
    }
    if (char === "#") {
      this.scanDirective();
      return;
    }
    if (char === "'") {
      this.scanChar();
      return;
    }
    if (char === '"' || char === "$" || char === "@") {
      this.scanString();
      return;
    }
    this.advance();
  }
  scanString() {
    let dollars = 0;
    let isVerbatim = false;
    while (this.at() === "$" || this.at() === "@") {
      if (this.at() === "$") {
        dollars++;
      } else {
        isVerbatim = true;
      }
      this.index++;
    }
    if (this.at() !== '"') return;
    const quotes = this.runLength('"');
    if (quotes >= 3 && !isVerbatim) {
      this.scanRawString(quotes, dollars);
      return;
    }
    this.index++;
    this.scanQuotedString(isVerbatim, dollars > 0);
  }
  scanQuotedString(isVerbatim, isInterpolated) {
    while (this.index < this.source.length) {
      const char = this.at();
      if (char === "\\" && !isVerbatim) {
        this.index++;
        this.advance();
        continue;
      }
      if (char === '"') {
        const isEscaped = isVerbatim && this.at(1) === '"';
        this.index += isEscaped ? 2 : 1;
        if (isEscaped) continue;
        return;
      }
      if (char === "\n" && !isVerbatim) return;
      if (isInterpolated && (char === "{" || char === "}") && this.at(1) === char) {
        this.index += 2;
        continue;
      }
      if (isInterpolated && char === "{") {
        this.index++;
        this.scanCode(1);
        continue;
      }
      this.advance();
    }
  }
  scanRawString(quotes, dollars) {
    this.index += quotes;
    while (this.index < this.source.length) {
      const char = this.at();
      if (char === '"') {
        const run3 = this.runLength('"');
        this.index += run3;
        if (run3 >= quotes) return;
        continue;
      }
      if (char === "{" && dollars > 0) {
        const run3 = this.runLength("{");
        this.index += run3;
        if (run3 >= dollars) {
          this.scanCode(dollars);
        }
        continue;
      }
      this.advance();
    }
  }
  scanChar() {
    this.index++;
    while (this.index < this.source.length) {
      const char = this.at();
      if (char === "\\") {
        this.index++;
        this.advance();
        continue;
      }
      if (char === "\n") return;
      this.index++;
      if (char === "'") return;
    }
  }
  scanLineComment() {
    const start = this.index;
    this.index = this.lineEnd();
    const text6 = this.source.slice(start, this.index).replace(/\r$/, "");
    this.comments.push({ text: text6, line: this.line, kind: "line" });
  }
  scanBlockComment() {
    const start = this.index;
    const line = this.line;
    const close = this.source.indexOf("*/", start + 2);
    const stop2 = close === -1 ? this.source.length : close + 2;
    this.line += countNewlines(this.source, start, stop2);
    this.index = stop2;
    this.comments.push({ text: this.source.slice(start, stop2), line, kind: "block" });
  }
  scanDirective() {
    const lineText = this.source.slice(this.index, this.lineEnd()).replace(/\r$/, "");
    if (MESSAGE_DIRECTIVE.test(lineText)) {
      this.index = this.lineEnd();
      return;
    }
    if (REGION_DIRECTIVE.test(lineText)) {
      this.index = this.lineEnd();
      this.comments.push({ text: lineText, line: this.line, kind: "directive" });
      return;
    }
    this.index++;
    if (!CHECK_DIRECTIVE.test(lineText)) return;
    const text6 = lineText.replace(TRAILING_COMMENT, "");
    this.comments.push({ text: text6, line: this.line, kind: "directive" });
  }
};
var lexCSharp = (source2) => new CSharpLexer(source2).run();

// src/catalog/languages/css-lexer.ts
var URL_START = /^url\(/i;
var NAME_PART = /[\w-]/;
var cssRanges = (lineComments) => (text6) => {
  const found = [];
  const n = text6.length;
  let i = 0;
  while (i < n) {
    const c = text6[i] ?? "";
    const d = text6[i + 1];
    if (c === "/" && (d === "*" || d === "/" && lineComments)) {
      const end = d === "*" ? blockEnd(text6, i) : lineEnd(text6, i);
      found.push({ start: i, end });
      i = end;
    } else if (c === '"' || c === "'") i = skipQuoted(text6, i, c);
    else if ((c === "u" || c === "U") && URL_START.test(text6.slice(i, i + 4)) && !NAME_PART.test(text6[i - 1] ?? "")) {
      i += 4;
      while (i < n && text6[i] !== ")") {
        const quote2 = text6[i] ?? "";
        i = quote2 === '"' || quote2 === "'" ? skipQuoted(text6, i, quote2) : i + 1;
      }
    } else i++;
  }
  return found;
};
var lexCss = commentLexer(cssRanges(false));
var lexScss = commentLexer(cssRanges(true));

// src/catalog/languages/hash-lexers.ts
var HEREDOC = /^<<(-?)[ \t]*(['"]?)([A-Za-z_][\w.-]*)\2/;
var SHELL_COMMENT_AFTER = /[\s;&|()]/;
var pythonRanges = (text6) => {
  const found = [];
  const n = text6.length;
  let i = 0;
  while (i < n) {
    const c = text6[i] ?? "";
    if (c === "#") {
      const end = lineEnd(text6, i);
      found.push({ start: i, end });
      i = end;
    } else if (c === '"' || c === "'") {
      const triple = c.repeat(3);
      if (!text6.startsWith(triple, i)) {
        i = skipQuoted(text6, i, c);
        continue;
      }
      i += 3;
      while (i < n && !text6.startsWith(triple, i)) i += text6[i] === "\\" ? 2 : 1;
      i += 3;
    } else i++;
  }
  return found;
};
var skipHeredoc = (text6, from, { tag, strip }) => {
  let i = from;
  while (i < text6.length) {
    const end = lineEnd(text6, i);
    const line = text6.slice(i, end).replace(/\r$/, "");
    if ((strip ? line.replace(/^\t+/, "") : line) === tag) return end + 1;
    i = end + 1;
  }
  return text6.length;
};
var shellRanges = (text6) => {
  const found = [];
  const pending = [];
  const n = text6.length;
  let arithmetic = 0;
  let i = 0;
  while (i < n) {
    const c = text6[i];
    if (c === "\n") {
      i++;
      for (let heredoc = pending.shift(); heredoc !== void 0; heredoc = pending.shift()) i = skipHeredoc(text6, i, heredoc);
    } else if (c === "#" && (i === 0 || SHELL_COMMENT_AFTER.test(text6[i - 1] ?? ""))) {
      const end = lineEnd(text6, i);
      found.push({ start: i, end });
      i = end;
    } else if (c === "\\") i += 2;
    else if (c === "'") i = skipQuoted(text6, i, "'", text6[i - 1] === "$", true);
    else if (c === '"') i = skipQuoted(text6, i, '"', true, true);
    else if (c === "(" && text6[i + 1] === "(") {
      arithmetic++;
      i += 2;
    } else if (c === ")" && text6[i + 1] === ")" && arithmetic > 0) {
      arithmetic--;
      i += 2;
    } else if (c === "<" && text6[i + 1] === "<" && text6[i + 2] !== "<" && arithmetic === 0) {
      const heredoc = HEREDOC.exec(text6.slice(i, i + 200));
      if (heredoc !== null) pending.push({ tag: heredoc[3] ?? "", strip: heredoc[1] === "-" });
      i += heredoc === null ? 2 : heredoc[0].length;
    } else i++;
  }
  return found;
};
var lexPython = commentLexer(pythonRanges);
var lexShell = commentLexer(shellRanges);

// src/catalog/languages/js-lexer.ts
var REGEX_AFTER = /* @__PURE__ */ new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await"]);
var TYPE_PARAMETERS = /^<\s*(?:const\s+)?[\p{L}_$][\p{L}\p{N}_$]*\s*(?:extends\b|[,=])/u;
var JSX_START = /[\p{L}_$>]/u;
var jsRanges = (jsx2) => (text6) => {
  const found = [];
  const n = text6.length;
  let i = 0;
  const comment = (end) => {
    found.push({ start: i, end });
    i = end;
  };
  const regex = () => {
    let inClass = false;
    i++;
    while (i < n && text6[i] !== "\n") {
      const c = text6[i];
      if (c === "\\") {
        i += 2;
        continue;
      }
      i++;
      if (c === "[") inClass = true;
      else if (c === "]") inClass = false;
      else if (c === "/" && !inClass) break;
    }
    while (i < n && /[a-z]/i.test(text6[i] ?? "")) i++;
  };
  const hole = () => {
    i++;
    code(true);
    i++;
  };
  const template = () => {
    i++;
    while (i < n) {
      const c = text6[i];
      if (c === "\\") i += 2;
      else if (c === "`") {
        i++;
        return;
      } else if (c === "$" && text6[i + 1] === "{") {
        i++;
        hole();
      } else i++;
    }
  };
  const tag = () => {
    while (i < n) {
      const c = text6[i];
      const d = text6[i + 1];
      if (c === "/" && d === ">") {
        i += 2;
        return true;
      }
      if (c === ">") {
        i++;
        return false;
      }
      if (c === "/" && d === "/") comment(lineEnd(text6, i));
      else if (c === "/" && d === "*") comment(blockEnd(text6, i));
      else if (c === '"' || c === "'") i = skipQuoted(text6, i, c, false, true);
      else if (c === "{") hole();
      else i++;
    }
    return false;
  };
  const element = () => {
    let depth = 0;
    while (i < n) {
      i++;
      const closing = text6[i] === "/";
      const selfClosing = tag();
      depth += closing ? -1 : selfClosing ? 0 : 1;
      if (depth <= 0) return;
      while (i < n && text6[i] !== "<") {
        if (text6[i] === "{") hole();
        else i++;
      }
    }
  };
  const code = (braced) => {
    let depth = 0;
    let operand = true;
    while (i < n) {
      const c = text6[i] ?? "";
      const d = text6[i + 1] ?? "";
      if (c === "/" && d === "/") comment(lineEnd(text6, i));
      else if (c === "/" && d === "*") comment(blockEnd(text6, i));
      else if (c === " " || c === "	" || c === "\n" || c === "\r") i++;
      else if (c === '"' || c === "'") {
        i = skipQuoted(text6, i, c);
        operand = false;
      } else if (c === "`") {
        template();
        operand = false;
      } else if (c === "/") {
        if (operand) regex();
        else i++;
        operand = !operand;
      } else if (c === "<" && jsx2 && operand && JSX_START.test(d) && !TYPE_PARAMETERS.test(text6.slice(i, i + 64))) {
        element();
        operand = false;
      } else if (c === "{") {
        depth++;
        i++;
        operand = true;
      } else if (c === "}") {
        if (braced && depth === 0) return;
        depth--;
        i++;
        operand = true;
      } else if (WORD.test(c)) {
        const start = i;
        while (i < n && WORD.test(text6[i] ?? "")) i++;
        operand = REGEX_AFTER.has(text6.slice(start, i));
      } else {
        i++;
        operand = c !== ")" && c !== "]";
      }
    }
  };
  code(false);
  return found;
};
var lexJs = commentLexer(jsRanges(true));
var lexTs = commentLexer(jsRanges(false));

// src/catalog/languages/markup-lexer.ts
var jsx = jsRanges(true);
var ts = jsRanges(false);
var scss = cssRanges(true);
var EMBEDDED = {
  js: jsx,
  jsx,
  mjs: jsx,
  cjs: jsx,
  tsx: jsx,
  ts,
  mts: ts,
  cts: ts,
  css: cssRanges(false),
  scss,
  less: scss
};
var TAG_START = /[a-zA-Z/!]/;
var EMBEDDED_BLOCK = /^<(script|style)[\s>]/;
var LANG = /\blang\s*=\s*["']?(\w+)/;
var SFC_TAG = /<(?:script|template|style)\b/i;
var tagEnd = (text6, from) => {
  let i = from;
  while (i < text6.length && text6[i] !== ">") {
    const c = text6[i] ?? "";
    i = c === '"' || c === "'" ? skipQuoted(text6, i, c, false, true) : i + 1;
  }
  return i + 1;
};
var markupRanges = (text6, visitTag) => {
  const found = [];
  const lower = text6.toLowerCase();
  const n = text6.length;
  let i = 0;
  while (i < n) {
    if (text6.startsWith("<!--", i)) {
      const close2 = text6.indexOf("-->", i + 4);
      const end = close2 === -1 ? n : close2 + 3;
      found.push({ start: i, end });
      i = end;
      continue;
    }
    if (text6[i] !== "<" || !TAG_START.test(text6[i + 1] ?? "")) {
      i++;
      continue;
    }
    const bodyStart = tagEnd(text6, i);
    visitTag?.(i, bodyStart);
    const block = EMBEDDED_BLOCK.exec(lower.slice(i, i + 8))?.[1];
    if (block === void 0) {
      i = bodyStart;
      continue;
    }
    const close = lower.indexOf(`</${block}`, bodyStart);
    const bodyEnd = close === -1 ? n : close;
    const lang = LANG.exec(lower.slice(i, bodyStart))?.[1] ?? (block === "script" ? "js" : "css");
    const lex = EMBEDDED[lang];
    for (const { start, end } of lex === void 0 ? [] : lex(text6.slice(bodyStart, bodyEnd))) {
      found.push({ start: start + bodyStart, end: end + bodyStart });
    }
    i = bodyEnd;
  }
  return found;
};
var overlaps = (range2, others) => others.some((other) => range2.start < other.end && other.start < range2.end);
var vueRanges = (text6) => {
  const markup = markupRanges(text6);
  if (SFC_TAG.test(text6)) return markup;
  return [...markup, ...jsx(text6).filter((range2) => !overlaps(range2, markup))];
};
var lexMarkup = commentLexer(markupRanges);
var lexVue = commentLexer(vueRanges);
var ATTRIBUTE = /(\s+)([^\s"'=<>]+)(\s*=\s*)(["'])(.*?)\4/gs;
var TECHNICAL = /^(?:class|style|id|ref|data-.*)$/i;
var DIRECTIVE = /^(?:v-|[@#])/;
var BINDING = /^(?:v-bind:|[:.])/;
var STRING_LITERAL = /^\s*(['"`])(?:\\.|(?!\1)[^\\\n])*\1\s*$/;
var labelSource = (source2, vue) => {
  let result = "";
  let offset = 0;
  markupRanges(source2, (start, end) => {
    result += source2.slice(offset, start);
    const tag = source2.slice(start, end);
    result += tag.replace(ATTRIBUTE, (attribute, space, name, equals, _quote, value) => {
      const bound = vue && BINDING.test(name);
      const key = bound ? name.replace(BINDING, "").split(".")[0] ?? "" : name;
      if (!TECHNICAL.test(key)) {
        if (bound && STRING_LITERAL.test(value)) return space + key + "=" + value.trim() + (equals + value).replace(/[^\n]/g, "");
        if (!bound && !(vue && DIRECTIVE.test(name))) return attribute;
      }
      return attribute.replace(/[^\n]/g, " ");
    });
    offset = end;
  });
  return result + source2.slice(offset);
};
var vueLabelSource = (source2) => labelSource(source2, true);
var markupLabelSource = (source2) => labelSource(source2, false);

// src/catalog/languages/index.ts
var isScriptTestPath = createMatcher(["**/*.{test,spec}.{ts,tsx,js,jsx,mts,cts,mjs,cjs}", "**/__tests__/**"]);
var TEST_SEGMENT = /^(?:tests?|__tests__|_tests_|spec)$/i;
var TEST_AFFIX = /^[Tt]ests?(?![a-z])|(?:^|[^A-Za-z])[Tt]ests?$|[a-z\d]Tests?$/;
var isTestSegmentPath = (file) => {
  const segments2 = file.replace(/\\/g, "/").split("/");
  const name = segments2.pop() ?? "";
  return [...segments2, name.slice(0, name.length - extname2(name).length)].some((segment) => TEST_SEGMENT.test(segment) || TEST_AFFIX.test(segment));
};
var CSHARP_TEST_ATTRIBUTE = String.raw`\[\s*(?:\w+\.)*(?:Fact|Theory|Test|TestCase|TestCaseSource|TestMethod|DataTestMethod)(?:Attribute)?(?=\s*[(\],])`;
var CSHARP_TEST_CASE = String.raw`(?<![\w)]\s*)(?<!${CSHARP_TEST_ATTRIBUTE}[^\n]*\]\s*)${CSHARP_TEST_ATTRIBUTE}`;
var SCRIPT_TESTS = {
  isTestPath: isScriptTestPath,
  testCase: /(?<![\w$.'"`])(?:it|test)(?:\.\w+)*\s*\(/g,
  testFile: /^\s*(?:describe|it|test)(?:\.\w+)*\s*(?:\([^\n]*?\)\s*)?\(\s*['"`]/m
};
var LANGUAGES = [
  { name: "javascript", extensions: [".ts", ".mts", ".cts"], lexComments: lexTs, ...SCRIPT_TESTS },
  { name: "javascript", extensions: [".tsx", ".js", ".jsx", ".mjs", ".cjs"], lexComments: lexJs, ...SCRIPT_TESTS },
  { name: "vue", extensions: [".vue"], lexComments: lexVue, labelSource: vueLabelSource },
  { name: "html", extensions: [".html", ".htm", ".svelte"], lexComments: lexMarkup, labelSource: markupLabelSource },
  { name: "css", extensions: [".css"], lexComments: lexCss },
  { name: "scss", extensions: [".scss", ".less"], lexComments: lexScss },
  { name: "python", extensions: [".py", ".pyi"], lexComments: lexPython },
  { name: "shell", extensions: [".sh", ".bash", ".zsh"], lexComments: lexShell },
  { name: "rust", extensions: [".rs"], lexComments: lexRust },
  { name: "go", extensions: [".go"], lexComments: lexGo },
  {
    name: "csharp",
    extensions: [".cs"],
    lexComments: lexCSharp,
    isTestPath: isTestSegmentPath,
    testCase: new RegExp(CSHARP_TEST_CASE, "g"),
    testFile: new RegExp(CSHARP_TEST_CASE)
  }
];
var SCRIPT_FILES = ["**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,vue}"];
var TYPED_FILES = ["**/*.{ts,tsx,mts,cts,vue}"];
var isUiPath = (path2) => /\.(vue|tsx|jsx|svelte|html|css|scss|less)$/i.test(path2);
var languageFor = (file) => {
  const extension = extname2(file).toLowerCase();
  return LANGUAGES.find((language) => language.extensions.includes(extension));
};
var fileSource = (root, file) => () => {
  try {
    return readFileSync5(join6(root, file), "utf8");
  } catch {
    return void 0;
  }
};
var isTestFile = (file, source2) => {
  const language = languageFor(file);
  if ((language?.isTestPath ?? isScriptTestPath)(file)) return true;
  const pattern = language?.testFile;
  if (pattern === void 0 || source2 === void 0) return false;
  const text6 = source2();
  return text6 !== void 0 && pattern.test(text6);
};
var lexComments = (file, source2) => languageFor(file)?.lexComments(source2);

// src/catalog/tools/eslint.ts
var ESLINT_CONFIGS = [
  "eslint.config.js",
  "eslint.config.mjs",
  "eslint.config.cjs",
  "eslint.config.ts",
  "eslint.config.mts",
  "eslint.config.cts",
  ".eslintrc",
  ".eslintrc.js",
  ".eslintrc.cjs",
  ".eslintrc.json",
  ".eslintrc.yml",
  ".eslintrc.yaml"
];
var ESLINT_TIMEOUT_MS = 3e4;
var ESLINT_FILE_MS = 1e3;
var OK_CODES = [0, 1];
var ERROR_SEVERITY = 2;
var parseEslint = (stdout, projectRoot, cwd = projectRoot) => {
  if (stdout.trim() === "") return [];
  const results = JSON.parse(stdout);
  return results.flatMap((result) => {
    const file = toProjectPath(projectRoot, resolve4(cwd, result.filePath ?? ""));
    return (result.messages ?? []).map((message) => ({
      tool: "eslint",
      rule: message.ruleId ?? "eslint",
      severity: message.severity === ERROR_SEVERITY ? "error" : "warn",
      file,
      line: message.line ?? 1,
      message: message.message ?? ""
    }));
  });
};
var runEslint = (tool, projectRoot, files, timeoutMs, cwd = projectRoot) => runTool({
  tool: "eslint",
  argv: [
    ...tool.bin,
    "--format",
    "json",
    "--cache",
    "--cache-location",
    `${toSlash(jigPaths(projectRoot).eslintCache)}/`,
    "--no-warn-ignored",
    ...files.map((file) => cwd === projectRoot ? file : resolve4(projectRoot, file))
  ],
  cwd,
  timeoutMs,
  okCodes: OK_CODES,
  parse: (stdout) => parseEslint(stdout, projectRoot, cwd)
});
var eslintTool = defineTool({
  name: "eslint",
  binaries: [{ key: "eslint", label: "eslint", command: "eslint", packages: ["eslint"], configs: ESLINT_CONFIGS, requiresConfig: true }],
  files: SCRIPT_FILES,
  parse: parseEslint,
  comments: {
    suppressions: [/\beslint-disable(?:-next-line|-line)?\b/, /^\/\*\s*eslint\s+[\w@/-]+\s*:/]
  },
  stop: async (tools, input) => {
    const entry = tools.eslint;
    if (entry === void 0) return { runs: [], findings: [] };
    const { groups, skipped } = groupByMarker(input.projectRoot, input.files, ESLINT_CONFIGS);
    for (const file of skipped) {
      input.notes.push({ kind: "gate-skipped", tool: "jig", rule: "gate/eslint", file, message: "no eslint config above the file" });
    }
    const runs = [];
    for (const group of groups) {
      const timeoutMs = input.budget(ESLINT_TIMEOUT_MS + ESLINT_FILE_MS * group.files.length);
      if (timeoutMs === 0) break;
      runs.push(await runEslint({ bin: entry.bin, config: group.marker }, input.projectRoot, group.files, timeoutMs, dirname5(group.marker)));
    }
    const errors = runs.flatMap((toolRun) => toolRun.findings).filter((finding) => finding.severity === "error");
    return { runs, findings: keepOnChangedLines(input.projectRoot, errors) };
  }
});

// src/catalog/tools/oxlint.ts
import { readFileSync as readFileSync6 } from "node:fs";
import { resolve as resolve5 } from "node:path";
var OXLINT_CONFIGS = [".oxlintrc.json", "oxlint.json", "oxlintrc.json"];
var OK_CODES2 = [0, 1];
var lineAtOffset = (path2, offset) => {
  try {
    return readFileSync6(path2, "utf8").slice(0, offset).split("\n").length;
  } catch {
    return 1;
  }
};
var startLine = (diagnostic, absolutePath) => {
  const span = diagnostic.labels?.[0]?.span;
  if (span?.line !== void 0) return span.line;
  if (span?.offset !== void 0) return lineAtOffset(absolutePath, span.offset);
  return 1;
};
var diagnosticsOf = (stdout) => {
  if (stdout.trim() === "") return [];
  const value = JSON.parse(stdout);
  if (Array.isArray(value)) return value;
  const diagnostics = value.diagnostics;
  return Array.isArray(diagnostics) ? diagnostics : [];
};
var parseOxlint = (stdout, projectRoot, cwd = projectRoot) => diagnosticsOf(stdout).map((diagnostic) => {
  const absolutePath = resolve5(cwd, diagnostic.filename ?? "");
  return {
    tool: "oxlint",
    rule: diagnostic.ruleId ?? diagnostic.code ?? "oxlint",
    severity: diagnostic.severity === "error" ? "error" : "warn",
    file: toProjectPath(projectRoot, absolutePath),
    line: startLine(diagnostic, absolutePath),
    message: diagnostic.message ?? ""
  };
});
var runOxlint = (tool, projectRoot, file, timeoutMs) => runTool({
  tool: "oxlint",
  argv: [...tool.bin, "--format", "json", "-c", tool.config, file],
  cwd: projectRoot,
  timeoutMs,
  okCodes: OK_CODES2,
  parse: (stdout) => parseOxlint(stdout, projectRoot)
});
var oxlintTool = defineTool({
  name: "oxlint",
  binaries: [{ key: "oxlint", label: "oxlint", command: "oxlint", packages: ["oxlint"], configs: OXLINT_CONFIGS, requiresConfig: true }],
  files: SCRIPT_FILES,
  parse: parseOxlint,
  comments: { suppressions: [/\boxlint-disable(?:-next-line|-line)?\b/] },
  edit: async (tools, projectRoot, file, timeoutMs) => {
    const entry = withMarker(tools.oxlint, nearestMarker(projectRoot, file, OXLINT_CONFIGS));
    if (entry === void 0) return void 0;
    const result = await runOxlint(entry, projectRoot, file, timeoutMs);
    const errors = result.findings.filter((finding) => finding.severity === "error");
    if (errors.length === 0) return { ...result, findings: [] };
    const lines2 = changedLines(projectRoot, [file]).get(file);
    return { ...result, findings: errors.filter((finding) => isOnChangedLine(lines2, finding.line)) };
  }
});

// src/catalog/tools/stratum.ts
var STRATUM_CONFIG = "stratum.config.jsonc";
var STRATUM_TIMEOUT_MS = 15e3;
var CONTRACT_VERSION = 1;
var OK_CODES3 = [0, 1, 3];
var SEVERITIES = { error: "error", warning: "warn" };
var toFinding = (record2) => {
  const severity = SEVERITIES[record2.severity ?? ""];
  const isUsable = record2.v === CONTRACT_VERSION && severity !== void 0 && record2.rule !== void 0 && record2.file !== void 0;
  if (!isUsable) return void 0;
  return {
    tool: "stratum",
    rule: record2.rule,
    severity,
    file: record2.file,
    line: record2.line ?? 1,
    message: record2.message ?? "",
    ...record2.fix ? { fix: record2.fix } : {}
  };
};
var parseStratum = (stdout) => stdout.split("\n").filter((line) => line.trim() !== "").map((line) => toFinding(JSON.parse(line))).filter((finding) => finding !== void 0);
var runStratum = (tool, projectRoot, files, timeoutMs) => runTool({
  tool: "stratum",
  argv: [...tool.bin, "--format", "jsonl", "--config", tool.config, "--files", ...files],
  cwd: projectRoot,
  timeoutMs,
  okCodes: OK_CODES3,
  parse: parseStratum
});
var stratumTool = defineTool({
  name: "stratum",
  binaries: [
    {
      key: "stratum",
      label: "stratum",
      command: "stratum-lint",
      packages: ["@petukhovart/stratum-lint"],
      configs: [STRATUM_CONFIG],
      requiresConfig: true
    }
  ],
  files: SCRIPT_FILES,
  setup: ["stratum-lint init", "stratum-lint baseline"],
  parse: (stdout) => parseStratum(stdout),
  comments: { suppressions: [/\bstratum-ignore\b/] },
  edit: async (tools, projectRoot, file, timeoutMs) => {
    const entry = withMarker(tools.stratum, nearestMarker(projectRoot, file, [STRATUM_CONFIG]));
    if (entry === void 0) return void 0;
    return runStratum(entry, projectRoot, [file], timeoutMs);
  },
  stop: async (tools, input) => {
    const entry = tools.stratum;
    if (entry === void 0) return { runs: [], findings: [] };
    const { groups, skipped } = groupByMarker(input.projectRoot, input.files, [STRATUM_CONFIG]);
    for (const file of skipped) {
      input.notes.push({ kind: "gate-skipped", tool: "jig", rule: "gate/stratum", file, message: "no stratum config above the file" });
    }
    const runs = [];
    for (const group of groups) {
      const timeoutMs = input.budget(STRATUM_TIMEOUT_MS);
      if (timeoutMs === 0) break;
      runs.push(await runStratum({ bin: entry.bin, config: group.marker }, input.projectRoot, group.files, timeoutMs));
    }
    return { runs, findings: runs.flatMap((toolRun) => toolRun.findings) };
  }
});

// src/catalog/tools/tsc.ts
import { createHash } from "node:crypto";
import { mkdirSync as mkdirSync6, readFileSync as readFileSync8, statSync as statSync3, writeFileSync as writeFileSync5 } from "node:fs";
import { dirname as dirname7, extname as extname3, join as join7, relative as relative4, resolve as resolve6 } from "node:path";

// src/core/jsonc.ts
var BOM = "\uFEFF";
var isWhitespace = (char) => char === " " || char === "	" || char === "\n" || char === "\r";
var blank = (text6) => text6.replace(/[^\n]/g, " ");
var skipString = (text6, start) => {
  let index = start + 1;
  while (index < text6.length) {
    const char = text6[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === '"') return index + 1;
    index++;
  }
  return index;
};
var commentEnd = (text6, start) => {
  const next = text6[start + 1];
  if (next === "/") {
    const newline = text6.indexOf("\n", start);
    return newline === -1 ? text6.length : newline;
  }
  if (next === "*") {
    const close = text6.indexOf("*/", start + 2);
    if (close === -1) throw new SyntaxError("unterminated block comment");
    return close + 2;
  }
  return void 0;
};
var stripComments = (text6) => {
  let output = "";
  let index = 0;
  while (index < text6.length) {
    const char = text6[index];
    if (char === '"') {
      const end2 = skipString(text6, index);
      output += text6.slice(index, end2);
      index = end2;
      continue;
    }
    const end = char === "/" ? commentEnd(text6, index) : void 0;
    if (end !== void 0) {
      output += blank(text6.slice(index, end));
      index = end;
      continue;
    }
    output += char;
    index++;
  }
  return output;
};
var stripTrailingCommas = (text6) => {
  const chars = text6.split("");
  let index = 0;
  while (index < chars.length) {
    const char = chars[index];
    if (char === '"') {
      index = skipString(text6, index);
      continue;
    }
    if (char === ",") {
      let next = index + 1;
      while (isWhitespace(chars[next])) next++;
      const isTrailing = chars[next] === "}" || chars[next] === "]";
      if (isTrailing) {
        chars[index] = " ";
      }
    }
    index++;
  }
  return chars.join("");
};
var parseJsonc = (text6) => {
  const source2 = text6.startsWith(BOM) ? text6.slice(1) : text6;
  return JSON.parse(stripTrailingCommas(stripComments(source2)));
};

// src/tools/detach.ts
import { spawn as spawn2 } from "node:child_process";
import { mkdirSync as mkdirSync5, readFileSync as readFileSync7 } from "node:fs";
import { setPriority as setPriority2 } from "node:os";
import { dirname as dirname6 } from "node:path";
var WRAPPER = [
  "const { spawn } = require('node:child_process')",
  "const { closeSync, openSync, readFileSync, rmSync } = require('node:fs')",
  "const { setPriority } = require('node:os')",
  "const [lockPath, outputPath, priority, command, ...args] = process.argv.slice(1)",
  "const output = openSync(outputPath, 'w')",
  "const child = spawn(command, args, { stdio: ['ignore', output, output], windowsHide: true })",
  "try { setPriority(child.pid, Number(priority)) } catch {}",
  "const releaseOwnLock = () => {",
  "  try { if (JSON.parse(readFileSync(lockPath, 'utf8')).pid === process.pid) rmSync(lockPath, { force: true }) } catch {}",
  "}",
  "const finish = (code) => { closeSync(output); releaseOwnLock(); process.exit(code ?? 1) }",
  "child.on('error', () => finish(1))",
  "child.on('exit', (code) => finish(code))"
].join("\n");
var readOutput = (path2) => {
  try {
    return readFileSync7(path2, "utf8");
  } catch {
    return "";
  }
};
var lowerPriority2 = (pid) => {
  if (pid === void 0) return;
  try {
    setPriority2(pid, LOW_PRIORITY);
  } catch {
    return;
  }
};
var runDetachable = (invocation) => {
  const { tool, argv, cwd, timeoutMs, outputPath, lockPath } = invocation;
  mkdirSync5(dirname6(outputPath), { recursive: true });
  const startedAt = Date.now();
  const elapsed = () => Date.now() - startedAt;
  return new Promise((resolveRun) => {
    let isSettled = false;
    const settle = (result) => {
      if (isSettled) return;
      isSettled = true;
      clearTimeout(timer);
      resolveRun(result);
    };
    const child = spawn2(process.execPath, ["-e", WRAPPER, lockPath ?? "", outputPath, String(LOW_PRIORITY), ...argv], {
      cwd,
      detached: true,
      stdio: "ignore",
      windowsHide: true
    });
    lowerPriority2(child.pid);
    const timer = setTimeout(() => {
      child.unref();
      const pid = child.pid;
      settle({
        tool,
        findings: [],
        durationMs: elapsed(),
        failure: `timeout after ${timeoutMs} ms, detached (pid ${pid}) to finish the incremental cache`,
        ...pid === void 0 ? {} : { detachedPid: pid }
      });
    }, timeoutMs);
    child.on("error", (error) => settle({ tool, findings: [], durationMs: elapsed(), failure: error.message }));
    child.on("exit", (code) => {
      const output = readOutput(outputPath);
      settle(settleExit(invocation, { code, output, errorOutput: output, durationMs: elapsed() }));
    });
  });
};

// src/catalog/tools/tsc.ts
var TYPED_EXTENSIONS = /* @__PURE__ */ new Set([".ts", ".tsx", ".mts", ".cts", ".vue"]);
var TSCONFIG = "tsconfig.json";
var TYPES_TIMEOUT_MS = 6e4;
var OK_CODES4 = [0, 1, 2];
var HASH_LENGTH = 12;
var TSC_ERROR = /^(.+)\((\d+),(\d+)\): error (TS\d+): (.*)$/;
var GLOBAL_ERROR = /error TS\d+: .*/;
var WILDCARD = /[*?]/;
var DEFAULT_INCLUDE = ["**/*"];
var isTypedFile = (file) => TYPED_EXTENSIONS.has(extname3(file)) && !file.endsWith(".d.ts");
var isFile3 = (path2) => {
  try {
    return statSync3(path2).isFile();
  } catch {
    return false;
  }
};
var readTsconfig = (path2) => {
  const value = parseJsonc(readFileSync8(path2, "utf8"));
  return typeof value === "object" && value !== null ? value : {};
};
var stringsOf = (value) => Array.isArray(value) ? value.filter((item) => typeof item === "string") : void 0;
var findNearestTsconfig = (projectRoot, file) => {
  const top = resolve6(projectRoot);
  let dir2 = dirname7(resolve6(projectRoot, file));
  for (; ; ) {
    const candidate = join7(dir2, TSCONFIG);
    if (isFile3(candidate)) return candidate;
    const isTop = relative4(top, dir2) === "";
    const parent = dirname7(dir2);
    if (isTop || parent === dir2) return void 0;
    dir2 = parent;
  }
};
var toIncludeGlob = (pattern) => {
  const clean = toSlash(pattern).replace(/^\.\//, "").replace(/\/$/, "");
  const lastSegment = clean.split("/").pop() ?? "";
  const isDirectory2 = !WILDCARD.test(clean) && !lastSegment.includes(".");
  return isDirectory2 ? `${clean}/**/*` : clean;
};
var covers = (configPath, absoluteFile) => {
  const config = readTsconfig(configPath);
  const path2 = toSlash(relative4(dirname7(configPath), absoluteFile));
  const files = stringsOf(config.files) ?? [];
  if (files.some((entry) => toSlash(entry).replace(/^\.\//, "") === path2)) return true;
  const include = stringsOf(config.include) ?? (config.files === void 0 ? DEFAULT_INCLUDE : []);
  return include.length > 0 && matchGlob(path2, include.map(toIncludeGlob));
};
var referencePath = (fromConfig, reference2) => {
  const path2 = reference2?.path;
  if (typeof path2 !== "string") return void 0;
  const target = resolve6(dirname7(fromConfig), path2);
  return isFile3(target) ? target : join7(target, TSCONFIG);
};
var isSolutionConfig = (config) => Array.isArray(config.files) && config.files.length === 0 && Array.isArray(config.references);
var selectTsconfig = (configPath, absoluteFile) => {
  const config = readTsconfig(configPath);
  if (!isSolutionConfig(config)) return configPath;
  for (const reference2 of config.references) {
    const target = referencePath(configPath, reference2);
    if (target !== void 0 && isFile3(target) && covers(target, absoluteFile)) return target;
  }
  return void 0;
};
var groupByTsconfig = (projectRoot, files) => {
  const byConfig = /* @__PURE__ */ new Map();
  const skipped = [];
  for (const file of files.filter(isTypedFile)) {
    const nearest = findNearestTsconfig(projectRoot, file);
    const selected = nearest === void 0 ? void 0 : selectTsconfig(nearest, resolve6(projectRoot, file));
    if (selected === void 0) {
      skipped.push(file);
      continue;
    }
    byConfig.set(selected, [...byConfig.get(selected) ?? [], file]);
  }
  return { groups: [...byConfig].map(([config, groupFiles2]) => ({ config, files: groupFiles2 })), skipped };
};
var tsconfigHash = (configPath) => createHash("sha1").update(configPath).digest("hex").slice(0, HASH_LENGTH);
var closureConfig = (projectRoot, group) => {
  const configDir = toSlash(dirname7(group.config));
  const hash = tsconfigHash(group.config);
  return {
    extends: toSlash(group.config),
    files: group.files.map((file) => toSlash(resolve6(projectRoot, file))),
    include: [`${configDir}/*.d.ts`, `${configDir}/src/**/*.d.ts`],
    compilerOptions: {
      noEmit: true,
      incremental: true,
      composite: false,
      tsBuildInfoFile: `${toSlash(jigPaths(projectRoot).tscCache)}/${hash}.tsbuildinfo`
    }
  };
};
var writeClosureConfig = (projectRoot, group) => {
  const dir2 = jigPaths(projectRoot).tscCache;
  mkdirSync6(dir2, { recursive: true });
  const path2 = join7(dir2, `tsconfig.${tsconfigHash(group.config)}.json`);
  writeFileSync5(path2, `${JSON.stringify(closureConfig(projectRoot, group), null, 2)}
`);
  return path2;
};
var pathKey = (path2) => process.platform === "win32" ? path2.toLowerCase() : path2;
var parseTscOutput = (stdout, tool, projectRoot, cwd = projectRoot) => stdout.split("\n").map((line) => TSC_ERROR.exec(line.trimEnd())).filter((match) => match !== null).map(([, file = "", line = "1", , code = "", message = ""]) => ({
  tool,
  rule: code,
  severity: "error",
  file: toProjectPath(projectRoot, resolve6(cwd, file)),
  line: Number(line),
  message
}));
var keepGroupFindings = (findings, files) => {
  const keys = new Set(files.map(pathKey));
  return findings.filter((finding) => keys.has(pathKey(finding.file)));
};
var checkerFor = (checkers, group) => {
  const hasVue = group.files.some((file) => file.endsWith(".vue"));
  const isVueTscFirst = hasVue || checkers.tsc === void 0;
  if (isVueTscFirst && checkers.vueTsc !== void 0) return { tool: "vue-tsc", bin: checkers.vueTsc.bin, files: group.files };
  if (checkers.tsc === void 0) return void 0;
  const files = group.files.filter((file) => !file.endsWith(".vue"));
  return files.length === 0 ? void 0 : { tool: "tsc", bin: checkers.tsc.bin, files };
};
var runTypeCheck = async (checkers, projectRoot, group, timeoutMs, lockPath) => {
  const checker = checkerFor(checkers, group);
  if (checker === void 0) return void 0;
  const config = writeClosureConfig(projectRoot, { config: group.config, files: checker.files });
  const argv = checker.tool === "vue-tsc" ? [...checker.bin, "--noEmit", "-p", config] : [...checker.bin, "-p", config, "--pretty", "false"];
  return runDetachable({
    tool: checker.tool,
    argv,
    cwd: projectRoot,
    timeoutMs,
    outputPath: join7(jigPaths(projectRoot).tscCache, `${tsconfigHash(group.config)}.out`),
    ...lockPath === void 0 ? {} : { lockPath },
    okCodes: OK_CODES4,
    parse: (stdout) => {
      const findings = parseTscOutput(stdout, checker.tool, projectRoot);
      const globalError = findings.length === 0 ? GLOBAL_ERROR.exec(stdout)?.[0] : void 0;
      if (globalError !== void 0) throw new Error(globalError);
      return keepGroupFindings(findings, checker.files);
    }
  });
};
var tscTool = defineTool({
  name: "tsc",
  binaries: [
    { key: "tsc", label: "tsc", command: "tsc", packages: ["typescript"], configs: [TSCONFIG], requiresConfig: false },
    { key: "vueTsc", label: "vue-tsc", command: "vue-tsc", packages: ["vue-tsc"], configs: [TSCONFIG], requiresConfig: false }
  ],
  files: TYPED_FILES,
  parse: (stdout, projectRoot, cwd) => parseTscOutput(stdout, "tsc", projectRoot, cwd),
  comments: { suppressions: [/@ts-(?:ignore|expect-error|nocheck)\b/] },
  stop: async (tools, input) => {
    const { groups, skipped } = groupByTsconfig(input.projectRoot, input.files);
    for (const file of skipped) {
      input.notes.push({ kind: "gate-skipped", tool: "jig", rule: "gate/tsc", file, message: "no tsconfig covers the file" });
    }
    const runs = [];
    for (const group of groups) {
      const timeoutMs = input.budget(TYPES_TIMEOUT_MS);
      if (timeoutMs === 0) break;
      const toolRun = await runTypeCheck(tools, input.projectRoot, group, timeoutMs, input.lock.path);
      if (toolRun === void 0) continue;
      runs.push(toolRun);
      if (toolRun.detachedPid !== void 0) {
        input.lock.transfer(toolRun.detachedPid);
        break;
      }
    }
    return { runs, findings: keepOnChangedLines(input.projectRoot, runs.flatMap((toolRun) => toolRun.findings)) };
  }
});

// src/catalog/tools/index.ts
var TOOLS = [oxlintTool, tscTool, eslintTool, stratumTool];
var DIRECTIVE_SOURCES = [...TOOLS, ...DIRECTIVE_ONLY_TOOLS];

// src/catalog/index.ts
var LOCKFILES = lockfiles_default;
var isLockfile = createMatcher(LOCKFILES.map((lockfile) => `**/${lockfile.file}`));
var CATALOG = TOOLS.map((tool) => ({ kind: "tool", name: tool.name, binaries: tool.binaries, setup: tool.setup ?? [], tool }));
var TOOL_NAMES = TOOLS.map((tool) => tool.name);
var catalogEntry = (name) => CATALOG.find((entry) => entry.name === name);
var catalogMarkers = (entry) => [...new Set(entry.binaries.flatMap((binary) => binary.configs))];
var ALL_MARKERS = [...new Set(CATALOG.flatMap(catalogMarkers))];
var EXIT_FORMAT = "exit";
var JSONL_FORMAT = "jsonl";
var PARSERS = new Map([
  [JSONL_FORMAT, (stdout) => parseStratum(stdout)],
  ...TOOLS.flatMap((tool) => tool.parse === void 0 ? [] : [[tool.name, tool.parse]])
]);
var OUTPUT_FORMATS = [EXIT_FORMAT, ...PARSERS.keys()];
var outputParser = (format) => PARSERS.get(format);

// src/init/discover.ts
import { readdirSync as readdirSync2, readFileSync as readFileSync10 } from "node:fs";
import { join as join9, posix as posix2 } from "node:path";

// src/init/typecheck.ts
import { readFileSync as readFileSync9 } from "node:fs";
import { join as join8, posix } from "node:path";
var ROOT_MANIFEST = "package.json";
var FILE_TAKING_CHECKER = /(^|[\s/\\])ts-decl-check(\.[cm]?js)?(\s|$)/;
var TYPE_CHECK_NAME = /^(typecheck|type-check|types|tsc|check[:-]types?|types?[:-]check|typecheck:.+|type-check:.+)$/;
var SHELL_OPERATOR = /&&|\|\||[|;<>`]|\$\(/;
var TYPED_GLOBS = [
  [".ts", "**/*.ts"],
  [".tsx", "**/*.tsx"],
  [".mts", "**/*.mts"],
  [".cts", "**/*.cts"],
  [".vue", "**/*.vue"]
];
var readScripts = (projectRoot) => {
  try {
    const manifest = JSON.parse(readFileSync9(join8(projectRoot, ROOT_MANIFEST), "utf8"));
    const scripts = manifest["scripts"];
    if (typeof scripts !== "object" || scripts === null) return {};
    return Object.fromEntries(Object.entries(scripts).filter((entry) => typeof entry[1] === "string"));
  } catch {
    return {};
  }
};
var judge = (script, command) => {
  if (SHELL_OPERATOR.test(command)) return { script, command, takesFiles: false, reason: "it uses shell operators, and a check runs without a shell" };
  if (!FILE_TAKING_CHECKER.test(command)) return { script, command, takesFiles: false, reason: "it takes no file list" };
  return { script, command, takesFiles: true, reason: void 0 };
};
var detectTypeCheck = (projectRoot, files) => {
  const scripts = Object.entries(readScripts(projectRoot));
  const takingFiles = scripts.find(([, command]) => FILE_TAKING_CHECKER.test(command) && !SHELL_OPERATOR.test(command));
  const namedLikeTypeCheck = scripts.find(([name, command]) => TYPE_CHECK_NAME.test(name) || FILE_TAKING_CHECKER.test(command));
  const chosen = takingFiles ?? namedLikeTypeCheck;
  const extensions = new Set(files.filter((file) => !file.endsWith(".d.ts")).map((file) => posix.extname(file)));
  const globs = TYPED_GLOBS.filter(([extension]) => extensions.has(extension)).map(([, glob]) => glob);
  return { script: chosen === void 0 ? void 0 : judge(chosen[0], chosen[1]), globs };
};
var TYPES_CHECK_NAME = "types";
var typesCheck = (detection) => {
  const { script, globs } = detection;
  if (script?.takesFiles !== true || globs.length === 0) return void 0;
  return { name: TYPES_CHECK_NAME, files: globs, on: "stop", run: `${script.command} {files}` };
};

// src/init/discover.ts
var SKIPPED_DIRS = /* @__PURE__ */ new Set(["node_modules", "dist", "build", "out", "coverage", "target", "vendor"]);
var WALK_DEPTH = 4;
var DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
var FIXTURE_DIR = /fixture/i;
var isSkippedDir = (part) => SKIPPED_DIRS.has(part) || part === ".git" || FIXTURE_DIR.test(part);
var isSkippedPath = (path2) => path2.split("/").slice(0, -1).some(isSkippedDir);
var walk = (root, dir2 = "", depth = 0) => {
  let entries;
  try {
    entries = readdirSync2(join9(root, dir2), { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const path2 = dir2 === "" ? entry.name : `${dir2}/${entry.name}`;
    if (entry.isFile()) return [path2];
    const isWalked = entry.isDirectory() && depth < WALK_DEPTH && !entry.name.startsWith(".") && !isSkippedDir(entry.name);
    return isWalked ? walk(root, path2, depth + 1) : [];
  });
};
var projectFiles = (projectRoot) => {
  const listed2 = git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"], projectRoot);
  const files = listed2.ok ? listed2.stdout.split("\0").filter(Boolean) : walk(projectRoot);
  return files.map((file) => file.replace(/\\/g, "/")).filter((file) => !isSkippedPath(file));
};
var ignoredMarkers = (projectRoot) => {
  const listed2 = git(["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory", "--no-empty-directory"], projectRoot);
  if (!listed2.ok) return [];
  const markerNames = new Set(ALL_MARKERS);
  return listed2.stdout.split("\0").map((file) => file.replace(/\\/g, "/")).filter((file) => markerNames.has(posix2.basename(file)) && !isSkippedPath(file));
};
var readDependencies = (path2) => {
  try {
    const manifest = JSON.parse(readFileSync10(path2, "utf8"));
    return DEPENDENCY_FIELDS.flatMap((field) => {
      const deps = manifest[field];
      return typeof deps === "object" && deps !== null ? Object.keys(deps) : [];
    });
  } catch {
    return [];
  }
};
var suggestCommand = (entry, declared) => entry.binaries.slice(1).find((binary) => binary.packages.some((pkg) => declared.has(pkg)))?.command;
var inspect = (projectRoot, entry, files, declared) => {
  const markerNames = new Set(catalogMarkers(entry));
  const markers = files.filter((file) => markerNames.has(posix2.basename(file)));
  const packages = [...new Set(entry.binaries.flatMap((binary2) => binary2.packages))].filter((pkg) => declared.has(pkg));
  if (markers.length === 0 && packages.length === 0) return void 0;
  const command = suggestCommand(entry, declared);
  const binary = entry.binaries.find((candidate) => candidate.command === command) ?? entry.binaries[0];
  const bin = binary === void 0 ? void 0 : resolveBin(projectRoot, binary.packages, binary.command);
  const needsMarker = markerNames.size > 0;
  const status = needsMarker && markers.length === 0 ? "needs-setup" : "ready";
  return {
    name: entry.name,
    kind: entry.kind,
    status,
    markers,
    packages,
    ...command === void 0 ? {} : { command },
    ...bin === void 0 ? {} : { bin },
    setup: entry.setup
  };
};
var discover = (projectRoot) => {
  const files = projectFiles(projectRoot);
  const packageFiles = files.filter((file) => posix2.basename(file) === "package.json");
  const declared = new Set(packageFiles.flatMap((file) => readDependencies(join9(projectRoot, file))));
  const markerFiles = [...files, ...ignoredMarkers(projectRoot)];
  const found = CATALOG.map((entry) => inspect(projectRoot, entry, markerFiles, declared)).filter((item) => item !== void 0);
  return { found, packages: [...declared].sort(), packageFiles, typeCheck: detectTypeCheck(projectRoot, files) };
};
var isListed = (config, found) => Object.hasOwn(config.tools, found.name);
var unlisted = (config, discovery) => discovery.found.filter((found) => found.status === "ready" && !isListed(config, found));

// src/core/command.ts
var TOKEN = /"([^"]*)"|'([^']*)'|(\S+)/g;
var splitCommand = (text6) => [...text6.matchAll(TOKEN)].map((match) => match[1] ?? match[2] ?? match[3] ?? "");
var expandToken = (argv, placeholder, values) => argv.flatMap((token) => token === placeholder ? [...values] : [token]);

// src/core/config.ts
import { existsSync as existsSync5, readFileSync as readFileSync11 } from "node:fs";

// src/core/validator.ts
var IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
var childPath = (path2, key) => {
  if (typeof key === "number") return `${path2}[${key}]`;
  return IDENTIFIER.test(key) ? `${path2}.${key}` : `${path2}[${JSON.stringify(key)}]`;
};
var isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var Validator = class {
  errors = [];
  report(path2, problem) {
    this.errors.push(`${path2}: ${problem}`);
    return void 0;
  }
  object(value, path2, keys) {
    if (!isObject(value)) return this.report(path2, "expected an object");
    if (keys === void 0) return value;
    for (const key of Object.keys(value)) {
      if (!keys.includes(key)) {
        this.report(childPath(path2, key), "unknown key");
      }
    }
    return value;
  }
  string(value, path2) {
    return typeof value === "string" ? value : this.report(path2, "expected a string");
  }
  oneOf(value, path2, allowed) {
    const isAllowed = typeof value === "string" && allowed.includes(value);
    return isAllowed ? value : this.report(path2, `expected one of ${allowed.join(", ")}`);
  }
  integer(value, path2, min, max = Number.MAX_SAFE_INTEGER) {
    const isInRange = Number.isInteger(value) && value >= min && value <= max;
    if (isInRange) return value;
    const range2 = max === Number.MAX_SAFE_INTEGER ? `>= ${min}` : `${min}..${max}`;
    return this.report(path2, `expected an integer ${range2}`);
  }
  amount(value, path2) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : this.report(path2, "expected a number >= 0");
  }
  strings(value, path2) {
    if (!Array.isArray(value)) return this.report(path2, "expected an array of strings");
    const before = this.errors.length;
    value.forEach((item, index) => this.string(item, childPath(path2, index)));
    return this.errors.length === before ? value : void 0;
  }
};
var required = (validator, object, path2, keys) => {
  const missing = keys.filter((key) => !Object.hasOwn(object, key));
  missing.forEach((key) => validator.report(childPath(path2, key), "is required"));
  return missing.length === 0;
};

// src/core/config-ui.ts
var UI_RUNTIMES = ["electron", "tauri", "browser", "native"];
var UI_INPUTS = ["fine", "coarse"];
var UI_PROOFS = ["auto", "manual"];
var UI_LOCALE_CHECKS = ["one", "all"];
var SWITCH_KINDS = ["media", "act", "launch"];
var DRIVER_PLACEHOLDERS = ["width", "height", "pointer", "theme", "locale", "state", "out", "target"];
var FETCH_PLACEHOLDERS = ["source", "out"];
var COUNCIL_PLACEHOLDERS = ["brief", "pack"];
var UI_KEYS = ["targets", "themes", "locales", "components", "tokens", "driver", "reference", "council"];
var TARGET_KEYS = ["name", "runtime", "widths", "height", "minWidth", "input", "proof"];
var VARIANT_KEYS = ["name", "switch"];
var LOCALES_KEYS = ["list", "check"];
var COMPONENTS_KEYS = ["dirs", "map", "files"];
var TOKENS_KEYS = ["files", "command"];
var DRIVER_KEYS = ["prepare", "capture", "reset"];
var REFERENCE_KEYS = ["fetch"];
var COUNCIL_KEYS = ["reviewers", "axes", "requireIndependent"];
var REVIEWER_KEYS = ["name", "command", "harness", "model"];
var AXIS_KEYS = ["id", "label", "description"];
var MAX_PIXELS = 1e5;
var readGlobs = (validator, value, path2) => typeof value === "string" ? [value] : validator.strings(value, path2);
var readName = (validator, value, path2) => {
  const name = validator.string(value, path2);
  if (name !== void 0 && name.trim() === "") return validator.report(path2, "is empty");
  return name;
};
var readSwitch = (validator, value, path2, allowed) => {
  const object = validator.object(value, path2, SWITCH_KINDS);
  if (object === void 0) return void 0;
  const given = SWITCH_KINDS.filter((kind2) => Object.hasOwn(object, kind2));
  if (given.length !== 1) return validator.report(path2, `expected exactly one of ${allowed.join(", ")}`);
  const kind = given[0];
  if (!allowed.includes(kind)) return validator.report(childPath(path2, kind), `is not available here, expected ${allowed.join(" or ")}`);
  const text6 = readName(validator, object[kind], childPath(path2, kind));
  return text6 === void 0 ? void 0 : { [kind]: text6 };
};
var readNamedList = (validator, value, path2, readEntry2) => {
  if (!Array.isArray(value)) return validator.report(path2, "expected an array");
  if (value.length === 0) return validator.report(path2, "expected at least one entry");
  const entries = [];
  value.forEach((raw, index) => {
    const entryPath = childPath(path2, index);
    const entry = readEntry2(raw, entryPath, value.length);
    if (entry === void 0) return;
    if (entries.some((other) => other.name === entry.name)) {
      validator.report(childPath(entryPath, "name"), `duplicate name ${entry.name}`);
      return;
    }
    entries.push(entry);
  });
  return entries;
};
var readTarget = (validator, value, path2) => {
  const object = validator.object(value, path2, TARGET_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["name", "runtime"])) return void 0;
  const before = validator.errors.length;
  const at2 = (key) => childPath(path2, key);
  const name = readName(validator, object["name"], at2("name"));
  const runtime = validator.oneOf(object["runtime"], at2("runtime"), UI_RUNTIMES);
  const isNative = runtime === "native";
  const proof = object["proof"] === void 0 ? void 0 : validator.oneOf(object["proof"], at2("proof"), UI_PROOFS);
  if (isNative && proof === "auto") validator.report(at2("proof"), "a native target is proven by hand: expected manual");
  let widths = [];
  if (object["widths"] === void 0) {
    if (!isNative && runtime !== void 0) validator.report(at2("widths"), "is required");
  } else if (!Array.isArray(object["widths"]) || object["widths"].length === 0 && !isNative) {
    validator.report(at2("widths"), "expected a non-empty array of integers");
  } else {
    widths = object["widths"].flatMap((item, index) => validator.integer(item, childPath(at2("widths"), index), 1, MAX_PIXELS) ?? []);
  }
  const height = object["height"] === void 0 ? void 0 : validator.integer(object["height"], at2("height"), 1, MAX_PIXELS);
  const minWidth = object["minWidth"] === void 0 ? void 0 : validator.integer(object["minWidth"], at2("minWidth"), 1, MAX_PIXELS);
  const input = object["input"] === void 0 ? void 0 : validator.oneOf(object["input"], at2("input"), UI_INPUTS);
  if (minWidth !== void 0) {
    widths.forEach((width, index) => {
      if (width < minWidth) validator.report(childPath(at2("widths"), index), `${width} is below minWidth ${minWidth}`);
    });
  }
  if (validator.errors.length > before || name === void 0 || runtime === void 0) return void 0;
  return {
    name,
    runtime,
    proof: isNative ? "manual" : proof ?? "auto",
    widths,
    ...height === void 0 ? {} : { height },
    ...minWidth === void 0 ? {} : { minWidth },
    ...input === void 0 ? {} : { input }
  };
};
var readVariant = (validator, allowed) => (value, path2, size2) => {
  const object = validator.object(value, path2, VARIANT_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["name"])) return void 0;
  const before = validator.errors.length;
  const name = readName(validator, object["name"], childPath(path2, "name"));
  const hasSwitch = object["switch"] !== void 0;
  if (!hasSwitch && size2 > 1) validator.report(childPath(path2, "switch"), "is required when the list has more than one entry");
  const switchTo = hasSwitch ? readSwitch(validator, object["switch"], childPath(path2, "switch"), allowed) : void 0;
  if (validator.errors.length > before || name === void 0) return void 0;
  return { name, ...switchTo === void 0 ? {} : { switch: switchTo } };
};
var readLocales = (validator, value, path2) => {
  const object = validator.object(value, path2, LOCALES_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["list"])) return void 0;
  const list2 = readNamedList(validator, object["list"], childPath(path2, "list"), readVariant(validator, ["act", "launch"]));
  const check2 = object["check"] === void 0 ? "one" : validator.oneOf(object["check"], childPath(path2, "check"), UI_LOCALE_CHECKS);
  return list2 === void 0 || check2 === void 0 ? void 0 : { list: list2, check: check2 };
};
var readMap = (validator, value, path2) => {
  const object = validator.object(value, path2, void 0);
  if (object === void 0) return void 0;
  const map = {};
  for (const [key, entry] of Object.entries(object)) {
    const target = readName(validator, entry, childPath(path2, key));
    if (target !== void 0) map[key] = target;
  }
  return map;
};
var readComponents = (validator, value, path2) => {
  const object = validator.object(value, path2, COMPONENTS_KEYS);
  if (object === void 0) return void 0;
  const dirs = object["dirs"] === void 0 ? [] : validator.strings(object["dirs"], childPath(path2, "dirs")) ?? [];
  const map = object["map"] === void 0 ? {} : readMap(validator, object["map"], childPath(path2, "map")) ?? {};
  return { dirs, map };
};
var readCommand = (validator, value, path2, allowed) => {
  const command = readName(validator, value, path2);
  if (command === void 0) return void 0;
  for (const match of command.matchAll(/\{(\w+)\}/g)) {
    if (!allowed.includes(match[1] ?? "")) return validator.report(path2, `unknown placeholder {${match[1]}}, expected ${allowed.map((name) => `{${name}}`).join(" ")}`);
  }
  return command;
};
var readTokens = (validator, value, path2) => {
  if (value === void 0) return { files: [] };
  if (typeof value === "string" || Array.isArray(value)) {
    const files2 = readGlobs(validator, value, path2);
    return files2 === void 0 ? void 0 : { files: files2 };
  }
  const object = validator.object(value, path2, TOKENS_KEYS);
  if (object === void 0) return void 0;
  const files = object["files"] === void 0 ? [] : readGlobs(validator, object["files"], childPath(path2, "files")) ?? [];
  const command = object["command"] === void 0 ? void 0 : readName(validator, object["command"], childPath(path2, "command"));
  return { files, ...command === void 0 ? {} : { command } };
};
var readDriver = (validator, value, path2) => {
  const object = validator.object(value, path2, DRIVER_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["capture"])) return void 0;
  const read2 = (key) => object[key] === void 0 ? void 0 : readCommand(validator, object[key], childPath(path2, key), DRIVER_PLACEHOLDERS);
  const capture = read2("capture");
  const prepare = read2("prepare");
  const reset = read2("reset");
  if (capture === void 0) return void 0;
  return { capture, ...prepare === void 0 ? {} : { prepare }, ...reset === void 0 ? {} : { reset } };
};
var readReference = (validator, value, path2) => {
  const object = validator.object(value, path2, REFERENCE_KEYS);
  if (object === void 0) return void 0;
  const fetch = object["fetch"] === void 0 ? void 0 : readCommand(validator, object["fetch"], childPath(path2, "fetch"), FETCH_PLACEHOLDERS);
  return fetch === void 0 ? {} : { fetch };
};
var readReviewer = (validator, value, path2) => {
  const object = validator.object(value, path2, REVIEWER_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["name"])) return void 0;
  const name = readName(validator, object["name"], childPath(path2, "name"));
  const command = object["command"] === void 0 ? void 0 : readCommand(validator, object["command"], childPath(path2, "command"), COUNCIL_PLACEHOLDERS);
  if (name === void 0) return void 0;
  const harness = object["harness"] === void 0 ? void 0 : readName(validator, object["harness"], childPath(path2, "harness"));
  const model = object["model"] === void 0 ? void 0 : readName(validator, object["model"], childPath(path2, "model"));
  return { name, ...command === void 0 ? {} : { command }, ...harness === void 0 ? {} : { harness }, ...model === void 0 ? {} : { model } };
};
var readAxis = (validator, value, path2) => {
  const object = validator.object(value, path2, AXIS_KEYS);
  if (object === void 0 || !required(validator, object, path2, AXIS_KEYS)) return void 0;
  const id = readName(validator, object["id"], childPath(path2, "id"));
  const label = readName(validator, object["label"], childPath(path2, "label"));
  const description = readName(validator, object["description"], childPath(path2, "description"));
  if (id === void 0 || label === void 0 || description === void 0) return void 0;
  return { name: id, id, label, description };
};
var readCouncil = (validator, value, path2) => {
  const object = validator.object(value, path2, COUNCIL_KEYS);
  if (object === void 0) return void 0;
  const reviewers = object["reviewers"] === void 0 ? void 0 : readNamedList(validator, object["reviewers"], childPath(path2, "reviewers"), (entry, entryPath) => readReviewer(validator, entry, entryPath));
  const axes = object["axes"] === void 0 ? void 0 : readNamedList(validator, object["axes"], childPath(path2, "axes"), (entry, entryPath) => readAxis(validator, entry, entryPath))?.map(({ id, label, description }) => ({ id, label, description }));
  const independent = object["requireIndependent"];
  if (independent !== void 0 && typeof independent !== "boolean") validator.report(childPath(path2, "requireIndependent"), "expected a boolean");
  return { ...reviewers === void 0 ? {} : { reviewers }, ...axes === void 0 ? {} : { axes }, ...typeof independent === "boolean" ? { requireIndependent: independent } : {} };
};
var readUi = (validator, value) => {
  const path2 = "$.ui";
  const object = validator.object(value, path2, UI_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["targets", "themes"])) return void 0;
  const at2 = (key) => childPath(path2, key);
  const targets = readNamedList(validator, object["targets"], at2("targets"), (entry, entryPath) => readTarget(validator, entry, entryPath));
  const themes = readNamedList(validator, object["themes"], at2("themes"), readVariant(validator, SWITCH_KINDS));
  const locales = object["locales"] === void 0 ? void 0 : readLocales(validator, object["locales"], at2("locales"));
  const components = object["components"] === void 0 ? void 0 : readComponents(validator, object["components"], at2("components"));
  const tokens = readTokens(validator, object["tokens"], at2("tokens")) ?? { files: [] };
  const driver = object["driver"] === void 0 ? void 0 : readDriver(validator, object["driver"], at2("driver"));
  const reference2 = object["reference"] === void 0 ? void 0 : readReference(validator, object["reference"], at2("reference"));
  const council2 = object["council"] === void 0 ? void 0 : readCouncil(validator, object["council"], at2("council"));
  if (targets === void 0 || themes === void 0) return void 0;
  return {
    targets,
    themes,
    ...locales === void 0 ? {} : { locales },
    ...components === void 0 ? {} : { components },
    tokens,
    ...driver === void 0 ? {} : { driver },
    ...reference2 === void 0 ? {} : { reference: reference2 },
    ...council2 === void 0 ? {} : { council: council2 }
  };
};

// src/core/config.ts
var SEVERITIES2 = ["off", "warn", "error"];
var JIG_RULE_IDS = ["jig/comments", "jig/tests"];
var RULE_IDS = JIG_RULE_IDS;
var DEFAULT_SEVERITY = "error";
var DEFAULT_SEVERITIES = {};
var CHECK_STAGES = ["edit", "stop"];
var RUNTIMES = ["electron", "tauri", "browser", "none"];
var VERIFY_RUNTIMES = ["electron", "tauri", "browser"];
var DEFAULT_PORT_TARGET = ".env";
var MAX_PORT = 65535;
var FORGES = ["gitlab", "github"];
var DECLINE_REPLIES = ["post", "draft"];
var JIRA_AUTH = ["bearer", "basic"];
var FACTORY_REVIEWERS = ["jig", "external"];
var TOOL_KEYS = ["level", "command", "ignoreRules", "timeout"];
var MAX_TIMEOUT_S = 110;
var readTimeout = (validator, value, path2) => validator.integer(value, path2, 1, MAX_TIMEOUT_S);
var readToolSetting = (validator, value, path2) => {
  if (value === false) return false;
  const object = validator.object(value, path2, TOOL_KEYS);
  if (object === void 0) return void 0;
  const setting = { level: DEFAULT_SEVERITY, ignoreRules: [] };
  if (object["level"] !== void 0) {
    setting.level = validator.oneOf(object["level"], childPath(path2, "level"), SEVERITIES2) ?? DEFAULT_SEVERITY;
  }
  if (object["command"] !== void 0) {
    const command = validator.string(object["command"], childPath(path2, "command"));
    if (command !== void 0 && command.trim() === "") validator.report(childPath(path2, "command"), "is empty");
    else if (command !== void 0) setting.command = command;
  }
  if (object["ignoreRules"] !== void 0) {
    setting.ignoreRules = validator.strings(object["ignoreRules"], childPath(path2, "ignoreRules")) ?? [];
  }
  if (object["timeout"] !== void 0) {
    const timeout = readTimeout(validator, object["timeout"], childPath(path2, "timeout"));
    if (timeout !== void 0) setting.timeout = timeout;
  }
  return setting;
};
var readNamed = (validator, root, names) => {
  const settings = {};
  for (const name of names) {
    if (!Object.hasOwn(root, name)) continue;
    const setting = readToolSetting(validator, root[name], childPath("$", name));
    if (setting !== void 0) {
      settings[name] = setting;
    }
  }
  return settings;
};
var readGlobs2 = (validator, value, path2) => typeof value === "string" ? [value] : validator.strings(value, path2);
var CHECK_KEYS = ["name", "files", "on", "run", "format", "level", "timeout"];
var CHECK_NAME = /^[\w.-]+$/;
var FILES_TOKEN = "{files}";
var readCheck = (validator, value, path2) => {
  const object = validator.object(value, path2, CHECK_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["name", "files", "on", "run"])) return void 0;
  const before = validator.errors.length;
  const name = validator.string(object["name"], childPath(path2, "name"));
  if (name !== void 0 && !CHECK_NAME.test(name)) validator.report(childPath(path2, "name"), 'expected letters, digits, ".", "_" or "-"');
  const files = readGlobs2(validator, object["files"], childPath(path2, "files"));
  const on = validator.oneOf(object["on"], childPath(path2, "on"), CHECK_STAGES);
  const run3 = validator.string(object["run"], childPath(path2, "run"));
  if (run3 !== void 0 && !run3.includes(FILES_TOKEN)) validator.report(childPath(path2, "run"), `needs the ${FILES_TOKEN} placeholder`);
  const format = object["format"] === void 0 ? EXIT_FORMAT : validator.oneOf(object["format"], childPath(path2, "format"), OUTPUT_FORMATS);
  const level = object["level"] === void 0 ? DEFAULT_SEVERITY : validator.oneOf(object["level"], childPath(path2, "level"), SEVERITIES2);
  const timeout = object["timeout"] === void 0 ? void 0 : readTimeout(validator, object["timeout"], childPath(path2, "timeout"));
  const isValid = validator.errors.length === before;
  if (!isValid || name === void 0 || files === void 0 || on === void 0 || run3 === void 0 || format === void 0 || level === void 0) {
    return void 0;
  }
  return { name, files, on, run: run3, format, level, ...timeout !== void 0 && { timeout } };
};
var readChecks = (validator, value) => {
  if (value === void 0) return [];
  if (!Array.isArray(value)) return validator.report("$.checks", "expected an array") ?? [];
  const checks = [];
  value.forEach((entry, index) => {
    const path2 = childPath("$.checks", index);
    const check2 = readCheck(validator, entry, path2);
    if (check2 === void 0) return;
    if (checks.some((other) => other.name === check2.name)) {
      validator.report(childPath(path2, "name"), `duplicate check ${check2.name}`);
      return;
    }
    checks.push(check2);
  });
  return checks;
};
var readRules = (validator, value) => {
  const rules = defaultRules();
  if (value === void 0) return rules;
  const object = validator.object(value, "$.rules", RULE_IDS);
  if (object === void 0) return rules;
  for (const rule of RULE_IDS) {
    if (!Object.hasOwn(object, rule)) continue;
    const severity = validator.oneOf(object[rule], childPath("$.rules", rule), SEVERITIES2);
    if (severity !== void 0) {
      rules[rule] = severity;
    }
  }
  return rules;
};
var readStep = (validator, value, path2, keys) => {
  const object = validator.object(value, path2, keys);
  if (object === void 0 || !required(validator, object, path2, ["base", "step"])) return void 0;
  validator.integer(object["base"], childPath(path2, "base"), 1, MAX_PORT);
  validator.integer(object["step"], childPath(path2, "step"), 1);
  return object;
};
var readPorts = (validator, value, path2) => {
  const object = validator.object(value, path2, void 0);
  if (object === void 0) return void 0;
  const ports = {};
  for (const [key, entry] of Object.entries(object)) {
    const portPath = childPath(path2, key);
    const port = readStep(validator, entry, portPath, ["base", "step", "target"]);
    if (port === void 0) continue;
    const target = port["target"] === void 0 ? DEFAULT_PORT_TARGET : validator.string(port["target"], childPath(portPath, "target"));
    ports[key] = { base: port["base"], step: port["step"], target: target ?? DEFAULT_PORT_TARGET };
  }
  return ports;
};
var ENV_KEY = /^[A-Za-z_]\w*$/;
var readSlotEnv = (validator, value, path2) => {
  const object = validator.object(value, path2, ["key", "target"]);
  if (object === void 0 || !required(validator, object, path2, ["key"])) return void 0;
  const key = validator.string(object["key"], childPath(path2, "key"));
  if (key !== void 0 && !ENV_KEY.test(key)) return validator.report(childPath(path2, "key"), "expected an env variable name");
  const target = object["target"] === void 0 ? DEFAULT_PORT_TARGET : validator.string(object["target"], childPath(path2, "target"));
  return key === void 0 || target === void 0 ? void 0 : { key, target };
};
var DEPRECATED_SLOT_KEYS = {
  cdp: '"slots.cdp" is ignored: a slot gives ports and environment only; move that port to a slots.ports entry'
};
var SLOT_KEYS = [
  "worktreesDir",
  "install",
  "dev",
  "ready",
  "runtime",
  "verifyRuntime",
  "linkedPackages",
  "ports",
  "slotEnv",
  "instance",
  "clearCache",
  "stand"
];
var SLOT_ROOT_KEYS = [...SLOT_KEYS, ...Object.keys(DEPRECATED_SLOT_KEYS)];
var readRemoteStands = (validator, value, path2) => {
  const object = validator.object(value, path2, void 0);
  if (object === void 0) return void 0;
  const remote = {};
  for (const [slot, raw] of Object.entries(object)) {
    const at2 = childPath(path2, slot);
    if (!/^[1-9]\d*$/.test(slot)) {
      validator.report(at2, "is not a slot number");
      continue;
    }
    const stand = validator.object(raw, at2, ["host", "dir"]);
    if (stand === void 0 || !required(validator, stand, at2, ["host", "dir"])) continue;
    const host = validator.string(stand["host"], childPath(at2, "host"));
    const dir2 = validator.string(stand["dir"], childPath(at2, "dir"));
    if (host !== void 0 && dir2 !== void 0) remote[slot] = { host, dir: dir2 };
  }
  return remote;
};
var readStand = (validator, value, path2) => {
  const object = validator.object(value, path2, ["idleMinutes", "leaseMinutes", "remote"]);
  if (object === void 0) return void 0;
  const stand = {};
  for (const key of ["idleMinutes", "leaseMinutes"]) {
    if (object[key] === void 0) continue;
    const minutes = validator.integer(object[key], childPath(path2, key), 1);
    if (minutes !== void 0) stand[key] = minutes;
  }
  if (object["remote"] !== void 0) {
    const remote = readRemoteStands(validator, object["remote"], childPath(path2, "remote"));
    if (remote !== void 0) stand.remote = remote;
  }
  return stand;
};
var readSlots = (validator, value) => {
  const path2 = "$.slots";
  const object = validator.object(value, path2, SLOT_ROOT_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["worktreesDir"])) return void 0;
  const at2 = (key) => childPath(path2, key);
  const slots = { worktreesDir: validator.string(object["worktreesDir"], at2("worktreesDir")) ?? "" };
  const readers = {
    install: (raw) => validator.string(raw, at2("install")),
    dev: (raw) => validator.string(raw, at2("dev")),
    ready: (raw) => validator.string(raw, at2("ready")),
    runtime: (raw) => validator.oneOf(raw, at2("runtime"), RUNTIMES),
    verifyRuntime: (raw) => validator.oneOf(raw, at2("verifyRuntime"), VERIFY_RUNTIMES),
    linkedPackages: (raw) => validator.strings(raw, at2("linkedPackages")),
    ports: (raw) => readPorts(validator, raw, at2("ports")),
    slotEnv: (raw) => readSlotEnv(validator, raw, at2("slotEnv")),
    instance: (raw) => validator.object(raw, at2("instance"), void 0),
    clearCache: (raw) => validator.strings(raw, at2("clearCache")),
    stand: (raw) => readStand(validator, raw, at2("stand"))
  };
  for (const [key, read2] of Object.entries(readers)) {
    if (!Object.hasOwn(object, key)) continue;
    const parsed = read2(object[key]);
    if (parsed !== void 0) {
      Object.assign(slots, { [key]: parsed });
    }
  }
  return slots;
};
var WORKTREE_LIST_KEYS = ["seedExclude", "copyFiles"];
var readDepsPool = (validator, value, path2) => {
  const object = validator.object(value, path2, ["after"]);
  if (object === void 0) return void 0;
  if (object["after"] === void 0) return {};
  const after = validator.string(object["after"], childPath(path2, "after"));
  if (after === void 0) return void 0;
  if (after.trim() === "") return validator.report(childPath(path2, "after"), "is empty");
  return { after };
};
var readWorktree = (validator, value) => {
  const path2 = "$.worktree";
  const object = validator.object(value, path2, [...WORKTREE_LIST_KEYS, "depsPool"]);
  if (object === void 0) return void 0;
  const worktree = {};
  if (object["depsPool"] !== void 0) {
    const depsPool = readDepsPool(validator, object["depsPool"], childPath(path2, "depsPool"));
    if (depsPool !== void 0) worktree.depsPool = depsPool;
  }
  for (const key of WORKTREE_LIST_KEYS) {
    if (object[key] === void 0) continue;
    const parsed = validator.strings(object[key], childPath(path2, key));
    if (parsed !== void 0) {
      worktree[key] = parsed;
    }
  }
  return worktree;
};
var REVIEW_CYCLE_KEYS = ["processAdapter", "forge", "declineReplies", "process"];
var readReviewCycle = (validator, value) => {
  const path2 = "$.reviewCycle";
  const object = validator.object(value, path2, REVIEW_CYCLE_KEYS);
  if (object === void 0) return void 0;
  const reviewCycle = {};
  if (object["processAdapter"] !== void 0) {
    const adapter = validator.string(object["processAdapter"], childPath(path2, "processAdapter"));
    if (adapter !== void 0 && adapter.trim() === "") validator.report(childPath(path2, "processAdapter"), "is empty");
    else if (adapter !== void 0) reviewCycle.processAdapter = adapter;
  }
  if (object["forge"] !== void 0) {
    const forge = validator.oneOf(object["forge"], childPath(path2, "forge"), FORGES);
    if (forge !== void 0) reviewCycle.forge = forge;
  }
  if (object["declineReplies"] !== void 0) {
    const declineReplies = validator.oneOf(object["declineReplies"], childPath(path2, "declineReplies"), DECLINE_REPLIES);
    if (declineReplies !== void 0) reviewCycle.declineReplies = declineReplies;
  }
  if (object["process"] !== void 0) {
    const team = readTeamProcess(validator, object["process"], childPath(path2, "process"));
    if (team !== void 0) reviewCycle.process = team;
  }
  return reviewCycle;
};
var readJira = (validator, value, path2) => {
  const object = validator.object(value, path2, ["url", "auth", "tokenEnv", "userEnv", "key", "statuses"]);
  if (object === void 0 || !required(validator, object, path2, ["url", "tokenEnv", "statuses"])) return void 0;
  const at2 = (key2) => childPath(path2, key2);
  const statuses = validator.object(object["statuses"], at2("statuses"), ["review", "returned", "ready"]);
  if (statuses === void 0 || !required(validator, statuses, at2("statuses"), ["review", "returned"])) return void 0;
  const url = validator.string(object["url"], at2("url"));
  const tokenEnv = validator.string(object["tokenEnv"], at2("tokenEnv"));
  const auth = object["auth"] === void 0 ? "bearer" : validator.oneOf(object["auth"], at2("auth"), JIRA_AUTH);
  const userEnv = object["userEnv"] === void 0 ? void 0 : validator.string(object["userEnv"], at2("userEnv"));
  const key = object["key"] === void 0 ? "[A-Z][A-Z0-9]+-\\d+" : validator.string(object["key"], at2("key"));
  const review = validator.string(statuses["review"], childPath(at2("statuses"), "review"));
  const returned = validator.strings(statuses["returned"], childPath(at2("statuses"), "returned"));
  const ready = statuses["ready"] === void 0 ? void 0 : validator.string(statuses["ready"], childPath(at2("statuses"), "ready"));
  if (url === void 0 || tokenEnv === void 0 || auth === void 0 || key === void 0 || review === void 0 || returned === void 0) return void 0;
  if (auth === "basic" && userEnv === void 0) return validator.report(at2("userEnv"), "is required with auth basic");
  return { url, auth, tokenEnv, key, statuses: { review, returned, ...ready === void 0 ? {} : { ready } }, ...userEnv === void 0 ? {} : { userEnv } };
};
var readTeamProcess = (validator, value, path2) => {
  const object = validator.object(value, path2, ["jira", "labels", "reviewers"]);
  if (object === void 0) return void 0;
  const team = {};
  if (object["jira"] !== void 0) {
    const jira = readJira(validator, object["jira"], childPath(path2, "jira"));
    if (jira !== void 0) team.jira = jira;
  }
  if (object["labels"] !== void 0) {
    const at2 = childPath(path2, "labels");
    const labels = validator.object(object["labels"], at2, ["review", "returned"]);
    if (labels !== void 0 && required(validator, labels, at2, ["review", "returned"])) {
      const review = validator.string(labels["review"], childPath(at2, "review"));
      const returned = validator.string(labels["returned"], childPath(at2, "returned"));
      if (review !== void 0 && returned !== void 0) team.labels = { review, returned };
    }
  }
  if (object["reviewers"] !== void 0) {
    const reviewers = validator.strings(object["reviewers"], childPath(path2, "reviewers"));
    if (reviewers !== void 0) team.reviewers = reviewers;
  }
  if (team.jira === void 0 && team.labels === void 0) return validator.report(path2, "needs jira or labels");
  return team;
};
var RISK_PATH_KEYS = ["sensitivePaths", "sharedPaths"];
var readRisk = (validator, value) => {
  const path2 = "$.risk";
  const object = validator.object(value, path2, [...RISK_PATH_KEYS, "maxLines"]);
  if (object === void 0) return void 0;
  const risk = {};
  for (const key of RISK_PATH_KEYS) {
    if (object[key] === void 0) continue;
    const globs = validator.strings(object[key], childPath(path2, key));
    if (globs !== void 0) risk[key] = globs;
  }
  if (object["maxLines"] !== void 0) {
    const maxLines = validator.integer(object["maxLines"], childPath(path2, "maxLines"), 1);
    if (maxLines !== void 0) risk.maxLines = maxLines;
  }
  return risk;
};
var readArchitecture = (validator, value) => {
  const path2 = "$.architecture";
  const object = validator.object(value, path2, ["context"]);
  if (object === void 0 || !required(validator, object, path2, ["context"])) return void 0;
  const context = validator.string(object["context"], childPath(path2, "context"));
  if (context === void 0) return void 0;
  if (!context.includes("{file}")) return validator.report(childPath(path2, "context"), "must hold {file}, the planned file it is asked about");
  return { context };
};
var defaultRules = () => {
  const rules = {};
  for (const rule of RULE_IDS) {
    rules[rule] = DEFAULT_SEVERITIES[rule] ?? DEFAULT_SEVERITY;
  }
  return rules;
};
var defaultConfig = () => ({ rules: defaultRules(), tools: {}, checks: [] });
var SECTION_KEYS = ["$schema", "rules", "checks", "slots", "worktree", "reviewCycle", "factory", "ui", "risk", "architecture"];
var DEPRECATED_KEYS = {
  "agent-view": '"agent-view" is ignored: jig no longer names a UI proof tool; UI proof is the ui section, jig ui prove with ui.driver or --collect'
};
var ROOT_KEYS = [...SECTION_KEYS, ...TOOL_NAMES, ...Object.keys(DEPRECATED_KEYS)];
var validateConfig = (value) => {
  const validator = new Validator();
  const root = validator.object(value, "$", ROOT_KEYS);
  if (root === void 0) return { config: defaultConfig(), errors: validator.errors, deprecated: [] };
  if (root["$schema"] !== void 0) {
    validator.string(root["$schema"], "$.$schema");
  }
  const rules = readRules(validator, root["rules"]);
  const tools = readNamed(validator, root, TOOL_NAMES);
  const checks = readChecks(validator, root["checks"]);
  const slots = root["slots"] === void 0 ? void 0 : readSlots(validator, root["slots"]);
  const worktree = root["worktree"] === void 0 ? void 0 : readWorktree(validator, root["worktree"]);
  const reviewCycle = root["reviewCycle"] === void 0 ? void 0 : readReviewCycle(validator, root["reviewCycle"]);
  const rawFactory = root["factory"] === void 0 ? void 0 : validator.object(root["factory"], "$.factory", ["reviewer"]);
  const reviewer = rawFactory === void 0 || !required(validator, rawFactory, "$.factory", ["reviewer"]) ? void 0 : validator.oneOf(rawFactory["reviewer"], "$.factory.reviewer", FACTORY_REVIEWERS);
  const ui2 = root["ui"] === void 0 ? void 0 : readUi(validator, root["ui"]);
  const risk = root["risk"] === void 0 ? void 0 : readRisk(validator, root["risk"]);
  const architecture = root["architecture"] === void 0 ? void 0 : readArchitecture(validator, root["architecture"]);
  const config = {
    rules,
    tools,
    checks,
    ...slots === void 0 ? {} : { slots },
    ...worktree === void 0 ? {} : { worktree },
    ...reviewCycle === void 0 ? {} : { reviewCycle },
    ...reviewer === void 0 ? {} : { factory: { reviewer } },
    ...ui2 === void 0 ? {} : { ui: ui2 },
    ...risk === void 0 ? {} : { risk },
    ...architecture === void 0 ? {} : { architecture }
  };
  const rawSlots = isObject(root["slots"]) ? root["slots"] : {};
  const deprecated = [
    ...Object.entries(DEPRECATED_KEYS).flatMap(([key, note]) => Object.hasOwn(root, key) ? [note] : []),
    ...Object.entries(DEPRECATED_SLOT_KEYS).flatMap(([key, note]) => Object.hasOwn(rawSlots, key) ? [note] : [])
  ];
  return { config, errors: validator.errors, deprecated };
};
var mergeChecks = (shared, local) => {
  if (!Array.isArray(shared) || !Array.isArray(local)) return local;
  const nameOf = (entry) => {
    const name = isObject(entry) ? entry["name"] : void 0;
    return typeof name === "string" ? name : void 0;
  };
  const localNames = new Set(local.map(nameOf).filter((name) => name !== void 0));
  return [...shared.filter((entry) => !localNames.has(nameOf(entry) ?? "")), ...local];
};
var mergeConfigValues = (shared, local, path2 = "$") => {
  if (path2 === "$.checks") return mergeChecks(shared, local);
  if (!isObject(shared) || !isObject(local)) return local;
  const merged2 = { ...shared };
  for (const [key, value] of Object.entries(local)) {
    merged2[key] = Object.hasOwn(shared, key) ? mergeConfigValues(shared[key], value, childPath(path2, key)) : value;
  }
  return merged2;
};
var failed = (files, error) => ({ ...defaultConfig(), files, error });
var parseText = (text6, label) => {
  try {
    return { value: parseJsonc(text6) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { error: `${label}$: ${reason}` };
  }
};
var loadValue = (value, files) => {
  const { config, errors, deprecated } = validateConfig(value);
  if (errors.length > 0) return failed(files, errors.join("; "));
  return { ...config, files, ...deprecated.length === 0 ? {} : { deprecated } };
};
var readOptional = (path2) => existsSync5(path2) ? readFileSync11(path2, "utf8") : void 0;
var loadConfig = (projectRoot) => {
  const paths = jigPaths(projectRoot);
  const sources = [
    { path: paths.config, label: ".jig/config.jsonc: " },
    { path: paths.localConfig, label: ".jig/config.local.jsonc: " }
  ].flatMap((source2) => {
    const text6 = readOptional(source2.path);
    return text6 === void 0 ? [] : [{ ...source2, text: text6 }];
  });
  const files = sources.map((source2) => source2.path);
  if (sources.length === 0) return { ...defaultConfig(), files };
  let merged2 = {};
  for (const source2 of sources) {
    const parsed = parseText(source2.text, source2.label);
    if ("error" in parsed) return failed(files, parsed.error);
    merged2 = mergeConfigValues(merged2, parsed.value);
  }
  return loadValue(merged2, files);
};
var enabledSetting = (settings, name) => {
  const setting = settings[name];
  return setting === void 0 || setting === false || setting.level === "off" ? void 0 : setting;
};

// src/core/state.ts
import { mkdirSync as mkdirSync7, readdirSync as readdirSync3, readFileSync as readFileSync12, renameSync, rmSync as rmSync4, statSync as statSync4, writeFileSync as writeFileSync6 } from "node:fs";
import { join as join10 } from "node:path";
var MAIN_AGENT = "main";
var STATE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1e3;
var RENAME_ATTEMPTS = 20;
var RENAME_RETRY_CODES = /* @__PURE__ */ new Set(["EPERM", "EACCES", "EBUSY"]);
var tmpCounter = 0;
var safeName = (id) => id.replace(/[^A-Za-z0-9._-]/g, "_");
var sessionFileName = (sessionId) => `${safeName(sessionId)}.json`;
var shellCallPrefix = (sessionId) => `${safeName(sessionId)}.shell-`;
var sessionStatePath = (projectRoot, sessionId) => join10(jigPaths(projectRoot).sessions, sessionFileName(sessionId));
var shellCallPath = (projectRoot, sessionId, callId) => join10(jigPaths(projectRoot).sessions, `${shellCallPrefix(sessionId)}${safeName(callId)}.json`);
var isStrings = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
var openShellCall = (projectRoot, sessionId, callId, call) => {
  mkdirSync7(jigPaths(projectRoot).sessions, { recursive: true });
  writeFileAtomic(shellCallPath(projectRoot, sessionId, callId), JSON.stringify(call));
};
var closeShellCall = (projectRoot, sessionId, callId) => {
  const path2 = shellCallPath(projectRoot, sessionId, callId);
  let text6;
  try {
    text6 = readFileSync12(path2, "utf8");
  } catch {
    return void 0;
  }
  rmSync4(path2, { force: true });
  try {
    const value = JSON.parse(text6);
    if (typeof value !== "object" || value === null || !("snapshot" in value)) return void 0;
    const { snapshot: snapshot3 } = value;
    if (typeof snapshot3 !== "object" || snapshot3 === null) return void 0;
    const worktrees = "worktrees" in value && isStrings(value.worktrees) ? value.worktrees : void 0;
    return worktrees === void 0 ? { snapshot: snapshot3 } : { snapshot: snapshot3, worktrees };
  } catch {
    return void 0;
  }
};
var openShellCalls = (projectRoot, sessionId) => {
  const prefix = shellCallPrefix(sessionId);
  let names;
  try {
    names = readdirSync3(jigPaths(projectRoot).sessions);
  } catch {
    return [];
  }
  return names.filter((name) => name.startsWith(prefix) && name.endsWith(".json")).map((name) => name.slice(prefix.length, -".json".length));
};
var createSessionState = (sessionId, snapshot3, now = /* @__PURE__ */ new Date()) => {
  const iso = now.toISOString();
  return {
    v: 1,
    sessionId,
    turn: 0,
    createdAt: iso,
    updatedAt: iso,
    snapshot: snapshot3,
    edits: [],
    stop: { consecutiveBlocks: 0 }
  };
};
var resetSnapshot = (state, snapshot3) => {
  state.snapshot = snapshot3;
  state.edits = [];
};
var isSessionState = (value) => {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value;
  return candidate.v === 1 && typeof candidate.sessionId === "string" && typeof candidate.snapshot === "object";
};
var readState = (projectRoot, sessionId) => {
  let text6;
  try {
    text6 = readFileSync12(sessionStatePath(projectRoot, sessionId), "utf8");
  } catch {
    return void 0;
  }
  try {
    const value = JSON.parse(text6);
    if (!isSessionState(value)) return void 0;
    return { ...value, turn: typeof value.turn === "number" ? value.turn : 0 };
  } catch {
    return void 0;
  }
};
var isRetryable = (error) => error instanceof Error && RENAME_RETRY_CODES.has(error.code ?? "");
var renameWithRetry = (from, to) => {
  for (let attempt2 = 1; ; attempt2++) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      if (attempt2 >= RENAME_ATTEMPTS || !isRetryable(error)) {
        rmSync4(from, { force: true });
        throw error;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, attempt2 * 5);
    }
  }
};
var writeFileAtomic = (path2, text6) => {
  tmpCounter++;
  const tmp = `${path2}.${process.pid}-${tmpCounter}.tmp`;
  writeFileSync6(tmp, text6);
  renameWithRetry(tmp, path2);
};
var writeState = (projectRoot, state, now = /* @__PURE__ */ new Date()) => {
  const path2 = sessionStatePath(projectRoot, state.sessionId);
  mkdirSync7(jigPaths(projectRoot).sessions, { recursive: true });
  state.updatedAt = now.toISOString();
  writeFileAtomic(path2, JSON.stringify(state));
};
var pruneStates = (projectRoot, now = Date.now(), maxAgeMs = STATE_MAX_AGE_MS) => {
  const dir2 = jigPaths(projectRoot).sessions;
  let names;
  try {
    names = readdirSync3(dir2);
  } catch {
    return [];
  }
  const removed = [];
  for (const name of names) {
    const path2 = join10(dir2, name);
    try {
      if (now - statSync4(path2).mtimeMs <= maxAgeMs) continue;
      rmSync4(path2, { force: true });
      removed.push(name);
    } catch {
      continue;
    }
  }
  return removed;
};

// src/core/plan.ts
var PLAN_VERSION = 3;
var HASHED_INPUTS = [
  ".jig/config.jsonc",
  ".jig/config.local.jsonc",
  "package.json",
  "node_modules/.package-lock.json",
  ...LOCKFILES.map((lockfile) => lockfile.file),
  ...ALL_MARKERS
];
var fileStamp = (path2) => {
  try {
    const stat = statSync5(path2);
    return `${stat.mtimeMs}:${stat.size}`;
  } catch {
    return "missing";
  }
};
var planInputsHash = (projectRoot, pluginRoot) => {
  const lines2 = [
    `version:${version}`,
    `plugin:${pluginRoot}`,
    `bundle:${fileStamp(join11(pluginRoot, "bin", "jig.mjs"))}`,
    ...HASHED_INPUTS.map((name) => `${name}:${fileStamp(join11(projectRoot, name))}`)
  ];
  return createHash2("sha1").update(lines2.join("\n")).digest("hex");
};
var resolveTools = (projectRoot, config) => {
  const tools = {};
  const unresolved2 = [];
  for (const name of Object.keys(config.tools)) {
    const setting = enabledSetting(config.tools, name);
    const entry = catalogEntry(name);
    const [primary] = entry?.binaries ?? [];
    if (setting === void 0 || entry === void 0 || primary === void 0) continue;
    const [command = primary.command, ...args] = splitCommand(setting.command ?? primary.command);
    const binary = entry.binaries.find((candidate) => candidate.command === command);
    const bin = resolveBin(projectRoot, binary?.packages ?? [], command);
    if (bin === void 0) {
      unresolved2.push(name);
      continue;
    }
    tools[(binary ?? primary).key] = { bin: [...bin, ...args] };
  }
  return { tools, unresolved: unresolved2 };
};
var configDrift = (projectRoot, config, unresolved2) => {
  if (config.error !== void 0) return [`.jig config is invalid (${config.error})`];
  const found = unlisted(config, discover(projectRoot));
  if (config.files.length === 0) return found.length === 0 ? [] : [`no .jig/config.jsonc, so nothing runs; found ${found.map((item) => item.name).join(", ")}`];
  return [
    ...found.map((item) => `found ${item.name}, not in config`),
    ...unresolved2.map((name) => `${name} is on in config, its binary is not installed`)
  ];
};
var configDriftLine = (plan) => {
  if (plan.drift.length === 0) return void 0;
  const command = plan.config.files.length > 0 ? "jig init --update" : "jig init";
  return `jig: ${plan.drift.join("; ")}. Run ${command} to settle the project config.`;
};
var buildPlan = (projectRoot, pluginRoot, now = /* @__PURE__ */ new Date()) => {
  const config = loadConfig(projectRoot);
  const { tools, unresolved: unresolved2 } = resolveTools(projectRoot, config);
  return {
    v: PLAN_VERSION,
    inputsHash: planInputsHash(projectRoot, pluginRoot),
    pluginVersion: version,
    builtAt: now.toISOString(),
    config,
    tools,
    unresolved: unresolved2,
    drift: configDrift(projectRoot, config, unresolved2)
  };
};
var readPlan = (projectRoot) => {
  try {
    const value = JSON.parse(readFileSync13(jigPaths(projectRoot).plan, "utf8"));
    return value.v === PLAN_VERSION && typeof value.inputsHash === "string" ? value : void 0;
  } catch {
    return void 0;
  }
};
var writePlan = (projectRoot, plan) => {
  const path2 = jigPaths(projectRoot).plan;
  mkdirSync8(dirname8(path2), { recursive: true });
  writeFileAtomic(path2, `${JSON.stringify(plan, null, 2)}
`);
};
var loadPlan = (projectRoot, pluginRoot) => {
  const cached = readPlan(projectRoot);
  if (cached !== void 0 && cached.inputsHash === planInputsHash(projectRoot, pluginRoot)) return cached;
  const plan = buildPlan(projectRoot, pluginRoot);
  writePlan(projectRoot, plan);
  return plan;
};

// src/atoms/doc-refs.ts
import { existsSync as existsSync7, readdirSync as readdirSync5 } from "node:fs";
import { join as join13, posix as posix3 } from "node:path";

// src/atoms/markdown.ts
import { existsSync as existsSync6, readdirSync as readdirSync4, readFileSync as readFileSync14 } from "node:fs";
import { join as join12 } from "node:path";

// src/core/frontmatter.ts
var FrontmatterError = class extends Error {
  constructor(message, line) {
    super(`line ${line}: ${message}`);
    this.line = line;
    this.name = "FrontmatterError";
  }
  line;
};
var FENCE = "---";
var KEY_LINE = /^([A-Za-z_][\w-]*):(?:\s+(.*))?$/;
var LIST_ITEM = /^\s*-\s+(.*)$/;
var MAP_ENTRY = /^(\s+)([A-Za-z_][\w-]*):(?:\s+(.*))?$/;
var DOUBLE_QUOTE_ESCAPES = { '"': '"', "\\": "\\", "/": "/", n: "\n", t: "	", r: "\r", "0": "\0" };
var fail = (cursor, message) => {
  throw new FrontmatterError(message, cursor.line);
};
var readDoubleQuoted = (cursor) => {
  const { text: text6 } = cursor;
  let value = "";
  let index = cursor.index + 1;
  while (index < text6.length) {
    const char = text6[index] ?? "";
    if (char === '"') {
      cursor.index = index + 1;
      return value;
    }
    if (char !== "\\") {
      value += char;
      index++;
      continue;
    }
    const escape2 = text6[index + 1] ?? "";
    if (escape2 === "u") {
      const hex = text6.slice(index + 2, index + 6);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail(cursor, `invalid escape \\u${hex}`);
      value += String.fromCharCode(Number.parseInt(hex, 16));
      index += 6;
      continue;
    }
    value += DOUBLE_QUOTE_ESCAPES[escape2] ?? fail(cursor, `invalid escape \\${escape2}`);
    index += 2;
  }
  return fail(cursor, "unterminated double-quoted string");
};
var readSingleQuoted = (cursor) => {
  const { text: text6 } = cursor;
  let value = "";
  let index = cursor.index + 1;
  while (index < text6.length) {
    const char = text6[index] ?? "";
    if (char !== "'") {
      value += char;
      index++;
      continue;
    }
    if (text6[index + 1] === "'") {
      value += "'";
      index += 2;
      continue;
    }
    cursor.index = index + 1;
    return value;
  }
  return fail(cursor, "unterminated single-quoted string");
};
var skipSpaces = (cursor) => {
  while (cursor.text[cursor.index] === " " || cursor.text[cursor.index] === "	") cursor.index++;
};
var isRestEmpty = (cursor) => {
  skipSpaces(cursor);
  const rest = cursor.text.slice(cursor.index);
  return rest === "" || rest.startsWith("#");
};
var stripPlainComment = (text6) => {
  const match = /(^|\s)#/.exec(text6);
  return (match ? text6.slice(0, match.index) : text6).trim();
};
var readFlowItem = (cursor) => {
  const char = cursor.text[cursor.index];
  if (char === '"') return readDoubleQuoted(cursor);
  if (char === "'") return readSingleQuoted(cursor);
  const rest = cursor.text.slice(cursor.index);
  const match = /^[^,\]]*/.exec(rest);
  const raw = match?.[0] ?? "";
  cursor.index += raw.length;
  const value = raw.trim();
  if (value === "") fail(cursor, "empty array item");
  return value;
};
var readFlowArray = (cursor) => {
  const items = [];
  cursor.index++;
  skipSpaces(cursor);
  if (cursor.text[cursor.index] === "]") {
    cursor.index++;
    return items;
  }
  while (cursor.index < cursor.text.length) {
    skipSpaces(cursor);
    items.push(readFlowItem(cursor));
    skipSpaces(cursor);
    const separator = cursor.text[cursor.index];
    cursor.index++;
    if (separator === "]") return items;
    if (separator !== ",") fail(cursor, 'expected "," or "]" in array');
  }
  return fail(cursor, "unterminated array");
};
var readInlineValue = (cursor) => {
  const char = cursor.text[cursor.index];
  const isQuoted = char === '"' || char === "'";
  const isArray = char === "[";
  if (!isQuoted && !isArray) return stripPlainComment(cursor.text.slice(cursor.index));
  const value = isArray ? readFlowArray(cursor) : readFlowItem(cursor);
  if (!isRestEmpty(cursor)) fail(cursor, "unexpected text after value");
  return value;
};
var readScalar = (text6, line) => {
  const cursor = { text: text6, index: 0, line };
  const value = readInlineValue(cursor);
  if (Array.isArray(value)) return fail(cursor, "nested arrays are not supported");
  return value;
};
var isSkippable = (line) => line.trim() === "" || line.trimStart().startsWith("#");
var readList = (lines2, from, firstLine5) => {
  const items = [];
  let index = from;
  while (index < lines2.length) {
    const line = lines2[index] ?? "";
    const item = LIST_ITEM.exec(line);
    if (!item && !isSkippable(line)) break;
    index++;
    if (item) items.push(readScalar(item[1] ?? "", firstLine5 + index - 1));
  }
  return { value: items, next: index };
};
var readMap2 = (lines2, from, firstLine5, indent) => {
  const map = {};
  let index = from;
  while (index < lines2.length) {
    const line = lines2[index] ?? "";
    const entry = MAP_ENTRY.exec(line);
    if (!entry && !isSkippable(line)) break;
    index++;
    if (!entry) continue;
    const cursor = { text: line, index: 0, line: firstLine5 + index - 1 };
    const key = entry[2] ?? "";
    const inline = entry[3]?.trim() ?? "";
    if (entry[1] !== indent) fail(cursor, `inconsistent indentation before "${key}"`);
    if (Object.hasOwn(map, key)) fail(cursor, `duplicate key "${key}"`);
    if (inline === "" || inline.startsWith("#")) fail(cursor, `"${key}" needs a string value`);
    map[key] = readScalar(inline, cursor.line);
  }
  return { value: map, next: index };
};
var readBlockValue = (lines2, from, firstLine5) => {
  const first = lines2.slice(from).find((line) => !isSkippable(line)) ?? "";
  if (LIST_ITEM.test(first)) return readList(lines2, from, firstLine5);
  const entry = MAP_ENTRY.exec(first);
  if (entry) return readMap2(lines2, from, firstLine5, entry[1] ?? "");
  return { value: "", next: from };
};
var parseBlock = (lines2, firstLine5) => {
  const data = {};
  let index = 0;
  while (index < lines2.length) {
    const lineNumber = firstLine5 + index;
    const line = lines2[index] ?? "";
    index++;
    if (isSkippable(line)) continue;
    const match = KEY_LINE.exec(line);
    const cursor = { text: line, index: 0, line: lineNumber };
    if (!match) fail(cursor, `expected "key: value", got "${line}"`);
    const key = match?.[1] ?? "";
    const inline = match?.[2]?.trim() ?? "";
    if (Object.hasOwn(data, key)) fail(cursor, `duplicate key "${key}"`);
    const hasInlineValue = inline !== "" && !inline.startsWith("#");
    if (hasInlineValue) {
      data[key] = readInlineValue({ text: inline, index: 0, line: lineNumber });
      continue;
    }
    const block = readBlockValue(lines2, index, firstLine5);
    data[key] = block.value;
    index = block.next;
  }
  return data;
};
var parseFrontmatter = (text6) => {
  const lines2 = text6.replace(/^﻿/, "").replace(/\r\n/g, "\n").split("\n");
  if (lines2[0]?.trimEnd() !== FENCE) return void 0;
  const closing = lines2.findIndex((line, index) => index > 0 && line.trimEnd() === FENCE);
  if (closing === -1) throw new FrontmatterError('missing closing "---"', lines2.length);
  const data = parseBlock(lines2.slice(1, closing), 2);
  return { data, body: lines2.slice(closing + 1).join("\n"), bodyLine: closing + 2 };
};
var NUMBER_LITERAL = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
var INDENTED_KEY = /^([A-Za-z_][\w-]*):(?:\s+(.*))?$/;
var indentOf = (line) => {
  let count = 0;
  while (line[count] === " ") count++;
  return count;
};
var coercePlainScalar = (raw) => {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null" || raw === "~") return null;
  if (NUMBER_LITERAL.test(raw)) return Number(raw);
  return raw;
};
var readStructuredFlowValue = (cursor) => {
  skipSpaces(cursor);
  const char = cursor.text[cursor.index];
  if (char === '"') return readDoubleQuoted(cursor);
  if (char === "'") return readSingleQuoted(cursor);
  if (char === "[") return readStructuredFlowArray(cursor);
  if (char === "{") return readStructuredFlowObject(cursor);
  const rest = cursor.text.slice(cursor.index);
  const match = /^[^,\]}]*/.exec(rest);
  const raw = match?.[0] ?? "";
  cursor.index += raw.length;
  const value = raw.trim();
  if (value === "") fail(cursor, "empty flow value");
  return coercePlainScalar(value);
};
var readStructuredFlowArray = (cursor) => {
  const items = [];
  cursor.index++;
  skipSpaces(cursor);
  if (cursor.text[cursor.index] === "]") {
    cursor.index++;
    return items;
  }
  while (cursor.index < cursor.text.length) {
    items.push(readStructuredFlowValue(cursor));
    skipSpaces(cursor);
    const separator = cursor.text[cursor.index];
    cursor.index++;
    if (separator === "]") return items;
    if (separator !== ",") fail(cursor, 'expected "," or "]" in array');
  }
  return fail(cursor, "unterminated array");
};
var readStructuredFlowObject = (cursor) => {
  const obj = {};
  cursor.index++;
  skipSpaces(cursor);
  if (cursor.text[cursor.index] === "}") {
    cursor.index++;
    return obj;
  }
  while (cursor.index < cursor.text.length) {
    skipSpaces(cursor);
    const char = cursor.text[cursor.index];
    let key;
    if (char === '"') key = readDoubleQuoted(cursor);
    else if (char === "'") key = readSingleQuoted(cursor);
    else {
      const rest = cursor.text.slice(cursor.index);
      const match = /^[^:,}\s]+/.exec(rest);
      key = match?.[0] ?? "";
      cursor.index += key.length;
    }
    if (key === "") fail(cursor, "expected object key");
    skipSpaces(cursor);
    if (cursor.text[cursor.index] !== ":") fail(cursor, `expected ":" after "${key}"`);
    cursor.index++;
    if (Object.hasOwn(obj, key)) fail(cursor, `duplicate key "${key}"`);
    obj[key] = readStructuredFlowValue(cursor);
    skipSpaces(cursor);
    const separator = cursor.text[cursor.index];
    cursor.index++;
    if (separator === "}") return obj;
    if (separator !== ",") fail(cursor, 'expected "," or "}" in object');
  }
  return fail(cursor, "unterminated object");
};
var readStructuredInline = (text6, line) => {
  const cursor = { text: text6, index: 0, line };
  const char = cursor.text[0];
  if (char === '"' || char === "'" || char === "[" || char === "{") {
    const value = readStructuredFlowValue(cursor);
    if (!isRestEmpty(cursor)) fail(cursor, "unexpected text after value");
    return value;
  }
  return coercePlainScalar(stripPlainComment(text6));
};
var nextContentIndex = (lines2, from) => {
  let index = from;
  while (index < lines2.length && isSkippable(lines2[index] ?? "")) index++;
  return index;
};
var isDashLine = (trimmed) => trimmed === "-" || trimmed.startsWith("- ");
var parseStructuredList = (lines2, from, firstLine5, listIndent) => {
  const items = [];
  let index = from;
  while (index < lines2.length) {
    const next = nextContentIndex(lines2, index);
    if (next >= lines2.length) {
      index = next;
      break;
    }
    const line = lines2[next] ?? "";
    const ind = indentOf(line);
    const trimmed = line.slice(ind);
    if (ind !== listIndent || !isDashLine(trimmed)) break;
    const lineNumber = firstLine5 + next;
    const afterDash = line.slice(listIndent + 1);
    const trimmedAfter = afterDash.trim();
    index = next + 1;
    if (trimmedAfter === "" || trimmedAfter.startsWith("#")) {
      const childIdx = nextContentIndex(lines2, index);
      if (childIdx < lines2.length && indentOf(lines2[childIdx] ?? "") > listIndent) {
        const child = parseStructuredValue(lines2, childIdx, firstLine5, indentOf(lines2[childIdx] ?? ""));
        items.push(child.value);
        index = child.next;
      } else {
        items.push(null);
      }
      continue;
    }
    const leadingSpaces = afterDash.length - afterDash.trimStart().length;
    const entryText = afterDash.slice(leadingSpaces);
    const entryMatch = INDENTED_KEY.exec(entryText);
    if (entryMatch) {
      const entryIndent = listIndent + 1 + leadingSpaces;
      const obj = {};
      const key = entryMatch[1] ?? "";
      const inline = entryMatch[2]?.trim() ?? "";
      if (inline !== "" && !inline.startsWith("#")) {
        obj[key] = readStructuredInline(inline, lineNumber);
      } else {
        const childIdx = nextContentIndex(lines2, index);
        if (childIdx < lines2.length && indentOf(lines2[childIdx] ?? "") > entryIndent) {
          const child = parseStructuredValue(lines2, childIdx, firstLine5, indentOf(lines2[childIdx] ?? ""));
          obj[key] = child.value;
          index = child.next;
        } else {
          obj[key] = "";
        }
      }
      const rest = parseStructuredMap(lines2, index, firstLine5, entryIndent, obj);
      items.push(rest.value);
      index = rest.next;
      continue;
    }
    items.push(readStructuredInline(entryText.trim(), lineNumber));
  }
  return { value: items, next: index };
};
var parseStructuredMap = (lines2, from, firstLine5, mapIndent, seed = {}) => {
  const data = seed;
  let index = from;
  while (index < lines2.length) {
    const next = nextContentIndex(lines2, index);
    if (next >= lines2.length) {
      index = next;
      break;
    }
    const line = lines2[next] ?? "";
    const ind = indentOf(line);
    if (ind < mapIndent) break;
    const lineNumber = firstLine5 + next;
    const cursor = { text: line, index: 0, line: lineNumber };
    if (ind > mapIndent) fail(cursor, `unexpected indentation before "${line.trim()}"`);
    const trimmed = line.slice(ind);
    if (isDashLine(trimmed)) break;
    const match = INDENTED_KEY.exec(trimmed);
    if (!match) return fail(cursor, `expected "key: value", got "${line}"`);
    const key = match[1] ?? "";
    const inline = match[2]?.trim() ?? "";
    if (Object.hasOwn(data, key)) fail(cursor, `duplicate key "${key}"`);
    index = next + 1;
    if (inline !== "" && !inline.startsWith("#")) {
      data[key] = readStructuredInline(inline, lineNumber);
      continue;
    }
    const childIdx = nextContentIndex(lines2, index);
    if (childIdx < lines2.length) {
      const childLine = lines2[childIdx] ?? "";
      const childIndent = indentOf(childLine);
      if (childIndent > mapIndent || childIndent === mapIndent && isDashLine(childLine.slice(childIndent))) {
        const child = parseStructuredValue(lines2, childIdx, firstLine5, childIndent);
        data[key] = child.value;
        index = child.next;
        continue;
      }
    }
    data[key] = "";
  }
  return { value: data, next: index };
};
var parseStructuredValue = (lines2, from, firstLine5, indent) => {
  const line = lines2[from] ?? "";
  const trimmed = line.slice(indent);
  if (isDashLine(trimmed)) return parseStructuredList(lines2, from, firstLine5, indent);
  return parseStructuredMap(lines2, from, firstLine5, indent);
};
var parseStructuredFrontmatter = (text6) => {
  const lines2 = text6.replace(/^﻿/, "").replace(/\r\n/g, "\n").split("\n");
  if (lines2[0]?.trimEnd() !== FENCE) return void 0;
  const closing = lines2.findIndex((line, index) => index > 0 && line.trimEnd() === FENCE);
  if (closing === -1) throw new FrontmatterError('missing closing "---"', lines2.length);
  const block = lines2.slice(1, closing);
  const start = nextContentIndex(block, 0);
  const data = start >= block.length ? {} : parseStructuredMap(block, start, 2, indentOf(block[start] ?? "")).value;
  return { data, body: lines2.slice(closing + 1).join("\n"), bodyLine: closing + 2 };
};

// src/atoms/markdown.ts
var FLOWS_DIR = "skills/jig/flows";
var flowNames = (pluginRoot) => {
  const dir2 = join12(pluginRoot, FLOWS_DIR);
  return listMarkdown(dir2).flatMap((file) => {
    const name = file.slice(0, -".md".length);
    return [name, ...listMarkdown(join12(dir2, name)).map((variant) => `${name}/${variant.slice(0, -".md".length)}`)];
  });
};
var listMarkdown = (dir2) => {
  try {
    return readdirSync4(dir2).filter((name) => name.endsWith(".md")).sort();
  } catch {
    return [];
  }
};
var listSkillFolders = (pluginRoot) => {
  try {
    return readdirSync4(join12(pluginRoot, "skills")).filter((name) => existsSync6(join12(pluginRoot, "skills", name, "SKILL.md"))).sort();
  } catch {
    return [];
  }
};
var readText2 = (path2) => {
  try {
    return readFileSync14(path2, "utf8");
  } catch {
    return "";
  }
};
var parseMarkdownFile = (text6) => {
  try {
    return parseFrontmatter(text6) ?? "frontmatter is missing";
  } catch (error) {
    if (error instanceof FrontmatterError) return `frontmatter is invalid (${error.message})`;
    throw error;
  }
};

// src/atoms/doc-refs.ts
var SHARED_FLOW = "mr";
var SLASH = /(?<=^|[\s`(|"'>])\/(jig(?:[:-][a-z0-9-]+)*)(?![\w/.-])/gm;
var LINK = /\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g;
var BACKTICKED_PATH = /`((?:skills|references|scripts|agents)\/[^`\s]+)/g;
var SKILL_RELATIVE = /^(?:references|scripts|agents)\//;
var PLACEHOLDER = /[<>*{}[\]]/;
var URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
var FLOW_ROW = /^\| \[[^\]]+\]\((?:\.\/)?skills\/jig\/flows\/((?:[\w-]+\/)?[\w-]+)\.md\)/gm;
var listNested = (pluginRoot, dir2) => {
  try {
    return readdirSync5(join13(pluginRoot, dir2), { recursive: true, encoding: "utf8" }).filter((path2) => path2.endsWith(".md")).map((path2) => `${dir2}/${toSlash(path2)}`);
  } catch {
    return [];
  }
};
var exists = (pluginRoot, path2) => existsSync7(join13(pluginRoot, path2));
var lineAt = (text6, index) => text6.slice(0, index).split("\n").length;
var skillOf = (command) => {
  const [plugin, skill] = command.split(":");
  return skill ?? plugin ?? "";
};
var skillRoot = (file) => /^skills\/[^/]+/.exec(file)?.[0];
var checkSlashCommands = ({ file, text: text6 }, skills) => [...text6.matchAll(SLASH)].filter((match) => !skills.has(skillOf(match[1] ?? ""))).map((match) => `${file}:${lineAt(text6, match.index)}: /${match[1]} names no skill in skills/`);
var checkLinks = ({ file, text: text6 }, pluginRoot) => [...text6.matchAll(LINK)].flatMap((match) => {
  const target = (match[1] ?? "").split("#")[0] ?? "";
  if (target === "" || URL_SCHEME.test(target)) return [];
  const path2 = posix3.normalize(posix3.join(posix3.dirname(file), decodeURI(target)));
  return exists(pluginRoot, path2) ? [] : [`${file}:${lineAt(text6, match.index)}: link ${target} points at no file`];
});
var checkBacktickedPaths = ({ file, text: text6 }, pluginRoot) => [...text6.matchAll(BACKTICKED_PATH)].flatMap((match) => {
  const path2 = match[1] ?? "";
  if (PLACEHOLDER.test(path2)) return [];
  const root = SKILL_RELATIVE.test(path2) ? skillRoot(file) : "";
  if (root === void 0) return [];
  const resolved = root === "" ? path2 : `${root}/${path2}`;
  return exists(pluginRoot, resolved) || exists(pluginRoot, path2) ? [] : [`${file}:${lineAt(text6, match.index)}: \`${path2}\` points at no file`];
});
var checkFlowTable = ({ file, text: text6 }, pluginRoot) => {
  const rows2 = file === "README.md" ? [...text6.matchAll(FLOW_ROW)] : [];
  const [first] = rows2;
  if (first === void 0) return [];
  const listed2 = new Set(rows2.map((row) => row[1] ?? ""));
  const line = lineAt(text6, first.index);
  return flowNames(pluginRoot).filter((name) => name !== SHARED_FLOW && !listed2.has(name)).map((name) => `${file}:${line}: flow ${name} is missing from the flow table`);
};
var validateDocRefs = (pluginRoot) => {
  const skills = new Set(listSkillFolders(pluginRoot));
  const readme = exists(pluginRoot, "README.md") ? ["README.md"] : [];
  const files = [...readme, ...listNested(pluginRoot, "docs"), ...listNested(pluginRoot, "skills")].sort();
  return files.flatMap((file) => {
    const doc = { file, text: readText2(join13(pluginRoot, file)).replace(/\r\n/g, "\n") };
    return [
      ...checkSlashCommands(doc, skills),
      ...checkLinks(doc, pluginRoot),
      ...checkBacktickedPaths(doc, pluginRoot),
      ...checkFlowTable(doc, pluginRoot)
    ];
  });
};

// src/atoms/skill-docs.ts
import { existsSync as existsSync9, readdirSync as readdirSync6 } from "node:fs";
import { basename as basename2, join as join16 } from "node:path";

// src/core/json-schema.ts
import { readFileSync as readFileSync15 } from "node:fs";
import { dirname as dirname9, join as join14 } from "node:path";
var SUPPORTED_KEYWORDS = [
  "$schema",
  "$id",
  "$ref",
  "$defs",
  "title",
  "description",
  "type",
  "enum",
  "const",
  "required",
  "properties",
  "patternProperties",
  "additionalProperties",
  "items",
  "minItems",
  "maxItems",
  "minLength",
  "minimum",
  "maximum",
  "allOf",
  "if",
  "then"
];
var SCHEMA_MAPS = /* @__PURE__ */ new Set(["properties", "patternProperties", "$defs"]);
var SCHEMA_LISTS = /* @__PURE__ */ new Set(["allOf"]);
var SCHEMA_VALUES = /* @__PURE__ */ new Set(["items", "if", "then"]);
var unsupportedKeywords = (schema, path2 = "#") => {
  if (!isObject(schema)) return [];
  return Object.entries(schema).flatMap(([key, value]) => {
    const at2 = `${path2}/${key}`;
    if (!SUPPORTED_KEYWORDS.includes(key)) return [at2];
    if (key === "additionalProperties" && value !== false) return [at2];
    if (SCHEMA_MAPS.has(key) && isObject(value)) return Object.entries(value).flatMap(([name, sub]) => unsupportedKeywords(sub, `${at2}/${name}`));
    if (SCHEMA_LISTS.has(key) && Array.isArray(value)) return value.flatMap((sub, index) => unsupportedKeywords(sub, `${at2}/${index}`));
    if (SCHEMA_VALUES.has(key)) return unsupportedKeywords(value, at2);
    return [];
  });
};
var typeMatches = (type, value) => {
  switch (type) {
    case "object":
      return isObject(value);
    case "array":
      return Array.isArray(value);
    case "integer":
      return Number.isInteger(value);
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "null":
      return value === null;
    default:
      return typeof value === type;
  }
};
var SchemaChecker = class {
  files = /* @__PURE__ */ new Map();
  load(file) {
    const cached = this.files.get(file);
    if (cached !== void 0) return cached;
    const parsed = JSON.parse(readFileSync15(file, "utf8"));
    if (!isObject(parsed)) throw new Error(`${file} is not a JSON Schema object`);
    this.files.set(file, parsed);
    return parsed;
  }
  resolve(ref, from) {
    const [target = "", pointer = ""] = ref.split("#");
    const file = target === "" ? from : join14(dirname9(from), target);
    let schema = this.load(file);
    for (const part of pointer.split("/").filter((segment) => segment !== "")) {
      schema = isObject(schema) ? schema[part] : void 0;
    }
    if (!isObject(schema)) throw new Error(`${ref} in ${from} names no schema`);
    return { schema, file };
  }
  violations(file, value) {
    const errors = [];
    this.walk({ schema: this.load(file), file }, value, "$", errors);
    return errors;
  }
  matches(at2, value) {
    const errors = [];
    this.walk(at2, value, "$", errors);
    return errors.length === 0;
  }
  walk({ schema, file }, value, path2, errors) {
    if (typeof schema["$ref"] === "string") this.walk(this.resolve(schema["$ref"], file), value, path2, errors);
    if (Array.isArray(schema["allOf"])) {
      for (const sub of schema["allOf"]) if (isObject(sub)) this.walk({ schema: sub, file }, value, path2, errors);
    }
    if (isObject(schema["if"]) && isObject(schema["then"]) && this.matches({ schema: schema["if"], file }, value)) {
      this.walk({ schema: schema["then"], file }, value, path2, errors);
    }
    if (typeof schema["type"] === "string" && !typeMatches(schema["type"], value)) {
      errors.push(`${path2}: expected ${schema["type"]}`);
      return;
    }
    if ("const" in schema && value !== schema["const"]) errors.push(`${path2}: expected ${JSON.stringify(schema["const"])}`);
    if (Array.isArray(schema["enum"]) && !schema["enum"].includes(value)) {
      errors.push(`${path2}: expected one of ${schema["enum"].map((option2) => JSON.stringify(option2)).join(", ")}`);
    }
    if (typeof value === "string" && typeof schema["minLength"] === "number" && value.length < schema["minLength"]) {
      errors.push(`${path2}: expected at least ${schema["minLength"]} characters`);
    }
    if (typeof value === "number" && typeof schema["minimum"] === "number" && value < schema["minimum"]) {
      errors.push(`${path2}: expected at least ${schema["minimum"]}`);
    }
    if (typeof value === "number" && typeof schema["maximum"] === "number" && value > schema["maximum"]) {
      errors.push(`${path2}: expected at most ${schema["maximum"]}`);
    }
    if (Array.isArray(value)) this.walkArray({ schema, file }, value, path2, errors);
    if (isObject(value)) this.walkObject({ schema, file }, value, path2, errors);
  }
  walkArray({ schema, file }, value, path2, errors) {
    if (typeof schema["minItems"] === "number" && value.length < schema["minItems"]) errors.push(`${path2}: expected at least ${schema["minItems"]} items`);
    if (typeof schema["maxItems"] === "number" && value.length > schema["maxItems"]) errors.push(`${path2}: expected at most ${schema["maxItems"]} items`);
    const items = schema["items"];
    if (isObject(items)) value.forEach((item, index) => this.walk({ schema: items, file }, item, childPath(path2, index), errors));
  }
  walkObject({ schema, file }, value, path2, errors) {
    const properties = isObject(schema["properties"]) ? schema["properties"] : {};
    const patterns = isObject(schema["patternProperties"]) ? Object.entries(schema["patternProperties"]).filter((entry) => isObject(entry[1])).map(([pattern, sub]) => [new RegExp(pattern), sub]) : [];
    if (Array.isArray(schema["required"])) {
      for (const key of schema["required"]) if (typeof key === "string" && !(key in value)) errors.push(`${childPath(path2, key)}: missing`);
    }
    for (const [key, sub] of Object.entries(properties)) {
      if (key in value && isObject(sub)) this.walk({ schema: sub, file }, value[key], childPath(path2, key), errors);
    }
    for (const key of Object.keys(value)) {
      let matchedPattern = false;
      for (const [regex, sub] of patterns) {
        if (regex.test(key)) {
          matchedPattern = true;
          this.walk({ schema: sub, file }, value[key], childPath(path2, key), errors);
        }
      }
      if (schema["additionalProperties"] === false && !(key in properties) && !matchedPattern) {
        errors.push(`${childPath(path2, key)}: unknown key`);
      }
    }
  }
};

// src/hook/agent-report.ts
import { existsSync as existsSync8, readFileSync as readFileSync16 } from "node:fs";
import { join as join15 } from "node:path";
var REPORT_STATUSES = ["done", "issues", "blocked", "question"];
var STATUS_LINE = new RegExp(`^STATUS: (${REPORT_STATUSES.join("|")})\\b`);
var JSON_BLOCK = /```json[^\S\r\n]*\r?\n([\s\S]*?)\r?\n[^\S\r\n]*```/g;
var JIG_AGENT = /^jig:/;
var ROLE_PREFIX = /^jig[:-]/;
var ROLE_ENV = "JIG_ROLE";
var REPORTS_DIR = join15("schema", "reports");
var COMMON_SCHEMA = "report.schema.json";
var roleOf = (agentType) => agentType.trim().replace(ROLE_PREFIX, "");
var reportSchemaFile = (pluginRoot, role) => {
  const own = join15(pluginRoot, REPORTS_DIR, `${role}.schema.json`);
  return /^[\w-]+$/.test(role) && existsSync8(own) ? own : join15(pluginRoot, REPORTS_DIR, COMMON_SCHEMA);
};
var HANDBACK_TOOL = "SubagentHandback";
var handbackOf = (line) => {
  if (!line.includes(HANDBACK_TOOL)) return void 0;
  try {
    const content = JSON.parse(line).message?.content;
    if (!Array.isArray(content)) return void 0;
    const call = content.findLast((part) => part.type === "tool_use" && part.name === HANDBACK_TOOL);
    return typeof call?.input?.message === "string" ? call.input.message : void 0;
  } catch {
    return void 0;
  }
};
var handbackReportIn = (transcriptPath) => {
  if (transcriptPath === void 0) return void 0;
  let text6;
  try {
    text6 = readFileSync16(transcriptPath, "utf8");
  } catch {
    return void 0;
  }
  return text6.split("\n").map(handbackOf).findLast((message) => message !== void 0);
};
var reportBlockOf = (report) => [...report.matchAll(JSON_BLOCK)].at(-1)?.[1];
var reportProblems = (report, schemaFile) => {
  const head = report.split(/\r?\n/).find((line) => line.trim() !== "")?.trim() ?? "";
  const status = STATUS_LINE.exec(head)?.[1];
  const problems = status === void 0 ? [`the first line is not \`STATUS: ${REPORT_STATUSES.join("|")}\``] : [];
  const block = reportBlockOf(report);
  if (block === void 0) return [...problems, "no ```json block ends the report"];
  let data;
  try {
    data = JSON.parse(block);
  } catch (error) {
    return [...problems, `the json block does not parse: ${error.message}`];
  }
  problems.push(...new SchemaChecker().violations(schemaFile, data));
  const blockStatus = data?.status;
  if (status !== void 0 && typeof blockStatus === "string" && blockStatus !== status) {
    problems.push(`$.status: "${blockStatus}" differs from the STATUS line "${status}"`);
  }
  return problems;
};
var roleReportContract = (role, schemaFile) => `jig: this session runs role ${role}. Your last message is the report: first line \`STATUS: ${REPORT_STATUSES.join("|")}\`, the role's output, then one \`\`\`json block that matches ${schemaFile.replace(/\\/g, "/")}: \`status\` (as STATUS), \`summary\`, \`evidence\` (strings: a command and its output), \`notChecked\` (strings), \`decisions\` (objects: \`decision\`, \`why\`, \`reversible\`, \`by\` agent|human|rule), \`questions\` (objects: \`question\`, \`options\`, \`recommendation\`, \`why\`), then the role's own fields. The Stop hook sends a report that does not match back once.`;
var reportBlock = (problems, schemaFile) => `jig/report: ${problems.join("; ")}. Send the report again: first line \`STATUS: ${REPORT_STATUSES.join("|")}\`, the role's output, then one \`\`\`json block that matches ${schemaFile.replace(/\\/g, "/")} (status, summary, evidence, notChecked, decisions, questions and the role's own fields).`;

// src/atoms/skill-docs.ts
var FLOWS_DIR2 = "skills/jig/flows";
var AGENTS_DIR = "agents";
var AGENT_KEYS = /* @__PURE__ */ new Set(["name", "description", "model", "effort", "maxTurns", "tools", "disallowedTools", "skills"]);
var AGENT_MODELS = ["opus", "sonnet", "haiku", "fable", "inherit"];
var AGENT_EFFORTS = ["low", "medium", "high", "xhigh", "max"];
var AGENT_MENTION = /\bagents? `jig:([a-z0-9-]+)`/g;
var MAX_DESCRIPTION_LENGTH = 200;
var SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var MAX_SKILL_NAME_LENGTH = 64;
var ROLE_MENTION = /\b[Rr]oles? `[^`]+`(?:(?:, |,? and |,? or )`[^`]+`)*/g;
var BACKTICKED = /`([^`]+)`/g;
var FLOW_MENTION = /\bflows\/((?:[a-z0-9-]+\/)?[A-Za-z0-9_-]+)\.md/g;
var lineAt2 = (text6, index) => text6.slice(0, index).split("\n").length;
var findMentions = (file, text6) => {
  const roles = [...text6.matchAll(ROLE_MENTION)].flatMap(
    (match) => [...match[0].matchAll(BACKTICKED)].map((name) => ({ name: name[1] ?? "", file, line: lineAt2(text6, match.index) }))
  );
  const flows = [...text6.matchAll(FLOW_MENTION)].map((match) => ({ name: match[1] ?? "", file, line: lineAt2(text6, match.index) }));
  const agents = [...text6.matchAll(AGENT_MENTION)].map((match) => ({ name: match[1] ?? "", file, line: lineAt2(text6, match.index) }));
  return { roles, flows, agents };
};
var SKILL_MENTION = /\bskills? `jig:([a-z0-9-]+)`/g;
var SKILLS_LINE = /^Skills: (.+)$/gm;
var SKILLS_HEADER = /^\*\*Class:\*\*[^\n]*?\*\*Skills?:\*\*([^\n]*)/gm;
var PRELOADED = /^skills: \[([^\]]*)\]$/gm;
var skillMentions = (text6) => {
  const at2 = (name, index) => ({ name, file: "", line: lineAt2(text6, index) });
  return [
    ...[...text6.matchAll(SKILL_MENTION)].map((match) => at2(match[1] ?? "", match.index)),
    ...[...text6.matchAll(SKILLS_LINE)].flatMap((match) => (match[1] ?? "").split(",").map((item) => at2(item.trim().split(" ")[0]?.replace(/\.$/, "") ?? "", match.index))),
    ...[...text6.matchAll(SKILLS_HEADER)].flatMap((match) => [...(match[1] ?? "").matchAll(/`([a-z0-9-]+)`/g)].map((name) => at2(name[1] ?? "", match.index))),
    ...[...text6.matchAll(PRELOADED)].flatMap((match) => (match[1] ?? "").split(",").map((item) => at2(item.trim().replace(/^jig:/, ""), match.index)))
  ];
};
var listSkillMarkdown = (pluginRoot) => {
  try {
    return readdirSync6(join16(pluginRoot, "skills"), { recursive: true, encoding: "utf8" }).filter((path2) => path2.endsWith(".md")).map((path2) => `skills/${toSlash(path2)}`).sort();
  } catch {
    return [];
  }
};
var RUNNER_DOC = "docs/factory.md";
var runnerDocs = (pluginRoot) => existsSync9(join16(pluginRoot, RUNNER_DOC)) ? [RUNNER_DOC] : [];
var checkDescription = (description) => {
  if (typeof description !== "string" || description.trim() === "") return ["description is missing"];
  if (/[\r\n]/.test(description)) return ["description must be one line"];
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return [`description is longer than ${MAX_DESCRIPTION_LENGTH} characters (${description.length})`];
  }
  return [];
};
var checkName = (name, expected, source2 = "file name") => {
  if (name === expected) return [];
  return typeof name === "string" && name !== "" ? [`name "${name}" does not match ${source2} "${expected}"`] : ["name is missing"];
};
var checkFlow = (pluginRoot, path2) => {
  const parsed = parseMarkdownFile(readText2(join16(pluginRoot, path2)));
  if (typeof parsed === "string") return [parsed];
  return [...checkName(parsed.data["name"], basename2(path2, ".md")), ...checkDescription(parsed.data["description"])];
};
var checkAgent = (pluginRoot, name) => {
  const parsed = parseMarkdownFile(readText2(join16(pluginRoot, AGENTS_DIR, `${name}.md`)));
  if (typeof parsed === "string") return [parsed];
  const { data } = parsed;
  const unknownKeys = Object.keys(data).filter((key) => !AGENT_KEYS.has(key));
  const choices = [
    ["model", AGENT_MODELS],
    ["effort", AGENT_EFFORTS]
  ];
  return [
    ...unknownKeys.map((key) => `unknown frontmatter key "${key}"`),
    ...checkName(data["name"], name),
    ...checkDescription(data["description"]),
    ...choices.filter(([key, allowed]) => !allowed.includes(String(data[key] ?? ""))).map(([key, allowed]) => `${key} must be one of ${allowed.join(", ")}`)
  ];
};
var checkSkill = (pluginRoot, folder) => {
  const parsed = parseMarkdownFile(readText2(join16(pluginRoot, "skills", folder, "SKILL.md")));
  const problems = typeof parsed === "string" ? [parsed] : checkName(parsed.data["name"], folder, "folder name");
  if (!SKILL_NAME.test(folder) || folder.length > MAX_SKILL_NAME_LENGTH) {
    problems.push(`folder name is not lowercase words joined by hyphens, at most ${MAX_SKILL_NAME_LENGTH} characters`);
  }
  return problems.map((problem) => `skills/${folder}/SKILL.md: ${problem}`);
};
var SCHEMA_SUFFIX = ".schema.json";
var reportSchemaErrors = (pluginRoot, agents) => {
  const dir2 = join16(pluginRoot, REPORTS_DIR);
  const files = existsSync9(dir2) ? readdirSync6(dir2).filter((file) => file.endsWith(SCHEMA_SUFFIX)) : [];
  const roles = new Set(files.map((file) => file.slice(0, -SCHEMA_SUFFIX.length)));
  const shown = toSlash(REPORTS_DIR);
  return [
    ...[...agents].filter((name) => !roles.has(name)).map((name) => `${AGENTS_DIR}/${name}.md: no report schema ${shown}/${name}${SCHEMA_SUFFIX}`),
    ...[...roles].filter((role) => role !== "report" && !agents.has(role)).map((role) => `${shown}/${role}${SCHEMA_SUFFIX}: no agent ${AGENTS_DIR}/${role}.md`),
    ...files.flatMap(
      (file) => unsupportedKeywords(JSON.parse(readText2(join16(dir2, file)))).map((at2) => `${shown}/${file}: ${at2} is outside the JSON Schema subset jig checks`)
    )
  ];
};
var validateSkillDocs = (pluginRoot) => {
  const flows = new Set(flowNames(pluginRoot));
  const mentions = [...listSkillMarkdown(pluginRoot), ...runnerDocs(pluginRoot)].map((file) => findMentions(file, readText2(join16(pluginRoot, file)).replace(/\r\n/g, "\n")));
  const flowErrors = [...flows].flatMap((name) => {
    const path2 = `${FLOWS_DIR2}/${name}.md`;
    return checkFlow(pluginRoot, path2).map((problem) => `${path2}: ${problem}`);
  });
  const mentionErrors = [
    ...mentions.flatMap((found) => found.roles).map((mention) => `${mention.file}:${mention.line}: role \`${mention.name}\`: roles are agents now, name it agent \`jig:${mention.name}\` with a file in ${AGENTS_DIR}/`),
    ...mentions.flatMap((found) => found.flows).filter((mention) => !flows.has(mention.name)).map((mention) => `${mention.file}:${mention.line}: flows/${mention.name}.md does not exist in ${FLOWS_DIR2}/`)
  ];
  const agents = listMarkdown(join16(pluginRoot, AGENTS_DIR)).map((name) => basename2(name, ".md"));
  const agentNames = new Set(agents);
  const agentMentions = mentions.flatMap((found) => found.agents);
  const spawned = new Set(agentMentions.map((mention) => mention.name));
  const agentErrors = [
    ...agents.flatMap(
      (name) => [...checkAgent(pluginRoot, name), ...spawned.has(name) ? [] : [`agent is never spawned: name it as agent \`jig:${name}\` in a flow or skill, or delete it`]].map(
        (problem) => `${AGENTS_DIR}/${name}.md: ${problem}`
      )
    ),
    ...agentMentions.filter((mention) => !agentNames.has(mention.name)).map((mention) => `${mention.file}:${mention.line}: agent \`jig:${mention.name}\` does not exist in ${AGENTS_DIR}/`)
  ];
  agentErrors.push(...reportSchemaErrors(pluginRoot, agentNames));
  const skillFolders = listSkillFolders(pluginRoot);
  const skillErrors = skillFolders.flatMap((folder) => checkSkill(pluginRoot, folder));
  const known = new Set(skillFolders);
  const skillMentionErrors = [...listSkillMarkdown(pluginRoot), ...agents.map((name) => `${AGENTS_DIR}/${name}.md`)].flatMap(
    (file) => skillMentions(readText2(join16(pluginRoot, file)).replace(/\r\n/g, "\n")).filter((mention) => !known.has(mention.name)).map((mention) => `${file}:${mention.line}: skill \`${mention.name}\` does not exist in skills/`)
  );
  return [...skillErrors, ...agentErrors, ...flowErrors, ...mentionErrors, ...skillMentionErrors];
};

// src/atoms/build.ts
var runBuild = (args) => {
  const unknown = args.find((arg) => arg !== "--check");
  if (unknown !== void 0) {
    process.stderr.write(`jig: unknown argument ${unknown}, expected --check
`);
    return 2;
  }
  const pluginRoot = resolvePluginRoot();
  const errors = [...validateSkillDocs(pluginRoot), ...validateDocRefs(pluginRoot)];
  if (errors.length > 0) {
    process.stdout.write(`${errors.join("\n")}
`);
    return 1;
  }
  if (!args.includes("--check")) {
    const projectRoot = resolveProjectRoot(process.cwd());
    ensureJigDir(projectRoot);
    writePlan(projectRoot, buildPlan(projectRoot, pluginRoot));
  }
  process.stdout.write("ok\n");
  return 0;
};

// src/context/command.ts
import { resolve as resolve8 } from "node:path";

// src/context/chain.ts
import { lstatSync, readdirSync as readdirSync7, readFileSync as readFileSync17, statSync as statSync6 } from "node:fs";
import { dirname as dirname10, isAbsolute as isAbsolute3, join as join17, relative as relative5, resolve as resolve7 } from "node:path";
var RULE_FILES = ["AGENTS.md", "CLAUDE.md", "CLAUDE.local.md"];
var GLOSSARY = /glossary/i;
var GLOSSARY_MAP = /map/i;
var IMPORT = /(?:^|\s)@([^\s`'"()<>]+\.md)\b/g;
var MAX_IMPORT_DEPTH = 5;
var entriesOf = (dir2) => {
  try {
    return readdirSync7(dir2);
  } catch {
    return [];
  }
};
var hasFile = (dir2, name) => entriesOf(dir2).includes(name);
var isDirectory = (path2) => statSync6(path2, { throwIfNoEntry: false })?.isDirectory() === true;
var repoRootOf = (dir2) => {
  for (let current = resolve7(dir2); ; current = dirname10(current)) {
    if (lstatSync(join17(current, ".git"), { throwIfNoEntry: false }) !== void 0) return current;
    if (dirname10(current) === current) return void 0;
  }
};
var dirsFromRoot = (root, dir2) => {
  const rel = relative5(root, dir2);
  if (rel.startsWith("..") || isAbsolute3(rel)) return [root];
  const parts = rel === "" ? [] : rel.split(/[\\/]/);
  return [root, ...parts.map((_, index) => join17(root, ...parts.slice(0, index + 1)))];
};
var readText3 = (path2) => {
  try {
    return readFileSync17(path2, "utf8");
  } catch {
    return "";
  }
};
var homeDir = () => process.env["HOME"] ?? process.env["USERPROFILE"] ?? "";
var importsOf = (file) => [...readText3(file).matchAll(IMPORT)].map((match) => match[1] ?? "").map((ref) => ref.startsWith("~/") ? join17(homeDir(), ref.slice(2)) : resolve7(dirname10(file), ref)).filter((path2) => statSync6(path2, { throwIfNoEntry: false })?.isFile() === true);
var pathKey2 = (path2) => {
  const slash = toSlash(resolve7(path2));
  return process.platform === "win32" ? slash.toLowerCase() : slash;
};
var withImports = (file, out, seen, depth) => {
  const key = pathKey2(file);
  if (seen.has(key)) return;
  seen.add(key);
  out.push(file);
  if (depth >= MAX_IMPORT_DEPTH) return;
  for (const imported of importsOf(file)) withImports(imported, out, seen, depth + 1);
};
var expandImports = (files) => {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const file of files) withImports(file, out, seen, 0);
  return out;
};
var glossaryIn = (dir2) => {
  const name = entriesOf(dir2).filter((entry) => entry.toLowerCase().endsWith(".md") && GLOSSARY.test(entry) && !GLOSSARY_MAP.test(entry)).sort()[0];
  return name === void 0 ? void 0 : join17(dir2, name);
};
var nearestGlossary = (dirs) => {
  for (const dir2 of [...dirs].reverse()) {
    const path2 = glossaryIn(dir2);
    if (path2 !== void 0) return { scope: dir2, path: path2 };
  }
  return void 0;
};
var chainFor = (target, names = RULE_FILES) => {
  const absolute = resolve7(target);
  const dir2 = isDirectory(absolute) ? absolute : dirname10(absolute);
  const repoRoot = repoRootOf(dir2);
  if (repoRoot === void 0) return void 0;
  const dirs = dirsFromRoot(repoRoot, dir2);
  const rules = [];
  const seen = /* @__PURE__ */ new Set();
  for (const current of dirs) {
    const entries = entriesOf(current);
    for (const name of names) {
      if (entries.includes(name)) withImports(join17(current, name), rules, seen, 0);
    }
  }
  const glossary = nearestGlossary(dirs);
  return glossary === void 0 ? { repoRoot, rules } : { repoRoot, rules, glossary };
};
var renderRules = (files) => files.map((file) => `--- ${toSlash(file)} ---
${readText3(file).trimEnd()}`).join("\n\n");
var renderGlossary = (glossary) => `Glossary for ${toSlash(glossary.scope)}: ${toSlash(glossary.path)}. Before you name a new field, type, prop or term there, read it: take the term it defines, never one of its _Avoid_ words.`;

// src/context/command.ts
var USAGE2 = "usage: jig context [--paths] <file or directory>...";
var runContext = (args) => {
  const pathsOnly = args.includes("--paths");
  const targets = args.filter((arg) => arg !== "--paths");
  if (targets.length === 0) throw new Error(USAGE2);
  const rules = [];
  const glossaries = /* @__PURE__ */ new Map();
  for (const target of targets) {
    const chain = chainFor(resolve8(target));
    if (chain === void 0) continue;
    for (const rule of chain.rules) if (!rules.includes(rule)) rules.push(rule);
    if (chain.glossary !== void 0) glossaries.set(chain.glossary.path, renderGlossary(chain.glossary));
  }
  const body = pathsOnly ? rules.map(toSlash).join("\n") : renderRules(rules);
  const out = [body, ...glossaries.values()].filter((part) => part !== "").join("\n\n");
  if (out !== "") process.stdout.write(`${out}
`);
  return 0;
};

// src/doctor.ts
import { spawnSync as spawnSync3 } from "node:child_process";
import { existsSync as existsSync13, readFileSync as readFileSync23 } from "node:fs";
import { join as join23 } from "node:path";

// src/core/journal.ts
import { appendFileSync as appendFileSync2, mkdirSync as mkdirSync9, readdirSync as readdirSync8, readFileSync as readFileSync18, rmSync as rmSync5, statSync as statSync7 } from "node:fs";
import { join as join18 } from "node:path";
var JOURNAL_MAX_AGE_DAYS = 30;
var JOURNAL_MAX_BYTES = 50 * 1024 * 1024;
var JOURNAL_MESSAGE_MAX = 300;
var DAY_MS = 24 * 60 * 60 * 1e3;
var JOURNAL_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;
var EVIDENCE_MESSAGE_MAX = 4e3;
var EVIDENCE_KINDS = /* @__PURE__ */ new Set(["verdict", "risk", "break-it"]);
var truncate = (text6, max) => text6.length <= max ? text6 : `${text6.slice(0, max - 1)}\u2026`;
var appendJournal = (projectRoot, entry) => {
  const record2 = { v: 1, ...entry, ts: entry.ts ?? (/* @__PURE__ */ new Date()).toISOString() };
  if (record2.message !== void 0) {
    record2.message = truncate(record2.message, EVIDENCE_KINDS.has(record2.kind) ? EVIDENCE_MESSAGE_MAX : JOURNAL_MESSAGE_MAX);
  }
  const dir2 = jigPaths(projectRoot).journal;
  mkdirSync9(dir2, { recursive: true });
  appendFileSync2(join18(dir2, `${record2.ts.slice(0, 10)}.jsonl`), `${JSON.stringify(record2)}
`);
  return record2;
};
var listJournalFiles = (projectRoot) => {
  const dir2 = jigPaths(projectRoot).journal;
  let names;
  try {
    names = readdirSync8(dir2);
  } catch {
    return [];
  }
  const files = [];
  for (const name of names.sort()) {
    const day = JOURNAL_FILE.exec(name)?.[1];
    if (day === void 0) continue;
    const path2 = join18(dir2, name);
    files.push({ name, path: path2, day, size: statSync7(path2).size });
  }
  return files;
};
var dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
var rotateJournal = (projectRoot, now = Date.now()) => {
  const oldestKept = dayOf(now - JOURNAL_MAX_AGE_DAYS * DAY_MS);
  const removed = [];
  const kept = [];
  for (const file of listJournalFiles(projectRoot)) {
    if (file.day >= oldestKept) {
      kept.push(file);
      continue;
    }
    rmSync5(file.path, { force: true });
    removed.push(file.name);
  }
  let total = kept.reduce((sum, file) => sum + file.size, 0);
  for (const file of kept) {
    if (total <= JOURNAL_MAX_BYTES) break;
    rmSync5(file.path, { force: true });
    removed.push(file.name);
    total -= file.size;
  }
  return removed;
};
var parseRecord = (line) => {
  try {
    const value = JSON.parse(line);
    const isRecord4 = value.v === 1 && typeof value.ts === "string" && typeof value.kind === "string";
    return isRecord4 ? value : void 0;
  } catch {
    return void 0;
  }
};
var readJournal = (projectRoot, sinceMs = 0) => {
  const sinceDay = dayOf(sinceMs);
  const records = [];
  for (const file of listJournalFiles(projectRoot)) {
    if (file.day < sinceDay) continue;
    for (const line of readFileSync18(file.path, "utf8").split("\n")) {
      const record2 = line.trim() === "" ? void 0 : parseRecord(line);
      if (record2 !== void 0 && Date.parse(record2.ts) >= sinceMs) {
        records.push(record2);
      }
    }
  }
  return records;
};

// src/policy/policy.ts
import { existsSync as existsSync10, readdirSync as readdirSync9, readFileSync as readFileSync20 } from "node:fs";
import { isAbsolute as isAbsolute4, join as join20, relative as relative6 } from "node:path";

// src/worktree/list.ts
import { lstatSync as lstatSync2, readFileSync as readFileSync19, realpathSync as realpathSync2 } from "node:fs";
import { dirname as dirname11, join as join19, resolve as resolve9 } from "node:path";
var parseWorktreeList = (porcelain) => {
  const worktrees = [];
  for (const block of porcelain.split(/\r?\n\r?\n/)) {
    const lines2 = block.split(/\r?\n/).filter(Boolean);
    const pathLine = lines2.find((line) => line.startsWith("worktree "));
    if (pathLine === void 0) continue;
    const branchLine = lines2.find((line) => line.startsWith("branch "));
    const hasFlag = (flag) => lines2.some((line) => line === flag || line.startsWith(`${flag} `));
    const worktree = {
      path: resolve9(pathLine.slice("worktree ".length)),
      isPrunable: hasFlag("prunable"),
      isLocked: hasFlag("locked")
    };
    if (branchLine !== void 0) {
      worktree.branch = branchLine.slice("branch ".length).replace(/^refs\/heads\//, "");
    }
    worktrees.push(worktree);
  }
  return worktrees;
};
var listWorktrees = (cwd) => {
  const result = git(["worktree", "list", "--porcelain"], cwd);
  if (!result.ok) throw new Error(`git worktree list failed: ${result.stderr.trim()}`);
  return parseWorktreeList(result.stdout);
};
var LINKED_GITDIR = /^gitdir:\s*(.+)$/m;
var linkedWorktreeRoot = (dir2) => {
  for (let current = resolve9(dir2); ; current = dirname11(current)) {
    const dotGit = join19(current, ".git");
    const stats = lstatSync2(dotGit, { throwIfNoEntry: false });
    if (stats?.isFile() === true) {
      const gitdir = LINKED_GITDIR.exec(readFileSync19(dotGit, "utf8"))?.[1] ?? "";
      return /[\\/]worktrees[\\/][^\\/]+[\\/]?$/.test(gitdir.trim()) ? current : void 0;
    }
    if (stats !== void 0 || dirname11(current) === current) return void 0;
  }
};
var canonical = (path2) => {
  try {
    return realpathSync2.native(path2);
  } catch {
    return path2;
  }
};
var samePath = (left, right, platform = process.platform) => {
  const normalize2 = (path2) => {
    const slashed = canonical(path2).replace(/\\/g, "/").replace(/\/+$/, "");
    return platform === "win32" ? slashed.toLowerCase() : slashed;
  };
  return normalize2(left) === normalize2(right);
};

// src/policy/policy.ts
var RULES_DIR = ".jig/rules";
var RULE_KINDS = ["decision", "ui", "architecture"];
var listOf = (value) => typeof value === "string" ? value.trim() === "" ? [] : [value.trim()] : Array.isArray(value) ? value.map((item) => item.trim()).filter(Boolean) : [];
var textOf = (value) => typeof value === "string" ? value.trim() : "";
var withoutLineRange = (evidence) => evidence.replace(/:\d+(?:-\d+)?$/, "");
var ignoredRuleFiles = (root) => {
  const result = git(["-c", "core.quotePath=false", "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--", RULES_DIR], root);
  return new Set(result.ok ? result.stdout.split("\0").filter(Boolean) : []);
};
var ruleFiles = (root) => {
  const dir2 = join20(root, RULES_DIR);
  if (!existsSync10(dir2)) return [];
  return readdirSync9(dir2).filter((name) => name.endsWith(".md")).sort().map((name) => `${RULES_DIR}/${name}`);
};
var readRule = (root, file, source2) => {
  let parsed;
  try {
    parsed = parseFrontmatter(readFileSync20(join20(root, file), "utf8"));
  } catch (error) {
    return `${file}: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (parsed === void 0) return `${file}: no frontmatter (id, kind, paths, why, evidence)`;
  const { data, body } = parsed;
  const id = textOf(data["id"]);
  const kind = textOf(data["kind"]);
  const paths = listOf(data["paths"]);
  const why = textOf(data["why"]);
  const evidence = listOf(data["evidence"]);
  const lacking = [id === "" && "id", paths.length === 0 && "paths", why === "" && "why", evidence.length === 0 && "evidence"].filter(Boolean);
  if (lacking.length > 0) return `${file}: no ${lacking.join(", ")}`;
  if (!RULE_KINDS.includes(kind)) return `${file}: kind "${kind}" is not one of ${RULE_KINDS.join(", ")}`;
  const missingEvidence = evidence.filter((item) => !existsSync10(join20(root, withoutLineRange(item))));
  return { id, kind, paths, why, evidence, text: body.trim(), source: source2, fileFromRoot: file, missingEvidence };
};
var readLayers = (root) => {
  const files = ruleFiles(root);
  const ignored = files.length === 0 ? /* @__PURE__ */ new Set() : ignoredRuleFiles(root);
  const read2 = files.map((file) => readRule(root, file, ignored.has(file) ? "personal" : "team"));
  const rules = read2.filter((item) => typeof item !== "string");
  return {
    team: rules.filter((rule) => rule.source === "team"),
    personal: rules.filter((rule) => rule.source === "personal"),
    problems: read2.filter((item) => typeof item === "string")
  };
};
var sameDir = (a, b) => toSlash(a).toLowerCase() === toSlash(b).toLowerCase();
var mainCheckoutOf = (root) => {
  try {
    return listWorktrees(root)[0]?.path;
  } catch {
    return void 0;
  }
};
var loadRules = (root) => {
  const own = readLayers(root);
  const mainRoot = mainCheckoutOf(root);
  const personalOfMain = mainRoot === void 0 || sameDir(mainRoot, root) ? [] : readLayers(mainRoot).personal;
  const personal = [...own.personal, ...personalOfMain.filter((rule) => !own.personal.some((mine) => mine.id === rule.id))];
  const teamById = new Map(own.team.map((rule) => [rule.id, rule]));
  const conflicts = personal.flatMap((rule) => {
    const team = teamById.get(rule.id);
    if (team === void 0) return [];
    const question = `Your personal rule ${rule.id} (${rule.fileFromRoot}) has the id of a team rule (${team.fileFromRoot}), and the team rule applies. Drop the personal rule, rename it, or propose the change to the team?`;
    return [{ id: rule.id, team: team.fileFromRoot, personal: rule.fileFromRoot, question }];
  });
  return { rules: [...own.team, ...personal.filter((rule) => !teamById.has(rule.id))], conflicts, problems: own.problems };
};
var fromRoot = (root, file) => toSlash(isAbsolute4(file) ? relative6(root, file) : file).replace(/^\.\//, "");
var policyFor = (root, kind, files) => {
  const set = loadRules(root);
  const targets = files.map((file) => fromRoot(root, file));
  const applies = (rule) => (kind === "all" || rule.kind === kind) && targets.some(createMatcher(rule.paths));
  const matched = set.rules.filter(applies);
  const conflicting = set.conflicts.filter((conflict) => set.rules.some((rule) => rule.id === conflict.id && applies(rule)));
  return {
    rules: matched.filter((rule) => rule.missingEvidence.length === 0),
    questions: conflicting,
    stale: matched.filter((rule) => rule.missingEvidence.length > 0).map((rule) => ({ id: rule.id, file: rule.fileFromRoot, missingEvidence: rule.missingEvidence }))
  };
};
var formatPolicy = (policy) => {
  const rules = policy.rules.map(
    (rule) => `## ${rule.id} (${rule.kind}, ${rule.source}, ${rule.fileFromRoot})
Applies to: ${rule.paths.join(", ")}
Why: ${rule.why}

${rule.text}`
  );
  const questions = policy.questions.map((conflict) => `question: ${conflict.question}`);
  const stale = policy.stale.map((rule) => `stale, left out: ${rule.id} (${rule.file}): evidence ${rule.missingEvidence.join(", ")} is gone`);
  const blocks = [...rules, ...questions, ...stale];
  return blocks.length === 0 ? "no project rules apply\n" : `${blocks.join("\n\n")}
`;
};

// src/tiers/tiers.ts
import { existsSync as existsSync12, readFileSync as readFileSync22 } from "node:fs";
import { homedir as homedir4 } from "node:os";
import { join as join22 } from "node:path";

// src/tiers/catalog/resolve.mjs
import { execFileSync } from "node:child_process";
import { existsSync as existsSync11, readFileSync as readFileSync21 } from "node:fs";
import { homedir as homedir3 } from "node:os";
import { join as join21 } from "node:path";

// src/tiers/catalog/families.json
var families_default = {
  astra: {
    host: "codex",
    tier: "max",
    id: "gpt-6.3-astra",
    input: 8,
    output: 40,
    vision: true
  },
  sol: {
    host: "codex",
    tier: "pro",
    id: "gpt-6.2-sol",
    input: 2,
    output: 10,
    vision: true
  },
  terra: {
    host: "codex",
    tier: "balanced",
    id: "gpt-6.1-terra",
    input: 1,
    output: 5,
    vision: true
  },
  luna: {
    host: "codex",
    tier: "fast",
    id: "gpt-6-luna",
    input: 0.1,
    output: 0.5,
    vision: true
  },
  fable: {
    host: "claude",
    tier: "max",
    id: "fable",
    input: 8,
    output: 40,
    vision: true
  },
  opus: {
    host: "claude",
    tier: "pro",
    id: "opus",
    input: 4,
    output: 20,
    vision: true
  },
  sonnet: {
    host: "claude",
    tier: "balanced",
    id: "sonnet",
    input: 2,
    output: 10,
    vision: true
  },
  haiku: {
    host: "claude",
    tier: "fast",
    id: "haiku",
    input: 0.1,
    output: 0.5,
    vision: true
  },
  neon: {
    host: "agy",
    tier: "pro",
    id: "gemini-4-neon",
    input: 3,
    output: 15,
    vision: true
  },
  carbon: {
    host: "agy",
    tier: "max",
    disabled: true,
    id: "gemini-4-carbon",
    input: 4,
    output: 20,
    vision: true
  },
  helium: {
    host: "agy",
    tier: "fast",
    id: "gemini-helium",
    input: 1.5,
    output: 7.5,
    vision: true
  },
  hydrogen: {
    host: "agy",
    tier: "fast",
    id: "gemini-4-hydrogen",
    input: 1.5,
    output: 7.5,
    vision: true
  }
};

// src/tiers/catalog/resolve.mjs
var familyOf = (id) => id.toLowerCase().split(/[^a-z0-9]+/).find((key) => Object.hasOwn(families_default, key));
function discover2(host) {
  const options = { encoding: "utf8", windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: 8e3, stdio: ["ignore", "pipe", "ignore"] };
  if (host === "codex") {
    const models = JSON.parse(process.platform === "win32" ? execFileSync("cmd.exe", ["/d", "/c", "codex debug models"], options) : execFileSync("codex", ["debug", "models"], options)).models;
    return models.filter((m) => m.visibility === "list").map((m) => ({
      id: m.slug,
      efforts: m.supported_reasoning_levels?.map((level) => level.effort),
      vision: m.input_modalities?.includes("image")
    }));
  }
  if (host === "agy") {
    return execFileSync("agy", ["models"], options).split(/\r?\n/).flatMap((line) => {
      const id = line.trim().split(/\s+/)[0];
      return /-(low|medium|high|xhigh)$/.test(id) ? [{ id }] : [];
    });
  }
}
function catalog(host, inventory, overrides) {
  if (overrides === void 0) {
    const path2 = process.env.MODEL_CATALOG_CONFIG || join21(homedir3(), ".config", "model-catalog", "overrides.json");
    const config = existsSync11(path2) ? JSON.parse(readFileSync21(path2, "utf8")) : {};
    overrides = config.overrides?.[host] ?? {};
    inventory ??= config.inventories?.[host];
  }
  let offline = false;
  if (inventory === void 0) {
    try {
      inventory = discover2(host);
    } catch {
      offline = true;
      process.stderr.write("Model discovery unavailable for " + host + ", using the bundled snapshot.\n");
    }
  }
  if (inventory != null && (!Array.isArray(inventory) || inventory.some((m) => !m || typeof m.id !== "string" || !m.id.trim()))) {
    throw Error("Expected an inventory of model IDs for " + host);
  }
  function tierOf(model) {
    const key = familyOf(model.id);
    const family = families_default[key];
    const words = model.id.toLowerCase().split(/[^a-z0-9]+/);
    if (family?.disabled || words.includes("orchestrator")) return null;
    if (model.tier === "max" || overrides.max === model.id || key && overrides.max === key) return "max";
    if (family) return family.tier;
    if (words.includes("grok")) return words.includes("heavy") ? "max" : words.includes("fast") ? "fast" : "pro";
    return model.tier;
  }
  const snapshot3 = (effort) => Object.values(families_default).filter((f) => f.host === host).map((f) => ({
    id: f.id + (host === "agy" ? "-" + effort : "")
  }));
  const isMax = (id) => tierOf(inventory?.find((m) => m.id === id) ?? { id }) === "max";
  const available = (m, effort) => (host !== "agy" || m.id.endsWith("-" + effort)) && (!m.efforts || m.efforts.includes(effort));
  function select(tier, effort, vision = false) {
    const choice = overrides[tier];
    const pin = choice && choice !== familyOf(choice) ? choice : void 0;
    const candidates2 = inventory ?? snapshot3(effort);
    if (!inventory && !offline && pin) candidates2.unshift({ id: pin });
    const preferred = (m) => Boolean(choice && (pin ? m.id === pin : familyOf(m.id) === choice));
    const matches = candidates2.filter((m) => {
      const classified = tierOf(m);
      if (classified !== tier && !(classified === void 0 && m.id === pin)) return false;
      if (m.id !== pin && (m.stable === false || m.stable !== true && /(?:^|[-./_])(preview|beta|legacy|experimental|canary)(?:$|[-./_])/i.test(m.id))) return false;
      return available(m, effort) && (!vision || (m.vision ?? families_default[familyOf(m.id)]?.vision));
    });
    return matches.sort((a, b) => Number(preferred(b)) - Number(preferred(a)) || Number(!!b.recommended) - Number(!!a.recommended) || b.id.localeCompare(a.id, "en", { numeric: true }))[0]?.id;
  }
  function supports(id, effort, tier) {
    const models = inventory ?? (offline ? snapshot3(effort) : void 0);
    const model = models ? models.find((m) => m.id === id) : { id };
    if (!model || !available(model, effort)) return false;
    const classified = tierOf(model);
    return classified === void 0 || classified === tier;
  }
  return Object.assign(select, { isMax, supports });
}

// src/tiers/tiers.ts
import { parseArgs } from "node:util";
var TIERS = ["max", "pro", "balanced", "fast"];
var UNKNOWN_AGENT = "unknown";
var USER_CONFIG_ENV = "JIG_USER_CONFIG";
var AGENT_OVERRIDE_ENV = "JIG_AGENT";
var DEFAULT_LABEL = "~/.jig/config.jsonc";
var AGENT_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
var NO_MAPPING = "no mapping: choose a model that fits the tier (max = explicit only, pro = complex reasoning, balanced = everyday work, fast = mechanical work)";
var canonicalTier = (key) => key === "deep" ? "pro" : key === "standard" ? "balanced" : key;
var AGENT_ENV = [
  { agent: "claude", vars: ["CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"] },
  { agent: "agy", vars: ["ANTIGRAVITY_AGENT", "ANTIGRAVITY_CLI_ALIAS"] },
  { agent: "codex", vars: ["CODEX_THREAD_ID", "CODEX_SANDBOX", "CODEX_SANDBOX_NETWORK_DISABLED"] },
  { agent: "opencode", vars: ["OPENCODE"] },
  { agent: "cursor", vars: ["CURSOR_AGENT", "CURSOR_VERSION"] },
  { agent: "agy", vars: ["PLUGIN_ROOT"] }
];
var emptyUserConfig = () => ({ tiers: {}, prices: {} });
var readModels = (validator, value, path2) => {
  const models = validator.strings(value, path2);
  if (models === void 0) return void 0;
  if (models.length === 0) return validator.report(path2, "expected a non-empty array of strings");
  const before = validator.errors.length;
  models.forEach((model, index) => {
    if (model === "") {
      validator.report(childPath(path2, index), "expected a non-empty string");
    }
  });
  return validator.errors.length === before ? models : void 0;
};
var readTierMap = (validator, value, path2) => {
  const object = validator.object(value, path2, [...TIERS, "deep", "standard"]);
  if (object === void 0) return void 0;
  const map = {};
  for (const tier of TIERS) {
    const key = Object.hasOwn(object, tier) ? tier : Object.keys(object).find((name) => canonicalTier(name) === tier);
    if (!key) continue;
    const models = readModels(validator, object[key], childPath(path2, key));
    if (models !== void 0) {
      map[tier] = models;
    }
  }
  return map;
};
var readTiers = (validator, value) => {
  const path2 = "$.tiers";
  const object = validator.object(value, path2, void 0);
  if (object === void 0) return {};
  const tiers = {};
  for (const [agent, entry] of Object.entries(object)) {
    const agentPath = childPath(path2, agent);
    if (!AGENT_ID.test(agent)) {
      validator.report(agentPath, "expected a kebab-case agent id");
      continue;
    }
    const map = readTierMap(validator, entry, agentPath);
    if (map !== void 0) {
      tiers[agent] = map;
    }
  }
  return tiers;
};
var readPrices = (validator, value) => {
  const path2 = "$.prices";
  const object = validator.object(value, path2, void 0);
  if (object === void 0) return {};
  const prices = {};
  for (const [model, entry] of Object.entries(object)) {
    const modelPath = childPath(path2, model);
    const price = validator.object(entry, modelPath, ["input", "output"]);
    if (price === void 0) continue;
    const input = validator.amount(price["input"], childPath(modelPath, "input"));
    const output = validator.amount(price["output"], childPath(modelPath, "output"));
    if (input !== void 0 && output !== void 0) prices[model] = { input, output };
  }
  return prices;
};
var validateUserConfig = (value) => {
  const validator = new Validator();
  const root = validator.object(value, "$", ["$schema", "tiers", "prices"]);
  if (root === void 0) return { config: emptyUserConfig(), errors: validator.errors };
  if (root["$schema"] !== void 0) {
    validator.string(root["$schema"], "$.$schema");
  }
  const tiers = root["tiers"] === void 0 ? {} : readTiers(validator, root["tiers"]);
  const prices = root["prices"] === void 0 ? {} : readPrices(validator, root["prices"]);
  return { config: { tiers, prices }, errors: validator.errors };
};
var parseUserConfig = (text6) => {
  let value;
  try {
    value = parseJsonc(text6);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { config: emptyUserConfig(), error: `$: ${reason}` };
  }
  const { config, errors } = validateUserConfig(value);
  if (errors.length > 0) return { config: emptyUserConfig(), error: errors.join("; ") };
  return { config };
};
var loadUserConfig = (env = process.env) => {
  const override = env[USER_CONFIG_ENV];
  const path2 = override || join22(homedir4(), ".jig", "config.jsonc");
  const label = override || DEFAULT_LABEL;
  if (!existsSync12(path2)) return { path: path2, label, config: emptyUserConfig() };
  return { path: path2, label, ...parseUserConfig(readFileSync22(path2, "utf8")) };
};
var detectAgent = (flag, env = process.env) => {
  const id = flag?.trim() || env[AGENT_OVERRIDE_ENV]?.trim();
  if (id === "claude-code") return "claude";
  if (id === "codex-cli") return "codex";
  if (id === "antigravity" || id === "antigravity-cli") return "agy";
  if (id) return id;
  const match = AGENT_ENV.find(({ vars }) => vars.some((name) => Boolean(env[name])));
  return match?.agent ?? UNKNOWN_AGENT;
};
var tierResolver = (agent, userConfig) => {
  const select = catalog(agent);
  return (effort, review = false) => {
    const map = {};
    const pins = userConfig.tiers[agent];
    for (const tier of TIERS) {
      if (review && tier === "max") continue;
      const list2 = pins?.[tier] ?? [];
      for (const id of list2) {
        if (review && (pins?.max?.includes(id) || select.isMax(id))) {
          throw new Error("Review excludes Max: " + id + " is mapped to " + tier);
        }
      }
      const compatible2 = list2.filter((id) => select.supports(id, effort, tier));
      if (!compatible2.length) {
        const model = select(tier, effort);
        if (model && !(review && pins?.max?.includes(model))) compatible2.push(model);
      }
      if (compatible2.length) map[tier] = compatible2;
    }
    return Object.keys(map).length ? map : void 0;
  };
};
var resolveTiers = (agent, config) => tierResolver(agent, config)("medium");
var isUserMapped = (agent, userConfig) => Object.hasOwn(userConfig.tiers, agent);
var tierEntries = (tiers) => TIERS.flatMap((tier) => {
  const models = tiers[tier];
  return models === void 0 ? [] : [[tier, models]];
});
var formatTiers = (agent, tiers) => {
  const head = `agent: ${agent}`;
  if (tiers === void 0) return `${head}
${NO_MAPPING}`;
  const lines2 = tierEntries(tiers).map(([tier, models]) => `${tier}: ${models.join(", ")}`);
  return [head, ...lines2].join("\n");
};
var runTiers = (args) => {
  const { values } = parseArgs({ args, options: { review: { type: "boolean" }, effort: { type: "string" }, agent: { type: "string" }, json: { type: "boolean" } }, strict: true });
  if (values.effort && !["low", "medium", "high", "xhigh", "max"].includes(values.effort)) throw new Error("Expected low, medium, high, xhigh or max effort");
  const loaded = loadUserConfig();
  if (loaded.error !== void 0) {
    throw new Error(`${loaded.label}: ${loaded.error}`);
  }
  const agent = detectAgent(values.agent);
  const tiers = tierResolver(agent, loaded.config)(values.effort ?? "medium", values.review);
  const output = values.json ? JSON.stringify({ agent, tiers: tiers ?? null }) : values.review && !tiers ? "agent: " + agent + "\nno review mapping: select compatible pro, balanced and fast models explicitly. Max is excluded." : formatTiers(agent, tiers);
  process.stdout.write(`${output}
`);
  return 0;
};

// src/doctor.ts
var MIN_NODE_MAJOR = 20;
var BYTES_PER_MB = 1024 * 1024;
var STATUS_WIDTH = 4;
var PROTECTED_FOR_DENY = [
  ".jig/config.jsonc",
  "eslint.config.*",
  "tsconfig*.json",
  ".oxlintrc.json",
  "stratum.config.jsonc",
  ".github/workflows/**",
  ".gitlab-ci.yml",
  ".husky/**"
];
var RECOMMENDED_DENY = PROTECTED_FOR_DENY.map((path2) => `Edit(${path2})`);
var formatDenyBlock = () => {
  const rules = RECOMMENDED_DENY.map((rule) => `      "${rule}"`);
  return ["{", '  "permissions": {', '    "deny": [', rules.join(",\n"), "    ]", "  }", "}"].join("\n");
};
var ok = (text6) => ({ status: "ok", text: text6 });
var warn = (text6) => ({ status: "warn", text: text6 });
var fail2 = (text6) => ({ status: "fail", text: text6 });
var checkNode = () => {
  const version2 = process.versions.node;
  const major = Number(version2.split(".")[0]);
  return major >= MIN_NODE_MAJOR ? ok(`node: ${version2}`) : fail2(`node: ${version2}, Node >= ${MIN_NODE_MAJOR} required`);
};
var NODE_NOT_ON_PATH = "node: not on PATH, so every hook (it runs a bare `node`) fails. An agent started from the macOS Dock or Finder gets the launchd PATH without nvm: start it from a terminal, or link node into /usr/local/bin";
var checkNodeOnPath = (env) => {
  const node = findInPath("node", env);
  if (node === void 0) return warn(NODE_NOT_ON_PATH);
  const version2 = spawnSync3(node, ["--version"], { encoding: "utf8", windowsHide: true }).stdout?.trim().replace(/^v/, "") ?? "";
  const major = Number(version2.split(".")[0]);
  return major >= MIN_NODE_MAJOR ? void 0 : warn(`node: ${node} on PATH is ${version2 || "unknown"}, the hooks need Node >= ${MIN_NODE_MAJOR}`);
};
var checkConfig = (config) => {
  if (config.files.length === 0) return warn("config: no .jig/config.jsonc, no tool runs; run jig init");
  const files = config.files.join(" + ");
  return config.error === void 0 ? ok(`config: ${files} valid`) : fail2(`config: ${files} invalid: ${config.error}; run jig init --update`);
};
var checkTiers = () => {
  const { label, config, error } = loadUserConfig();
  if (error !== void 0) return fail2(`tiers: ${label}: ${error}`);
  const agent = detectAgent(void 0);
  const tiers = resolveTiers(agent, config);
  const source2 = isUserMapped(agent, config) ? label : "built-in";
  if (tiers === void 0) return ok(`tiers: ${agent} no mapping`);
  const pairs = tierEntries(tiers).map(([tier, models]) => `${tier}=${models.join(",")}`);
  return ok(`tiers: ${agent} ${pairs.join(" ")} (${source2})`);
};
var settingText = (setting) => {
  const parts = [setting.level, ...setting.command === void 0 ? [] : [`command "${setting.command}"`]];
  return setting.ignoreRules.length === 0 ? parts.join(", ") : `${parts.join(", ")}, ignores ${setting.ignoreRules.join(" ")}`;
};
var checkCatalogEntry = (entry, config, tools, discovery) => {
  const setting = config.tools[entry.name];
  const found = discovery.found.find((item) => item.name === entry.name);
  if (setting === false) return ok(`${entry.name}: off in config`);
  if (setting === void 0) {
    return found?.status === "ready" ? warn(`${entry.name}: found in the project, not in config; run jig init --update`) : ok(`${entry.name}: not used`);
  }
  const bins = entry.binaries.flatMap((binary) => tools[binary.key]?.bin ?? []);
  if (bins.length > 0) return ok(`${entry.name}: ${bins.join(" ")} (${settingText(setting)})`);
  if (setting.level === "off") return ok(`${entry.name}: off in config`);
  const shim = entry.binaries.map((binary) => findUnresolvedShim(binary.command)).find((path2) => path2 !== void 0);
  if (shim !== void 0) return warn(`${entry.name}: shim ${shim} has no recognizable target, tool not used`);
  return warn(`${entry.name}: on in config, binary not installed, tool not used`);
};
var checkCustom = (config) => config.checks.map((check2) => ok(`check ${check2.name}: on ${check2.on}, ${check2.level}, files ${check2.files.join(" ")}, run ${check2.run}`));
var checkGitignore = (projectRoot) => {
  const path2 = jigPaths(projectRoot).gitignore;
  return existsSync13(path2) ? ok(`gitignore: ${path2}`) : warn(`gitignore: ${path2} missing, jig creates it on first run`);
};
var readDenyList = (path2) => {
  const settings = parseJsonc(readFileSync23(path2, "utf8"));
  const deny = settings?.permissions?.deny;
  return Array.isArray(deny) ? deny.filter((entry) => typeof entry === "string") : [];
};
var checkDeny = (projectRoot) => {
  const path2 = join23(projectRoot, ".claude", "settings.json");
  let deny = [];
  if (existsSync13(path2)) {
    try {
      deny = readDenyList(path2);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { ...warn(`deny: ${path2} unreadable (${reason}), add the recommended block:`), block: formatDenyBlock() };
    }
  }
  const missing = RECOMMENDED_DENY.filter((entry) => !deny.includes(entry));
  if (missing.length === 0) return ok(`deny: ${path2} has the recommended block`);
  const text6 = `deny: ${path2} misses ${missing.length} of ${RECOMMENDED_DENY.length} rules, add the recommended block:`;
  return { ...warn(text6), block: formatDenyBlock() };
};
var AGENTS_READING_CLAUDE_SETTINGS = /* @__PURE__ */ new Set(["claude", UNKNOWN_AGENT]);
var denyApplies = (agent) => AGENTS_READING_CLAUDE_SETTINGS.has(agent);
var checkJournal = (projectRoot) => {
  const files = listJournalFiles(projectRoot);
  const bytes = files.reduce((total, file) => total + file.size, 0);
  const text6 = `journal: ${(bytes / BYTES_PER_MB).toFixed(1)} MB in ${files.length} files`;
  return bytes > JOURNAL_MAX_BYTES ? warn(`${text6}, above ${JOURNAL_MAX_BYTES / BYTES_PER_MB} MB`) : ok(text6);
};
var checkLock = (path2) => {
  if (!existsSync13(path2)) return ok(`lock: ${path2} free`);
  if (isLockAbandoned(path2)) return warn(`lock: ${path2} abandoned, remove it`);
  const holder = readLock(path2);
  return ok(`lock: ${path2} held${holder === void 0 ? "" : ` by pid ${holder.pid}`}`);
};
var checkRules = (projectRoot) => {
  const set = loadRules(projectRoot);
  if (set.rules.length === 0 && set.problems.length === 0) return [];
  const count = (source2) => set.rules.filter((rule) => rule.source === source2).length;
  return [
    ok(`rules: ${count("team")} team, ${count("personal")} personal in ${RULES_DIR}`),
    ...set.rules.filter((rule) => rule.missingEvidence.length > 0).map((rule) => warn(`rule ${rule.id}: stale, evidence ${rule.missingEvidence.join(", ")} is gone; policy leaves it out until ${rule.fileFromRoot} cites code that exists`)),
    ...set.conflicts.map((conflict) => warn(`rule ${conflict.id}: personal ${conflict.personal} conflicts with team ${conflict.team}, the team rule applies`)),
    ...set.problems.map((problem) => warn(`rule ${problem}, skipped`))
  ];
};
var formatCheck = (check2) => {
  const line = `${check2.status.padEnd(STATUS_WIDTH)} ${check2.text}`;
  return check2.block === void 0 ? line : `${line}
${check2.block}`;
};
var doctorChecks = (projectRoot, pluginRoot) => {
  const paths = jigPaths(projectRoot);
  const config = loadConfig(projectRoot);
  const { tools } = resolveTools(projectRoot, config);
  const discovery = discover(projectRoot);
  const nodeOnPath = checkNodeOnPath(process.env);
  return [
    checkNode(),
    ...nodeOnPath === void 0 ? [] : [nodeOnPath],
    ok(`plugin: ${pluginRoot}`),
    ok(`project: ${projectRoot}`),
    checkConfig(config),
    ...(config.deprecated ?? []).map((note) => warn(`config: ${note}`)),
    checkTiers(),
    ...CATALOG.map((entry) => checkCatalogEntry(entry, config, tools, discovery)),
    ...checkCustom(config),
    checkGitignore(projectRoot),
    ...denyApplies(detectAgent(void 0)) ? [checkDeny(projectRoot)] : [],
    ...checkRules(projectRoot),
    checkJournal(projectRoot),
    checkLock(paths.heavyLock),
    checkLock(join23(paths.cache, "slot.lock"))
  ];
};
var runDoctor = (args) => {
  if (args.length > 0) {
    throw new Error("usage: jig doctor");
  }
  const checks = doctorChecks(resolveProjectRoot(process.cwd()), resolvePluginRoot());
  process.stdout.write(`${checks.map(formatCheck).join("\n")}
`);
  return checks.some((check2) => check2.status === "fail") ? 1 : 0;
};

// src/gates/stop.ts
import { createHash as createHash4 } from "node:crypto";
import { dirname as dirname13, join as join26 } from "node:path";

// src/core/snapshot.ts
import { createHash as createHash3 } from "node:crypto";
import { statSync as statSync8 } from "node:fs";
import { join as join24 } from "node:path";
var stampOf = (absolutePath) => {
  try {
    const stat = statSync8(absolutePath);
    return stat.isFile() ? { mtimeMs: stat.mtimeMs, size: stat.size } : void 0;
  } catch {
    return void 0;
  }
};
var isInsideProject = (path2) => path2 !== "" && !path2.startsWith("../") && path2 !== "..";
var changedFiles = (projectRoot) => {
  const top = gitToplevel(projectRoot);
  if (top === void 0) return [];
  const entries = gitStatus(top) ?? [];
  const longFormRoot = realPath(projectRoot);
  return entries.map((entry) => toProjectPath(longFormRoot, join24(top, entry.path))).filter(isInsideProject);
};
var takeSnapshot = (projectRoot) => {
  const snapshot3 = {};
  for (const path2 of changedFiles(projectRoot)) {
    const stamp = stampOf(join24(projectRoot, path2));
    if (stamp !== void 0) {
      snapshot3[path2] = stamp;
    }
  }
  return snapshot3;
};
var isSameStamp = (left, right) => left !== void 0 && left.mtimeMs === right.mtimeMs && left.size === right.size;
var diffFingerprint = (stamps) => {
  const lines2 = Object.keys(stamps).sort().map((path2) => `${path2}:${stamps[path2]?.mtimeMs}:${stamps[path2]?.size}`);
  return createHash3("sha1").update(lines2.join("\n")).digest("hex");
};
var changedSince = (projectRoot, before) => {
  const after = takeSnapshot(projectRoot);
  return Object.keys(after).filter((path2) => !isSameStamp(before[path2], after[path2])).sort();
};
var turnDiff = (projectRoot, snapshot3, edits, editsHoldShellChanges = false) => {
  const stamps = {};
  for (const { path: path2 } of edits) {
    const stamp = stampOf(join24(projectRoot, path2));
    if (stamp !== void 0) {
      stamps[path2] = stamp;
    }
  }
  const foreign = [];
  for (const path2 of changedFiles(projectRoot)) {
    if (Object.hasOwn(stamps, path2)) continue;
    const stamp = stampOf(join24(projectRoot, path2));
    if (stamp === void 0 || isSameStamp(snapshot3[path2], stamp)) continue;
    if (editsHoldShellChanges) {
      foreign.push(path2);
    } else {
      stamps[path2] = stamp;
    }
  }
  const files = Object.keys(stamps).sort();
  return { files, stamps, fingerprint: diffFingerprint(stamps), foreign: foreign.sort() };
};

// src/task-status/task-status.ts
import { spawn as spawn3 } from "node:child_process";
import { appendFileSync as appendFileSync3, mkdirSync as mkdirSync10, readFileSync as readFileSync24 } from "node:fs";
import { dirname as dirname12, join as join25 } from "node:path";
import { parseArgs as parseArgs2 } from "node:util";

// src/task-status/template.html
var template_default = "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>jig task status</title>\n<style>\nbody {\n  --paper: #faf9f5; --card: #fff; --sunk: #f0eee6;\n  --ink: #141413; --ink-2: #3d3d3a; --ink-3: #73726c; --line: rgba(31,30,29,.15); --line-2: rgba(31,30,29,.08);\n  --accent: #c6613f; --accent-soft: #f6e7df; --green: #2c7a39; --green-soft: #e2efdf;\n  --red: #b3261e; --red-soft: #f7dfdc; --blue: #2a69b8; --blue-soft: #dde8f5; --float: 0 2px 8px rgba(0,0,0,.08);\n  --sans: ui-sans-serif, system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif; --serif: ui-serif, Georgia, \"Times New Roman\", serif; --mono: ui-monospace, \"SF Mono\", Menlo, Consolas, monospace;\n}\n@media (prefers-color-scheme: dark) { body:not(.light) { color-scheme: dark;\n  --paper: #262624; --card: #30302e; --sunk: #1f1e1d;\n  --ink: #faf9f5; --ink-2: #c2c0b6; --ink-3: #9c9a92; --line: rgba(222,220,209,.15); --line-2: rgba(222,220,209,.08);\n  --accent: #d97757; --accent-soft: #46302a; --green: #6fb37a; --green-soft: #26372a;\n  --red: #e5776e; --red-soft: #432725; --blue: #7aa7e0; --blue-soft: #25313f; --float: 0 2px 8px rgba(0,0,0,.3);\n} }\nbody.dark { color-scheme: dark;\n  --paper: #262624; --card: #30302e; --sunk: #1f1e1d;\n  --ink: #faf9f5; --ink-2: #c2c0b6; --ink-3: #9c9a92; --line: rgba(222,220,209,.15); --line-2: rgba(222,220,209,.08);\n  --accent: #d97757; --accent-soft: #46302a; --green: #6fb37a; --green-soft: #26372a;\n  --red: #e5776e; --red-soft: #432725; --blue: #7aa7e0; --blue-soft: #25313f; --float: 0 2px 8px rgba(0,0,0,.3);\n}\n:where(*) { box-sizing: border-box; }\n[hidden] { display: none !important; }\nbody { margin: 0; min-height: 100vh; background: var(--paper); color: var(--ink); font: 430 16px/1.6 var(--sans); -webkit-text-size-adjust: 100%; overflow-x: clip; }\nh1, h2, p, ol { margin: 0; }\nol { padding: 0; list-style: none; }\nh1 { font: 500 26px/1.15 var(--serif); margin-bottom: 8px; text-wrap: balance; overflow-wrap: anywhere; }\nh2 { font: 500 22px/1.25 var(--serif); margin-bottom: 12px; display: flex; align-items: baseline; gap: 10px; }\na { color: var(--accent); text-underline-offset: 3px; }\nbutton { font: inherit; color: inherit; cursor: pointer; }\na:focus-visible, button:focus-visible, textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }\ntime, .mono { font: 12px/1.5 var(--mono); color: var(--ink-3); font-variant-numeric: tabular-nums; }\n.pill { display: inline-block; font: 550 12px/1 var(--sans); padding: 4px 8px; border-radius: 99px; background: var(--sunk); color: var(--ink-2); border: 1px solid var(--line); white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }\n.pill.accent { background: var(--accent-soft); color: var(--accent); border-color: transparent; }\n.pill.green { background: var(--green-soft); color: var(--green); border-color: transparent; }\n.pill.red { background: var(--red-soft); color: var(--red); border-color: transparent; }\n\n.page { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 40px; max-width: 1180px; margin: 0 auto; padding: 32px 24px 120px; }\n.rail { position: sticky; top: 24px; align-self: start; max-height: calc(100vh - 48px); overflow: auto; }\n.meta { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; margin-bottom: 12px; overflow-wrap: anywhere; }\n.live { display: inline-flex; gap: 6px; align-items: center; }\n.big { font: 500 44px/1 var(--serif); margin: 6px 0 10px; }\n.big small { font: 430 16px/1 var(--sans); color: var(--ink-3); }\n.seg { display: flex; gap: 3px; margin-bottom: 8px; }\n.seg i { flex: 1; height: 6px; border-radius: 3px; background: var(--line); }\n.seg i.done { background: var(--green); } .seg i.active { background: var(--accent); } .seg i.blocked { background: var(--red); }\n.dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; flex: none; border: 1.5px solid var(--ink-3); background: var(--paper); }\n.dot.done { background: var(--green); border-color: var(--green); }\n.dot.active { background: var(--accent); border-color: var(--accent); box-shadow: 0 0 0 4px var(--accent-soft); }\n.dot.blocked { background: var(--red); border-color: var(--red); }\n.dot.skipped { border-style: dashed; border-color: var(--line); }\n.line { position: relative; margin-top: 12px; }\n.line::before { content: \"\"; position: absolute; left: 4px; top: 10px; bottom: 10px; width: 2px; background: var(--line); }\n.line li { position: relative; display: flex; gap: 12px; align-items: flex-start; padding: 5px 0; font-size: 14px; line-height: 1.45; }\n.line li .dot { margin-top: 5px; }\n.line li > div { min-width: 0; overflow-wrap: anywhere; }\n.line li.done > div { color: var(--ink-3); }\n.line li.blocked > div { color: var(--red); }\n.line li.active > div { font-weight: 600; }\n.line li.skipped > div { color: var(--ink-3); text-decoration: line-through; }\n.line small { display: block; font-size: 12px; font-weight: 430; color: var(--ink-3); }\n.line li.blocked small { color: var(--red); }\n.runs { margin-top: 24px; font-size: 13px; color: var(--ink-3); }\n.runs li { padding: 2px 0; overflow-wrap: anywhere; }\n\n.inbox { margin-bottom: 32px; }\n.agents li { margin: 8px 0; overflow-wrap: anywhere; }\n.agents ol ol { padding-left: 16px; border-left: 2px solid var(--line); }\n.agents .mono { color: var(--ink-2); }\n.ask { padding: 16px; background: var(--card); border: 1px solid var(--accent); border-radius: 12px; margin-bottom: 14px; cursor: pointer; }\n.ask[aria-expanded=\"true\"] { cursor: default; }\n.ask:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }\n.ask .k { font-size: 12px; font-weight: 550; color: var(--ink-3); margin-bottom: 8px; }\n.ask .q { font-weight: 600; margin-bottom: 6px; overflow-wrap: anywhere; }\n.ask .def { font-size: 14px; color: var(--ink-2); overflow-wrap: anywhere; margin-bottom: 8px; }\n.ask .reply { display: block; width: 100%; resize: vertical; font: inherit; font-size: 15px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--paper); color: var(--ink); }\n\n.chips { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 18px; position: sticky; top: 0; z-index: 4; background: var(--paper); padding: 10px 0; border-bottom: 1px solid var(--line-2); }\n.chips button { font-size: 13px; font-weight: 550; line-height: 1; padding: 7px 11px; border-radius: 99px; border: 1px solid var(--line); background: var(--card); color: var(--ink-2); }\n.chips button[aria-pressed=\"true\"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }\n.feed[data-f=\"d\"] .ev:not(.d), .feed[data-f=\"s\"] .ev:not(.s), .feed[data-f=\"q\"] .ev:not(.q) { display: none; }\n.ev { display: grid; grid-template-columns: 48px 26px minmax(0, 1fr); gap: 0 10px; position: relative; }\n.ev::before { content: \"\"; position: absolute; left: 70px; top: 0; bottom: 0; width: 1px; background: var(--line); }\n.ev > time { padding-top: 14px; text-align: right; }\n.ev .ico { width: 26px; height: 26px; margin-top: 12px; border-radius: 50%; display: grid; place-items: center; font: 600 12px/1 var(--mono); position: relative; }\n.ev.d .ico { background: var(--blue-soft); color: var(--blue); }\n.ev.s .ico { background: var(--green-soft); color: var(--green); }\n.ev.q .ico { background: var(--accent-soft); color: var(--accent); }\n.ev.start .ico { background: var(--ink); color: var(--paper); }\n.ev.start .item { border-color: var(--ink-3); background: var(--sunk); }\n.item { padding: 12px 14px; background: var(--card); border: 1px solid var(--line); border-radius: 12px; margin: 6px 0; min-width: 0; }\n.item .top { display: flex; gap: 8px; align-items: center; margin-bottom: 4px; flex-wrap: wrap; }\n.item .top time { display: none; }\n.item p { font-size: 15px; overflow-wrap: anywhere; }\n.item.reverted p { text-decoration: line-through; color: var(--ink-3); }\n.item dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 2px 14px; margin: 8px 0 0; font-size: 14px; }\n.item dt { font-size: 12px; line-height: 1.9; color: var(--ink-3); } .item dd { margin: 0; color: var(--ink-2); overflow-wrap: anywhere; }\n.empty { color: var(--ink-3); font-size: 14px; }\n\n.bar { position: fixed; z-index: 10; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); display: flex; gap: 8px; align-items: center; }\n.theme { width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--line); background: var(--card); box-shadow: var(--float); color: var(--ink-2); }\n.copy { font-size: 14px; font-weight: 550; line-height: 1; padding: 13px 16px; border-radius: 99px; border: 0; background: var(--ink); color: var(--paper); box-shadow: var(--float); }\n.copy:disabled { background: var(--sunk); color: var(--ink-3); border: 1px solid var(--line); cursor: default; }\n\n@media (max-width: 900px) {\n  .page { grid-template-columns: minmax(0, 1fr); gap: 0; padding: 0 16px 110px; }\n  .rail { position: static; max-height: none; overflow: visible; padding: 14px 0 6px; border-bottom: 1px solid var(--line); }\n  h1 { font-size: 20px; margin-bottom: 4px; }\n  .big { font: 600 15px/1.4 var(--sans); margin: 0; } .big small { font-size: 13px; }\n  .chips { position: static; }\n  .feed { padding-top: 16px; }\n  .ev { grid-template-columns: 40px 22px minmax(0, 1fr); gap: 0 8px; }\n  .ev::before { left: 58px; }\n  .ev .ico { width: 22px; height: 22px; font-size: 11px; }\n}\n@media (max-width: 480px) {\n  .ev { grid-template-columns: 22px minmax(0, 1fr); }\n  .ev > time { display: none; }\n  .ev::before { left: 11px; }\n  .item .top time { display: inline; }\n  .bar { left: 16px; }\n  .copy { flex: 1; }\n}\n</style>\n</head>\n<body>\n<div id=\"app\"></div>\n<script type=\"application/json\" id=\"status\">\n{\"branch\":\"\",\"journal\":\"\",\"builtAt\":\"\",\"lang\":\"en\",\"rows\":[]}\n</script>\n<script>\nconst S = JSON.parse(document.getElementById('status').textContent);\nconst LIVE_MS = 15 * 60e3;\nconst LABELS = {\n  en: {\n    locale: 'en-GB',\n    title: 'jig task status',\n    branch: 'branch',\n    live: ago => `live, last row ${ago}`,\n    quiet: ago => `no rows ${ago}`,\n    built: at => `page built at ${at}, rebuild: jig task-status open`,\n    stepsDone: total => `/ ${total} steps done`,\n    fromRun: run => `from run: ${run}`,\n    steps: 'Steps',\n    runs: 'Runs in this journal',\n    agents: 'Agents',\n    model: 'Model',\n    effort: 'Effort',\n    runItem: (at, count) => `${at}, ${count} rows`,\n    theme: 'Light or dark theme',\n    open: 'Open questions',\n    taken: 'went with',\n    answerLabel: question => `Answer to: ${question}`,\n    answerPlaceholder: 'Your answer',\n    answerHint: 'Click to answer',\n    copy: 'Copy answers',\n    copied: n => `copied (${n})`,\n    copyFailed: 'copy failed',\n    answersFor: title => `Answers for run \"${title}\":`,\n    journal: 'Journal',\n    all: 'All',\n    decisions: 'Decisions',\n    stepRows: 'Steps',\n    questions: 'Questions',\n    start: 'run start',\n    why: 'why',\n    evidence: 'evidence',\n    nothing: 'Nothing yet.',\n    justNow: 'just now',\n    minAgo: m => `${m} min ago`,\n    hoursAgo: (h, m) => `${h} h ${m} min ago`,\n    daysAgo: d => `${d} d ago`,\n  },\n  ru: {\n    locale: 'ru-RU',\n    title: '\u0421\u0442\u0430\u0442\u0443\u0441 \u0437\u0430\u0434\u0430\u0447\u0438 jig',\n    branch: '\u0432\u0435\u0442\u043A\u0430',\n    live: ago => `\u0436\u0438\u0432\u043E\u0439, \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044F\u044F \u0441\u0442\u0440\u043E\u043A\u0430 ${ago}`,\n    quiet: ago => `\u043D\u0435\u0442 \u0441\u0442\u0440\u043E\u043A ${ago}`,\n    built: at => `\u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430 \u0441\u043E\u0431\u0440\u0430\u043D\u0430 \u0432 ${at}, \u043F\u0435\u0440\u0435\u0441\u043E\u0431\u0440\u0430\u0442\u044C: jig task-status open --lang ru`,\n    stepsDone: total => `/ ${total} \u0448\u0430\u0433\u043E\u0432 \u0433\u043E\u0442\u043E\u0432\u043E`,\n    fromRun: run => `\u0438\u0437 \u043F\u0440\u043E\u0433\u043E\u043D\u0430: ${run}`,\n    steps: '\u0428\u0430\u0433\u0438',\n    runs: '\u041F\u0440\u043E\u0433\u043E\u043D\u044B \u0432 \u0436\u0443\u0440\u043D\u0430\u043B\u0435',\n    agents: '\u0410\u0433\u0435\u043D\u0442\u044B',\n    model: '\u041C\u043E\u0434\u0435\u043B\u044C',\n    effort: '\u0413\u043B\u0443\u0431\u0438\u043D\u0430 \u0440\u0430\u0441\u0441\u0443\u0436\u0434\u0435\u043D\u0438\u044F',\n    runItem: (at, count) => `${at}, \u0441\u0442\u0440\u043E\u043A: ${count}`,\n    theme: '\u0421\u0432\u0435\u0442\u043B\u0430\u044F \u0438\u043B\u0438 \u0442\u0451\u043C\u043D\u0430\u044F \u0442\u0435\u043C\u0430',\n    open: '\u041E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u0432\u043E\u043F\u0440\u043E\u0441\u044B',\n    taken: '\u0432\u044B\u0431\u0440\u0430\u043D\u043E',\n    answerLabel: question => `\u041E\u0442\u0432\u0435\u0442 \u043D\u0430: ${question}`,\n    answerPlaceholder: '\u0412\u0430\u0448 \u043E\u0442\u0432\u0435\u0442',\n    answerHint: '\u041D\u0430\u0436\u043C\u0438\u0442\u0435, \u0447\u0442\u043E\u0431\u044B \u043E\u0442\u0432\u0435\u0442\u0438\u0442\u044C',\n    copy: '\u0421\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u043E\u0442\u0432\u0435\u0442\u044B',\n    copied: n => `\u0441\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u043E (${n})`,\n    copyFailed: '\u043D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0441\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C',\n    answersFor: title => `\u041E\u0442\u0432\u0435\u0442\u044B \u043F\u043E \u043F\u0440\u043E\u0433\u043E\u043D\u0443 \xAB${title}\xBB:`,\n    journal: '\u0416\u0443\u0440\u043D\u0430\u043B',\n    all: '\u0412\u0441\u0451',\n    decisions: '\u0420\u0435\u0448\u0435\u043D\u0438\u044F',\n    stepRows: '\u0428\u0430\u0433\u0438',\n    questions: '\u0412\u043E\u043F\u0440\u043E\u0441\u044B',\n    start: '\u043D\u0430\u0447\u0430\u043B\u043E \u043F\u0440\u043E\u0433\u043E\u043D\u0430',\n    why: '\u043F\u043E\u0447\u0435\u043C\u0443',\n    evidence: '\u0434\u043E\u043A\u0430\u0437\u0430\u0442\u0435\u043B\u044C\u0441\u0442\u0432\u043E',\n    nothing: '\u041F\u043E\u043A\u0430 \u043F\u0443\u0441\u0442\u043E.',\n    justNow: '\u0442\u043E\u043B\u044C\u043A\u043E \u0447\u0442\u043E',\n    minAgo: m => `${m} \u043C\u0438\u043D \u043D\u0430\u0437\u0430\u0434`,\n    hoursAgo: (h, m) => `${h} \u0447 ${m} \u043C\u0438\u043D \u043D\u0430\u0437\u0430\u0434`,\n    daysAgo: d => `${d} \u0434\u043D \u043D\u0430\u0437\u0430\u0434`,\n  },\n};\nconst lang = Object.hasOwn(LABELS, S.lang) ? S.lang : 'en';\nconst L = LABELS[lang];\nconst esc = s => String(s ?? '').replace(/[&<>\"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;'}[c]));\nconst hm = t => {\n  const d = new Date(t);\n  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(L.locale, {hour: '2-digit', minute: '2-digit'});\n};\nconst dayHm = t => {\n  const d = new Date(t);\n  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(L.locale, {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'});\n};\nconst ago = t => {\n  const m = Math.round((Date.now() - new Date(t)) / 60e3);\n  return m < 1 ? L.justNow : m < 60 ? L.minAgo(m) : m < 1440 ? L.hoursAgo(Math.floor(m / 60), m % 60) : L.daysAgo(Math.floor(m / 1440));\n};\n\nconst kindOf = row => row.phase === 'start' ? 'start' : row.phase === 'step' ? 's' : row.phase === 'question' ? 'q' : 'd';\nconst toneOf = result => {\n  if (/\\b(reverted|blocked|failed|fail|red|not verified|inconclusive)\\b/i.test(result)) return 'red';\n  if (/\\b(kept|done|verified|green|passed|pass|answered)\\b/i.test(result)) return 'green';\n  if (/^(open|active)\\b/i.test(result)) return 'accent';\n  return '';\n};\nconst SKIPPED_WORDS = ['skip', 'skipped', 'superseded', 'dropped', 'cancelled', 'canceled'];\nconst stepStatus = result => {\n  const word = (/^\\s*(\\w+)/.exec(result) || [])[1]?.toLowerCase();\n  if (SKIPPED_WORDS.includes(word)) return 'skipped';\n  return ['done', 'active', 'blocked'].includes(word) ? word : 'todo';\n};\nconst latestBy = rows => [...rows.reduce((map, row) => map.set(row.decision, row), new Map()).values()];\n\nconst rows = S.rows;\nconst starts = rows.map((row, i) => ({row, i})).filter(({row}) => row.phase === 'start');\nconst runFrom = starts.length ? starts[starts.length - 1].i : 0;\nconst runRows = rows.slice(runFrom);\nconst title = starts.length ? starts[starts.length - 1].row.decision : L.title;\nconst last = rows[rows.length - 1];\nconst isLive = last !== undefined && Date.now() - new Date(last.ts) < LIVE_MS;\nconst isUnclosed = status => status === 'todo' || status === 'active' || status === 'blocked';\nconst runTitleAt = i => starts.filter(start => start.i <= i).at(-1)?.row.decision ?? '';\nconst stepsIn = (from, to) => latestBy(rows.slice(from, to).map((row, k) => ({...row, at: from + k})).filter(row => row.phase === 'step'))\n  .map(row => ({...row, status: stepStatus(row.result)}));\nconst runSteps = stepsIn(runFrom, rows.length);\nconst runStepTitles = new Set(runSteps.map(s => s.decision));\nconst carriedSteps = stepsIn(0, runFrom).filter(s => isUnclosed(s.status) && !runStepTitles.has(s.decision))\n  .map(s => ({...s, run: runTitleAt(s.at) || dayHm(s.ts)}));\nconst steps = [...carriedSteps, ...runSteps];\nconst counted = steps.filter(s => s.status !== 'skipped');\nconst done = counted.filter(s => s.status === 'done').length;\nconst openQuestions = latestBy(runRows.filter(row => row.phase === 'question')).filter(row => row.result === '' || /^open\\b/i.test(row.result));\nconst runs = (starts.length && starts[0].i === 0 ? starts : [{row: rows[0], i: 0}, ...starts]).filter(({row}) => row !== undefined)\n  .map(({row, i}, n, all) => ({row, count: (all[n + 1]?.i ?? rows.length) - i}));\n\nconst link = text => /^https?:\\/\\/\\S+$/.test(text) ? `<a href=\"${esc(text)}\">${esc(text)}</a>` : esc(text);\nconst rowItem = row => {\n  const tone = toneOf(row.result);\n  const tags = [\n    row.phase === 'start' ? `<span class=\"pill\">${L.start}</span>` : `<span class=\"pill\">${esc(row.phase)}</span>`,\n    row.result ? `<span class=\"pill ${tone}\">${esc(row.result)}</span>` : '',\n  ].join('');\n  const extra = [[L.why, row.why, esc], [L.evidence, row.evidence, link]].filter(([, v]) => v);\n  const more = extra.length ? `<dl>${extra.map(([k, v, show]) => `<dt>${k}</dt><dd>${show(v)}</dd>`).join('')}</dl>` : '';\n  const reverted = /\\breverted\\b/i.test(row.result) ? ' reverted' : '';\n  return `<div class=\"item${reverted}\"><div class=\"top\"><time>${hm(row.ts)}</time>${tags}</div><p>${esc(row.decision)}</p>${more}</div>`;\n};\nconst ICON = {d: '\u25C6', s: '\u2713', q: '?', start: '\u25B6'};\nconst counts = {d: 0, s: 0, q: 0, start: 0};\nfor (const row of rows) counts[kindOf(row)]++;\nconst FILTERS = [['all', L.all, rows.length], ['d', L.decisions, counts.d], ['s', L.stepRows, counts.s], ['q', L.questions, counts.q]];\nconst savedFilter = localStorage.getItem('jig-task-status-filter');\nconst filter = FILTERS.some(([k, , count]) => k === savedFilter && count) ? savedFilter : 'all';\n\nconst stepNote = s => [s.result, s.run ? L.fromRun(s.run) : ''].filter(Boolean).join(' \xB7 ');\nconst stepLine = s => `<li class=\"${s.status}\"><i class=\"dot ${s.status}\"></i><div>${esc(s.decision)}${stepNote(s) ? `<small>${esc(stepNote(s))}</small>` : ''}</div></li>`;\nconst askCard = (q, i) => `<section class=\"ask\" data-i=\"${i}\" tabindex=\"0\" aria-expanded=\"${Boolean(drafts[i])}\" title=\"${L.answerHint}\"><div class=\"k\">${dayHm(q.ts)}</div><p class=\"q\">${esc(q.decision)}</p>${q.why ? `<p class=\"def\">${L.taken}: ${esc(q.why)}</p>` : ''}\n  <textarea class=\"reply\" rows=\"2\" placeholder=\"${L.answerPlaceholder}\" aria-label=\"${esc(L.answerLabel(q.decision))}\"${drafts[i] ? '' : ' hidden'}></textarea></section>`;\n\nconst draftKey = q => `jig-task-status-answer:${location.pathname}:${q.ts}:${q.decision}`;\nconst readDraft = q => {\n  try {\n    return localStorage.getItem(draftKey(q)) ?? '';\n  } catch {\n    return '';\n  }\n};\nconst drafts = openQuestions.map(readDraft);\nconst answersText = () => {\n  const items = openQuestions\n    .map((q, i) => ({q, answer: String(drafts[i] ?? '').trim()}))\n    .filter(item => item.answer !== '')\n    .map(({q, answer}) => `${q.decision}\\n\u2192 ${answer}`);\n  return {count: items.length, text: items.length ? `${L.answersFor(title)}\\n\\n${items.join('\\n\\n')}` : ''};\n};\nconst COPIED_MS = 2500;\n\nconst agentTree = agents => {\n  const children = new Map(agents.map(a => [a.id, []]));\n  const roots = [];\n  for (const agent of agents) (children.get(agent.parent) ?? roots).push(agent);\n  const seen = new Set();\n  const draw = a => {\n    if (seen.has(a.id)) return '';\n    seen.add(a.id);\n    const list = children.get(a.id).map(draw).join('');\n    const times = [a.startedAt, a.stoppedAt].map(ts => ts ? hm(ts) : '\u2014').join(' \u2192 ');\n    const seconds = (Date.parse(a.stoppedAt) - Date.parse(a.startedAt)) / 1000;\n    const elapsed = seconds >= 0 ? new Intl.NumberFormat(L.locale, {style: 'unit', unit: 'second'}).format(seconds) : '';\n    const details = [times, elapsed, esc(a.id), a.parent && !children.has(a.parent) && '\u2191 ' + esc(a.parent),\n      a.model && L.model + ' ' + esc(a.model), a.effort && L.effort + ' ' + esc(a.effort)].filter(Boolean);\n    return `<li><strong>${esc(a.responsibility || a.id)}</strong><div class=\"mono\">${details.join(' \xB7 ')}</div>${list ? '<ol>' + list + '</ol>' : ''}</li>`;\n  };\n  return [...roots, ...agents].map(draw).join('');\n};\n\ndocument.documentElement.lang = lang;\nconst theme = localStorage.getItem('jig-task-status-theme');\ndocument.body.classList.toggle('light', theme === 'light');\ndocument.body.classList.toggle('dark', theme === 'dark');\ndocument.title = title;\ndocument.getElementById('app').innerHTML = `<div class=\"page\">\n  <aside class=\"rail\">\n    <h1>${esc(title)}</h1>\n    <p class=\"meta mono\"><span>${L.branch} ${esc(S.branch)}</span>${last ? `<span class=\"live\"><i class=\"dot ${isLive ? 'done' : 'blocked'}\"></i>${isLive ? L.live(ago(last.ts)) : L.quiet(ago(last.ts))}</span>` : ''}</p>\n    ${steps.length ? `<p class=\"big\">${done}<small> ${L.stepsDone(counted.length)}</small></p>\n    <div class=\"seg\">${counted.map(s => `<i class=\"${s.status}\" title=\"${esc(s.decision)}\"></i>`).join('')}</div>\n    <ol class=\"line\" aria-label=\"${L.steps}\">${steps.map(stepLine).join('')}</ol>` : ''}\n    ${runs.length > 1 ? `<ol class=\"runs\" aria-label=\"${L.runs}\"><li><b>${L.runs}</b></li>${runs.map(({row, count}) => `<li>${esc(row.phase === 'start' ? row.decision : row.phase)} \xB7 ${L.runItem(dayHm(row.ts), count)}</li>`).join('')}</ol>` : ''}\n    <p class=\"runs mono\">${L.built(dayHm(S.builtAt))}<br>${esc(S.journal)}</p>\n  </aside>\n  <main class=\"feed\" data-f=\"${filter}\">\n    ${openQuestions.length ? `<section class=\"inbox\"><h2>${L.open} <span class=\"pill accent\">${openQuestions.length}</span></h2>${openQuestions.map(askCard).join('')}</section>` : ''}\n    ${S.agents?.length ? `<section class=\"inbox agents\"><h2>${L.agents} <span class=\"pill\">${S.agents.length}</span></h2><ol>${agentTree(S.agents)}</ol></section>` : ''}\n    <h2>${L.journal}</h2>\n    ${rows.length ? `<div class=\"chips\" role=\"toolbar\">${FILTERS.filter(([, , count]) => count).map(([k, label, count]) => `<button type=\"button\" data-f=\"${k}\" aria-pressed=\"${filter === k}\">${label} \xB7 ${count}</button>`).join('')}</div>\n    ${[...rows].reverse().map(row => `<div class=\"ev ${kindOf(row)}\"><time>${hm(row.ts)}</time><span class=\"ico\">${ICON[kindOf(row)]}</span>${rowItem(row)}</div>`).join('')}` : `<p class=\"empty\">${L.nothing}</p>`}\n  </main>\n</div>\n<div class=\"bar\"><button class=\"theme\" type=\"button\" aria-label=\"${L.theme}\">&#9680;</button>${openQuestions.length ? `<button class=\"copy\" type=\"button\">${L.copy}</button>` : ''}</div>`;\n\nconst copyButton = document.querySelector('.copy');\nconst refreshCopy = () => {\n  if (copyButton) copyButton.disabled = answersText().count === 0;\n};\n\nconst writeClipboard = async text => {\n  try {\n    await navigator.clipboard.writeText(text);\n    return true;\n  } catch {\n    const area = document.createElement('textarea');\n    area.value = text;\n    area.setAttribute('readonly', '');\n    area.style.position = 'fixed';\n    area.style.opacity = '0';\n    document.body.append(area);\n    area.select();\n    const isCopied = document.execCommand('copy');\n    area.remove();\n    return isCopied;\n  }\n};\n\nfor (const box of document.querySelectorAll('.ask')) {\n  const i = Number(box.dataset.i);\n  const q = openQuestions[i];\n  const reply = box.querySelector('.reply');\n  reply.value = drafts[i];\n  const showReply = () => {\n    if (!reply.hidden) return;\n    reply.hidden = false;\n    box.setAttribute('aria-expanded', 'true');\n    reply.focus();\n  };\n  box.addEventListener('click', showReply);\n  box.addEventListener('keydown', event => {\n    if (event.target === box && (event.key === 'Enter' || event.key === ' ')) {\n      event.preventDefault();\n      showReply();\n    }\n  });\n  reply.addEventListener('input', () => {\n    drafts[i] = reply.value;\n    try {\n      if (reply.value.trim() === '') localStorage.removeItem(draftKey(q));\n      else localStorage.setItem(draftKey(q), reply.value);\n    } catch {}\n    refreshCopy();\n  });\n}\n\nrefreshCopy();\ncopyButton?.addEventListener('click', async () => {\n  const {text, count} = answersText();\n  if (count === 0) return;\n  const isCopied = await writeClipboard(text);\n  copyButton.textContent = isCopied ? L.copied(count) : L.copyFailed;\n  setTimeout(() => { copyButton.textContent = L.copy; }, COPIED_MS);\n});\n\nfor (const chip of document.querySelectorAll('.chips button')) {\n  chip.addEventListener('click', () => {\n    document.querySelector('.feed').dataset.f = chip.dataset.f;\n    for (const other of document.querySelectorAll('.chips button')) other.setAttribute('aria-pressed', String(other === chip));\n    localStorage.setItem('jig-task-status-filter', chip.dataset.f);\n  });\n}\n\ndocument.querySelector('.theme').addEventListener('click', () => {\n  const isDark = getComputedStyle(document.body).colorScheme === 'dark';\n  const next = isDark ? 'light' : 'dark';\n  document.body.classList.toggle('light', next === 'light');\n  document.body.classList.toggle('dark', next === 'dark');\n  localStorage.setItem('jig-task-status-theme', next);\n});\n</script>\n</body>\n</html>\n";

// src/task-status/agents.ts
var agentRow = (result, id, responsibility, details = {}) => ({
  phase: "agent",
  decision: id,
  why: responsibility,
  evidence: JSON.stringify(details),
  result
});
var isAgentRow = (row) => row.phase === "agent" && (row.result === "start" || row.result === "stop") && row.evidence.startsWith("{");
var agentsOf = (rows2) => {
  const agents = /* @__PURE__ */ new Map();
  for (const row of rows2) {
    if (!isAgentRow(row)) continue;
    let details;
    try {
      details = JSON.parse(row.evidence);
    } catch {
      continue;
    }
    if (!isObject(details)) continue;
    const id = row.decision;
    const agent = agents.get(id) ?? { id };
    if (row.result === "start") {
      agent.startedAt ??= row.ts;
      if (row.why) agent.responsibility = row.why;
    } else {
      agent.stoppedAt ??= row.ts;
    }
    for (const key of ["parent", "model", "effort"]) {
      const value = details[key];
      if (typeof value === "string" && value) agent[key] = value;
    }
    agents.set(id, agent);
  }
  return [...agents.values()];
};

// src/task-status/task-status.ts
var COLUMNS = ["ts", "phase", "decision", "why", "evidence", "result"];
var START_PHASE = "start";
var STEP_PHASE = "step";
var TODO_RESULT = "todo";
var PAGE_LANGS = ["en", "ru"];
var ACTIVE_JOURNAL_MAX_AGE_MS = 12 * 60 * 60 * 1e3;
var EXIT_NOT_MET = 1;
var EXIT_USAGE = 2;
var HEADER = COLUMNS.join("	");
var DATA_BLOCK = /(<script type="application\/json" id="status">)([\s\S]*?)(<\/script>)/;
var LOG_FLAGS = /* @__PURE__ */ new Map([
  ["--why", "why"],
  ["--evidence", "evidence"],
  ["--result", "result"]
]);
var LOG_USAGE = "usage: task-status log <phase> <decision> [--why <text>] [--evidence <text>] [--result <text>]";
var PLAN_USAGE = "usage: task-status plan <step> [<step>...]";
var AGENT_USAGE = "usage: task-status agent start <id> <responsibility> | stop <id> [--parent <id>] [--model <model>] [--effort <effort>]";
var TaskStatusFailure = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
  code;
};
var usage = (message) => new TaskStatusFailure(EXIT_USAGE, message);
var branchDirName = (projectRoot) => {
  const branch2 = gitCurrentBranch(projectRoot);
  if (branch2 !== void 0) return branch2.replace(/[^A-Za-z0-9._-]/g, "_");
  return `detached-${gitShortSha(projectRoot) ?? "none"}`;
};
var journalLocation = (projectRoot) => {
  const branch2 = branchDirName(projectRoot);
  const dir2 = join25(jigPaths(projectRoot).runs, branch2);
  return { branch: branch2, journal: join25(dir2, "task-status.tsv"), page: join25(dir2, "task-status.html") };
};
var cleanCell = (value) => value.replace(/\r\n|[\t\n\r]/g, " ").trim();
var formatRow = (row) => COLUMNS.map((column) => cleanCell(row[column])).join("	");
var parseLine = (line) => {
  const [ts2 = "", phase = "", decision = "", why = "", evidence = "", ...result] = line.split("	");
  return { ts: ts2, phase, decision, why, evidence, result: result.join(" ") };
};
var parseJournal = (text6) => text6.split("\n").map((line) => line.replace(/\r$/, "")).filter((line) => line.trim() !== "" && line !== HEADER).map(parseLine);
var readText4 = (path2) => {
  try {
    return readFileSync24(path2, "utf8");
  } catch {
    return void 0;
  }
};
var readJournalRows = (path2) => {
  const text6 = readText4(path2);
  return text6 === void 0 ? void 0 : parseJournal(text6);
};
var appendRow = (path2, input, now) => {
  const row = {
    ts: now.toISOString(),
    phase: cleanCell(input.phase),
    decision: cleanCell(input.decision),
    why: cleanCell(input.why ?? ""),
    evidence: cleanCell(input.evidence ?? ""),
    result: cleanCell(input.result ?? "")
  };
  mkdirSync10(dirname12(path2), { recursive: true });
  const isFresh = (readText4(path2) ?? "").trim() === "";
  appendFileSync3(path2, `${isFresh ? `${HEADER}
` : ""}${formatRow(row)}
`);
  return row;
};
var isActive = (rows2, now) => {
  const last = rows2.at(-1);
  if (last === void 0) return false;
  return now.getTime() - Date.parse(last.ts) < ACTIVE_JOURNAL_MAX_AGE_MS;
};
var readActiveJournal = (projectRoot, now = /* @__PURE__ */ new Date()) => {
  const location2 = journalLocation(projectRoot);
  const rows2 = readJournalRows(location2.journal);
  if (rows2 === void 0 || !isActive(rows2, now)) return void 0;
  return { rows: rows2, journal: toSlash(location2.journal) };
};
var logToActiveJournal = (projectRoot, input, now = /* @__PURE__ */ new Date()) => {
  const location2 = journalLocation(projectRoot);
  const rows2 = readJournalRows(location2.journal);
  if (rows2 === void 0 || !isActive(rows2, now)) return false;
  if (input.phase === "agent" && input.result === "stop" && !currentRunRows(rows2).some((row) => isAgentRow(row) && row.decision === input.decision && row.result === "start")) return false;
  appendRow(location2.journal, input, now);
  return true;
};
var lastStart = (rows2) => rows2.findLast((row) => row.phase === START_PHASE);
var activeRunContext = (projectRoot, now = /* @__PURE__ */ new Date()) => {
  const active = readActiveJournal(projectRoot, now);
  const last = active?.rows.at(-1);
  if (active === void 0 || last === void 0) return void 0;
  const start = lastStart(active.rows);
  const title = start === void 0 ? "" : ` "${start.decision}"`;
  return `jig: task-status run${title}, last row ${last.phase}: "${last.decision}", journal ${active.journal}`;
};
var parseLog = (args) => {
  const positional = [];
  const options = {};
  for (let index = 0; index < args.length; index++) {
    const token = args[index] ?? "";
    const key = LOG_FLAGS.get(token);
    if (key !== void 0) {
      const value = args[index + 1];
      if (value === void 0) throw usage(`${token} needs a value. ${LOG_USAGE}`);
      options[key] = value;
      index++;
      continue;
    }
    if (token.startsWith("--")) throw usage(`unknown option ${token}. ${LOG_USAGE}`);
    positional.push(token);
  }
  const [phase, decision, ...rest] = positional;
  const isComplete = phase !== void 0 && cleanCell(phase) !== "" && decision !== void 0 && cleanCell(decision) !== "";
  if (!isComplete || rest.length > 0) throw usage(LOG_USAGE);
  return { phase, decision, ...options };
};
var parseAgent = (args) => {
  const field = { type: "string" };
  try {
    const { values, positionals } = parseArgs2({ args, allowPositionals: true, options: { parent: field, model: field, effort: field } });
    const [action, id, responsibility] = positionals.map(cleanCell);
    if (id && values.parent !== id && Object.values(values).every((value) => value.trim())) {
      if (action === "start" && responsibility && positionals.length === 3) return agentRow(action, id, responsibility, values);
      if (action === "stop" && positionals.length === 2) return agentRow(action, id, "", values);
    }
  } catch (error) {
    throw usage(`${error instanceof Error ? error.message : String(error)}. ${AGENT_USAGE}`);
  }
  throw usage(AGENT_USAGE);
};
var parsePlan = (args) => {
  const titles = args.map(cleanCell);
  const isValid = titles.length > 0 && titles.every((title) => title !== "" && !title.startsWith("--"));
  if (!isValid) throw usage(PLAN_USAGE);
  return [...new Set(titles)];
};
var currentRunRows = (rows2) => rows2.slice(Math.max(0, rows2.findLastIndex((row) => row.phase === START_PHASE)));
var planSteps = (path2, titles, now) => {
  const known = new Set(
    currentRunRows(readJournalRows(path2) ?? []).filter((row) => row.phase === STEP_PHASE).map((row) => row.decision)
  );
  for (const title of titles) {
    if (!known.has(title)) appendRow(path2, { phase: STEP_PHASE, decision: title, result: TODO_RESULT }, now);
  }
};
var isPageLang = (value) => PAGE_LANGS.some((lang) => lang === value);
var OPEN_USAGE = "usage: task-status open [--lang en|ru] [--no-browser]";
var parseOpen = (args) => {
  const options = { lang: "en", isBrowser: true };
  for (let index = 0; index < args.length; index++) {
    const token = args[index];
    if (token === "--no-browser") {
      options.isBrowser = false;
      continue;
    }
    if (token !== "--lang") throw usage(OPEN_USAGE);
    const value = args[index + 1];
    if (!isPageLang(value)) throw usage(`--lang must be ${PAGE_LANGS.join(" or ")}, got ${value ?? "nothing"}`);
    options.lang = value;
    index++;
  }
  return options;
};
var browserCommand = (platform, path2) => {
  if (platform === "win32") return ["explorer.exe", path2];
  if (platform === "darwin") return ["open", path2];
  return ["xdg-open", path2];
};
var showInBrowserBestEffort = (path2) => {
  if (process.env["CI"] !== void 0) return;
  const [command = "", ...args] = browserCommand(process.platform, path2);
  try {
    const child = spawn3(command, args, { detached: true, stdio: "ignore" });
    child.on("error", () => void 0);
    child.unref();
  } catch {
    return;
  }
};
var renderPage = (data) => {
  const agents = agentsOf(currentRunRows(data.rows));
  const json = JSON.stringify(agents.length ? { ...data, agents } : data, null, 2).replace(/</g, "\\u003c");
  return template_default.replace(DATA_BLOCK, (_match, open, _body, close) => `${open}
${json}
${close}`);
};
var noJournal = (location2) => new TaskStatusFailure(EXIT_NOT_MET, `no task-status journal for branch ${location2.branch}, start one with: task-status log start "<task title>"`);
var openPage = (location2, args, now) => {
  const { lang, isBrowser } = parseOpen(args);
  const rows2 = readJournalRows(location2.journal);
  if (rows2 === void 0) throw noJournal(location2);
  const journal2 = toSlash(location2.journal);
  writeFileAtomic(location2.page, renderPage({ branch: location2.branch, journal: journal2, builtAt: now.toISOString(), lang, rows: rows2 }));
  if (isBrowser) showInBrowserBestEffort(location2.page);
  return toSlash(location2.page);
};
var SKIPPED_WORDS = /* @__PURE__ */ new Set(["skip", "skipped", "superseded", "dropped", "cancelled", "canceled"]);
var STEP_WORDS = /* @__PURE__ */ new Set(["done", "active", "blocked"]);
var UNCLOSED = /* @__PURE__ */ new Set(["todo", "active", "blocked"]);
var stepStatus = (result) => {
  const word = /^\s*(\w+)/.exec(result)?.[1]?.toLowerCase() ?? "";
  if (SKIPPED_WORDS.has(word)) return "skipped";
  return STEP_WORDS.has(word) ? word : TODO_RESULT;
};
var latestByDecision = (rows2) => [...new Map(rows2.map((row) => [row.decision, row])).values()];
var taskState = (location2, rows2) => {
  const runFrom = Math.max(0, rows2.findLastIndex((row) => row.phase === START_PHASE));
  const stepsOf = (from) => latestByDecision(from.filter((row) => row.phase === STEP_PHASE)).map((row) => ({ title: row.decision, status: stepStatus(row.result), result: row.result, at: row.ts }));
  const runSteps = stepsOf(rows2.slice(runFrom));
  const titles = new Set(runSteps.map((step) => step.title));
  const carried = stepsOf(rows2.slice(0, runFrom)).filter((step) => UNCLOSED.has(step.status) && !titles.has(step.title));
  const runRows = rows2.slice(runFrom);
  const start = rows2[runFrom]?.phase === START_PHASE ? rows2[runFrom] : void 0;
  return {
    branch: location2.branch,
    journal: toSlash(location2.journal),
    title: start?.decision ?? "",
    updatedAt: rows2.at(-1)?.ts ?? "",
    agents: agentsOf(runRows),
    steps: [...carried.map((step) => ({ ...step, carried: true })), ...runSteps],
    openQuestions: latestByDecision(runRows.filter((row) => row.phase === "question")).filter((row) => row.result === "" || /^open\b/i.test(row.result)).map((row) => ({ question: row.decision, why: row.why, at: row.ts })),
    decisions: runRows.filter((row) => row.phase !== START_PHASE && row.phase !== STEP_PHASE && row.phase !== "question" && !isAgentRow(row)).map(({ ts: ts2, ...row }) => ({ ...row, at: ts2 }))
  };
};
var dispatch = (args, now) => {
  const [sub, ...rest] = args;
  const projectRoot = resolveProjectRoot(process.cwd());
  const location2 = journalLocation(projectRoot);
  if (sub === "--json" && rest.length === 0) {
    const rows2 = readJournalRows(location2.journal);
    if (rows2 === void 0) throw noJournal(location2);
    return JSON.stringify(taskState(location2, rows2), null, 2);
  }
  const record2 = (write2) => {
    ensureJigDir(projectRoot);
    write2();
    return toSlash(location2.journal);
  };
  if (sub === "log" || sub === "agent") {
    const input = sub === "agent" ? parseAgent(rest) : parseLog(rest);
    return record2(() => appendRow(location2.journal, input, now));
  }
  if (sub === "plan") {
    const titles = parsePlan(rest);
    return record2(() => planSteps(location2.journal, titles, now));
  }
  if (sub === "open") return openPage(location2, rest, now);
  if (sub === "path") {
    if (readJournalRows(location2.journal) === void 0) throw noJournal(location2);
    return toSlash(location2.journal);
  }
  throw usage(`unknown task-status subcommand ${sub ?? "(none)"}, expected log, agent, plan, open, path or --json`);
};
var runTaskStatus = (args) => {
  try {
    process.stdout.write(`${dispatch(args, /* @__PURE__ */ new Date())}
`);
    return 0;
  } catch (error) {
    if (!(error instanceof TaskStatusFailure)) throw error;
    process.stderr.write(`jig: ${error.message}
`);
    return error.code;
  }
};

// src/tools/finding.ts
var POST_EDIT_LINE_LIMIT = 15;
var STOP_LINE_LIMIT = 20;
var formatFinding = (finding) => `${finding.file}:${finding.line} ${finding.rule} \u2192 ${finding.fix ?? finding.message}`;
var collapseFindings = (findings) => {
  const groups = /* @__PURE__ */ new Map();
  for (const finding of findings) {
    const key = `${finding.rule}\0${finding.file}`;
    const group = groups.get(key);
    if (group === void 0) {
      groups.set(key, { first: finding, count: 1 });
      continue;
    }
    group.count++;
    if (finding.line < group.first.line) {
      group.first = finding;
    }
  }
  return [...groups.values()].map(
    ({ first, count }) => count === 1 ? formatFinding(first) : `${formatFinding(first)} (\xD7${count})`
  );
};
var truncationLine = (hidden, pluginRoot) => `\u2026 ${hidden} more (run: node ${toSlash(pluginRoot)}/bin/jig.mjs check stop)`;
var limitLines = (lines2, limit, pluginRoot) => {
  if (lines2.length <= limit) return [...lines2];
  const kept = lines2.slice(0, limit - 1);
  return [...kept, truncationLine(lines2.length - kept.length, pluginRoot)];
};
var formatFindings = (findings, limit, pluginRoot) => limitLines(collapseFindings(findings), limit, pluginRoot);

// src/gates/custom.ts
var FILES_TOKEN2 = "{files}";
var PARSED_OK_CODES = [0, 1];
var MESSAGE_MAX = 200;
var checkRule = (check2) => `check/${check2.name}`;
var checkFiles = (check2, files) => {
  const matches = createMatcher(check2.files);
  return files.filter(matches);
};
var checkArgv = (projectRoot, check2, files) => {
  const [command = "", ...args] = expandToken(splitCommand(check2.run), FILES_TOKEN2, files);
  return [...resolveBin(projectRoot, [], command) ?? [command], ...args];
};
var firstLine2 = (text6) => text6.split("\n").map((line) => line.trim()).find((line) => line !== "")?.slice(0, MESSAGE_MAX) ?? "";
var exitFinding = (check2, file, output, code) => ({
  tool: check2.name,
  rule: checkRule(check2),
  severity: "error",
  file,
  line: 1,
  message: firstLine2(output) || `exit ${code}`
});
var withSeverity = (findings, level) => {
  if (level === "off") return [];
  return findings.map((finding) => ({ ...finding, severity: level === "warn" ? "warn" : finding.severity }));
};
var runCustomCheck = async (projectRoot, check2, files, timeoutMs) => {
  const argv = checkArgv(projectRoot, check2, files);
  const result = await run(argv, { cwd: projectRoot, timeoutMs });
  const tool = check2.name;
  if (result.timedOut) return { tool, findings: [], durationMs: result.durationMs, failure: `timeout after ${timeoutMs} ms` };
  if (result.error !== void 0) return { tool, findings: [], durationMs: result.durationMs, failure: result.error };
  const parse3 = outputParser(check2.format);
  if (check2.format === EXIT_FORMAT || parse3 === void 0) {
    const isClean2 = result.code === 0;
    const [file = ""] = files;
    const findings2 = isClean2 ? [] : [exitFinding(check2, file, result.stderr || result.stdout, result.code)];
    return { tool, findings: withSeverity(findings2, check2.level), durationMs: result.durationMs };
  }
  const settled = settleExit(
    { tool, argv, cwd: projectRoot, timeoutMs, okCodes: PARSED_OK_CODES, parse: (stdout) => parse3(stdout, projectRoot, projectRoot) },
    { code: result.code, output: result.stdout, errorOutput: result.stderr, durationMs: result.durationMs }
  );
  const findings = keepOnChangedLines(projectRoot, settled.findings).filter((finding) => finding.severity === "error");
  return { ...settled, findings: withSeverity(findings, check2.level) };
};

// src/gates/edit.ts
var EDIT_TOOL_TIMEOUT_MS = 5e3;
var applyLevel = (findings, level) => {
  if (level === "off") return [];
  if (level === "error") return [...findings];
  return findings.map((finding) => ({ ...finding, severity: "warn" }));
};
var applySetting = (findings, setting) => {
  const isIgnored2 = createMatcher(setting.ignoreRules);
  return applyLevel(
    findings.filter((finding) => !isIgnored2(finding.rule)),
    setting.level
  );
};
var toolSetting = (config, tool) => enabledSetting(config.tools, tool.name);
var toolFiles = (tool, files) => files.filter(createMatcher(tool.files));
var editRun = async (tool, plan, projectRoot, file) => {
  const setting = toolSetting(plan.config, tool);
  if (tool.edit === void 0 || setting === void 0 || toolFiles(tool, [file]).length === 0) return void 0;
  const result = await tool.edit(plan.tools, projectRoot, file, EDIT_TOOL_TIMEOUT_MS);
  return result === void 0 ? void 0 : { ...result, findings: applySetting(result.findings, setting) };
};
var customEditRun = (check2, projectRoot, file) => {
  if (check2.on !== "edit" || check2.level === "off" || checkFiles(check2, [file]).length === 0) return void 0;
  return runCustomCheck(projectRoot, check2, [file], EDIT_TOOL_TIMEOUT_MS);
};
var checkEdit = async (plan, projectRoot, file) => {
  const runs = await Promise.all([
    ...TOOLS.map((tool) => editRun(tool, plan, projectRoot, file)),
    ...plan.config.checks.map((check2) => customEditRun(check2, projectRoot, file))
  ]);
  return runs.filter((toolRun) => toolRun !== void 0);
};

// src/gates/stop.ts
var STOP_HARD_LIMIT_MS = 11e4;
var MAX_CONSECUTIVE_BLOCKS = 3;
var EXIT_FINDINGS = 1;
var EXIT_USAGE2 = 2;
var EXIT_INCOMPLETE = 3;
var MS_PER_S = 1e3;
var NONE = { type: "none" };
var isBlocking = (finding) => finding.severity === "error";
var failureNotes = (runs) => runs.filter((toolRun) => toolRun.failure !== void 0).map((toolRun) => ({ kind: "tool-failure", tool: toolRun.tool, message: toolRun.failure ?? "", durationMs: toolRun.durationMs }));
var timed = async (rule, body) => {
  const startedAt = Date.now();
  const { runs, findings } = await body();
  return { rule, runs, findings, durationMs: Date.now() - startedAt };
};
var createBudget = (startedAt) => {
  let isSpent = false;
  const take = (ownMs) => {
    const ms = Math.max(0, Math.min(ownMs, startedAt + STOP_HARD_LIMIT_MS - Date.now()));
    isSpent ||= ms === 0;
    return ms;
  };
  return { take, isSpent: () => isSpent };
};
var withTimeout = (budget, timeout) => timeout === void 0 ? budget : () => budget(timeout * MS_PER_S);
var toolStep = (tool, input, toolInput) => timed(tool.rule, async () => {
  const setting = toolSetting(input.plan.config, tool);
  const files = toolFiles(tool, toolInput.files);
  if (setting === void 0 || tool.stop === void 0 || files.length === 0) return { runs: [], findings: [] };
  const { runs, findings } = await tool.stop(input.plan.tools, { ...toolInput, files, budget: withTimeout(toolInput.budget, setting.timeout) });
  return { runs, findings: applySetting(findings, setting) };
});
var CUSTOM_CHECK_TIMEOUT_MS = 3e4;
var customStep = (check2, input, toolInput) => timed(checkRule(check2), async () => {
  const files = checkFiles(check2, toolInput.files);
  const timeoutMs = withTimeout(toolInput.budget, check2.timeout)(CUSTOM_CHECK_TIMEOUT_MS);
  if (check2.level === "off" || files.length === 0 || timeoutMs === 0) return { runs: [], findings: [] };
  const toolRun = await runCustomCheck(input.projectRoot, check2, files, timeoutMs);
  return { runs: [toolRun], findings: toolRun.findings };
});
var isStopTool = (tool) => tool.stop !== void 0;
var LOCK_BUSY = "the heavy checks lock is busy";
var incompleteReasons = (runs, isSpent) => [
  ...runs.flatMap((toolRun) => toolRun.failure === void 0 ? [] : [`${toolRun.tool} did not finish (${toolRun.failure})`]),
  ...isSpent ? [`the ${STOP_HARD_LIMIT_MS / MS_PER_S} s budget ran out`] : []
];
var incompleteFinding = (reasons) => ({
  tool: "jig",
  rule: "gate/incomplete",
  severity: "error",
  file: "",
  line: 0,
  message: `jig: the end-of-turn checks did not finish, so their result is unknown: ${reasons.join("; ")}. Run that tool on this turn's files yourself and fix its errors; a slow tool gets more time from "timeout" (seconds) on its entry in .jig/config.jsonc, which the user sets.`
});
var runStopChecks = async (input) => {
  const startedAt = Date.now();
  const budget = createBudget(startedAt);
  const notes = [];
  const steps = [];
  const isStopped = () => steps.some((step) => step.findings.some(isBlocking));
  const acquired = await acquireLock(jigPaths(input.projectRoot).heavyLock);
  if (acquired === void 0) {
    notes.push({ kind: "gate-skipped", tool: "jig", message: LOCK_BUSY });
  } else {
    const lock = { path: acquired.path, isTransferred: false };
    const transfer = (pid) => {
      transferLock(lock.path, pid);
      lock.isTransferred = true;
    };
    const toolInput = { projectRoot: input.projectRoot, files: input.diff.files, budget: budget.take, lock: { path: lock.path, transfer }, notes };
    try {
      const queue2 = [
        ...TOOLS.filter(isStopTool).map((tool) => () => toolStep(tool, input, toolInput)),
        ...input.plan.config.checks.filter((check2) => check2.on === "stop").map((check2) => () => customStep(check2, input, toolInput))
      ];
      for (const step of queue2) {
        if (isStopped()) break;
        steps.push(await step());
      }
    } finally {
      if (!lock.isTransferred) {
        acquired.release();
      }
    }
  }
  const findings = steps.flatMap((step) => step.findings);
  const runs = steps.flatMap((step) => step.runs);
  notes.push(...failureNotes(runs));
  const incomplete = incompleteReasons(runs, budget.isSpent());
  const blocking = [...findings.filter(isBlocking), ...incomplete.length === 0 ? [] : [incompleteFinding(incomplete)]];
  return { steps, findings, blocking, incomplete, isLockBusy: acquired === void 0, notes, durationMs: Date.now() - startedAt };
};
var findingsFingerprint = (findings) => createHash4("sha1").update(collapseFindings(findings).sort().join("\n")).digest("hex");
var blockReason = (blocking, pluginRoot) => {
  const toolLines = formatFindings(blocking.filter((finding) => finding.tool !== "jig"), STOP_LINE_LIMIT, pluginRoot);
  const jigLines = blocking.filter((finding) => finding.tool === "jig").map((finding) => finding.message);
  return [...toolLines, ...jigLines].join("\n");
};
var UNRESOLVED_WHY = "the stop hook fired again with no new edits since the last block";
var blockNotes = (blocking) => blocking.map((finding) => ({
  kind: "gate-block",
  tool: finding.tool,
  rule: finding.rule,
  file: finding.file,
  line: finding.line,
  message: finding.message
}));
var foreignChangeNotes = (files) => files.length === 0 ? [] : [{ kind: "foreign-change", tool: "jig", message: files.join(", ") }];
var editsOutsideOtherWorktrees = (projectRoot, edits) => {
  const projectWorktree = linkedWorktreeRoot(projectRoot);
  const isOwnByDir = /* @__PURE__ */ new Map();
  const isOwn = (path2) => {
    const dir2 = dirname13(join26(projectRoot, path2));
    let isOwnDir = isOwnByDir.get(dir2);
    if (isOwnDir === void 0) {
      const worktree = linkedWorktreeRoot(dir2);
      isOwnDir = worktree === void 0 || projectWorktree !== void 0 && samePath(worktree, projectWorktree);
      isOwnByDir.set(dir2, isOwnDir);
    }
    return isOwnDir;
  };
  return edits.filter((edit) => isOwn(edit.path));
};
var stopGate = async (input) => {
  const { projectRoot, pluginRoot, state } = input;
  const diff = turnDiff(projectRoot, state.snapshot, editsOutsideOtherWorktrees(projectRoot, state.edits), input.attributesShell);
  const foreignNotes = foreignChangeNotes(diff.foreign);
  const isQuiet = diff.files.length === 0 || diff.fingerprint === state.stop.lastGreenFingerprint;
  if (isQuiet) return { outcome: NONE, notes: foreignNotes };
  const isUnresolved = input.stopHookActive && diff.fingerprint === state.stop.lastBlockDiffFingerprint;
  if (isUnresolved) {
    logToActiveJournal(projectRoot, { phase: "gate", decision: "gate unresolved", why: UNRESOLVED_WHY });
    return { outcome: NONE, notes: [...foreignNotes, { kind: "gate-unresolved", tool: "jig", message: UNRESOLVED_WHY }] };
  }
  const plan = loadPlan(projectRoot, pluginRoot);
  const checks = await runStopChecks({ projectRoot, pluginRoot, plan, diff });
  if (checks.blocking.length === 0) {
    state.stop = { lastGreenFingerprint: diff.fingerprint, consecutiveBlocks: 0 };
    resetSnapshot(state, takeSnapshot(projectRoot));
    return { outcome: NONE, notes: [...foreignNotes, ...checks.notes, { kind: "gate-pass", tool: "jig", durationMs: checks.durationMs }] };
  }
  const fingerprint = findingsFingerprint(checks.blocking);
  const isRepeat = fingerprint === state.stop.lastBlockFingerprint;
  const consecutiveBlocks = isRepeat ? state.stop.consecutiveBlocks + 1 : 1;
  if (consecutiveBlocks > MAX_CONSECUTIVE_BLOCKS) {
    state.stop = { consecutiveBlocks: 0 };
    const [first] = checks.blocking;
    const giveUp = { kind: "gate-giveup", tool: "jig", durationMs: checks.durationMs, ...first && { rule: first.rule, file: first.file } };
    return { outcome: NONE, notes: [...foreignNotes, ...checks.notes, giveUp] };
  }
  state.stop = { ...state.stop, lastBlockFingerprint: fingerprint, consecutiveBlocks, lastBlockDiffFingerprint: diff.fingerprint };
  return {
    outcome: { type: "block", reason: blockReason(checks.blocking, pluginRoot) },
    notes: [...foreignNotes, ...checks.notes, ...blockNotes(checks.blocking)]
  };
};
var printFailures = (runs) => {
  for (const toolRun of runs) {
    if (toolRun.failure !== void 0) {
      process.stderr.write(`jig: ${toolRun.tool} failed (${toolRun.failure})
`);
    }
  }
};
var stopSummary = (checks, pluginRoot) => {
  const incomplete = [...checks.incomplete, ...checks.isLockBusy ? [LOCK_BUSY] : []];
  const lines2 = [
    ...formatFindings(checks.findings, STOP_LINE_LIMIT, pluginRoot),
    ...incomplete.length === 0 ? [] : [`incomplete: ${incomplete.join("; ")}`]
  ];
  if (checks.findings.some(isBlocking)) return { text: lines2.join("\n"), code: EXIT_FINDINGS };
  if (incomplete.length > 0) return { text: lines2.join("\n"), code: EXIT_INCOMPLETE };
  return { text: lines2.length === 0 ? "clean" : lines2.join("\n"), code: 0 };
};
var checkStopCommand = async (projectRoot, pluginRoot) => {
  const diff = turnDiff(projectRoot, {}, []);
  if (diff.files.length === 0) {
    process.stdout.write("clean\n");
    return 0;
  }
  const checks = await runStopChecks({ projectRoot, pluginRoot, plan: loadPlan(projectRoot, pluginRoot), diff });
  const summary = stopSummary(checks, pluginRoot);
  process.stdout.write(`${summary.text}
`);
  return summary.code;
};
var checkEditCommand = async (projectRoot, pluginRoot, file) => {
  if (file === void 0 || file === "") {
    process.stderr.write("jig: check edit needs a file\n");
    return EXIT_USAGE2;
  }
  const path2 = toProjectPath(projectRoot, file, process.cwd());
  const runs = await checkEdit(loadPlan(projectRoot, pluginRoot), projectRoot, path2);
  printFailures(runs);
  const findings = runs.flatMap((toolRun) => toolRun.findings);
  if (findings.length === 0) return 0;
  process.stdout.write(`${formatFindings(findings, POST_EDIT_LINE_LIMIT, pluginRoot).join("\n")}
`);
  return EXIT_FINDINGS;
};
var runCheck = (args) => {
  const [sub, file] = args;
  const projectRoot = resolveProjectRoot(process.cwd());
  const pluginRoot = resolvePluginRoot();
  if (sub === "stop") {
    ensureJigDir(projectRoot);
    return checkStopCommand(projectRoot, pluginRoot);
  }
  if (sub === "edit") {
    ensureJigDir(projectRoot);
    return checkEditCommand(projectRoot, pluginRoot, file);
  }
  process.stderr.write(`jig: unknown check ${sub ?? "(none)"}, expected edit or stop
`);
  return EXIT_USAGE2;
};

// src/hook/config-guard.ts
import { existsSync as existsSync14, readFileSync as readFileSync25 } from "node:fs";
import { isAbsolute as isAbsolute5, join as join27 } from "node:path";
var JIG_CONFIG = /(^|\/)\.jig\/config(\.local)?\.jsonc$/;
var OFF_VALUES = [false, "off"];
var isJigConfig = (file) => JIG_CONFIG.test(toSlash(file));
var applyEdits = (current, edits) => edits.reduce((text6, edit) => edit.before === "" || edit.before === text6 ? edit.after : text6.replace(edit.before, edit.after), current);
var parse = (text6) => {
  try {
    return parseJsonc(text6);
  } catch {
    return void 0;
  }
};
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var weakenedPaths = (before, after, path2) => {
  if (isRecord(before)) {
    if (after === void 0) return [`${path2} removed`];
    if (!isRecord(after)) return OFF_VALUES.includes(after) ? [`${path2} turned ${String(after)}`] : [];
    return Object.keys(before).flatMap((key) => weakenedPaths(before[key], after[key], path2 === "" ? key : `${path2}.${key}`));
  }
  if (OFF_VALUES.includes(before)) return [];
  if (OFF_VALUES.includes(after)) return [`${path2} turned ${String(after)}`];
  return after === void 0 && before !== void 0 && path2.split(".").length === 1 ? [`${path2} removed`] : [];
};
var configWeakening = (projectRoot, file, edits) => {
  if (!isJigConfig(file)) return [];
  const absolute = isAbsolute5(file) ? file : join27(projectRoot, file);
  const current = existsSync14(absolute) ? readFileSync25(absolute, "utf8") : "";
  const before = parse(current) ?? {};
  const after = parse(applyEdits(current, edits));
  return after === void 0 ? [] : weakenedPaths(before, after, "");
};
var weakeningQuestion = (file, changes) => `jig/config-guard: this edit of ${toSlash(file)} weakens jig's checks (${changes.join(", ")}). Only the user turns a check off: ask them, with the reason, before this edit runs.`;

// src/hook/forge.ts
import { resolve as resolve11 } from "node:path";

// src/pre-mr/open.ts
import { createHash as createHash5, randomUUID } from "node:crypto";
import { readFileSync as readFileSync26, rmSync as rmSync6, writeFileSync as writeFileSync7 } from "node:fs";
import { resolve as resolve10 } from "node:path";
var source = (cwd, requested) => {
  const result = git(["rev-parse", "--git-common-dir", "--git-dir", "--symbolic-full-name", "HEAD"], cwd);
  const [common, checkout, ref] = result.stdout.trim().split(/\r?\n/);
  if (!result.ok || !common || !checkout || !ref) return void 0;
  const literal = requested?.replace(/^(?:[^:]+:|refs\/heads\/)/, "");
  const branch2 = literal && !/^(?:HEAD|\$.*|%.*%)$/.test(literal) ? literal : ref.replace(/^refs\/heads\//, "");
  const dir2 = branch2 === "HEAD" ? checkout : common;
  const key = createHash5("sha256").update(branch2).digest("hex");
  return { branch: branch2, path: resolve10(cwd, dir2, "jig-pre-mr-" + key) };
};
var failure = (path2) => {
  try {
    return readFileSync26(path2, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return void 0;
    throw error;
  }
};
var preMrCheck = (root, factory = false, paths = []) => {
  const target = source(root);
  if (!target) throw new Error("pre-mr: cannot identify the source branch");
  const previous = failure(target.path);
  const needsFactory = factory || previous?.includes("factory");
  const scope2 = paths.length ? createHash5("sha256").update(JSON.stringify([...paths].sort())).digest("hex") : "full";
  const needsFull = scope2 === "full" || previous !== void 0 && !previous.endsWith(" " + scope2);
  const marker = [randomUUID(), needsFactory ? "factory" : "", needsFull ? "full" : scope2].join(" ");
  writeFileSync7(target.path, marker);
  return () => {
    if (needsFactory && !factory || needsFull && paths.length) return;
    if (source(root)?.path === target.path && failure(target.path) === marker) rmSync6(target.path);
  };
};
var openingProblem = (cwd, branch2) => {
  const target = source(cwd, branch2);
  if (!target) return void 0;
  const marker = failure(target.path);
  if (marker === void 0) return void 0;
  const rerun = "jig pre-mr" + (marker.includes("factory") ? " --factory" : "") + (marker.includes("full") ? " without a path filter" : "");
  return `jig/pre-mr: verification failed or is incomplete on ${target.branch}. Fix the problems and rerun ${rerun}. Only a person may approve opening this request despite the failed checks or open it manually.`;
};

// src/hook/forge.ts
var segments = function* (command) {
  const tokens = /#[^\n]*|'[^']*'|"(?:\\.|[^"\\])*"|[;|&()\n]|[^\s'";&|()]+/g;
  let words = [];
  for (const [part] of command.replace(/[\\`]\r?\n/g, " ").matchAll(tokens)) {
    if (part.startsWith("#")) continue;
    if (/^[;|&()\n]$/.test(part)) {
      if (words.length) yield words;
      words = [];
    } else words.push(part.replace(/^['"]|['"]$/g, ""));
  }
  if (words.length) yield words;
};
var option = (args, ...names) => {
  for (const [i, arg] of args.entries()) {
    if (names.includes(arg)) return args[i + 1];
    if (names.some((name) => arg.startsWith(name + "="))) return arg.slice(arg.indexOf("=") + 1) || args[i + 1];
  }
  return void 0;
};
var apiCreates = (args) => {
  const method = option(args, "--method", "-X") ?? args.find((word) => word.startsWith("-X"))?.slice(2);
  const post = method ? method.toUpperCase() === "POST" : args.some((word) => /^(?:-f|-F|--field|--raw-field|--input)(?:=|$)/.test(word));
  return post && args.some((word) => /\/(?:pulls|merge_requests)\/?(?:\?.*)?$/.test(word));
};
var creation = (words) => {
  if (words.includes("--help") || words.includes("-h") || words.includes("--dry-run")) return [];
  while (words[0] && /^(?:\w+=|(?:env|command|exec|then|do|if|sudo|\{)$)/.test(words[0])) words.shift();
  const program = words.shift()?.split(/[\\/]/).at(-1)?.toLowerCase().replace(/\.exe$/, "");
  if (program === "git") {
    const create = words.includes("push") && words.some((word, i) => /^(-o|--push-option=)merge_request\.create$/.test(word) || (word === "--push-option" || word === "-o") && words[i + 1] === "merge_request.create");
    if (!create || words.includes("-n")) return [];
    const refs = words.slice(words.indexOf("push") + 1).filter((word, i, args) => !word.startsWith("-") && !["-o", "--push-option"].includes(args[i - 1] ?? "")).slice(1);
    return refs.length ? refs.map((ref) => ref.replace(/^\+/, "").split(":")[0]) : [void 0];
  }
  if (program !== "gh" && program !== "glab") return [];
  const next = () => {
    while (words[0]?.startsWith("-")) {
      if (["--repo", "-R", "--hostname", "--host"].includes(words.shift() ?? "")) words.shift();
    }
    return words.shift();
  };
  const group = next();
  if (group === "api") {
    const field = words.find((word) => /^(head|source_branch)=/.test(word));
    return apiCreates(words) ? [field?.slice(field.indexOf("=") + 1)] : [];
  }
  if (group !== (program === "gh" ? "pr" : "mr")) return [];
  const operation = next();
  if (operation !== "create" && !(program === "glab" && operation === "new")) return [];
  return [program === "gh" ? option(words, "--head", "-H") : option(words, "--source-branch", "-s")];
};
var forgeProblem = (cwd, command, roleDenial, checking = false) => {
  if (!/(?:gh|glab|merge_request\.create)/i.test(command)) return void 0;
  let dir2 = cwd;
  for (const words of segments(command)) {
    if (/^(cd|set-location)$/i.test(words[0] ?? "")) {
      const path2 = /^(?:-path|-literalpath|--|\/d)$/i.test(words[1] ?? "") ? words[2] : words[1];
      if (path2) dir2 = resolve11(dir2, path2);
    }
    if (/^(?:.*[\\/])?(?:ba|z)?sh(?:\.exe)?$|^(?:.*[\\/])?(?:pwsh|powershell|cmd)(?:\.exe)?$/i.test(words[0] ?? "")) {
      const start = words.findIndex((word) => /^(?:-\w*c|-command|\/c)$/i.test(word));
      if (start >= 0) {
        const inner = forgeProblem(dir2, words.slice(start + 1).join(" "), roleDenial, checking);
        if (inner) return inner;
      }
    }
    if (words.includes("pre-mr") && words.some((word) => /(^|[\\/])jig(?:\.mjs)?$/.test(word))) checking = true;
    for (const source2 of creation(words)) {
      if (roleDenial) return roleDenial;
      if (checking) return "jig/pre-mr: run verification in its own call before opening a request so the hook can check the result.";
      const problem = openingProblem(dir2, source2);
      if (problem) return problem;
    }
  }
  return void 0;
};

// src/hook/role-guard.ts
import { readFileSync as readFileSync27 } from "node:fs";
import { join as join28 } from "node:path";
var EDIT_TOOL = /edit|write/i;
var canRoleEdit = (pluginRoot, role) => {
  if (!/^[\w-]+$/.test(role)) return true;
  try {
    const tools = parseFrontmatter(readFileSync27(join28(pluginRoot, "agents", `${role}.md`), "utf8"))?.data["tools"];
    return !Array.isArray(tools) || tools.some((tool) => EDIT_TOOL.test(tool));
  } catch {
    return true;
  }
};
var HIDDEN_SCENARIOS = /jig:hidden-scenarios|\bHID-\d+\b/;
var isImplementer = (role) => role === "implementer" || role === "lite-implementer";
var LEARNING_TRIAGE = "learning-triage";
var holdsHiddenScenarios = (text6) => HIDDEN_SCENARIOS.test(text6);
var ROLE_SHELL_RULES = {
  implementer: [
    { pattern: /\bgit\s+push\b/, reason: "the implementer never pushes: the runner publishes the branch after verification" },
    { pattern: /\b(gh|glab)\s+(pr|mr|issue|release|api)\b/, reason: "the implementer never merges or posts to a forge or a tracker: the runner does" }
  ],
  [LEARNING_TRIAGE]: [
    { pattern: /\bgit\s+(push|commit)\b/, reason: "learning-triage only proposes: the runner applies drop and strengthen, the owner approves the rest" },
    { pattern: /\b(gh|glab)\s+(issue|pr|mr)\s+(create|new|comment|edit|close|note)\b|\b(gh|glab)\s+api\b.*(-X|--method)\s*(POST|PUT|PATCH|DELETE)/i, reason: "learning-triage never posts: a harness issue is a draft the owner approves before the runner posts it" }
  ]
};
var roleShellDenial = (role, command) => {
  const policy = isImplementer(role) ? "implementer" : role;
  const rule = (policy === void 0 ? void 0 : ROLE_SHELL_RULES[policy])?.find(({ pattern }) => pattern.test(command));
  return rule === void 0 ? void 0 : `jig/role: ${rule.reason}. Leave it to the runner and say so in the report.`;
};
var HIDDEN_DENIAL = "jig/role: the brief holds hidden scenarios (jig:hidden-scenarios or HID-<n>). The implementer must never see them: send it the plan card and the visible Validation only.";

// src/hook/dispatch.ts
import { appendFileSync as appendFileSync4, existsSync as existsSync20 } from "node:fs";
import { basename as basename5, join as join35, resolve as resolve18 } from "node:path";

// src/adapters/agy.ts
import { existsSync as existsSync16, readFileSync as readFileSync30 } from "node:fs";
import { dirname as dirname15, join as join31, resolve as resolve15 } from "node:path";

// src/context/native.ts
import { dirname as dirname14, isAbsolute as isAbsolute6, join as join29, relative as relative7, resolve as resolve12 } from "node:path";
var CLAUDE_NAMES = ["CLAUDE.md", "CLAUDE.local.md"];
var CODEX_NAMES = ["AGENTS.override.md", "AGENTS.md"];
var OPENCODE_NAMES = ["AGENTS.md", "CLAUDE.md", "CONTEXT.md"];
var within = (root, path2) => {
  const rel = relative7(root, path2);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute6(rel);
};
var dirsBetween = (top, dir2) => {
  const dirs = [];
  for (let current = resolve12(dir2); within(top, current); current = dirname14(current)) dirs.unshift(current);
  return dirs;
};
var hasAny = (dir2, names) => names.some((name) => hasFile(dir2, name));
var claudeStart = (launchDir) => {
  const claude2 = chainFor(launchDir, CLAUDE_NAMES);
  if (claude2 === void 0) return [];
  if (claude2.rules.length > 0) return claude2.rules;
  return chainFor(launchDir, ["AGENTS.md"])?.rules ?? [];
};
var claudeOnRead = (file, launchDir) => expandImports(
  dirsBetween(launchDir, dirname14(resolve12(file))).flatMap((dir2) => {
    if (hasAny(dir2, CLAUDE_NAMES)) return CLAUDE_NAMES.filter((name) => hasFile(dir2, name)).map((name) => join29(dir2, name));
    return hasFile(dir2, "AGENTS.md") ? [join29(dir2, "AGENTS.md")] : [];
  })
);
var firstPerDir = (launchDir, names) => {
  const root = repoRootOf(launchDir);
  if (root === void 0) return [];
  return [root, ...dirsBetween(root, launchDir)].flatMap((dir2) => {
    const name = names.find((candidate) => hasFile(dir2, candidate));
    return name === void 0 ? [] : [join29(dir2, name)];
  });
};
var opencodeStart = (launchDir) => {
  const root = repoRootOf(launchDir) ?? resolve12(launchDir);
  const dirs = [root, ...dirsBetween(root, launchDir)];
  for (const name of OPENCODE_NAMES) {
    const files = dirs.filter((dir2) => hasFile(dir2, name)).map((dir2) => join29(dir2, name));
    if (files.length > 0) return files;
  }
  return [];
};
var opencodeOnRead = (file, launchDir) => dirsBetween(launchDir, dirname14(resolve12(file))).flatMap((dir2) => {
  const name = OPENCODE_NAMES.find((candidate) => hasFile(dir2, candidate));
  return name === void 0 ? [] : [join29(dir2, name)];
});
var NO_READ_LOADS = () => [];
var NATIVE_RULES = {
  claude: { atStart: claudeStart, onRead: claudeOnRead },
  codex: { atStart: (launchDir) => firstPerDir(launchDir, CODEX_NAMES), onRead: NO_READ_LOADS },
  opencode: { atStart: opencodeStart, onRead: opencodeOnRead },
  grok: { atStart: (launchDir) => chainFor(launchDir)?.rules ?? [], onRead: NO_READ_LOADS },
  agy: { atStart: (launchDir) => firstPerDir(launchDir, ["AGENTS.md"]), onRead: NO_READ_LOADS }
};

// src/context/touched.ts
import { existsSync as existsSync15 } from "node:fs";
import { basename as basename3, isAbsolute as isAbsolute7, resolve as resolve13 } from "node:path";
var MAX_TOKENS = 200;
var MAX_PATHS = 20;
var SEGMENTS = /[;|&\n]+/;
var TOKENS = /[\s<>()]+/;
var PATHLIKE = /[\\/]|\.[A-Za-z0-9]{1,8}$/;
var GIT_BASH_DRIVE = /^\/([A-Za-z])\/(.*)$/;
var PATCH_FILE = /^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm;
var MOVE_TO = /^\*\*\* Move to: (.+)$/gm;
var INTERPRETER = /^(node|npx|tsx|ts-node|deno|bun|python[0-9.]*|py|ruby|perl|bash|sh|zsh|pwsh|powershell|cmd)(\.exe)?$/i;
var unquote = (token) => token.replace(/^['"]+|['"]+$/g, "");
var fromFlag = (token) => {
  const at2 = token.indexOf("=");
  return token.startsWith("-") && at2 !== -1 ? token.slice(at2 + 1) : token;
};
var nativePath = (token) => {
  if (process.platform !== "win32") return token;
  const drive = GIT_BASH_DRIVE.exec(token);
  return drive === null ? token : `${drive[1]?.toUpperCase()}:/${drive[2]}`;
};
var argumentsOf = (segment) => {
  const tokens = segment.split(TOKENS).map(unquote).filter(Boolean);
  const program = tokens[0];
  if (program === void 0) return [];
  const rest = tokens.slice(1);
  if (!INTERPRETER.test(basename3(program))) return rest;
  const script = rest.findIndex((token) => !token.startsWith("-"));
  return script === -1 ? rest : rest.filter((_, index) => index !== script);
};
var pathsInCommand = (command, cwd) => {
  const found = /* @__PURE__ */ new Set();
  const tokens = command.split(SEGMENTS).flatMap(argumentsOf).slice(0, MAX_TOKENS);
  for (const raw of tokens) {
    const token = nativePath(fromFlag(raw));
    if (token === "" || token.startsWith("-") || token.includes("://") || !PATHLIKE.test(token)) continue;
    const absolute = isAbsolute7(token) ? token : resolve13(cwd, token);
    if (existsSync15(absolute)) found.add(absolute);
    if (found.size >= MAX_PATHS) break;
  }
  return [...found];
};
var pathsInPatch = (patch, cwd) => {
  const paths = [...patch.matchAll(PATCH_FILE), ...patch.matchAll(MOVE_TO)].map((match) => (match[1] ?? "").trim());
  return [...new Set(paths.filter(Boolean).map((path2) => isAbsolute7(path2) ? path2 : resolve13(cwd, path2)))];
};

// src/adapters/shared.ts
import { readFileSync as readFileSync29 } from "node:fs";
import { isAbsolute as isAbsolute8, resolve as resolve14 } from "node:path";

// src/adapters/session-root.ts
import { mkdirSync as mkdirSync11, readdirSync as readdirSync10, readFileSync as readFileSync28, rmSync as rmSync7, statSync as statSync9, writeFileSync as writeFileSync8 } from "node:fs";
import { tmpdir } from "node:os";
import { join as join30 } from "node:path";
var dir = () => join30(tmpdir(), "jig-session-roots");
var fileOf = (sessionId) => join30(dir(), sessionId.replace(/[^A-Za-z0-9._-]/g, "_"));
var MAX_AGE_MS = 7 * 24 * 60 * 60 * 1e3;
var prune = (now) => {
  for (const name of readdirSync10(dir())) {
    const path2 = join30(dir(), name);
    if (now - statSync9(path2).mtimeMs > MAX_AGE_MS) rmSync7(path2, { force: true });
  }
};
var rememberSessionRoot = (sessionId, root) => {
  try {
    mkdirSync11(dir(), { recursive: true });
    prune(Date.now());
    writeFileSync8(fileOf(sessionId), root);
  } catch {
    return;
  }
};
var sessionRoot = (sessionId) => {
  try {
    const root = readFileSync28(fileOf(sessionId), "utf8").trim();
    return root === "" ? void 0 : root;
  } catch {
    return void 0;
  }
};

// src/adapters/shared.ts
var isObject2 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var text = (object, key) => {
  const value = object[key];
  return typeof value === "string" ? value : void 0;
};
var forgeCall = (name, args, interactive = false) => {
  if (!/(^|_)create_(pull|merge)_request$/.test(name ?? "")) return void 0;
  return { kind: "pre-forge", source: text(args, "head") ?? text(args, "source_branch"), interactive };
};
var readCurrent = (absolutePath) => {
  try {
    return readFileSync29(absolutePath, "utf8");
  } catch {
    return "";
  }
};
var absoluteOf = (raw, paths) => isAbsolute8(raw) ? raw : resolve14(paths.cwd, raw);
var parseJson = (raw) => {
  try {
    return JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    return void 0;
  }
};
var buildHookParser = (spec2) => (name, raw, env = process.env) => {
  const input = parseJson(raw);
  if (!isObject2(input)) return void 0;
  const sessionId = spec2.sessionId(input);
  if (sessionId === void 0 || sessionId === "") return void 0;
  const cwd = spec2.cwd(input);
  const fromEnv = spec2.projectDirEnvs.some((key) => env[key] !== void 0 && env[key] !== "");
  const remembered = fromEnv || name === "session-start" ? void 0 : sessionRoot(sessionId);
  const projectRoot = remembered ?? resolveProjectRoot(cwd, env, spec2.projectDirEnvs);
  if (!fromEnv && name === "session-start") rememberSessionRoot(sessionId, projectRoot);
  const event = spec2.toEvent(name, input, { projectRoot, cwd });
  if (event === void 0) return void 0;
  const role = env[ROLE_ENV]?.trim();
  const base = {
    sessionId,
    projectRoot,
    cwd,
    ...spec2.extraBase?.(input) ?? {},
    ...role === void 0 || role === "" ? {} : { role: roleOf(role) }
  };
  return { event, base };
};

// src/adapters/agy.ts
var SHELL_CALL = "shell";
var FULL_TRANSCRIPT = "transcript_full.jsonl";
var numberOf = (object, key) => {
  const value = object[key];
  return typeof value === "number" && Number.isFinite(value) ? value : void 0;
};
var fileArgOf = (args) => text(args, "Path") ?? text(args, "path") ?? text(args, "TargetFile");
var editPairsOf = (args) => {
  const edits = args["Edits"];
  if (Array.isArray(edits)) {
    const pairs = [];
    for (const edit of edits) {
      if (!isObject2(edit)) return void 0;
      const before2 = text(edit, "Target");
      const after2 = text(edit, "Replacement");
      if (before2 === void 0 || after2 === void 0) return void 0;
      pairs.push({ before: before2, after: after2 });
    }
    return pairs.length === 0 ? void 0 : pairs;
  }
  const before = text(args, "Target");
  const after = text(args, "Replacement");
  if (before === void 0 || after === void 0) return void 0;
  return [{ before, after }];
};
var preEditEvent = (toolName, args, paths) => {
  const rawFile = fileArgOf(args);
  if (rawFile === void 0) return void 0;
  const absolute = absoluteOf(rawFile, paths);
  const file = toProjectPath(paths.projectRoot, absolute);
  if (toolName === "write_file") {
    const content = text(args, "Content");
    if (content === void 0) return void 0;
    return { kind: "pre-edit", file, edits: [{ before: readCurrent(absolute), after: content }] };
  }
  const edits = editPairsOf(args);
  return edits === void 0 ? void 0 : { kind: "pre-edit", file, edits };
};
var postEditEvent = (args, paths) => {
  const rawFile = fileArgOf(args);
  return rawFile === void 0 ? void 0 : { kind: "post-edit", file: toProjectPath(paths.projectRoot, rawFile, paths.cwd) };
};
var touchEvent = (toolName, args, paths) => {
  const rawFile = fileArgOf(args);
  if (rawFile === void 0) return void 0;
  return { kind: "touch", paths: [absoluteOf(rawFile, paths)], read: toolName === "read_file" || toolName === "view_file" };
};
var lastAssistantMessageIn = (transcriptPath) => {
  if (transcriptPath === void 0 || transcriptPath === "") return void 0;
  const fullPath = join31(dirname15(transcriptPath), FULL_TRANSCRIPT);
  const file = existsSync16(fullPath) ? fullPath : transcriptPath;
  let raw;
  try {
    raw = readFileSync30(file, "utf8");
  } catch {
    return void 0;
  }
  const lines2 = raw.split(/\r?\n/);
  for (let index = lines2.length - 1; index >= 0; index--) {
    const line = lines2[index];
    if (line === void 0 || !line.includes("PLANNER_RESPONSE")) continue;
    try {
      const entry = JSON.parse(line);
      if (entry.type === "PLANNER_RESPONSE" && typeof entry.content === "string" && entry.content.trim() !== "") {
        return entry.content;
      }
    } catch {
      continue;
    }
  }
  return void 0;
};
var toEvent = (name, input, paths) => {
  const toolCall = isObject2(input["toolCall"]) ? input["toolCall"] : {};
  const toolName = text(toolCall, "name");
  const toolId = text(toolCall, "id");
  const args = isObject2(toolCall["args"]) ? toolCall["args"] : {};
  switch (name) {
    case "session-start":
      return { kind: "session-start", source: "startup" };
    case "pre-invocation":
    case "user-prompt-submit": {
      const invocationNum = numberOf(input, "invocationNum") ?? 0;
      const prompt2 = text(input, "lastUserInput");
      return prompt2 === void 0 ? { kind: "pre-invocation", invocationNum } : { kind: "pre-invocation", invocationNum, text: prompt2 };
    }
    case "pre-edit":
      return preEditEvent(toolName, args, paths);
    case "post-edit":
      return postEditEvent(args, paths);
    case "touch":
      return touchEvent(toolName, args, paths);
    case "pre-shell": {
      const forge = forgeCall(toolName, args);
      if (forge) return forge;
      const command = text(args, "CommandLine");
      const event = { kind: "pre-shell", callId: toolId ?? SHELL_CALL };
      const cwd = text(args, "Cwd");
      return command === void 0 ? event : { ...event, command, ...cwd ? { cwd: absoluteOf(cwd, paths) } : {} };
    }
    case "post-shell": {
      const command = text(args, "CommandLine") ?? "";
      const touched = pathsInCommand(command, paths.cwd);
      const event = { kind: "post-shell", callId: toolId ?? SHELL_CALL, isBackground: args["IsDaemon"] === true };
      return touched.length === 0 ? event : { ...event, paths: touched };
    }
    case "pre-spawn":
      return { kind: "pre-spawn", agentType: text(args, "TypeName") ?? "", prompt: text(args, "Prompt") ?? "" };
    case "stop": {
      const message = lastAssistantMessageIn(text(input, "transcriptPath"));
      const event = { kind: "stop", stopHookActive: input["continuationActive"] === true };
      return message === void 0 ? event : { ...event, message };
    }
    default:
      return void 0;
  }
};
var cwdOf = (input) => {
  const direct = text(input, "cwd");
  if (direct !== void 0 && direct !== "") return resolve15(direct);
  const workspaces = input["workspacePaths"];
  if (Array.isArray(workspaces) && typeof workspaces[0] === "string" && workspaces[0] !== "") return resolve15(workspaces[0]);
  return resolve15(process.cwd());
};
var parseAgyHookInput = buildHookParser({
  projectDirEnvs: [JIG_PROJECT_DIR],
  sessionId: (input) => text(input, "conversationId") ?? text(input, "sessionId"),
  cwd: cwdOf,
  toEvent
});
var injectSystemMessage = (message) => JSON.stringify({ injectSteps: [{ systemMessage: { systemMessage: message } }] });
var formatAgyOutcome = (kind, outcome) => {
  if (outcome.type === "none") return "";
  switch (kind) {
    case "pre-edit":
    case "pre-patch":
    case "pre-shell":
    case "pre-forge":
    case "pre-spawn":
      if (outcome.type === "deny" || outcome.type === "ask") {
        return JSON.stringify({ decision: outcome.type, reason: outcome.reason });
      }
      return "";
    case "session-start":
    case "pre-invocation":
    case "prompt":
      if (outcome.type === "context") return injectSystemMessage(outcome.text);
      if (outcome.type === "block") {
        return JSON.stringify({
          injectSteps: [{ errorMessage: { userMessage: outcome.reason } }],
          terminationBehavior: "terminate"
        });
      }
      return "";
    case "stop":
      if (outcome.type === "block") {
        return JSON.stringify({ decision: "continue", reason: outcome.reason });
      }
      return "";
    default:
      return "";
  }
};
var agy = {
  name: "agy",
  attributesShell: true,
  buffersPostToolContext: true,
  startContext: { session: true, subagent: false },
  native: NATIVE_RULES.agy,
  parseHookInput: parseAgyHookInput,
  formatOutcome: formatAgyOutcome
};

// src/adapters/claude.ts
import { resolve as resolve16 } from "node:path";
var SHELL_CALL2 = "shell";
var PATCH_START = "*** Begin Patch";
var PATCH_FILE2 = /^\*\*\* (Update|Add|Delete) File: (.+)$/;
var GROK_RELOAD = "load";
var SESSION_SOURCES = ["startup", "resume", "clear", "compact", "fork"];
var agentDetails = (input) => {
  const parent = text(input, "parent_agent_id");
  const model = text(input, "agent_model");
  const effort = text(input, "agent_effort");
  return parent || model || effort ? { details: { ...parent && { parent }, ...model && { model }, ...effort && { effort } } } : {};
};
var HOOK_EVENT_NAMES = {
  "session-start": "SessionStart",
  compact: "PostCompact",
  prompt: "UserPromptSubmit",
  "pre-invocation": "UserPromptSubmit",
  "pre-edit": "PreToolUse",
  "pre-patch": "PreToolUse",
  "post-edit": "PostToolUse",
  "post-patch": "PostToolUse",
  touch: "PostToolUse",
  "instructions-loaded": "InstructionsLoaded",
  "pre-shell": "PreToolUse",
  "pre-forge": "PreToolUse",
  "pre-spawn": "PreToolUse",
  "post-shell": "PostToolUse",
  "subagent-start": "SubagentStart",
  "subagent-stop": "SubagentStop",
  stop: "Stop"
};
var multiEditPairs = (input) => {
  const edits = input["edits"];
  if (!Array.isArray(edits)) return void 0;
  const pairs = [];
  for (const edit of edits) {
    if (!isObject2(edit)) return void 0;
    const before = text(edit, "old_string");
    const after = text(edit, "new_string");
    if (before === void 0 || after === void 0) return void 0;
    pairs.push({ before, after });
  }
  return pairs;
};
var rawFileOf = (toolName, input) => toolName === "NotebookEdit" ? text(input, "notebook_path") : text(input, "file_path") ?? text(input, "path") ?? text(input, "notebook_path");
var commandOf = (input) => {
  const command = input["command"] ?? input["cmd"];
  if (typeof command === "string") return command;
  if (Array.isArray(command) && command.every((part) => typeof part === "string")) return command.join(" ");
  return void 0;
};
var patchOf = (input) => [commandOf(input), text(input, "input"), text(input, "patch")].find((value) => value?.includes(PATCH_START) === true);
var patchEdits = (patch, paths) => {
  const files = [];
  let current;
  const flush = () => {
    if (current !== void 0) files.push({ file: current.file, edits: [{ before: current.before.join("\n"), after: current.after.join("\n") }] });
  };
  for (const line of patch.split(/\r?\n/)) {
    const header = PATCH_FILE2.exec(line);
    if (header !== null) {
      flush();
      current = { file: toProjectPath(paths.projectRoot, absoluteOf((header[2] ?? "").trim(), paths)), before: [], after: [] };
    } else if (current !== void 0 && line.startsWith("+") && !line.startsWith("+++")) {
      current.after.push(line.slice(1));
    } else if (current !== void 0 && line.startsWith("-") && !line.startsWith("---")) {
      current.before.push(line.slice(1));
    }
  }
  flush();
  return files;
};
var preEditEvent2 = (toolName, input, paths) => {
  const patch = patchOf(input);
  if (patch !== void 0) return { kind: "pre-patch", files: patchEdits(patch, paths) };
  const rawFile = rawFileOf(toolName, input);
  if (rawFile === void 0) return void 0;
  const absolute = absoluteOf(rawFile, paths);
  const file = toProjectPath(paths.projectRoot, absolute);
  if (toolName === "MultiEdit") {
    const edits = multiEditPairs(input);
    return edits === void 0 ? void 0 : { kind: "pre-edit", file, edits };
  }
  if (toolName === "NotebookEdit") {
    return { kind: "pre-edit", file, edits: [{ before: "", after: text(input, "new_source") ?? "" }] };
  }
  const content = text(input, "content");
  if (content !== void 0) {
    return { kind: "pre-edit", file, edits: [{ before: readCurrent(absolute), after: content }] };
  }
  const before = text(input, "old_string");
  const after = text(input, "new_string");
  if (before === void 0 || after === void 0) return void 0;
  return { kind: "pre-edit", file, edits: [{ before, after }] };
};
var postEditEvent2 = (toolName, input, paths) => {
  const patch = patchOf(input);
  if (patch !== void 0) return { kind: "post-patch", files: pathsInPatch(patch, paths.cwd).map((path2) => toProjectPath(paths.projectRoot, path2)) };
  const rawFile = rawFileOf(toolName, input);
  return rawFile === void 0 ? void 0 : { kind: "post-edit", file: toProjectPath(paths.projectRoot, rawFile, paths.cwd) };
};
var touchEvent2 = (toolName, input, paths) => {
  const raw = rawFileOf(toolName, input);
  if (raw === void 0) return void 0;
  return { kind: "touch", paths: [absoluteOf(raw, paths)], read: toolName === "Read" };
};
var sessionStartEvent = (input) => {
  const given = input["source"] === GROK_RELOAD ? "resume" : input["source"];
  const source2 = SESSION_SOURCES.find((candidate) => candidate === given) ?? "startup";
  return { kind: "session-start", source: source2 };
};
var toEvent2 = (name, input, paths) => {
  const toolName = text(input, "tool_name");
  const toolInput = isObject2(input["tool_input"]) ? input["tool_input"] : {};
  switch (name) {
    case "session-start":
      return sessionStartEvent(input);
    case "compact":
      return { kind: "compact" };
    case "user-prompt-submit": {
      const prompt2 = text(input, "prompt");
      return prompt2 === void 0 ? { kind: "prompt" } : { kind: "prompt", text: prompt2 };
    }
    case "pre-edit":
      return preEditEvent2(toolName, toolInput, paths);
    case "post-edit":
      return postEditEvent2(toolName, toolInput, paths);
    case "touch":
      return touchEvent2(toolName, toolInput, paths);
    case "instructions-loaded": {
      const file = text(input, "file_path");
      return file === void 0 ? void 0 : { kind: "instructions-loaded", file: absoluteOf(file, paths) };
    }
    case "pre-shell": {
      const interactive = input["permission_mode"] === "default";
      const forge = forgeCall(toolName, toolInput, interactive);
      if (forge) return forge;
      const command = commandOf(toolInput);
      const event = { kind: "pre-shell", callId: text(input, "tool_use_id") ?? SHELL_CALL2 };
      if (command === void 0) return event;
      const cwd = text(toolInput, "workdir") ?? text(toolInput, "cwd");
      return { ...event, command, ...cwd ? { cwd: absoluteOf(cwd, paths) } : {}, ...interactive ? { interactive } : {} };
    }
    case "pre-spawn":
      return { kind: "pre-spawn", agentType: text(toolInput, "subagent_type") ?? "", prompt: text(toolInput, "prompt") ?? "" };
    case "post-shell": {
      const touched = pathsInCommand(commandOf(toolInput) ?? "", paths.cwd);
      const event = { kind: "post-shell", callId: text(input, "tool_use_id") ?? SHELL_CALL2, isBackground: toolInput["run_in_background"] === true };
      return touched.length === 0 ? event : { ...event, paths: touched };
    }
    case "subagent-start": {
      const agentId = text(input, "agent_id");
      if (agentId === void 0) return void 0;
      const prompt2 = text(input, "prompt");
      const event = { kind: "subagent-start", agentId, agentType: text(input, "agent_type") ?? "", ...agentDetails(input) };
      return prompt2 === void 0 ? event : { ...event, prompt: prompt2 };
    }
    case "subagent-stop": {
      const transcriptPath = text(input, "agent_transcript_path");
      const event = {
        kind: "subagent-stop",
        ...agentDetails(input),
        agentId: text(input, "agent_id") ?? "",
        agentType: text(input, "agent_type") ?? "",
        message: text(input, "last_assistant_message") ?? "",
        stopHookActive: input["stop_hook_active"] === true
      };
      return transcriptPath === void 0 ? event : { ...event, transcriptPath };
    }
    case "stop": {
      const message = text(input, "last_assistant_message");
      const event = { kind: "stop", stopHookActive: input["stop_hook_active"] === true };
      return message === void 0 ? event : { ...event, message };
    }
    default:
      return void 0;
  }
};
var extraBaseOf = (input) => {
  const agentId = text(input, "agent_id");
  const agentType = text(input, "agent_type");
  return {
    ...agentId === void 0 ? {} : { agentId },
    ...agentType === void 0 || agentType === "" ? {} : { agentType }
  };
};
var parserFor = (projectDirEnvs) => buildHookParser({
  projectDirEnvs,
  sessionId: (input) => text(input, "session_id") ?? text(input, "sessionId"),
  cwd: (input) => resolve16(text(input, "cwd") ?? process.cwd()),
  toEvent: toEvent2,
  extraBase: extraBaseOf
});
var parseHookInput = parserFor([JIG_PROJECT_DIR, AGENT_PROJECT_DIRS.claude]);
var permission = (hookEventName, decision, reason) => JSON.stringify({ hookSpecificOutput: { hookEventName, permissionDecision: decision, permissionDecisionReason: reason } });
var formatOutcome = (kind, outcome) => {
  const hookEventName = HOOK_EVENT_NAMES[kind];
  switch (outcome.type) {
    case "none":
      return "";
    case "deny":
      return permission(hookEventName, "deny", outcome.reason);
    case "ask":
      return permission(hookEventName, "ask", outcome.reason);
    case "context":
      return JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext: outcome.text } });
    case "block":
      return JSON.stringify({ decision: "block", reason: outcome.reason });
  }
};
var askAsDeny = (kind, outcome) => formatOutcome(kind, outcome.type === "ask" ? { type: "deny", reason: outcome.reason } : outcome);
var compatible = (name, native, projectDirEnvs, startContext, format = askAsDeny) => ({
  name,
  attributesShell: true,
  startContext,
  native,
  parseHookInput: parserFor(projectDirEnvs),
  formatOutcome: format
});
var claude = compatible("claude", NATIVE_RULES.claude, [JIG_PROJECT_DIR, AGENT_PROJECT_DIRS.claude], { session: true, subagent: true }, formatOutcome);
var codex = compatible("codex", NATIVE_RULES.codex, [JIG_PROJECT_DIR], { session: true, subagent: true });
var opencode = compatible("opencode", NATIVE_RULES.opencode, [JIG_PROJECT_DIR], { session: true, subagent: false });
var grok = compatible("grok", NATIVE_RULES.grok, [JIG_PROJECT_DIR, AGENT_PROJECT_DIRS.claude], { session: false, subagent: false });

// src/adapters/index.ts
var ADAPTERS = { agy, claude, codex, grok, opencode };
var DEFAULT_AGENT = "claude";
var DETECT = [
  { agent: "grok", vars: ["GROK_HOOK_EVENT", "GROK_SESSION_ID"] },
  { agent: "agy", vars: ["PLUGIN_ROOT"] },
  { agent: "claude", vars: ["CLAUDE_PROJECT_DIR"] },
  { agent: "codex", vars: ["CODEX_THREAD_ID"] },
  { agent: "opencode", vars: ["OPENCODE"] }
];
var detectAgent2 = (env = process.env) => DETECT.find(({ vars }) => vars.some((name) => env[name] !== void 0 && env[name] !== ""))?.agent ?? DEFAULT_AGENT;
var resolveAdapter = (name = detectAgent2()) => {
  const adapter = Object.hasOwn(ADAPTERS, name) ? ADAPTERS[name] : void 0;
  if (adapter === void 0) throw new Error(`unknown agent ${name}, expected one of: ${Object.keys(ADAPTERS).join(", ")}`);
  return adapter;
};

// src/rules/gate.ts
import { createHash as createHash6 } from "node:crypto";
import { existsSync as existsSync17, mkdirSync as mkdirSync12, readdirSync as readdirSync11, readFileSync as readFileSync31, rmSync as rmSync8, statSync as statSync10, writeFileSync as writeFileSync9 } from "node:fs";
import { join as join32 } from "node:path";

// src/rules/comments.ts
import { basename as basename4 } from "node:path";
var CONFIG_FILE = [/^\./, /\.(?:config|conf)\./];
var lf = (text6) => text6.replace(/\r\n/g, "\n");
var normalize = (text6) => text6.replace(/\s+/g, " ").trim();
var isConfigFile = (file) => CONFIG_FILE.some((pattern) => pattern.test(basename4(file)));
var commentsIn = (file, text6) => (lexComments(file, text6) ?? []).map((comment) => ({ text: comment.text, key: normalize(comment.text), line: comment.line }));
var isSubsequence = (short2, long) => {
  const wanted = [...short2];
  let found = 0;
  for (const char of long) {
    if (char === wanted[found]) found++;
  }
  return found === wanted.length;
};
var unmatched = (file, before, after) => {
  const left = /* @__PURE__ */ new Map();
  for (const text6 of before) {
    for (const { key } of commentsIn(file, text6)) left.set(key, (left.get(key) ?? 0) + 1);
  }
  const fresh = after.flatMap((text6) => commentsIn(file, text6)).filter(({ key }) => {
    const count = left.get(key) ?? 0;
    if (count > 0) left.set(key, count - 1);
    return count === 0;
  });
  const shortenable = [...left].flatMap(([key, count]) => Array.from({ length: count }, () => key));
  return fresh.filter(({ key }) => {
    const source2 = shortenable.findIndex((old) => isSubsequence(key, old));
    if (source2 !== -1) shortenable.splice(source2, 1);
    return source2 === -1;
  });
};
var applyEdits2 = (current, edits) => {
  let text6 = current;
  for (const edit of edits) {
    const before = lf(edit.before);
    const after = lf(edit.after);
    if (before === "" && text6 === "") {
      text6 = after;
      continue;
    }
    const at2 = before === "" ? -1 : text6.indexOf(before);
    if (at2 === -1) return void 0;
    text6 = text6.slice(0, at2) + after + text6.slice(at2 + before.length);
  }
  return text6;
};
var addedComments = (file, edits, current) => {
  if (lexComments(file, "") === void 0) return void 0;
  const original = lf(current ?? "");
  const result = applyEdits2(original, edits);
  if (result !== void 0) return unmatched(file, [original], [result]).map((comment) => ({ ...comment, lineIn: "file" }));
  const befores = edits.map((edit) => lf(edit.before));
  const afters = edits.map((edit) => lf(edit.after));
  return unmatched(file, befores, afters).map((comment) => ({ ...comment, lineIn: "new-text" }));
};

// src/rules/suppressions.ts
var firstMatch = (patterns, text6) => {
  for (const pattern of patterns) {
    const match = pattern.exec(text6);
    if (match !== null) return match[0];
  }
  return void 0;
};
var findSuppression = (comment) => firstMatch(DIRECTIVE_SOURCES.flatMap((source2) => source2.comments?.suppressions ?? []), comment);
var isToolDirective = (comment) => firstMatch(DIRECTIVE_SOURCES.flatMap((source2) => source2.comments?.allowed ?? []), comment) !== void 0;

// src/rules/tests.ts
var countCases = (source2, testCase) => source2.match(testCase)?.length ?? 0;
var addedTestCases = (file, edits, source2) => {
  const testCase = languageFor(file)?.testCase;
  if (testCase === void 0) return 0;
  const added = edits.reduce((sum, edit) => sum + countCases(edit.after, testCase) - countCases(edit.before, testCase), 0);
  return added > 0 && isTestFile(file, source2) ? added : 0;
};

// src/rules/gate.ts
var GATE_SKILLS = ["tests"];
var RETRY = "Read the rules first, then repeat the same call \u2014 it will pass.";
var LEADING_HEADING = /^#[^\n]*\n+/;
var isOn = (config, rule) => (config.rules[rule] ?? "off") !== "off";
var sessionDir = (projectRoot, sessionId) => join32(jigPaths(projectRoot).cache, "gates", sessionId.replace(/[^A-Za-z0-9._-]/g, "_"));
var claimPath = (projectRoot, sessionId, agent, key) => {
  const name = process.platform === "win32" ? key.toLowerCase() : key;
  return join32(sessionDir(projectRoot, sessionId), createHash6("sha1").update(`${agent}
${name}`).digest("hex"));
};
var skillKey = (skill) => `atom
${skill}`;
var claimFirst = ({ projectRoot, sessionId, agent }, key) => {
  mkdirSync12(sessionDir(projectRoot, sessionId), { recursive: true });
  try {
    writeFileSync9(claimPath(projectRoot, sessionId, agent, key), "", { flag: "wx" });
    return true;
  } catch {
    return false;
  }
};
var skillPath = (pluginRoot, skill) => toSlash(join32(pluginRoot, "skills", skill, "SKILL.md"));
var rulesText = (input, skill, reminder) => {
  const path2 = skillPath(input.pluginRoot, skill);
  if (!claimFirst(input, skillKey(skill))) return `${reminder} Rules: ${path2}.`;
  try {
    const text6 = readFileSync31(path2, "utf8");
    return (parseFrontmatter(text6)?.body ?? text6).replace(/^\s+/, "").replace(LEADING_HEADING, "").trim();
  } catch {
    return `Rules: ${path2}.`;
  }
};
var where = (file, comment) => comment.lineIn === "file" ? `${file}:${comment.line}` : `${file}, line ${comment.line} of the new text`;
var fileLineOf = (comment) => comment.lineIn === "file" ? { line: comment.line } : {};
var SUPPRESSION_ADVICE = "Fix the cause instead; only a human adds suppressions.";
var suppressionHits = (file, comments) => comments.flatMap((comment) => {
  const directive = findSuppression(comment.text);
  if (directive === void 0) return [];
  const message = `jig/comments: "${directive}" at ${where(file, comment)} silences a check. ${SUPPRESSION_ADVICE}`;
  return [{ rule: "jig/comments", ...fileLineOf(comment), message }];
});
var MAX_KEY_LENGTH = 80;
var REASON_PLACE = "put the reason into a name, a type, the structure or the commit message";
var COMMENT_ADVICE = `Remove it and ${REASON_PLACE}; removing a comment or part of its text passes, config files are not checked, and a comment that must exist (license header, tool directive) is added by a human, or the project turns the gate off with "rules": { "jig/comments": "off" } in .jig/config.jsonc.`;
var shortKey = (key) => key.length > MAX_KEY_LENGTH ? `${key.slice(0, MAX_KEY_LENGTH)}...` : key;
var commentSection = (file, comments) => {
  const gated = comments.filter((comment) => findSuppression(comment.text) === void 0 && !isToolDirective(comment.text));
  const [first] = gated;
  if (first === void 0) return void 0;
  const list2 = gated.map((comment) => `  ${where(file, comment)} ${shortKey(comment.key)}`);
  return {
    text: `jig/comments: the edit adds or rewords ${gated.length} comment(s):
${list2.join("\n")}
${COMMENT_ADVICE}`,
    hit: { rule: "jig/comments", ...fileLineOf(first), message: `new comment at ${where(file, first)}` }
  };
};
var TEST_REMINDER = 'Finish "this test fails when a developer <edit>, which breaks <behavior>" with a realistic edit, or drop the test.';
var editedSource = ({ projectRoot, file, edits }) => () => [fileSource(projectRoot, file)() ?? "", ...edits.map((edit) => edit.after)].join("\n");
var testSection = (input) => {
  const added = addedTestCases(input.file, input.edits, editedSource(input));
  if (added <= 0 || !claimFirst(input, `test
${input.file}
${JSON.stringify(input.edits)}`)) return void 0;
  const head = `jig/tests: the edit adds ${added} test case(s) to ${input.file}. ${RETRY}`;
  return {
    text: `${head}
After editing, record each new case: jig test-reason <file>:<line> contract|regression "<why>".

${rulesText(input, "tests", TEST_REMINDER)}`,
    hit: { rule: "jig/tests", message: `${added} new test case(s) in ${input.file}` }
  };
};
var gateEdit = (input) => {
  const comments = addedComments(input.file, input.edits, fileSource(input.projectRoot, input.file)()) ?? [];
  const suppressions = suppressionHits(input.file, comments);
  const sections = [
    isOn(input.config, "jig/comments") && !isConfigFile(input.file) ? commentSection(input.file, comments) : void 0,
    isOn(input.config, "jig/tests") ? testSection(input) : void 0
  ].filter((section) => section !== void 0);
  const hits2 = [...suppressions, ...sections.map((section) => section.hit)];
  if (hits2.length === 0) return { hits: hits2 };
  const texts = [...suppressions.map((hit) => hit.message), ...sections.map((section) => section.text)];
  return { reason: texts.join("\n\n"), hits: hits2 };
};
var RULE_BRIEFS = {
  "jig/comments": `- comment added or reworded in code (doc comments too), denied: ${REASON_PLACE}.`,
  "jig/tests": `- new test case, denied once: ${TEST_REMINDER}`
};
var gateBrief = (config) => ["jig edit gates:", `- check suppression, denied: ${SUPPRESSION_ADVICE}`, ...JIG_RULE_IDS.filter((rule) => isOn(config, rule)).map((rule) => RULE_BRIEFS[rule])].join("\n");
var BRIEF_KEY = "brief";
var claimBrief = (claimant) => {
  if (claimFirst(claimant, BRIEF_KEY)) return true;
  if (existsSync17(claimPath(claimant.projectRoot, claimant.sessionId, claimant.agent, BRIEF_KEY))) return false;
  throw new Error("cannot write the claim of the edit gate brief");
};
var releaseBrief = ({ projectRoot, sessionId, agent }) => rmSync8(claimPath(projectRoot, sessionId, agent, BRIEF_KEY), { force: true });
var resetGateSkills = (projectRoot, sessionId, agent) => {
  for (const skill of GATE_SKILLS) {
    rmSync8(claimPath(projectRoot, sessionId, agent, skillKey(skill)), { force: true });
  }
};
var pruneGateClaims = (projectRoot, now = Date.now(), maxAgeMs = STATE_MAX_AGE_MS) => {
  const dir2 = join32(jigPaths(projectRoot).cache, "gates");
  let names;
  try {
    names = readdirSync11(dir2);
  } catch {
    return;
  }
  for (const name of names) {
    const path2 = join32(dir2, name);
    try {
      if (now - statSync10(path2).mtimeMs > maxAgeMs) {
        rmSync8(path2, { recursive: true, force: true });
      }
    } catch {
      continue;
    }
  }
};

// src/context/deliver.ts
import { readFileSync as readFileSync32 } from "node:fs";
var CONTEXT_BUDGET = 9e3;
var GLOSSARY_KEY = "glossary:";
var HEADER2 = "jig: project instructions for the paths you just touched that your harness has not loaded. They bind the code there like CLAUDE.md and AGENTS.md:";
var toldSet = (state, agent) => new Set(state.toldRules?.[agent] ?? []);
var markTold = (state, agent, paths) => {
  if (paths.length === 0 && state.toldRules?.[agent] !== void 0) return;
  const told = toldSet(state, agent);
  for (const path2 of paths) told.add(path2.startsWith(GLOSSARY_KEY) ? path2 : pathKey2(path2));
  state.toldRules = { ...state.toldRules, [agent]: [...told] };
};
var resetTold = (state, agent) => {
  if (state.toldRules?.[agent] === void 0) return;
  const { [agent]: _dropped, ...rest } = state.toldRules;
  state.toldRules = rest;
};
var untoldFor = (state, agent, targets) => {
  const told = toldSet(state, agent);
  const rules = [];
  const glossaries = [];
  for (const target of targets) {
    const chain = chainFor(target);
    if (chain === void 0) continue;
    for (const rule of chain.rules) {
      const key = pathKey2(rule);
      if (told.has(key)) continue;
      told.add(key);
      rules.push(rule);
    }
    if (chain.glossary !== void 0 && !told.has(GLOSSARY_KEY + pathKey2(chain.glossary.path))) {
      told.add(GLOSSARY_KEY + pathKey2(chain.glossary.path));
      glossaries.push(chain.glossary);
    }
  }
  return { rules, glossaries };
};
var sizeOf = (path2) => {
  try {
    return readFileSync32(path2, "utf8").length;
  } catch {
    return 0;
  }
};
var withinBudget = (rules) => {
  const inline = [];
  const byPath = [];
  let used = HEADER2.length;
  for (const rule of rules) {
    const size2 = sizeOf(rule) + rule.length + 10;
    if (byPath.length === 0 && used + size2 <= CONTEXT_BUDGET) {
      inline.push(rule);
      used += size2;
    } else {
      byPath.push(rule);
    }
  }
  return { inline, byPath };
};
var render = (inline, byPath, glossaries) => [
  HEADER2,
  ...inline.length === 0 ? [] : [renderRules(inline)],
  ...byPath.length === 0 ? [] : [`Too long to include here, so read each of these with your file-reading tool before you edit there: ${byPath.map(toSlash).join(", ")}`],
  ...glossaries.map(renderGlossary)
].join("\n\n");
var deliver = (state, agent, targets, options = {}) => {
  const { rules, glossaries } = untoldFor(state, agent, targets);
  if (rules.length === 0 && (glossaries.length === 0 || options.requireRules === true)) return void 0;
  const { inline, byPath } = withinBudget(rules);
  markTold(state, agent, [...inline, ...glossaries.map((glossary) => GLOSSARY_KEY + pathKey2(glossary.path))]);
  return { text: render(inline, byPath, glossaries), hasRules: rules.length > 0 };
};

// src/worktree/deps-pool.ts
import { spawnSync as spawnSync4 } from "node:child_process";
import { createHash as createHash7, randomBytes } from "node:crypto";
import {
  copyFileSync as copyFileSync2,
  existsSync as existsSync19,
  linkSync,
  lstatSync as lstatSync4,
  mkdirSync as mkdirSync14,
  readdirSync as readdirSync14,
  readFileSync as readFileSync33,
  readlinkSync as readlinkSync2,
  realpathSync as realpathSync4,
  renameSync as renameSync2,
  rmSync as rmSync9,
  statSync as statSync12,
  utimesSync,
  writeFileSync as writeFileSync10
} from "node:fs";
import { dirname as dirname16, join as join34, posix as posix4, resolve as resolve17 } from "node:path";

// src/worktree/remove.ts
import { existsSync as existsSync18, readdirSync as readdirSync12, rmdirSync, unlinkSync } from "node:fs";
import { join as join33 } from "node:path";
var entriesOf2 = (dir2) => {
  try {
    return readdirSync12(dir2, { withFileTypes: true });
  } catch {
    return [];
  }
};
var unlinkOne = (path2) => {
  try {
    unlinkSync(path2);
  } catch (error) {
    const isDirectoryLink = error instanceof Error && "code" in error && (error.code === "EPERM" || error.code === "EISDIR");
    if (!isDirectoryLink) throw error;
    rmdirSync(path2);
  }
};
var unlinkLinks = (dir2) => {
  const removed = [];
  for (const entry of entriesOf2(dir2)) {
    const path2 = join33(dir2, entry.name);
    if (entry.isSymbolicLink()) {
      unlinkOne(path2);
      removed.push(path2);
    } else if (entry.isDirectory() && entry.name !== ".git") {
      removed.push(...unlinkLinks(path2));
    }
  }
  return removed;
};
var RMDIR_ATTEMPTS = 5;
var RMDIR_DELAY_MS = 200;
var pause = (ms) => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};
var removeEmptyDir = (dir2, delayMs = RMDIR_DELAY_MS) => {
  let failure2 = "";
  for (let attempt2 = 0; attempt2 < RMDIR_ATTEMPTS; attempt2 += 1) {
    if (!existsSync18(dir2)) return void 0;
    try {
      rmdirSync(dir2);
      return void 0;
    } catch (error) {
      const code = error instanceof Error && "code" in error ? String(error.code) : "";
      if (code === "ENOENT") return void 0;
      failure2 = error instanceof Error ? error.message : String(error);
      if (code === "ENOTEMPTY" || code === "ENOTDIR") break;
      if (attempt2 < RMDIR_ATTEMPTS - 1) pause(delayMs);
    }
  }
  return `${dir2} is still on disk and could not be deleted (a shell, editor or indexer may hold it: close it, then delete the folder): ${failure2}`;
};
var isRegistered = (path2, mainRoot) => {
  try {
    return listWorktrees(mainRoot).some((worktree) => samePath(worktree.path, path2));
  } catch {
    return true;
  }
};
var removeLinkedWorktree = (path2, mainRoot) => {
  let unlinked;
  try {
    unlinked = unlinkLinks(path2).length;
  } catch (error) {
    return { unlinked: 0, error: `could not unlink the links in ${path2}: ${error instanceof Error ? error.message : String(error)}`, leftover: void 0 };
  }
  const result = git(["worktree", "remove", "--force", path2], mainRoot);
  if (!result.ok && isRegistered(path2, mainRoot)) return { unlinked, error: result.stderr.trim(), leftover: void 0 };
  return { unlinked, error: void 0, leftover: removeEmptyDir(path2) };
};

// src/worktree/seed.ts
import { copyFileSync, lstatSync as lstatSync3, mkdirSync as mkdirSync13, readdirSync as readdirSync13, readlinkSync, realpathSync as realpathSync3, statSync as statSync11, symlinkSync } from "node:fs";
import nodePath from "node:path";
var exists2 = (path2) => {
  try {
    lstatSync3(path2);
    return true;
  } catch {
    return false;
  }
};
var canonicalOrRaw = (path2) => {
  try {
    return realpathSync3.native(path2);
  } catch {
    return path2;
  }
};
var relativeInside = (api, root, path2) => {
  const rel = api.relative(root, path2);
  if (rel === ".." || rel.startsWith(`..${api.sep}`) || api.isAbsolute(rel)) return void 0;
  return rel;
};
var linkTarget = (raw, linkDir, main, worktree, api = nodePath, canonical2 = canonicalOrRaw) => {
  const absolute = canonical2(api.isAbsolute(raw) ? api.normalize(raw) : api.resolve(linkDir, raw));
  const inside = relativeInside(api, canonical2(main), absolute);
  return inside === void 0 ? absolute : api.join(worktree, inside);
};
var ignoredEntries = (main) => {
  const result = git(["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory"], main);
  if (!result.ok) throw new Error(`git ls-files in ${main} failed: ${result.stderr.trim()}`);
  return result.stdout.split("\0").filter(Boolean);
};
var excluder = (globs) => {
  const matches = createMatcher(globs);
  return (path2) => {
    const parts = path2.replace(/\\/g, "/").replace(/\/$/, "").split("/");
    return parts.some((_part, index) => matches(parts.slice(0, index + 1).join("/")));
  };
};
var typeOf = (path2) => {
  try {
    return statSync11(path2).isDirectory() ? "dir" : "file";
  } catch {
    return void 0;
  }
};
var isPermissionError = (error) => error instanceof Error && "code" in error && error.code === "EPERM";
var createLink = (source2, target, destination) => {
  const type = typeOf(target) ?? typeOf(source2) ?? "file";
  try {
    symlinkSync(target, destination, type);
  } catch (error) {
    const canUseJunction = process.platform === "win32" && type === "dir" && isPermissionError(error);
    if (!canUseJunction) throw error;
    symlinkSync(target, destination, "junction");
  }
};
var place = (main, worktree, rel) => {
  const source2 = nodePath.join(main, rel);
  const destination = nodePath.join(worktree, rel);
  const path2 = rel.replace(/\\/g, "/");
  if (exists2(destination)) return { action: "kept", path: path2 };
  try {
    const stats = lstatSync3(source2);
    if (!stats.isSymbolicLink() && !stats.isFile()) return { action: "skipped", path: path2, detail: "not a file" };
    mkdirSync13(nodePath.dirname(destination), { recursive: true });
    if (stats.isFile()) {
      copyFileSync(source2, destination);
      return { action: "copied", path: path2 };
    }
    const target = linkTarget(readlinkSync(source2), nodePath.dirname(source2), main, worktree);
    createLink(source2, target, destination);
    return { action: "linked", path: path2, detail: target.replace(/\\/g, "/") };
  } catch (error) {
    return { action: "failed", path: path2, detail: error instanceof Error ? error.message : String(error) };
  }
};
var linksInside = (main, dir2) => {
  try {
    return readdirSync13(nodePath.join(main, dir2), { withFileTypes: true }).filter((entry) => entry.isSymbolicLink()).map((entry) => `${dir2}${entry.name}`);
  } catch {
    return [];
  }
};
var copyFileItem = (main, worktree, file, ignoredDirs, files) => {
  const path2 = nodePath.posix.normalize(file.replace(/\\/g, "/"));
  if (nodePath.isAbsolute(file) || path2 === ".." || path2.startsWith("../")) {
    return { action: "failed", path: path2, detail: "copyFiles path leaves the repository" };
  }
  if (files.has(path2)) return { action: "skipped", path: path2, detail: "seeded anyway, drop it from copyFiles" };
  if (!ignoredDirs.some((dir2) => path2.startsWith(dir2))) {
    return { action: "skipped", path: path2, detail: "copyFiles takes only files inside an ignored folder" };
  }
  return place(main, worktree, path2);
};
var JIG_CONFIG_FILES = [".jig/config.jsonc", ".jig/config.local.jsonc", ".jig/review.jsonc"];
var seedWorktree = (main, worktree, options = {}) => {
  const isExcluded = excluder(options.seedExclude ?? []);
  const entries = ignoredEntries(main);
  const ignoredDirs = entries.filter((entry) => entry.endsWith("/"));
  const files = entries.filter((entry) => !entry.endsWith("/"));
  const candidates2 = [...files, ...ignoredDirs.filter((dir2) => !isExcluded(dir2)).flatMap((dir2) => linksInside(main, dir2))];
  const items = candidates2.map((rel) => isExcluded(rel) ? { action: "excluded", path: rel } : place(main, worktree, rel));
  const fileSet = new Set(files);
  for (const file of options.copyFiles ?? []) {
    items.push(copyFileItem(main, worktree, file, ignoredDirs, fileSet));
  }
  const listed2 = new Set(items.map((item) => item.path));
  const jigConfig = JIG_CONFIG_FILES.filter(
    (file) => !listed2.has(file) && !isExcluded(file) && ignoredDirs.some((dir2) => file.startsWith(dir2)) && exists2(nodePath.join(main, file))
  );
  items.push(...jigConfig.map((file) => place(main, worktree, file)));
  return items;
};
var formatSeed = (items) => {
  const lines2 = items.filter((item) => item.action !== "kept" && item.action !== "excluded").map((item) => `${item.action} ${item.path}${item.detail === void 0 ? "" : ` (${item.detail})`}`);
  const count = (action) => items.filter((item) => item.action === action).length;
  lines2.push(
    `seed: ${count("copied")} copied, ${count("linked")} linked, ${count("kept")} kept, ${count("excluded")} excluded, ${count("failed")} failed`
  );
  return lines2;
};

// src/worktree/deps-pool.ts
var POOL_DIR = "deps";
var MANIFEST = "jig-deps.json";
var KEY_HEX_CHARS = 16;
var VERSION_HEX_CHARS = 8;
var STAGING = /^[0-9a-f-]+\.(\d+)-[0-9a-f]+\.tmp$/;
var messageOf = (error) => error instanceof Error ? error.message : String(error);
var codeOf = (error) => error instanceof Error && "code" in error ? error.code : void 0;
var poolOf = (main) => {
  const common = git(["rev-parse", "--git-common-dir"], main);
  if (!common.ok) throw new Error(`git rev-parse --git-common-dir in ${main} failed: ${common.stderr.trim()}`);
  return join34(resolve17(main, common.stdout.trim()), "jig", POOL_DIR);
};
var runCommand = (command, dir2) => spawnSync4(command, { cwd: dir2, shell: true, windowsHide: true, stdio: ["ignore", 2, 2] }).status;
var isPooled = (lockfile) => lockfile.deps !== void 0 && lockfile.resolve !== void 0;
var findLockfile = (checkout) => {
  const present = LOCKFILES.filter((lockfile) => existsSync19(join34(checkout, lockfile.file)));
  const pooled = present.find(isPooled);
  if (pooled !== void 0) return pooled;
  const [first] = present;
  return first === void 0 ? "no lock file at the worktree root" : `${first.file} has no dependency folder that jig pools`;
};
var digest = (parts) => {
  const hash = createHash7("sha256");
  for (const part of parts) {
    hash.update(part).update("\0");
  }
  return hash.digest("hex");
};
var runtimeParts = (install) => [install, process.platform, process.arch, `node${process.versions.node.split(".")[0] ?? ""}`];
var lockKeyOf = (checkout, lockfile, install) => {
  const manifest = lockfile.manifest === void 0 ? void 0 : join34(checkout, lockfile.manifest);
  const manifestBytes = manifest !== void 0 && existsSync19(manifest) ? readFileSync33(manifest) : "";
  return digest([lockfile.file, readFileSync33(join34(checkout, lockfile.file)), manifestBytes, ...runtimeParts(install)]).slice(0, KEY_HEX_CHARS);
};
var trackedManifests = (checkout, manifest) => {
  const listed2 = git(["ls-files", "-z", "--", `*${manifest}`], checkout);
  if (!listed2.ok) throw new Error(`git ls-files in ${checkout} failed: ${listed2.stderr.trim()}`);
  return listed2.stdout.split("\0").filter((path2) => posix4.basename(path2) === manifest).sort();
};
var manifestsKeyOf = (checkout, lockfile, install, paths) => {
  const manifests = paths.flatMap((path2) => {
    const absolute = join34(checkout, path2);
    return [path2, existsSync19(absolute) ? readFileSync33(absolute) : ""];
  });
  return digest(["manifests", lockfile.file, ...manifests, ...runtimeParts(install)]).slice(0, KEY_HEX_CHARS);
};
var isIgnored = (checkout, file) => git(["check-ignore", "-q", file], checkout).ok;
var keyedOf = (checkout, lockfile, configured) => {
  const storesLock = isIgnored(checkout, lockfile.file);
  const install = configured ?? (storesLock ? lockfile.resolve : lockfile.install);
  if (!storesLock) return { lockfile, install, key: lockKeyOf(checkout, lockfile, install), storesLock, manifests: [] };
  const manifests = lockfile.manifest === void 0 ? [] : trackedManifests(checkout, lockfile.manifest);
  return { lockfile, install, key: manifestsKeyOf(checkout, lockfile, install, manifests), storesLock, manifests };
};
var versionOf = (bytes) => digest([bytes]).slice(0, VERSION_HEX_CHARS);
var lockOf = (keyed, checkout) => keyed.storesLock ? { file: keyed.lockfile.file, bytes: readFileSync33(join34(checkout, keyed.lockfile.file)) } : void 0;
var entryOf = (keyed, lock) => {
  if (lock === void 0) return { name: keyed.key, version: void 0 };
  const version2 = versionOf(lock.bytes);
  return { name: `${keyed.key}-${version2}`, version: version2 };
};
var mtimeOf = (path2) => lstatSync4(path2, { throwIfNoEntry: false })?.mtimeMs;
var freshnessOf = (checkout, keyed) => {
  const { lockfile } = keyed;
  if (lockfile.stamp === void 0) return "unknown";
  const manifests = keyed.manifests.map((path2) => mtimeOf(join34(checkout, path2)) ?? -Infinity);
  const locked = Math.max(mtimeOf(join34(checkout, lockfile.file)) ?? Infinity, ...manifests);
  return lockfile.stamp.some((stamp) => (mtimeOf(join34(checkout, stamp)) ?? -Infinity) >= locked) ? "fresh" : "stale";
};
var hasDepsDir = (checkout, deps) => lstatSync4(join34(checkout, deps), { throwIfNoEntry: false })?.isDirectory() === true;
var isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
var isTransfer = (value) => value === "hardlink" || value === "copy";
var parseManifest = (text6) => {
  let value;
  try {
    value = JSON.parse(text6);
  } catch {
    return void 0;
  }
  if (typeof value !== "object" || value === null || !("lockfile" in value) || !("deps" in value) || !("footprint" in value)) return void 0;
  const { lockfile, deps, footprint } = value;
  if (typeof lockfile !== "string" || !isStringArray(deps) || !isStringArray(footprint)) return void 0;
  const transfer = "transfer" in value && isTransfer(value.transfer) ? value.transfer : void 0;
  const lock = "lock" in value && typeof value.lock === "string" ? value.lock : void 0;
  const published = "published" in value && typeof value.published === "number" ? value.published : void 0;
  return { lockfile, deps, footprint, transfer, lock, published };
};
var readManifest = (entry) => {
  const path2 = join34(entry, MANIFEST);
  return existsSync19(path2) ? parseManifest(readFileSync33(path2, "utf8")) : void 0;
};
var versionsOf = (pool, key) => {
  if (!existsSync19(pool)) return [];
  const versionName = new RegExp(`^${key}-([0-9a-f]{${VERSION_HEX_CHARS}})$`);
  return readdirSync14(pool).flatMap((name) => {
    const version2 = versionName.exec(name)?.[1];
    const manifest = version2 === void 0 ? void 0 : readManifest(join34(pool, name));
    return version2 === void 0 || manifest === void 0 ? [] : [{ name, version: version2, published: manifest.published ?? 0 }];
  }).sort((left, right) => right.published - left.published);
};
var removeTree = (path2) => {
  let isLink;
  try {
    isLink = lstatSync4(path2).isSymbolicLink();
  } catch {
    return;
  }
  if (isLink) {
    unlinkOne(path2);
    return;
  }
  unlinkLinks(path2);
  rmSync9(path2, { recursive: true, force: true });
};
var placeFile = (source2, destination, copier) => {
  copier.files++;
  if (copier.transfer === "hardlink") {
    try {
      linkSync(source2, destination);
      return;
    } catch (error) {
      const code = codeOf(error);
      if (code !== "EXDEV" && code !== "EPERM") throw error;
      copier.transfer = "copy";
    }
  }
  copyFileSync2(source2, destination);
};
var copyTree = (from, to, copier, isDepsRoot) => {
  mkdirSync14(to, { recursive: true });
  const entries = readdirSync14(from, { withFileTypes: true });
  for (const entry of entries.filter((candidate) => !candidate.isFile())) {
    const source2 = join34(from, entry.name);
    const destination = join34(to, entry.name);
    if (entry.isSymbolicLink()) {
      createLink(source2, copier.retarget(readlinkSync2(source2), from), destination);
    } else if (entry.isDirectory()) {
      copyTree(source2, destination, copier, false);
    }
  }
  for (const entry of entries.filter((candidate) => candidate.isFile())) {
    const source2 = join34(from, entry.name);
    const destination = join34(to, entry.name);
    if (isDepsRoot) {
      copyFileSync2(source2, destination);
      copier.files++;
    } else {
      placeFile(source2, destination, copier);
    }
  }
};
var hasLinkedFile = (dir2) => readdirSync14(dir2, { withFileTypes: true }).some((entry) => {
  const path2 = join34(dir2, entry.name);
  if (entry.isDirectory()) return hasLinkedFile(path2);
  return entry.isFile() && statSync12(path2).nlink > 1;
});
var depsDirsOf = (entries, deps) => {
  const dirs = entries.filter((entry) => entry.endsWith("/") && posix4.basename(entry) === deps).map((entry) => entry.slice(0, -1));
  return dirs.filter((dir2) => !dirs.some((other) => dir2.startsWith(`${other}/`)));
};
var unlinkDepsLinks = (worktree, deps, entries) => {
  const candidates2 = /* @__PURE__ */ new Set([deps, ...entries.filter((entry) => posix4.basename(entry) === deps).map((entry) => entry.replace(/\/$/, ""))]);
  for (const candidate of candidates2) {
    const path2 = join34(worktree, candidate);
    try {
      if (lstatSync4(path2).isSymbolicLink()) unlinkOne(path2);
    } catch (error) {
      if (codeOf(error) !== "ENOENT") throw error;
    }
  }
};
var deadStaging = (pool) => readdirSync14(pool).filter((name) => {
  const pid = STAGING.exec(name)?.[1];
  return pid !== void 0 && !isAlive(Number(pid));
});
var publish = (staging, entry) => {
  try {
    renameSync2(staging, entry);
  } catch (error) {
    if (!existsSync19(join34(entry, MANIFEST))) throw error;
    removeTree(staging);
  }
};
var snapshot = (source2, pool, entry, contents) => {
  mkdirSync14(pool, { recursive: true });
  for (const name of deadStaging(pool)) {
    removeTree(join34(pool, name));
  }
  const target = join34(realpathSync4.native(pool), entry.name);
  const staging = join34(pool, `${entry.name}.${process.pid}-${randomBytes(4).toString("hex")}.tmp`);
  const copier = { retarget: (raw, linkDir) => linkTarget(raw, linkDir, source2, target), transfer: "hardlink", files: 0 };
  try {
    for (const dir2 of contents.deps) {
      copyTree(join34(source2, dir2), join34(staging, dir2), copier, true);
    }
    if (contents.lock !== void 0) writeFileSync10(join34(staging, contents.lock.file), contents.lock.bytes);
    const manifest = {
      lockfile: contents.lockfile,
      deps: contents.deps,
      footprint: contents.footprint,
      transfer: copier.transfer,
      lock: contents.lock?.file,
      published: Date.now()
    };
    writeFileSync10(join34(staging, MANIFEST), `${JSON.stringify(manifest, null, 2)}
`);
    publish(staging, target);
  } catch (error) {
    removeTree(staging);
    throw error;
  }
  return copier;
};
var touchStamps = (worktree, stamps) => {
  const now = /* @__PURE__ */ new Date();
  for (const stamp of stamps.map((name) => join34(worktree, name)).filter((path2) => existsSync19(path2))) {
    utimesSync(stamp, now, now);
  }
};
var reuse = (worktree, pool, entry, keyed, after, from) => {
  const pooledEntry = join34(pool, entry.name);
  const manifest = readManifest(pooledEntry);
  if (manifest === void 0) return { kind: "failed", detail: `pool entry ${pooledEntry} has no valid ${MANIFEST}: delete the entry` };
  const real = realpathSync4.native(pooledEntry);
  const copier = { retarget: (raw, linkDir) => linkTarget(raw, linkDir, real, worktree), transfer: "hardlink", files: 0 };
  if (manifest.lock !== void 0) copyFileSync2(join34(real, manifest.lock), join34(worktree, manifest.lock));
  for (const dir2 of manifest.deps) {
    const destination = join34(worktree, dir2);
    if (!existsSync19(dirname16(destination))) continue;
    removeTree(destination);
    copyTree(join34(real, dir2), destination, copier, true);
  }
  touchStamps(worktree, keyed.lockfile.stamp ?? []);
  if (after !== void 0) {
    const status = runCommand(after, worktree);
    if (status !== 0) return { kind: "failed", detail: `after command ${after} failed (exit ${status})` };
  }
  const { files, transfer } = copier;
  const { key } = keyed;
  return { kind: "reused", from, published: manifest.published, lockfile: manifest.lockfile, key, version: entry.version, files, transfer, after, footprint: manifest.footprint };
};
var installedCheckout = (main, keyed, configured, accepts) => {
  for (const checkout of listWorktrees(main)) {
    if (checkout.isPrunable || !accepts(checkout.path)) continue;
    const lockfile = findLockfile(checkout.path);
    if (typeof lockfile === "string") continue;
    const sibling = keyedOf(checkout.path, lockfile, configured);
    if (sibling.key !== keyed.key || freshnessOf(checkout.path, sibling) !== "fresh" || !hasDepsDir(checkout.path, lockfile.deps)) continue;
    const deps = depsDirsOf(ignoredEntries(checkout.path), lockfile.deps);
    if (deps.length > 0) return { path: checkout.path, deps };
  }
  return void 0;
};
var poolFromCheckout = (source2, pool, keyed) => {
  try {
    const lock = lockOf(keyed, source2.path);
    const entry = entryOf(keyed, lock);
    snapshot(source2.path, pool, entry, { lockfile: keyed.lockfile.file, deps: source2.deps, footprint: [], lock });
    return entry;
  } catch (error) {
    process.stderr.write(`deps: could not pool the dependencies of ${toSlash(source2.path)}, installing instead: ${messageOf(error)}
`);
    return void 0;
  }
};
var installAndPool = (worktree, pool, keyed, after) => {
  const { lockfile, install, key } = keyed;
  const before = ignoredEntries(worktree);
  unlinkDepsLinks(worktree, lockfile.deps, before);
  const status = runCommand(install, worktree);
  if (status !== 0) return { kind: "failed", detail: `install ${install} failed (exit ${status})` };
  const entries = ignoredEntries(worktree);
  const deps = depsDirsOf(entries, lockfile.deps);
  const notPooled = (reason) => ({ kind: "installed", pooled: false, install, lockfile: lockfile.file, key, reason });
  if (deps.length === 0) return notPooled(`install left no ${lockfile.deps} folder`);
  if (keyed.storesLock && !existsSync19(join34(worktree, lockfile.file))) return notPooled(`install left no ${lockfile.file}`);
  const known = new Set(before);
  const footprint = entries.filter((entry2) => !known.has(entry2) && !deps.some((dir2) => entry2 === `${dir2}/` || entry2.startsWith(`${dir2}/`)));
  const lock = lockOf(keyed, worktree);
  const entry = entryOf(keyed, lock);
  let copier;
  try {
    copier = snapshot(worktree, pool, entry, { lockfile: lockfile.file, deps, footprint, lock });
  } catch (error) {
    return notPooled(`could not pool: ${messageOf(error)}`);
  }
  const { files, transfer } = copier;
  return { kind: "installed", pooled: true, install, lockfile: lockfile.file, key, version: entry.version, files, transfer, after, footprint };
};
var reuseOrInstall = (checkout, pool, keyed, options, accepts, stored) => {
  const source2 = installedCheckout(options.main, keyed, options.install, accepts);
  const pooled = source2 === void 0 ? void 0 : poolFromCheckout(source2, pool, keyed);
  if (source2 !== void 0 && pooled !== void 0) return reuse(checkout, pool, pooled, keyed, options.after, toSlash(source2.path));
  if (stored !== void 0) return reuse(checkout, pool, stored, keyed, options.after, void 0);
  return installAndPool(checkout, pool, keyed, options.after);
};
var provideTracked = (checkout, pool, keyed, options) => {
  if (options.refresh === true) return { kind: "failed", detail: `--refresh is for a gitignored lock file; ${keyed.lockfile.file} is tracked, so its entry already holds what it pins` };
  const entry = entryOf(keyed, void 0);
  if (existsSync19(join34(pool, entry.name))) return reuse(checkout, pool, entry, keyed, options.after, void 0);
  return reuseOrInstall(checkout, pool, keyed, options, (path2) => !samePath(path2, checkout), void 0);
};
var provideIgnored = (checkout, pool, keyed, options) => {
  if (options.refresh === true) return installAndPool(checkout, pool, keyed, options.after);
  const versions = versionsOf(pool, keyed.key);
  const newest = versions[0]?.published ?? -Infinity;
  const known = new Set(versions.map((entry) => entry.version));
  const hasNewerLock = (path2) => {
    const lock = join34(path2, keyed.lockfile.file);
    return (mtimeOf(lock) ?? -Infinity) > newest && !known.has(versionOf(readFileSync33(lock)));
  };
  return reuseOrInstall(checkout, pool, keyed, options, hasNewerLock, versions[0]);
};
var provideDeps = (checkout, options) => {
  const lockfile = findLockfile(checkout);
  if (typeof lockfile === "string") return { kind: "skipped", reason: lockfile };
  try {
    const keyed = keyedOf(checkout, lockfile, options.install);
    const pool = poolOf(options.main);
    return keyed.storesLock ? provideIgnored(checkout, pool, keyed, options) : provideTracked(checkout, pool, keyed, options);
  } catch (error) {
    return { kind: "failed", detail: messageOf(error) };
  }
};
var saveDeps = (checkout, options) => {
  const lockfile = findLockfile(checkout);
  if (typeof lockfile === "string") return { kind: "skipped", reason: lockfile };
  try {
    const keyed = keyedOf(checkout, lockfile, options.install);
    const pool = poolOf(options.main);
    const lock = lockOf(keyed, checkout);
    const entry = entryOf(keyed, lock);
    const { key } = keyed;
    if (existsSync19(join34(pool, entry.name))) return { kind: "kept", lockfile: lockfile.file, key, version: entry.version };
    if (!hasDepsDir(checkout, lockfile.deps)) return { kind: "failed", detail: `${toSlash(checkout)} has no ${lockfile.deps} folder of its own` };
    const freshness = freshnessOf(checkout, keyed);
    if (freshness !== "fresh" && options.force !== true) {
      const why = freshness === "stale" ? `${lockfile.deps} looks older than ${lockfile.file}${keyed.manifests.length === 0 ? "" : ` or a tracked ${lockfile.manifest ?? ""}`} (${(lockfile.stamp ?? []).join(" or ")} is older): install first` : `jig knows no install stamp for ${lockfile.file}, so it cannot tell whether ${lockfile.deps} matches it`;
      return { kind: "failed", detail: `${why}, or pass --force` };
    }
    const deps = depsDirsOf(ignoredEntries(checkout), lockfile.deps);
    const { files, transfer } = snapshot(checkout, pool, entry, { lockfile: lockfile.file, deps, footprint: [], lock });
    return { kind: "saved", lockfile: lockfile.file, key, version: entry.version, files, transfer, after: void 0, footprint: [] };
  } catch (error) {
    return { kind: "failed", detail: messageOf(error) };
  }
};
var prunePool = (main, dryRun) => {
  try {
    const pool = poolOf(main);
    if (!existsSync19(pool)) return { kind: "pruned", dryRun, entries: [], staging: [], copied: [] };
    const staging = deadStaging(pool);
    const keys = readdirSync14(pool, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !STAGING.test(entry.name));
    const copied = keys.filter((entry) => readManifest(join34(pool, entry.name))?.transfer === "copy").map((entry) => entry.name);
    const entries = keys.filter((entry) => !copied.includes(entry.name) && !hasLinkedFile(join34(pool, entry.name))).map((entry) => entry.name);
    if (!dryRun) {
      for (const name of [...entries, ...staging]) {
        removeTree(join34(pool, name));
      }
    }
    return { kind: "pruned", dryRun, entries, staging, copied };
  } catch (error) {
    return { kind: "failed", detail: messageOf(error) };
  }
};
var hasIgnoredLockKeyChange = (checkout, changed) => {
  const lockfile = findLockfile(checkout);
  if (typeof lockfile === "string" || lockfile.manifest === void 0 || changed.length === 0) return false;
  const { manifest } = lockfile;
  return changed.some((path2) => posix4.basename(toSlash(path2)) === manifest) && isIgnored(checkout, lockfile.file);
};
var missingDepsOf = (checkout) => {
  const present = LOCKFILES.filter((lockfile) => existsSync19(join34(checkout, lockfile.file)));
  const candidates2 = present.length > 0 ? present : LOCKFILES.filter((lockfile) => lockfile.manifest !== void 0 && existsSync19(join34(checkout, lockfile.manifest)));
  const deps = candidates2.find(isPooled)?.deps;
  return deps === void 0 || hasDepsDir(checkout, deps) ? void 0 : deps;
};
var unprovisionedWorktrees = (dir2) => listWorktrees(dir2).slice(1).flatMap((worktree) => {
  const deps = worktree.isPrunable ? void 0 : missingDepsOf(worktree.path);
  return deps === void 0 ? [] : [{ path: worktree.path, deps }];
});
var pooledLines = (outcome) => {
  const lines2 = [];
  if (outcome.transfer === "copy") {
    lines2.push("deps: hardlinks failed, files were copied: keep the worktree on the volume of the main checkout");
  }
  if (outcome.footprint.length > 0 && outcome.after === void 0) {
    lines2.push(`deps: install also made ${outcome.footprint.join(", ")}, which a reuse does not: set worktree.depsPool.after to the command that makes them`);
  }
  return lines2;
};
var ranAfter = (after) => after === void 0 ? "" : `, ran ${after}`;
var entryLabel = (outcome) => outcome.version === void 0 ? `pool entry ${outcome.key}` : `pool entry ${outcome.key} version ${outcome.version}`;
var restoredLock = (outcome) => outcome.version === void 0 ? "" : `, restored its ${outcome.lockfile}`;
var MS_PER_HOUR = 60 * 60 * 1e3;
var HOURS_PER_DAY = 24;
var ageOf = (published) => {
  if (published === void 0 || published === 0) return "at an unknown time";
  const hours = Math.max(0, Math.floor((Date.now() - published) / MS_PER_HOUR));
  return hours < HOURS_PER_DAY ? `${hours} h ago` : `${Math.floor(hours / HOURS_PER_DAY)} days ago`;
};
var staleResolution = (outcome) => outcome.version === void 0 ? [] : [
  `deps: ${outcome.lockfile} is gitignored, so this entry holds what an install resolved ${ageOf(outcome.published)}; a dist-tag or range that moved on the registry since is not in it: commit ${outcome.lockfile}, or run jig worktree deps <dir> --refresh`
];
var storedLock = (outcome) => outcome.version === void 0 ? "" : ` along with ${outcome.lockfile}`;
var formatDeps = (outcome) => {
  switch (outcome.kind) {
    case "reused": {
      const counts = `(${outcome.files} files${restoredLock(outcome)})${ranAfter(outcome.after)}`;
      const head = outcome.from === void 0 ? `deps: reused ${entryLabel(outcome)} for ${outcome.lockfile} ${counts}` : `deps: pooled the installed ${outcome.lockfile} dependencies of ${outcome.from} as ${entryLabel(outcome)}, reused them ${counts}`;
      return [head, ...staleResolution(outcome), ...pooledLines(outcome)];
    }
    case "installed":
      if (!outcome.pooled) return [`deps: installed for ${outcome.lockfile} with ${outcome.install}, not pooled: ${outcome.reason}`];
      return [
        `deps: installed for ${outcome.lockfile} with ${outcome.install}, pooled as ${entryLabel(outcome)}${storedLock(outcome)} (${outcome.files} files)`,
        ...pooledLines(outcome)
      ];
    case "saved":
      return [`deps: saved the dependencies for ${outcome.lockfile} as ${entryLabel(outcome)}${storedLock(outcome)} (${outcome.files} files)`, ...pooledLines(outcome)];
    case "kept":
      return [`deps: ${entryLabel(outcome)} for ${outcome.lockfile} already exists, kept as is`];
    case "skipped":
      return [`deps: not pooled, ${outcome.reason}`];
    case "failed":
      return [`deps: failed, ${outcome.detail}`];
    default: {
      const unhandled = outcome;
      return unhandled;
    }
  }
};
var formatPrune = (outcome) => {
  if (outcome.kind === "failed") return [`deps: failed, ${outcome.detail}`];
  const verb = outcome.dryRun ? "would remove" : "removed";
  return [
    ...outcome.entries.map((key) => `deps: ${verb} pool entry ${key}`),
    ...outcome.staging.map((name) => `deps: ${verb} staging folder ${name}`),
    ...outcome.copied.map((key) => `deps: kept pool entry ${key}: its files were copied, not hardlinked, so jig cannot tell whether a checkout uses it`),
    `deps: ${verb} ${outcome.entries.length} pool entries`
  ];
};

// src/hook/dispatch.ts
var NONE2 = { type: "none" };
var AGENT_FLAG = "--agent";
var errorMessage = (error) => error instanceof Error ? error.message : String(error);
var journal = (ctx, entry) => {
  try {
    const turn = ctx.turn ?? readState(ctx.projectRoot, ctx.sessionId)?.turn;
    appendJournal(ctx.projectRoot, { session: ctx.sessionId, agent: ctx.agent, ...entry, ...turn === void 0 ? {} : { turn } });
  } catch {
    return;
  }
};
var journalFailure = (ctx, error) => {
  journal(ctx, { kind: "hook-failure", tool: "jig", message: errorMessage(error) });
};
var trackTurn = (ctx, state) => {
  ctx.turn = state.turn;
  return state;
};
var openSession = (ctx) => trackTurn(ctx, readState(ctx.projectRoot, ctx.sessionId) ?? createSessionState(ctx.sessionId, takeSnapshot(ctx.projectRoot)));
var contextOf = (parts) => parts.length === 0 ? NONE2 : { type: "context", text: parts.join("\n") };
var deliverPostTool = (ctx, state, parts) => {
  if (parts.length === 0) return NONE2;
  if (ctx.buffersPostToolContext !== true) return contextOf(parts);
  const queued = state.pendingContext?.[ctx.agent] ?? [];
  state.pendingContext = { ...state.pendingContext, [ctx.agent]: [...queued, parts.join("\n")] };
  return NONE2;
};
var claimedBrief = (ctx) => ctx.startContext !== void 0 && attempt(ctx, () => claimBrief(ctx)) === true;
var forgetBrief = (ctx) => attempt(ctx, () => releaseBrief(ctx));
var briefText = (ctx) => noteOf(ctx, () => {
  const role = ctx.agent === MAIN_AGENT ? roleOfCall(ctx) : jigRoleOf(ctx);
  return role !== void 0 && !canRoleEdit(ctx.pluginRoot, role) ? void 0 : gateBrief(loadConfig(ctx.projectRoot));
});
var briefOnce = (ctx) => claimedBrief(ctx) ? briefText(ctx) : [];
var briefAtStart = (ctx, takesContext) => {
  if (takesContext === void 0) return [];
  if (!takesContext) {
    forgetBrief(ctx);
    return [];
  }
  claimedBrief(ctx);
  return briefText(ctx);
};
var briefAtSession = (event, ctx, hadState) => {
  if (event.source !== "resume" && event.source !== "fork") return briefAtStart(ctx, ctx.startContext?.session);
  if (ctx.startContext?.session === true || !hadState) claimedBrief(ctx);
  return [];
};
var flushPendingContext = (ctx) => {
  const state = readState(ctx.projectRoot, ctx.sessionId);
  const queued = state?.pendingContext?.[ctx.agent];
  if (state === void 0 || queued === void 0 || queued.length === 0) return NONE2;
  const rest = { ...state.pendingContext };
  delete rest[ctx.agent];
  if (Object.keys(rest).length === 0) delete state.pendingContext;
  else state.pendingContext = rest;
  writeState(ctx.projectRoot, state);
  return contextOf(queued);
};
var compactRunLine = (ctx, now) => {
  try {
    return activeRunContext(ctx.projectRoot, new Date(now));
  } catch (error) {
    journalFailure(ctx, error);
    return void 0;
  }
};
var hasProjectConfig = (projectRoot) => {
  const paths = jigPaths(projectRoot);
  return existsSync20(paths.config) || existsSync20(paths.localConfig);
};
var isDepsPooled = (projectRoot) => hasProjectConfig(projectRoot) && loadConfig(projectRoot).worktree?.depsPool !== void 0;
var toldWorktrees = (ctx, state) => state.toldWorktrees?.[ctx.agent] ?? [];
var tell = (ctx, state, checked, missing) => {
  state.toldWorktrees = { ...state.toldWorktrees, [ctx.agent]: [...toldWorktrees(ctx, state), ...checked.map(toSlash)] };
  if (missing.length === 0) return void 0;
  const jig = `node "${toSlash(join35(ctx.pluginRoot, "bin", "jig.mjs"))}"`;
  return missing.map(({ path: path2, deps }) => {
    const dir2 = toSlash(path2);
    return `jig: worktree ${dir2} has no ${deps} of its own. Before tests, a build or a dev server there, run \`${jig} worktree seed "${dir2}"\` then \`${jig} worktree deps "${dir2}"\` in the foreground: a pool miss installs, which takes minutes.`;
  }).join("\n");
};
var cwdWorktreeNote = (ctx, state) => {
  const root = linkedWorktreeRoot(ctx.cwd);
  if (root === void 0 || toldWorktrees(ctx, state).some((told) => samePath(told, root)) || !isDepsPooled(ctx.projectRoot)) return void 0;
  const deps = missingDepsOf(root);
  return tell(ctx, state, [root], deps === void 0 ? [] : [{ path: root, deps }]);
};
var worktreePathsOf = (ctx) => {
  try {
    return listWorktrees(ctx.projectRoot).map((worktree) => worktree.path);
  } catch (error) {
    journalFailure(ctx, error);
    return void 0;
  }
};
var newWorktreesNote = (ctx, state, before) => {
  const known = [...before, ...toldWorktrees(ctx, state)];
  const missing = unprovisionedWorktrees(ctx.projectRoot).filter((worktree) => !known.some((path2) => samePath(path2, worktree.path)));
  return tell(ctx, state, missing.map((worktree) => worktree.path), missing);
};
var attempt = (ctx, action) => {
  try {
    return action();
  } catch (error) {
    journalFailure(ctx, error);
    return void 0;
  }
};
var noteOf = (ctx, note) => {
  const text6 = attempt(ctx, note);
  return text6 === void 0 ? [] : [text6];
};
var launchDirOf = (ctx, state) => state.launchDir ?? ctx.projectRoot;
var rulesSession = (ctx) => {
  const state = openSession(ctx);
  if (state.toldRules?.[ctx.agent] === void 0) markTold(state, ctx.agent, ctx.native?.atStart(launchDirOf(ctx, state)) ?? []);
  return state;
};
var rulesFor = (ctx, state, targets) => noteOf(ctx, () => deliver(state, ctx.agent, targets)?.text);
var absoluteIn = (ctx, file) => resolve18(ctx.projectRoot, file);
var sessionStart = (event, ctx) => {
  const now = Date.now();
  ensureJigDir(ctx.projectRoot);
  const plan = loadPlan(ctx.projectRoot, ctx.pluginRoot);
  pruneStates(ctx.projectRoot, now);
  pruneGateClaims(ctx.projectRoot, now);
  rotateJournal(ctx.projectRoot, now);
  const snapshot3 = takeSnapshot(ctx.projectRoot);
  const known = readState(ctx.projectRoot, ctx.sessionId);
  const state = known ?? createSessionState(ctx.sessionId, snapshot3);
  resetSnapshot(state, snapshot3);
  trackTurn(ctx, state);
  if (event.source !== "compact" && ctx.agent === MAIN_AGENT) state.launchDir = ctx.cwd;
  const parts = [];
  if (event.source === "compact") {
    resetTold(state, ctx.agent);
    resetGateSkills(ctx.projectRoot, ctx.sessionId, ctx.agent);
    const runLine = compactRunLine(ctx, now);
    if (runLine !== void 0) {
      parts.push(runLine);
    }
  }
  parts.push(...noteOf(ctx, () => cwdWorktreeNote(ctx, state)));
  if (ctx.role !== void 0 && ctx.agent === MAIN_AGENT) parts.push(roleReportContract(ctx.role, reportSchemaFile(ctx.pluginRoot, ctx.role)));
  parts.push(...briefAtSession(event, ctx, known !== void 0));
  writeState(ctx.projectRoot, state);
  const driftLine = configDriftLine(plan);
  if (driftLine !== void 0) {
    parts.push(driftLine);
  }
  return contextOf(parts);
};
var compact = (ctx) => {
  const state = openSession(ctx);
  resetTold(state, ctx.agent);
  resetGateSkills(ctx.projectRoot, ctx.sessionId, ctx.agent);
  writeState(ctx.projectRoot, state);
  if (ctx.agent !== MAIN_AGENT || ctx.startContext?.session === false) forgetBrief(ctx);
  return NONE2;
};
var isRuleFile = (path2) => RULE_FILES.includes(basename5(path2));
var markReadRules = (ctx, state, paths) => {
  markTold(state, ctx.agent, paths.filter(isRuleFile));
};
var touch = (event, ctx) => {
  const state = rulesSession(ctx);
  if (event.read) {
    markReadRules(ctx, state, event.paths);
    const native = ctx.native;
    if (native !== void 0) {
      for (const path2 of event.paths) markTold(state, ctx.agent, native.onRead(path2, launchDirOf(ctx, state)));
    }
  }
  const parts = [...briefOnce(ctx), ...rulesFor(ctx, state, event.paths)];
  const outcome = deliverPostTool(ctx, state, parts);
  writeState(ctx.projectRoot, state);
  return outcome;
};
var instructionsLoaded = (event, ctx) => {
  const state = rulesSession(ctx);
  markTold(state, ctx.agent, [event.file]);
  writeState(ctx.projectRoot, state);
  return NONE2;
};
var RETRY2 = "jig: repeat the same edit after you have taken these instructions into account; it will pass.";
var rulesBackstop = (ctx, files) => {
  const state = rulesSession(ctx);
  const delivery = deliver(state, ctx.agent, files.map((file) => absoluteIn(ctx, file)), { requireRules: true });
  if (delivery === void 0) return void 0;
  writeState(ctx.projectRoot, state);
  return `${delivery.text}

${RETRY2}`;
};
var prompt = (event, ctx) => {
  if (isImplementer(ctx.role) && holdsHiddenScenarios(event.text ?? "")) return { type: "block", reason: HIDDEN_DENIAL };
  const state = openSession(ctx);
  resetSnapshot(state, takeSnapshot(ctx.projectRoot));
  state.turn += 1;
  ctx.turn = state.turn;
  writeState(ctx.projectRoot, state);
  return NONE2;
};
var preInvocation = (event, ctx) => {
  if (event.invocationNum === 0) {
    const gated = prompt({ kind: "prompt", ...event.text === void 0 ? {} : { text: event.text } }, ctx);
    if (gated.type !== "none") return gated;
  }
  return flushPendingContext(ctx);
};
var gateFile = (event, ctx) => {
  const weakened = configWeakening(ctx.projectRoot, event.file, event.edits);
  if (weakened.length > 0) {
    journal(ctx, { kind: "deny", tool: "jig", rule: "jig/config-guard", file: event.file, message: weakened.join(", ") });
    return { type: "ask", reason: weakeningQuestion(event.file, weakened) };
  }
  const verdict2 = gateEdit({
    projectRoot: ctx.projectRoot,
    pluginRoot: ctx.pluginRoot,
    sessionId: ctx.sessionId,
    agent: ctx.agent,
    file: event.file,
    edits: event.edits,
    config: loadConfig(ctx.projectRoot)
  });
  for (const hit of verdict2.hits) {
    journal(ctx, { kind: "deny", tool: "jig", rule: hit.rule, file: event.file, ...hit.line === void 0 ? {} : { line: hit.line }, message: hit.message });
  }
  return verdict2.reason === void 0 ? NONE2 : { type: "deny", reason: verdict2.reason };
};
var preEdit = (event, ctx) => {
  const rules = rulesBackstop(ctx, [event.file]);
  return rules === void 0 ? gateFile(event, ctx) : { type: "deny", reason: rules };
};
var prePatch = (event, ctx) => {
  const rules = rulesBackstop(ctx, event.files.map((file) => file.file));
  if (rules !== void 0) return { type: "deny", reason: rules };
  const reasons = event.files.map((file) => gateFile(file, ctx)).flatMap((outcome) => outcome.type === "deny" || outcome.type === "ask" ? [outcome.reason] : []);
  return reasons.length === 0 ? NONE2 : { type: "deny", reason: reasons.join("\n\n") };
};
var editToolFindings = async (ctx, file) => {
  let runs;
  try {
    runs = await checkEdit(loadPlan(ctx.projectRoot, ctx.pluginRoot), ctx.projectRoot, file);
  } catch (error) {
    journalFailure(ctx, error);
    return [];
  }
  for (const toolRun of runs) {
    if (toolRun.failure !== void 0) {
      journal(ctx, { kind: "tool-failure", tool: toolRun.tool, file, message: toolRun.failure, durationMs: toolRun.durationMs });
    }
    for (const finding of toolRun.findings) {
      journal(ctx, { kind: "finding", tool: finding.tool, rule: finding.rule, file: finding.file, line: finding.line, message: finding.message });
    }
  }
  return runs.flatMap((toolRun) => toolRun.findings);
};
var postEdit = async (files, ctx) => {
  const now = Date.now();
  const state = rulesSession(ctx);
  const toolFindings = [];
  for (const file of files) {
    state.edits.push({ path: file, at: now, agent: ctx.agent });
    toolFindings.push(...await editToolFindings(ctx, file));
  }
  const findingLines = collapseFindings(toolFindings);
  const worktreeNote = noteOf(ctx, () => cwdWorktreeNote(ctx, state));
  const rules = rulesFor(ctx, state, files.map((file) => absoluteIn(ctx, file)));
  const outcome = deliverPostTool(ctx, state, [...briefOnce(ctx), ...rules, ...limitLines(findingLines, POST_EDIT_LINE_LIMIT, ctx.pluginRoot), ...worktreeNote]);
  writeState(ctx.projectRoot, state);
  return outcome;
};
var jigRoleOf = (ctx) => ctx.agentType !== void 0 && JIG_AGENT.test(ctx.agentType) ? roleOf(ctx.agentType) : void 0;
var roleOfCall = (ctx) => jigRoleOf(ctx) ?? ctx.role;
var preSpawn = (event) => isImplementer(roleOf(event.agentType)) && holdsHiddenScenarios(event.prompt) ? { type: "deny", reason: HIDDEN_DENIAL } : NONE2;
var preShell = (event, ctx) => {
  const role = roleOfCall(ctx);
  const command = event.kind === "pre-shell" ? event.command ?? "" : "";
  const roleDenial = isImplementer(role) || role === LEARNING_TRIAGE ? "jig/role: only the runner may open a request for this role." : void 0;
  const denial = event.kind === "pre-forge" ? roleDenial : roleShellDenial(role, command);
  if (denial !== void 0) {
    journal(ctx, { kind: "deny", tool: "jig", rule: role ?? "", message: command });
    return { type: "deny", reason: denial };
  }
  let outcome = NONE2;
  try {
    const problem = event.kind === "pre-forge" ? openingProblem(ctx.cwd, event.source) : forgeProblem(event.cwd ?? ctx.cwd, command, roleDenial);
    if (problem && (!event.interactive || roleDenial)) return { type: "deny", reason: problem };
    if (problem) outcome = { type: "ask", reason: problem };
  } catch {
    return { type: "deny", reason: "jig/pre-mr: cannot read the branch verification status. Check the checkout and rerun jig pre-mr." };
  }
  if (event.kind === "pre-forge" || !hasProjectConfig(ctx.projectRoot)) return outcome;
  const snapshot3 = takeSnapshot(ctx.projectRoot);
  const worktrees = isDepsPooled(ctx.projectRoot) ? worktreePathsOf(ctx) : void 0;
  openShellCall(ctx.projectRoot, ctx.sessionId, event.callId, worktrees === void 0 ? { snapshot: snapshot3 } : { snapshot: snapshot3, worktrees });
  return outcome;
};
var attributeShellChanges = (ctx, state, before) => {
  const at2 = Date.now();
  for (const path2 of changedSince(ctx.projectRoot, before)) {
    state.edits.push({ path: path2, at: at2, agent: ctx.agent, via: "shell" });
  }
};
var postShell = (event, ctx) => {
  const call = event.isBackground ? void 0 : closeShellCall(ctx.projectRoot, ctx.sessionId, event.callId);
  const paths = event.paths ?? [];
  const brief = briefOnce(ctx);
  if (call === void 0 && paths.length === 0 && brief.length === 0) return NONE2;
  const state = rulesSession(ctx);
  markReadRules(ctx, state, paths);
  const rules = rulesFor(ctx, state, paths);
  if (call !== void 0) attributeShellChanges(ctx, state, call.snapshot);
  const before = call?.worktrees;
  const worktreeNote = before === void 0 ? [] : noteOf(ctx, () => newWorktreesNote(ctx, state, before));
  const outcome = deliverPostTool(ctx, state, [...brief, ...rules, ...worktreeNote]);
  writeState(ctx.projectRoot, state);
  return outcome;
};
var AGENT_PATH = /\S*[\\/]agents[\\/]([\w-]+)\.md\b/g;
var subagentStart = (event, ctx) => {
  const prompt2 = event.prompt?.replace(AGENT_PATH, "agent jig:$1");
  journal(ctx, { kind: "subagent-start", tool: "jig", rule: event.agentType, ...prompt2 === void 0 ? {} : { message: prompt2 } });
  const state = openSession(ctx);
  resetTold(state, ctx.agent);
  writeState(ctx.projectRoot, state);
  logToActiveJournal(ctx.projectRoot, agentRow("start", event.agentId, event.agentType, event.details));
  return contextOf(briefAtStart(ctx, ctx.startContext?.subagent));
};
var checkReport = (ctx, role, reports) => {
  const schemaFile = reportSchemaFile(ctx.pluginRoot, role);
  let problems = [];
  for (const report of reports) {
    if (report === void 0) continue;
    problems = reportProblems(report, schemaFile);
    if (problems.length === 0) return NONE2;
  }
  journal(ctx, { kind: "report-block", tool: "jig", rule: role, message: problems.join("; ") });
  return { type: "block", reason: reportBlock(problems, schemaFile) };
};
var subagentStop = (event, ctx) => {
  if (JIG_AGENT.test(event.agentType) && !event.stopHookActive) {
    const outcome = checkReport(ctx, roleOf(event.agentType), [event.message, handbackReportIn(event.transcriptPath)]);
    if (outcome.type === "block") return outcome;
  }
  if (event.agentId) logToActiveJournal(ctx.projectRoot, agentRow("stop", event.agentId, "", event.details));
  return NONE2;
};
var roleSessionReport = (event, ctx) => ctx.role === void 0 || event.stopHookActive || event.message === void 0 ? NONE2 : checkReport(ctx, ctx.role, [event.message]);
var stop = async (event, ctx) => {
  const report = roleSessionReport(event, ctx);
  if (report.type !== "none") return report;
  const state = openSession(ctx);
  const attributesShell = ctx.attributesShell === true;
  if (attributesShell) {
    for (const callId of openShellCalls(ctx.projectRoot, ctx.sessionId)) {
      const call = closeShellCall(ctx.projectRoot, ctx.sessionId, callId);
      if (call !== void 0) attributeShellChanges(ctx, state, call.snapshot);
    }
  }
  const verdict2 = await stopGate({ projectRoot: ctx.projectRoot, pluginRoot: ctx.pluginRoot, state, stopHookActive: event.stopHookActive, attributesShell });
  writeState(ctx.projectRoot, state);
  for (const note of verdict2.notes) {
    journal(ctx, note);
  }
  return verdict2.outcome;
};
var route = (event, ctx) => {
  switch (event.kind) {
    case "session-start":
      return sessionStart(event, ctx);
    case "compact":
      return compact(ctx);
    case "prompt":
      return prompt(event, ctx);
    case "pre-invocation":
      return preInvocation(event, ctx);
    case "pre-edit":
      return preEdit(event, ctx);
    case "pre-patch":
      return prePatch(event, ctx);
    case "post-edit":
      return postEdit([event.file], ctx);
    case "post-patch":
      return postEdit(event.files, ctx);
    case "touch":
      return touch(event, ctx);
    case "instructions-loaded":
      return instructionsLoaded(event, ctx);
    case "pre-shell":
    case "pre-forge":
      return preShell(event, ctx);
    case "pre-spawn":
      return preSpawn(event);
    case "post-shell":
      return postShell(event, ctx);
    case "subagent-start":
      return subagentStart(event, { ...ctx, agent: event.agentId });
    case "subagent-stop":
      return subagentStop(event, { ...ctx, agent: event.agentId });
    case "stop":
      return stop(event, ctx);
  }
};
var dispatch2 = async (event, base, pluginRoot = resolvePluginRoot()) => {
  const ctx = { ...base, pluginRoot, agent: base.agentId ?? MAIN_AGENT };
  try {
    return await route(event, ctx);
  } catch (error) {
    journalFailure(ctx, error);
    return NONE2;
  }
};
var handleHook = async (name, raw, env = process.env, adapter = resolveAdapter()) => {
  let parsed;
  try {
    parsed = adapter.parseHookInput(name, raw, env);
  } catch {
    return "";
  }
  if (parsed === void 0) return "";
  const outcome = await dispatch2(
    parsed.event,
    {
      ...parsed.base,
      attributesShell: adapter.attributesShell,
      ...adapter.buffersPostToolContext === true ? { buffersPostToolContext: true } : {},
      startContext: adapter.startContext,
      native: adapter.native
    },
    resolvePluginRoot(env)
  );
  return adapter.formatOutcome(parsed.event.kind, outcome);
};
var parseHookArgs = (args) => {
  const at2 = args.indexOf(AGENT_FLAG);
  if (at2 === -1) return { name: args[0] ?? "", adapter: resolveAdapter() };
  const agent = args[at2 + 1];
  if (agent === void 0) throw new Error(`${AGENT_FLAG} needs an agent name`);
  const positional = args.filter((_, index) => index !== at2 && index !== at2 + 1);
  return { name: positional[0] ?? "", adapter: resolveAdapter(agent) };
};
var readStdin = async () => {
  const chunks = [];
  for await (const chunk2 of process.stdin) {
    chunks.push(typeof chunk2 === "string" ? Buffer.from(chunk2) : chunk2);
  }
  return Buffer.concat(chunks).toString("utf8");
};
var traceHook = (name, adapter, raw, output) => {
  const log = process.env["JIG_HOOK_LOG"];
  if (log === void 0 || log === "") return;
  try {
    appendFileSync4(log, `${JSON.stringify({ at: (/* @__PURE__ */ new Date()).toISOString(), name, agent: adapter.name, input: raw, output })}
`);
  } catch {
    return;
  }
};
var runHook = async (args) => {
  const { name, adapter } = parseHookArgs(args);
  try {
    const raw = await readStdin();
    const output = await handleHook(name, raw, process.env, adapter);
    traceHook(name, adapter, raw, output);
    if (output !== "") {
      process.stdout.write(output);
    }
  } catch {
    return 0;
  }
  return 0;
};

// src/init/init.ts
import { existsSync as existsSync21, readFileSync as readFileSync34 } from "node:fs";

// src/init/ui/ui.ts
import { posix as posix5 } from "node:path";
var FRAMEWORKS = ["react", "vue", "solid-js", "svelte", "astro", "preact", "lit", "@angular/core"];
var NATIVE_STACKS = ["@capacitor/core", "react-native", "expo", "nativescript"];
var DESKTOP_WIDTHS = [1280, 1920];
var runtimeOf = (packages, files) => {
  if (packages.has("electron")) return "electron";
  const hasTauriConfig = files.some((file) => posix5.basename(file) === "tauri.conf.json");
  return [...packages].some((name) => name.startsWith("@tauri-apps/")) || hasTauriConfig ? "tauri" : "browser";
};
var proposeTargets = (packages, files, notes) => {
  const has = (...names) => names.some((name) => packages.has(name));
  const runtime = runtimeOf(packages, files);
  const isNativeOnly = has("react-native", "expo", "nativescript") && !has("react-dom");
  const targets = [];
  if (!isNativeOnly) {
    targets.push({ name: runtime === "browser" ? "web" : "desktop", runtime, widths: DESKTOP_WIDTHS });
    notes.push(`runtime ${runtime}: ${runtime === "browser" ? "no tauri or electron dependency" : "desktop shell dependency"}`);
  }
  if (has(...NATIVE_STACKS)) {
    targets.push({ name: "mobile-app", runtime: "native", proof: "manual" });
    notes.push("native app stack: target is proven by hand");
  }
  return targets;
};
var detectUiFrom = (packages, files) => {
  if (![...FRAMEWORKS, ...NATIVE_STACKS].some((name) => packages.has(name))) {
    return { proposal: void 0, notes: ["no UI framework dependency: no ui key proposed"], questions: [] };
  }
  const notes = [];
  const targets = proposeTargets(packages, files, notes);
  const questions = [
    "ui.targets: does the app also run on a phone or another viewport class? Add a target with widths and input: coarse.",
    "ui.themes: name every theme the app has, and for more than one, how the app switches between them (switch: media, act or launch). The proposal holds one default theme.",
    "ui.locales: which languages must be proven, longest texts first, and how the app switches its language?",
    "ui.components: where do the shared components live (dirs), and which component replaces each raw element (map)?",
    "ui.tokens: where is the design token table (DTCG JSON), or which command prints it?"
  ];
  return { proposal: { targets, themes: [{ name: "default" }] }, notes, questions };
};
var detectUi = (projectRoot, packages) => detectUiFrom(new Set(packages), projectFiles(projectRoot));

// src/init/init.ts
var SCHEMA_URL = "https://raw.githubusercontent.com/PetukhovArt/jig/main/schema/config.schema.json";
var BOUNDARIES_PLUGIN = "eslint-plugin-boundaries";
var BOUNDARIES_IGNORE = "boundaries/*";
var USAGE3 = "usage: jig init [--update] [--json]";
var EXIT_USAGE3 = 2;
var NAME_WIDTH = 12;
var isObject3 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var readSharedConfig = (projectRoot) => {
  const path2 = jigPaths(projectRoot).config;
  if (!existsSync21(path2)) return {};
  try {
    const value = parseJsonc(readFileSync34(path2, "utf8"));
    return isObject3(value) ? value : {};
  } catch {
    return {};
  }
};
var proposedSetting = (found) => found.command === void 0 ? {} : { command: found.command };
var buildProposal = (base, discovery, config, ui2) => {
  const proposal = { $schema: SCHEMA_URL, ...base };
  if (ui2 !== void 0 && !Object.hasOwn(base, "ui")) proposal["ui"] = ui2;
  for (const found of discovery.found) {
    if (found.status === "ready" && !isListed(config, found)) {
      proposal[found.name] = proposedSetting(found);
    }
  }
  return withTypesCheck(proposal, discovery, config);
};
var withTypesCheck = (proposal, discovery, config) => {
  const check2 = typesCheck(discovery.typeCheck);
  const command = discovery.typeCheck.script?.command;
  if (check2 === void 0 || command === void 0) return proposal;
  if (!isListed(config, { name: "tsc" })) proposal["tsc"] = false;
  const checks = Array.isArray(proposal["checks"]) ? proposal["checks"] : [];
  const isCovered = checks.some(
    (entry) => isObject3(entry) && (entry["name"] === TYPES_CHECK_NAME || typeof entry["run"] === "string" && entry["run"].startsWith(command))
  );
  if (!isCovered) proposal["checks"] = [...checks, check2];
  return proposal;
};
var typeCheckLine = (detection) => {
  const { script } = detection;
  if (script === void 0) return "type check: no type-check script in package.json, jig runs tsc";
  const named = `script "${script.script}" (${script.command})`;
  if (!script.takesFiles) return `type check: ${named} is not proposed as a check: ${script.reason ?? "it takes no file list"}`;
  if (detection.globs.length === 0) return `type check: ${named} takes files, but the project has no .ts, .tsx or .vue files`;
  return `type check: ${named} takes files: proposed as check "${TYPES_CHECK_NAME}" with "tsc": false`;
};
var questionsFor = (discovery, boundaries, hasSlots) => {
  const byName = new Map(discovery.found.map((found) => [found.name, found]));
  const setupOf = (name) => catalogEntry(name)?.setup.join(", then ") ?? "";
  const questions = hasSlots ? [] : ["App run command (slots.dev) and install command (slots.install), if the project runs an app."];
  const stratum = byName.get("stratum");
  const stratumState = stratum === void 0 ? "not installed" : stratum.status === "ready" ? "configured" : "installed, no stratum.config.jsonc";
  const port = boundaries ? ` ${BOUNDARIES_PLUGIN} is present: port its rules to stratum, then "eslint": { "ignoreRules": ["${BOUNDARIES_IGNORE}"] }.` : "";
  questions.push(`stratum for module layers (${stratumState}): needed? Setup: ${setupOf("stratum")}.${port}`);
  const typeCheck = discovery.typeCheck.script;
  if (typeCheck?.takesFiles === true && !typeCheck.command.includes("--unchecked-ok")) {
    questions.push(
      `ts-decl-check exits 2 for a file no tsconfig covers, and check "${TYPES_CHECK_NAME}" then fails: add --unchecked-ok to script "${typeCheck.script}" if such files are fine.`
    );
  }
  return questions;
};
var buildInitReport = (projectRoot, update) => {
  const discovery = discover(projectRoot);
  const config = loadConfig(projectRoot);
  const base = update ? readSharedConfig(projectRoot) : {};
  const boundaries = discovery.packages.includes(BOUNDARIES_PLUGIN);
  const drift = update ? configDrift(projectRoot, config, resolveTools(projectRoot, config).unresolved) : [];
  const listed2 = update ? config : { tools: {} };
  const ui2 = Object.hasOwn(base, "ui") ? void 0 : detectUi(projectRoot, discovery.packages);
  const questions = [...questionsFor(discovery, boundaries, config.slots !== void 0), ...ui2?.questions ?? []];
  return { update, discovery, boundaries, drift, questions, uiNotes: ui2?.notes ?? [], proposal: buildProposal(base, discovery, listed2, ui2?.proposal) };
};
var foundLine = (found) => {
  const facts2 = [
    found.status === "ready" ? "ready" : "needs setup",
    found.markers.length > 0 ? `markers ${found.markers.join(", ")}` : "no marker config",
    ...found.packages.length > 0 ? [`packages ${found.packages.join(", ")}`] : [],
    ...found.command === void 0 ? [] : [`command ${found.command}`],
    found.bin === void 0 ? "binary not installed" : `binary ${found.bin.join(" ")}`,
    ...found.status === "needs-setup" && found.setup.length > 0 ? [`setup: ${found.setup.join(", then ")}`] : []
  ];
  return `  ${found.name.padEnd(NAME_WIDTH)} ${facts2.join("; ")}`;
};
var formatInitReport = (report) => {
  const foundNames = new Set(report.discovery.found.map((found) => found.name));
  const missing = CATALOG.filter((entry) => !foundNames.has(entry.name)).map((entry) => entry.name);
  const lines2 = [
    `jig init${report.update ? " --update" : ""}: discovery by the jig catalog; nothing is written.`,
    "",
    "found:",
    ...report.discovery.found.map(foundLine),
    ...missing.length > 0 ? [`not found: ${missing.join(", ")}`] : [],
    `${BOUNDARIES_PLUGIN}: ${report.boundaries ? "declared in package.json" : "absent"}`,
    typeCheckLine(report.discovery.typeCheck)
  ];
  if (report.update) {
    lines2.push("", "drift:", ...report.drift.length > 0 ? report.drift.map((reason) => `  ${reason}`) : ["  none"]);
  }
  if (report.uiNotes.length > 0) lines2.push("", "ui detection:", ...report.uiNotes.map((note) => `  ${note}`));
  lines2.push("", "ask the user (code cannot know):", ...report.questions.map((question) => `  - ${question}`));
  lines2.push("", "proposal for .jig/config.jsonc:", JSON.stringify(report.proposal, null, 2));
  return `${lines2.join("\n")}
`;
};
var runInit = (args) => {
  const unknown = args.filter((arg) => arg !== "--update" && arg !== "--json");
  if (unknown.length > 0) {
    process.stderr.write(`jig: ${USAGE3}
`);
    return EXIT_USAGE3;
  }
  const report = buildInitReport(resolveProjectRoot(process.cwd()), args.includes("--update"));
  process.stdout.write(args.includes("--json") ? `${JSON.stringify(report, null, 2)}
` : formatInitReport(report));
  return 0;
};

// src/loop/loop.ts
import { mkdirSync as mkdirSync15, writeFileSync as writeFileSync11 } from "node:fs";
import { join as join36 } from "node:path";
var DEFAULT_DAYS = 7;
var DAY_MS2 = 24 * 60 * 60 * 1e3;
var MIN_TURNS = 2;
var MAX_EXAMPLES = 3;
var SINGLE_RECORD_KINDS = /* @__PURE__ */ new Set(["gate-giveup", "gate-unresolved", "hook-failure", "tool-failure"]);
var DISTINCT_TURN_KINDS = /* @__PURE__ */ new Set(["deny", "finding", "gate-block"]);
var byTime = (left, right) => Date.parse(left.ts) - Date.parse(right.ts);
var turnKey = (record2, index) => record2.turn === void 0 ? `record:${index}` : JSON.stringify([record2.session, record2.turn]);
var isCandidate = (group) => {
  if (SINGLE_RECORD_KINDS.has(group.kind)) return true;
  return DISTINCT_TURN_KINDS.has(group.kind) && group.turns.size >= MIN_TURNS;
};
var compareCandidates = (left, right) => right.count - left.count || left.kind.localeCompare(right.kind) || (left.rule ?? "").localeCompare(right.rule ?? "") || (left.file ?? "").localeCompare(right.file ?? "");
var findCandidates = (records) => {
  const groups = /* @__PURE__ */ new Map();
  for (const [index, record2] of [...records].sort(byTime).entries()) {
    const key = JSON.stringify([record2.kind, record2.rule ?? null, record2.file ?? null]);
    let group = groups.get(key);
    if (group === void 0) {
      group = {
        kind: record2.kind,
        records: [],
        turns: /* @__PURE__ */ new Set(),
        ...record2.rule !== void 0 && { rule: record2.rule },
        ...record2.file !== void 0 && { file: record2.file }
      };
      groups.set(key, group);
    }
    group.records.push(record2);
    group.turns.add(turnKey(record2, index));
  }
  return [...groups.values()].filter(isCandidate).map((group) => ({
    kind: group.kind,
    ...group.rule !== void 0 && { rule: group.rule },
    ...group.file !== void 0 && { file: group.file },
    count: group.records.length,
    examples: group.records.slice(0, MAX_EXAMPLES)
  })).sort(compareCandidates);
};
var cell = (text6) => text6.replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
var formatLocation = (record2) => {
  if (record2.file === void 0) return void 0;
  return record2.line === void 0 ? record2.file : `${record2.file}:${record2.line}`;
};
var formatExample = (record2) => {
  const location2 = formatLocation(record2);
  const parts = [location2 === void 0 ? void 0 : `\`${location2}\``, record2.ts, record2.message];
  return cell(parts.filter((part) => part !== void 0).join(" "));
};
var formatCandidateTable = (candidates2) => {
  if (candidates2.length === 0) return ["No candidates."];
  const rows2 = candidates2.map(
    (candidate) => `| ${candidate.kind} | ${cell(candidate.rule ?? "")} | ${candidate.count} | ${candidate.examples.map(formatExample).join("<br>")} |`
  );
  return ["| Signal | Rule | Count | Examples |", "| --- | --- | --- | --- |", ...rows2];
};
var formatCounts = (records) => {
  const counts = /* @__PURE__ */ new Map();
  for (const record2 of records) {
    counts.set(record2.kind, (counts.get(record2.kind) ?? 0) + 1);
  }
  if (counts.size === 0) return ["No records."];
  const rows2 = [...counts].sort(([left], [right]) => left.localeCompare(right)).map(([kind, count]) => `| ${kind} | ${count} |`);
  return ["| Kind | Count |", "| --- | --- |", ...rows2];
};
var formatCandidates = (records, from, to, days) => [
  "# jig loop candidates",
  "",
  `Window: ${from.toISOString()} .. ${to.toISOString()} (${days} days)`,
  "",
  "## Candidates",
  "",
  ...formatCandidateTable(findCandidates(records)),
  "",
  "## Counts",
  "",
  ...formatCounts(records),
  ""
].join("\n");
var parseDays = (args) => {
  if (args.length === 0) return DEFAULT_DAYS;
  const [flag, value, ...rest] = args;
  const days = Number(value);
  const isValid = flag === "--days" && rest.length === 0 && Number.isInteger(days) && days > 0;
  if (!isValid) {
    throw new Error("usage: jig loop [--days <positive integer>]");
  }
  return days;
};
var runLoop = (args) => {
  const days = parseDays(args);
  const projectRoot = resolveProjectRoot(process.cwd());
  const to = /* @__PURE__ */ new Date();
  const from = new Date(to.getTime() - days * DAY_MS2);
  const records = readJournal(projectRoot, from.getTime());
  const dir2 = join36(ensureJigDir(projectRoot).runs, "_loop", to.toISOString().slice(0, 10));
  mkdirSync15(dir2, { recursive: true });
  const path2 = join36(dir2, "candidates.md");
  writeFileSync11(path2, formatCandidates(records, from, to, days));
  process.stdout.write(`${path2}
`);
  return 0;
};

// src/correct/inputs.ts
import { existsSync as existsSync30, mkdirSync as mkdirSync20, readdirSync as readdirSync18, readFileSync as readFileSync42, statSync as statSync15, writeFileSync as writeFileSync15 } from "node:fs";
import { join as join46 } from "node:path";
import { parseArgs as parseArgs5 } from "node:util";

// src/review/cost.ts
import { appendFileSync as appendFileSync5, existsSync as existsSync29, mkdirSync as mkdirSync19, readdirSync as readdirSync17, readFileSync as readFileSync41, statSync as statSync14 } from "node:fs";
import { homedir as homedir5 } from "node:os";
import { basename as basename7, dirname as dirname18, join as join45 } from "node:path";
import { parseArgs as parseArgs4 } from "node:util";

// src/review/prices.ts
var DEFAULT_PRICES = Object.fromEntries(
  Object.entries(families_default).map(([name, { input, output }]) => [name, { input, output }])
);
var CACHE_MULTIPLIERS = { write5m: 1.25, write1h: 2, read: 0.1 };
var priceOf = (model, prices) => prices[model] ?? Object.entries(prices).find(([family]) => model.includes(family))?.[1];

// src/review/review-plan.ts
import { randomBytes as randomBytes2 } from "node:crypto";
import { existsSync as existsSync28, readFileSync as readFileSync40, readdirSync as readdirSync16 } from "node:fs";
import { tmpdir as tmpdir2 } from "node:os";
import { isAbsolute as isAbsolute10, join as join44, relative as relative9, resolve as resolve21 } from "node:path";
import { parseArgs as parseArgs3 } from "node:util";

// src/rules/test-reason.ts
import { createHash as createHash8 } from "node:crypto";
import { isAbsolute as isAbsolute9, relative as relative8, resolve as resolve19 } from "node:path";
var branch = (root) => gitCurrentBranch(root) ?? gitShortSha(root) ?? "";
function declarations(root, file, scope2) {
  const pattern = languageFor(file)?.testCase;
  const cases = /* @__PURE__ */ new Map();
  if (!pattern) return cases;
  const lines2 = fileSource(root, file)()?.split(/\r?\n/) ?? [];
  const counts = /* @__PURE__ */ new Map();
  for (const [index, line] of lines2.entries()) {
    for (const match of line.matchAll(pattern)) {
      const start = line.slice(match.index).trim();
      const signature = start.endsWith("]") || start.endsWith("(") ? start + (lines2[index + 1]?.trim() ?? "") : start;
      const ordinal = (counts.get(signature) ?? 0) + 1;
      counts.set(signature, ordinal);
      const id = createHash8("sha256").update(JSON.stringify([scope2, file, signature, ordinal])).digest("hex");
      const at2 = index + 1;
      cases.set(at2, [...cases.get(at2) ?? [], id]);
    }
  }
  return cases;
}
function runTestReason(args, cwd = process.cwd()) {
  const [location2, reason, why] = args;
  const match = /^(.*?):(\d+)(?:#(\d+))?$/.exec(location2 ?? "");
  if (!match?.[1] || !why?.trim() || why.length > JOURNAL_MESSAGE_MAX || args.length !== 3 || reason !== "contract" && reason !== "regression") {
    throw new Error(`usage: jig test-reason <file>:<line>[#case] contract|regression "<why up to ${JOURNAL_MESSAGE_MAX} characters>"`);
  }
  const root = resolveProjectRoot(cwd);
  const file = toSlash(relative8(root, resolve19(cwd, match[1])));
  if (isAbsolute9(file) || file.startsWith("../")) throw new Error("test must be inside the project");
  const line = Number(match[2]);
  const cases = declarations(root, file, branch(root)).get(line);
  if (cases && cases.length > 1 && !match[3]) throw new Error("multiple cases on this line, append #1, #2, ...");
  const id = cases?.[Number(match[3] ?? 1) - 1];
  if (!id) throw new Error(`no test declaration at ${location2}`);
  ensureJigDir(root);
  appendJournal(root, { kind: "test-reason", session: "cli", agent: "main", file, line, rule: reason, testId: id, message: why.trim() });
  return 0;
}
function testReasons(root) {
  const scope2 = branch(root);
  const recorded = /* @__PURE__ */ new Map();
  for (const row of readJournal(root)) {
    if (row.kind === "test-reason" && row.testId && row.message) {
      recorded.set(row.testId, `${row.rule} ${JSON.stringify(row.message)}`);
    }
  }
  return (file, chunk2) => {
    const cases = declarations(root, file, scope2);
    const reasons = [];
    let line = 0;
    for (const raw of chunk2) {
      const hunk = /^@@ -[\d,]+ \+(\d+)/.exec(raw);
      if (hunk) line = Number(hunk[1]);
      if (raw.startsWith("+")) {
        const added = cases.get(line) ?? [];
        added.forEach((id, index) => {
          const suffix = added.length > 1 ? "#" + (index + 1) : "";
          reasons.push(`test-reason ${file}:${line}${suffix} ${recorded.get(id) ?? "missing"}`);
        });
      }
      if (raw.startsWith("+") || raw.startsWith(" ")) line++;
    }
    return reasons;
  };
}

// src/ui/references.ts
import { copyFileSync as copyFileSync3, existsSync as existsSync22, mkdirSync as mkdirSync16, readFileSync as readFileSync35, writeFileSync as writeFileSync12 } from "node:fs";
import { dirname as dirname17, join as join38 } from "node:path";

// src/ui/dir.ts
import { join as join37 } from "node:path";
var DEVIATIONS_FILE = "deviations.md";
var EVIDENCE_PAGE = "index.html";
var uiBranchDir = (root) => join37(ensureJigDir(root).ui, branchDirName(root));
var existingUiBranchDir = (root) => join37(jigPaths(root).ui, branchDirName(root));

// src/ui/references.ts
var REFERENCES_FILE = "references.json";
var REFERENCE_IMAGE = "image.png";
var REFERENCE_TREE = "tree.json";
var MISSING_REFERENCES = `no references recorded for this branch: step 2 of flow ui lists the task's references (jig ui reference add "<source>") or records none (jig ui reference none "<reason>")`;
var ENTRY_KEYS = ["n", "source", "covers", "image", "tree", "unattached"];
var FILE_KEYS = ["$schema", "version", "none", "entries"];
var referencesFile = (root) => join38(existingUiBranchDir(root), REFERENCES_FILE);
var referenceDir = (root, n) => join38(uiBranchDir(root), "references", String(n));
var readEntry = (validator, value, path2) => {
  const object = validator.object(value, path2, ENTRY_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["n", "source"])) return void 0;
  const n = validator.integer(object["n"], childPath(path2, "n"), 1);
  const source2 = validator.string(object["source"], childPath(path2, "source"));
  const text6 = (key) => object[key] === void 0 ? void 0 : validator.string(object[key], childPath(path2, key));
  const covers4 = text6("covers");
  const image = text6("image");
  const tree = text6("tree");
  const unattached = text6("unattached");
  if (n === void 0 || source2 === void 0) return void 0;
  return { n, source: source2, ...covers4 === void 0 ? {} : { covers: covers4 }, ...image === void 0 ? {} : { image }, ...tree === void 0 ? {} : { tree }, ...unattached === void 0 ? {} : { unattached } };
};
var parseReferences = (text6) => {
  let value;
  try {
    value = JSON.parse(text6);
  } catch (error) {
    return { errors: [`$: not JSON: ${error instanceof Error ? error.message : String(error)}`] };
  }
  const validator = new Validator();
  const object = validator.object(value, "$", FILE_KEYS);
  if (object === void 0 || !required(validator, object, "$", ["version", "entries"])) return { errors: validator.errors };
  if (object["version"] !== 1) validator.report("$.version", "expected 1");
  const none2 = object["none"] === void 0 ? void 0 : validator.string(object["none"], "$.none");
  const list2 = object["entries"];
  if (!Array.isArray(list2)) validator.report("$.entries", "expected an array");
  const entries = Array.isArray(list2) ? list2.flatMap((entry, index) => readEntry(validator, entry, childPath("$.entries", index)) ?? []) : [];
  if (validator.errors.length > 0) return { errors: validator.errors };
  return { references: { version: 1, ...none2 === void 0 ? {} : { none: none2 }, entries }, errors: [] };
};
var readReferences = (root) => {
  const file = referencesFile(root);
  if (!existsSync22(file)) return void 0;
  const parsed = parseReferences(readFileSync35(file, "utf8"));
  if (parsed.references === void 0) throw new Error(`${file}: ${parsed.errors.join("; ")}`);
  return parsed.references;
};
var writeReferences = (root, references) => {
  const dir2 = uiBranchDir(root);
  mkdirSync16(dir2, { recursive: true });
  writeFileSync12(join38(dir2, REFERENCES_FILE), `${JSON.stringify(references, null, 2)}
`);
};
var attachFile = (root, entry, kind, from) => {
  const name = kind === "image" ? REFERENCE_IMAGE : REFERENCE_TREE;
  const target = join38(referenceDir(root, entry.n), name);
  mkdirSync16(dirname17(target), { recursive: true });
  if (from !== target) copyFileSync3(from, target);
  return { ...entry, [kind]: `references/${entry.n}/${name}` };
};
var referencePath2 = (root, relative17) => join38(existingUiBranchDir(root), relative17);

// src/pre-mr/ui-requirements.ts
import { existsSync as existsSync24 } from "node:fs";
import { join as join40 } from "node:path";

// src/ui/council/pack.ts
import { randomInt } from "node:crypto";
import { copyFileSync as copyFileSync4, existsSync as existsSync23, mkdirSync as mkdirSync17, readFileSync as readFileSync36, rmSync as rmSync10, writeFileSync as writeFileSync13 } from "node:fs";
import { basename as basename6, join as join39, resolve as resolve20 } from "node:path";

// src/ui/prove/png.ts
import { deflateSync, inflateSync } from "node:zlib";
var SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
var COLOR_RGB = 2;
var COLOR_RGBA = 6;
var DIFF_COLOR = [255, 0, 80];
var DIM = 0.35;
var unfilter = (filter, left, up, upLeft) => {
  switch (filter) {
    case 0:
      return 0;
    case 1:
      return left;
    case 2:
      return up;
    case 3:
      return left + up >> 1;
    case 4: {
      const estimate = left + up - upLeft;
      const toLeft = Math.abs(estimate - left);
      const toUp = Math.abs(estimate - up);
      const toUpLeft = Math.abs(estimate - upLeft);
      return toLeft <= toUp && toLeft <= toUpLeft ? left : toUp <= toUpLeft ? up : upLeft;
    }
    default:
      throw new Error(`unknown PNG filter ${filter}`);
  }
};
var pngSize = (png) => {
  if (png.length < 24 || !png.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG file");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
};
var decodePng = (png) => {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG file");
  let width = 0;
  let height = 0;
  let channels = 0;
  const data = [];
  for (let offset = 8; offset < png.length; ) {
    const length = png.readUInt32BE(offset);
    const type = png.toString("latin1", offset + 4, offset + 8);
    const body = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const colorType = body[9];
      if (body[8] !== 8 || colorType !== COLOR_RGB && colorType !== COLOR_RGBA || body[12] !== 0) {
        throw new Error(`unsupported PNG (bit depth ${body[8]}, color type ${colorType}, interlace ${body[12]}): 8-bit RGB or RGBA only`);
      }
      channels = colorType === COLOR_RGBA ? 4 : 3;
    } else if (type === "IDAT") {
      data.push(body);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = y * stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? pixels[row + i - channels] ?? 0 : 0;
      const up = y > 0 ? pixels[row - stride + i] ?? 0 : 0;
      const upLeft = i >= channels && y > 0 ? pixels[row - stride + i - channels] ?? 0 : 0;
      pixels[row + i] = (line[i] ?? 0) + unfilter(filter, left, up, upLeft) & 255;
    }
  }
  if (channels === 4) return { width, height, rgba: pixels };
  const rgba = Buffer.alloc(width * height * 4, 255);
  for (let pixel = 0; pixel < width * height; pixel++) pixels.copy(rgba, pixel * 4, pixel * 3, pixel * 3 + 3);
  return { width, height, rgba };
};
var CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let value = n;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 3988292384 ^ value >>> 1 : value >>> 1;
  return value >>> 0;
});
var crc32 = (bytes) => {
  let value = 4294967295;
  for (const byte of bytes) value = (CRC_TABLE[(value ^ byte) & 255] ?? 0) ^ value >>> 8;
  return (value ^ 4294967295) >>> 0;
};
var chunk = (type, body) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
};
var encodePng = ({ width, height, rgba }) => {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = COLOR_RGBA;
  return Buffer.concat([SIGNATURE, chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
};
var pixelAt = (image, x, y) => {
  if (x >= image.width || y >= image.height) return void 0;
  const offset = (y * image.width + x) * 4;
  const alpha = (image.rgba[offset + 3] ?? 255) / 255;
  const channel = (index) => Math.round((image.rgba[offset + index] ?? 0) * alpha + 255 * (1 - alpha));
  return [channel(0), channel(1), channel(2)];
};
var diffImages = (reference2, result, tolerance) => {
  const width = Math.max(reference2.width, result.width);
  const height = Math.max(reference2.height, result.height);
  const map = Buffer.alloc(width * height * 4, 255);
  let differing = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const expected = pixelAt(reference2, x, y);
      const actual = pixelAt(result, x, y);
      const isDifferent = expected === void 0 || actual === void 0 || expected.some((value, index) => Math.abs(value - (actual[index] ?? 0)) > tolerance);
      const offset = (y * width + x) * 4;
      const shown = actual ?? expected ?? [255, 255, 255];
      const color = isDifferent ? DIFF_COLOR : shown.map((value) => Math.round(255 - (255 - value) * DIM));
      map[offset] = color[0] ?? 0;
      map[offset + 1] = color[1] ?? 0;
      map[offset + 2] = color[2] ?? 0;
      if (isDifferent) differing++;
    }
  }
  const total = width * height;
  return {
    width,
    height,
    total,
    differing,
    ratio: total === 0 ? 0 : differing / total,
    sizeMismatch: reference2.width !== result.width || reference2.height !== result.height,
    map: encodePng({ width, height, rgba: map })
  };
};

// src/ui/council/pack.ts
var BEFORE = "before";
var AFTER = "after";
var CONTEXT = "context";
var CAPTURES_FILE = "captures.json";
var KEY_FILE = "key.json";
var PACK_DIR = "pack";
var BRIEF_FILE = "brief.md";
var SCORES_DIR = "scores";
var SUMMARY_FILE = "summary.md";
var DEFAULT_AXES = [
  { id: "visual", label: "Visual design", description: "type, color, icons, spacing and hierarchy: what is primary and where the eye goes first" },
  {
    id: "layout",
    label: "Layout",
    description: "use of space, density, long strings and large text, fit to the window; trouble: text out of its box, a long email or path past the edge, an action at the end of a row pushed out or cut, a translated label that does not fit its button"
  },
  { id: "glance", label: "At a glance", description: "what matters on this screen is visible at once, without clicks, hover or scroll, and secondary things do not crowd it" },
  {
    id: "polish",
    label: "Polish",
    description: 'alignment, gaps, state indicators; trouble: an ellipsis with no way to read the whole text, a badge wrapped to a second line, a last row cut mid-letter, a squashed icon or avatar, raw values like NaN, undefined, 1284 without separators or "1 members"'
  },
  { id: "states", label: "States", description: "empty, loading and error states say what happened and what to do next; a skeleton repeats the final layout; no raw error text" },
  {
    id: "consistency",
    label: "Fits the product",
    description: "the same spacing scale, type sizes, control sizes, icon style and shared components as the neighbor screens in `context/`; a control larger, smaller or styled apart from its siblings is worse"
  }
];
var GAP = 48;
var GAP_COLOR = [28, 28, 30, 255];
var SHOT_KEYS = ["scene", "pose", "file", "label"];
var councilDir = (root) => join39(existingUiBranchDir(root), "council");
var readShot = (validator, value, path2) => {
  const object = validator.object(value, path2, SHOT_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["scene", "pose", "file"])) return void 0;
  const text6 = (key) => object[key] === void 0 ? void 0 : validator.string(object[key], childPath(path2, key));
  const scene = text6("scene");
  const pose = text6("pose");
  const file = text6("file");
  const label = text6("label");
  if (scene === void 0 || pose === void 0 || file === void 0) return void 0;
  return { scene, pose, file, ...label === void 0 ? {} : { label } };
};
var readCaptures = (dir2) => {
  const path2 = join39(dir2, CAPTURES_FILE);
  if (!existsSync23(path2)) throw new Error(`${path2} is missing: capture the scenes and list them there (flow ui, council step)`);
  let value;
  try {
    value = JSON.parse(readFileSync36(path2, "utf8"));
  } catch (error) {
    throw new Error(`${path2}: not JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  const validator = new Validator();
  const object = validator.object(value, "$", ["shots"]);
  const list2 = object?.["shots"];
  if (object !== void 0 && !Array.isArray(list2)) validator.report("$.shots", "expected an array");
  const shots = Array.isArray(list2) ? list2.flatMap((entry, index) => readShot(validator, entry, childPath("$.shots", index)) ?? []) : [];
  for (const shot of shots) {
    if (!existsSync23(resolve20(dir2, shot.file))) validator.report("$.shots", `${shot.file} does not exist`);
  }
  if (validator.errors.length > 0) throw new Error(`${path2}: ${validator.errors.join("; ")}`);
  return shots;
};
var pairId = (shot) => `${shot.scene}--${shot.pose}`.replace(/[^\w.-]+/g, "-");
var sideBySide = (left, right) => {
  const width = left.width + GAP + right.width;
  const height = Math.max(left.height, right.height);
  const rgba = Buffer.alloc(width * height * 4);
  for (let offset = 0; offset < rgba.length; offset += 4) rgba.set(GAP_COLOR, offset);
  const blit = (image, x0) => {
    for (let y = 0; y < image.height; y++) {
      image.rgba.copy(rgba, (y * width + x0) * 4, y * image.width * 4, (y + 1) * image.width * 4);
    }
  };
  blit(left, 0);
  blit(right, left.width + GAP);
  return { width, height, rgba };
};
var fenced = (value) => ["```json", JSON.stringify(value, null, 2), "```"].join("\n");
var briefText2 = (axes, pairs, context) => {
  const example = {
    pairs: Object.fromEntries(pairs.slice(0, 2).map((pair) => [pair.id, Object.fromEntries(axes.map((axis) => [axis.id, "A"]))])),
    fixes: [{ pair: pairs[0]?.id ?? "<pair id>", side: "B", harm: "ugly", fix: "<what is wrong on this screen and what change you would make>" }]
  };
  return [
    "# Design review: A or B",
    "",
    "You are a senior product designer. Each image in `pairs/` shows one screen in one pose twice, with the same test data: version A on the left, version B on the right, split by a dark gap. Review by reading the images only: do not edit files and do not start servers, browsers or apps.",
    "",
    "Do not try to tell which version is older or newer. Judge what you see. The names and texts are test data: judge how the screen lays them out, not their wording.",
    "",
    "## Pairs",
    "",
    ...pairs.map((pair) => `- \`pairs/${pair.id}.png\` (id \`${pair.id}\`): ${pair.label}`),
    "",
    ...context.length > 0 ? ["## Neighbor screens", "", "Screens of the same product that this change did not touch. Axis `consistency` compares A and B against them.", "", ...context.map((file) => `- \`context/${file}\``), ""] : [],
    "## How to judge",
    "",
    "For every pair and every axis answer `A`, `B` or `same`. `same` only when no difference matters for that axis.",
    "",
    ...axes.map((axis) => `- \`${axis.id}\`, ${axis.label}: ${axis.description}.`),
    "",
    'Then name up to five fixes, the most important first. Each names the pair, the side (`A` or `B`) it is about, a harm and the change you would make. Concrete: "B, phone: the question card leaves 120 px to scroll; give it the space above the input", not "improve spacing".',
    "",
    '- `broken`: text cannot be read, an action cannot be reached, or the screen shows wrong data (`NaN`, "1 members", a raw error);',
    "- `ugly`: usable, but visibly off;",
    "- `fragile`: fine now, but one real value (a long name, a translation, 1000 rows) breaks it.",
    "",
    "## Answer",
    "",
    "Write plain text and short lists, then end with exactly one json block of this shape, with an answer for every pair and axis:",
    "",
    fenced(example),
    ""
  ].join("\n");
};
var pack = (dir2, axes, cwd, pick = () => randomInt(2) === 0 ? "A" : "B") => {
  const before = readCaptures(join39(dir2, BEFORE));
  const after = readCaptures(join39(dir2, AFTER));
  const context = existsSync23(join39(dir2, CONTEXT, CAPTURES_FILE)) ? readCaptures(join39(dir2, CONTEXT)) : [];
  const beforeById = new Map(before.map((shot) => [pairId(shot), shot]));
  const afterById = new Map(after.map((shot) => [pairId(shot), shot]));
  const missing = [
    ...before.filter((shot) => !afterById.has(pairId(shot))).map((shot) => `${pairId(shot)}: in before, not in after`),
    ...after.filter((shot) => !beforeById.has(pairId(shot))).map((shot) => `${pairId(shot)}: in after, not in before`)
  ];
  if (missing.length > 0) return { pairs: [], context: [], missing };
  if (after.length === 0) throw new Error(`${join39(dir2, AFTER, CAPTURES_FILE)} lists no shots`);
  const packDir = join39(dir2, PACK_DIR);
  rmSync10(packDir, { recursive: true, force: true });
  mkdirSync17(join39(packDir, "pairs"), { recursive: true });
  const pairs = after.map((shot) => {
    const id = pairId(shot);
    const old = beforeById.get(id);
    const side = pick();
    const newImage = decodePng(readFileSync36(resolve20(dir2, AFTER, shot.file)));
    const oldImage = decodePng(readFileSync36(resolve20(dir2, BEFORE, old.file)));
    const [left, right] = side === "A" ? [newImage, oldImage] : [oldImage, newImage];
    writeFileSync13(join39(packDir, "pairs", `${id}.png`), encodePng(sideBySide(left, right)));
    return { id, label: shot.label ?? old.label ?? `${shot.scene}, ${shot.pose}`, after: side };
  });
  const contextFiles = context.map((shot, index) => {
    const name = `${index + 1}-${basename6(shot.file)}`;
    mkdirSync17(join39(packDir, CONTEXT), { recursive: true });
    copyFileSync4(resolve20(dir2, CONTEXT, shot.file), join39(packDir, CONTEXT, name));
    return name;
  });
  writeFileSync13(join39(packDir, BRIEF_FILE), briefText2(axes, pairs, contextFiles));
  const head = git(["rev-parse", "HEAD"], cwd);
  const key = { version: 1, head: head.ok ? head.stdout.trim() : "", axes: [...axes], pairs, context: contextFiles };
  writeFileSync13(join39(dir2, KEY_FILE), `${JSON.stringify(key, null, 2)}
`);
  rmSync10(join39(dir2, SCORES_DIR), { recursive: true, force: true });
  return { pairs, context: contextFiles, missing: [] };
};

// src/ui/matrix.ts
var buildMatrix = (ui2, localeCheck) => {
  const check2 = localeCheck ?? ui2.locales?.check ?? "one";
  const list2 = ui2.locales?.list ?? [];
  const locales = check2 === "all" ? list2 : list2.slice(0, 1);
  const combos = [];
  const manual = [];
  for (const target of ui2.targets) {
    if (target.proof === "manual") {
      manual.push({ name: target.name, runtime: target.runtime, widths: target.widths });
      continue;
    }
    for (const width of target.widths) {
      for (const theme of ui2.themes) {
        for (const locale of locales.length > 0 ? locales : [void 0]) {
          combos.push({
            target: target.name,
            runtime: target.runtime,
            width,
            ...target.height === void 0 ? {} : { height: target.height },
            ...target.input === void 0 ? {} : { input: target.input },
            theme: theme.name,
            ...theme.switch === void 0 ? {} : { themeSwitch: theme.switch },
            ...locale === void 0 ? {} : { locale: locale.name },
            ...locale?.switch === void 0 ? {} : { localeSwitch: locale.switch }
          });
        }
      }
    }
  }
  return { locales: check2, combos, manual };
};
var describeSwitch = (value) => {
  const entry = Object.entries(value ?? {})[0];
  return entry === void 0 ? "current" : `${entry[0]} ${entry[1]}`;
};
var comboLine = (combo) => {
  const size2 = `${combo.width}${combo.height === void 0 ? "" : `x${combo.height}`}`;
  const parts = [
    combo.target.padEnd(10),
    size2.padEnd(9),
    combo.input ?? "-",
    `theme ${combo.theme} (${describeSwitch(combo.themeSwitch)})`,
    ...combo.locale === void 0 ? [] : [`locale ${combo.locale} (${describeSwitch(combo.localeSwitch)})`]
  ];
  return parts.join("  ");
};
var formatMatrix = (matrix2) => {
  const lines2 = [`${matrix2.combos.length} combos to prove (locales: ${matrix2.locales === "all" ? "all" : "one, the first listed"})`, ...matrix2.combos.map(comboLine)];
  if (matrix2.manual.length > 0) {
    lines2.push("", "manual targets (the user proves them, jig cannot):");
    lines2.push(...matrix2.manual.map((target) => `  ${target.name}  ${target.runtime}${target.widths.length > 0 ? `  ${target.widths.join(", ")}` : ""}`));
  }
  return lines2;
};

// src/pre-mr/ui-requirements.ts
var UI_SCOPES = ["ui", "none"];
var SCOPE_HINT = 'jig ui scope ui|none "<why>"';
var MATRIX_APP_HINT = "jig ui prove, with ui.driver set in .jig/config.local.jsonc, or jig ui prove --collect after capturing every combination yourself";
var MINUTES_PER_TARGET = 5;
var mockupRule = (n) => `ui-mockup:${n}`;
var attachRule = (n) => `ui-reference:${n}`;
var scopeMessage = (value, why) => `${value}: ${why}`;
var scopeOf = (record2) => {
  const found = /^(ui|none): ([\s\S]*)$/.exec(record2.message ?? "");
  return found === null ? void 0 : { value: found[1], reason: found[2] ?? "" };
};
var uiRequirements = (root, config) => {
  const ui2 = config.ui;
  if (ui2 === void 0) return [];
  const needed = [{ rule: "ui-reference", hint: 'jig ui reference add "<source>" or jig ui reference none "<reason>"', declaration: true }];
  if (Object.keys(ui2.components?.map ?? {}).length > 0) needed.push({ rule: "ui-reuse", hint: "jig ui reuse", declaration: false });
  const references = readReferences(root);
  if (references?.none !== void 0 || existsSync24(join40(councilDir(root), KEY_FILE))) {
    needed.push({ rule: "ui-council", hint: "jig ui council summarize (flow ui, council step)", declaration: false });
  }
  for (const entry of references?.entries ?? []) {
    needed.push({ rule: attachRule(entry.n), hint: `jig ui reference attach ${entry.n} ${ui2.reference?.fetch === void 0 ? "--tree <json> --image <png>" : "--fetch"} (flow ui step 3); --none "<why>" only for a text spec, never for a design`, declaration: true });
    if (entry.tree !== void 0) needed.push({ rule: mockupRule(entry.n), hint: `jig ui mockup ${entry.n}`, declaration: false });
  }
  if (buildMatrix(ui2).combos.length > 0) {
    needed.push({ rule: "ui-matrix", hint: ui2.driver === void 0 ? MATRIX_APP_HINT : "jig ui prove", declaration: false });
  }
  return needed;
};
var breakItMinutes = (config) => Math.max(MINUTES_PER_TARGET, (config.ui?.targets.length ?? 0) * MINUTES_PER_TARGET);

// src/review/diff-files.ts
import { createHash as createHash9 } from "node:crypto";
import { mkdirSync as mkdirSync18, readdirSync as readdirSync15, rmSync as rmSync11, statSync as statSync13, writeFileSync as writeFileSync14 } from "node:fs";
import { join as join41 } from "node:path";
var DIFF_PART_MAX_LINES = 1500;
var DIFF_FORMAT = "partitions-compact-1";
var DIFF_DIR_PREFIX = "diff-";
var DIFF_DIR_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1e3;
var AUDIENCES = ["code", "tests", "docs"];
var chunkPath = (chunk2) => {
  const side = (prefix) => {
    const line = chunk2.find((candidate) => candidate.startsWith(prefix));
    const path2 = line?.slice(prefix.length).replace(/\r$/, "");
    return path2 === void 0 || path2 === "/dev/null" ? void 0 : path2.replace(/^[ab]\//, "");
  };
  const header = /^diff --git a\/(.*) b\/(.*?)\r?$/.exec(chunk2[0] ?? "");
  return side("+++ ") ?? side("--- ") ?? header?.[2] ?? chunk2[0] ?? "";
};
var partName = (partition, audience, index) => `${partition === "" ? "" : `${partition}-`}${audience}-${String(index + 1).padStart(2, "0")}.diff`;
var isGenerated = createMatcher(["**/*.{min.js,min.css,map,snap}", "**/__snapshots__/**"]);
var isUnreviewed = (path2) => isLockfile(path2) || isGenerated(path2);
var compactChunk = (chunk2, path2) => {
  if (isUnreviewed(path2)) return void 0;
  const firstHunk = chunk2.findIndex((line) => line.startsWith("@@"));
  const header = firstHunk === -1 ? chunk2 : chunk2.slice(0, firstHunk);
  const renamedFrom = header.find((line) => line.startsWith("rename from "))?.slice("rename from ".length);
  if (header.some((line) => line.startsWith("deleted file mode"))) {
    const removed = chunk2.filter((line) => line.startsWith("-") && !line.startsWith("--- ")).length;
    return [`=== ${path2} (deleted, ${removed} lines)`];
  }
  if (header.some((line) => line.startsWith("Binary files"))) return [`=== ${path2} (binary)`];
  const notes = [
    ...header.some((line) => line.startsWith("new file mode")) ? ["new"] : [],
    ...renamedFrom === void 0 ? [] : [`renamed from ${renamedFrom}`]
  ];
  return [`=== ${path2}${notes.length > 0 ? ` (${notes.join(", ")})` : ""}`, ...firstHunk === -1 ? [] : chunk2.slice(firstHunk)];
};
var splitDiff = (text6, audienceOf2 = () => "code", maxLines = DIFF_PART_MAX_LINES, partitionOf = () => "", reasons) => {
  const lines2 = text6.split("\n");
  if (lines2.at(-1) === "") lines2.pop();
  const chunks = [];
  for (const line of lines2) {
    if (line.startsWith("diff --git ") || chunks.length === 0) chunks.push({ path: "", raw: [] });
    chunks.at(-1)?.raw.push(line);
  }
  chunks.forEach((chunk2) => chunk2.path = chunkPath(chunk2.raw));
  const partitions = [...new Set(chunks.map((chunk2) => partitionOf(chunk2.path)))].sort((left, right) => left.localeCompare(right, void 0, { numeric: true }));
  const parts = [];
  const files = [];
  const skipped = [];
  for (const partition of partitions) {
    for (const audience of AUDIENCES) {
      const own = [];
      for (const { path: path2, raw } of chunks) {
        if (partitionOf(path2) !== partition || audienceOf2(path2) !== audience) continue;
        const chunk2 = compactChunk(raw, path2);
        if (chunk2 === void 0) {
          skipped.push(path2);
          continue;
        }
        if (audience === "tests" && reasons) chunk2.push(...reasons(path2, chunk2));
        const current = own.at(-1);
        const part = current !== void 0 && current.length + chunk2.length <= maxLines ? current : [];
        if (part !== current) own.push(part);
        files.push({ path: path2, audience, partition, part: partName(partition, audience, own.length - 1), start: part.length + 1, end: part.length + chunk2.length });
        part.push(...chunk2);
      }
      parts.push(...own.map((part, index) => ({ name: partName(partition, audience, index), audience, partition, text: `${part.join("\n")}
` })));
    }
  }
  return { parts, files, skipped };
};
var pruneOldDiffDirs = (reviewDir, keep, now) => {
  for (const name of readdirSync15(reviewDir)) {
    const dir2 = join41(reviewDir, name);
    if (!name.startsWith(DIFF_DIR_PREFIX) || dir2 === keep) continue;
    if (now - statSync13(dir2).mtimeMs > DIFF_DIR_MAX_AGE_MS) rmSync11(dir2, { recursive: true, force: true });
  }
};
var byAudience = (parts, pathOf) => Object.fromEntries(AUDIENCES.map((audience) => [audience, parts.filter((part) => part.audience === audience).map((part) => pathOf(part.name))]));
var writeDiffFiles = (root, diffArgs, reviewDir, audienceOf2, partitions = [], reasons, now = Date.now()) => {
  const result = git(["diff", "--no-color", "--no-ext-diff", ...diffArgs], root);
  if (!result.ok) throw new Error(`git diff failed: ${result.stderr.trim()}`);
  const owner = new Map(partitions.flatMap((partition) => partition.files.map((file) => [file, partition.name])));
  const partitionOf = (path2) => owner.get(path2) ?? partitions[0]?.name ?? "";
  const { parts, files, skipped } = splitDiff(result.stdout, audienceOf2, DIFF_PART_MAX_LINES, partitionOf, reasons);
  const hash = createHash9("sha1").update(DIFF_FORMAT).update(JSON.stringify(partitions)).update(result.stdout).update(parts.filter((part) => part.audience === "tests").map((part) => part.text).join("")).digest("hex").slice(0, 12);
  const dir2 = join41(reviewDir, `${DIFF_DIR_PREFIX}${hash}`);
  mkdirSync18(dir2, { recursive: true });
  pruneOldDiffDirs(reviewDir, dir2, now);
  for (const part of parts) writeFileSync14(join41(dir2, part.name), part.text);
  const index = join41(dir2, "index.txt");
  writeFileSync14(
    index,
    [...files.map((file) => `${file.path}	${file.part}:${file.start}-${file.end}
`), ...skipped.map((path2) => `${path2}	not written: lock file, minified, source map or snapshot
`)].join("")
  );
  const pathOf = (name) => toSlash(join41(dir2, name));
  const names = [...new Set(parts.map((part) => part.partition))];
  const ui2 = files.filter((file) => file.audience === "code" && isUiPath(file.path));
  return {
    dir: toSlash(dir2),
    index: toSlash(index),
    parts: parts.map((part) => pathOf(part.name)),
    audiences: byAudience(parts, pathOf),
    partitions: Object.fromEntries(names.map((name) => [name, byAudience(parts.filter((part) => part.partition === name), pathOf)])),
    ui: Object.fromEntries(names.map((name) => [
      name,
      ui2.filter((file) => file.partition === name).map((file) => `${pathOf(file.part)}:${file.start}-${file.end}`)
    ]))
  };
};

// src/review/estimate.ts
var BASE_CONTEXT = 3e4;
var FINDER_BASE_CONTEXT = 2e5;
var TOKENS_PER_LINE = 60;
var FINDER_BASE_TURNS = 85;
var LINES_PER_TURN = 120;
var MAX_TURNS = 150;
var OUTPUT_PER_TURN = 800;
var finderReader = (lines2, model) => ({
  context: FINDER_BASE_CONTEXT + Math.max(0, lines2) * TOKENS_PER_LINE,
  turns: Math.min(MAX_TURNS, FINDER_BASE_TURNS + Math.ceil(Math.max(0, lines2) / LINES_PER_TURN)),
  model
});
var readerEstimate = (reader, prices) => {
  const price = reader.model === void 0 ? void 0 : priceOf(reader.model, prices);
  const cacheReads = reader.turns * ((BASE_CONTEXT + reader.context) / 2);
  const input = cacheReads * CACHE_MULTIPLIERS.read + reader.context * CACHE_MULTIPLIERS.write5m;
  const dollars = price === void 0 ? 0 : (input * price.input + reader.turns * OUTPUT_PER_TURN * price.output) / 1e6;
  return { context: reader.context, turns: reader.turns, dollars, priced: price !== void 0 };
};
var estimateReview = (finders, prices) => {
  const each = finders.map((finder) => readerEstimate(finder, prices));
  const models = [...new Set(finders.map((reader) => reader.model).filter((model) => model !== void 0))];
  return { finders: each, dollars: each.reduce((sum, reader) => sum + reader.dollars, 0), priced: each.every((reader) => reader.priced), models };
};
var thousands = (tokens) => `${Math.round(tokens / 1e3)}k`;
var money = (dollars) => `$${dollars < 10 ? dollars.toFixed(1) : Math.round(dollars).toString()}`;
var estimateLine = (estimate) => {
  const { finders } = estimate;
  const widest = finders.reduce((max, finder) => max === void 0 || finder.context > max.context ? finder : max, void 0);
  const shape = `finders ${finders.length} \xD7 up to ${thousands(widest?.context ?? 0)} context \xD7 ${widest?.turns ?? 0} turns`;
  const models = estimate.models.length > 0 ? estimate.models.join(", ") : "no model resolved";
  if (!estimate.priced) return `cost estimate: no price for ${models} (prices in ~/.jig/config.jsonc) \xB7 ${shape}`;
  return `cost estimate: ~${money(estimate.dollars)} \xB7 ${shape} \xB7 list prices of ${models}; runner and judges not included`;
};

// src/review/partition.ts
import { existsSync as existsSync25, readFileSync as readFileSync37 } from "node:fs";
import { join as join42, posix as posix6 } from "node:path";
var IMPORT_WEIGHT = 4;
var BALANCE = 1.5;
var MIN_SHARE = 0.25;
var IMPORT_PATTERN = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)['"]([^'"\n]+)['"]/g;
var importSpecifiers = (source2) => [...source2.matchAll(IMPORT_PATTERN)].map((match) => match[1] ?? "").filter((spec2) => spec2 !== "");
var stripExtension = (path2) => path2.replace(/\.[^./]+$/, "");
var keysOf = (path2) => {
  const bare = stripExtension(path2);
  return bare.endsWith("/index") ? [bare, bare.slice(0, -"/index".length)] : [bare];
};
var aliasTail = (spec2) => {
  const tail = stripExtension(spec2.replace(/^[@~#]\//, ""));
  return tail.includes("/") ? tail : void 0;
};
var makeResolver = (targets) => {
  const byKey = /* @__PURE__ */ new Map();
  for (const path2 of targets) keysOf(path2).forEach((key) => byKey.set(key, path2));
  const keys = [...byKey.keys()];
  return (from, spec2) => {
    if (spec2.startsWith(".")) return byKey.get(stripExtension(posix6.normalize(posix6.join(posix6.dirname(from), spec2))));
    const tail = aliasTail(spec2);
    const key = tail === void 0 ? void 0 : keys.find((candidate) => candidate === tail || candidate.endsWith(`/${tail}`));
    return key === void 0 ? void 0 : byKey.get(key);
  };
};
var resolveEdges = (paths, specifiers) => {
  const target = makeResolver(paths);
  const edges = [];
  for (const from of paths) {
    for (const spec2 of specifiers.get(from) ?? []) {
      const to = target(from, spec2);
      if (to !== void 0 && to !== from) edges.push([from, to]);
    }
  }
  return edges;
};
var SOURCE_PATTERN = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/;
var importEdges = (root, paths) => {
  const specifiers = /* @__PURE__ */ new Map();
  for (const path2 of paths) {
    const full = join42(root, path2);
    if (!SOURCE_PATTERN.test(path2) || !existsSync25(full)) continue;
    specifiers.set(path2, importSpecifiers(readFileSync37(full, "utf8")));
  }
  return resolveEdges(paths, specifiers);
};
var dirOf = (path2) => path2.split("/").slice(0, -1);
var commonPrefix = (left, right) => {
  const shared = [];
  for (let index = 0; index < Math.min(left.length, right.length) && left[index] === right[index]; index++) shared.push(left[index] ?? "");
  return shared;
};
var pairKey = (left, right) => left < right ? `${left}\0${right}` : `${right}\0${left}`;
var edgeCounts = (edges) => {
  const counts = /* @__PURE__ */ new Map();
  for (const [from, to] of edges) counts.set(pairKey(from, to), (counts.get(pairKey(from, to)) ?? 0) + 1);
  return counts;
};
var importsBetween = (left, right, counts) => {
  let sum = 0;
  for (const a of left) for (const b of right) sum += counts.get(pairKey(a, b)) ?? 0;
  return sum;
};
var isBetterMerge = (next, best) => {
  if (best === void 0) return true;
  if (next.fits !== best.fits) return next.fits;
  if (next.fits) return next.score > best.score || next.score === best.score && next.weight < best.weight;
  return next.weight < best.weight || next.weight === best.weight && next.score > best.score;
};
var singletons = (code) => [...code].sort((left, right) => left.path.localeCompare(right.path)).map((file) => ({ files: [file.path], weight: file.countedLines, dir: dirOf(file.path) }));
var totalWeight = (clusters) => clusters.reduce((sum, cluster) => sum + cluster.weight, 0);
var merged = (left, right) => ({ files: [...left.files, ...right.files], weight: left.weight + right.weight, dir: commonPrefix(left.dir, right.dir) });
var affinity = (left, right, counts) => importsBetween(left.files, right.files, counts) * IMPORT_WEIGHT + commonPrefix(left.dir, right.dir).length;
var agglomerate = (start, counts, count) => {
  const clusters = [...start];
  const cap = Math.max(Math.ceil(totalWeight(clusters) / count * BALANCE), ...clusters.map((cluster) => cluster.weight));
  while (clusters.length > count) {
    let best;
    clusters.forEach((left, i2) => {
      clusters.slice(i2 + 1).forEach((right, offset) => {
        const weight = left.weight + right.weight;
        const next = { i: i2, j: i2 + 1 + offset, score: affinity(left, right, counts), weight, fits: weight <= cap };
        if (isBetterMerge(next, best)) best = next;
      });
    });
    if (best === void 0) break;
    const { i, j } = best;
    const joined = merged(clusters[i], clusters[j]);
    clusters.splice(j, 1);
    clusters[i] = joined;
  }
  return clusters;
};
var indexOfMax = (items, key) => items.reduce((best, item, index) => best === -1 || key(item) > key(items[best]) ? index : best, -1);
var absorbStragglers = (start, code, counts) => {
  let clusters = [...start];
  const floor = totalWeight(clusters) / clusters.length * MIN_SHARE;
  const sizes = new Map(code.map((file) => [file.path, file.countedLines]));
  for (let round = 0; round < start.length; round++) {
    const lightest = indexOfMax(clusters, (cluster) => -cluster.weight);
    const straggler = clusters[lightest];
    const heaviest = indexOfMax(clusters, (cluster) => cluster.files.length > 1 && cluster !== straggler ? cluster.weight : -1);
    const host = clusters[heaviest];
    if (straggler.weight >= floor || host === void 0 || host.files.length < 2) break;
    const others = clusters.filter((cluster) => cluster !== straggler && cluster !== host);
    const partner = others[indexOfMax(others, (cluster) => affinity(straggler, cluster, counts) * 1e9 - cluster.weight)];
    const halves = agglomerate(
      singletons(host.files.map((path2) => ({ path: path2, countedLines: sizes.get(path2) ?? 0, kind: "code" }))),
      counts,
      2
    );
    const absorbed = partner === void 0 ? [] : [merged(partner, straggler)];
    if (absorbed.length === 0) break;
    clusters = [...others.filter((cluster) => cluster !== partner), ...absorbed, ...halves];
  }
  return clusters;
};
var clusterCode = (code, counts, count) => absorbStragglers(agglomerate(singletons(code), counts, count), code, counts);
var testStem = (path2) => (path2.split("/").pop() ?? path2).replace(/\.[^.]+$/, "").replace(/[._-](?:test|spec|stories|story)$/i, "").replace(/^test_/, "");
var affinityOf = (file, cluster, counts) => [
  file.kind === "tests" && cluster.files.some((path2) => path2 !== file.path && testStem(path2) === testStem(file.path)) ? 1 : 0,
  importsBetween(cluster.files, [file.path], counts),
  Math.max(0, ...cluster.files.map((path2) => commonPrefix(dirOf(path2), dirOf(file.path)).length)),
  -cluster.weight
];
var compareAffinity = (left, right) => {
  for (let index = 0; index < left.length; index++) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0);
    if (delta !== 0) return delta;
  }
  return 0;
};
var homeOf = (file, clusters, counts) => {
  const scored = clusters.map((cluster) => ({ cluster, affinity: affinityOf(file, cluster, counts) }));
  return scored.reduce((best, next) => compareAffinity(next.affinity, best.affinity) > 0 ? next : best).cluster;
};
var dirsOf = (files) => {
  const counts = /* @__PURE__ */ new Map();
  for (const path2 of files) {
    const dir2 = dirOf(path2).join("/") || ".";
    counts.set(dir2, (counts.get(dir2) ?? 0) + 1);
  }
  return [...counts.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).map(([dir2]) => dir2);
};
var partitionFiles = (files, edges, count) => {
  const counts = edgeCounts(edges);
  const code = files.filter((file) => file.kind === "code");
  const clusters = code.length === 0 ? [{ files: [], weight: 0, dir: [] }] : clusterCode(code, counts, Math.max(1, Math.min(count, code.length)));
  attachRest(clusters, files.filter((file) => file.kind !== "code"), counts);
  const counted = countedOf(files);
  return clusters.map((cluster) => [...cluster.files].sort((left, right) => left.localeCompare(right))).sort((left, right) => (left[0] ?? "").localeCompare(right[0] ?? "")).map((own, index) => toPartition(`p${index + 1}`, own, counted));
};
var attachRest = (clusters, rest, counts) => {
  for (const file of [...rest].sort((left, right) => left.path.localeCompare(right.path))) homeOf(file, clusters, counts).files.push(file.path);
};
var toPartition = (name, files, counted) => {
  const own = [...files].sort((left, right) => left.localeCompare(right));
  return { name, files: own, lines: own.reduce((sum, path2) => sum + (counted.get(path2) ?? 0), 0), dirs: dirsOf(own) };
};
var countedOf = (files) => new Map(files.map((file) => [file.path, file.countedLines]));
var GROUP_NAME = /^[a-z][a-z0-9-]*$/;
var matchesEntry = (path2, entry) => entry.endsWith("/") ? path2.startsWith(entry) : path2 === entry;
var resolveGroups = (specs, files, max) => {
  const errors = [];
  if (specs.length > max) errors.push(`${specs.length} groups, at most ${max} (maxParallel)`);
  const names = /* @__PURE__ */ new Set();
  const owner = /* @__PURE__ */ new Map();
  const groups = specs.map(({ name, entries }) => {
    if (!GROUP_NAME.test(name)) errors.push(`group name ${name}: expected lowercase letters, digits and dashes`);
    if (names.has(name)) errors.push(`group ${name} given twice`);
    names.add(name);
    if (entries.length === 0) errors.push(`group ${name} has no files`);
    const own = [];
    for (const entry of entries) {
      const matched = files.filter((file) => matchesEntry(file.path, entry));
      if (matched.length === 0) errors.push(`${entry} in group ${name}: no changed file of this diff`);
      for (const file of matched) {
        const previous = owner.get(file.path);
        if (previous !== void 0 && previous !== name) errors.push(`${file.path} is in groups ${previous} and ${name}`);
        if (previous !== void 0) continue;
        owner.set(file.path, name);
        own.push(file.path);
      }
    }
    return { name, files: own };
  });
  const missing = files.filter((file) => file.kind === "code" && !owner.has(file.path)).map((file) => file.path);
  if (missing.length > 0) errors.push(`code files in no group: ${missing.join(", ")}`);
  if (errors.length > 0) throw new Error(`--partition: ${errors.join("; ")}`);
  return groups;
};
var groupFiles = (files, edges, groups) => {
  const counts = edgeCounts(edges);
  const counted = countedOf(files);
  const owned = new Set(groups.flatMap((group) => group.files));
  const clusters = groups.map((group) => ({
    files: [...group.files],
    weight: group.files.reduce((sum, path2) => sum + (counted.get(path2) ?? 0), 0),
    dir: group.files.map(dirOf).reduce((shared, dir2) => shared === void 0 ? dir2 : commonPrefix(shared, dir2), void 0) ?? []
  }));
  if (clusters.length > 0) attachRest(clusters, files.filter((file) => !owned.has(file.path)), counts);
  return groups.map((group, index) => toPartition(group.name, clusters[index]?.files ?? [], counted));
};

// src/review/rule-docs.ts
import { existsSync as existsSync26, readFileSync as readFileSync38 } from "node:fs";
import { join as join43, posix as posix7 } from "node:path";
var PROJECT_CONFIG = "review.jsonc";
var DEFAULT_DISCOVER = {
  rules: ["AGENTS.md", "CLAUDE.md", "CLAUDE.local.md", "REVIEW.md"],
  standards: ["**/{standards,conventions}/**/*.md"],
  exclude: ["**/{tracker,packages,adr,adrs,doc}/**", "docs/*.md"]
};
var STANDARD_NAME = /review|convention|standard|code[-_ ]?style|guideline/i;
var GLOSSARY_MAP2 = /(^|\/)glossary[-_ ]?map\.md$/i;
var GLOSSARY2 = /(^|\/)[^/]*glossary[^/]*\.md$/i;
var MARKDOWN_LINK = /\]\(<?([^)>\s#]+\.md)(?:#[^)\s]*)?>?\)|(?:^|\s)@([^\s]+\.md)/g;
var isStrings2 = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
var isTracked = (root, path2) => {
  const result = git(["ls-files", "--", path2], root);
  return result.ok && result.stdout.trim() !== "";
};
var projectConfigFile = (root) => {
  const own = join43(jigPaths(root).dir, PROJECT_CONFIG);
  if (existsSync26(own) && isTracked(root, `.jig/${PROJECT_CONFIG}`)) return { path: own, root };
  const mainRoot = listWorktrees(root)[0]?.path;
  const main = mainRoot === void 0 ? void 0 : join43(jigPaths(mainRoot).dir, PROJECT_CONFIG);
  if (mainRoot !== void 0 && main !== void 0 && existsSync26(main)) return { path: main, root: mainRoot };
  return existsSync26(own) ? { path: own, root } : void 0;
};
var readDiscover = (root) => {
  const path2 = projectConfigFile(root)?.path;
  if (path2 === void 0) return DEFAULT_DISCOVER;
  const config = parseJsonc(readFileSync38(path2, "utf8"));
  const discover3 = config?.discover ?? {};
  const pick = (key) => {
    const value = discover3[key];
    return isStrings2(value) ? value : DEFAULT_DISCOVER[key];
  };
  return { rules: pick("rules"), standards: pick("standards"), exclude: pick("exclude") };
};
var gitList = (root, args) => {
  const result = git(["-c", "core.quotePath=false", ...args], root);
  if (!result.ok) throw new Error(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout.split("\0").filter(Boolean);
};
var ancestors = (file) => {
  const dirs = [];
  for (let dir2 = posix7.dirname(file); dir2 !== "."; dir2 = posix7.dirname(dir2)) dirs.push(dir2);
  return [...dirs, ""];
};
var sorted = (items) => [...new Set(items)].sort();
var dirOf2 = (path2) => posix7.dirname(path2) === "." ? "" : posix7.dirname(path2);
var depthOf = (dir2) => dir2 === "" ? 0 : dir2.split("/").length;
var linkedDocuments = (index, text6) => [...text6.matchAll(MARKDOWN_LINK)].map((match) => match[1] ?? match[2] ?? "").filter((target) => target !== "" && !/^[a-z]+:/i.test(target)).map((target) => posix7.normalize(target.startsWith("/") ? target.slice(1) : posix7.join(dirOf2(index), target)));
var standardScopes = (root, indexes, standards) => {
  const linkers = /* @__PURE__ */ new Map();
  for (const index of indexes) {
    for (const target of linkedDocuments(index, readFileSync38(join43(root, index), "utf8"))) linkers.set(target, [...linkers.get(target) ?? [], dirOf2(index)]);
  }
  const shallowest = (dirs) => [...dirs].sort((left, right) => depthOf(left) - depthOf(right) || left.localeCompare(right))[0] ?? "";
  return Object.fromEntries(standards.map((path2) => [path2, shallowest(linkers.get(path2) ?? [""])]));
};
var linksOf = (root, path2) => linkedDocuments(path2, readFileSync38(join43(root, path2), "utf8")).filter((target) => existsSync26(join43(root, target)));
var glossariesOf = (root, indexes, documents, dirs) => {
  const fromIndexes = indexes.flatMap((index) => linksOf(root, index));
  const maps = [...documents.filter((path2) => !path2.includes("/") && GLOSSARY_MAP2.test(path2)), ...fromIndexes.filter((path2) => GLOSSARY_MAP2.test(path2))];
  const listed2 = [...new Set(maps)].flatMap((map) => linksOf(root, map));
  const onWalkUp = documents.filter((path2) => dirs.has(dirOf2(path2)) && GLOSSARY2.test(path2) && !GLOSSARY_MAP2.test(path2));
  return sorted([...onWalkUp, ...fromIndexes, ...listed2].filter((path2) => GLOSSARY2.test(path2) && !GLOSSARY_MAP2.test(path2)));
};
var ruleDocuments = (root, changed, env) => {
  const discover3 = readDiscover(root);
  const dirs = new Set(changed.flatMap(ancestors));
  const indexes = sorted(
    [...dirs].flatMap((dir2) => discover3.rules.map((name) => dir2 === "" ? name : `${dir2}/${name}`)).filter((path2) => existsSync26(join43(root, path2)))
  );
  const documents = gitList(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  const reviewRules = env["REVIEW_RULES"];
  const isStandard = createMatcher(reviewRules ? [reviewRules] : discover3.standards);
  const isNamedStandard = (path2) => !reviewRules && STANDARD_NAME.test(path2);
  const isExcluded = createMatcher(discover3.exclude);
  const isIndex = (path2) => discover3.rules.includes(posix7.basename(path2));
  const projectRules = policyFor(root, "all", changed).rules.map((rule) => rule.fileFromRoot).filter((path2) => existsSync26(join43(root, path2)));
  const standards = sorted([
    ...documents.filter((path2) => path2.toLowerCase().endsWith(".md") && !isIndex(path2) && (isStandard(path2) || isNamedStandard(path2)) && !isExcluded(path2)),
    ...projectRules
  ]);
  const glossaries = glossariesOf(root, indexes, documents, dirs);
  const scopes = {
    ...Object.fromEntries([...indexes, ...glossaries].map((path2) => [path2, dirOf2(path2)])),
    ...standardScopes(root, indexes, standards)
  };
  return { indexes, standards, glossaries, scopes };
};
var changedPaths = (root, mergeBase, paths) => gitList(root, ["diff", "--name-only", "-z", mergeBase, ...paths.length > 0 ? ["--", ...paths] : []]);
var covers2 = (scope2, file) => scope2 === "" || file.startsWith(`${scope2}/`);
var rulesFor2 = (inputs, files) => [...inputs.indexes, ...inputs.standards, ...inputs.glossaries].filter((path2) => files.some((file) => covers2(inputs.scopes[path2] ?? "", file)));

// src/review/scope.ts
import { existsSync as existsSync27, readFileSync as readFileSync39 } from "node:fs";
var PATCH = ["-c", "core.quotePath=false", "diff", "--no-color", "--no-ext-diff"];
var gitOut = (root, args, input) => {
  const result = git(args, root, input);
  if (!result.ok) throw new Error(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout;
};
var diffHash = (root, range2) => gitOut(root, ["hash-object", "--stdin"], gitOut(root, [...PATCH, range2])).trim();
var exists3 = (root, sha) => sha !== void 0 && git(["cat-file", "-e", `${sha}^{commit}`], root).ok;
var isClean = (root) => gitOut(root, ["status", "--porcelain", "--untracked-files=no"]).trim() === "";
var changeLines = (patch) => patch.split("\n").filter((line) => (line.startsWith("+") || line.startsWith("-")) && !line.startsWith("+++") && !line.startsWith("---"));
var countOf = (lines2) => {
  const counts = /* @__PURE__ */ new Map();
  for (const line of lines2) counts.set(line, (counts.get(line) ?? 0) + 1);
  return counts;
};
var ownChanges = (path2, before, after) => {
  const unmatched2 = countOf(changeLines(before));
  let added = 0;
  for (const line of changeLines(after)) {
    const left = unmatched2.get(line) ?? 0;
    if (left > 0) unmatched2.set(line, left - 1);
    else added++;
  }
  const deleted = [...unmatched2.values()].reduce((sum, count) => sum + count, 0);
  return { path: path2, added, deleted };
};
var patchOf2 = (root, range2, ...paths) => gitOut(root, [...PATCH, "-M", range2, "--", ...paths]);
var mergeRequestFiles = (root, base) => gitOut(root, ["-c", "core.quotePath=false", "diff", "--name-only", "-M", "-z", `${base}...HEAD`]).split("\0").filter(Boolean);
var renamesBetween = (root, from, to) => {
  const tokens = gitOut(root, ["-c", "core.quotePath=false", "diff", "--name-status", "-M", "--diff-filter=R", "-z", from, to]).split("\0");
  const renames = [];
  for (let index = 0; index + 2 < tokens.length; index += 3) {
    renames.push({ from: tokens[index + 1] ?? "", to: tokens[index + 2] ?? "" });
  }
  return renames;
};
var rereviewScope = (root, state, base) => {
  const files = mergeRequestFiles(root, base);
  const total = files.length;
  const current = `${base}...HEAD`;
  const hash = diffHash(root, current);
  if (hash === state.diff_hash && isClean(root)) return { kind: "unchanged", hash, files: [], total };
  const full = (reason) => ({ kind: "full", reason, files: files.map((path2) => ownChanges(path2, "", patchOf2(root, current, path2))), total });
  if (!exists3(root, state.base_sha) || !exists3(root, state.last_reviewed_sha)) return full("base_sha or last_reviewed_sha is missing locally");
  const reviewed = `${state.base_sha}...${state.last_reviewed_sha}`;
  if (diffHash(root, reviewed) !== state.diff_hash) return full("diff_hash does not match base_sha...last_reviewed_sha");
  const fileSet = new Set(files);
  const renamed = renamesBetween(root, state.last_reviewed_sha, "HEAD").filter((rename) => fileSet.has(rename.to));
  const reviewedPathOf = new Map(renamed.map((rename) => [rename.to, rename.from]));
  const changed = files.map((path2) => {
    const from = reviewedPathOf.get(path2);
    return from === void 0 ? ownChanges(path2, patchOf2(root, reviewed, path2), patchOf2(root, current, path2)) : ownChanges(path2, patchOf2(root, reviewed, from), patchOf2(root, current, from, path2));
  }).filter((stat) => stat.added + stat.deleted > 0);
  return { kind: "patches", files: changed, total, renamed };
};
var readReviewedState = (path2) => {
  if (!existsSync27(path2)) throw new Error(`no state at ${path2}`);
  return JSON.parse(readFileSync39(path2, "utf8"));
};

// src/review/layout.ts
var EFFORTS = ["low", "medium", "high"];
var CEILINGS = ["Important", "Nit"];
var LINES_PER_FINDER = 150;
var MAX_FINDERS = 5;
var MAX_PARALLEL = 6;
var ANGLE_TOKENS = {
  1: "bugs",
  2: "bugs",
  3: "bugs",
  4: "bugs",
  5: "bugs",
  8: "efficiency",
  12: "bugs",
  14: "security",
  15: "spec",
  16: "tests",
  18: "ux"
};
var isAngle = (value) => Object.hasOwn(ANGLE_TOKENS, value);
var ANGLES = Object.keys(ANGLE_TOKENS).map(Number).filter(isAngle);
var REMOVED_ANGLES = [6, 7, 9, 10, 11, 13, 17];
var IMPORTANT_ANGLES = [1, 2, 3, 4, 5, 8, 12, 14, 15, 16, 18];
var TOKEN_ANGLES = {
  bugs: [1, 2, 3, 4, 5, 12],
  security: [14],
  efficiency: [8],
  spec: [15],
  tests: [16],
  ux: [18]
};
var SPECIAL_TOKENS = ["important", "deepening"];
var SELECTOR_TOKENS = [...SPECIAL_TOKENS, ...Object.keys(TOKEN_ANGLES), "auto"];
var PRESETS = { full: void 0, quick: "important" };
var DEFAULT_GRADES = {
  behavior: { tier: "pro", effort: "high" },
  conventions: { tier: "balanced", effort: "high" },
  tests: { tier: "balanced", effort: "medium" },
  ux: { tier: "balanced", effort: "high" },
  verify: { tier: "pro", effort: "high" },
  outcome: { tier: "pro", effort: "medium" },
  composer: { tier: "balanced", effort: "medium" },
  deepening: { tier: "pro", effort: "high" }
};
var GRADE_KEYS = Object.keys(DEFAULT_GRADES);
var REMOVED_GRADE_KEYS = ["flow"];
var LAYOUTS = ["auto", "lean", "solo"];
var isLayout = (value) => LAYOUTS.includes(value);
var resolveAuto = (layout) => layout === "auto" ? "lean" : layout;
var PROJECT_ANGLE_KINDS = ["behavior", "conventions"];
var PROJECT_ANGLE_NAME = /^[a-z][a-z0-9-]*$/;
var FINDER_KINDS = ["behavior", "conventions", "tests", "ux"];
var KIND_ANGLES = {
  behavior: [1, 2, 3, 4, 5, 8, 12, 14, 15],
  conventions: [],
  tests: [16],
  ux: [18]
};
var KIND_ROLES = { behavior: "finder", conventions: "finder", tests: "test-reviewer", ux: "finder" };
var REREVIEW_FULL_LAYOUT_LINES = 600;
var isLightRereview = (rereview, lines2) => rereview === true && lines2 < REREVIEW_FULL_LAYOUT_LINES;
var finderCount = (lines2) => Math.min(MAX_FINDERS, Math.ceil(Math.max(0, lines2) / LINES_PER_FINDER));
var ceilingOf = (angle, settings) => settings?.[angle]?.severityCeiling ?? (IMPORTANT_ANGLES.includes(angle) ? "Important" : "Nit");
var autoTokens = (shape) => ["important", ...shape.tests ? ["tests"] : [], ...shape.newSourceFiles > 0 ? ["deepening"] : []];
var parseSelector = (input, shape) => {
  const given = input !== void 0 && input !== "";
  const source2 = given ? "argument" : "default";
  const raw = given ? input : "full";
  if (Object.hasOwn(PRESETS, raw)) {
    const expanded2 = PRESETS[raw];
    return { input: raw, tokens: expanded2 === void 0 ? [] : [expanded2], source: source2 };
  }
  const tokens = raw.split(",").map((token) => token.trim());
  const unknown = tokens.filter((token) => !SELECTOR_TOKENS.includes(token));
  if (unknown.length > 0) {
    throw new Error(`unknown selector token ${unknown.join(", ")}; expected full, quick or tokens of: ${SELECTOR_TOKENS.join(", ")}`);
  }
  const expanded = tokens.flatMap((token) => token === "auto" ? autoTokens(shape) : [token]);
  return { input: raw, tokens: [...new Set(expanded)], source: source2 };
};
var selectedAngles = (tokens, settings) => {
  if (tokens.length === 0) return new Set(ANGLES);
  const angles = /* @__PURE__ */ new Set();
  for (const token of tokens) {
    const fromToken = token === "important" ? ANGLES.filter((angle) => ceilingOf(angle, settings) === "Important") : TOKEN_ANGLES[token] ?? [];
    fromToken.forEach((angle) => angles.add(angle));
  }
  return angles;
};
var inapplicable = (angle, shape, uiFiles) => {
  if (angle === 15 && !shape.spec) return "no spec found";
  if (angle === 16 && !shape.tests) return "no tests in the diff";
  if (angle === 18 && !shape.ui) return "the task is not UI (ui-scope none, or --ui no)";
  if (angle === 18 && uiFiles?.size === 0) return "no changed UI files in the diff";
  return void 0;
};
var roleGrade = (key, grades) => grades[key] ?? { tier: "pro", effort: "medium" };
var partitionFinders = (partitions, angles, projectAngles, grades, hasTests, hasUi) => partitions.flatMap(
  (partition) => FINDER_KINDS.map((kind) => ({
    name: `${partition.name}-${kind}`,
    kind,
    role: KIND_ROLES[kind],
    angles: angles.filter((angle) => KIND_ANGLES[kind].includes(angle) && (angle !== 16 || hasTests(partition)) && (angle !== 18 || hasUi(partition))),
    projectAngles: projectAngles.filter((angle) => angle.kind === kind).map((angle) => angle.name),
    partition: partition.name,
    ...roleGrade(kind, grades)
  })).filter((finder) => finder.angles.length + finder.projectAngles.length > 0)
);
var projectAngleWanted = (angle, tokens) => tokens.length === 0 || tokens.includes("important") && (angle.severityCeiling ?? "Important") === "Important";
var skipOrder = (skip) => typeof skip.angle === "number" ? [skip.angle, ""] : [Number.MAX_SAFE_INTEGER, skip.angle];
var bySkipOrder = (left, right) => {
  const [leftNumber, leftName] = skipOrder(left);
  const [rightNumber, rightName] = skipOrder(right);
  return leftNumber - rightNumber || leftName.localeCompare(rightName);
};
var namedPartitions = (count) => Array.from({ length: count }, (_, index) => ({ name: `p${index + 1}`, files: [], lines: 0, dirs: [] }));
var partitionsOf = (input, count) => input.files === void 0 ? namedPartitions(count) : partitionFiles(input.files, input.edges ?? [], count);
var planReview = (input) => {
  const n = finderCount(input.lines);
  const layout = resolveAuto(input.layout ?? "auto");
  const grades = { ...DEFAULT_GRADES, ...input.grades };
  const selection = parseSelector(input.selector, input.shape);
  const wanted = selectedAngles(selection.tokens, input.angles);
  const uiFiles = input.files && new Set(input.files.filter((file) => file.kind === "code" && file.countedLines > 0 && isUiPath(file.path)).map((file) => file.path));
  const skipped = [];
  const angles = ANGLES.filter((angle) => {
    if (!wanted.has(angle)) return false;
    const reason = input.angles?.[angle]?.enabled === false ? "disabled in the project config" : inapplicable(angle, input.shape, uiFiles);
    if (reason !== void 0) skipped.push({ angle, reason });
    return reason === void 0;
  });
  const usedForCode = n === 0 ? angles.filter((angle) => angle === 15 || angle === 16) : angles;
  ANGLES.filter((angle) => angles.includes(angle) && !usedForCode.includes(angle)).forEach(
    (angle) => skipped.push({ angle, reason: "no counted code lines" })
  );
  const projectAngles = (input.projectAngles ?? []).filter((angle) => {
    if (!projectAngleWanted(angle, selection.tokens)) return false;
    const reason = angle.enabled === false ? "disabled in the project config" : n === 0 ? "no counted code lines" : void 0;
    if (reason !== void 0) skipped.push({ angle: angle.name, reason });
    return reason === void 0;
  });
  const light = isLightRereview(input.rereview, input.lines);
  const wantsDeepening = !light && (selection.tokens.length === 0 ? input.shape.newSourceFiles > 0 : selection.tokens.includes("deepening"));
  const path2 = usedForCode.length + projectAngles.length === 0 ? "none" : "subagents";
  const codeFiles = (input.files ?? []).filter((file) => file.kind === "code").length;
  const testFiles = new Set((input.files ?? []).filter((file) => file.kind === "tests").map((file) => file.path));
  const grouping = path2 === "none" ? "lines" : input.groups !== void 0 ? "groups" : input.policy === true && !light && codeFiles > 1 ? "pending" : "lines";
  const partitions = path2 === "none" || grouping === "pending" ? [] : input.groups !== void 0 ? groupFiles(input.files ?? [], input.edges ?? [], input.groups) : partitionsOf(input, light ? 1 : Math.max(1, n));
  return {
    lines: input.lines,
    n,
    layout,
    path: path2,
    judging: layout === "solo" ? "self" : "important",
    selection,
    outputTokens: selection.tokens.filter((token) => token !== "deepening"),
    angles: usedForCode,
    projectAngles,
    skipped: skipped.sort(bySkipOrder),
    grouping,
    partitions,
    finders: partitionFinders(
      partitions,
      usedForCode,
      projectAngles,
      grades,
      (partition) => input.files === void 0 || partition.files.some((path3) => testFiles.has(path3)),
      (partition) => uiFiles === void 0 || partition.files.some((path3) => uiFiles.has(path3))
    ),
    deepening: wantsDeepening && n > 0 ? roleGrade("deepening", grades) : void 0,
    verify: roleGrade("verify", grades),
    outcome: roleGrade("outcome", grades),
    composer: roleGrade("composer", grades)
  };
};
var MODES = ["review", "pre-mr"];
var BUG_ANGLES = [1, 2, 3, 4, 5, 12, 14, 18];
var gateFiles = (angles, projectAngles = []) => [
  ...angles.some((angle) => BUG_ANGLES.includes(angle)) || projectAngles.some((angle) => angle.kind === "behavior") ? ["gates/bugs.md"] : [],
  ...angles.some((angle) => !BUG_ANGLES.includes(angle)) || projectAngles.some((angle) => angle.kind === "conventions") ? ["gates/shape.md"] : [],
  "gates/severity.md"
];
var stepsFor = (plan, mode, state) => {
  const output = { file: "steps/08-output.md", when: mode === "pre-mr" ? 'section "Pre-mr verdict"' : state ? 'sections "Write state" and "Output"' : 'section "Output"' };
  if (plan.path === "none") return [output];
  const steps = [{ file: "steps/02-rules.md" }];
  if (state) {
    steps.push(
      { file: "steps/03-state.md" },
      { file: "references/state-schema.md" },
      { file: "steps/09-rereview.md", when: "only when the state file exists: replaces the next steps up to rank for its scope" }
    );
  }
  if (plan.judging === "important") {
    steps.push({ file: "steps/04-finders.md", when: 'without section "Layout solo"' }, { file: "steps/05-verify.md", when: 'without section "Layout solo"' }, ...gateFiles(plan.angles, plan.projectAngles).map((file) => ({ file })));
  } else steps.push({ file: "steps/04-finders.md" }, { file: "steps/05-verify.md", when: 'without section "Layout lean"' });
  steps.push({ file: "steps/06-rank.md" });
  if (state) steps.push({ file: "steps/07-comments.md" });
  steps.push(output);
  if (state) steps.push({ file: "references/posting.md", when: "only with --post or an explicit request" });
  return steps;
};
var judgeModels = (finderModels, verifyModels) => [...new Set(finderModels)].flatMap((finderModel) => {
  const other = verifyModels.find((model) => model !== finderModel && (!familyOf(model) || familyOf(model) !== familyOf(finderModel)));
  const first = verifyModels[0];
  if (other !== void 0) return [{ finderModel, judgeModel: other, same: false }];
  return first === void 0 ? [] : [{ finderModel, judgeModel: first, same: true }];
});
var isTier = (value) => value !== "max" && TIERS.includes(value);
var angleNumber = (key) => {
  const value = Number(key);
  return Number.isInteger(value) && isAngle(value) ? value : void 0;
};

// src/review/review-plan.ts
var isTestPath = createMatcher(["**/{test,tests,__tests__,_tests_}/**"]);
var isFixturePath = createMatcher(["**/{fixture,fixtures,__fixtures__,__snapshots__}/**", "**/*.snap"]);
var isMarkdown = createMatcher(["**/*.md"]);
var exclusionOf = (path2, root) => {
  if (isMarkdown(path2)) return "markdown";
  if (isLockfile(path2)) return "lockfile";
  if (isTestFile(path2, root === void 0 ? void 0 : fileSource(root, path2)) || isTestPath(path2)) return "test";
  if (isFixturePath(path2)) return "fixture";
  return void 0;
};
var audienceOf = (path2, root, testPaths = []) => {
  const exclusion = exclusionOf(path2, root);
  if (exclusion === "markdown") return "docs";
  if (exclusion !== void 0 || testPaths.length > 0 && createMatcher([...testPaths])(path2)) return "tests";
  return "code";
};
var isTestStat = (path2, root, testPaths) => {
  const exclusion = exclusionOf(path2, root);
  return exclusion === "test" || exclusion === void 0 && audienceOf(path2, root, testPaths) === "tests";
};
var audiencesFor = (angles) => [
  "code",
  ...angles.includes(16) ? ["tests"] : [],
  ...angles.includes(15) ? ["docs"] : []
];
var parseNumstat = (output) => {
  const tokens = output.split("\0");
  const stats = [];
  for (let index = 0; index < tokens.length; index++) {
    const match = /^(\d+|-)\t(\d+|-)\t(.*)$/s.exec(tokens[index] ?? "");
    if (match === null) continue;
    let path2 = match[3] ?? "";
    if (path2 === "") {
      path2 = tokens[index + 2] ?? "";
      index += 2;
    }
    const count = (value) => value === void 0 || value === "-" ? 0 : Number(value);
    stats.push({ path: path2, added: count(match[1]), deleted: count(match[2]) });
  }
  return stats;
};
var countLines = (stats, root) => {
  const excluded = { test: 0, fixture: 0, markdown: 0, lockfile: 0 };
  let lines2 = 0;
  let counted = 0;
  for (const stat of stats) {
    const exclusion = exclusionOf(stat.path, root);
    if (exclusion !== void 0) {
      excluded[exclusion]++;
      continue;
    }
    lines2 += stat.added + stat.deleted;
    counted++;
  }
  return { lines: lines2, counted, excluded };
};
var PROJECT_KEYS = ["$schema", "iterationsMemory", "discover", "review", "mr", "severity", "route", "angles", "tiers", "maxParallel", "layout", "testPaths", "partitions"];
var readPolicy = (validator, value) => {
  const text6 = validator.string(value, "$.partitions");
  if (text6 === void 0) return void 0;
  if (text6.trim() === "") return validator.report("$.partitions", "expected a non-empty text");
  return text6.trim();
};
var SETTING_KEYS = ["enabled", "severityCeiling"];
var PROJECT_ANGLE_KEYS = [...SETTING_KEYS, "file", "kind"];
var readSettings = (validator, settings, path2) => {
  const parsed = {};
  if (settings["enabled"] !== void 0) {
    if (typeof settings["enabled"] === "boolean") parsed.enabled = settings["enabled"];
    else validator.report(childPath(path2, "enabled"), "expected a boolean");
  }
  if (settings["severityCeiling"] !== void 0) {
    const ceiling = validator.oneOf(settings["severityCeiling"], childPath(path2, "severityCeiling"), CEILINGS);
    if (ceiling !== void 0) parsed.severityCeiling = ceiling;
  }
  return parsed;
};
var readProjectAngle = (validator, name, entry, path2) => {
  const settings = validator.object(entry, path2, PROJECT_ANGLE_KEYS);
  if (settings === void 0) return void 0;
  const file = validator.string(settings["file"], childPath(path2, "file"));
  const kind = validator.oneOf(settings["kind"], childPath(path2, "kind"), PROJECT_ANGLE_KINDS);
  const parsed = readSettings(validator, settings, path2);
  return file === void 0 || kind === void 0 ? void 0 : { name, file, kind, ...parsed };
};
var readAngles = (validator, value) => {
  const object = validator.object(value, "$.angles", void 0);
  const angles = {};
  const projectAngles = [];
  for (const [key, entry] of Object.entries(object ?? {})) {
    const path2 = childPath("$.angles", key);
    const angle = angleNumber(key);
    if (angle === void 0 && PROJECT_ANGLE_NAME.test(key)) {
      const parsed = readProjectAngle(validator, key, entry, path2);
      if (parsed !== void 0) projectAngles.push(parsed);
      continue;
    }
    if (angle === void 0 && REMOVED_ANGLES.includes(Number(key))) continue;
    if (angle === void 0) {
      validator.report(path2, `expected an angle number of ${ANGLES.join(", ")} or a project angle name`);
      continue;
    }
    const settings = validator.object(entry, path2, SETTING_KEYS);
    if (settings !== void 0) angles[angle] = readSettings(validator, settings, path2);
  }
  return { angles, projectAngles };
};
var readGrades = (validator, value) => {
  const object = validator.object(value, "$.tiers", [...GRADE_KEYS, ...REMOVED_GRADE_KEYS]);
  if (object === void 0) return {};
  const grades = {};
  for (const [key, entry] of Object.entries(object)) {
    if (REMOVED_GRADE_KEYS.includes(key)) continue;
    const path2 = childPath("$.tiers", key);
    const grade = validator.object(entry, path2, ["tier", "effort"]);
    if (grade === void 0) continue;
    const raw = validator.string(grade["tier"], childPath(path2, "tier"));
    const tier = raw && canonicalTier(raw);
    const effort = validator.oneOf(grade["effort"], childPath(path2, "effort"), EFFORTS);
    if (tier !== void 0 && !isTier(tier)) validator.report(childPath(path2, "tier"), "expected one of pro, balanced, fast");
    if (tier !== void 0 && isTier(tier) && effort !== void 0) grades[key] = { tier, effort };
  }
  return grades;
};
var parseProjectConfig = (text6, label) => {
  const validator = new Validator();
  const root = validator.object(parseJsonc(text6), "$", PROJECT_KEYS);
  const { angles, projectAngles } = root?.["angles"] === void 0 ? { angles: {}, projectAngles: [] } : readAngles(validator, root["angles"]);
  const grades = root?.["tiers"] === void 0 ? {} : readGrades(validator, root["tiers"]);
  const maxParallel = root?.["maxParallel"] === void 0 ? MAX_PARALLEL : validator.integer(root["maxParallel"], "$.maxParallel", 1);
  const layout = root?.["layout"] === void 0 ? void 0 : validator.oneOf(root["layout"], "$.layout", LAYOUTS);
  const testPaths = root?.["testPaths"] === void 0 ? [] : validator.strings(root["testPaths"], "$.testPaths");
  const partitions = root?.["partitions"] === void 0 || root["partitions"] === null ? void 0 : readPolicy(validator, root["partitions"]);
  if (validator.errors.length > 0) throw new Error(`${label}: ${validator.errors.join("; ")}`);
  return { layout, angles, projectAngles, grades, maxParallel: maxParallel ?? MAX_PARALLEL, testPaths: testPaths ?? [], partitions };
};
var loadProjectConfig = (root) => {
  const file = projectConfigFile(root);
  if (file === void 0) return void 0;
  const label = file.root === root ? `.jig/${PROJECT_CONFIG}` : `${toSlash(file.root)}/.jig/${PROJECT_CONFIG}`;
  const config = parseProjectConfig(readFileSync40(file.path, "utf8"), label);
  const missing = config.projectAngles.filter((angle) => !existsSync28(join44(file.root, angle.file)));
  if (missing.length > 0) {
    throw new Error(`${label}: ${missing.map((angle) => `${childPath(childPath("$.angles", angle.name), "file")}: ${angle.file} not found under the repository root`).join("; ")}`);
  }
  return { label, config: { ...config, projectAngles: config.projectAngles.map((angle) => ({ ...angle, file: toSlash(join44(file.root, angle.file)) })) } };
};
var firstLine3 = (text6) => text6.split("\n")[0]?.trim() || void 0;
var gitLine = (args, root) => {
  const result = git(args, root);
  return result.ok ? firstLine3(result.stdout) : void 0;
};
var pathspec = (paths) => paths.length > 0 ? ["--", ...paths] : [];
var diffStats = (root, mergeBase, paths) => {
  const result = git(["diff", "--numstat", "-M", "-z", mergeBase, ...pathspec(paths)], root);
  if (!result.ok) throw new Error(`git diff --numstat failed: ${result.stderr.trim()}`);
  return parseNumstat(result.stdout);
};
var resolveBase = (root, given, command = "review-plan", paths = []) => {
  const candidates2 = given ? [{ ref: given, source: "argument" }] : [
    { ref: gitLine(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"], root), source: "upstream" },
    { ref: gitLine(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], root), source: "origin-head" }
  ];
  let last;
  for (const { ref, source: source2 } of candidates2) {
    if (ref === void 0) continue;
    const mergeBase = gitLine(["merge-base", ref, "HEAD"], root);
    if (mergeBase === void 0) {
      if (source2 === "argument") throw new Error(`no merge base between ${ref} and HEAD`);
      continue;
    }
    last = { ref, mergeBase, source: source2, stats: diffStats(root, mergeBase, paths) };
    if (last.stats.length > 0) return last;
  }
  if (last !== void 0) return last;
  throw new Error(`no base: pass the merge request target, e.g. jig ${command} origin/main`);
};
var addedNewSourceFiles = (root, mergeBase, paths) => {
  const result = git(["diff", "--name-only", "--diff-filter=A", "-M", "-z", mergeBase, ...pathspec(paths)], root);
  if (!result.ok) return 0;
  return result.stdout.split("\0").filter((path2) => path2 !== "" && exclusionOf(path2, root) === void 0).length;
};
var untrackedCount = (root, paths) => (gitStatus(root, paths) ?? []).filter((entry) => entry.status === "??").length;
var shellWord = (word) => /^[\w./:@=+-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
var diffCommand = (mergeBase, paths) => ["git", "diff", mergeBase, ...pathspec(paths)].map(shellWord).join(" ");
var LAYOUT_ENV = "JIG_REVIEW_LAYOUT";
var DEFAULT_LAYOUT = "auto";
var resolveLayout = (argument, env, config) => {
  const given = [
    [argument, "argument", "--layout"],
    [env, "env", LAYOUT_ENV]
  ];
  for (const [value, source2, label] of given) {
    if (value === void 0 || value === "") continue;
    if (!isLayout(value)) throw new Error(`unknown layout ${value} in ${label}; expected one of ${LAYOUTS.join(", ")}`);
    return { name: value, source: source2 };
  }
  return config === void 0 ? { name: DEFAULT_LAYOUT, source: "default" } : { name: config, source: "config" };
};
var angleSkills = (text6) => {
  const header = /\*\*Skills?:\*\*([^\n]*)/.exec(text6)?.[1] ?? "";
  return [...header.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? "").filter((name) => name !== "");
};
var readsFor = (pluginRoot, angles, projectFiles2 = []) => {
  const angleDir = join44(pluginRoot, "skills", "jig-review", "angles");
  const skillDir = join44(pluginRoot, "skills");
  const names = existsSync28(angleDir) ? readdirSync16(angleDir) : [];
  const files = [
    ...angles.flatMap((angle) => names.filter((name) => name.startsWith(`${angle}.`) && name.endsWith(".md")).map((name) => join44(angleDir, name))),
    ...projectFiles2
  ];
  const skills = [...new Set(files.flatMap((file) => angleSkills(readFileSync40(file, "utf8"))))].map((name) => join44(skillDir, name, "SKILL.md")).filter((path2) => existsSync28(path2));
  return { angles: files.map(toSlash), skills: skills.map(toSlash), diff: [], rules: [] };
};
var angleList = (angles) => angles.join("+");
var gradeText = (grade, models) => {
  const model = models?.[grade.tier]?.[0];
  return `${grade.tier}/${grade.effort}${model === void 0 ? "" : ` ${model}`}`;
};
var SELECTOR_NOTES = {
  argument: "",
  default: " (default)"
};
var LAYOUT_SOURCE_TEXT = { argument: "--layout", env: LAYOUT_ENV, config: `.jig/${PROJECT_CONFIG}`, default: "default" };
var LAYOUT_TEXT = {
  lean: "a fresh behavior finder per partition (plus a test-reviewer when the partition has changed tests, a ux finder when it has changed UI files, a conventions finder when the project adds convention angles); you judge, a deep judge only for Important",
  solo: "a fresh behavior finder per partition (plus a test-reviewer when the partition has changed tests, a ux finder when it has changed UI files, a conventions finder when the project adds convention angles) proves its own candidates; no judge subagents"
};
var layoutLine = (report) => {
  const { name, source: source2 } = report.layout;
  const resolved = report.plan.layout;
  const chosen = name === "auto" ? `auto \u2192 ${resolved}` : resolved;
  return `layout: ${chosen}${source2 === "default" ? " (default)" : ` (from ${LAYOUT_SOURCE_TEXT[source2]})`} \xB7 ${LAYOUT_TEXT[resolved]}`;
};
var stateText = (report) => {
  if (report.state) return "on (merge request known: state file, comment texts, re-review)";
  if (report.mode === "pre-mr") return "off (mode pre-mr: track progress in your todo list; run files in the OS temp dir)";
  return "off (no merge request or --no-state: no state file, no comment texts, no posting; run files in the OS temp dir)";
};
var diffLine = (reads) => reads === void 0 || reads.diff.length === 0 ? [] : [`  diff: ${reads.diff.join(" ")}`];
var angleReadLines = (reads) => reads === void 0 ? [] : [`  read: ${reads.angles.join(" ")}`, ...reads.skills.length > 0 ? [`  skills: ${reads.skills.join(" ")}`] : []];
var rulesLine = (reads) => reads === void 0 || reads.rules.length === 0 ? [] : [`  rules: ${reads.rules.join(" ")}`];
var runTestsLine = (report) => {
  const parts = report.plan.partitions.flatMap((partition) => report.diffFiles?.partitions[partition.name]?.tests ?? []);
  return report.plan.partitions.length > 1 && parts.length > 0 ? [`  tests parts of the run: ${parts.join(" ")}`] : [];
};
var RUNNER_LINE = "runner: the review runs in one review runner, never in the session that asked for it: that session spawns role review-runner with this run and waits for its return; a review runner (a review cycle's, or one spawned so) goes on";
var MAX_DIRS = 3;
var partitionText = (partition) => {
  if (partition === void 0 || partition.files.length === 0) return "every file";
  const more = partition.dirs.length - MAX_DIRS;
  const dirs = `${partition.dirs.slice(0, MAX_DIRS).join(", ")}${more > 0 ? ` +${more} more` : ""}`;
  return `${partition.files.length} file${partition.files.length === 1 ? "" : "s"}, ${partition.lines} lines, under ${dirs}`;
};
var KIND_TEXT = {
  behavior: "bugs, state, wire contracts, spec",
  conventions: "the project angles of kind conventions; reads its rules",
  tests: "wrong and redundant tests by skill tests; agent jig:test-reviewer, reports only, never deletes",
  ux: "what the user of the changed UI meets with realistic data, by skill ux; traces each value to its box owner, wrappers included"
};
var policyText = (policy) => policy.split("\n").join("\n  ");
var groupingLines = (report) => {
  const grouping = report.grouping;
  if (grouping === null || report.policy === null) return [];
  return [
    `partition policy (${report.config ?? `.jig/${PROJECT_CONFIG}`}): ${policyText(report.policy)}`,
    `group the code files below by the policy: each in exactly one group, at most ${report.maxParallel} groups; tests and documents join their code themselves. Then run this command again with the same arguments plus one --partition <name>=<path>,<path> per group (name: lowercase letters, digits, dashes; a path ending in / takes every changed file under it). That run is the plan: its steps, finders and diff parts; this one has none`,
    "code files (counted lines, path):",
    ...grouping.files.map((file) => `  ${file.lines}	${file.path}`),
    ...grouping.imports.length === 0 ? ["imports between them: none"] : ["imports between them:", ...grouping.imports.map(([from, to]) => `  ${from} \u2192 ${to}`)]
  ];
};
var finderLines = (report) => {
  const { plan } = report;
  const byName = new Map(plan.partitions.map((partition) => [partition.name, partition]));
  const lines2 = [];
  const by = plan.grouping === "groups" ? "by --partition" : "by imports between files and shared directories";
  if (plan.finders.length > 0) lines2.push(`partitions: ${plan.partitions.length}, ${by}; a finder traces a link into another partition in the code itself`);
  if (plan.finders.length > 0 && report.policy !== null) lines2.push(`partition policy (to every finder, brief item 7): ${policyText(report.policy)}`);
  for (const finder of plan.finders) {
    lines2.push(
      `finder ${finder.name}: partition ${finder.partition} (${partitionText(byName.get(finder.partition))}) \xB7 ${finder.kind}${finder.role === "finder" ? "" : ` (role ${finder.role})`}: angles ${angleList([...finder.angles, ...finder.projectAngles])} \xB7 ${gradeText(finder, report.byEffort[finder.effort])} \xB7 fresh, never a fork`
    );
    lines2.push(...diffLine(report.reads[finder.name]), ...rulesLine(report.reads[finder.name]));
  }
  for (const kind of FINDER_KINDS) {
    const first = plan.finders.find((finder) => finder.kind === kind);
    if (first !== void 0) lines2.push(`${kind} finders (${KIND_TEXT[kind]}) read:`, ...angleReadLines(report.reads[first.name]));
    if (first !== void 0 && kind === "tests") lines2.push(...runTestsLine(report));
  }
  return lines2;
};
var formatReport = (report) => {
  const { plan, byEffort } = report;
  const excluded = Object.entries(report.files.excluded).filter(([, count]) => count > 0).map(([kind, count]) => `${count} ${kind}`);
  const lines2 = [
    `base: ${report.base.ref} (merge base ${report.base.mergeBase.slice(0, 8)}, from ${report.base.source})`,
    `lines: ${plan.lines} in ${report.files.counted} files${report.scope.length > 0 ? ` (scope: ${report.scope.join(" ")})` : ""}${excluded.length > 0 ? `; excluded: ${excluded.join(", ")}` : ""}${report.files.untracked > 0 ? `; untracked files not counted: ${report.files.untracked} (git add -N to count them)` : ""}`,
    `diff: ${report.diff}`,
    ...report.diffFiles === null ? [] : [
      `diff files: ${report.diffFiles.index} \xB7 ${report.diffFiles.parts.length} part${report.diffFiles.parts.length === 1 ? "" : "s"} of at most ${DIFF_PART_MAX_LINES} lines, each file whole, split by partition, then into code, tests and docs; each reader reads only the parts under its \`diff:\`, never the diff command`
    ],
    `run: ${report.run} (the checkpoints of this run carry it; another run never reuses them)`,
    `partitions: ${report.formula}`,
    layoutLine(report),
    `shape: tests ${report.shape.tests ? "yes" : "no"} \xB7 ui ${report.shape.ui ? "yes" : "no"} \xB7 new source files ${report.shape.newSourceFiles} \xB7 spec ${report.shape.spec ? "yes" : "no"}`,
    `selector: ${plan.selection.input}${plan.selection.tokens.length > 0 && plan.selection.input !== plan.selection.tokens.join(",") ? ` \u2192 ${plan.selection.tokens.join(",")}` : ""}${SELECTOR_NOTES[plan.selection.source]}`,
    `config: ${report.config ?? "default"} \xB7 agent: ${report.agent} \xB7 max parallel subagents: ${report.maxParallel}`,
    `mode: ${report.mode} \xB7 state: ${stateText(report)}`,
    ...report.rereview === null ? [] : [`re-review scope: ${rereviewText(report.rereview)}`],
    ...report.estimate === null ? [] : [estimateLine(report.estimate)],
    ""
  ];
  if (plan.path === "none") lines2.push("finders: none (nothing to review)");
  if (plan.path === "subagents") lines2.push(RUNNER_LINE);
  lines2.push(`runner model: pro/medium ${byEffort.medium?.pro?.[0] ?? "(host selection)"} \xB7 poster: fast/low ${byEffort.low?.fast?.[0] ?? "(host selection)"}`);
  if (report.rereview) lines2.push(`reply judge: ${gradeText(plan.verify, byEffort[plan.verify.effort])}`);
  if (plan.grouping === "pending") return [...lines2, ...groupingLines(report)].join("\n");
  lines2.push(...finderLines(report));
  if (plan.deepening !== void 0) lines2.push(`deepening: ${gradeText(plan.deepening, byEffort[plan.deepening.effort])}`);
  if (plan.judging === "self") {
    lines2.push("verify: no judge subagents; every finder proves its own candidates, you dedup and apply the verdicts");
  } else {
    lines2.push(`verify: you judge every candidate by the gate files; one judge per target model for Important candidates, ${plan.verify.tier}/${plan.verify.effort}`);
    for (const judge3 of report.judge) {
      lines2.push(`  candidates from ${judge3.finderModel} \u2192 judge ${judge3.judgeModel}${judge3.same ? " (same model: one model in the tier)" : ""}`);
    }
    if (report.judge.length === 0) lines2.push(`  judge: a ${plan.verify.tier} model other than the finder's`);
  }
  lines2.push(`outcome check: ${gradeText(plan.outcome, byEffort[plan.outcome.effort])} \xB7 composer: ${gradeText(plan.composer, byEffort[plan.composer.effort])}`);
  if (plan.skipped.length > 0) {
    lines2.push(`skipped angles: ${plan.skipped.map((skip) => `${skip.angle} (${skip.reason})`).join(", ")}`);
  }
  lines2.push(`output filter: ${plan.outputTokens.length > 0 ? plan.outputTokens.join(",") : "all findings"}`);
  lines2.push("", "steps for this run (read each when you reach it; no other step file applies):");
  lines2.push(...report.steps.map((step) => `  ${report.skill}/${step.file}${step.when === void 0 ? "" : ` \xB7 ${step.when}`}`));
  return lines2.join("\n");
};
var scopeOf2 = (root, base, paths, statePath2) => {
  if (statePath2 === void 0) return { stats: base.stats, diffBase: base.mergeBase, paths: [...paths], diffPaths: [...paths], rereview: null };
  const state = readReviewedState(statePath2);
  const rereview = rereviewScope(root, state, base.mergeBase);
  const diffBase = rereview.kind === "patches" && state.last_reviewed_sha !== void 0 ? state.last_reviewed_sha : base.mergeBase;
  const scoped = rereview.files.map((file) => file.path);
  const renamedFrom = rereview.kind === "patches" ? rereview.renamed.filter((rename) => scoped.includes(rename.to)).map((rename) => rename.from) : [];
  return { stats: rereview.files, diffBase, paths: scoped, diffPaths: [...scoped, ...renamedFrom], rereview };
};
var rereviewText = (scope2) => {
  if (scope2.kind === "unchanged") return `unchanged: the merge request diff is the reviewed one (${scope2.hash.slice(0, 12)}); only the developer's replies can have moved`;
  const files = scope2.files.map((file) => `${file.path} +${file.added} -${file.deleted}`).join(", ");
  const counted = `${scope2.files.length} of ${scope2.total} files${files === "" ? "" : `: ${files}`}`;
  if (scope2.kind === "full") return `full (${scope2.reason}): ${counted}`;
  const renamed = scope2.renamed.map((rename) => `${rename.from} \u2192 ${rename.to}`).join(", ");
  return `patches: ${counted}, the branch's own changes since the last review${renamed === "" ? "" : `; renamed since the last review: ${renamed}`}`;
};
var partitionInput = (stats, root, testPaths) => stats.filter((stat) => !isUnreviewed(stat.path)).map((stat) => {
  const kind = audienceOf(stat.path, root, testPaths);
  return { path: stat.path, kind, countedLines: kind === "code" ? stat.added + stat.deleted : 0 };
});
var newRunId = () => `${Date.now().toString(36)}-${randomBytes2(3).toString("hex")}`;
var reviewDirOf = (root, state) => state ? join44(ensureJigDir(listWorktrees(root)[0]?.path ?? root).runs, "review") : join44(tmpdir2(), "jig-review");
var formulaOf = (plan, lines2, policy) => {
  if (plan.grouping === "pending") return "by the project policy, not by lines: group the code files below, then run again with --partition";
  if (plan.grouping === "groups") return `${plan.partitions.length} from --partition${policy ? ", grouped by the project policy" : ""}; two finders each`;
  return `ceil(${lines2}/${LINES_PER_FINDER}) = ${Math.ceil(lines2 / LINES_PER_FINDER)}, max ${MAX_FINDERS} \u2192 N = ${plan.n}, at least 1; two finders each`;
};
var isUiTask = (root, mergeBase, declared) => {
  const commits = git(["rev-list", `${mergeBase}..HEAD`], root);
  const onBranch = /* @__PURE__ */ new Set([mergeBase, ...commits.ok ? commits.stdout.split("\n").map((line) => line.trim()).filter(Boolean) : []]);
  const latest2 = readJournal(root).filter((entry) => entry.kind === "proof" && entry.rule === "ui-scope" && entry.head !== void 0 && onBranch.has(entry.head)).sort((left, right) => right.ts.localeCompare(left.ts)).find((entry) => scopeOf(entry) !== void 0);
  if (latest2 !== void 0) return scopeOf(latest2)?.value === "ui";
  return declared !== "no";
};
var buildReport = (root, options) => {
  const base = resolveBase(root, options.base, "review-plan", options.paths ?? []);
  const { stats, diffBase, paths, diffPaths, rereview } = scopeOf2(root, base, options.paths ?? [], options.statePath);
  const isEmpty = rereview !== null && stats.length === 0;
  const untracked = isEmpty ? 0 : untrackedCount(root, paths);
  if (rereview === null) requireScopedChanges(paths, stats.length + untracked, base.ref);
  const { lines: lines2, counted, excluded } = countLines(stats, root);
  const project = loadProjectConfig(root);
  const testPaths = project?.config.testPaths ?? [];
  const shape = {
    tests: stats.some((stat) => stat.added > 0 && isTestStat(stat.path, root, testPaths)),
    ui: isUiTask(root, base.mergeBase, options.ui),
    newSourceFiles: isEmpty ? 0 : addedNewSourceFiles(root, diffBase, diffPaths),
    spec: options.spec
  };
  const layout = resolveLayout(options.layout, options.layoutEnv, project?.config.layout);
  const files = partitionInput(stats, root, testPaths);
  const edges = importEdges(
    root,
    files.filter((file) => file.kind !== "docs").map((file) => file.path)
  );
  const maxParallel = project?.config.maxParallel ?? MAX_PARALLEL;
  const policy = project?.config.partitions;
  const groups = options.partitions === void 0 ? void 0 : resolveGroups(options.partitions, files, maxParallel);
  const plan = planReview({
    lines: lines2,
    shape,
    layout: layout.name,
    selector: options.selector,
    angles: project?.config.angles ?? {},
    projectAngles: project?.config.projectAngles ?? [],
    grades: project?.config.grades ?? {},
    rereview: options.rereview === true || rereview !== null,
    files,
    edges,
    groups,
    policy: policy !== void 0
  });
  const pending = plan.grouping === "pending";
  const code = new Set(files.filter((file) => file.kind === "code").map((file) => file.path));
  const loaded = loadUserConfig();
  if (loaded.error !== void 0) throw new Error(`${loaded.label}: ${loaded.error}`);
  const agent = detectAgent(options.agent);
  const resolve33 = tierResolver(agent, loaded.config);
  const byEffort = { low: resolve33("low", true), medium: resolve33("medium", true), high: resolve33("high", true) };
  const models = byEffort.medium;
  const finderModels = Object.fromEntries(plan.finders.map((finder) => [finder.name, byEffort[finder.effort]?.[finder.tier]?.[0]]));
  const verify2 = byEffort[plan.verify.effort];
  const verifyModels = [...verify2?.[plan.verify.tier] ?? [], ...plan.verify.tier === "pro" ? verify2?.balanced ?? [] : []];
  const usedModels = Object.values(finderModels).filter((model) => model !== void 0);
  const run3 = newRunId();
  const mode = options.mode ?? "review";
  const state = mode === "review" && options.mergeRequest === true && options.noState !== true;
  const pluginRoot = options.pluginRoot ?? resolvePluginRoot();
  const diffFiles = plan.path === "none" || pending ? null : writeDiffFiles(
    root,
    [diffBase, ...pathspec(diffPaths)],
    reviewDirOf(root, state),
    (path2) => audienceOf(path2, root, testPaths),
    plan.partitions,
    mode === "pre-mr" && shape.tests ? testReasons(root) : void 0
  );
  const partsOf = (partition, angles) => {
    if (diffFiles === null) return [];
    const own = partition === void 0 ? diffFiles.audiences : diffFiles.partitions[partition];
    return own === void 0 ? [] : audiencesFor(angles).flatMap((audience) => own[audience]);
  };
  const ruleInputs = ruleDocuments(root, stats.map((stat) => stat.path), process.env);
  const filesOf = (partition) => plan.partitions.filter((own) => partition === void 0 || own.name === partition).flatMap((own) => own.files);
  const projectFiles2 = (kind) => plan.projectAngles.filter((angle) => angle.kind === kind).map((angle) => angle.file);
  const readsOf = (partition, kind, angles) => ({
    ...readsFor(pluginRoot, angles, projectFiles2(kind)),
    diff: kind === "ux" ? diffFiles?.ui[partition] ?? [] : partsOf(partition, angles),
    rules: kind === "conventions" ? rulesFor2(ruleInputs, filesOf(partition)) : []
  });
  const readers = plan.finders.map((finder) => [finder.name, readsOf(finder.partition, finder.kind, finder.angles)]);
  const byPartition = new Map(plan.partitions.map((partition) => [partition.name, partition.lines]));
  const finderReaders = plan.finders.map((finder) => finderReader(byPartition.get(finder.partition) ?? 0, finderModels[finder.name]));
  return {
    base: { ref: base.ref, mergeBase: base.mergeBase, source: base.source },
    files: { counted, excluded, untracked },
    scope: [...paths],
    diff: diffCommand(diffBase, diffPaths),
    diffFiles,
    formula: formulaOf(plan, lines2, policy !== void 0),
    policy: policy ?? null,
    grouping: pending ? {
      files: files.filter((file) => file.kind === "code").map((file) => ({ path: file.path, lines: file.countedLines })),
      imports: edges.filter(([from, to]) => code.has(from) && code.has(to))
    } : null,
    layout,
    shape,
    plan,
    mode,
    state,
    rereview,
    skill: toSlash(join44(pluginRoot, "skills", "jig-review")),
    steps: stepsFor(plan, mode, state),
    reads: Object.fromEntries(readers),
    maxParallel,
    config: project?.label ?? null,
    agent,
    models,
    byEffort,
    finderModels,
    judge: plan.judging === "self" ? [] : judgeModels(usedModels, verifyModels),
    run: run3,
    estimate: plan.path === "none" || pending ? null : estimateReview(finderReaders, { ...DEFAULT_PRICES, ...loaded.config.prices })
  };
};
var isMode = (value) => MODES.includes(value);
var USAGE4 = "usage: jig review-plan [<base>] [--selector full|quick|auto|<tokens>] [--layout auto|lean|solo] [--spec] [--ui yes|no] [--mode review|pre-mr] [--mr] [--no-state] [--rereview] [--state <path>] [--partition <name>=<path>,<dir>/...]... [--agent <id>] [--json] [-- <pathspec>...]";
var parseGroupSpec = (text6) => {
  const separator = text6.indexOf("=");
  const name = separator === -1 ? "" : text6.slice(0, separator).trim();
  if (!GROUP_NAME.test(name)) throw new Error(`--partition ${text6}: expected <name>=<path>,<path> with a name of lowercase letters, digits and dashes`);
  const entries = text6.slice(separator + 1).split(",").map((entry) => toSlash(entry.trim()).replace(/^\.\//, "")).filter((entry) => entry !== "");
  return { name, entries };
};
var splitPathspec = (args) => {
  const separator = args.indexOf("--");
  return separator === -1 ? { options: [...args], paths: void 0 } : { options: args.slice(0, separator), paths: args.slice(separator + 1) };
};
var toRootPaths = (root, cwd, paths) => {
  const from = realPath(cwd);
  return paths.map((path2) => {
    if (path2.startsWith(":")) return path2;
    const fromRoot2 = toSlash(relative9(realPath(root), resolve21(from, path2)));
    if (fromRoot2 === ".." || fromRoot2.startsWith("../") || isAbsolute10(fromRoot2)) throw new Error(`${path2} is outside the repository`);
    return fromRoot2 === "" ? "." : fromRoot2;
  });
};
var requireScopedChanges = (paths, changed, baseRef) => {
  if (paths.length > 0 && changed === 0) throw new Error(`nothing changed against ${baseRef} under ${paths.join(" ")}; paths after -- are relative to the current directory`);
};
var runReviewPlan = (args) => {
  const split = splitPathspec(args);
  if (split.paths?.length === 0) throw new Error(`no path after --; ${USAGE4}`);
  const { values, positionals } = parseArgs3({
    args: split.options,
    allowPositionals: true,
    strict: true,
    options: {
      selector: { type: "string" },
      layout: { type: "string" },
      spec: { type: "boolean" },
      agent: { type: "string" },
      mode: { type: "string" },
      mr: { type: "boolean" },
      "no-state": { type: "boolean" },
      rereview: { type: "boolean" },
      state: { type: "string" },
      partition: { type: "string", multiple: true },
      json: { type: "boolean" },
      ui: { type: "string" }
    }
  });
  if (positionals.length > 1) throw new Error(USAGE4);
  if (values.ui !== void 0 && values.ui !== "yes" && values.ui !== "no") throw new Error(`--ui takes yes or no; ${USAGE4}`);
  const mode = values.mode ?? "review";
  if (!isMode(mode)) throw new Error(`unknown mode ${mode}; ${USAGE4}`);
  const root = gitToplevel(process.cwd());
  if (root === void 0) throw new Error("not inside a git repository");
  const paths = toRootPaths(root, process.cwd(), split.paths ?? []);
  const report = buildReport(root, {
    base: positionals[0],
    selector: values.selector,
    layout: values.layout,
    layoutEnv: process.env[LAYOUT_ENV],
    spec: values.spec === true,
    agent: values.agent,
    mode,
    mergeRequest: values.mr === true,
    noState: values["no-state"] === true,
    rereview: values.rereview === true,
    statePath: values.state,
    paths,
    partitions: values.partition?.map(parseGroupSpec),
    ui: values.ui
  });
  process.stdout.write(`${values.json ? JSON.stringify(report) : formatReport(report)}
`);
  return 0;
};

// src/review/cost.ts
var ROLES = ["pass", "runner", "finder", "judge", "deepener", "outcome", "poster", "other"];
var ROLE_PATTERNS = [
  ["pass", /^cycle pass\b/i],
  ["runner", /^review\b/i],
  ["finder", /^finder\b/i],
  ["deepener", /^deepen/i],
  ["outcome", /^outcome\b/i],
  ["judge", /^(?:judge|verifier)\b/i],
  ["poster", /^post\b/i]
];
var emptyUsage = () => ({ input: 0, write5m: 0, write1h: 0, read: 0, output: 0 });
var addUsage = (into, from) => {
  into.input += from.input;
  into.write5m += from.write5m;
  into.write1h += from.write1h;
  into.read += from.read;
  into.output += from.output;
};
var dollarsOf = (usage2, price) => {
  if (price === void 0) return 0;
  const input = usage2.input + usage2.write5m * CACHE_MULTIPLIERS.write5m + usage2.write1h * CACHE_MULTIPLIERS.write1h + usage2.read * CACHE_MULTIPLIERS.read;
  return (input * price.input + usage2.output * price.output) / 1e6;
};
var cacheHit = (usage2) => {
  const total = usage2.input + usage2.write5m + usage2.write1h + usage2.read;
  return total === 0 ? 0 : usage2.read / total;
};
var toUsage = (raw) => {
  const created = raw.cache_creation_input_tokens ?? 0;
  const write5m = raw.cache_creation?.ephemeral_5m_input_tokens;
  const write1h = raw.cache_creation?.ephemeral_1h_input_tokens;
  const split = write5m !== void 0 || write1h !== void 0;
  return {
    input: raw.input_tokens ?? 0,
    write5m: split ? write5m ?? 0 : created,
    write1h: split ? write1h ?? 0 : 0,
    read: raw.cache_read_input_tokens ?? 0,
    output: raw.output_tokens ?? 0
  };
};
var parseEntry = (line) => {
  if (line.trim() === "") return void 0;
  try {
    return JSON.parse(line);
  } catch {
    return void 0;
  }
};
var messageIds = (text6) => {
  const ids = /* @__PURE__ */ new Set();
  for (const line of text6.split("\n")) {
    const id = parseEntry(line)?.message?.id;
    if (id !== void 0) ids.add(id);
  }
  return ids;
};
var readTranscript = (text6, inherited = /* @__PURE__ */ new Set()) => {
  const usageByMessageId = /* @__PURE__ */ new Map();
  let model = "";
  let firstTimestamp = "";
  let startedAt = "";
  for (const line of text6.split("\n")) {
    const entry = parseEntry(line);
    if (entry === void 0) continue;
    if (firstTimestamp === "" && typeof entry.timestamp === "string") firstTimestamp = entry.timestamp;
    const message = entry.message;
    if (message?.usage === void 0 || message.id !== void 0 && inherited.has(message.id)) continue;
    if (startedAt === "" && typeof entry.timestamp === "string") startedAt = entry.timestamp;
    if (typeof message.model === "string" && !message.model.startsWith("<")) model = message.model;
    usageByMessageId.set(message.id ?? entry.uuid ?? String(usageByMessageId.size), toUsage(message.usage));
  }
  const usage2 = emptyUsage();
  for (const each of usageByMessageId.values()) addUsage(usage2, each);
  return { model, turns: usageByMessageId.size, startedAt: inherited.size === 0 || startedAt === "" ? firstTimestamp : startedAt, usage: usage2 };
};
var roleOf2 = (description) => ROLE_PATTERNS.find(([, pattern]) => pattern.test(description))?.[0] ?? "other";
var mrOf = (description) => /(?:!|\bMR\s*#?)(\d+)/i.exec(description)?.[1];
var mrOfArgs = (args) => mrOf(args) ?? /\/(?:merge_requests|pull)\/(\d+)/.exec(args)?.[1];
var REVIEW_SKILL = /^(?:[\w-]+:)?(jig-review(?:-cycle)?)$/;
var REVIEW_COMMAND = /<command-name>\/(?:[\w-]+:)?(jig-review(?:-cycle)?)<\/command-name>(?:\s*<command-args>([\s\S]*?)<\/command-args>)?/;
var invocationOf = (entry) => {
  const content = entry.message?.content;
  if (typeof content === "string") {
    const command = REVIEW_COMMAND.exec(content);
    return command?.[1] === void 0 ? void 0 : { skill: command[1], args: command[2] ?? "" };
  }
  if (!Array.isArray(content)) return void 0;
  for (const block of content) {
    const skill = block.type === "tool_use" && block.name === "Skill" && typeof block.input?.skill === "string" ? REVIEW_SKILL.exec(block.input.skill)?.[1] : void 0;
    if (skill !== void 0) return { skill, args: typeof block.input?.args === "string" ? block.input.args : "" };
  }
  return void 0;
};
var isHumanPrompt = (entry) => entry.type === "user" && entry.origin?.kind === "human";
var mostSpawnedMr = (agents, run3) => {
  const counts = /* @__PURE__ */ new Map();
  for (const agent of agents) {
    if (agent.mr !== void 0 && agent.startedAt >= run3.startedAt && agent.startedAt <= run3.endedAt) counts.set(agent.mr, (counts.get(agent.mr) ?? 0) + 1);
  }
  return [...counts].sort((left, right) => right[1] - left[1])[0]?.[0];
};
var readSessionRuns = (text6, session, prices, subagents) => {
  const runs = [];
  let current;
  for (const line of text6.split("\n")) {
    const entry = parseEntry(line);
    if (entry === void 0) continue;
    const invocation = invocationOf(entry);
    if (invocation !== void 0) {
      current = { ...invocation, startedAt: entry.timestamp ?? "", endedAt: entry.timestamp ?? "", model: "", usage: /* @__PURE__ */ new Map() };
      runs.push(current);
    } else if (isHumanPrompt(entry)) {
      current = void 0;
    }
    const message = entry.message;
    if (current === void 0 || message?.usage === void 0) continue;
    if (typeof message.model === "string" && !message.model.startsWith("<")) current.model = message.model;
    current.usage.set(message.id ?? entry.uuid ?? String(current.usage.size), toUsage(message.usage));
    if (entry.timestamp !== void 0) current.endedAt = entry.timestamp;
  }
  return runs.filter((run3) => run3.model !== "").map((run3, index) => {
    const usage2 = emptyUsage();
    for (const each of run3.usage.values()) addUsage(usage2, each);
    const isRunner = run3.skill === "jig-review";
    return {
      id: `${session}#${index + 1}`,
      description: `${run3.skill} in the session`,
      role: isRunner ? "runner" : "other",
      mr: isRunner ? mrOfArgs(run3.args) ?? mostSpawnedMr(subagents, run3) : void 0,
      model: run3.model,
      turns: run3.usage.size,
      startedAt: run3.startedAt,
      usage: usage2,
      dollars: dollarsOf(usage2, priceOf(run3.model, prices))
    };
  });
};
var claudeProjectsDir = (env = process.env) => join45(env["CLAUDE_CONFIG_DIR"] ?? join45(homedir5(), ".claude"), "projects");
var projectSlug = (dir2) => dir2.replace(/[^a-zA-Z0-9]/g, "-");
var TRANSCRIPTS_ONLY = "jig review cost reads Claude Code transcripts only";
var resolveSessionDir = (given, projectDir, projectsDir) => {
  if (given !== void 0 && existsSync29(join45(given, "subagents"))) return given;
  if (given !== void 0) {
    const found = existsSync29(projectsDir) ? readdirSync17(projectsDir).map((slug2) => join45(projectsDir, slug2, given)).find((dir2) => existsSync29(dir2)) : void 0;
    if (found === void 0) throw new Error(`session ${given} not found under ${toSlash(projectsDir)}; ${TRANSCRIPTS_ONLY}`);
    return found;
  }
  const slugDir = join45(projectsDir, projectSlug(projectDir));
  if (!existsSync29(slugDir)) throw new Error(`no sessions for ${toSlash(projectDir)} under ${toSlash(projectsDir)}; ${TRANSCRIPTS_ONLY}`);
  const sessions = readdirSync17(slugDir).map((name) => join45(slugDir, name)).filter((dir2) => existsSync29(join45(dir2, "subagents"))).sort((left, right) => statSync14(right).mtimeMs - statSync14(left).mtimeMs);
  if (sessions[0] === void 0) throw new Error(`no session with subagents under ${toSlash(slugDir)}; ${TRANSCRIPTS_ONLY}`);
  return sessions[0];
};
var readAgents = (sessionDir2, prices) => {
  const subagents = join45(sessionDir2, "subagents");
  const sessionTranscript = `${sessionDir2}.jsonl`;
  const sessionIds = existsSync29(sessionTranscript) ? messageIds(readFileSync41(sessionTranscript, "utf8")) : /* @__PURE__ */ new Set();
  const read2 = readdirSync17(subagents).filter((name) => name.endsWith(".jsonl")).map((name) => {
    const metaPath = join45(subagents, name.replace(/\.jsonl$/, ".meta.json"));
    const meta = existsSync29(metaPath) ? JSON.parse(readFileSync41(metaPath, "utf8")) : {};
    return { id: name.replace(/^agent-/, "").replace(/\.jsonl$/, ""), meta, text: readFileSync41(join45(subagents, name), "utf8") };
  });
  const idsByAgent = new Map(read2.map((agent) => [agent.id, messageIds(agent.text)]));
  return read2.map(({ id, meta, text: text6 }) => {
    const description = meta.description ?? "";
    const transcript = readTranscript(text6, (meta.parentAgentId === void 0 ? void 0 : idsByAgent.get(meta.parentAgentId)) ?? sessionIds);
    return {
      id,
      description,
      role: roleOf2(description),
      mr: mrOf(description),
      parent: meta.parentAgentId,
      ...transcript,
      dollars: dollarsOf(transcript.usage, priceOf(transcript.model, prices))
    };
  });
};
var runnerAncestor = (agent, byId) => {
  const seen = /* @__PURE__ */ new Set([agent.id]);
  for (let parent = byId.get(agent.parent ?? ""); parent !== void 0 && !seen.has(parent.id); parent = byId.get(parent.parent ?? "")) {
    if (parent.role === "runner") return parent;
    seen.add(parent.id);
  }
  return void 0;
};
var groupByLatestRunner = (agents) => {
  const sorted2 = [...agents].sort((left, right) => left.startedAt.localeCompare(right.startedAt));
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const groups = /* @__PURE__ */ new Map();
  const latestRunner = /* @__PURE__ */ new Map();
  for (const agent of sorted2) {
    const owner = runnerAncestor(agent, byId);
    const mr = owner?.mr ?? agent.mr;
    if (mr === void 0) continue;
    if (owner === void 0 && agent.role === "runner") latestRunner.set(mr, agent.id);
    const runner = owner?.id ?? latestRunner.get(mr);
    const key = `${mr}:${runner ?? ""}`;
    const group = groups.get(key) ?? { mr, runner, agents: [], dollars: 0, byRole: {}, rerun: void 0, diff: void 0, threads: void 0 };
    group.agents.push(agent);
    group.dollars += agent.dollars;
    group.byRole[agent.role] = (group.byRole[agent.role] ?? 0) + agent.dollars;
    groups.set(key, group);
  }
  return [...groups.values()];
};
var readStates = (projectRoot) => {
  const dir2 = join45(projectRoot, ".jig", "runs", "review");
  if (!existsSync29(dir2)) return [];
  return readdirSync17(dir2).filter((name) => /^[0-9a-f]+\.json$/.test(name)).flatMap((name) => {
    try {
      return [JSON.parse(readFileSync41(join45(dir2, name), "utf8"))];
    } catch {
      return [];
    }
  });
};
var diffSize = (projectRoot, base, head) => {
  const result = git(["diff", "--numstat", "-M", "-z", `${base}...${head}`], projectRoot);
  if (!result.ok) return void 0;
  const size2 = { code: 0, tests: 0, docs: 0 };
  for (const stat of parseNumstat(result.stdout)) {
    const kind = exclusionOf(stat.path);
    const lines2 = stat.added + stat.deleted;
    if (kind === "lockfile") continue;
    if (kind === "markdown") size2.docs += lines2;
    else if (kind === void 0) size2.code += lines2;
    else size2.tests += lines2;
  }
  return size2;
};
var attachStates = (groups, projectRoot) => {
  const states = readStates(projectRoot);
  for (const group of groups) {
    const state = states.find((candidate) => candidate.target === group.mr);
    if (state === void 0) continue;
    group.rerun = (state.runs ?? 1) > 1;
    group.threads = (state.findings ?? []).filter((finding) => finding.discussion_id !== void 0).length;
    if (state.base_sha !== void 0 && state.last_reviewed_sha !== void 0) group.diff = diffSize(projectRoot, state.base_sha, state.last_reviewed_sha);
  }
};
var money2 = (value) => `$${value.toFixed(2)}`;
var totalLines = (diff) => diff.code + diff.tests + diff.docs;
var perThousandLines = (dollars, diff) => {
  const lines2 = diff === void 0 ? 0 : totalLines(diff);
  return lines2 === 0 ? void 0 : dollars * 1e3 / lines2;
};
var roleCell = (byRole) => ROLES.filter((role) => (byRole[role] ?? 0) > 0).map((role) => `${role} ${money2(byRole[role] ?? 0)}`).join(" \xB7 ");
var formatSession = (session, agents, groups) => {
  const total = agents.reduce((sum, agent) => sum + agent.dollars, 0);
  const usage2 = emptyUsage();
  agents.forEach((agent) => addUsage(usage2, agent.usage));
  const byRole = {};
  for (const agent of agents) byRole[agent.role] = (byRole[agent.role] ?? 0) + agent.dollars;
  const lines2 = [
    `session: ${session} \xB7 agents: ${agents.length} \xB7 total ${money2(total)} (estimate) \xB7 cache hit ${(cacheHit(usage2) * 100).toFixed(0)}%`,
    `by role: ${roleCell(byRole)}`,
    ""
  ];
  for (const group of groups) {
    const per1k = perThousandLines(group.dollars, group.diff);
    const diff = group.diff === void 0 ? "?" : `${group.diff.code}/${group.diff.tests}/${group.diff.docs}`;
    const perThread = group.threads === void 0 || group.threads === 0 || group.rerun === true ? "-" : money2(group.dollars / group.threads);
    lines2.push(`!${group.mr}${group.rerun === true ? " (re-review)" : ""}: ${money2(group.dollars)} \xB7 ${roleCell(group.byRole)}`);
    lines2.push(`  diff code/tests/docs ${diff} \xB7 $/1k lines ${per1k === void 0 ? "-" : money2(per1k)} \xB7 threads ${group.threads ?? "?"} \xB7 $/thread ${perThread}`);
  }
  const unassigned = agents.filter((agent) => agent.mr === void 0);
  if (unassigned.length > 0) lines2.push(`no merge request in the description: ${unassigned.map((agent) => `${agent.description || agent.id} ${money2(agent.dollars)}`).join(", ")}`);
  lines2.push("", "prices are estimates: per 1M tokens from ~/.jig/config.jsonc `prices`, else built-in list prices; cache write 5m \xD71.25, 1h \xD72, cache read \xD70.1");
  return lines2.join("\n");
};
var costLogPath = (env = process.env) => env["JIG_COST_LOG"] ?? join45(homedir5(), ".jig", "review-cost.jsonl");
var readLog = (path2) => existsSync29(path2) ? readFileSync41(path2, "utf8").split("\n").filter((line) => line.trim() !== "").map((line) => JSON.parse(line)) : [];
var toRecords = (session, project, groups) => groups.filter((group) => group.runner !== void 0).map((group) => {
  const usage2 = emptyUsage();
  group.agents.forEach((agent) => addUsage(usage2, agent.usage));
  return {
    date: group.agents[0]?.startedAt.slice(0, 10) ?? "",
    project,
    session,
    mr: group.mr,
    runner: group.runner ?? "",
    rerun: group.rerun ?? null,
    lines: group.diff ?? null,
    threads: group.threads ?? null,
    dollars: Number(group.dollars.toFixed(4)),
    byRole: Object.fromEntries(Object.entries(group.byRole).map(([role, value]) => [role, Number(value.toFixed(4))])),
    cacheHit: Number(cacheHit(usage2).toFixed(3))
  };
});
var recordRuns = (path2, records) => {
  const known = new Set(readLog(path2).map((record2) => record2.runner));
  const fresh = records.filter((record2) => !known.has(record2.runner));
  if (fresh.length === 0) return 0;
  mkdirSync19(dirname18(path2), { recursive: true });
  appendFileSync5(path2, fresh.map((record2) => `${JSON.stringify(record2)}
`).join(""));
  return fresh.length;
};
var isoWeek = (date) => {
  const day = /* @__PURE__ */ new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 3 - (day.getUTCDay() + 6) % 7);
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((day.getTime() - yearStart) / 864e5 + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
};
var formatReport2 = (records, by) => {
  const rows2 = /* @__PURE__ */ new Map();
  for (const record2 of records) {
    const key = by === "project" ? record2.project : `${record2.project} ${isoWeek(record2.date)}`;
    const row = rows2.get(key) ?? { runs: 0, reruns: 0, dollars: 0, lines: 0, threads: 0, firstDollars: 0 };
    row.runs++;
    if (record2.rerun === true) row.reruns++;
    row.dollars += record2.dollars;
    row.lines += record2.lines === null ? 0 : totalLines(record2.lines);
    if (record2.rerun !== true) {
      row.threads += record2.threads ?? 0;
      row.firstDollars += record2.dollars;
    }
    rows2.set(key, row);
  }
  if (rows2.size === 0) return `no runs recorded in ${toSlash(costLogPath())}: run jig review cost --record after a review`;
  return [...rows2.entries()].sort(([left], [right]) => left.localeCompare(right)).map(
    ([key, row]) => `${key}: runs ${row.runs} (re-reviews ${row.reruns}) \xB7 ${money2(row.dollars)} \xB7 $/1k lines ${row.lines === 0 ? "-" : money2(row.dollars * 1e3 / row.lines)} \xB7 $/thread (first runs) ${row.threads === 0 ? "-" : money2(row.firstDollars / row.threads)}`
  ).join("\n");
};
var projectName = (root) => {
  const remote = git(["remote", "get-url", "origin"], root);
  const url = remote.ok ? remote.stdout.trim() : "";
  return url === "" ? basename7(root) : url.replace(/\.git$/, "").replace(/^.*[/:]([^/:]+\/[^/:]+)$/, "$1");
};
var USAGE5 = "usage: jig review cost [<session id or dir>] [--project <dir>] [--record] [--json] | jig review cost --report [--by project|week]";
var runReviewCost = (args) => {
  const { values, positionals } = parseArgs4({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      project: { type: "string" },
      record: { type: "boolean" },
      report: { type: "boolean" },
      by: { type: "string" },
      json: { type: "boolean" }
    }
  });
  if (values.report === true) {
    const by = values.by ?? "project";
    if (by !== "project" && by !== "week") throw new Error(`--by expects project or week, got ${by}`);
    process.stdout.write(`${formatReport2(readLog(costLogPath()), by)}
`);
    return 0;
  }
  if (positionals.length > 1) throw new Error(USAGE5);
  const cwd = values.project ?? process.cwd();
  const projectRoot = listWorktrees(cwd)[0]?.path ?? cwd;
  const loaded = loadUserConfig();
  if (loaded.error !== void 0) throw new Error(`${loaded.label}: ${loaded.error}`);
  const prices = { ...DEFAULT_PRICES, ...loaded.config.prices };
  const sessionDir2 = resolveSessionDir(positionals[0], projectRoot, claudeProjectsDir());
  const session = basename7(sessionDir2);
  const subagents = readAgents(sessionDir2, prices);
  const transcript = `${sessionDir2}.jsonl`;
  const agents = [...existsSync29(transcript) ? readSessionRuns(readFileSync41(transcript, "utf8"), session, prices, subagents) : [], ...subagents];
  const groups = groupByLatestRunner(agents);
  attachStates(groups, projectRoot);
  if (values.json === true) {
    process.stdout.write(`${JSON.stringify({ session, agents, groups: groups.map(({ agents: members, ...group }) => ({ ...group, agents: members.map((agent) => agent.id) })) }, null, 2)}
`);
  } else {
    process.stdout.write(`${formatSession(session, agents, groups)}
`);
  }
  if (values.record === true) {
    const path2 = costLogPath();
    const added = recordRuns(path2, toRecords(session, projectName(projectRoot), groups));
    process.stdout.write(`recorded: ${added} new run${added === 1 ? "" : "s"} in ${toSlash(path2)}
`);
  }
  return 0;
};

// src/correct/inputs.ts
var DAY_MS3 = 24 * 60 * 60 * 1e3;
var DEFAULT_DAYS2 = 14;
var MAX_MESSAGE = 600;
var MAX_MESSAGES = 300;
var REWORK = /^(Revert "|fixup!|squash!|amend!)|\b(revert|undo|roll ?back)\b/i;
var USAGE6 = "usage: jig correct inputs [--days <positive integer>]";
var isRecord2 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var textOf2 = (content) => {
  if (typeof content === "string") return content;
  if (!Array.isArray(content) || content.some((part) => isRecord2(part) && part["type"] === "tool_result")) return void 0;
  const parts = content.filter((part) => isRecord2(part) && part["type"] === "text").map((part) => String(part["text"]));
  return parts.length === 0 ? void 0 : parts.join("\n");
};
var cleaned = (text6) => text6.replace(/<pasted_content[\s\S]*?<\/pasted_content>/g, "[pasted text]").replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
var followUp = (record2) => {
  const position = record2["turnPosition"];
  return !isRecord2(position) || typeof position["promptIndex"] !== "number" || position["promptIndex"] > 1;
};
var userMessagesIn = (transcript, since) => transcript.split("\n").flatMap((line) => {
  if (!line.includes('"type":"user"')) return [];
  let record2;
  try {
    record2 = JSON.parse(line);
  } catch {
    return [];
  }
  if (!isRecord2(record2) || record2["type"] !== "user" || record2["isMeta"] === true || record2["isSidechain"] === true) return [];
  const origin = record2["origin"];
  if (isRecord2(origin) && origin["kind"] !== "human") return [];
  const ts2 = String(record2["timestamp"] ?? "");
  if (!(Date.parse(ts2) >= since) || !followUp(record2)) return [];
  const raw = textOf2(isRecord2(record2["message"]) ? record2["message"]["content"] : void 0);
  if (raw === void 0 || raw.trimStart().startsWith("<")) return [];
  const text6 = cleaned(raw);
  if (text6 === "") return [];
  return [{ session: String(record2["sessionId"] ?? ""), ts: ts2, text: text6.length > MAX_MESSAGE ? `${text6.slice(0, MAX_MESSAGE)}\u2026` : text6 }];
});
var hostMessages = (projectRoot, since) => {
  const projectsDir = claudeProjectsDir();
  if (!existsSync30(projectsDir)) return { messages: [], note: "no Claude Code transcripts on this machine; another host keeps none jig can read" };
  let checkouts;
  try {
    checkouts = listWorktrees(projectRoot).map((worktree) => worktree.path);
  } catch {
    checkouts = [projectRoot];
  }
  const files = checkouts.map((checkout) => join46(projectsDir, projectSlug(checkout))).filter((dir2) => existsSync30(dir2)).flatMap((dir2) => readdirSync18(dir2).filter((name) => name.endsWith(".jsonl")).map((name) => join46(dir2, name))).filter((file) => statSync15(file).mtimeMs >= since);
  const messages = files.flatMap((file) => userMessagesIn(readFileSync42(file, "utf8"), since)).sort((left, right) => left.ts.localeCompare(right.ts)).filter((message, index, all) => all.findIndex((other) => other.session === message.session && other.text === message.text) === index).slice(-MAX_MESSAGES);
  return { messages, note: `${files.length} Claude Code sessions of this repository and its worktrees` };
};
var reworkCommits = (projectRoot, days) => {
  const log = git(["log", `--since=${days} days ago`, "--format=%h %ad %s", "--date=short", "--all"], projectRoot);
  return log.ok ? log.stdout.split("\n").filter((line) => REWORK.test(line.split(" ").slice(2).join(" "))) : [];
};
var runCorrect = (args) => {
  const [step, ...rest] = args;
  if (step !== "inputs") throw new Error(USAGE6);
  const { values } = parseArgs5({ args: rest, options: { days: { type: "string" } }, strict: true });
  const days = values.days === void 0 ? DEFAULT_DAYS2 : Number(values.days);
  if (!Number.isInteger(days) || days <= 0) throw new Error(USAGE6);
  const projectRoot = resolveProjectRoot(process.cwd());
  const since = Date.now() - days * DAY_MS3;
  const commits = reworkCommits(projectRoot, days);
  const host = hostMessages(projectRoot, since);
  const date = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const dir2 = join46(ensureJigDir(projectRoot).runs, "correct", date);
  mkdirSync20(dir2, { recursive: true });
  const path2 = join46(dir2, "inputs.md");
  writeFileSync15(
    path2,
    [
      `# Correction inputs, last ${days} days`,
      "",
      "## Reverts and fixups",
      "",
      ...commits.length > 0 ? commits.map((line) => `- ${line}`) : ["none"],
      "",
      `## The user's follow-up messages (${host.note})`,
      "",
      ...host.messages.length > 0 ? host.messages.map((message) => `- ${message.ts.slice(0, 16)} ${message.session.slice(0, 8)}: ${message.text.replace(/\s*\n\s*/g, " / ")}`) : ["none"],
      ""
    ].join("\n")
  );
  process.stdout.write(`${toSlash(path2)}
${commits.length} rework commits, ${host.messages.length} user messages
`);
  return 0;
};

// src/architecture/context.ts
var FILE_TOKEN = "{file}";
var TIMEOUT_MS = 3e4;
var NO_TOOL = "no architecture tool configured (architecture.context in .jig/config.jsonc): place each file by the layers and imports of its neighbours, and say in the report that no tool was asked";
var fileContext = async (projectRoot, template, file) => {
  const [command = "", ...args] = expandToken(splitCommand(template), FILE_TOKEN, [toSlash(file)]);
  const result = await run([...resolveBin(projectRoot, [], command) ?? [command], ...args], { cwd: projectRoot, timeoutMs: TIMEOUT_MS });
  if (result.timedOut) return `failed: timeout after ${TIMEOUT_MS} ms`;
  if (result.error !== void 0) return `failed: ${result.error}`;
  const output = (result.stdout || result.stderr).trim();
  return result.code === 0 ? output || "(no output)" : `failed: exit ${result.code}${output === "" ? "" : `: ${output}`}`;
};
var runArchitecture = async (args) => {
  const [sub, ...files] = args;
  if (sub !== "context" || files.length === 0) {
    process.stderr.write("jig: usage: jig architecture context <file>...\n");
    return 2;
  }
  const root = resolveProjectRoot(process.cwd());
  const template = loadConfig(root).architecture?.context;
  if (template === void 0) {
    process.stdout.write(`${NO_TOOL}
`);
    return 0;
  }
  for (const file of files) process.stdout.write(`## ${toSlash(file)}
${await fileContext(root, template, file)}

`);
  return 0;
};

// src/blueprint/check.ts
import { existsSync as existsSync31, readFileSync as readFileSync45, writeFileSync as writeFileSync18 } from "node:fs";
import { dirname as dirname19, join as join49, relative as relative10, resolve as resolve22 } from "node:path";
import { parseArgs as parseArgs6 } from "node:util";

// src/review/factory-worktree.ts
import { readFileSync as readFileSync43, realpathSync as realpathSync5, writeFileSync as writeFileSync16 } from "node:fs";
import { join as join47 } from "node:path";
var gitDir = (root, ...args) => {
  const result = git(["rev-parse", ...args], root);
  if (!result.ok) throw new Error("cannot identify the factory worktree");
  return realpathSync5(result.stdout.trim());
};
var liteMarker = (root) => join47(gitDir(root, "--absolute-git-dir"), "jig-factory-lite");
var liteWorktreeCoordinator = (root) => {
  try {
    return readFileSync43(liteMarker(root), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return void 0;
    throw error;
  }
};
var bindLiteWorktree = (root, coordinator) => {
  if (gitDir(root, "--absolute-git-dir") === gitDir(root, "--path-format=absolute", "--git-common-dir")) {
    throw new Error("bind Lite in the linked candidate worktree, not the source checkout");
  }
  try {
    writeFileSync16(liteMarker(root), coordinator, { flag: "wx", mode: 384 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    if (liteWorktreeCoordinator(root) !== coordinator) throw new Error("Lite worktree belongs to another coordinator");
  }
};

// src/review/berth-selection.ts
import { execFileSync as execFileSync2 } from "node:child_process";
import { createPublicKey } from "node:crypto";

// src/review/handoff.ts
import { createHash as createHash10, randomBytes as randomBytes3, verify } from "node:crypto";
import { linkSync as linkSync2, lstatSync as lstatSync5, mkdirSync as mkdirSync21, readFileSync as readFileSync44, readdirSync as readdirSync19, unlinkSync as unlinkSync2, writeFileSync as writeFileSync17 } from "node:fs";
import { isAbsolute as isAbsolute11, join as join48 } from "node:path";
var STAGE = "pre-review";
var DIR = "jig-review-handoff";
var ID = /^[a-f0-9]{64}$/;
var SHA = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
var RUN = /^[A-Za-z0-9][A-Za-z0-9._/#:-]{0,199}$/;
var validReviewerId = (id) => typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id);
var MAX_RECORD = 256 * 1024;
var CLAIM_MS = 30 * 60 * 1e3;
var errorCode = (error) => error.code;
var read = (path2) => {
  try {
    const info = lstatSync5(path2);
    if (!info.isFile() || info.size > MAX_RECORD) throw new Error("invalid review handoff record");
    return JSON.parse(readFileSync44(path2, "utf8"));
  } catch (error) {
    if (errorCode(error) === "ENOENT") return void 0;
    throw error;
  }
};
var putOnce = (path2, value) => {
  const contents = JSON.stringify(value);
  if (Buffer.byteLength(contents) > MAX_RECORD) throw new Error("review handoff record is too large");
  const temporary = `${path2}.${randomBytes3(12).toString("hex")}.tmp`;
  writeFileSync17(temporary, contents, { flag: "wx", mode: 384 });
  try {
    linkSync2(temporary, path2);
    return true;
  } catch (error) {
    if (errorCode(error) === "EEXIST") return false;
    throw error;
  } finally {
    unlinkSync2(temporary);
  }
};
var requestId = (run3, reviewerId, base, head) => createHash10("sha256").update(JSON.stringify([run3, STAGE, reviewerId, base, head])).digest("hex");
var reviewPayload = (id, reviewerId, claim, report) => Buffer.from(JSON.stringify(["jig/factory/external-review/v1", id, reviewerId, claim, report]), "utf8");
var ReviewHandoff = class {
  constructor(root, pluginRoot, reviewerId, reviewerKey, now = Date.now) {
    this.root = root;
    this.reviewerId = reviewerId;
    this.reviewerKey = reviewerKey;
    this.now = now;
    if (!validReviewerId(reviewerId)) throw new Error("invalid reviewer identity");
    if (reviewerKey.type !== "public" || reviewerKey.asymmetricKeyType !== "ed25519") {
      throw new Error("an Ed25519 public key for the reviewer is required");
    }
    const admin = git(["rev-parse", "--absolute-git-dir"], root);
    const path2 = admin.stdout.trimEnd();
    if (!admin.ok || !isAbsolute11(path2)) throw new Error("cannot find the Git worktree metadata directory");
    this.#directory = join48(path2, DIR);
    this.#schema = reportSchemaFile(pluginRoot, "review-runner");
  }
  root;
  reviewerId;
  reviewerKey;
  now;
  #directory;
  #schema;
  #directoryReady(create) {
    if (create) {
      try {
        mkdirSync21(this.#directory, { mode: 448 });
      } catch (error) {
        if (errorCode(error) !== "EEXIST") throw error;
      }
    }
    try {
      if (!lstatSync5(this.#directory).isDirectory()) throw new Error("review queue must not be a symlink");
    } catch (error) {
      if (errorCode(error) === "ENOENT" && !create) return false;
      throw error;
    }
    return true;
  }
  #path(id, record2) {
    if (!ID.test(id)) throw new Error("invalid review request id");
    return join48(this.#directory, `${id}.${record2}.json`);
  }
  #rev(ref) {
    const result = git(["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`], this.root);
    const value = result.stdout.trim();
    if (!result.ok || !SHA.test(value)) throw new Error(`cannot resolve review commit ${ref}`);
    return value;
  }
  #clean() {
    const status = git(["status", "--porcelain=v1", "--untracked-files=all"], this.root);
    if (!status.ok) throw new Error("cannot verify review candidate worktree");
    return status.stdout.trim() === "";
  }
  #readRequest(id) {
    if (!this.#directoryReady(false)) throw new Error("unknown review request");
    const req = read(this.#path(id, "request"));
    if (req === void 0) throw new Error("unknown review request");
    if (req.id !== id || !RUN.test(req.run) || !validReviewerId(req.reviewerId) || req.stage !== STAGE || !SHA.test(req.base) || !SHA.test(req.head) || requestId(req.run, req.reviewerId, req.base, req.head) !== id || !Number.isSafeInteger(req.createdAt)) {
      throw new Error("invalid review request record");
    }
    return req;
  }
  request(run3, baseRef) {
    if (!RUN.test(run3)) throw new Error("invalid factory run id");
    if (!this.#clean()) throw new Error("commit the candidate before requesting review");
    const head = this.#rev("HEAD");
    const target = this.#rev(baseRef);
    const fork = git(["merge-base", target, head], this.root);
    const base = fork.stdout.trim();
    if (!fork.ok || !SHA.test(base) || head === base) throw new Error("no committed candidate diff to review");
    const id = requestId(run3, this.reviewerId, base, head);
    this.#directoryReady(true);
    putOnce(this.#path(id, "request"), { id, run: run3, reviewerId: this.reviewerId, stage: STAGE, base, head, createdAt: this.now() });
    return this.#readRequest(id);
  }
  #validateReport(report) {
    const problems = new SchemaChecker().violations(this.#schema, report);
    if (problems.length) throw new Error(`invalid pre-review report: ${problems.join("; ")}`);
    const spec2 = report;
    if (spec2.status === "done" && (spec2.verdict !== "clean" && spec2.verdict !== "act-on" || spec2.verdict === "act-on" && !spec2.actOn?.length || !spec2.evidence.length)) {
      throw new Error("completed review needs verdict, evidence, and Act on findings for act-on");
    }
    if (spec2.status === "done" && spec2.verdict === "clean" && spec2.notChecked.length) {
      throw new Error("clean pre-review cannot omit checks within its assigned review scope");
    }
  }
  #checkSignature(id, claim, response) {
    if (claim === void 0 || !ID.test(claim.token) || typeof response.signature !== "string" || !/^[A-Za-z0-9_-]{86}$/.test(response.signature) || !verify(null, reviewPayload(id, this.reviewerId, claim.token, response.report), this.reviewerKey, Buffer.from(response.signature, "base64url"))) {
      throw new Error("invalid review signature");
    }
  }
  status(id, expectedRun) {
    const req = this.#readRequest(id);
    if (req.reviewerId !== this.reviewerId) throw new Error("review request belongs to a different reviewer");
    if (expectedRun !== void 0 && req.run !== expectedRun) throw new Error("review request belongs to a different coordinator");
    if (this.#rev("HEAD") !== req.head || !this.#clean()) return { ...req, state: "stale" };
    const claim = read(this.#path(id, "claim"));
    const result = read(this.#path(id, "response"));
    if (result !== void 0) {
      this.#checkSignature(id, claim, result);
      this.#validateReport(result.report);
      return { ...req, state: "completed", report: result.report };
    }
    if (claim === void 0) return { ...req, state: "pending" };
    if (!Number.isSafeInteger(claim.expiresAt) || claim.expiresAt <= this.now()) return { ...req, state: "blocked" };
    return { ...req, state: "running", expiresAt: claim.expiresAt };
  }
  list(expectedRun) {
    if (!this.#directoryReady(false)) return [];
    return readdirSync19(this.#directory).filter((name) => /^[a-f0-9]{64}\.request\.json$/.test(name)).map((name) => name.slice(0, 64)).filter((id) => {
      const req = this.#readRequest(id);
      return req.reviewerId === this.reviewerId && (expectedRun === void 0 || req.run === expectedRun);
    }).map((id) => this.status(id, expectedRun));
  }
  claim(id, expectedRun) {
    const state = this.status(id, expectedRun);
    if (state.state !== "pending") throw new Error(`review request already claimed or unavailable: ${state.state}`);
    const claim = { token: randomBytes3(32).toString("hex"), expiresAt: this.now() + CLAIM_MS };
    if (!putOnce(this.#path(id, "claim"), claim)) throw new Error("review request already claimed");
    return claim;
  }
  complete(id, token, report, signature, expectedRun) {
    const state = this.status(id, expectedRun);
    if (state.state !== "running") throw new Error(`cannot complete a ${state.state} review`);
    const claim = read(this.#path(id, "claim"));
    if (claim?.token !== token || !ID.test(token)) throw new Error("invalid review claim");
    const response = { report, signature };
    this.#checkSignature(id, claim, response);
    this.#validateReport(report);
    if (!putOnce(this.#path(id, "response"), response)) throw new Error("review result already exists");
    return report;
  }
};

// src/review/berth-selection.ts
var parseBerthReviewRoute = (value) => {
  if (!isObject(value) || value.stage !== "pre_review" || value.executor !== "cli" && value.executor !== "dot" && value.executor !== "external" || value.profile !== "full" && value.profile !== "lite") throw new Error("invalid factory review route from Berth");
  const { executor, profile, publicKey, reviewerName } = value;
  if (executor === "cli") return { executor, profile };
  const reviewerId = executor === "dot" ? "dot" : value.reviewerId;
  if (reviewerId !== null && !validReviewerId(reviewerId) || publicKey !== null && (typeof publicKey !== "string" || !validReviewerId(reviewerId)) || reviewerName != null && typeof reviewerName !== "string") throw new Error("invalid external reviewer from Berth");
  return {
    executor: "external",
    profile,
    ...validReviewerId(reviewerId) ? { reviewerId } : {},
    ...typeof reviewerName === "string" ? { reviewerName } : {},
    ...typeof publicKey === "string" ? { publicKey } : {}
  };
};
var readBerthReviewRoute = (root, project, coordinator) => {
  const args = [
    "factory-review-route",
    ...project ? ["--project", project] : [],
    ...coordinator ? ["--coordinator", coordinator] : []
  ];
  const json = execFileSync2("berth", args, { cwd: root, encoding: "utf8", windowsHide: true, timeout: 5e3 });
  return parseBerthReviewRoute(JSON.parse(json));
};
var pinnedBerthReviewRoute = (root, coordinator) => readBerthReviewRoute(root, void 0, coordinator);
var reviewPublicKey = (encoded) => createPublicKey({ key: Buffer.from(encoded, "base64"), format: "der", type: "spki" });

// src/review/external-proof.ts
var externalReviewProof = (root, head, request, berth, base) => {
  if (!berth && request === void 0) return { state: "not-needed" };
  const run3 = process.env["BERTH_AGENT_ID"];
  if (!run3) return { state: "blocked", reason: "Factory review requires the pinned Berth coordinator session" };
  try {
    const route2 = pinnedBerthReviewRoute(root, run3);
    if (route2.executor === "cli" && request === void 0) return { state: "not-needed", profile: route2.profile };
    if (route2.executor !== "external" || !route2.reviewerId || !route2.publicKey) return { state: "blocked", reason: "Berth has no connected external reviewer for this request" };
    if (!request) return { state: "blocked", reason: "External pre-review needs --external-review with a signed request id" };
    const state = new ReviewHandoff(root, resolvePluginRoot(), route2.reviewerId, reviewPublicKey(route2.publicKey)).status(request, run3);
    if (base !== void 0 && state.base !== base || state.head !== head) return { state: "blocked", reason: "External reviewer reviewed a different base or SHA" };
    if (state.state !== "completed") return { state: "blocked", reason: `External pre-review is ${state.state}` };
    const result = state.report;
    if (result.status !== "done" || result.verdict !== "clean") return { state: "blocked", reason: "External reviewer did not return a clean pre-review" };
    return { state: "clean", id: request, profile: route2.profile };
  } catch (error) {
    return { state: "blocked", reason: error instanceof Error ? error.message : String(error) };
  }
};

// src/blueprint/verification.ts
var rows = (value) => Array.isArray(value) ? value.filter(isObject) : [];
var text2 = (value) => typeof value === "string" && value.trim() !== "";
var verificationProblems = (plan, readiness, verified, head, examiner) => {
  if (!isObject(plan) || !isObject(readiness) || !isObject(verified)) return ["expected a plan, readiness and verification report"];
  if (readiness["status"] !== "done" || readiness["head"] !== head) return ["environment is not ready for this SHA"];
  if (verified["status"] !== "done" || verified["verdict"] !== "PASS" || verified["head"] !== head) {
    return ["verification did not pass on this SHA"];
  }
  if (!Array.isArray(plan["validation"]) || plan["validation"].length === 0) return ["plan has no acceptance scenarios"];
  const problems = [];
  const checks = rows(verified["items"]);
  const fixtures = rows(readiness["fixtures"]);
  if (checks.some((check2) => check2["result"] !== "passed") || rows(verified["items"]).length !== (Array.isArray(verified["items"]) ? verified["items"].length : 0)) {
    problems.push("verification includes a failed, unverified or malformed item");
  }
  const fixtureMatches = (requirement, check2) => {
    const { surface, profile } = requirement;
    if (surface === void 0) return true;
    const { fixtureId, target } = check2;
    return text2(profile) && text2(fixtureId) && text2(target) && check2["surface"] === surface && fixtures.filter((fixture) => fixture["id"] === fixtureId && fixture["profile"] === profile && fixture["surface"] === surface && fixture["target"] === target).length === 1;
  };
  if (examiner !== void 0) {
    const hidden = isObject(examiner) && examiner["status"] === "done" ? rows(examiner["scenarios"]) : [];
    if (hidden.length === 0) problems.push("examiner supplied no hidden scenarios");
    const hiddenIds = /* @__PURE__ */ new Set();
    for (const scenario of hidden) {
      const id = scenario["id"];
      if (!text2(id) || hiddenIds.has(id)) {
        problems.push("examiner has a missing or duplicate scenario id");
        continue;
      }
      hiddenIds.add(id);
      const matches = checks.filter((check3) => check3["item"] === id && check3["set"] === "hidden");
      const check2 = matches[0];
      if (matches.length !== 1 || check2?.["result"] !== "passed") {
        problems.push(id + ": requires exactly one passing hidden check");
      } else {
        const surface = scenario["surface"];
        const fallback = rows(plan["validation"]).filter((row) => row["surface"] === "real-dev");
        if (surface !== void 0 ? !fixtureMatches(scenario, check2) : fallback.length > 0 && !fallback.some((row) => fixtureMatches(row, check2))) {
          problems.push(id + ": no matching live fixture for the hidden check");
        }
      }
    }
  }
  const seen = /* @__PURE__ */ new Set();
  for (const required2 of rows(plan["validation"])) {
    const id = required2["id"];
    if (!text2(id) || seen.has(id)) {
      problems.push("plan has a missing or duplicate scenario id");
      continue;
    }
    seen.add(id);
    const matching = checks.filter((check3) => check3["item"] === id && check3["set"] === "visible");
    const check2 = matching[0];
    if (matching.length !== 1 || check2?.["result"] !== "passed") {
      problems.push(id + ": requires exactly one passing check");
      continue;
    }
    if (!fixtureMatches(required2, check2)) {
      problems.push(id + ": no matching " + String(required2["surface"]) + " fixture; a mock cannot substitute for a live check");
    }
  }
  if (seen.size === 0 || seen.size !== plan["validation"].length) problems.push("plan has invalid acceptance scenarios");
  return problems;
};

// src/blueprint/evidence.ts
var factoryEvidenceProblems = (reports, pluginRoot, head, liteBase) => {
  const { plan, second, readiness, verified } = reports;
  const lite = liteBase !== void 0;
  const checker = new SchemaChecker();
  const roles = [
    { role: lite ? "lite-planner" : "planner", report: plan },
    { role: lite ? "lite-reviewer" : "examiner", report: second },
    { role: "env-ready", report: readiness },
    { role: "verifier", report: verified }
  ];
  const shape = roles.flatMap(({ role, report }) => checker.violations(reportSchemaFile(pluginRoot, role), report).map((problem) => role + ": " + problem));
  if (shape.length > 0) return shape;
  if (lite) {
    if (!isObject(plan) || plan["status"] !== "done" || plan["profile"] !== "lite") return ["Lite requires an eligible plan"];
    if (!isObject(second) || second["status"] !== "done" || second["verdict"] !== "clean" || second["head"] !== head || second["base"] !== liteBase) {
      return ["Lite requires a clean independent review of this base and SHA"];
    }
    if (isObject(verified) && Array.isArray(verified["items"]) && verified["items"].some((item) => isObject(item) && item["set"] === "hidden")) {
      return ["Lite verification cannot contain hidden scenarios"];
    }
  }
  return verificationProblems(plan, readiness, verified, head, lite ? void 0 : second);
};

// src/blueprint/check.ts
var BLUEPRINT_SCHEMA = join49("schema", "blueprint.schema.json");
var FACTORY_BLUEPRINT = join49("blueprints", "factory.json");
var ROLE = /^jig:([\w-]+)$/;
var FIXED_INPUTS = /* @__PURE__ */ new Set(["ticket", "decisions", "answers", "worktree", "rules", "mr"]);
var DONE = "done";
var loadJson = (file) => {
  const parsed = JSON.parse(readFileSync45(file, "utf8"));
  if (!isObject(parsed)) throw new Error(`${file} is not a JSON object`);
  return parsed;
};
var branches = (schema, file) => {
  const own = [{ schema, file }];
  const ref = schema["$ref"];
  const viaRef = typeof ref === "string" && !ref.startsWith("#") ? branches(loadJson(join49(dirname19(file), ref)), join49(dirname19(file), ref)) : [];
  const viaAllOf = Array.isArray(schema["allOf"]) ? schema["allOf"].filter(isObject).flatMap((sub) => branches(sub, file)) : [];
  return [...own, ...viaRef, ...viaAllOf];
};
var valuesOf = (schema) => {
  if (Array.isArray(schema["enum"])) return schema["enum"].map(String);
  if ("const" in schema) return [String(schema["const"])];
  return void 0;
};
var fieldSchemas = (schemaFile, path2) => {
  let level = branches(loadJson(schemaFile), schemaFile);
  for (const segment of path2.split(".")) {
    level = level.flatMap(({ schema, file }) => {
      const sub = isObject(schema["properties"]) ? schema["properties"][segment] : void 0;
      return isObject(sub) ? branches(sub, file) : [];
    });
    if (level.length === 0) break;
  }
  return level;
};
var reportField = (schemaFile, path2) => {
  const level = fieldSchemas(schemaFile, path2);
  if (level.length === 0) return { found: false, values: void 0 };
  const lists = level.map(({ schema }) => valuesOf(schema)).filter((list2) => list2 !== void 0);
  const values = lists.reduce((kept, list2) => kept === void 0 ? list2 : kept.filter((value) => list2.includes(value)), void 0);
  return { found: true, values };
};
var at = (...parts) => parts.reduce((path2, part) => childPath(path2, part), "$");
var collectorFields = (collector, schemaFile, location2) => {
  const problems = [];
  const names = /* @__PURE__ */ new Set(["status", "questions", "summary", "decisions", "evidence", "notChecked", "head", "base"]);
  for (const key of ["field", "findings", "optional"]) {
    const name = collector[key];
    if (!name.trim() || name.includes(".") || names.has(name)) {
      problems.push(`${location2}.${key}: expected a distinct, non-reserved report key, got "${name}"`);
      continue;
    }
    names.add(name);
    const fields = fieldSchemas(schemaFile, name);
    if (fields.length === 0) {
      problems.push(`${location2}.${key}: unknown report field "${name}"`);
    } else if (key === "field") {
      const string = fields.some(({ schema }) => schema["type"] === "string" || Array.isArray(schema["enum"]) && schema["enum"].every((value) => typeof value === "string"));
      if (!string || fields.some(({ schema }) => "type" in schema && schema["type"] !== "string")) {
        problems.push(`${location2}.field: expected string "${name}" in the report`);
      }
    } else {
      const array = fields.some(({ schema }) => schema["type"] === "array");
      const strings = fields.some(({ schema, file }) => isObject(schema["items"]) && branches(schema["items"], file).some((item) => item.schema["type"] === "string"));
      if (!array || !strings) problems.push(`${location2}.${key}: expected an array of strings for "${name}"`);
    }
  }
  if (collector.same_revision) {
    for (const name of ["head", "base"]) {
      if (!fieldSchemas(schemaFile, name).some(({ schema }) => schema["type"] === "string")) {
        problems.push(`${location2}.same_revision: expected string "${name}" in the report`);
      }
    }
  }
  return problems;
};
var blueprintProblems = (pluginRoot, file) => {
  const outside = unsupportedKeywords(loadJson(join49(pluginRoot, BLUEPRINT_SCHEMA)));
  if (outside.length > 0) return outside.map((path2) => `${BLUEPRINT_SCHEMA.replaceAll("\\", "/")}: ${path2} is outside the JSON Schema subset jig checks`);
  const shape = new SchemaChecker().violations(join49(pluginRoot, BLUEPRINT_SCHEMA), loadJson(file));
  if (shape.length > 0) return shape;
  const blueprint = loadJson(file);
  const problems = [];
  const states = new Map(blueprint.states.map((state2) => [state2.id, state2.kind]));
  const stages = new Map(blueprint.stages.map((stage2) => [stage2.id, stage2]));
  const state = (id, path2) => {
    if (id !== void 0 && !states.has(id)) problems.push(`${path2}: unknown state "${id}"`);
  };
  const stage = (id, path2) => {
    if (id !== void 0 && !stages.has(id)) problems.push(`${path2}: unknown stage "${id}"`);
  };
  const duplicates = (ids, path2) => {
    ids.forEach((id, index) => {
      if (ids.indexOf(id) !== index) problems.push(`${at(path2, index)}: duplicate id "${id}"`);
    });
  };
  duplicates(blueprint.states.map((entry) => entry.id), "states");
  duplicates(blueprint.stages.map((entry) => entry.id), "stages");
  state(blueprint["x-execution"]?.start, at("x-execution", "start"));
  const schemaOf = /* @__PURE__ */ new Map();
  blueprint.stages.forEach((entry, index) => {
    const path2 = at("stages", index);
    state(entry.state, `${path2}.state`);
    const role = ROLE.exec(entry.role)?.[1];
    if (role === void 0 || !existsSync31(join49(pluginRoot, "agents", `${role}.md`))) {
      problems.push(`${path2}.role: unknown role "${entry.role}": no agents/${role ?? entry.role}.md`);
      return;
    }
    const expected = `schema/reports/${role}.schema.json`;
    if (entry.report !== expected || !existsSync31(join49(pluginRoot, expected))) {
      problems.push(`${path2}.report: expected "${expected}", the report schema of ${entry.role}`);
      return;
    }
    schemaOf.set(entry.id, join49(pluginRoot, expected));
  });
  const checkWhen = (when, own, path2) => {
    stage(when.stage, `${path2}.stage`);
    const schemaFile = schemaOf.get(when.stage ?? own);
    if (schemaFile === void 0) return void 0;
    const info = reportField(schemaFile, when.field);
    if (!info.found) {
      problems.push(`${path2}.field: "${when.field}" is not in ${relative10(pluginRoot, schemaFile).replaceAll("\\", "/")}`);
      return void 0;
    }
    when.in.forEach((value, index) => {
      if (info.values !== void 0 && !info.values.includes(value)) problems.push(`${path2}.in[${index}]: "${value}" is not a value of ${when.field}: ${info.values.join(", ")}`);
    });
    return info;
  };
  blueprint.stages.forEach((entry, index) => {
    const path2 = at("stages", index);
    entry.inputs.forEach((input, inputIndex) => {
      if (FIXED_INPUTS.has(input)) return;
      if (!stages.has(input)) return problems.push(`${at("stages", index, "inputs", inputIndex)}: unknown input "${input}"`);
      const readers = stages.get(input)?.readers;
      if (readers !== void 0 && !readers.includes(entry.id)) problems.push(`${at("stages", index, "inputs", inputIndex)}: stage "${input}" is for ${readers.join(", ")} only`);
    });
    entry.readers?.forEach((reader, readerIndex) => stage(reader, at("stages", index, "readers", readerIndex)));
    const covered = /* @__PURE__ */ new Map();
    let otherwise = false;
    entry.exits.forEach((exit, exitIndex) => {
      const exitPath = at("stages", index, "exits", exitIndex);
      const moves = [exit.to, exit.ask, exit.stay].filter((move) => move !== void 0).length;
      if (moves !== 1) problems.push(`${exitPath}: expected exactly one of to, ask, stay`);
      state(exit.to, `${exitPath}.to`);
      if (exit.when === void 0) {
        otherwise = true;
        return;
      }
      const info = checkWhen(exit.when, entry.id, `${exitPath}.when`);
      if (info === void 0 || exit.when.stage !== void 0 && exit.when.stage !== entry.id) return;
      const seen = covered.get(exit.when.field) ?? /* @__PURE__ */ new Set();
      exit.when.in.forEach((value) => seen.add(value));
      covered.set(exit.when.field, seen);
    });
    const schemaFile = schemaOf.get(entry.id);
    const collector = entry["x-collector"];
    if (collector && schemaFile) {
      const location2 = at("stages", index, "x-collector");
      stage(collector.independent_of, location2 + ".independent_of");
      if (collector.independent_of === entry.id) problems.push(location2 + ".independent_of: expected a different stage");
      if (collector.pass === collector.revise) problems.push(location2 + ".revise: expected a different value from pass");
      const { values } = reportField(schemaFile, collector.field);
      for (const key of ["pass", "revise"]) {
        if (values && !values.includes(collector[key])) problems.push(`${location2}.${key}: "${collector[key]}" is not a value of ${collector.field}`);
      }
      problems.push(...collectorFields(collector, schemaFile, location2));
    }
    if (otherwise || schemaFile === void 0) return;
    if (!covered.has("status")) covered.set("status", /* @__PURE__ */ new Set());
    for (const [field, seen] of covered) {
      const values = reportField(schemaFile, field).values ?? [];
      const open = values.filter((value) => !seen.has(value) && !(field === "status" && value === DONE));
      if (open.length > 0) problems.push(`${path2}.exits: no exit for ${field} ${open.join(", ")} of ${entry.role}`);
    }
  });
  blueprint.states.forEach((entry, index) => {
    const workers = blueprint.stages.filter((candidate) => candidate.state === entry.id).length;
    const gates = blueprint.gates.filter((gate) => gate.state === entry.id).length;
    const expected = { work: [1, 0], human: [0, 1], end: [0, 0] }[entry.kind];
    if (workers !== expected[0] || gates !== expected[1]) problems.push(`${at("states", index)}: a ${entry.kind} state has ${expected[0]} stage and ${expected[1]} gate, "${entry.id}" has ${workers} and ${gates}`);
  });
  if (blueprint.stages.some((entry) => entry.exits.some((exit) => exit.ask === true)) && !states.has("closed")) problems.push('$.states: an ask exit can end a ticket in "closed", which is missing');
  blueprint.gates.forEach((gate, index) => {
    state(gate.state, at("gates", index, "state"));
    state(gate.approve, at("gates", index, "approve"));
    state(gate.reject, at("gates", index, "reject"));
    gate.shows.forEach((shown, shownIndex) => stage(shown, at("gates", index, "shows", shownIndex)));
    if (gate.when !== void 0 && gate.skip !== void 0) {
      problems.push(`${at("gates", index)}: gate cannot declare both when and skip`);
    }
    if (gate.when !== void 0) {
      if (gate.when.stage === void 0) problems.push(`${at("gates", index, "when")}: name the stage whose report decides`);
      else checkWhen(gate.when, gate.when.stage, `${at("gates", index, "when")}`);
    }
    if (gate.skip !== void 0) {
      if (gate.skip.stage === void 0) problems.push(`${at("gates", index, "skip")}: name the stage whose report decides`);
      else checkWhen(gate.skip, gate.skip.stage, `${at("gates", index, "skip")}`);
    }
  });
  blueprint.events.forEach((event, index) => {
    const path2 = at("events", index);
    event.in?.forEach((id, inIndex) => state(id, at("events", index, "in", inIndex)));
    state(event.to, `${path2}.to`);
    stage(event.stage, `${path2}.stage`);
    const actions = [event.to, event.stage, event.ask].filter((action) => action !== void 0).length;
    if (actions !== 1) problems.push(`${path2}: expected exactly one of to, stage, ask`);
  });
  return problems;
};
var USAGE7 = "usage: jig blueprint check [file] | jig blueprint report <role> [file] | jig blueprint verify-evidence <plan.json> <examine.json> <env-ready.json> <verify.json> | jig blueprint verify-evidence --lite <lite-plan.json> <lite-pre-review.json> <env-ready.json> <verify.json> --base <ref> [--external-review <id>] [--write-lite-evidence <file>]\n";
var runBlueprint = (args) => {
  const [sub, target, fileArg] = args;
  if (sub === "verify-evidence") {
    const { values, positionals } = parseArgs6({
      args: args.slice(1),
      allowPositionals: true,
      strict: true,
      options: { lite: { type: "boolean" }, base: { type: "string" }, "external-review": { type: "string" }, "write-lite-evidence": { type: "string" } }
    });
    const lite = values.lite === true;
    const external = values["external-review"];
    const output = values["write-lite-evidence"];
    const [planFile, secondFile, readyFile, verifyFile] = positionals;
    if (planFile === void 0 || secondFile === void 0 || readyFile === void 0 || verifyFile === void 0 || positionals.length !== 4 || (lite ? !values.base : external !== void 0 || output !== void 0 || values.base !== void 0)) {
      process.stderr.write(USAGE7);
      return 2;
    }
    const cwd = gitToplevel(process.cwd()) ?? process.cwd();
    const head = git(["rev-parse", "HEAD"], cwd);
    const status = git(["status", "--porcelain", "--untracked-files=normal"], cwd);
    if (!head.ok || !status.ok || status.stdout.trim() !== "") {
      process.stderr.write("verification: use the clean checkout of the reviewed commit\n");
      return 1;
    }
    const reports = {
      plan: loadJson(resolve22(planFile)),
      second: loadJson(resolve22(secondFile)),
      readiness: loadJson(resolve22(readyFile)),
      verified: loadJson(resolve22(verifyFile))
    };
    const sha = head.stdout.trim();
    const base = lite ? resolveBase(cwd, values.base, "blueprint verify-evidence --lite").mergeBase : void 0;
    const review = lite ? externalReviewProof(cwd, sha, external, true, base) : void 0;
    const problems2 = review?.state === "blocked" ? [review.reason] : review?.profile === "full" ? ["Berth pinned this run to Full; Lite evidence cannot be used"] : lite && liteWorktreeCoordinator(cwd) !== process.env["BERTH_AGENT_ID"] ? ["bind the candidate worktree to this Lite coordinator first"] : factoryEvidenceProblems(reports, resolvePluginRoot(), sha, base);
    if (problems2.length > 0) {
      process.stderr.write(problems2.map((problem) => "verification: " + problem + "\n").join(""));
      return 1;
    }
    if (output !== void 0) writeFileSync18(resolve22(output), JSON.stringify(reports) + "\n", { flag: "wx" });
    process.stdout.write("verification: observed surface matches the approved plan and current SHA\n");
    return 0;
  }
  if (sub === "report") {
    if (target === void 0 || target === "") {
      process.stderr.write(USAGE7);
      return 2;
    }
    const pluginRoot2 = resolvePluginRoot();
    const role = roleOf(target);
    const schemaFile = reportSchemaFile(pluginRoot2, role);
    const text6 = fileArg === void 0 ? readFileSync45(0, "utf8") : readFileSync45(resolve22(fileArg), "utf8");
    const problems2 = reportProblems(text6, schemaFile);
    if (problems2.length === 0) {
      process.stdout.write(`report: ${role} ok
`);
      return 0;
    }
    process.stderr.write(problems2.map((problem) => `${role}: ${problem}
`).join(""));
    return 1;
  }
  if (sub !== "check") {
    process.stderr.write(USAGE7);
    return 2;
  }
  const pluginRoot = resolvePluginRoot();
  const file = target === void 0 ? join49(pluginRoot, FACTORY_BLUEPRINT) : resolve22(target);
  const problems = blueprintProblems(pluginRoot, file);
  const name = relative10(process.cwd(), file).replaceAll("\\", "/");
  if (problems.length === 0) {
    process.stdout.write(`blueprint: ${name} ok
`);
    return 0;
  }
  process.stderr.write(problems.map((problem) => `${name}: ${problem}
`).join(""));
  return 1;
};

// src/policy/command.ts
import { parseArgs as parseArgs7 } from "node:util";

// src/policy/sync.ts
import { existsSync as existsSync32, mkdirSync as mkdirSync22, readdirSync as readdirSync20, readFileSync as readFileSync46, rmSync as rmSync12, writeFileSync as writeFileSync19 } from "node:fs";
import { dirname as dirname20, join as join50 } from "node:path";
var PREFIX = "jig-";
var CLAUDE_DIR = ".claude/rules";
var CURSOR_DIR = ".cursor/rules";
var AGENTS_FILE = "AGENTS.md";
var BLOCK_START = "<!-- jig:rules:start -->";
var BLOCK_END = "<!-- jig:rules:end -->";
var generatedNote = (rule) => `<!-- generated by jig rules sync from ${rule.fileFromRoot}: edit the source, then run jig rules sync -->`;
var quoted = (value) => JSON.stringify(value);
var claudeRule = (rule) => ["---", "paths:", ...rule.paths.map((path2) => `  - ${quoted(path2)}`), "---", "", generatedNote(rule), "", `# ${rule.id}`, "", rule.text, "", `Why: ${rule.why}`, ""].join("\n");
var cursorRule = (rule) => ["---", `description: ${quoted(`${rule.id}: ${rule.why}`)}`, `globs: ${rule.paths.join(",")}`, "alwaysApply: false", "---", "", generatedNote(rule), "", `# ${rule.id}`, "", rule.text, ""].join("\n");
var agentsBlock = (rules) => [
  BLOCK_START,
  "## Project rules",
  "",
  "Generated by `jig rules sync` from `.jig/rules/`: edit the source files. Cite a rule by its id when you decide by it.",
  ...rules.flatMap((rule) => ["", `### ${rule.id}`, "", `Applies to: ${rule.paths.map((path2) => `\`${path2}\``).join(", ")}. Why: ${rule.why}`, "", rule.text]),
  BLOCK_END
].join("\n");
var writeIfChanged = (root, file, content, result) => {
  const path2 = join50(root, file);
  if (existsSync32(path2) && readFileSync46(path2, "utf8") === content) {
    result.unchanged++;
    return;
  }
  mkdirSync22(dirname20(path2), { recursive: true });
  writeFileSync19(path2, content);
  result.written.push(file);
};
var removeOrphans = (root, dir2, extension, keep, result) => {
  if (!existsSync32(join50(root, dir2))) return;
  for (const name of readdirSync20(join50(root, dir2))) {
    const file = `${dir2}/${name}`;
    if (name.startsWith(PREFIX) && name.endsWith(extension) && !keep.has(file)) {
      rmSync12(join50(root, file));
      result.removed.push(file);
    }
  }
};
var withBlock = (current, block) => {
  const start = current.indexOf(BLOCK_START);
  const end = current.indexOf(BLOCK_END);
  const hasBlock = start !== -1 && end > start;
  if (!hasBlock) return block === void 0 ? current : `${current}${current === "" || current.endsWith("\n") ? "" : "\n"}${current === "" ? "" : "\n"}${block}
`;
  const before = current.slice(0, start);
  const after = current.slice(end + BLOCK_END.length);
  if (block !== void 0) return `${before}${block}${after}`;
  return `${before.replace(/\n+$/, "\n")}${after.replace(/^\n+/, "")}`;
};
var syncRules = (root, rules) => {
  const result = { written: [], removed: [], unchanged: 0 };
  const claude2 = new Map(rules.map((rule) => [`${CLAUDE_DIR}/${PREFIX}${rule.id}.md`, claudeRule(rule)]));
  const cursor = new Map(rules.map((rule) => [`${CURSOR_DIR}/${PREFIX}${rule.id}.mdc`, cursorRule(rule)]));
  for (const [file, content] of [...claude2, ...cursor]) writeIfChanged(root, file, content, result);
  removeOrphans(root, CLAUDE_DIR, ".md", new Set(claude2.keys()), result);
  removeOrphans(root, CURSOR_DIR, ".mdc", new Set(cursor.keys()), result);
  const agentsPath = join50(root, AGENTS_FILE);
  const current = existsSync32(agentsPath) ? readFileSync46(agentsPath, "utf8") : "";
  const next = withBlock(current, rules.length === 0 ? void 0 : agentsBlock(rules));
  if (next === current) result.unchanged++;
  else writeIfChanged(root, AGENTS_FILE, next, result);
  return result;
};

// src/policy/command.ts
var POLICY_USAGE = `usage: jig policy <${[...RULE_KINDS, "all"].join("|")}> --for <file>... [--json]`;
var isKind = (value) => value === "all" || RULE_KINDS.includes(value ?? "");
var runPolicy = (args) => {
  const { values, positionals } = parseArgs7({ args, options: { for: { type: "boolean" }, json: { type: "boolean" } }, allowPositionals: true, strict: true });
  const [kind, ...files] = positionals;
  if (!isKind(kind) || values.for !== true || files.length === 0) {
    process.stderr.write(`jig: ${POLICY_USAGE}
`);
    return 2;
  }
  const policy = policyFor(resolveProjectRoot(process.cwd()), kind, files);
  process.stdout.write(values.json === true ? `${JSON.stringify(policy, null, 2)}
` : formatPolicy(policy));
  return 0;
};
var runRules = (args) => {
  if (args.length !== 1 || args[0] !== "sync") {
    process.stderr.write("jig: usage: jig rules sync\n");
    return 2;
  }
  const root = resolveProjectRoot(process.cwd());
  const set = loadRules(root);
  const team = set.rules.filter((rule) => rule.source === "team" && rule.missingEvidence.length === 0);
  const result = syncRules(root, team);
  const stale = set.rules.filter((rule) => rule.source === "team" && rule.missingEvidence.length > 0);
  const lines2 = [
    ...result.written.map((file) => `wrote ${file}`),
    ...result.removed.map((file) => `removed ${file}`),
    ...stale.map((rule) => `left out ${rule.id}: stale, evidence ${rule.missingEvidence.join(", ")} is gone`),
    ...set.problems.map((problem) => `skipped ${problem}`),
    `rules sync: ${team.length} team rule(s), ${result.written.length} written, ${result.removed.length} removed, ${result.unchanged} unchanged`
  ];
  process.stdout.write(`${lines2.join("\n")}
`);
  return set.problems.length > 0 ? 1 : 0;
};

// src/pre-mr/pre-mr.ts
import { spawnSync as spawnSync5 } from "node:child_process";
import { copyFileSync as copyFileSync5, existsSync as existsSync33, mkdtempSync, readFileSync as readFileSync47, rmSync as rmSync13, statSync as statSync16, utimesSync as utimesSync2 } from "node:fs";
import { tmpdir as tmpdir3 } from "node:os";
import { join as join51, resolve as resolve23 } from "node:path";
import { parseArgs as parseArgs8 } from "node:util";

// src/ui/council/roster.ts
import { createHash as createHash11 } from "node:crypto";
var councilRosterStamp = (reviewers) => "command-roster:" + createHash11("sha256").update(JSON.stringify(reviewers.map(({ name, command, harness, model }) => [name, command, harness, model]))).digest("hex");

// src/pre-mr/risk.ts
var RISK_LEVELS = ["low", "medium", "high"];
var isRiskLevel = (value) => RISK_LEVELS.some((level) => level === value);
var FLOOR = "medium";
var hits = (files, globs) => globs === void 0 || globs.length === 0 ? [] : files.filter((file) => matchGlob(file, globs));
var riskFloor = (config, files, stats, root) => {
  if (config === void 0) return { level: "low", reasons: [] };
  const { counted } = countLines(stats, root);
  const reasons = [
    ...hits(files, config.sensitivePaths).map((file) => `sensitive path ${file}`),
    ...hits(files, config.sharedPaths).map((file) => `shared code ${file}`),
    ...config.maxLines !== void 0 && counted > config.maxLines ? [`${counted} changed lines, over risk.maxLines ${config.maxLines}`] : []
  ];
  return { level: reasons.length === 0 ? "low" : FLOOR, reasons };
};
var rank = (level) => RISK_LEVELS.indexOf(level);
var higher = (a, b) => rank(a) >= rank(b) ? a : b;
var riskVerdict = (floor, fresh, latest2) => {
  const rated = fresh?.rule;
  if (fresh === void 0 || !isRiskLevel(rated)) return latest2 === void 0 ? { type: "unrated", floor } : { type: "unrated", floor, latest: latest2 };
  return { type: "rated", floor, rated, level: higher(rated, floor.level), record: fresh };
};
var floorText = (floor) => floor.reasons.length === 0 ? "no floor" : `floor ${floor.level}: ${floor.reasons.join("; ")}`;
var RISK_HINT = 'jig pre-mr risk low|medium|high "<each axis with its level; gaps closed; gaps left>"';
var RISK_ASK = `Rate five axes low, medium or high: alignment with the ask, impact, verification, rollback, error detection. Close every gap you still can (a log line, a missing proof) and rate again; the highest axis is the risk: ${RISK_HINT}`;
var formatRisk = (risk) => {
  if (risk.type === "unrated") {
    const state = risk.latest === void 0 ? "not rated" : `the last rating at ${risk.latest.ts} predates edits`;
    return `Risk: ${state} (${floorText(risk.floor)}). ${RISK_ASK}`;
  }
  const raised = risk.level === risk.rated ? "" : `, raised from ${risk.rated}`;
  return `Risk: ${risk.level}${raised} (${floorText(risk.floor)}): ${risk.record.message ?? ""}`;
};
var riskJson = (risk) => risk.type === "unrated" ? { level: null, floor: risk.floor, ask: RISK_ASK, ...risk.latest === void 0 ? {} : { staleAt: risk.latest.ts } } : { level: risk.level, rated: risk.rated, why: risk.record.message ?? "", at: risk.record.ts, floor: risk.floor };

// src/pre-mr/evidence.ts
var HIDDEN = /\bHID-\d+\b|jig:hidden-scenarios/i;
var legacyItems = (message) => message.split(/;\s*(?=[^;:\s][^;:]*:)/).map((part) => {
  const [left, right, extra] = part.split("->");
  if (!left || !right || extra !== void 0) return void 0;
  const colon = left.indexOf(":");
  const outcome = /^(passed|failed|not checked)(?=$|[:,\s])/i.exec(right.trim());
  if (colon < 1 || !outcome) return void 0;
  const result = outcome[0].toLowerCase();
  const detail = result === "passed" ? right.trim() : right.trim().slice(result.length).replace(/^[:\s-]*/, "") || result;
  return { item: left.slice(0, colon), check: left.slice(colon + 1), result, detail };
});
var text3 = (value) => typeof value === "string" && value.trim() !== "";
var parseItem = (value, index) => {
  if (isObject(value) && !("items" in value)) {
    const { item, check: check2, result, detail, set } = value;
    if (text3(item) && text3(check2) && text3(detail) && (set === void 0 || set === "hidden" || set === "visible") && (result === "failed" || result === "passed" || result === "not checked")) {
      const hidden = set === "hidden" || HIDDEN.test(item);
      return { item: item.trim(), set: hidden ? "hidden" : "visible", check: check2.trim(), result, detail };
    }
  }
  throw new Error(`invalid verdict item ${index + 1}: supply item, check, result and detail with --report`);
};
var factoryItems = (items) => {
  const shared = [];
  const counts = /* @__PURE__ */ new Map();
  for (const row of items) {
    if (row.set === "hidden" || HIDDEN.test(row.check) || HIDDEN.test(row.detail)) {
      counts.set(row.result, (counts.get(row.result) ?? 0) + 1);
    } else shared.push(row);
  }
  for (const [result, count] of counts) {
    shared.push({ item: `Hidden checks (${result})`, set: "visible", check: "factory", result, detail: `${count} ${result}` });
  }
  return shared;
};
var verdictEvidence = (receipt, factory) => {
  const { rule: status } = receipt;
  const rows2 = receipt.items === void 0 && text3(receipt.message) && !receipt.message.endsWith("\u2026") ? legacyItems(receipt.message) : receipt.items;
  if (!Array.isArray(rows2) || rows2.length === 0) throw new Error("expected at least one verdict item");
  const parsed = rows2.map(parseItem);
  const items = factory ? factoryItems(parsed) : parsed;
  for (const group of [parsed, items]) {
    if (new Set(group.map((row) => row.item)).size !== group.length) throw new Error("duplicate verdict item");
  }
  const failed2 = items.filter((row) => row.result === "failed");
  const unchecked = items.filter((row) => row.result === "not checked");
  const expected = failed2.length ? "FAIL" : unchecked.length ? "PASS+NOTES" : "PASS";
  if (status !== expected) {
    const reason = failed2.length ? `failed items (${failed2.map((row) => row.item).join(", ")})` : unchecked.length ? `not-checked items (${unchecked.map((row) => row.item).join(", ")})` : "only passing items";
    throw new Error(`cannot record ${status}: evidence has ${reason}; record ${expected}`);
  }
  const message = items.map(({ item, check: check2, result, detail }) => `${item}: ${check2} -> ${result === "passed" && /^passed\b/i.test(detail) ? detail : result + ": " + detail}`).join("; ");
  return { items, message, rule: status };
};
var verifierEvidence = (verdict2) => verdict2.items.filter((row) => row.result !== "not checked").map(({ item, set, check: check2, result, detail }) => ({
  source: "verifier",
  item,
  set,
  check: check2,
  result: result === "failed" ? `failed: ${detail}` : detail,
  at: verdict2.ts
}));
var verifierNotChecked = (verdict2) => verdict2.items.filter((row) => row.result === "not checked").map((row) => `${row.item}: ${row.detail}`);

// src/pre-mr/pre-mr.ts
var VERIFY_LEVELS = ["unit-test", "type-check", "none"];
var EXIT_MISSING = 1;
var EXIT_USAGE4 = 2;
var CLI_SESSION = "cli";
var MAX_BUFFER2 = 64 * 1024 * 1024;
var isBreakIt = (entry) => entry.kind === "break-it" || entry.kind === "bug-bash";
var WAIVED_BY_SKIP = /* @__PURE__ */ new Set(["ui-matrix", "ui-council"]);
var VERDICTS = ["PASS", "PASS+NOTES", "FAIL"];
var VERDICT_USAGE = "usage: jig pre-mr verdict [--factory] --report <verifier.json>";
var BEHAVIOR_USAGE = 'jig pre-mr behavior changed|none "<reason>"';
var PRE_MR_USAGE = 'usage: jig pre-mr [<base>] [--json] [--factory] [--external-review <id>] [--lite-evidence <file>] [-- <pathspec>...] | jig pre-mr behavior changed|none "<reason>" | jig pre-mr break-it "<result>" | jig pre-mr verdict [--factory] --report <verifier.json> | jig pre-mr risk <level> "<why>"';
var SKIP_USAGE = `usage: jig skip-verify --level ${VERIFY_LEVELS.join("|")} --why "<reason>"`;
var UsageError = class extends Error {
};
var isUsageError = (error) => error instanceof UsageError || error instanceof TypeError && "code" in error && typeof error.code === "string" && error.code.startsWith("ERR_PARSE_ARGS");
var isVerifyLevel = (value) => VERIFY_LEVELS.some((level) => level === value);
var gitLine2 = (args, cwd) => {
  const result = git(args, cwd);
  return result.ok ? result.stdout.split("\n")[0]?.trim() || void 0 : void 0;
};
var requireRoot = (cwd) => {
  const root = gitToplevel(cwd);
  if (root === void 0) throw new Error("not inside a git repository");
  return root;
};
var workingTree = (root) => {
  const dir2 = mkdtempSync(join51(tmpdir3(), "jig-pre-mr-"));
  try {
    const index = join51(dir2, "index");
    const current = gitLine2(["rev-parse", "--git-path", "index"], root);
    if (current !== void 0 && existsSync33(resolve23(root, current))) {
      const original = resolve23(root, current);
      const timestamp = Math.floor(statSync16(original).mtimeMs / 1e3);
      copyFileSync5(original, index);
      utimesSync2(index, timestamp, timestamp);
    }
    const withIndex = (args) => spawnSync5("git", args, { cwd: root, env: { ...process.env, GIT_INDEX_FILE: index }, encoding: "utf8", windowsHide: true, maxBuffer: MAX_BUFFER2 });
    const added = withIndex(["add", "-A"]);
    if (added.status !== 0) throw new Error(`git add -A into a temporary index failed: ${String(added.stderr).trim()}`);
    const tree = withIndex(["write-tree"]);
    const sha = String(tree.stdout).trim();
    if (tree.status !== 0 || sha === "") throw new Error(`git write-tree failed: ${String(tree.stderr).trim()}`);
    return sha;
  } finally {
    rmSync13(dir2, { recursive: true, force: true });
  }
};
var snapshot2 = (root) => {
  const head = gitLine2(["rev-parse", "HEAD"], root);
  if (head === void 0) throw new Error("HEAD has no commit yet");
  return { head, tree: workingTree(root) };
};
var record = (root, entry) => appendJournal(root, { session: CLI_SESSION, agent: MAIN_AGENT, ...entry });
var mirror = (root, decision, fields) => {
  try {
    logToActiveJournal(root, { phase: "verify", decision, ...fields });
  } catch {
    return;
  }
};
var recordsOf = (root) => {
  let paths;
  try {
    paths = listWorktrees(root).map((worktree) => worktree.path);
  } catch {
    paths = [];
  }
  const seen = /* @__PURE__ */ new Set();
  const records = [];
  for (const path2 of [root, ...paths]) {
    const key = resolve23(path2).replace(/\\/g, "/").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    records.push(...readJournal(path2).filter((entry) => entry.kind === "proof" || isBreakIt(entry) || entry.kind === "skip-verify" || entry.kind === "verdict" || entry.kind === "risk"));
  }
  return records.sort((left, right) => right.ts.localeCompare(left.ts));
};
var changedPaths2 = (root, older, newer) => {
  const result = git(["diff", "--name-only", "--no-renames", "-z", older, newer], root);
  return result.ok ? new Set(result.stdout.split("\0").filter(Boolean)) : void 0;
};
var branchCommits = (root, mergeBase, head) => {
  const result = git(["rev-list", `${mergeBase}..${head}`], root);
  const commits = new Set(result.ok ? result.stdout.split("\n").map((line) => line.trim()).filter(Boolean) : []);
  commits.add(head);
  return commits;
};
var ruleOf = (entry) => entry.rule ?? "";
var branchView = ({ root, mergeBase, head, tree, files }) => {
  const commits = branchCommits(root, mergeBase, head);
  commits.add(mergeBase);
  const diffs = /* @__PURE__ */ new Map();
  const editedSince = (entry) => {
    const from = entry.tree ?? "";
    if (!diffs.has(from)) diffs.set(from, from === "" ? void 0 : changedPaths2(root, from, tree));
    return diffs.get(from);
  };
  return {
    onBranch: (entry) => entry.head !== void 0 && commits.has(entry.head),
    editedSince,
    isFresh: (entry) => {
      const edited = editedSince(entry);
      return edited !== void 0 && files.every((path2) => !edited.has(path2));
    }
  };
};
var evaluateVerdict = (evaluation, factory = false) => {
  const { onBranch, isFresh } = branchView(evaluation);
  const verdicts = evaluation.records.filter((entry2) => entry2.kind === "verdict");
  const entry = verdicts.find(isFresh);
  if (entry === void 0) return verdicts[0] === void 0 ? { type: "missing" } : { type: "missing", latest: verdicts[0] };
  let verdict2;
  try {
    verdict2 = { ...entry, ...verdictEvidence(entry, factory) };
  } catch {
    return { type: "failed", verdict: { ...entry, rule: "FAIL", items: [], message: "invalid verifier receipt; verify again with --report" } };
  }
  if (verdict2.rule === "FAIL") return { type: "failed", verdict: verdict2 };
  const skips = evaluation.records.filter((entry2) => entry2.kind === "skip-verify" && onBranch(entry2));
  return { type: "given", verdict: verdict2, status: verdict2.rule === "PASS" && skips.length === 0 ? "PASS" : "PASS+NOTES", skips };
};
var VERDICT_HINT = "spawn agent `jig:verifier` with the acceptance list or scenario ids; it checks each by running it and records `jig pre-mr verdict`";
var formatAgentVerdict = (verdict2) => {
  switch (verdict2.type) {
    case "missing":
      return [
        verdict2.latest === void 0 ? `- verdict: not recorded. Run: ${VERDICT_HINT}` : `- verdict: the last one at ${verdict2.latest.ts} predates edits. Run: ${VERDICT_HINT}`
      ];
    case "failed":
      return [`- verdict: FAIL at ${verdict2.verdict.ts} (${verdict2.verdict.message ?? ""}). Fix what failed, then verify again.`];
    case "given":
      return [
        `Verdict: ${verdict2.status} (${verdict2.verdict.message ?? ""})`,
        ...verdict2.skips.map((skip) => `Not proven: checks waived at level ${skip.rule ?? "none"} (${skip.message ?? "no reason given"})`)
      ];
  }
};
var evaluate = ({ root, mergeBase, head, tree, files, records, config }) => {
  if (config.ui === void 0) return { type: "no-ui-section" };
  const { onBranch, editedSince, isFresh } = branchView({ root, mergeBase, head, tree, files });
  const proofsOf = (rule) => records.filter((entry) => entry.kind === "proof" && ruleOf(entry) === rule);
  const scopeRecord = proofsOf("ui-scope").find((entry) => onBranch(entry) && scopeOf(entry) !== void 0);
  if (scopeRecord === void 0) return { type: "missing", gaps: [{ rule: "ui-scope", hint: SCOPE_HINT }], skippable: false };
  const scope2 = scopeOf(scopeRecord);
  if (scope2?.value === "none") return { type: "no-ui", reason: scope2.reason };
  const gaps = [];
  const proofs = [scopeRecord];
  for (const { rule, hint, declaration } of uiRequirements(root, config)) {
    const candidates2 = proofsOf(rule);
    const independent = rule === "ui-council" && config.ui.council?.requireIndependent === true;
    const stamp = independent ? councilRosterStamp(config.ui.council?.reviewers ?? []) : void 0;
    const proof = candidates2.find(
      (entry) => (declaration ? onBranch(entry) : isFresh(entry)) && (stamp === void 0 || entry.message?.endsWith(" " + stamp) === true)
    );
    if (proof !== void 0) {
      proofs.push(proof);
      continue;
    }
    const latest2 = candidates2[0];
    gaps.push({ rule, hint, ...latest2 === void 0 ? {} : { latest: latest2 } });
  }
  const breakIt2 = records.find((entry) => isBreakIt(entry) && onBranch(entry));
  const advice = { ...breakIt2 === void 0 ? {} : { breakIt: breakIt2 }, breakItMinutes: breakItMinutes(config) };
  if (gaps.length === 0) return { type: "proven", proofs, ...advice };
  const skip = records.find((entry) => entry.kind === "skip-verify" && entry.tree !== void 0 && editedSince(entry)?.size === 0);
  if (skip === void 0) return { type: "missing", gaps, skippable: gaps.some((gap) => WAIVED_BY_SKIP.has(gap.rule)) };
  const required2 = gaps.filter((gap) => !WAIVED_BY_SKIP.has(gap.rule));
  if (required2.length > 0) return { type: "missing", gaps: required2, skippable: false };
  return { type: "skipped", skip, gaps, ...advice };
};
var behaviorProof = (evaluation, factory) => {
  const { onBranch, isFresh } = branchView(evaluation);
  const scopes = evaluation.records.filter((entry) => entry.kind === "proof" && entry.tool === "behavior" && onBranch(entry));
  const scope2 = scopes.find(isFresh);
  if (scope2 === void 0) {
    return factory || scopes.length > 0 ? { state: "missing", gap: { rule: "behavior-scope", hint: BEHAVIOR_USAGE, ...scopes[0] === void 0 ? {} : { latest: scopes[0] } } } : { state: "not-needed" };
  }
  if (scope2.rule === "behavior-none") return { state: "not-needed" };
  const receipts = evaluation.records.filter((entry) => isBreakIt(entry) && onBranch(entry) && entry.ts >= scope2.ts);
  const receipt = receipts.find(isFresh);
  if (receipt?.rule === "passed") return { state: "recorded", receipt };
  const last = receipt ?? receipts[0];
  return {
    state: "missing",
    gap: {
      rule: "break-it",
      hint: 'run break-it, then jig pre-mr break-it --passed "<evidence>"',
      ...last === void 0 ? {} : { latest: last }
    }
  };
};
var untrackedPaths = (root, paths) => (gitStatus(root, paths) ?? []).filter((entry) => entry.status === "??").map((entry) => entry.path);
var levelLine = (skip) => `Verification level: ${skip.rule ?? "none"} (${skip.message ?? "no reason given"})`;
var describeGap = (gap) => {
  const state = gap.latest === void 0 ? "not recorded" : `last receipt at ${gap.latest.ts} (\`${gap.latest.message ?? ""}\`) predates edits`;
  return `- ${gap.rule}: ${state}. Run: ${gap.hint}`;
};
var breakItLine = (verdict2) => verdict2.breakIt === void 0 ? `Break-it: recommended (~${verdict2.breakItMinutes} min), not recorded` : `Break-it: ${verdict2.breakIt.message ?? ""}`;
var formatVerdict = (verdict2, baseLine) => {
  switch (verdict2.type) {
    case "no-ui-section":
      return [baseLine, "UI: no ui section in .jig/config.jsonc, not checked", "Break-it: UI not touched"];
    case "no-ui":
      return [baseLine, `UI scope: none (${verdict2.reason})`, "Break-it: UI not touched"];
    case "proven":
      return [baseLine, ...[...new Set(verdict2.proofs)].map((proof) => `proof: \`${proof.message ?? ""}\` at ${proof.ts}`), breakItLine(verdict2)];
    case "skipped":
      return [baseLine, `not proven: ${verdict2.gaps.map((gap) => gap.rule).join(", ")}`, breakItLine(verdict2), levelLine(verdict2.skip)];
    case "missing":
      return [
        baseLine,
        "pre-mr: the branch lacks UI receipts:",
        ...verdict2.gaps.map(describeGap),
        verdict2.skippable ? `The proof on a running app cannot run here: jig skip-verify --level ${VERIFY_LEVELS.join("|")} --why "<reason>"` : "These need no running app, so jig skip-verify does not waive them."
      ];
  }
};
var receiptOf = (entry) => ({ rule: ruleOf(entry), message: entry.message ?? "", at: entry.ts });
var uiJson = (verdict2) => {
  switch (verdict2.type) {
    case "no-ui-section":
      return { state: verdict2.type, proofs: [], gaps: [] };
    case "no-ui":
      return { state: verdict2.type, reason: verdict2.reason, proofs: [], gaps: [] };
    case "proven":
      return { state: verdict2.type, proofs: [...new Set(verdict2.proofs)].map(receiptOf), gaps: [] };
    case "skipped":
    case "missing":
      return {
        state: verdict2.type,
        proofs: [],
        gaps: verdict2.gaps.map((gap) => ({ rule: gap.rule, hint: gap.hint, ...gap.latest === void 0 ? {} : { staleAt: gap.latest.ts } }))
      };
  }
};
var breakItJson = (verdict2) => {
  if (verdict2.type !== "proven" && verdict2.type !== "skipped") return { state: "not-needed" };
  return verdict2.breakIt === void 0 ? { state: "recommended", minutes: verdict2.breakItMinutes } : { state: "recorded", result: verdict2.breakIt.message ?? "", at: verdict2.breakIt.ts };
};
var agentVerdictJson = (verdict2) => {
  switch (verdict2.type) {
    case "missing":
      return { status: "missing", ...verdict2.latest === void 0 ? {} : { staleAt: verdict2.latest.ts } };
    case "failed":
    case "given":
      return {
        status: verdict2.type === "failed" ? "FAIL" : verdict2.status,
        evidence: verdict2.verdict.message,
        items: verdict2.verdict.items,
        at: verdict2.verdict.ts
      };
  }
};
var evidenceOf = (verdict2, agentVerdict) => [
  ...agentVerdict.type === "missing" ? [] : verifierEvidence(agentVerdict.verdict),
  ...verdict2.type === "proven" ? [...new Set(verdict2.proofs)].map((entry) => ({ source: "ui", item: ruleOf(entry), check: entry.message ?? "", result: "passed", at: entry.ts })) : [],
  ...(verdict2.type === "proven" || verdict2.type === "skipped") && verdict2.breakIt !== void 0 ? [{ source: "break-it", check: "break-it", result: verdict2.breakIt.message ?? "", at: verdict2.breakIt.ts }] : []
];
var notCheckedOf = (verdict2, agentVerdict) => [
  ...agentVerdict.type === "missing" ? [] : verifierNotChecked(agentVerdict.verdict),
  ...verdict2.type === "no-ui-section" ? ["UI: no ui section in .jig/config.jsonc"] : [],
  ...verdict2.type === "skipped" ? verdict2.gaps.map((gap) => `${gap.rule}: waived at level ${verdict2.skip.rule ?? "none"} (${verdict2.skip.message ?? "no reason given"})`) : [],
  ...agentVerdict.type === "given" ? agentVerdict.skips.map((skip) => `checks waived at level ${skip.rule ?? "none"} (${skip.message ?? "no reason given"})`) : []
];
var evaluateRisk = (evaluation, stats) => {
  const { isFresh } = branchView(evaluation);
  const ratings = evaluation.records.filter((entry) => entry.kind === "risk");
  return riskVerdict(riskFloor(evaluation.config.risk, evaluation.files, stats, evaluation.root), ratings.find(isFresh), ratings[0]);
};
var liteEvidenceGap = (root, base, head, evidenceFile, profile, cwd) => {
  if (evidenceFile === void 0) return profile === "lite" ? "Lite delivery requires --lite-evidence from verify-evidence" : void 0;
  if (profile === "full") return "Berth pinned this run to Full; Lite evidence cannot be used";
  try {
    const status = git(["status", "--porcelain", "--untracked-files=normal"], root);
    if (!status.ok || status.stdout.trim() !== "") return "Lite delivery requires the clean reviewed checkout";
    const reports = JSON.parse(readFileSync47(resolve23(cwd, evidenceFile), "utf8"));
    if (!isObject(reports)) return "invalid Lite evidence bundle";
    const problems = factoryEvidenceProblems({
      plan: reports["plan"],
      second: reports["second"],
      readiness: reports["readiness"],
      verified: reports["verified"]
    }, resolvePluginRoot(), head, base);
    return problems.length > 0 ? problems.join("; ") : void 0;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};
var check = (args, ctx) => {
  const split = splitPathspec(args);
  if (split.paths?.length === 0) throw new UsageError(PRE_MR_USAGE);
  const { positionals, values } = parseArgs8({ args: split.options, allowPositionals: true, strict: true, options: { json: { type: "boolean" }, factory: { type: "boolean" }, "external-review": { type: "string" }, "lite-evidence": { type: "string" } } });
  if (positionals.length > 1 || values["lite-evidence"] !== void 0 && values.factory !== true) throw new UsageError(PRE_MR_USAGE);
  const root = requireRoot(ctx.cwd);
  const paths = toRootPaths(root, ctx.cwd, split.paths ?? []);
  const markReady = preMrCheck(root, values.factory === true, paths);
  const base = resolveBase(root, positionals[0], "pre-mr", paths);
  const files = [.../* @__PURE__ */ new Set([...base.stats.map((stat) => stat.path), ...untrackedPaths(root, paths)])];
  requireScopedChanges(paths, files.length, base.ref);
  const { head, tree } = snapshot2(root);
  const evaluation = { root, mergeBase: base.mergeBase, head, tree, files, records: recordsOf(root), config: loadConfig(root) };
  const verdict2 = evaluate(evaluation);
  const agentVerdict = evaluateVerdict(evaluation, values.factory === true);
  const risk = evaluateRisk(evaluation, base.stats);
  const behavior = behaviorProof(evaluation, values.factory === true);
  const coordinator = process.env["BERTH_AGENT_ID"];
  const boundLite = values.factory === true ? liteWorktreeCoordinator(root) : void 0;
  const needsPin = values.factory === true && (boundLite !== void 0 || Boolean(coordinator) || values["lite-evidence"] !== void 0);
  const externalReview = externalReviewProof(root, head, values["external-review"], needsPin, base.mergeBase);
  const lite = externalReview.profile === "lite";
  const scopeGap = boundLite !== void 0 && externalReview.profile === "full" ? "A Lite worktree cannot be delivered by a Full-pinned run; restart from a clean base" : lite && boundLite !== coordinator ? "bind the candidate worktree to this Lite coordinator first" : lite && paths.length > 0 ? "Lite delivery must review the entire candidate; remove the path filter" : void 0;
  const riskGap = lite && (risk.type !== "rated" || risk.level !== "low") ? "Lite delivery requires a fresh low risk rating, including the project risk floor" : void 0;
  const liteGap = scopeGap ?? riskGap ?? liteEvidenceGap(root, base.mergeBase, head, values["lite-evidence"], externalReview.profile, ctx.cwd);
  const isReady = liteGap === void 0 && verdict2.type !== "missing" && agentVerdict.type === "given" && behavior.state !== "missing" && externalReview.state !== "blocked";
  if (isReady) markReady();
  const evidence = evidenceOf(verdict2, agentVerdict).filter((entry) => behavior.state === "not-needed" || entry.source !== "break-it");
  if (behavior.state === "recorded") evidence.push({ source: "break-it", check: "break-it", result: behavior.receipt.message ?? "", at: behavior.receipt.ts });
  if (values.json === true) {
    const report = {
      ready: isReady,
      base: { ref: base.ref, mergeBase: base.mergeBase, source: base.source },
      verdict: agentVerdictJson(agentVerdict),
      risk: riskJson(risk),
      ...externalReview.state === "blocked" ? { externalReview: { state: "blocked", reason: externalReview.reason } } : {},
      ...externalReview.state === "clean" ? { externalReview: { state: "clean", id: externalReview.id } } : {},
      ...liteGap === void 0 ? {} : { liteEvidence: { state: "blocked", reason: liteGap } },
      ui: uiJson(verdict2),
      breakIt: behavior.state === "not-needed" ? breakItJson(verdict2) : behavior.state === "recorded" ? { state: "recorded", result: behavior.receipt.message ?? "", at: behavior.receipt.ts } : { state: "missing", rule: behavior.gap.rule, hint: behavior.gap.hint },
      evidence,
      notChecked: notCheckedOf(verdict2, agentVerdict)
    };
    ctx.io.out(`${JSON.stringify(report, null, 2)}
`);
    return isReady ? 0 : EXIT_MISSING;
  }
  const baseLine = `base: ${base.ref} (merge base ${base.mergeBase.slice(0, 8)}, from ${base.source})`;
  const verdictLines = formatAgentVerdict(agentVerdict);
  const lines2 = [
    ...formatVerdict(verdict2, baseLine).filter((line) => behavior.state === "not-needed" || !line.startsWith("Break-it:")),
    ...behavior.state === "missing" ? [describeGap(behavior.gap)] : behavior.state === "recorded" ? [breakItLine({ breakIt: behavior.receipt, breakItMinutes: 0 })] : [],
    ...agentVerdict.type === "given" ? verdictLines : ["pre-mr: the branch lacks an independent verdict:", ...verdictLines],
    ...externalReview.state === "blocked" ? [`pre-mr: ${externalReview.reason}`] : [],
    ...liteGap === void 0 ? [] : [`pre-mr: ${liteGap}`],
    formatRisk(risk)
  ];
  if (!isReady) {
    ctx.io.err(`${lines2.join("\n")}
`);
    return EXIT_MISSING;
  }
  ctx.io.out(`${lines2.join("\n")}
`);
  return 0;
};
var textArgument = (args, usage2) => {
  const parts = args[0] === "--" ? args.slice(1) : args;
  const text6 = parts.join(" ").trim();
  if (text6 === "" || args[0] !== "--" && text6.startsWith("-")) throw new UsageError(usage2);
  return text6;
};
var recordUiProof = (root, kind, message) => {
  ensureJigDir(root);
  const entry = record(root, { kind: "proof", tool: "ui", rule: kind, message, ...snapshot2(root) });
  mirror(root, `proof:${kind}`, { evidence: message, result: "passed" });
  return entry;
};
var breakIt = (args, ctx) => {
  const flag = args[0];
  const outcome = flag === "--passed" || flag === "--failed" || flag === "--blocked" ? flag.slice(2) : void 0;
  const result = textArgument(outcome === void 0 ? args : args.slice(1), 'usage: jig pre-mr break-it [--passed|--failed|--blocked] "<evidence>"');
  const root = requireRoot(ctx.cwd);
  ensureJigDir(root);
  const entry = record(root, { kind: "break-it", ...outcome === void 0 ? {} : { rule: outcome }, message: result, ...snapshot2(root) });
  mirror(root, "break-it", { result });
  ctx.io.out(`jig: recorded break-it at ${entry.ts}
`);
  return 0;
};
var recordBehavior = (args, ctx) => {
  const [scope2, ...rest] = args;
  if (scope2 !== "changed" && scope2 !== "none") throw new UsageError("usage: " + BEHAVIOR_USAGE);
  const reason = textArgument(rest, "usage: " + BEHAVIOR_USAGE);
  const root = requireRoot(ctx.cwd);
  ensureJigDir(root);
  const entry = record(root, { kind: "proof", tool: "behavior", rule: "behavior-" + scope2, message: reason, ...snapshot2(root) });
  ctx.io.out("jig: recorded behavior scope " + scope2 + " at " + entry.ts + "\n");
  return 0;
};
var isVerdict = (value) => VERDICTS.some((status) => status === value);
var RISK_USAGE = `usage: ${RISK_HINT}`;
var recordRisk = (args, ctx) => {
  const [level, ...rest] = args;
  if (!isRiskLevel(level)) throw new UsageError(RISK_USAGE);
  const why = textArgument(rest, RISK_USAGE);
  const root = requireRoot(ctx.cwd);
  ensureJigDir(root);
  const entry = record(root, { kind: "risk", rule: level, message: why, ...snapshot2(root) });
  mirror(root, `risk:${level}`, { evidence: why });
  ctx.io.out(`jig: recorded risk ${level} at ${entry.ts}; jig pre-mr raises it to the floor of risk in .jig/config.jsonc, and an edit makes it stale
`);
  return 0;
};
var baseForVerdict = (root) => {
  for (const candidate of [void 0, "main", "develop", "master"]) {
    try {
      return resolveBase(root, candidate, "pre-mr", []);
    } catch {
      continue;
    }
  }
  return void 0;
};
var missingUiGaps = (root, snap) => {
  const config = loadConfig(root);
  if (config.ui === void 0) return [];
  const base = baseForVerdict(root);
  if (base === void 0) return [];
  const files = [.../* @__PURE__ */ new Set([...base.stats.map((stat) => stat.path), ...untrackedPaths(root, [])])];
  const verdict2 = evaluate({ root, mergeBase: base.mergeBase, head: snap.head, tree: snap.tree, files, records: recordsOf(root), config });
  return verdict2.type === "missing" ? verdict2.gaps : [];
};
var verifierReport = (path2, head) => {
  let report;
  try {
    report = JSON.parse(readFileSync47(path2, "utf8"));
  } catch {
    throw new Error("cannot read verifier report as JSON");
  }
  const errors = new SchemaChecker().violations(reportSchemaFile(resolvePluginRoot(), "verifier"), report);
  if (errors.length > 0) throw new Error(errors.join("; "));
  if (!isObject(report) || typeof report["verdict"] !== "string") throw new Error("missing verifier verdict");
  if (report["head"] !== void 0 && report["head"] !== head) throw new Error("verifier report is for a different HEAD");
  return { rule: report["verdict"], items: report["items"] };
};
var recordVerdict = (args, ctx) => {
  const factory = args[0] === "--factory";
  const [status, ...rest] = factory ? args.slice(1) : args;
  const path2 = rest[0];
  const root = requireRoot(ctx.cwd);
  ensureJigDir(root);
  const snap = snapshot2(root);
  let shared;
  try {
    if (status !== "--report" && !isVerdict(status)) throw new UsageError(VERDICT_USAGE);
    if (status === "--report" && (!path2 || rest.length !== 1)) throw new UsageError(VERDICT_USAGE);
    const receipt = status === "--report" && path2 ? verifierReport(resolve23(ctx.cwd, path2), snap.head) : { rule: status, message: textArgument(rest, VERDICT_USAGE) };
    shared = verdictEvidence(receipt, factory);
    const gaps = shared.rule === "FAIL" ? [] : missingUiGaps(root, snap);
    if (gaps.length > 0) throw new Error(`cannot record ${shared.rule}: missing UI receipts (${gaps.map((gap) => gap.rule).join(", ")}); record them or record FAIL`);
  } catch (error) {
    preMrCheck(root, factory);
    record(root, { kind: "verdict", rule: "invalid", ...snap });
    if (isUsageError(error)) throw error;
    ctx.io.err(`jig: ${error instanceof Error ? error.message : String(error)}
`);
    return EXIT_MISSING;
  }
  const entry = record(root, { kind: "verdict", ...shared, ...snap });
  if (shared.rule === "FAIL") preMrCheck(root, factory);
  mirror(root, `verdict:${shared.rule}`, { evidence: shared.message });
  ctx.io.out(`jig: recorded verdict ${shared.rule} at ${entry.ts}; an edit to the branch's files makes it stale
`);
  return 0;
};
var withUsage = (run3, io) => {
  try {
    return run3();
  } catch (error) {
    if (!isUsageError(error)) throw error;
    io.err(`jig: ${error.message}
`);
    return EXIT_USAGE4;
  }
};
var preMr = (args, ctx) => withUsage(() => {
  const [sub, ...rest] = args;
  if (sub === "behavior") return recordBehavior(rest, ctx);
  if (sub === "break-it") return breakIt(rest, ctx);
  if (sub === "verdict") return recordVerdict(rest, ctx);
  if (sub === "risk") return recordRisk(rest, ctx);
  return check(args, ctx);
}, ctx.io);
var skipVerify = (args, ctx) => withUsage(() => {
  const { values, positionals } = parseArgs8({ args, allowPositionals: true, strict: true, options: { level: { type: "string" }, why: { type: "string" } } });
  const why = values.why?.trim() ?? "";
  if (positionals.length > 0 || !isVerifyLevel(values.level) || why === "") throw new UsageError(SKIP_USAGE);
  const root = requireRoot(ctx.cwd);
  ensureJigDir(root);
  const entry = record(root, { kind: "skip-verify", rule: values.level, message: why, ...snapshot2(root) });
  mirror(root, `skip-verify:${values.level}`, { why });
  ctx.io.out(`${levelLine(entry)}
jig pre-mr passes with this level until the next edit
`);
  return 0;
}, ctx.io);
var processIo = {
  out: (text6) => process.stdout.write(text6),
  err: (text6) => process.stderr.write(text6)
};
var runPreMr = (args) => preMr(args, { cwd: process.cwd(), io: processIo });
var runSkipVerify = (args) => skipVerify(args, { cwd: process.cwd(), io: processIo });

// src/mr/status.ts
import { parseArgs as parseArgs10 } from "node:util";

// src/review-cycle/exec.ts
import { spawnSync as spawnSync6 } from "node:child_process";
var MAX_BUFFER3 = 256 * 1024 * 1024;
var spawnExec = (command, args, cwd) => {
  const result = spawnSync6(command, args, { cwd, encoding: "utf8", windowsHide: true, maxBuffer: MAX_BUFFER3 });
  if (result.error) return { code: null, stdout: "", stderr: "", error: result.error.message };
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
};
var EnvironmentError = class extends Error {
  exitCode = 3;
};
var BlockedRefError = class extends Error {
  exitCode = 4;
};
var firstLine4 = (text6) => text6.trim().split(/\r?\n/)[0] ?? "";
var parseJsonPages = (text6) => {
  const values = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text6.length; index++) {
    const char = text6[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === "[" || char === "{") {
      if (depth === 0) start = index;
      depth++;
    } else if (char === "]" || char === "}") {
      depth--;
      if (depth === 0) values.push(JSON.parse(text6.slice(start, index + 1)));
    }
  }
  if (depth !== 0 || inString) throw new Error("truncated JSON");
  return values.flatMap((value) => Array.isArray(value) ? value : [value]);
};

// src/review-cycle/review-cycle.ts
import { existsSync as existsSync37, readdirSync as readdirSync22, readFileSync as readFileSync50 } from "node:fs";
import { basename as basename9, relative as relative11, resolve as resolve25 } from "node:path";
import { parseArgs as parseArgs9 } from "node:util";

// src/review-cycle/adapter.ts
import { existsSync as existsSync34 } from "node:fs";
import { homedir as homedir6 } from "node:os";
import { dirname as dirname21, extname as extname4, isAbsolute as isAbsolute12, join as join52, resolve as resolve24 } from "node:path";
var UNSUPPORTED_OP = 2;
var nativePath2 = (path2, platform = process.platform) => {
  if (platform !== "win32") return path2;
  const drive = /^\/([a-zA-Z])(\/.*)?$/.exec(path2);
  return drive?.[1] === void 0 ? path2 : `${drive[1].toUpperCase()}:${drive[2] ?? "/"}`;
};
var truthy = (value) => /^(true|1|yes)$/i.test(value.trim());
var parseQueue = (output, platform = process.platform) => {
  const queue2 = { rows: [], notes: [] };
  for (const line of output.split(/\r?\n/)) {
    const [kind, ...cells] = line.split("	");
    if (kind === "NOTE") {
      queue2.notes.push({ refs: cells[0] ?? "", text: cells.slice(1).join("	") });
      continue;
    }
    if (kind !== "ROW") continue;
    const [refs, repoDir, iid, sourceBranch, draft, approval, webUrl] = cells;
    if (refs === void 0 || repoDir === void 0 || webUrl === void 0 || !/^\d+$/.test(iid ?? "")) {
      throw new EnvironmentError(`adapter queue: malformed row: ${line}`);
    }
    queue2.rows.push({
      refs,
      repoDir: nativePath2(repoDir, platform),
      iid: Number(iid),
      sourceBranch: sourceBranch ?? "",
      draft: truthy(draft ?? ""),
      approved: approval === "APPROVED",
      webUrl
    });
  }
  return queue2;
};
var parseRules = (output) => new Map(
  output.split(/\r?\n/).map((line) => /^([\w-]+)=(.*)$/.exec(line.trim())).flatMap((match) => match?.[1] === void 0 ? [] : [[match[1], (match[2] ?? "").trim()]])
);
var lines = (output) => output.split(/\r?\n/).filter((line) => line.trim() !== "");
var findBash = (env = process.env, platform = process.platform) => {
  const fromEnv = env["JIG_BASH"];
  if (fromEnv) return fromEnv;
  if (platform !== "win32") return findInPath("bash", env);
  const git2 = findInPath("git.exe", env);
  if (git2 !== void 0) {
    for (const root of [dirname21(dirname21(git2)), dirname21(dirname21(dirname21(git2)))]) {
      const candidate = join52(root, "bin", "bash.exe");
      if (existsSync34(candidate)) return candidate;
    }
  }
  const bash = findInPath("bash", env);
  return bash !== void 0 && !/system32/i.test(bash) ? bash : void 0;
};
var adapterCommand = (path2, env = process.env, platform = process.platform) => {
  const extension = extname4(path2).toLowerCase();
  if ([".mjs", ".js", ".cjs"].includes(extension)) return [process.execPath, path2];
  if (extension === ".sh") {
    const bash = findBash(env, platform);
    if (bash === void 0) throw new EnvironmentError(`no bash to run ${path2}: install Git for Windows or set JIG_BASH`);
    return [bash, path2];
  }
  if (extension === ".ps1") return [platform === "win32" ? "powershell" : "pwsh", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path2];
  return [path2];
};
var resolveAdapterPath = (path2, base) => {
  if (path2 === "~" || path2.startsWith("~/")) return join52(homedir6(), path2.slice(1));
  return isAbsolute12(path2) ? path2 : resolve24(base, path2);
};
var scriptAdapter = (path2, exec, cwd) => {
  if (!existsSync34(path2)) throw new EnvironmentError(`process adapter not found: ${path2}`);
  const [command, ...prefix] = adapterCommand(path2);
  if (command === void 0) throw new EnvironmentError(`process adapter: cannot run ${path2}`);
  const run3 = (args, isOptional) => {
    const result = exec(command, [...prefix, ...args], cwd);
    const reason = result.error ?? (firstLine4(result.stderr).replace(/^ERROR\s+/, "") || `exit ${String(result.code)}`);
    if (result.code === 0) return result.stdout;
    if (result.code === 4) throw new BlockedRefError(reason);
    if (result.code === UNSUPPORTED_OP && isOptional) return void 0;
    throw new EnvironmentError(`adapter ${args[0] ?? ""}: ${reason}`);
  };
  const op = (args) => run3(args, false) ?? "";
  const optional = (args) => run3(args, true);
  return {
    label: path2,
    authorQueue: () => {
      const output = optional(["author-queue"]);
      return output === void 0 ? void 0 : parseQueue(output);
    },
    handback: (ref) => {
      const output = optional(["handback", ref]);
      return output === void 0 ? void 0 : lines(output);
    },
    queue: () => parseQueue(op(["queue"])),
    rules: (refs) => parseRules(op(["rules", refs])),
    spec: (refs) => lines(op(["spec", refs]))[0]?.trim(),
    baseCheck: () => lines(op(["base-check"])).filter((line) => line.startsWith("- ")),
    transition: (ref, target) => lines(op(["transition", ref, target]))
  };
};
var defaultAdapter = (forge, repoDir) => ({
  label: `built-in (${forge.name} reviewer queue)`,
  warning: `built-in adapter: ${forge.name} reviewer queue, no tracker spec, verdicts not recorded; set reviewCycle.processAdapter for the team's queue`,
  queue: () => ({
    rows: forge.reviewQueue().map((request) => ({
      refs: `!${request.iid}`,
      repoDir,
      iid: request.iid,
      sourceBranch: request.sourceBranch,
      draft: request.draft,
      approved: forge.approved(request.iid),
      webUrl: request.webUrl
    })),
    notes: []
  }),
  rules: () => /* @__PURE__ */ new Map([["stale", "on"]]),
  spec: () => void 0,
  baseCheck: () => [],
  transition: (ref, target) => [`${ref} \u2192 ${target}: no process adapter, nothing recorded`],
  authorQueue: () => void 0,
  handback: () => void 0
});

// src/review-cycle/team-adapter.ts
import { mkdirSync as mkdirSync23, mkdtempSync as mkdtempSync3, rmSync as rmSync15, writeFileSync as writeFileSync21 } from "node:fs";
import { tmpdir as tmpdir5 } from "node:os";
import { join as join54 } from "node:path";

// src/review-cycle/forge.ts
import { mkdtempSync as mkdtempSync2, rmSync as rmSync14, writeFileSync as writeFileSync20 } from "node:fs";
import { tmpdir as tmpdir4 } from "node:os";
import { join as join53 } from "node:path";
var detectForge = (remote) => /github/i.test(remote) ? "github" : "gitlab";
var isObject4 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var text4 = (value) => typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
var Cli = class {
  constructor(exec, bin, cwd) {
    this.exec = exec;
    this.bin = bin;
    this.cwd = cwd;
  }
  exec;
  bin;
  cwd;
  run(args, label) {
    const result = this.exec(this.bin, args, this.cwd);
    if (result.code === 0) return result.stdout;
    const reason = result.error ?? (firstLine4(result.stderr) || firstLine4(result.stdout) || `exit ${String(result.code)}`);
    throw new EnvironmentError(`${this.bin} ${label}: ${reason}`);
  }
  json(args, label) {
    const output = this.run(args, label);
    try {
      return parseJsonPages(output);
    } catch {
      throw new EnvironmentError(`${this.bin} ${label}: unreadable JSON`);
    }
  }
  one(args, label) {
    const [value] = this.json(args, label);
    if (!isObject4(value)) throw new EnvironmentError(`${this.bin} ${label}: expected an object`);
    return value;
  }
};
var objects = (values) => values.filter(isObject4);
var gitlabNote = (raw) => ({
  id: text4(raw["id"]),
  author: isObject4(raw["author"]) ? text4(raw["author"]["id"]) : "",
  system: raw["system"] === true,
  resolvable: raw["resolvable"] === true,
  resolved: raw["resolved"] === true,
  createdAt: text4(raw["created_at"]),
  body: text4(raw["body"])
});
var gitlabDiscussion = (raw) => ({
  id: text4(raw["id"]),
  notes: Array.isArray(raw["notes"]) ? objects(raw["notes"]).map(gitlabNote) : []
});
var GITLAB_CI = {
  failed: "failing",
  canceled: "failing",
  success: "passing",
  skipped: "passing",
  manual: "pending",
  created: "pending",
  pending: "pending",
  running: "pending",
  preparing: "pending",
  scheduled: "pending",
  waiting_for_resource: "pending"
};
var gitlabCi = (raw) => {
  const pipeline = raw["head_pipeline"] ?? raw["pipeline"];
  return isObject4(pipeline) ? GITLAB_CI[text4(pipeline["status"])] ?? "pending" : "none";
};
var gitlabForge = (exec, cwd) => {
  const cli = new Cli(exec, "glab", cwd);
  const mr = (iid) => `projects/:fullpath/merge_requests/${iid}`;
  let me;
  return {
    name: "gitlab",
    me() {
      if (me !== void 0) return me;
      const id = text4(cli.one(["api", "user"], "api user")["id"]);
      if (!/^\d+$/.test(id)) throw new EnvironmentError(`glab api user: no numeric user id (host, token or remote is wrong)`);
      me = id;
      return me;
    },
    reviewQueue() {
      const path2 = `projects/:fullpath/merge_requests?state=opened&reviewer_id=${this.me()}&per_page=100`;
      return objects(cli.json(["api", path2, "--paginate"], `api ${path2}`)).map((raw) => ({
        iid: Number(raw["iid"]),
        sourceBranch: text4(raw["source_branch"]),
        draft: raw["draft"] === true || raw["work_in_progress"] === true,
        webUrl: text4(raw["web_url"])
      }));
    },
    ownRequests() {
      const path2 = `projects/:fullpath/merge_requests?state=opened&author_id=${this.me()}&per_page=100`;
      return objects(cli.json(["api", path2, "--paginate"], `api ${path2}`)).map((listed2) => {
        const iid = Number(listed2["iid"]);
        const raw = cli.one(["api", mr(iid)], `api ${mr(iid)}`);
        return {
          iid,
          title: text4(raw["title"]),
          webUrl: text4(raw["web_url"]),
          sourceBranch: text4(raw["source_branch"]),
          targetBranch: text4(raw["target_branch"]),
          draft: raw["draft"] === true || raw["work_in_progress"] === true,
          conflict: raw["has_conflicts"] === true,
          ci: gitlabCi(raw)
        };
      });
    },
    approved(iid) {
      const approvals = cli.one(["api", `${mr(iid)}/approvals`], `api ${mr(iid)}/approvals`);
      const by = approvals["approved_by"];
      return Array.isArray(by) && by.length > 0;
    },
    head(iid) {
      const raw = cli.one(["api", mr(iid)], `api ${mr(iid)}`);
      const sha = text4(raw["sha"]);
      if (sha === "") throw new EnvironmentError(`glab api ${mr(iid)}: no head sha`);
      return { sha, target: text4(raw["target_branch"]) };
    },
    commitDates(iid) {
      const path2 = `${mr(iid)}/commits?per_page=100`;
      return objects(cli.json(["api", path2, "--paginate"], `api ${path2}`)).map((raw) => text4(raw["created_at"]));
    },
    discussions(iid) {
      const path2 = `${mr(iid)}/discussions?per_page=100`;
      return objects(cli.json(["api", path2, "--paginate"], `api ${path2}`)).map(gitlabDiscussion);
    },
    discussion(iid, id) {
      const path2 = `${mr(iid)}/discussions/${id}`;
      try {
        return gitlabDiscussion(cli.one(["api", path2], `api ${path2}`));
      } catch (error) {
        if (error instanceof EnvironmentError && /404/.test(error.message)) return void 0;
        throw error;
      }
    },
    deleteNote(iid, noteId) {
      const path2 = `${mr(iid)}/notes/${noteId}`;
      cli.run(["api", "--method", "DELETE", path2], `api DELETE ${path2}`);
    },
    reply(iid, discussionId, body) {
      const path2 = `${mr(iid)}/discussions/${discussionId}/notes`;
      const dir2 = mkdtempSync2(join53(tmpdir4(), "jig-note-"));
      try {
        const payload = join53(dir2, "payload.json");
        writeFileSync20(payload, JSON.stringify({ body }));
        cli.run(["api", "--method", "POST", path2, "-H", "Content-Type: application/json", "--input", payload], `api POST ${path2}`);
      } finally {
        rmSync14(dir2, { recursive: true, force: true });
      }
    },
    resolve(iid, discussionId) {
      const path2 = `${mr(iid)}/discussions/${discussionId}`;
      cli.run(["api", "--method", "PUT", path2, "-f", "resolved=true"], `api PUT ${path2}`);
    }
  };
};
var THREADS_QUERY = `query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) { pullRequest(number: $number) { reviewThreads(first: 100) { nodes {
    id isResolved comments(first: 100) { nodes { databaseId author { login } createdAt body } }
  } } } }
}`;
var githubComment = (raw, resolvable, resolved) => ({
  id: text4(raw["databaseId"] ?? raw["id"]),
  author: isObject4(raw["author"]) ? text4(raw["author"]["login"]) : isObject4(raw["user"]) ? text4(raw["user"]["login"]) : "",
  system: false,
  resolvable,
  resolved,
  createdAt: text4(raw["createdAt"] ?? raw["created_at"]),
  body: text4(raw["body"])
});
var path = (value, keys) => keys.reduce((current, key) => isObject4(current) ? current[key] : void 0, value);
var nodes = (value) => {
  const list2 = path(value, ["nodes"]);
  return Array.isArray(list2) ? objects(list2) : [];
};
var githubThreads = (response) => nodes(path(response, ["data", "repository", "pullRequest", "reviewThreads"])).map((thread) => {
  const resolved = thread["isResolved"] === true;
  return { id: text4(thread["id"]), notes: nodes(thread["comments"]).map((comment) => githubComment(comment, true, resolved)) };
});
var FAILING_CHECK = /* @__PURE__ */ new Set(["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"]);
var githubCi = (rollup) => {
  const checks = Array.isArray(rollup) ? objects(rollup) : [];
  if (checks.length === 0) return "none";
  const results = checks.map((check2) => text4(check2["conclusion"] ?? check2["state"]).toUpperCase());
  if (results.some((result) => FAILING_CHECK.has(result))) return "failing";
  return results.every((result) => ["SUCCESS", "NEUTRAL", "SKIPPED"].includes(result)) ? "passing" : "pending";
};
var githubForge = (exec, cwd) => {
  const cli = new Cli(exec, "gh", cwd);
  const view = (iid, fields) => cli.one(["pr", "view", String(iid), "--json", fields], `pr view ${iid}`);
  const unsupported = (operation) => {
    throw new EnvironmentError(`${operation} is not supported on GitHub yet`);
  };
  let me;
  return {
    name: "github",
    me() {
      me ??= text4(cli.one(["api", "user"], "api user")["login"]);
      if (me === "") throw new EnvironmentError("gh api user: no login (run gh auth login)");
      return me;
    },
    reviewQueue() {
      const seen = /* @__PURE__ */ new Map();
      for (const search of ["review-requested:@me", "reviewed-by:@me"]) {
        const args = ["pr", "list", "--state", "open", "--search", search, "--limit", "200", "--json", "number,headRefName,isDraft,url"];
        for (const raw of objects(cli.json(args, `pr list --search ${search}`))) {
          const iid = Number(raw["number"]);
          seen.set(iid, { iid, sourceBranch: text4(raw["headRefName"]), draft: raw["isDraft"] === true, webUrl: text4(raw["url"]) });
        }
      }
      return [...seen.values()];
    },
    ownRequests() {
      const args = ["pr", "list", "--author", "@me", "--state", "open", "--limit", "200", "--json", "number,title,url,headRefName,baseRefName,isDraft,mergeable,statusCheckRollup"];
      return objects(cli.json(args, "pr list --author @me")).map((raw) => ({
        iid: Number(raw["number"]),
        title: text4(raw["title"]),
        webUrl: text4(raw["url"]),
        sourceBranch: text4(raw["headRefName"]),
        targetBranch: text4(raw["baseRefName"]),
        draft: raw["isDraft"] === true,
        conflict: raw["mergeable"] === "CONFLICTING",
        ci: githubCi(raw["statusCheckRollup"])
      }));
    },
    approved(iid) {
      const reviews = view(iid, "latestReviews")["latestReviews"];
      return Array.isArray(reviews) && objects(reviews).some((review) => review["state"] === "APPROVED");
    },
    head(iid) {
      const raw = view(iid, "headRefOid,baseRefName");
      const sha = text4(raw["headRefOid"]);
      if (sha === "") throw new EnvironmentError(`gh pr view ${iid}: no head sha`);
      return { sha, target: text4(raw["baseRefName"]) };
    },
    commitDates(iid) {
      const commits = view(iid, "commits")["commits"];
      return Array.isArray(commits) ? objects(commits).map((commit) => text4(commit["committedDate"])) : [];
    },
    discussions(iid) {
      const args = ["api", "graphql", "-F", "owner={owner}", "-F", "repo={repo}", "-F", `number=${iid}`, "-f", `query=${THREADS_QUERY}`];
      const threads = githubThreads(cli.one(args, `api graphql reviewThreads ${iid}`));
      const issuePath = `repos/{owner}/{repo}/issues/${iid}/comments`;
      const general = objects(cli.json(["api", issuePath, "--paginate"], `api ${issuePath}`)).map((raw) => ({
        id: text4(raw["id"]),
        notes: [githubComment(raw, false, false)]
      }));
      return [...threads, ...general];
    },
    discussion: () => unsupported("withdraw and merge"),
    deleteNote: () => unsupported("withdraw"),
    reply: () => unsupported("merge"),
    resolve: () => unsupported("merge")
  };
};
var createForge = (name, exec, cwd) => name === "github" ? githubForge(exec, cwd) : gitlabForge(exec, cwd);

// src/review-cycle/team-adapter.ts
var listed = (raw) => ({
  iid: Number(raw["iid"]),
  title: text4(raw["title"]),
  sourceBranch: text4(raw["source_branch"]),
  draft: raw["draft"] === true || raw["work_in_progress"] === true,
  webUrl: text4(raw["web_url"]),
  labels: Array.isArray(raw["labels"]) ? raw["labels"].map(text4) : []
});
var withTempFile = (content, use) => {
  const dir2 = mkdtempSync3(join54(tmpdir5(), "jig-process-"));
  try {
    const path2 = join54(dir2, "body");
    writeFileSync21(path2, content);
    return use(path2);
  } finally {
    rmSync15(dir2, { recursive: true, force: true });
  }
};
var jiraClient = (jira, exec, cwd, env) => {
  const token = env[jira.tokenEnv];
  const user = jira.userEnv === void 0 ? void 0 : env[jira.userEnv];
  const authorization = () => {
    if (token === void 0 || token === "") throw new EnvironmentError(`Jira token: ${jira.tokenEnv} is not set`);
    if (jira.auth === "bearer") return `Bearer ${token}`;
    if (user === void 0 || user === "") throw new EnvironmentError(`Jira user: ${jira.userEnv ?? "userEnv"} is not set`);
    return `Basic ${Buffer.from(`${user}:${token}`).toString("base64")}`;
  };
  const call = (method, path2, body) => {
    const url = `${jira.url.replace(/\/+$/, "")}/rest/api/2/${path2}`;
    const headers = `Authorization: ${authorization()}
Accept: application/json
Content-Type: application/json
`;
    return withTempFile(headers, (headerFile) => {
      const args = ["-sS", "-f", "-X", method, "-H", `@${headerFile}`, ...body === void 0 ? [] : ["--data-binary", JSON.stringify(body)], url];
      const result = exec("curl", args, cwd);
      if (result.code !== 0) throw new EnvironmentError(`Jira ${method} ${path2}: ${result.error ?? (firstLine4(result.stderr) || `curl exit ${String(result.code)}`)}`);
      if (result.stdout.trim() === "") return void 0;
      try {
        return JSON.parse(result.stdout);
      } catch {
        throw new EnvironmentError(`Jira ${method} ${path2}: unreadable JSON`);
      }
    });
  };
  const issue = (key) => {
    const raw = call("GET", `issue/${encodeURIComponent(key)}?fields=summary,status,description,comment,subtasks`);
    if (!isObject4(raw)) throw new EnvironmentError(`Jira issue ${key}: expected an object`);
    return raw;
  };
  const fields = (raw) => isObject4(raw["fields"]) ? raw["fields"] : {};
  return {
    statusNames: () => {
      const raw = call("GET", "status");
      return new Set((Array.isArray(raw) ? objects(raw) : []).map((status) => text4(status["name"])));
    },
    status: (key) => {
      const status = fields(issue(key))["status"];
      return isObject4(status) ? text4(status["name"]) : "";
    },
    spec: (key) => {
      const raw = fields(issue(key));
      const comments = isObject4(raw["comment"]) && Array.isArray(raw["comment"]["comments"]) ? objects(raw["comment"]["comments"]) : [];
      const subtasks = Array.isArray(raw["subtasks"]) ? objects(raw["subtasks"]) : [];
      return [
        `# ${key}: ${text4(raw["summary"])}`,
        "",
        text4(raw["description"]),
        ...subtasks.length === 0 ? [] : ["", "## Subtasks", ...subtasks.map((task) => `- ${text4(task["key"])} ${isObject4(task["fields"]) ? text4(task["fields"]["summary"]) : ""}`)],
        ...comments.length === 0 ? [] : ["", "## Comments", ...comments.map((comment) => `- ${text4(comment["body"])}`)]
      ].join("\n");
    },
    moveTo: (key, target) => {
      const raw = call("GET", `issue/${encodeURIComponent(key)}/transitions`);
      const transitions = isObject4(raw) && Array.isArray(raw["transitions"]) ? objects(raw["transitions"]) : [];
      const transition = transitions.find((candidate) => isObject4(candidate["to"]) && text4(candidate["to"]["name"]) === target);
      if (transition === void 0) throw new BlockedRefError(`${key}: no Jira transition to "${target}" from its current status`);
      call("POST", `issue/${encodeURIComponent(key)}/transitions`, { transition: { id: text4(transition["id"]) } });
      return `${key} -> ${target}`;
    }
  };
};
var teamAdapter = (team, forge, exec, mainRoot, env = process.env) => {
  const glab = new Cli(exec, "glab", mainRoot);
  const mr = (iid) => `projects/:fullpath/merge_requests/${iid}`;
  const list2 = (who) => {
    const path2 = `projects/:fullpath/merge_requests?state=opened&${who}=${forge.me()}&per_page=100`;
    return objects(glab.json(["api", path2, "--paginate"], `api ${path2}`)).map(listed);
  };
  const jira = team.jira === void 0 ? void 0 : jiraClient(team.jira, exec, mainRoot, env);
  let checked = false;
  const checkStatuses = () => {
    if (checked || jira === void 0 || team.jira === void 0) return;
    const known = jira.statusNames();
    const { review, returned, ready } = team.jira.statuses;
    const missing = [review, ...returned, ...ready === void 0 ? [] : [ready]].filter((name) => !known.has(name));
    if (missing.length > 0) throw new EnvironmentError(`Jira has no status ${missing.map((name) => `"${name}"`).join(", ")}: fix reviewCycle.process.jira.statuses`);
    checked = true;
  };
  const keysOf2 = (request) => {
    if (team.jira === void 0) return [];
    const pattern = new RegExp(team.jira.key, "g");
    return [...new Set([...`${request.title} ${request.sourceBranch}`.matchAll(pattern)].map((match) => match[0]))];
  };
  const row = (request, refs) => ({
    refs,
    repoDir: mainRoot,
    iid: request.iid,
    sourceBranch: request.sourceBranch,
    draft: request.draft,
    approved: forge.approved(request.iid),
    webUrl: request.webUrl
  });
  const select = (requests, isIn) => {
    const queue2 = { rows: [], notes: [] };
    for (const request of requests) {
      const keys = keysOf2(request);
      if (jira !== void 0 && keys.length === 0) {
        queue2.notes.push({ refs: `!${request.iid}`, text: `!${request.iid} names no issue key (${team.jira?.key}) in its title or branch` });
        continue;
      }
      if (isIn(request, keys)) queue2.rows.push(row(request, jira === void 0 ? `!${request.iid}` : keys.join(",")));
    }
    return queue2;
  };
  const hasStatus = (keys, names) => jira !== void 0 && keys.some((key) => names.includes(jira.status(key)));
  const waitsOnAuthor = (iid) => {
    const me = forge.me();
    return forge.discussions(iid).some((discussion) => {
      const notes = discussion.notes.filter((note) => !note.system);
      return notes.some((note) => note.resolvable) && !notes.some((note) => note.resolved) && (notes.at(-1)?.author ?? me) !== me;
    });
  };
  const requestsOf = (ref) => {
    if (ref.startsWith("!")) return [Number(ref.slice(1))];
    return list2("author_id").filter((request) => keysOf2(request).includes(ref)).map((request) => request.iid);
  };
  const putJson = (iid, body) => withTempFile(JSON.stringify(body), (file) => {
    glab.run(["api", "--method", "PUT", mr(iid), "-H", "Content-Type: application/json", "--input", file], `api PUT ${mr(iid)}`);
  });
  const reviewerIds = () => (team.reviewers ?? []).map((name) => {
    const [user] = objects(glab.json(["api", `users?username=${encodeURIComponent(name)}`], `api users?username=${name}`));
    const id = Number(user?.["id"]);
    if (!Number.isInteger(id)) throw new EnvironmentError(`GitLab has no user ${name}: fix reviewCycle.process.reviewers`);
    return id;
  });
  const relabel = (iid, add2, remove) => {
    putJson(iid, { add_labels: add2, remove_labels: remove });
    return `!${iid}: label ${add2}`;
  };
  return {
    label: `built-in team process (${[jira === void 0 ? void 0 : "Jira statuses", team.labels === void 0 ? void 0 : "GitLab labels"].filter(Boolean).join(", ")})`,
    queue: () => {
      checkStatuses();
      return select(
        list2("reviewer_id"),
        (request, keys) => jira !== void 0 ? hasStatus(keys, [team.jira?.statuses.review ?? ""]) : request.labels.includes(team.labels?.review ?? "")
      );
    },
    rules: () => /* @__PURE__ */ new Map([["stale", "off"]]),
    spec: (refs) => {
      if (jira === void 0) return void 0;
      const keys = refs.split(",").map((ref) => ref.trim()).filter((ref) => !ref.startsWith("!"));
      if (keys.length === 0) return void 0;
      const dir2 = join54(ensureJigDir(mainRoot).cache, "specs");
      mkdirSync23(dir2, { recursive: true });
      const path2 = join54(dir2, `${keys.join("_")}.md`);
      writeFileSync21(path2, `${keys.map((key) => jira.spec(key)).join("\n\n")}
`);
      return path2;
    },
    baseCheck: () => [],
    transition: (ref, target) => {
      if (target === "none") return [`${ref}: nothing to record`];
      if (jira !== void 0 && !ref.startsWith("!")) {
        checkStatuses();
        const status = target === "returned" ? team.jira?.statuses.returned[0] : team.jira?.statuses.ready;
        return status === void 0 ? [`${ref}: no status for ${target}, nothing recorded`] : [jira.moveTo(ref, status)];
      }
      if (team.labels === void 0) return [`${ref}: no labels configured, nothing recorded`];
      const [review, returned] = [team.labels.review, team.labels.returned];
      return requestsOf(ref).map((iid) => target === "returned" ? relabel(iid, returned, review) : `!${iid}: ready, label unchanged`);
    },
    authorQueue: () => {
      checkStatuses();
      return select(list2("author_id"), (request, keys) => {
        const returned = jira !== void 0 ? hasStatus(keys, team.jira?.statuses.returned ?? []) : request.labels.includes(team.labels?.returned ?? "");
        return returned || waitsOnAuthor(request.iid);
      });
    },
    handback: (ref) => {
      const lines2 = [];
      if (jira !== void 0 && !ref.startsWith("!")) {
        checkStatuses();
        lines2.push(jira.moveTo(ref, team.jira?.statuses.review ?? ""));
      }
      const ids = reviewerIds();
      for (const iid of requestsOf(ref)) {
        if (team.labels !== void 0 && (jira === void 0 || ref.startsWith("!"))) lines2.push(relabel(iid, team.labels.review, team.labels.returned));
        if (ids.length > 0) {
          putJson(iid, { reviewer_ids: ids });
          lines2.push(`!${iid}: reviewers ${(team.reviewers ?? []).join(", ")}`);
        }
      }
      return lines2;
    }
  };
};

// src/review-cycle/filter.ts
var OPTIONAL_OPENING = /^\*\*(\[[^\]]*(Nit|Pre-existing|Deepening)|(Улучшения|Упрощения) — по желанию)/;
var isOptionalNote = (note) => OPTIONAL_OPENING.test(note.body.trim());
var FYI_MARKER = "<!-- review-fyi -->";
var isFyiNote = (note) => note.body.includes(FYI_MARKER);
var humanNotes = (discussion) => discussion.notes.filter((note) => !note.system);
var isOpen = (discussion) => discussion.notes.some((note) => note.resolvable && !note.resolved);
var time = (iso) => {
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
};
var latest = (stamps) => stamps.reduce((best, stamp) => best === void 0 || time(stamp) > time(best) ? stamp : best, void 0);
var countUnresolved = (discussions) => discussions.filter((discussion) => {
  const [opening] = humanNotes(discussion);
  return opening !== void 0 && !isOptionalNote(opening) && isOpen(discussion);
}).length;
var threadFacts = (discussions, me) => {
  const isMine = (note) => note.author === me && !note.system;
  let myLastNote;
  let myUnresolved = 0;
  let unanswered = 0;
  for (const discussion of discussions) {
    const mine = discussion.notes.filter(isMine);
    const [myFirst] = mine;
    if (myFirst === void 0) continue;
    const open = isOpen(discussion);
    if (open && !isOptionalNote(myFirst)) myUnresolved++;
    const myLastHere = latest(mine.map((note) => note.createdAt)) ?? "";
    myLastNote = latest(myLastNote === void 0 ? [myLastHere] : [myLastNote, myLastHere]);
    const [opening] = discussion.notes;
    const ownsThread = opening !== void 0 && isMine(opening);
    const answeredAfter = discussion.notes.some((note) => !note.system && !isMine(note) && time(note.createdAt) > time(myLastHere));
    const awaitsAnswer = open || opening !== void 0 && isFyiNote(opening);
    if (awaitsAnswer && ownsThread && answeredAfter) unanswered++;
  }
  return { myLastNote, myUnresolved, unanswered };
};
var standingBlocking = (findings, discussions) => {
  const open = new Set(discussions.filter(isOpen).map((discussion) => discussion.id));
  return findings.filter((finding) => finding.discussionId !== void 0 && open.has(finding.discussionId)).length;
};
var lastCommit = (commitDates) => latest(commitDates);
var SKIP_REASONS = ["approved", "draft", "busy", "unchanged", "stale"];
var skipOutcome = (reason, blocking) => {
  if (reason === "approved") return "approved";
  if ((reason === "unchanged" || reason === "stale") && blocking > 0) return "returned";
  return "held";
};
var preDecision = (row) => {
  if (row.approved) return { kind: "skip", reason: "approved" };
  if (row.draft) return { kind: "skip", reason: "draft" };
  if (row.busy) return { kind: "skip", reason: "busy" };
  return void 0;
};
var needsHeadSha = (threads, reviewedSha) => reviewedSha !== void 0 && threads.unanswered === 0;
var reviewDecision = (facts2) => {
  const { threads } = facts2;
  const isUnchanged = threads.unanswered === 0 && facts2.reviewedSha !== void 0 && facts2.headSha !== void 0 && (facts2.reviewedSha === facts2.headSha || facts2.reviewedDiff);
  if (isUnchanged) return { kind: "skip", reason: "unchanged" };
  const isStale = threads.myUnresolved > 0 && threads.unanswered === 0 && threads.myLastNote !== void 0 && facts2.lastCommit !== void 0 && time(facts2.lastCommit) <= time(threads.myLastNote);
  if (isStale && facts2.staleRule) return { kind: "skip", reason: "stale" };
  return { kind: "actionable" };
};

// src/review-cycle/import-state.ts
import { createHash as createHash13 } from "node:crypto";
import { copyFileSync as copyFileSync7, existsSync as existsSync36, mkdirSync as mkdirSync24, readdirSync as readdirSync21, readFileSync as readFileSync49, statSync as statSync17, writeFileSync as writeFileSync23 } from "node:fs";
import { tmpdir as tmpdir6 } from "node:os";
import { basename as basename8, dirname as dirname22, join as join56 } from "node:path";

// src/review-cycle/state.ts
import { createHash as createHash12 } from "node:crypto";
import { copyFileSync as copyFileSync6, existsSync as existsSync35, readFileSync as readFileSync48, writeFileSync as writeFileSync22 } from "node:fs";
import { join as join55 } from "node:path";
var FINDING_STATUSES = ["open", "fixed", "skipped", "unverified", "no_change_needed", "optional"];
var reviewStateKey = (remote, target) => {
  const content = Buffer.from(`${remote}:${target}`, "utf8");
  return createHash12("sha1").update(`blob ${content.length}\0`).update(content).digest("hex").slice(0, 12);
};
var reviewStatePath = (mainRoot, remote, target) => join55(mainRoot, ".jig", "runs", "review", `${reviewStateKey(remote, target)}.json`);
var isObject5 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var optionalText = (value) => typeof value === "string" && value !== "" ? value : void 0;
var isStatus = (value) => typeof value === "string" && FINDING_STATUSES.includes(value);
var parseReviewState = (text6, label) => {
  let raw;
  try {
    raw = JSON.parse(text6);
  } catch {
    throw new EnvironmentError(`${label}: not JSON`);
  }
  if (!isObject5(raw) || !Array.isArray(raw["findings"])) throw new EnvironmentError(`${label}: no findings array`);
  const parsed = raw["findings"].map((entry, index) => {
    if (!isObject5(entry)) return `findings[${index}]: not an object`;
    const status = entry["status"];
    if (!isStatus(status)) return `findings[${index}] (${optionalText(entry["id"]) ?? "no id"}): status ${JSON.stringify(status ?? null)}`;
    return {
      id: optionalText(entry["id"]) ?? `#${index}`,
      status,
      severity: optionalText(entry["severity"]),
      category: optionalText(entry["category"]),
      discussionId: optionalText(entry["discussion_id"]),
      specQuote: typeof entry["spec_quote"] === "string" ? entry["spec_quote"] : void 0
    };
  });
  const invalid = parsed.filter((item) => typeof item === "string");
  if (invalid.length > 0) {
    throw new EnvironmentError(
      `${label}: ${invalid.join(", ")} not one of ${FINDING_STATUSES.join("|")}; the state was edited outside jig: fix the status (a duplicate thread: jig review-cycle merge) or restore a .bak copy`
    );
  }
  const findings = parsed.filter((item) => typeof item !== "string");
  return { lastReviewedSha: optionalText(raw["last_reviewed_sha"]), diffHash: optionalText(raw["diff_hash"]), findings };
};
var readReviewState = (path2) => {
  if (!existsSync35(path2)) return void 0;
  let text6;
  try {
    text6 = readFileSync48(path2, "utf8");
  } catch (error) {
    throw new EnvironmentError(`${path2}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return parseReviewState(text6, path2);
};
var CLOSED = /* @__PURE__ */ new Set(["fixed", "no_change_needed", "optional"]);
var standingFindings = (state) => state.findings.filter((finding) => !CLOSED.has(finding.status));
var STANDING = /* @__PURE__ */ new Set(["open", "skipped"]);
var blockingFindings = (state) => state.findings.filter((finding) => finding.severity === "Important" && STANDING.has(finding.status) && finding.discussionId !== void 0);
var PRIOR_KEYS = ["prior_fixed", "prior_skipped", "prior_unverified", "prior_no_change_needed"];
var parseTally = (text6) => {
  let raw;
  try {
    raw = JSON.parse(text6);
  } catch {
    throw new EnvironmentError("tally: not JSON");
  }
  if (!isObject5(raw)) throw new EnvironmentError("tally: expected an object");
  let prior = 0;
  for (const key of PRIOR_KEYS) {
    const value = raw[key];
    if (value === void 0 || value === null) continue;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new EnvironmentError(`tally: ${key} is not a count`);
    prior += value;
  }
  const degraded = raw["degraded"];
  return { degraded: typeof degraded === "string" && degraded.trim() !== "" ? degraded : void 0, prior };
};
var reconcile = (before, tally) => {
  if (tally.degraded !== void 0) return { kind: "blocked", reason: `degraded: ${tally.degraded}`, firstRun: before === void 0 };
  const standing2 = before === void 0 ? 0 : standingFindings(before).length;
  if (tally.prior < standing2) {
    return { kind: "blocked", reason: `tally accounts for ${tally.prior} of ${standing2} standing findings`, firstRun: before === void 0 };
  }
  return { kind: "ok", standing: standing2, accounted: tally.prior };
};
var flat = (text6) => text6.replace(/\s+/g, " ").trim();
var specHold = (state, spec2) => {
  const specText = flat(spec2);
  const isQuoted = (finding) => finding.specQuote !== void 0 && flat(finding.specQuote) !== "" && specText.includes(flat(finding.specQuote));
  return state.findings.filter((finding) => finding.category === "spec" && finding.status === "open" && finding.discussionId === void 0 && !isQuoted(finding)).map((finding) => finding.id);
};
var updateFindings = (path2, ids, backup, change, now) => {
  if (ids.length === 0 || !existsSync35(path2)) return 0;
  const raw = JSON.parse(readFileSync48(path2, "utf8"));
  if (!isObject5(raw) || !Array.isArray(raw["findings"])) throw new EnvironmentError(`${path2}: no findings array`);
  const hits2 = raw["findings"].filter(
    (finding) => isObject5(finding) && typeof finding["discussion_id"] === "string" && ids.includes(finding["discussion_id"])
  );
  if (hits2.length === 0) return 0;
  copyFileSync6(path2, `${path2}.bak-${backup}-${now.toISOString().replace(/[:.]/g, "-")}`);
  hits2.forEach(change);
  writeFileSync22(path2, `${JSON.stringify(raw, null, 2)}
`);
  return hits2.length;
};
var mergeInState = (path2, merged2, now = /* @__PURE__ */ new Date()) => updateFindings(path2, merged2, "merge", (finding) => {
  finding["status"] = "no_change_needed";
}, now);
var withdrawFromState = (path2, gone, now = /* @__PURE__ */ new Date()) => updateFindings(path2, gone, "withdraw", (finding) => {
  finding["status"] = "no_change_needed";
  finding["discussion_id"] = null;
}, now);

// src/review-cycle/import-state.ts
var LEGACY_STATE_DIR = "claude-review";
var defaultImportDir = () => join56(tmpdir6(), LEGACY_STATE_DIR);
var legacyStateKey = (remote, iid) => createHash13("sha1").update(`${remote}:${iid}`).digest("hex").slice(0, 12);
var LEGACY_FILE = /^(.+)-([0-9a-f]{12})\.json$/;
var MAX_IID = 99999;
var TOP_FIELDS = /* @__PURE__ */ new Set([
  "key",
  "remote",
  "target",
  "source_branch",
  "base_sha",
  "last_reviewed_sha",
  "diff_hash",
  "runs",
  "tokens",
  "timings",
  "tally",
  "findings",
  "deepening"
]);
var FINDING_FIELDS = /* @__PURE__ */ new Set([
  "id",
  "file",
  "line",
  "angle",
  "category",
  "severity",
  "severity_class",
  "severity_gate",
  "verdict",
  "models",
  "summary",
  "mrComment",
  "caused_by",
  "discussion_id",
  "status",
  "blocks",
  "spec_quote"
]);
var isObject6 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var hintedIid = (target) => {
  const text6 = typeof target === "string" || typeof target === "number" ? String(target) : "";
  const match = /^!?(\d+)$/.exec(text6) ?? /merge_requests\/(\d+)/.exec(text6) ?? /pull\/(\d+)/.exec(text6);
  return match?.[1] === void 0 ? void 0 : Number(match[1]);
};
var legacyIid = (raw, remote, fileKey) => {
  const hinted = hintedIid(raw["target"]);
  if (hinted !== void 0 && legacyStateKey(remote, hinted) === fileKey) return hinted;
  for (let iid = 1; iid <= MAX_IID; iid++) if (legacyStateKey(remote, iid) === fileKey) return iid;
  return void 0;
};
var convertLegacyState = (raw, jigKey, iid) => {
  const dropped = /* @__PURE__ */ new Set();
  const state = {};
  for (const [field, value] of Object.entries(raw)) {
    if (TOP_FIELDS.has(field)) state[field] = value;
    else if (field !== "degraded") dropped.add(field);
  }
  state["key"] = jigKey;
  state["target"] = String(iid);
  const tally = isObject6(raw["tally"]) ? { ...raw["tally"] } : {};
  const degraded = raw["degraded"];
  const movesDegraded = typeof degraded === "string" && degraded.trim() !== "" && tally["degraded"] === void 0;
  if (movesDegraded) tally["degraded"] = degraded;
  else if (degraded !== void 0) dropped.add("degraded");
  state["tally"] = tally;
  const findings = Array.isArray(raw["findings"]) ? raw["findings"] : [];
  state["findings"] = findings.map((finding) => {
    const kept = {};
    for (const [field, value] of Object.entries(isObject6(finding) ? finding : {})) {
      if (FINDING_FIELDS.has(field)) kept[field] = value;
      else dropped.add(`findings[].${field}`);
    }
    return kept;
  });
  return { state, dropped: [...dropped].sort() };
};
var finishedAt = (raw, path2) => {
  const stamp = isObject6(raw) && isObject6(raw["timings"]) ? raw["timings"]["finished_at"] : void 0;
  const parsed = typeof stamp === "string" ? Date.parse(stamp) : Number.NaN;
  return Number.isNaN(parsed) ? statSync17(path2).mtimeMs : parsed;
};
var readJson = (path2) => {
  try {
    return JSON.parse(readFileSync49(path2, "utf8"));
  } catch {
    return void 0;
  }
};
var sameJson = (left, right) => JSON.stringify(left) === JSON.stringify(right);
var importLegacyStates = (options) => {
  const { from, mainRoot, remote, dryRun } = options;
  if (!existsSync36(from)) throw new EnvironmentError(`no such directory ${toSlash(from)}`);
  const lines2 = [];
  let imported = 0;
  let skipped = 0;
  let other = 0;
  const skip = (label, reason) => {
    skipped++;
    lines2.push(`SKIP	${label}	${reason}`);
  };
  for (const name of readdirSync21(from).sort()) {
    const fileKey = LEGACY_FILE.exec(name)?.[2];
    if (fileKey === void 0) continue;
    const source2 = join56(from, name);
    const raw = readJson(source2);
    if (!isObject6(raw) || raw["remote"] !== remote) {
      other++;
      continue;
    }
    const iid = legacyIid(raw, remote, fileKey);
    if (iid === void 0) {
      skip(name, "no merge request number matches the file key");
      continue;
    }
    const label = `!${iid}	${name}`;
    try {
      parseReviewState(JSON.stringify(raw), name);
    } catch (error) {
      skip(label, error instanceof Error ? error.message : String(error));
      continue;
    }
    const destination = reviewStatePath(mainRoot, remote, String(iid));
    const { state, dropped } = convertLegacyState(raw, basename8(destination, ".json"), iid);
    if (existsSync36(destination)) {
      const current = readJson(destination);
      if (sameJson(current, state)) {
        skip(label, "already imported");
        continue;
      }
      if (current !== void 0 && finishedAt(current, destination) >= finishedAt(raw, source2)) {
        skip(label, `jig state ${toSlash(destination)} is as new or newer`);
        continue;
      }
      if (!dryRun) copyFileSync7(destination, `${destination}.bak-import-${(options.now ?? /* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}`);
    }
    if (!dryRun) {
      mkdirSync24(dirname22(destination), { recursive: true });
      writeFileSync23(destination, `${JSON.stringify(state, null, 2)}
`);
    }
    imported++;
    lines2.push(`${dryRun ? "WOULD IMPORT" : "IMPORTED"}	${label}	${toSlash(destination)}${dropped.length > 0 ? `	dropped ${dropped.join(", ")}` : ""}`);
  }
  lines2.push(`import-state: ${imported} ${dryRun ? "to import" : "imported"}, ${skipped} skipped, ${other} of other repositories (from ${toSlash(from)})`);
  return { lines: lines2, imported, skipped };
};

// src/review-cycle/verdict.ts
var OUTCOMES = ["returned", "ready", "approved", "held"];
var splitRefs = (refs) => refs.split(",").map((ref) => ref.trim()).filter((ref) => ref !== "");
var foldVerdicts = (outcomes) => {
  const byRef = /* @__PURE__ */ new Map();
  for (const { refs, outcome } of outcomes) {
    for (const ref of splitRefs(refs)) {
      byRef.set(ref, [...byRef.get(ref) ?? [], outcome]);
    }
  }
  const verdicts = /* @__PURE__ */ new Map();
  for (const [ref, list2] of byRef) {
    if (list2.includes("returned")) verdicts.set(ref, "returned");
    else if (list2.every((outcome) => outcome === "approved")) verdicts.set(ref, "none");
    else if (list2.every((outcome) => outcome === "ready" || outcome === "approved")) verdicts.set(ref, "ready");
    else verdicts.set(ref, void 0);
  }
  return verdicts;
};
var applyVerdicts = (adapter, verdicts, dryRun) => {
  const lines2 = [];
  for (const [ref, target] of verdicts) {
    if (target === void 0) {
      lines2.push({ ref, text: `${ref}: no transition (an MR of it was skipped, blocked or still open)`, failed: false });
      continue;
    }
    if (dryRun) {
      lines2.push({ ref, text: `${ref} \u2192 ${target} (dry run)`, failed: false });
      continue;
    }
    try {
      const output = adapter.transition(ref, target);
      lines2.push(...(output.length > 0 ? output : [`${ref} \u2192 ${target}`]).map((text6) => ({ ref, text: text6, failed: false })));
    } catch (error) {
      if (error instanceof BlockedRefError) lines2.push({ ref, text: `${ref}: ${error.message}`, failed: false });
      else if (error instanceof EnvironmentError) lines2.push({ ref, text: `${ref}: status not recorded, ${error.message}`, failed: true });
      else throw error;
    }
  }
  return lines2;
};

// src/review-cycle/review-cycle.ts
var USAGE8 = [
  "usage: jig review-cycle <subcommand>",
  "  queue [--adapter <path>] [--mr <!n|#n|url>] [--json]",
  "  state-path <mr> [--repo <dir>]",
  "  import-state [--from <dir>] [--repo <dir>] [--dry-run]",
  "  base-check [--adapter <path>]",
  "  spec <refs> [--adapter <path>]",
  "  reconcile <state-before|none> <tally-file|tally-json>",
  "  unresolved <mr> [--repo <dir>]",
  "  standing <mr> [--repo <dir>]",
  "  head <mr> [--reviewed <sha>] [--repo <dir>]",
  "  spec-hold <state> <spec>",
  "  withdraw <mr> <discussion-id>... [--repo <dir>]",
  "  merge <mr> <keep-discussion-id> <duplicate-discussion-id>... --note <file> [--repo <dir>]",
  "  verdict <refs>=<outcome>... [--adapter <path>] [--dry-run]"
].join("\n");
var UsageError2 = class extends Error {
};
var DEFAULT_WORKTREES_DIR = "..";
var worktreesOf = (dir2) => {
  try {
    return listWorktrees(dir2);
  } catch (error) {
    throw new EnvironmentError(error instanceof Error ? error.message : String(error));
  }
};
var repoContext = (dir2, exec) => {
  const remote = git(["remote", "get-url", "origin"], dir2);
  if (!remote.ok) throw new EnvironmentError(`no origin remote in ${toSlash(dir2)}`);
  const mainRoot = worktreesOf(dir2)[0]?.path;
  if (mainRoot === void 0) throw new EnvironmentError(`not a git repository: ${toSlash(dir2)}`);
  const config = loadConfig(mainRoot);
  if (config.error !== void 0) throw new EnvironmentError(`.jig/config.jsonc: ${config.error}`);
  const url = remote.stdout.trim();
  const forgeName = config.reviewCycle?.forge ?? detectForge(url);
  return {
    mainRoot,
    remote: url,
    forge: createForge(forgeName, exec, mainRoot),
    worktreesDir: config.slots?.worktreesDir ?? DEFAULT_WORKTREES_DIR
  };
};
var adapterFor = (repo, flag, deps) => {
  if (flag !== void 0) return scriptAdapter(resolveAdapterPath(flag, deps.cwd), deps.exec, repo.mainRoot);
  const reviewCycle = loadConfig(repo.mainRoot).reviewCycle;
  const configured = reviewCycle?.processAdapter;
  if (configured !== void 0) return scriptAdapter(resolveAdapterPath(configured, repo.mainRoot), deps.exec, repo.mainRoot);
  if (reviewCycle?.process !== void 0) {
    if (repo.forge.name !== "gitlab") throw new EnvironmentError(`reviewCycle.process needs GitLab; ${repo.forge.name} takes a processAdapter script`);
    return teamAdapter(reviewCycle.process, repo.forge, deps.exec, repo.mainRoot);
  }
  return defaultAdapter(repo.forge, repo.mainRoot);
};
var reviewWorktreePath = (repo, iid) => resolve25(repo.mainRoot, repo.worktreesDir, `${basename9(repo.mainRoot)}-review-${iid}`);
var fetched = (root, ref) => git(["fetch", "-q", "--no-tags", "origin", ref], root).ok ? git(["rev-parse", "FETCH_HEAD"], root).stdout.trim() : void 0;
var hasCommit = (root, sha) => git(["cat-file", "-e", `${sha}^{commit}`], root).ok || fetched(root, sha) !== void 0;
var hasReviewedDiff = (root, head, reviewedHash) => {
  const target = head.target === "" ? void 0 : fetched(root, head.target);
  if (target === void 0) return false;
  if (!hasCommit(root, head.sha)) return false;
  try {
    return diffHash(root, `${target}...${head.sha}`) === reviewedHash;
  } catch {
    return false;
  }
};
var occupancyOf = (repo, worktree) => {
  const entry = worktreesOf(repo.mainRoot).find((candidate) => samePath(candidate.path, worktree));
  if (entry !== void 0 && !entry.isPrunable) return "busy";
  if (entry !== void 0) git(["worktree", "prune"], repo.mainRoot);
  if (!existsSync37(worktree)) return "free";
  try {
    return readdirSync22(worktree).length === 0 ? "free" : "foreign";
  } catch {
    return "foreign";
  }
};
var judgeRow = (row, adapter, repos) => {
  try {
    const repo = repos(row.repoDir);
    const worktree = reviewWorktreePath(repo, row.iid);
    const occupancy = occupancyOf(repo, worktree);
    const pre = preDecision({ approved: row.approved, draft: row.draft, busy: occupancy === "busy" });
    if (pre?.kind === "skip") return { kind: "skip", row, reason: pre.reason, outcome: skipOutcome(pre.reason, 0), threads: void 0, lastCommit: void 0 };
    const staleRule = adapter.rules(row.refs).get("stale") === "on";
    const statePath2 = reviewStatePath(repo.mainRoot, repo.remote, String(row.iid));
    const state = readReviewState(statePath2);
    const me = repo.forge.me();
    const discussions = repo.forge.discussions(row.iid);
    const threads = threadFacts(discussions, me);
    const latestCommit = lastCommit(repo.forge.commitDates(row.iid));
    const reviewedSha = state?.lastReviewedSha;
    const head = needsHeadSha(threads, reviewedSha) ? repo.forge.head(row.iid) : void 0;
    const headSha = head?.sha;
    const reviewedDiff = head !== void 0 && head.sha !== reviewedSha && state?.diffHash !== void 0 && hasReviewedDiff(repo.mainRoot, head, state.diffHash);
    const decision = reviewDecision({ staleRule, threads, lastCommit: latestCommit, reviewedSha, headSha, reviewedDiff });
    if (decision.kind === "skip") {
      const blocking = state === void 0 ? 0 : standingBlocking(blockingFindings(state), discussions);
      return { kind: "skip", row, reason: decision.reason, outcome: skipOutcome(decision.reason, blocking), threads, lastCommit: latestCommit };
    }
    if (occupancy === "foreign") {
      return { kind: "blocked", row, reason: `${toSlash(worktree)} exists, is not a registered worktree and is not empty: remove it by hand, the cycle never deletes it` };
    }
    return {
      kind: "actionable",
      row,
      worktree,
      state: state === void 0 ? void 0 : statePath2,
      standing: state === void 0 ? 0 : standingFindings(state).length,
      threads,
      lastCommit: latestCommit
    };
  } catch (error) {
    if (error instanceof EnvironmentError || error instanceof BlockedRefError) return { kind: "blocked", row, reason: error.message };
    throw error;
  }
};
var facts = (threads, commit) => threads === void 0 ? "" : `	last_commit=${commit ?? "none"}	my_last_note=${threads.myLastNote ?? "none"}	my_unresolved=${threads.myUnresolved}`;
var formatEntry = (entry) => {
  const { row } = entry;
  const id = `${row.refs}	${toSlash(row.repoDir)}	${row.iid}`;
  switch (entry.kind) {
    case "actionable":
      return `ACTIONABLE	${id}	${row.sourceBranch}	${row.webUrl}	worktree=${toSlash(entry.worktree)}	state=${entry.state === void 0 ? "none" : toSlash(entry.state)}	standing=${entry.standing}${facts(entry.threads, entry.lastCommit)}`;
    case "skip":
      return `SKIP	${entry.reason}	${id}	${row.webUrl}	outcome=${entry.outcome}${facts(entry.threads, entry.lastCommit)}`;
    case "blocked":
      return `BLOCKED	${id}	${row.webUrl}	${entry.reason}`;
    default: {
      const unreachable = entry;
      return unreachable;
    }
  }
};
var skippedLine = (entries) => {
  const counts = SKIP_REASONS.map((reason) => [reason, entries.filter((entry) => entry.kind === "skip" && entry.reason === reason).length]).filter(
    ([, count]) => count > 0
  );
  const total = counts.reduce((sum, [, count]) => sum + count, 0);
  return total === 0 ? void 0 : `skipped: ${total} (${counts.map(([reason, count]) => `${reason} ${count}`).join(", ")})`;
};
var flagOptions = {
  adapter: { type: "string" },
  json: { type: "boolean" },
  repo: { type: "string" },
  from: { type: "string" },
  reviewed: { type: "string" },
  note: { type: "string" },
  "dry-run": { type: "boolean" },
  mr: { type: "string" }
};
var parse2 = (args) => {
  try {
    return parseArgs9({ args, options: flagOptions, allowPositionals: true, strict: true });
  } catch (error) {
    throw new UsageError2(error instanceof Error ? error.message : String(error));
  }
};
var mrNumber = (value) => {
  const match = /^!?(\d+)$/.exec(value ?? "");
  if (match?.[1] === void 0) throw new UsageError2(`expected a merge request number, got ${value ?? "nothing"}`);
  return Number(match[1]);
};
var MR_URL = /^(https?:\/\/[^?#]+?)\/(?:-\/)?(?:merge_requests|pull)\/(\d+)(?:[/?#].*)?$/i;
var parseMrRef = (value) => {
  const short2 = /^[!#](\d+)$/.exec(value);
  if (short2?.[1] !== void 0) return { iid: Number(short2[1]), project: void 0 };
  const url = MR_URL.exec(value);
  if (url?.[1] !== void 0 && url[2] !== void 0) return { iid: Number(url[2]), project: url[1].toLowerCase() };
  throw new UsageError2(`--mr takes !<n>, #<n> or a merge request URL, got ${value}`);
};
var isRow = (ref, home) => (row) => {
  if (row.iid !== ref.iid) return false;
  if (ref.project !== void 0) return MR_URL.exec(row.webUrl)?.[1]?.toLowerCase() === ref.project;
  return toSlash(resolve25(row.repoDir)).toLowerCase() === toSlash(resolve25(home.mainRoot)).toLowerCase();
};
var queue = (args, deps) => {
  const { values } = parse2(args);
  const only = values.mr === void 0 ? void 0 : parseMrRef(values.mr);
  const cache = /* @__PURE__ */ new Map();
  const repos = (dir2) => {
    const key = toSlash(resolve25(dir2)).toLowerCase();
    const known = cache.get(key);
    if (known !== void 0) return known;
    const repo = repoContext(dir2, deps.exec);
    cache.set(key, repo);
    return repo;
  };
  const home = repos(deps.cwd);
  const adapter = adapterFor(home, values.adapter, deps);
  const discovered = adapter.queue();
  const rows2 = only === void 0 ? discovered.rows : discovered.rows.filter(isRow(only, home));
  const notes = only === void 0 ? discovered.notes : [];
  const notWaiting = only !== void 0 && rows2.length === 0 ? `${values.mr ?? ""} is not in the review queue (${adapter.label}): it does not wait on you, nothing to do` : void 0;
  const entries = rows2.map((row) => judgeRow(row, adapter, repos));
  if (values.json === true) {
    deps.print(JSON.stringify({ adapter: adapter.label, warning: adapter.warning, entries, notes, ...notWaiting === void 0 ? {} : { notWaiting } }, null, 2));
    return 0;
  }
  if (adapter.warning !== void 0) deps.print(`WARNING	${adapter.warning}`);
  deps.print(`adapter: ${adapter.label}`);
  if (notWaiting !== void 0) deps.print(`NOT-WAITING	${notWaiting}`);
  entries.forEach((entry) => deps.print(formatEntry(entry)));
  notes.forEach((note) => deps.print(`NOTE	${note.refs}	${note.text}`));
  const skipped = skippedLine(entries);
  if (skipped !== void 0) deps.print(skipped);
  return 0;
};
var statePath = (args, deps) => {
  const { values, positionals } = parse2(args);
  const repo = repoContext(resolve25(deps.cwd, values.repo ?? "."), deps.exec);
  deps.print(toSlash(reviewStatePath(repo.mainRoot, repo.remote, String(mrNumber(positionals[0])))));
  return 0;
};
var importState = (args, deps) => {
  const { values, positionals } = parse2(args);
  if (positionals.length > 0) throw new UsageError2(`import-state takes no positional arguments, got ${positionals.join(" ")}`);
  const repo = repoContext(resolve25(deps.cwd, values.repo ?? "."), deps.exec);
  const dryRun = values["dry-run"] === true;
  const probe = toSlash(relative11(repo.mainRoot, reviewStatePath(repo.mainRoot, repo.remote, "0")));
  if (!dryRun && !git(["check-ignore", "-q", probe], repo.mainRoot).ok) {
    throw new EnvironmentError(`${probe} is not gitignored in ${toSlash(repo.mainRoot)}: ignore .jig/runs/ first`);
  }
  const from = values.from === void 0 ? defaultImportDir() : resolve25(deps.cwd, values.from);
  importLegacyStates({ from, mainRoot: repo.mainRoot, remote: repo.remote, dryRun }).lines.forEach((line) => deps.print(line));
  return 0;
};
var baseCheck = (args, deps) => {
  const { values } = parse2(args);
  adapterFor(repoContext(deps.cwd, deps.exec), values.adapter, deps).baseCheck().forEach((line) => deps.print(line));
  return 0;
};
var spec = (args, deps) => {
  const { values, positionals } = parse2(args);
  const [refs] = positionals;
  if (refs === void 0) throw new UsageError2("spec needs <refs>");
  const path2 = adapterFor(repoContext(deps.cwd, deps.exec), values.adapter, deps).spec(refs);
  if (path2 !== void 0) deps.print(path2);
  return 0;
};
var readText5 = (path2) => {
  try {
    return readFileSync50(path2, "utf8");
  } catch (error) {
    throw new EnvironmentError(`${path2}: ${error instanceof Error ? error.message : String(error)}`);
  }
};
var reconcileCommand = (args, deps) => {
  const { positionals } = parse2(args);
  const [beforePath, tallyArg] = positionals;
  if (beforePath === void 0 || tallyArg === void 0) throw new UsageError2("reconcile needs <state-before|none> <tally>");
  const tally = parseTally(tallyArg.trim().startsWith("{") ? tallyArg : readText5(resolve25(deps.cwd, tallyArg)));
  const before = beforePath === "none" ? void 0 : parseReviewState(readText5(resolve25(deps.cwd, beforePath)), beforePath);
  const result = reconcile(before, tally);
  if (result.kind === "ok") {
    deps.print(`OK	standing=${result.standing}	accounted=${result.accounted}`);
    return 0;
  }
  deps.print(`BLOCKED	${result.reason}`);
  if (result.firstRun) deps.print("first run: delete the state file this run wrote, so the next run is a full review again");
  return 1;
};
var unresolved = (args, deps) => {
  const { values, positionals } = parse2(args);
  const repo = repoContext(resolve25(deps.cwd, values.repo ?? "."), deps.exec);
  deps.print(String(countUnresolved(repo.forge.discussions(mrNumber(positionals[0])))));
  return 0;
};
var standing = (args, deps) => {
  const { values, positionals } = parse2(args);
  const iid = mrNumber(positionals[0]);
  const repo = repoContext(resolve25(deps.cwd, values.repo ?? "."), deps.exec);
  const state = readReviewState(reviewStatePath(repo.mainRoot, repo.remote, String(iid)));
  deps.print(String(state === void 0 ? 0 : standingBlocking(blockingFindings(state), repo.forge.discussions(iid))));
  return 0;
};
var commitsBetween = (root, from, to) => {
  if (!hasCommit(root, from) || !hasCommit(root, to)) return "unknown";
  const count = git(["rev-list", "--count", `${from}..${to}`], root);
  return count.ok ? count.stdout.trim() : "unknown";
};
var headCommand = (args, deps) => {
  const { values, positionals } = parse2(args);
  const iid = mrNumber(positionals[0]);
  const repo = repoContext(resolve25(deps.cwd, values.repo ?? "."), deps.exec);
  const reviewed = values.reviewed ?? readReviewState(reviewStatePath(repo.mainRoot, repo.remote, String(iid)))?.lastReviewedSha;
  if (reviewed === void 0) throw new UsageError2(`head needs --reviewed <sha>: no last_reviewed_sha in the state of !${iid}`);
  const head = repo.forge.head(iid).sha;
  if (head === reviewed) {
    deps.print(`UNCHANGED	${head}`);
    return 0;
  }
  deps.print(`MOVED	${reviewed}	${head}	commits=${commitsBetween(repo.mainRoot, reviewed, head)}`);
  return 1;
};
var specHoldCommand = (args, deps) => {
  const { positionals } = parse2(args);
  const [state, specFile] = positionals;
  if (state === void 0 || specFile === void 0) throw new UsageError2("spec-hold needs <state> <spec>");
  const parsed = parseReviewState(readText5(resolve25(deps.cwd, state)), state);
  specHold(parsed, readText5(resolve25(deps.cwd, specFile))).forEach((id) => deps.print(id));
  return 0;
};
var withdraw = (args, deps) => {
  const { values, positionals } = parse2(args);
  const [mr, ...ids] = positionals;
  const iid = mrNumber(mr);
  if (ids.length === 0) throw new UsageError2("withdraw needs at least one discussion id");
  const repo = repoContext(resolve25(deps.cwd, values.repo ?? "."), deps.exec);
  const path2 = reviewStatePath(repo.mainRoot, repo.remote, String(iid));
  const me = repo.forge.me();
  const gone = [];
  const writeState2 = () => {
    const count = withdrawFromState(path2, gone);
    deps.print(existsSync37(path2) ? `state: ${toSlash(path2)} \xB7 findings withdrawn: ${count}` : "state: none");
  };
  try {
    for (const id of ids) {
      const discussion = repo.forge.discussion(iid, id);
      if (discussion === void 0) {
        gone.push(id);
        deps.print(`MISSING ${id}`);
        continue;
      }
      const notes = discussion.notes.filter((note) => !note.system);
      const other = notes.find((note) => note.author !== me);
      if (other !== void 0) {
        deps.print(`REFUSED ${id} reply by ${other.author}, a human decides`);
        continue;
      }
      if (notes.length === 0) {
        deps.print(`REFUSED ${id} no note of mine`);
        continue;
      }
      for (const note of [...notes].reverse()) repo.forge.deleteNote(iid, note.id);
      gone.push(id);
      deps.print(`DELETED ${id} ${notes.length}`);
    }
  } catch (error) {
    writeState2();
    throw error;
  }
  writeState2();
  return 0;
};
var merge = (args, deps) => {
  const { values, positionals } = parse2(args);
  const [mr, keep, ...duplicates] = positionals;
  const iid = mrNumber(mr);
  if (keep === void 0 || duplicates.length === 0) throw new UsageError2("merge needs <keep-discussion-id> and at least one duplicate discussion id");
  if (values.note === void 0) throw new UsageError2("merge needs --note <file>: the reply each duplicate thread gets before it is resolved");
  const note = readText5(resolve25(deps.cwd, values.note)).trim();
  if (note === "") throw new UsageError2(`merge: ${values.note} is empty`);
  const repo = repoContext(resolve25(deps.cwd, values.repo ?? "."), deps.exec);
  if (repo.forge.discussion(iid, keep) === void 0) throw new EnvironmentError(`no thread ${keep} on !${iid} to keep`);
  const path2 = reviewStatePath(repo.mainRoot, repo.remote, String(iid));
  const me = repo.forge.me();
  const merged2 = [];
  const writeState2 = () => {
    const count = mergeInState(path2, merged2);
    deps.print(existsSync37(path2) ? `state: ${toSlash(path2)} \xB7 findings merged: ${count}` : "state: none");
  };
  try {
    for (const id of duplicates) {
      const discussion = repo.forge.discussion(iid, id);
      if (discussion === void 0) {
        deps.print(`MISSING ${id}`);
        continue;
      }
      const opening = discussion.notes.find((item) => !item.system);
      if (opening === void 0 || opening.author !== me) {
        deps.print(`REFUSED ${id} opened by ${opening?.author ?? "nobody"}, not by you`);
        continue;
      }
      repo.forge.reply(iid, id, note);
      repo.forge.resolve(iid, id);
      merged2.push(id);
      deps.print(`MERGED ${id} \u2192 ${keep}`);
    }
  } catch (error) {
    writeState2();
    throw error;
  }
  writeState2();
  return 0;
};
var HELD_ALIASES = /* @__PURE__ */ new Set(["skipped", "blocked", "stale", "unchanged", "draft", "busy", "open"]);
var isOutcome = (word) => OUTCOMES.includes(word);
var parseOutcome = (arg) => {
  const split = arg.lastIndexOf("=");
  const refs = arg.slice(0, split);
  const word = arg.slice(split + 1);
  if (split <= 0) throw new UsageError2(`expected <refs>=<outcome>, got ${arg}`);
  if (isOutcome(word)) return { refs, outcome: word };
  if (HELD_ALIASES.has(word)) return { refs, outcome: "held" };
  throw new UsageError2(`unknown outcome ${word}: expected ${OUTCOMES.join(", ")} or ${[...HELD_ALIASES].join(", ")}`);
};
var verdict = (args, deps) => {
  const { values, positionals } = parse2(args);
  if (positionals.length === 0) throw new UsageError2("verdict needs <refs>=<outcome>...");
  const outcomes = positionals.map(parseOutcome);
  const adapter = adapterFor(repoContext(deps.cwd, deps.exec), values.adapter, deps);
  const lines2 = applyVerdicts(adapter, foldVerdicts(outcomes), values["dry-run"] === true);
  lines2.forEach((line) => deps.print(line.text));
  return lines2.some((line) => line.failed) ? 3 : 0;
};
var subcommands = /* @__PURE__ */ new Map([
  ["queue", queue],
  ["state-path", statePath],
  ["import-state", importState],
  ["base-check", baseCheck],
  ["spec", spec],
  ["reconcile", reconcileCommand],
  ["unresolved", unresolved],
  ["standing", standing],
  ["head", headCommand],
  ["spec-hold", specHoldCommand],
  ["withdraw", withdraw],
  ["merge", merge],
  ["verdict", verdict]
]);
var runReviewCycleWith = (args, deps) => {
  const [name, ...rest] = args;
  const subcommand = name === void 0 ? void 0 : subcommands.get(name);
  if (subcommand === void 0) {
    process.stderr.write(`${USAGE8}
`);
    return 2;
  }
  try {
    return subcommand(rest, deps);
  } catch (error) {
    if (error instanceof UsageError2) {
      process.stderr.write(`jig review-cycle ${name}: ${error.message}
${USAGE8}
`);
      return 2;
    }
    if (error instanceof EnvironmentError || error instanceof BlockedRefError) {
      process.stderr.write(`ERROR ${error.message}
`);
      return error.exitCode;
    }
    throw error;
  }
};
var runReviewCycle = (args) => runReviewCycleWith(args, { exec: spawnExec, cwd: process.cwd(), print: (line) => process.stdout.write(`${line}
`) });

// src/mr/status.ts
var openThreads = (discussions) => discussions.filter((discussion) => {
  const notes = discussion.notes.filter((note) => !note.system);
  return notes.length > 0 && notes.some((note) => note.resolvable) && !notes.some((note) => note.resolved);
});
var lastAuthor = (discussion) => discussion.notes.filter((note) => !note.system).at(-1)?.author ?? "";
var requestStatus = (request, discussions, me) => {
  const open = openThreads(discussions);
  const threadsForYou = open.filter((thread) => lastAuthor(thread) !== me).map((thread) => thread.id);
  const threadsForReviewer = open.filter((thread) => lastAuthor(thread) === me).map((thread) => thread.id);
  const blockers = [
    ...request.conflict ? [{ kind: "conflict" }] : [],
    ...threadsForYou.length > 0 ? [{ kind: "threads", ids: threadsForYou }] : [],
    ...request.ci === "failing" ? [{ kind: "ci-failing" }] : [],
    ...request.ci === "pending" ? [{ kind: "ci-pending" }] : []
  ];
  const yours = blockers.some((blocker) => blocker.kind !== "ci-pending");
  const next = yours ? "you" : request.ci === "pending" ? "ci" : threadsForReviewer.length > 0 ? "reviewer" : "merge";
  const { iid, title, webUrl, sourceBranch, targetBranch, draft, ci, conflict } = request;
  return { iid, title, webUrl, sourceBranch, targetBranch, draft, ci, conflict, threadsForYou, threadsForReviewer, blockers, next };
};
var BLOCKER_TEXT = {
  conflict: () => "conflict with the target branch",
  threads: (blocker) => `${blocker.kind === "threads" ? blocker.ids.length : 0} thread(s) wait for you`,
  "ci-failing": () => "CI failed",
  "ci-pending": () => "CI is running"
};
var MAX_ROUNDS = 3;
var formatStatus = (statuses) => statuses.length === 0 ? "no open merge requests of yours\n" : statuses.map((status) => {
  const head = `!${status.iid} ${status.title}${status.draft ? " (draft)" : ""} -> ${status.targetBranch}: next ${status.next}`;
  const returned = status.returned === true ? [`  - returned to you (${status.refs}), round ${status.rounds + 1} of ${MAX_ROUNDS}`] : [];
  const lines2 = status.blockers.map((blocker) => `  - ${BLOCKER_TEXT[blocker.kind](blocker)}`);
  const waiting = status.threadsForReviewer.length > 0 ? [`  - ${status.threadsForReviewer.length} answered thread(s) wait for the reviewer`] : [];
  return [head, ...returned, ...lines2, ...waiting, `  ${status.webUrl}`].join("\n");
}).join("\n") + "\n";
var roundsOf = (mainRoot, iid) => readJournal(mainRoot).filter((entry) => entry.kind === "handback" && entry.rule === String(iid)).length;
var sameDir2 = (a, b) => toSlash(a).toLowerCase() === toSlash(b).toLowerCase();
var returnedRows = (adapter, mainRoot) => adapter.authorQueue()?.rows.filter((row) => sameDir2(row.repoDir, mainRoot));
var mrStatus = (repo, adapter) => {
  const me = repo.forge.me();
  const returned = returnedRows(adapter, repo.mainRoot);
  const declineReplies = loadConfig(repo.mainRoot).reviewCycle?.declineReplies ?? "post";
  return repo.forge.ownRequests().map((request) => {
    const row = returned?.find((candidate) => candidate.iid === request.iid);
    return {
      ...requestStatus(request, repo.forge.discussions(request.iid), me),
      refs: row?.refs ?? `!${request.iid}`,
      returned: returned === void 0 ? null : row !== void 0,
      rounds: roundsOf(repo.mainRoot, request.iid),
      declineReplies
    };
  });
};
var handBack = (repo, adapter, iid) => {
  const refs = returnedRows(adapter, repo.mainRoot)?.find((row) => row.iid === iid)?.refs ?? `!${iid}`;
  const results = refs.split(",").map((ref) => adapter.handback(ref.trim()));
  const isConfigured = results.every((lines3) => lines3 !== void 0);
  const round = roundsOf(repo.mainRoot, iid) + 1;
  const lines2 = isConfigured ? results.flatMap((result) => result ?? []) : [`handback is not configured: the process adapter (${adapter.label}) has no handback op, so the reviewers of !${iid} are not told; say so in the reply`];
  appendJournal(repo.mainRoot, { session: "cli", agent: MAIN_AGENT, kind: "handback", tool: "jig", rule: String(iid), message: `round ${round}: ${lines2.join("; ")}` });
  const next = round >= MAX_ROUNDS ? `if !${iid} comes back again, stop and ask the person instead of fixing` : `!${iid} may come back ${MAX_ROUNDS - round} more time(s)`;
  return { configured: isConfigured, lines: [...lines2, `round ${round} of ${MAX_ROUNDS}: ${next}`], round, maxRounds: MAX_ROUNDS };
};
var USAGE9 = "usage: jig mr status [--json] | jig mr handback <iid> [--json]";
var runMr = (args, exec = spawnExec) => {
  const [sub, ...rest] = args;
  const { values, positionals } = parseArgs10({ args: rest, options: { json: { type: "boolean" } }, allowPositionals: true, strict: true });
  const iid = Number(positionals[0]);
  const isUsage = sub === "handback" ? positionals.length !== 1 || !(Number.isInteger(iid) && iid > 0) : sub !== "status" || positionals.length > 0;
  if (isUsage) {
    process.stderr.write(`jig: ${USAGE9}
`);
    return 2;
  }
  try {
    const cwd = process.cwd();
    const repo = repoContext(cwd, exec);
    const adapter = adapterFor(repo, void 0, { cwd, exec });
    if (sub === "handback") {
      const result = handBack(repo, adapter, iid);
      process.stdout.write(values.json === true ? `${JSON.stringify(result, null, 2)}
` : `${result.lines.join("\n")}
`);
      return 0;
    }
    const statuses = mrStatus(repo, adapter);
    process.stdout.write(values.json === true ? `${JSON.stringify(statuses, null, 2)}
` : formatStatus(statuses));
    return 0;
  } catch (error) {
    if (!(error instanceof EnvironmentError) && !(error instanceof BlockedRefError)) throw error;
    process.stderr.write(`jig: ${error.message}
`);
    return error.exitCode;
  }
};

// src/review/route.ts
import { readFileSync as readFileSync51 } from "node:fs";
import { parseArgs as parseArgs11 } from "node:util";
var FORGE_CONTEXT_LINES = 3;
var gitOut2 = (root, args) => {
  const result = git(args, root);
  if (!result.ok) throw new Error(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout;
};
var parseDiff = (patch) => {
  const files = /* @__PURE__ */ new Map();
  let current;
  for (const line of patch.split("\n")) {
    const header = /^\+\+\+ (?:b\/)?(.*)$/.exec(line);
    if (header !== null) {
      const path2 = header[1] ?? "";
      current = path2 === "/dev/null" ? void 0 : { shown: /* @__PURE__ */ new Set(), changed: /* @__PURE__ */ new Set() };
      if (current !== void 0) files.set(path2, current);
      continue;
    }
    if (current === void 0 || line.startsWith("--- ")) continue;
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk !== null) {
      const start = Number(hunk[1]);
      const length = hunk[2] === void 0 ? 1 : Number(hunk[2]);
      for (let offset = 0; offset < length; offset++) current.shown.add(start + offset);
    } else if (line.startsWith("+") || line.startsWith("-")) {
      current.changed.add(line.slice(1).trim());
    }
  }
  return files;
};
var fileAt = (root, sha, path2) => {
  const result = git(["show", `${sha}:${path2}`], root);
  return result.ok ? result.stdout.split("\n").map((line) => line.trim()) : void 0;
};
var hasUnpostedDeepening = (state) => state.deepening !== void 0 && state.deepening !== null && (state.deepening.discussion_id ?? void 0) === void 0;
var isPostable = (finding, held) => !held.has(finding.id ?? "") && (finding.status === "optional" || finding.status === "open" && (finding.discussion_id ?? void 0) === void 0);
var routeFindings = (root, state, base, head, hold = []) => {
  const diff = parseDiff(gitOut2(root, ["-c", "core.quotePath=false", "diff", "--no-color", "--no-ext-diff", "-M", `-U${FORGE_CONTEXT_LINES}`, `${base}...${head}`]));
  const held = new Set(hold);
  const isProvenCause = (finding, cause) => {
    const causeFile = cause.file === void 0 ? void 0 : diff.get(cause.file);
    if (causeFile === void 0 || cause.diff_line === void 0 || cause.victim_line === void 0 || finding.file === void 0) return false;
    return causeFile.changed.has(cause.diff_line.trim()) && (fileAt(root, head, finding.file)?.includes(cause.victim_line.trim()) ?? false);
  };
  const routeOf = (finding) => {
    const severity = finding.status === "optional" ? "optional" : finding.severity ?? "?";
    const at2 = `${finding.file ?? "?"}:${finding.line ?? "?"}`;
    const item = { id: finding.id ?? at2, severity, at: at2 };
    if (finding.status === "optional") return { route: "fyi", ...item };
    const file = finding.file === void 0 ? void 0 : diff.get(finding.file);
    if (file !== void 0) return { route: finding.line !== void 0 && file.shown.has(finding.line) ? "thread" : "discussion", ...item };
    const cause = finding.caused_by ?? void 0;
    if (cause !== void 0 && isProvenCause(finding, cause)) return { route: "promoted", ...item, at: `${cause.file}:${cause.line ?? "?"}`, victim: at2 };
    return { route: finding.severity === "Important" ? "discussion" : "fyi", ...item };
  };
  const findings = state.findings ?? [];
  const postable = findings.filter((finding) => isPostable(finding, held));
  const isSpec = (finding) => finding.category === "spec" && finding.status !== "optional";
  const routed = postable.filter((finding) => !isSpec(finding)).map(routeOf);
  const spec2 = postable.filter(isSpec).map(routeOf);
  if (spec2.length > 0) {
    const openThread = findings.find((finding) => isSpec(finding) && finding.status === "open" && (finding.discussion_id ?? void 0) !== void 0);
    const ordered = [...spec2].sort((a, b) => Number(b.severity === "Important") - Number(a.severity === "Important"));
    const lead = openThread === void 0 ? ordered.find((item) => item.route === "thread") ?? ordered[0] : void 0;
    const leadId = openThread?.id ?? lead?.id ?? "";
    for (const item of lead === void 0 ? ordered : [lead, ...ordered.filter((other) => other !== lead)]) {
      if (item === lead) {
        const heaviest = spec2.some((other) => other.severity === "Important") ? "Important" : item.severity;
        routed.push({ route: item.route === "thread" ? "thread" : "discussion", id: item.id, severity: heaviest, at: item.victim ?? item.at });
      } else {
        routed.push({ route: "spec-item", id: item.id, severity: item.severity, at: item.at, lead: leadId });
      }
    }
  }
  return hasUnpostedDeepening(state) ? [...routed, { route: "discussion", id: "deepening", severity: "deepening", at: "" }] : routed;
};
var ROUTES = ["thread", "promoted", "discussion", "spec-item", "fyi"];
var formatRoutes = (routed) => [
  ...routed.map(
    (item) => [item.route, item.id, item.severity, item.at, ...item.victim === void 0 ? [] : [`victim ${item.victim}`], ...item.lead === void 0 ? [] : [`lead ${item.lead}`]].join("	")
  ),
  `routes: ${ROUTES.map((route2) => `${routed.filter((item) => item.route === route2).length} ${route2}`).join(" \xB7 ")}`
];
var USAGE10 = "usage: jig review route <state file> <base_sha> <head_sha> [--hold <id>]...";
var runReviewRoute = (args) => {
  const { values, positionals } = parseArgs11({ args, options: { hold: { type: "string", multiple: true } }, allowPositionals: true, strict: true });
  const [path2, base, head] = positionals;
  if (path2 === void 0 || base === void 0 || head === void 0 || positionals.length > 3) throw new Error(USAGE10);
  const state = JSON.parse(readFileSync51(path2, "utf8"));
  process.stdout.write(`${formatRoutes(routeFindings(process.cwd(), state, base, head, values.hold ?? [])).join("\n")}
`);
  return 0;
};

// src/review/glossary-avoid.ts
import { readFileSync as readFileSync52 } from "node:fs";
import { join as join57 } from "node:path";
var AVOID_MARKER = /(?:^|[\s(|>*_-])[_*]{0,2}(?:avoid|не\s+использовать|избегать)[_*]{0,2}\s*:\s*[_*]{0,2}/iu;
var isMarkdown2 = createMatcher(["**/*.md"]);
var wordsOf = (text6) => (text6.match(/[\p{L}\p{N}]+/gu) ?? []).flatMap((token) => token.split(new RegExp("(?<=\\p{Ll})(?=\\p{Lu})|(?<=\\p{Lu})(?=\\p{Lu}\\p{Ll})", "u"))).map((word) => word.toLowerCase());
var cleanTerm = (raw) => raw.replace(/\([^)]*\)/g, "").replace(/[`"'«»“”*_]/g, " ").replace(/\s+/g, " ").replace(/[.:]+$/, "").trim();
var avoidTerms = (text6) => text6.split(/\r?\n/).flatMap((source2, index) => {
  const marker = AVOID_MARKER.exec(source2);
  if (marker === null) return [];
  return source2.slice(marker.index + marker[0].length).split(/[,;/]/).map(cleanTerm).filter((word) => word !== "").map((word) => ({ word, words: wordsOf(word), line: index + 1, quote: source2.trim() })).filter((term) => term.words.length > 0);
});
var holds = (haystack, needle) => haystack.some((_, start) => needle.every((word, offset) => haystack[start + offset] === word));
var addedLines = (root, mergeBase, paths) => {
  const result = git(["-c", "core.quotePath=false", "diff", "-U0", "--no-color", "--no-ext-diff", mergeBase, ...paths.length > 0 ? ["--", ...paths] : []], root);
  if (!result.ok) throw new Error(`git diff ${mergeBase} failed: ${result.stderr.trim()}`);
  const lines2 = [];
  let file;
  let next = 0;
  for (const raw of result.stdout.split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (line.startsWith("+++ ")) {
      const path2 = line.slice(4);
      file = path2 === "/dev/null" ? void 0 : path2.replace(/^b\//, "");
    } else if (line.startsWith("@@")) {
      next = Number(/\+(\d+)/.exec(line)?.[1] ?? 0);
    } else if (line.startsWith("+") && file !== void 0) {
      lines2.push({ file, line: next, text: line.slice(1) });
      next += 1;
    }
  }
  return lines2;
};
var covers3 = (scope2, file) => scope2 === "" || file.startsWith(`${scope2}/`);
var glossaryAvoidHits = (root, mergeBase, paths, inputs) => {
  const glossaries = inputs.glossaries.map((path2) => ({ path: path2, scope: inputs.scopes[path2] ?? "", terms: avoidTerms(readFileSync52(join57(root, path2), "utf8")) }));
  if (glossaries.every((glossary) => glossary.terms.length === 0)) return [];
  const hits2 = /* @__PURE__ */ new Map();
  for (const added of addedLines(root, mergeBase, paths)) {
    if (isMarkdown2(added.file) || isUnreviewed(added.file)) continue;
    const words = wordsOf(added.text);
    for (const glossary of glossaries) {
      if (!covers3(glossary.scope, added.file)) continue;
      for (const term of glossary.terms) {
        if (!holds(words, term.words)) continue;
        const key = `${added.file}\0${glossary.path}\0${term.line}\0${term.word}`;
        const hit = hits2.get(key);
        if (hit === void 0) hits2.set(key, { file: added.file, line: added.line, lines: 1, word: term.word, glossary: glossary.path, glossaryLine: term.line, quote: term.quote });
        else hit.lines += 1;
      }
    }
  }
  return [...hits2.values()];
};

// src/review/rules.ts
var reviewInputs = (root, base, paths, env) => {
  const { mergeBase } = resolveBase(root, base, "review rules", paths);
  const inputs = ruleDocuments(root, changedPaths(root, mergeBase, paths), env);
  return { ...inputs, avoid: glossaryAvoidHits(root, mergeBase, paths, inputs) };
};
var avoidLine = (hit) => `avoid ${hit.file}:${hit.line} ${hit.word}${hit.lines > 1 ? ` (${hit.lines} lines)` : ""} \xB7 ${hit.glossary}:${hit.glossaryLine} ${hit.quote}`;
var USAGE11 = "usage: jig review rules [<base>] [-- <pathspec>...]";
var runReviewRules = (args) => {
  const split = splitPathspec(args);
  if (split.options.length > 1) throw new Error(USAGE11);
  const root = gitToplevel(process.cwd());
  if (root === void 0) throw new Error("not inside a git repository");
  const paths = toRootPaths(root, process.cwd(), split.paths ?? []);
  const inputs = reviewInputs(root, split.options[0] ?? "", paths, process.env);
  const scope2 = (path2) => inputs.scopes[path2] === "" ? "" : ` \xB7 scope ${inputs.scopes[path2]}/`;
  const output = [
    ...inputs.indexes.map((path2) => `index ${path2}${scope2(path2)}`),
    ...inputs.standards.map((path2) => `standard ${path2}${scope2(path2)}`),
    ...inputs.glossaries.map((path2) => `glossary ${path2}${scope2(path2)}`),
    ...inputs.avoid.map(avoidLine)
  ];
  process.stdout.write(`${output.join("\n")}
`);
  return 0;
};

// src/review/state-summary.ts
import { readFileSync as readFileSync53 } from "node:fs";
var SUMMARY_WIDTH = 100;
var SHA_WIDTH = 12;
var short = (value, width) => {
  if (value === void 0) return "-";
  return value.length > width ? `${value.slice(0, width - 1)}\u2026` : value;
};
var deepeningWord = (state) => {
  if (state.deepening === void 0 || state.deepening === null) return "no";
  return hasUnpostedDeepening(state) ? "yes" : "posted";
};
var postableLine = (findings, deepening) => {
  const unposted = findings.filter((finding) => finding.status === "open" && finding.discussion_id === void 0).length;
  const optional = findings.filter((finding) => finding.status === "optional").length;
  return `postable: ${unposted} open without a thread \xB7 ${optional} optional \xB7 deepening ${deepening}`;
};
var summarizeState = (state) => {
  const findings = state.findings ?? [];
  const byStatus = /* @__PURE__ */ new Map();
  findings.forEach((finding) => byStatus.set(finding.status ?? "?", (byStatus.get(finding.status ?? "?") ?? 0) + 1));
  const tally = Object.entries(state.tally ?? {}).filter(([, count]) => count > 0).map(([name, count]) => `${name} ${count}`).join(", ");
  return [
    `key ${state.key ?? "-"} \xB7 target ${state.target ?? "-"} \xB7 runs ${state.runs ?? 0} \xB7 base ${short(state.base_sha, SHA_WIDTH)} \xB7 last reviewed ${short(state.last_reviewed_sha, SHA_WIDTH)} \xB7 diff hash ${short(state.diff_hash, SHA_WIDTH)}`,
    `tally: ${tally === "" ? "all zero" : tally}`,
    postableLine(findings, deepeningWord(state)),
    `findings: ${findings.length}${byStatus.size > 0 ? ` (${[...byStatus.entries()].map(([status, count]) => `${status} ${count}`).join(", ")})` : ""} \xB7 deepening ${state.deepening === void 0 ? "no" : "yes"}`,
    ...findings.map(
      (finding) => `  ${finding.status ?? "?"} \xB7 ${finding.severity ?? "?"} \xB7 angle ${finding.angle ?? "?"} \xB7 ${finding.file ?? "?"}:${finding.line ?? "?"} \xB7 thread ${short(finding.discussion_id, SHA_WIDTH)} \xB7 ${finding.id ?? "?"} \xB7 ${short(finding.summary, SUMMARY_WIDTH)}`
    )
  ].join("\n");
};
var runReviewState = (args) => {
  const [path2] = args;
  if (path2 === void 0 || args.length > 1) throw new Error("usage: jig review state <state file>");
  process.stdout.write(`${summarizeState(JSON.parse(readFileSync53(path2, "utf8")))}
`);
  return 0;
};

// src/review/review.ts
var SUBCOMMANDS = /* @__PURE__ */ new Map([
  ["cost", runReviewCost],
  ["route", runReviewRoute],
  ["rules", runReviewRules],
  ["state", runReviewState]
]);
var runReview = (args) => {
  const [sub, ...rest] = args;
  const command = sub === void 0 ? void 0 : SUBCOMMANDS.get(sub);
  if (command === void 0) throw new Error(`usage: jig review <${[...SUBCOMMANDS.keys()].join("|")}> ...`);
  return command(rest);
};

// src/review/handoff-cli.ts
import { readFileSync as readFileSync54 } from "node:fs";
import { setTimeout as sleep2 } from "node:timers/promises";
import { parseArgs as parseArgs12 } from "node:util";
var USAGE12 = "usage: jig review-handoff [--berth [--project <name> | --coordinator <id>]] select | bind --berth | request <run> <base> | list | claim <id> | status <id> | wait <id> [--seconds N] | complete <id> <claim-token> < signed-review.json (standalone: --reviewer-id <id>, and --reviewer external for request)";
var KEY = "JIG_EXTERNAL_REVIEW_PUBLIC_KEY";
var write = (value) => process.stdout.write(`${JSON.stringify(value)}
`);
var reviewerOf = (root, override) => {
  if (override !== void 0) {
    for (const candidate of FACTORY_REVIEWERS) if (candidate === override) return candidate;
    throw new Error("reviewer must be jig or external");
  }
  const config = loadConfig(root);
  if (config.error) throw new Error(config.error);
  return config.factory?.reviewer ?? "jig";
};
var runReviewHandoff = async (args) => {
  const { positionals, values } = parseArgs12({ args, allowPositionals: true, options: {
    reviewer: { type: "string" },
    "reviewer-id": { type: "string" },
    seconds: { type: "string" },
    berth: { type: "boolean" },
    project: { type: "string" },
    coordinator: { type: "string" }
  } });
  const [command, first, second, extra] = positionals;
  if (command === void 0 || extra !== void 0) throw new Error(USAGE12);
  const root = gitToplevel(process.cwd());
  if (!root) throw new Error("not inside a git repository");
  if (values.project !== void 0 && values.berth !== true) throw new Error("project requires --berth");
  if (values.berth && (values.reviewer !== void 0 || values["reviewer-id"] !== void 0)) throw new Error("do not override the reviewer selected in Berth");
  const coordinator = values.coordinator;
  const workerCommand = ["list", "claim", "status", "complete"].includes(command);
  if (values.berth && workerCommand && coordinator === void 0) throw new Error("Berth worker commands require --coordinator");
  if (coordinator !== void 0 && (values.berth !== true || values.project !== void 0 || !/^[A-Za-z0-9_-]{1,128}$/.test(coordinator) || !workerCommand)) {
    throw new Error("coordinator requires --berth and a worker command: list, claim, status, complete");
  }
  const activeRun = process.env["BERTH_AGENT_ID"];
  const activeCommand = command === "bind" || command === "request" || command === "wait";
  if (values.berth && activeCommand && (!activeRun || values.project !== void 0)) {
    throw new Error("bind, request and wait require the current pinned Berth coordinator");
  }
  const pin = coordinator ?? (activeCommand ? activeRun : void 0);
  const route2 = !values.berth ? void 0 : pin ? pinnedBerthReviewRoute(root, pin) : readBerthReviewRoute(root, values.project);
  if (command === "select" && first === void 0 && values.seconds === void 0 && values["reviewer-id"] === void 0) {
    write(route2 ? { reviewer: route2.executor === "external" ? "external" : "jig", profile: route2.profile, reviewerId: route2.reviewerId, reviewerName: route2.reviewerName, configured: route2.executor === "cli" || Boolean(route2.publicKey && route2.reviewerId) } : { reviewer: reviewerOf(root, values.reviewer) });
    return 0;
  }
  if (command === "bind") {
    if (!activeRun || route2?.profile !== "lite" || first !== void 0 || values.seconds !== void 0) {
      throw new Error("bind requires --berth and a pinned Lite coordinator in the candidate worktree");
    }
    bindLiteWorktree(root, activeRun);
    write({ profile: route2.profile, coordinator: activeRun });
    return 0;
  }
  if (activeCommand && route2?.profile === "lite" && liteWorktreeCoordinator(root) !== activeRun) {
    throw new Error("bind the candidate worktree to this Lite coordinator first");
  }
  if (route2?.executor === "cli") throw new Error("Berth has not assigned Pre-review to an external reviewer");
  const encoded = route2 ? route2.publicKey : process.env[KEY];
  const reviewerId = route2 ? route2.reviewerId : values["reviewer-id"];
  if (!encoded || !reviewerId) throw new Error(route2 ? "waiting for a connected external reviewer in Berth" : `missing --reviewer-id or trusted reviewer public key (${KEY})`);
  const key = reviewPublicKey(encoded);
  const queue2 = new ReviewHandoff(root, resolvePluginRoot(), reviewerId, key);
  if (command === "request" && first && second && values.seconds === void 0 && (route2?.executor === "external" || values.reviewer === "external")) {
    const berthRun = values.berth ? process.env["BERTH_AGENT_ID"] : void 0;
    if (values.berth && (!berthRun || first !== berthRun)) throw new Error("review request must use the current Berth coordinator session ID");
    write(queue2.request(first, second));
    return 0;
  }
  if (values.reviewer !== void 0 || values.seconds !== void 0 && command !== "wait") throw new Error(USAGE12);
  if (command === "list" && first === void 0) {
    write(queue2.list(coordinator));
    return 0;
  }
  if (command === "complete" && first && second) {
    const body = JSON.parse(readFileSync54(0, "utf8"));
    if (!isObject(body) || typeof body["signature"] !== "string") throw new Error("expected a signed review envelope");
    write(queue2.complete(first, second, body["report"], body["signature"], coordinator));
    return 0;
  }
  if (!first || second !== void 0) throw new Error(USAGE12);
  if (command === "claim") {
    write(queue2.claim(first, coordinator));
    return 0;
  }
  if (command === "status") {
    write(queue2.status(first, coordinator));
    return 0;
  }
  if (command === "wait") {
    const run3 = route2 ? process.env["BERTH_AGENT_ID"] : void 0;
    if (route2 && !run3) throw new Error("review wait requires the current Berth coordinator session ID");
    const seconds = Number(values.seconds ?? "60");
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 110) throw new Error("seconds must be 1..110");
    const deadline = Date.now() + seconds * 1e3;
    let state = queue2.status(first, run3);
    while ((state.state === "pending" || state.state === "running") && Date.now() < deadline) {
      await sleep2(1e3);
      state = queue2.status(first, run3);
    }
    write(state);
    return state.state === "completed" ? 0 : 1;
  }
  throw new Error(USAGE12);
};

// src/scorer/command.ts
import { relative as relative13, resolve as resolve26 } from "node:path";

// src/scorer/scorer.ts
import { createHash as createHash14 } from "node:crypto";
import { existsSync as existsSync38, readdirSync as readdirSync23, readFileSync as readFileSync55, statSync as statSync18 } from "node:fs";
import { join as join58, relative as relative12 } from "node:path";
var SCORER_SCHEMA = join58("schema", "scorer.schema.json");
var loadJson2 = (file) => {
  const parsed = JSON.parse(readFileSync55(file, "utf8"));
  if (!isObject(parsed)) throw new Error(`${file} is not a JSON object`);
  return parsed;
};
var factoryStageIds = (pluginRoot) => {
  const file = join58(pluginRoot, FACTORY_BLUEPRINT);
  if (!existsSync38(file)) return /* @__PURE__ */ new Set();
  const blueprint = loadJson2(file);
  const stages = Array.isArray(blueprint["stages"]) ? blueprint["stages"] : [];
  return new Set(
    stages.filter((entry) => isObject(entry) && typeof entry["id"] === "string").map((entry) => entry["id"])
  );
};
var discoverScorerFiles = (dirOrFile) => {
  const stat = statSync18(dirOrFile);
  if (stat.isFile()) return [dirOrFile];
  if (!stat.isDirectory()) return [];
  const entries = readdirSync23(dirOrFile, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  const files = [];
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith(".md") && entry.name.toLowerCase() !== "readme.md") {
      files.push(join58(dirOrFile, entry.name));
    } else if (entry.isDirectory()) {
      const nested = join58(dirOrFile, entry.name, "scorer.md");
      if (existsSync38(nested) && statSync18(nested).isFile()) files.push(nested);
    }
  }
  return files;
};
var displayName = (base, file) => {
  const rel = relative12(base, file).replaceAll("\\", "/");
  return rel === "" ? file.replaceAll("\\", "/") : rel;
};
var validateScorerFile = (pluginRoot, schemaFile, checker, knownStages, file, label) => {
  let parsed;
  try {
    parsed = parseStructuredFrontmatter(readFileSync55(file, "utf8"));
  } catch (error) {
    if (error instanceof FrontmatterError) return { problems: [`${label}: frontmatter is invalid (${error.message})`] };
    throw error;
  }
  if (parsed === void 0) return { problems: [`${label}: frontmatter is missing`] };
  const problems = [];
  const violations = checker.violations(schemaFile, parsed.data);
  if (violations.length > 0) {
    problems.push(...violations.map((violation) => `${label}: ${violation}`));
    if (parsed.body.trim() === "") problems.push(`${label}: rubric body is empty`);
    return { problems };
  }
  const data = parsed.data;
  const rubric = parsed.body.trim();
  if (rubric === "") problems.push(`${label}: rubric body is empty`);
  const hasStages = data.stages !== void 0;
  const hasRoles = data.roles !== void 0;
  if (!hasStages && !hasRoles) problems.push(`${label}: declare either stages or roles`);
  if (hasStages && hasRoles) problems.push(`${label}: declare stages or roles, not both`);
  data.stages?.forEach((stageId, index) => {
    if (!knownStages.has(stageId)) problems.push(`${label}: $.stages[${index}]: unknown stage "${stageId}"`);
  });
  data.roles?.forEach((entry, index) => {
    const role = roleOf(entry);
    if (!/^[\w-]+$/.test(role) || !existsSync38(join58(pluginRoot, "agents", `${role}.md`))) {
      problems.push(`${label}: $.roles[${index}]: unknown role "${entry}": no agents/${role}.md`);
    }
  });
  const seenValues = /* @__PURE__ */ new Set();
  data.labels.forEach((item, index) => {
    if (seenValues.has(item.value)) problems.push(`${label}: $.labels[${index}].value: duplicate label "${item.value}"`);
    seenValues.add(item.value);
  });
  if (!data.labels.some((item) => item.score >= data.passingScore)) {
    problems.push(`${label}: $.labels: no label has score >= passingScore (${data.passingScore})`);
  }
  if (!data.labels.some((item) => item.score < data.passingScore)) {
    problems.push(`${label}: $.labels: no label has score < passingScore (${data.passingScore})`);
  }
  return { problems, scorer: { ...data, rubric, file } };
};
var scorerProblems = (pluginRoot, dirOrFile) => {
  const schemaFile = join58(pluginRoot, SCORER_SCHEMA);
  const outside = unsupportedKeywords(loadJson2(schemaFile));
  if (outside.length > 0) {
    return outside.map((path2) => `${SCORER_SCHEMA.replaceAll("\\", "/")}: ${path2} is outside the JSON Schema subset jig checks`);
  }
  if (!existsSync38(dirOrFile)) return [`${dirOrFile.replaceAll("\\", "/")}: path does not exist`];
  const stat = statSync18(dirOrFile);
  const files = discoverScorerFiles(dirOrFile);
  if (files.length === 0) return [`${dirOrFile.replaceAll("\\", "/")}: no scorer files found`];
  const base = stat.isDirectory() ? dirOrFile : process.cwd();
  const checker = new SchemaChecker();
  const knownStages = factoryStageIds(pluginRoot);
  const problems = [];
  const seenNames = /* @__PURE__ */ new Map();
  for (const file of files) {
    const label = displayName(base, file);
    const result = validateScorerFile(pluginRoot, schemaFile, checker, knownStages, file, label);
    problems.push(...result.problems);
    if (result.scorer !== void 0) {
      const existing = seenNames.get(result.scorer.name);
      if (existing !== void 0) {
        problems.push(`${label}: duplicate scorer name "${result.scorer.name}" (already in ${existing})`);
      } else {
        seenNames.set(result.scorer.name, label);
      }
    }
  }
  return problems;
};
var loadScorer = (pluginRoot, file) => {
  const schemaFile = join58(pluginRoot, SCORER_SCHEMA);
  if (!existsSync38(file)) throw new Error(`${file}: file does not exist`);
  const checker = new SchemaChecker();
  const knownStages = factoryStageIds(pluginRoot);
  const label = displayName(process.cwd(), file);
  const result = validateScorerFile(pluginRoot, schemaFile, checker, knownStages, file, label);
  if (result.problems.length > 0 || result.scorer === void 0) {
    throw new Error(result.problems.join("\n"));
  }
  return result.scorer;
};
var shouldSample = (samplingRate, seed) => {
  if (!Number.isFinite(samplingRate) || samplingRate < 0 || samplingRate > 100) {
    throw new RangeError(`samplingRate must be a number in [0, 100], got ${samplingRate}`);
  }
  if (samplingRate === 0) return false;
  if (samplingRate === 100) return true;
  if (seed !== void 0) {
    const digest2 = createHash14("sha256").update(seed).digest();
    const bucket = digest2.readUInt32BE(0) / 4294967296 * 100;
    return bucket < samplingRate;
  }
  return Math.random() * 100 < samplingRate;
};
var toLearningNote = ({ scorer, label, evidence, run: run3, stage, role }) => {
  const matched = scorer.labels.find((item) => item.value === label);
  if (matched === void 0) {
    const valid = scorer.labels.map((item) => item.value).join(", ");
    throw new Error(`unknown label "${label}" for scorer "${scorer.name}", expected one of: ${valid}`);
  }
  if (matched.score >= scorer.passingScore) {
    return { pass: true, score: matched.score, note: void 0 };
  }
  const detail = matched.description ? ` \u2014 ${matched.description}` : "";
  const meta = [
    `Scorer: ${scorer.name}`,
    ...scorer.description ? [`Description: ${scorer.description}`] : [],
    `Label: ${matched.value} (score ${matched.score} < passingScore ${scorer.passingScore})${detail}`,
    ...run3 ? [`Run: ${run3}`] : [],
    ...stage ? [`Stage: ${stage}`] : [],
    ...role ? [`Role: ${role}`] : []
  ];
  const note = [
    `# Scorer failure: ${scorer.name}`,
    "",
    ...meta.map((line) => `- ${line}`),
    "",
    "## Evidence",
    "",
    evidence.trim(),
    "",
    "## Rubric",
    "",
    scorer.rubric.trim()
  ].join("\n");
  return { pass: false, score: matched.score, note };
};

// src/scorer/command.ts
var USAGE13 = [
  "usage: jig score check <dir-or-file>",
  "       jig score sample <rate> [--seed <id>]",
  "       jig score note <scorer-file> --label <value> --evidence <text> [--run <id>] [--stage <id>] [--role <name>] [--json]",
  ""
].join("\n");
var failUsage = (message) => {
  if (message) process.stderr.write(`score: ${message}
`);
  process.stderr.write(USAGE13);
  return 2;
};
var runCheck2 = (args) => {
  const [target, extra] = args;
  if (target === void 0 || target === "" || extra !== void 0) return failUsage();
  const pluginRoot = resolvePluginRoot();
  const resolved = resolve26(target);
  const problems = scorerProblems(pluginRoot, resolved);
  const name = relative13(process.cwd(), resolved).replaceAll("\\", "/") || ".";
  if (problems.length === 0) {
    process.stdout.write(`score: ${name} ok
`);
    return 0;
  }
  process.stderr.write(`${problems.join("\n")}
`);
  return 1;
};
var runSample = (args) => {
  const [rawRate, ...rest] = args;
  if (rawRate === void 0 || rawRate === "") return failUsage();
  const rate = Number(rawRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return failUsage(`rate must be a number in 0..100, got "${rawRate}"`);
  let seed;
  for (let index = 0; index < rest.length; index++) {
    const flag = rest[index];
    if (flag === "--seed") {
      const value = rest[++index];
      if (value === void 0) return failUsage("missing value for --seed");
      seed = value;
    } else {
      return failUsage(`unknown option ${flag}`);
    }
  }
  const sampled = shouldSample(rate, seed);
  process.stdout.write(`${sampled ? "sample" : "skip"}
`);
  return sampled ? 0 : 1;
};
var runNote = (args) => {
  const [fileArg, ...rest] = args;
  if (fileArg === void 0 || fileArg === "" || fileArg.startsWith("--")) return failUsage();
  let label;
  let evidence;
  let run3;
  let stage;
  let role;
  let asJson = false;
  for (let index = 0; index < rest.length; index++) {
    const flag = rest[index];
    if (flag === "--json") {
      asJson = true;
      continue;
    }
    const next = rest[++index];
    if (next === void 0) return failUsage(`missing value for ${flag}`);
    if (flag === "--label") label = next;
    else if (flag === "--evidence") evidence = next;
    else if (flag === "--run") run3 = next;
    else if (flag === "--stage") stage = next;
    else if (flag === "--role") role = next;
    else return failUsage(`unknown option ${flag}`);
  }
  if (label === void 0 || label === "") return failUsage("--label is required");
  if (evidence === void 0 || evidence.trim() === "") return failUsage("--evidence is required");
  const pluginRoot = resolvePluginRoot();
  let scorer;
  try {
    scorer = loadScorer(pluginRoot, resolve26(fileArg));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}
`);
    return 1;
  }
  let result;
  try {
    result = toLearningNote({ scorer, label, evidence, run: run3, stage, role });
  } catch (error) {
    process.stderr.write(`score: ${error instanceof Error ? error.message : String(error)}
`);
    return 1;
  }
  if (asJson) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}
`);
    return 0;
  }
  if (result.pass) {
    process.stdout.write(`score: ${scorer.name} passed (${label}, ${result.score} >= ${scorer.passingScore})
`);
    return 0;
  }
  process.stdout.write(`${result.note}
`);
  return 0;
};
var runScore = (args) => {
  const [sub, ...rest] = args;
  if (sub === "check") return runCheck2(rest);
  if (sub === "sample") return runSample(rest);
  if (sub === "note") return runNote(rest);
  return failUsage();
};

// src/slot/slot.ts
import { spawnSync as spawnSync9 } from "node:child_process";
import { existsSync as existsSync39, mkdirSync as mkdirSync27, readFileSync as readFileSync58, rmSync as rmSync18, writeFileSync as writeFileSync26 } from "node:fs";
import { basename as basename10, dirname as dirname24, isAbsolute as isAbsolute13, join as join61, relative as relative14, resolve as resolve27 } from "node:path";
import { parseArgs as parseArgs14 } from "node:util";

// src/slot/guard.ts
import { spawnSync as spawnSync7 } from "node:child_process";
import { mkdirSync as mkdirSync25, readFileSync as readFileSync56, rmSync as rmSync16, writeFileSync as writeFileSync24 } from "node:fs";
import { dirname as dirname23, join as join59 } from "node:path";
var HOLD_WINDOW_MS = 2 * 60 * 60 * 1e3;
var MAX_ANCESTORS = 12;
var REFLOG_LIMIT = "50";
var SHELLS = /* @__PURE__ */ new Set(["sh", "bash", "zsh", "fish", "dash", "ksh", "csh", "tcsh", "cmd", "powershell", "pwsh", "conhost"]);
var SESSION_ENV = [
  ["CLAUDE_CODE_SESSION_ID", "claude"],
  ["CLAUDE_SESSION_ID", "claude"]
];
var processInfoOf = (pid) => {
  const result = process.platform === "win32" ? spawnSync7(
    "powershell",
    ["-NoProfile", "-Command", `$p = Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}'; if ($p) { "$($p.ParentProcessId) $($p.Name)" }`],
    { encoding: "utf8", windowsHide: true }
  ) : spawnSync7("ps", ["-o", "ppid=,comm=", "-p", String(pid)], { encoding: "utf8" });
  const match = result.status === 0 ? /^\s*(\d+)\s+(.+?)\s*$/m.exec(result.stdout) : null;
  return match?.[1] === void 0 || match[2] === void 0 ? void 0 : { ppid: Number(match[1]), name: match[2] };
};
var isShell = (name) => SHELLS.has(name.replace(/^.*[\\/]/, "").replace(/\.exe$/i, "").toLowerCase());
var firstNonShellAncestor = (ppid, infoOf) => {
  let pid = ppid;
  for (let depth = 0; depth < MAX_ANCESTORS; depth++) {
    const info = infoOf(pid);
    if (info === void 0 || !isShell(info.name) || info.ppid <= 1) return pid;
    pid = info.ppid;
  }
  return pid;
};
var ownerIdOf = ({ flag, env = process.env, ppid = process.ppid, infoOf = processInfoOf }) => {
  if (flag !== void 0 && flag !== "") return flag;
  for (const [variable, agent] of SESSION_ENV) {
    const value = env[variable];
    if (value !== void 0 && value !== "") return `${agent}:${value}`;
  }
  return `pid:${firstNonShellAncestor(ppid, infoOf)}`;
};
var ownerMarkerPath = (dir2) => {
  const gitDir2 = git(["rev-parse", "--absolute-git-dir"], dir2);
  return join59(gitDir2.ok ? gitDir2.stdout.trim() : join59(dir2, ".git"), "jig", "slot-owner.json");
};
var readOwner = (dir2) => {
  try {
    const marker = JSON.parse(readFileSync56(ownerMarkerPath(dir2), "utf8"));
    return typeof marker.owner === "string" && typeof marker.commit === "string" && typeof marker.at === "number" ? marker : void 0;
  } catch {
    return void 0;
  }
};
var writeOwner = (dir2, { owner, commit, now = Date.now() }) => {
  const path2 = ownerMarkerPath(dir2);
  mkdirSync25(dirname23(path2), { recursive: true });
  writeFileSync24(path2, `${JSON.stringify({ owner, commit, at: now })}
`);
};
var clearOwner = (dir2) => {
  rmSync16(ownerMarkerPath(dir2), { force: true });
};
var minutesOf = (ms) => Math.max(0, Math.round(ms / 6e4));
var recentCheckoutEntry = (dir2, now) => {
  const log = git(["reflog", "show", "--date=unix", "--format=%gd%x09%gs", "-n", REFLOG_LIMIT, "HEAD"], dir2);
  if (!log.ok) return void 0;
  const lines2 = log.stdout.split(/\r?\n/).filter(Boolean);
  for (const [index, line] of lines2.entries()) {
    const [selector, subject] = line.split("	");
    const seconds = Number(/\{(\d+)\}$/.exec(selector ?? "")?.[1]);
    if (subject === void 0 || !subject.startsWith("checkout:") || !Number.isFinite(seconds)) continue;
    const age = now - seconds * 1e3;
    return age > HOLD_WINDOW_MS ? void 0 : `HEAD@{${index}}: ${subject} (${minutesOf(age)} min ago)`;
  }
  return void 0;
};
var refusalOf = ({ dir: dir2, owner, now = Date.now() }) => {
  const marker = readOwner(dir2);
  if (marker === void 0 || marker.owner === owner) return void 0;
  const age = now - marker.at;
  if (age < HOLD_WINDOW_MS) return `held by ${marker.owner}, which showed ${marker.commit.slice(0, 7)} ${minutesOf(age)} min ago`;
  const head = git(["rev-parse", "HEAD"], dir2);
  if (!head.ok || head.stdout.trim() === marker.commit) return void 0;
  const entry = recentCheckoutEntry(dir2, now);
  return entry === void 0 ? void 0 : `moved by a git checkout outside jig since ${marker.owner} showed ${marker.commit.slice(0, 7)}: ${entry}`;
};

// src/slot/stand.ts
import { spawn as spawn4, spawnSync as spawnSync8 } from "node:child_process";
import { mkdirSync as mkdirSync26, openSync, readFileSync as readFileSync57, rmSync as rmSync17, writeFileSync as writeFileSync25 } from "node:fs";
import { join as join60 } from "node:path";
import { parseArgs as parseArgs13 } from "node:util";
var DEFAULT_LEASE_MINUTES = 60;
var DEFAULT_IDLE_MINUTES = 30;
var TICK_MS = 3e4;
var SSH_TIMEOUT_S = 5;
var MINUTE_MS = 6e4;
var standsDir = (mainRoot) => join60(ensureJigDir(mainRoot).cache, "stands");
var readJson2 = (path2) => {
  try {
    return JSON.parse(readFileSync57(path2, "utf8"));
  } catch {
    return void 0;
  }
};
var leasePath = (mainRoot, slot) => join60(standsDir(mainRoot), `${slot}.lease.json`);
var servePath = (mainRoot, slot) => join60(standsDir(mainRoot), `${slot}.serve.json`);
var logPath = (mainRoot, slot) => join60(standsDir(mainRoot), `${slot}.log`);
var writeJson = (path2, value) => {
  mkdirSync26(join60(path2, ".."), { recursive: true });
  writeFileSync25(path2, `${JSON.stringify(value)}
`);
};
var readLease = (mainRoot, slot) => readJson2(leasePath(mainRoot, slot)) ?? {};
var isHeld = (lease, now) => lease.owner !== void 0 && lease.until !== void 0 && lease.until > now;
var runningServe = (mainRoot, slot) => {
  const serve = readJson2(servePath(mainRoot, slot));
  return serve !== void 0 && isAlive(serve.pid) ? serve : void 0;
};
var releaseLease = (mainRoot, slot, now = Date.now()) => {
  writeJson(leasePath(mainRoot, slot), { releasedAt: now });
};
var isReachable = (host) => {
  const [ssh = "ssh", ...sshArgs] = sshCommand();
  const result = spawnSync8(ssh, [...sshArgs, "-o", "BatchMode=yes", "-o", `ConnectTimeout=${SSH_TIMEOUT_S}`, host, "exit"], { encoding: "utf8", windowsHide: true, timeout: (SSH_TIMEOUT_S + 5) * 1e3 });
  if (result.status === 0) return { ok: true };
  const why = `${result.stderr ?? ""}${result.error?.message ?? ""}`.trim().split(/\r?\n/).at(-1) ?? `exit ${result.status}`;
  return { ok: false, why: why === "" ? `exit ${result.status}` : why };
};
var SSH_ENV = "JIG_SSH";
var sshCommand = () => {
  const custom = process.env[SSH_ENV]?.trim();
  return custom === void 0 || custom === "" ? ["ssh"] : custom.split(/\s+/);
};
var quote = (text6) => `'${text6.replace(/'/g, `'\\''`)}'`;
var prepareRemote = (ops, remote, ref) => {
  const sha = git(["rev-parse", "--verify", `${ref}^{commit}`], ops.projectRoot);
  if (!sha.ok) return `no commit ${ref}`;
  const commit = sha.stdout.trim();
  const custom = process.env[SSH_ENV]?.trim();
  const pushed = spawnSync8("git", ["push", "--force", `${remote.host}:${remote.dir}`, `${commit}:refs/jig/stand`], {
    cwd: ops.projectRoot,
    encoding: "utf8",
    windowsHide: true,
    env: custom === void 0 || custom === "" ? process.env : { ...process.env, GIT_SSH_COMMAND: custom }
  });
  if (pushed.status !== 0) return `git push to ${remote.host}:${remote.dir} failed: ${(pushed.stderr ?? pushed.error?.message ?? "").trim()}`;
  const [ssh = "ssh", ...sshArgs] = sshCommand();
  const checkout = spawnSync8(ssh, [...sshArgs, "-o", "BatchMode=yes", remote.host, `cd ${quote(remote.dir)} && git checkout --quiet --detach ${commit}`], { encoding: "utf8", windowsHide: true });
  return checkout.status === 0 ? void 0 : `checkout on ${remote.host} failed: ${(checkout.stderr ?? "").trim()}`;
};
var startServe = (ops, slot, remote) => {
  const bin = join60(resolvePluginRoot(), "bin", "jig.mjs");
  const child = spawn4(process.execPath, [bin, "slot", "serve", String(slot), ...remote ? ["--remote"] : []], {
    cwd: ops.mainRoot,
    detached: true,
    stdio: "ignore",
    windowsHide: true
  });
  child.unref();
};
var candidates = (ops, stand, owner, now, local, withRemote) => {
  const numbers = [.../* @__PURE__ */ new Set([...local.keys(), ...withRemote ? Object.keys(stand.remote ?? {}).map(Number) : []])].sort((a, b) => a - b);
  const free = [];
  const held = [];
  for (const slot of numbers) {
    const lease = readLease(ops.mainRoot, slot);
    const remote = withRemote ? stand.remote?.[String(slot)] : void 0;
    if (remote === void 0 && !local.has(slot)) continue;
    if (isHeld(lease, now) && lease.owner !== owner) {
      held.push(`stand ${slot} held by ${lease.owner} until ${new Date(lease.until).toISOString()}${lease.ref === void 0 ? "" : ` (${lease.ref})`}`);
      continue;
    }
    const rank2 = isHeld(lease, now) ? 0 : runningServe(ops.mainRoot, slot) === void 0 ? 2 : 1;
    free.push(remote === void 0 ? { slot, rank: rank2 } : { slot, remote, rank: rank2 });
  }
  return { free: free.sort((a, b) => a.rank - b.rank), held };
};
var standAcquire = async (args, ops) => {
  const { values, positionals } = parseArgs13({ args, options: { owner: { type: "string" }, lease: { type: "string" } }, allowPositionals: true, strict: true });
  const [ref] = positionals;
  const stand = ops.slots.stand;
  if (positionals.length !== 1 || ref === void 0) return fail3("usage: slot acquire <branch|commit> [--owner <id>] [--lease <minutes>]", 2);
  if (stand === void 0) return fail3("no slots.stand in .jig/config.jsonc: the slots are not shared stands, use slot show", 2);
  if (ops.slots.dev === void 0) return fail3("no slots.dev in .jig/config.jsonc: a stand needs the command that runs the app", 2);
  const minutes = values.lease === void 0 ? stand.leaseMinutes ?? DEFAULT_LEASE_MINUTES : Number(values.lease);
  if (!(Number.isInteger(minutes) && minutes > 0)) return fail3("--lease takes whole minutes", 2);
  const owner = ownerIdOf({ flag: values.owner });
  const lock = await acquireLock(join60(standsDir(ops.mainRoot), ".lock"));
  if (lock === void 0) return fail3("another slot acquire is running, retry", 1);
  let chosen;
  const notes = [];
  try {
    const now = Date.now();
    const local = ops.localSlots();
    let { free, held } = candidates(ops, stand, owner, now, local, true);
    const first = free[0];
    if (first?.remote !== void 0) {
      const reach = isReachable(first.remote.host);
      if (!reach.ok) {
        notes.push(`stand host ${first.remote.host} is unreachable (${reach.why}): using a local stand`);
        ({ free, held } = candidates(ops, stand, owner, now, local, false));
      }
    }
    chosen = free[0];
    if (chosen === void 0) return fail3(held.length === 0 ? "no stand: create a slot with slot new" : `no free stand: ${held.join("; ")}`, 1);
    writeJson(leasePath(ops.mainRoot, chosen.slot), { owner, ref, until: now + minutes * MINUTE_MS });
  } finally {
    lock.release();
  }
  for (const note of notes) process.stderr.write(`jig: ${note}
`);
  const { slot, remote } = chosen;
  if (remote === void 0) {
    const shown = ops.show(slot, ref, owner);
    if (shown !== 0) {
      releaseLease(ops.mainRoot, slot);
      return shown;
    }
  } else {
    const failure2 = prepareRemote(ops, remote, ref);
    if (failure2 !== void 0) {
      releaseLease(ops.mainRoot, slot);
      return fail3(failure2, 1);
    }
  }
  const running = runningServe(ops.mainRoot, slot);
  if (running !== void 0 && running.remote !== (remote !== void 0)) killServe(ops.mainRoot, slot, running);
  const isWarm = running !== void 0 && running.remote === (remote !== void 0);
  if (!isWarm) startServe(ops, slot, remote !== void 0);
  const until = new Date(readLease(ops.mainRoot, slot).until ?? Date.now()).toISOString();
  const where2 = remote === void 0 ? ops.localSlots().get(slot) ?? "" : `${remote.host}:${remote.dir}`;
  const ports = Object.entries(ops.ports(slot)).map(([key, port]) => `${key}=${port}`).join(" ");
  print(`stand ${slot} ${toSlash(where2)} ${ref} ports ${ports === "" ? "-" : ports} lease until ${until}, ${isWarm ? "running" : "starting"}; run slot ready ${slot}, then slot release ${slot}`);
  return 0;
};
var killServe = (mainRoot, slot, serve) => {
  killTree({ pid: serve.pid, kill: () => process.kill(serve.pid) }, "SIGTERM");
  rmSync17(servePath(mainRoot, slot), { force: true });
};
var lastHeldOf = (lease, now) => {
  if (isHeld(lease, now)) return now;
  return Math.max(lease.until ?? 0, lease.releasedAt ?? 0) || now;
};
var standServe = (args, ops) => {
  const { values, positionals } = parseArgs13({ args, options: { remote: { type: "boolean" } }, allowPositionals: true, strict: true });
  const slot = Number(positionals[0]);
  const dev = ops.slots.dev;
  const remote = values.remote === true ? ops.slots.stand?.remote?.[String(slot)] : void 0;
  if (!(Number.isInteger(slot) && slot >= 1) || dev === void 0 || values.remote === true && remote === void 0) return fail3("usage: slot serve <N> [--remote]", 2);
  const dir2 = ops.localSlots().get(slot);
  if (remote === void 0 && dir2 === void 0) return fail3(`no slot ${slot}`, 1);
  const ports = ops.ports(slot);
  const env = { ...Object.fromEntries(Object.entries(ports).map(([key, port]) => [key, String(port)])), JIG_SLOT: String(slot) };
  mkdirSync26(standsDir(ops.mainRoot), { recursive: true });
  const log = openSync(logPath(ops.mainRoot, slot), "a");
  const [ssh = "ssh", ...sshArgs] = sshCommand();
  const child = remote === void 0 ? spawn4(dev, { cwd: dir2, env: { ...process.env, ...env }, shell: true, detached: process.platform !== "win32", stdio: ["ignore", log, log], windowsHide: true }) : spawn4(
    ssh,
    [
      ...sshArgs,
      "-tt",
      "-o",
      "BatchMode=yes",
      "-o",
      "ExitOnForwardFailure=yes",
      "-o",
      "ServerAliveInterval=30",
      ...Object.values(ports).flatMap((port) => ["-L", `${port}:localhost:${port}`]),
      remote.host,
      `cd ${quote(remote.dir)} && ${Object.entries(env).map(([key, value]) => `${key}=${value}`).join(" ")} ${dev}`
    ],
    { detached: process.platform !== "win32", stdio: ["ignore", log, log], windowsHide: true }
  );
  writeJson(servePath(ops.mainRoot, slot), { pid: process.pid, remote: remote !== void 0, at: Date.now() });
  const idleMs = (ops.slots.stand?.idleMinutes ?? DEFAULT_IDLE_MINUTES) * MINUTE_MS;
  let lastHeld = lastHeldOf(readLease(ops.mainRoot, slot), Date.now());
  return new Promise((done) => {
    const stop2 = (code) => {
      clearInterval(timer);
      rmSync17(servePath(ops.mainRoot, slot), { force: true });
      done(code);
    };
    const tick = () => {
      const now = Date.now();
      const lease = readLease(ops.mainRoot, slot);
      lastHeld = isHeld(lease, now) ? now : Math.max(lastHeld, lease.releasedAt ?? 0);
      if (now - lastHeld < idleMs) return;
      writeFileSync25(log, `jig: stand ${slot} idle for ${Math.round((now - lastHeld) / MINUTE_MS)} min, stopping
`);
      killTree(child, "SIGTERM");
      stop2(0);
    };
    const timer = setInterval(tick, TICK_MS);
    child.on("exit", (code) => stop2(code ?? 0));
    process.once("SIGTERM", () => {
      killTree(child, "SIGTERM");
      stop2(0);
    });
    tick();
  });
};
var fail3 = (message, code) => {
  process.stderr.write(`jig: ${message}
`);
  return code;
};
var print = (text6) => {
  process.stdout.write(`${text6}
`);
};

// src/worktree/lockfiles.ts
import { posix as posix8 } from "node:path";
var installSteps = (changed, install, lockfiles = LOCKFILES) => {
  const byName = new Map(lockfiles.map((lockfile) => [lockfile.file, lockfile.install]));
  const detected = changed.flatMap((raw) => {
    const path2 = raw.replace(/\\/g, "/");
    const command = byName.get(posix8.basename(path2));
    return command === void 0 ? [] : [{ dir: posix8.dirname(path2), command }];
  });
  if (detected.length === 0) return [];
  if (install !== void 0) return [{ dir: ".", command: install }];
  return [...new Map(detected.map((step) => [`${step.dir}\0${step.command}`, step])).values()];
};

// src/slot/slot.ts
var SLOT_LOCK = "slot.lock";
var SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
var NO_VALUE = "none";
var fail4 = (message, code) => {
  process.stderr.write(`jig: ${message}
`);
  return code;
};
var print2 = (text6) => {
  process.stdout.write(`${text6}
`);
};
var escapeRegExp = (text6) => text6.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var slotNumber = (dirName, repo) => {
  const match = new RegExp(`^${escapeRegExp(repo)}-s(\\d+)(?:-|$)`).exec(dirName);
  if (match?.[1] === void 0) return void 0;
  const slot = Number(match[1]);
  return slot >= 1 ? slot : void 0;
};
var slotWorktrees = (worktrees, repo) => worktrees.flatMap((worktree) => {
  const slot = slotNumber(basename10(worktree.path), repo);
  return slot === void 0 ? [] : [{ ...worktree, slot }];
});
var findDuplicates = (slots) => {
  const bySlot = /* @__PURE__ */ new Map();
  for (const slot of slots) {
    bySlot.set(slot.slot, [...bySlot.get(slot.slot) ?? [], slot]);
  }
  return new Map([...bySlot].filter(([, group]) => group.length > 1));
};
var lowestFreeSlot = (slots) => {
  const taken = new Set(slots.map((slot2) => slot2.slot));
  let slot = 1;
  while (taken.has(slot)) {
    slot++;
  }
  return slot;
};
var slotDirName = (repo, slot, slug2) => slug2 === void 0 ? `${repo}-s${slot}` : `${repo}-s${slot}-${slug2}`;
var slotPorts = (config, slot) => Object.fromEntries(Object.entries(config.ports ?? {}).map(([key, port]) => [key, port.base + slot * port.step]));
var setEnvValue = (text6, key, value) => {
  const eol = text6.includes("\r\n") ? "\r\n" : "\n";
  const line = new RegExp(`^([ \\t]*(?:export[ \\t]+)?)${escapeRegExp(key)}[ \\t]*=.*$`, "gm");
  if (line.test(text6)) return text6.replace(line, (_match, prefix) => `${prefix}${key}=${value}`);
  const separator = text6 === "" || text6.endsWith("\n") ? "" : eol;
  return `${text6}${separator}${key}=${value}${eol}`;
};
var formatPorts = (ports) => {
  const entries = Object.entries(ports).map(([key, value]) => `${key}=${value}`);
  return entries.length === 0 ? NO_VALUE : entries.join(" ");
};
var loadContext = () => {
  const projectRoot = resolveProjectRoot(process.cwd());
  const config = loadConfig(projectRoot);
  if (config.error !== void 0) throw new Error(`.jig/config.jsonc: ${config.error}`);
  const mainRoot = listWorktrees(projectRoot)[0]?.path ?? projectRoot;
  const context = { projectRoot, mainRoot, repo: basename10(mainRoot) };
  if (config.slots !== void 0) {
    context.slots = config.slots;
  }
  if (config.worktree !== void 0) {
    context.worktree = config.worktree;
  }
  return context;
};
var formatDuplicates = (duplicates) => [...duplicates].map(([slot, group]) => `s${slot}: ${group.map((worktree) => toSlash(worktree.path)).join(", ")}`).join("; ");
var isTracked2 = (dir2, file) => git(["ls-files", "--error-unmatch", "--", file], dir2).ok;
var writeLocalFile = (dir2, file, content) => {
  const path2 = join61(dir2, file);
  mkdirSync27(dirname24(path2), { recursive: true });
  writeFileSync26(path2, content);
  if (isTracked2(dir2, file)) {
    git(["update-index", "--skip-worktree", "--", file], dir2);
  }
};
var insideDir = (dir2, file) => {
  const path2 = resolve27(dir2, file);
  const rel = relative14(dir2, path2);
  if (rel === "" || rel.startsWith("..") || isAbsolute13(rel)) throw new Error(`path ${file} leaves the slot dir`);
  return path2;
};
var writeEnv = (dir2, target, key, value) => {
  const path2 = insideDir(dir2, target);
  const text6 = existsSync39(path2) ? readFileSync58(path2, "utf8") : "";
  writeLocalFile(dir2, target, setEnvValue(text6, key, String(value)));
};
var writePorts = (dir2, slots, slot) => {
  for (const [key, port] of Object.entries(slots.ports ?? {})) {
    writeEnv(dir2, port.target, key, port.base + slot * port.step);
  }
  if (slots.slotEnv !== void 0) {
    writeEnv(dir2, slots.slotEnv.target, slots.slotEnv.key, slot);
  }
};
var branchExists = (cwd, branch2) => git(["show-ref", "--verify", "--quiet", `refs/heads/${branch2}`], cwd).ok;
var worktreeAddArgs = (cwd, dir2, branch2) => {
  if (branch2 === void 0) return ["worktree", "add", "--detach", dir2];
  return branchExists(cwd, branch2) ? ["worktree", "add", dir2, branch2] : ["worktree", "add", dir2, "-b", branch2];
};
var reserveSlot = async (context, slots, options) => {
  const lock = await acquireLock(join61(ensureJigDir(context.mainRoot).cache, SLOT_LOCK));
  if (lock === void 0) return fail4("slot new is running elsewhere, retry", 1);
  try {
    git(["worktree", "prune"], context.projectRoot);
    const worktrees = listWorktrees(context.projectRoot);
    const taken = slotWorktrees(worktrees, context.repo);
    const duplicates = findDuplicates(taken);
    if (duplicates.size > 0) return fail4(`duplicate slot numbers: ${formatDuplicates(duplicates)}`, 1);
    for (const prunable of taken.filter((worktree) => worktree.isPrunable)) {
      process.stderr.write(`jig: s${prunable.slot} stays prunable after prune: ${toSlash(prunable.path)}
`);
    }
    const slot = lowestFreeSlot(taken);
    const dir2 = resolve27(context.mainRoot, slots.worktreesDir, slotDirName(context.repo, slot, options.slug));
    const added = git(worktreeAddArgs(context.projectRoot, dir2, options.branch), context.projectRoot);
    if (!added.ok) return fail4(`git worktree add failed: ${added.stderr.trim()}`, 2);
    return { slot, dir: dir2 };
  } finally {
    lock.release();
  }
};
var runInstall = (install, dir2) => spawnSync9(install, { cwd: dir2, shell: true, windowsHide: true, stdio: ["ignore", 2, 2] }).status;
var poolDeps = (context, dir2) => {
  const depsPool = context.worktree?.depsPool;
  if (depsPool === void 0) return void 0;
  const outcome = provideDeps(dir2, { main: context.mainRoot, install: context.slots?.install, after: depsPool.after });
  for (const line of formatDeps(outcome)) {
    process.stderr.write(`jig: ${line}
`);
  }
  return outcome;
};
var isPoolServed = (outcome) => outcome !== void 0 && outcome.kind !== "skipped";
var slotNew = async (args) => {
  const { values } = parseArgs14({ args, options: { slug: { type: "string" }, branch: { type: "string" } }, strict: true });
  const slug2 = values.slug;
  if (slug2 !== void 0 && !SLUG.test(slug2)) return fail4(`invalid --slug ${slug2}: use letters, digits, ., _, -`, 2);
  const context = loadContext();
  const slots = context.slots;
  if (slots === void 0) return fail4("no slots section in .jig/config.jsonc: a human fills it (see skill jig-slots)", 1);
  const reserved = await reserveSlot(context, slots, {
    ...slug2 === void 0 ? {} : { slug: slug2 },
    ...values.branch === void 0 ? {} : { branch: values.branch }
  });
  if (typeof reserved === "number") return reserved;
  const { slot, dir: dir2 } = reserved;
  for (const line of formatSeed(seedWorktree(context.mainRoot, dir2, context.worktree))) {
    process.stderr.write(`jig: ${line}
`);
  }
  writePorts(dir2, slots, slot);
  for (const cache of slots.clearCache ?? []) {
    rmSync18(insideDir(dir2, cache), { recursive: true, force: true });
  }
  const deps = poolDeps(context, dir2);
  if (deps?.kind === "failed") return fail4(`install failed in slot ${slot} ${toSlash(dir2)}: ${deps.detail}`, 1);
  if (!isPoolServed(deps) && slots.install !== void 0) {
    const status = runInstall(slots.install, dir2);
    if (status !== 0) return fail4(`install failed (exit ${status}) in slot ${slot} ${toSlash(dir2)}`, 1);
  }
  print2(`slot ${slot} ${toSlash(dir2)} ports ${formatPorts(slotPorts(slots, slot))}`);
  return 0;
};
var slotLs = (args) => {
  const { values } = parseArgs14({ args, options: { json: { type: "boolean" } }, strict: true });
  const context = loadContext();
  const rows2 = slotWorktrees(listWorktrees(context.projectRoot), context.repo).sort((left, right) => left.slot - right.slot).map((worktree) => ({
    slot: worktree.slot,
    path: toSlash(worktree.path),
    branch: worktree.branch ?? null,
    ports: context.slots === void 0 ? {} : slotPorts(context.slots, worktree.slot)
  }));
  if (values.json === true) {
    print2(JSON.stringify(rows2, null, 2));
    return 0;
  }
  for (const row of rows2) {
    print2(`s${row.slot}  ${row.path}  ${row.branch ?? "(detached)"}  ports ${formatPorts(row.ports)}`);
  }
  return 0;
};
var parseSlotNumber = (text6) => {
  const slot = Number(text6?.replace(/^s/, ""));
  return Number.isInteger(slot) && slot >= 1 ? slot : void 0;
};
var findSlot = (context, slot) => {
  const matches = slotWorktrees(listWorktrees(context.projectRoot), context.repo).filter((worktree2) => worktree2.slot === slot);
  const [worktree] = matches;
  if (worktree === void 0) return `no slot ${slot}`;
  if (matches.length > 1) return `duplicate slot numbers: ${formatDuplicates(/* @__PURE__ */ new Map([[slot, matches]]))}`;
  return worktree;
};
var trackedChanges = (dir2) => git(["status", "--porcelain=v1", "--untracked-files=no"], dir2).stdout.split(/\r?\n/).filter(Boolean).map((line) => line.slice(3));
var slotRm = (args) => {
  const { values, positionals } = parseArgs14({
    args,
    options: { force: { type: "boolean" } },
    allowPositionals: true,
    strict: true
  });
  const slot = parseSlotNumber(positionals[0]);
  if (positionals.length !== 1 || slot === void 0) return fail4("usage: slot rm <N> [--force]", 2);
  const context = loadContext();
  const worktree = findSlot(context, slot);
  if (typeof worktree === "string") return fail4(worktree, 1);
  const changes = trackedChanges(worktree.path);
  if (values.force !== true && changes.length > 0) {
    return fail4(`slot ${slot} has tracked changes, commit them or pass --force: ${changes.join(", ")}`, 1);
  }
  const removed = removeLinkedWorktree(worktree.path, context.projectRoot);
  if (removed.error !== void 0) return fail4(`git worktree remove failed: ${removed.error}`, 1);
  print2(`removed ${toSlash(worktree.path)}`);
  if (removed.leftover !== void 0) process.stderr.write(`jig: warning: ${removed.leftover}
`);
  return 0;
};
var headOf = (dir2) => {
  const result = git(["rev-parse", "HEAD"], dir2);
  return result.ok ? result.stdout.trim() : void 0;
};
var changedFiles2 = (dir2, from, to) => from === to ? [] : git(["diff", "--name-only", "-z", from, to], dir2).stdout.split("\0").filter(Boolean);
var READY_TIMEOUT_SECONDS = 120;
var READY_INTERVAL_MS = 2e3;
var pause2 = (ms) => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};
var lastLine = (text6) => text6.trim().split(/\r?\n/).at(-1) ?? "";
var slotReady = (args) => {
  const { values, positionals } = parseArgs14({ args, options: { timeout: { type: "string" } }, allowPositionals: true, strict: true });
  const slot = parseSlotNumber(positionals[0]);
  const timeout = Number(values.timeout ?? READY_TIMEOUT_SECONDS);
  if (positionals.length !== 1 || slot === void 0 || !(timeout > 0)) return fail4("usage: slot ready <N> [--timeout <seconds>]", 2);
  const context = loadContext();
  const ready = context.slots?.ready;
  if (ready === void 0) return fail4("no slots.ready in .jig/config.jsonc: set the command that exits 0 once the app in a slot reaches its working screen", 2);
  const worktree = findSlot(context, slot);
  if (typeof worktree === "string") return fail4(worktree, 1);
  const ports = context.slots === void 0 ? {} : slotPorts(context.slots, slot);
  const env = { ...process.env, ...Object.fromEntries(Object.entries(ports).map(([key, port]) => [key, String(port)])), JIG_SLOT: String(slot) };
  const started = Date.now();
  let output = "";
  for (; ; ) {
    const result = spawnSync9(ready, { cwd: worktree.path, env, shell: true, windowsHide: true, encoding: "utf8", timeout: timeout * 1e3 });
    if (result.status === 0) {
      print2(`slot ${slot} ready after ${Math.round((Date.now() - started) / 1e3)} s`);
      return 0;
    }
    output = lastLine(`${result.stdout ?? ""}
${result.stderr ?? ""}`);
    if (Date.now() - started + READY_INTERVAL_MS > timeout * 1e3) break;
    pause2(READY_INTERVAL_MS);
  }
  return fail4(`slot ${slot} not ready after ${timeout} s: ${ready} ${output === "" ? "printed nothing" : `last printed: ${output}`}`, 1);
};
var slotRelease = (args) => {
  const { positionals } = parseArgs14({ args, options: {}, allowPositionals: true, strict: true });
  const slot = parseSlotNumber(positionals[0]);
  if (positionals.length !== 1 || slot === void 0) return fail4("usage: slot release <N>", 2);
  const context = loadContext();
  const isRemoteStand = context.slots?.stand?.remote?.[String(slot)] !== void 0;
  const worktree = findSlot(context, slot);
  if (typeof worktree === "string" && !isRemoteStand) return fail4(worktree, 1);
  if (typeof worktree !== "string") clearOwner(worktree.path);
  if (context.slots?.stand !== void 0) releaseLease(context.mainRoot, slot);
  print2(`slot ${slot} released`);
  return 0;
};
var standOps = (context, slots) => ({
  mainRoot: context.mainRoot,
  projectRoot: context.projectRoot,
  slots,
  localSlots: () => new Map(slotWorktrees(listWorktrees(context.projectRoot), context.repo).map((worktree) => [worktree.slot, worktree.path])),
  ports: (slot) => slotPorts(slots, slot),
  show: (slot, ref, owner) => slotShow([String(slot), ref, "--force", "--owner", owner])
});
var withStand = (command) => (args) => {
  const context = loadContext();
  if (context.slots === void 0) return fail4("no slots section in .jig/config.jsonc", 2);
  return command(args, standOps(context, context.slots));
};
var slotShow = (args) => {
  const { values, positionals } = parseArgs14({
    args,
    options: { force: { type: "boolean" }, owner: { type: "string" } },
    allowPositionals: true,
    strict: true
  });
  const [slotText, ref] = positionals;
  const slot = parseSlotNumber(slotText);
  if (positionals.length !== 2 || slot === void 0 || ref === void 0) return fail4("usage: slot show <N> <branch|commit> [--force] [--owner <id>]", 2);
  const context = loadContext();
  const worktree = findSlot(context, slot);
  if (typeof worktree === "string") return fail4(worktree, 1);
  const changes = trackedChanges(worktree.path);
  if (changes.length > 0) {
    return fail4(`slot ${slot} has tracked changes; a slot only shows branches, edits belong in a feature worktree: ${changes.join(", ")}`, 1);
  }
  const owner = ownerIdOf({ flag: values.owner });
  if (values.force !== true) {
    const reason = refusalOf({ dir: worktree.path, owner });
    if (reason !== void 0) {
      return fail4(`slot ${slot} is ${reason}; switching it to ${ref} can break that work: pass --force to take the slot over (you are ${owner})`, 1);
    }
  }
  const before = headOf(worktree.path);
  const checkout = git(["checkout", "--detach", ref], worktree.path);
  if (!checkout.ok) return fail4(`git checkout --detach ${ref} failed in slot ${slot}: ${checkout.stderr.trim()}`, 1);
  const after = headOf(worktree.path);
  if (after !== void 0) writeOwner(worktree.path, { owner, commit: after });
  const changed = before === void 0 || after === void 0 ? [] : changedFiles2(worktree.path, before, after);
  const steps = installSteps(changed, context.slots?.install);
  const isRootDepsChange = steps.some((step) => step.dir === ".") || hasIgnoredLockKeyChange(worktree.path, changed);
  const deps = isRootDepsChange ? poolDeps(context, worktree.path) : void 0;
  if (deps?.kind === "failed") return fail4(`install failed in slot ${slot} ${toSlash(worktree.path)}: ${deps.detail}`, 1);
  for (const step of steps.filter((candidate) => candidate.dir !== "." || !isPoolServed(deps))) {
    process.stderr.write(`jig: lock file changed, running ${step.command} in ${step.dir}
`);
    const status = runInstall(step.command, resolve27(worktree.path, step.dir));
    if (status !== 0) return fail4(`install failed (exit ${status}) in slot ${slot} ${toSlash(worktree.path)}`, 1);
  }
  const ports = context.slots === void 0 ? {} : slotPorts(context.slots, slot);
  print2(`slot ${slot} ${toSlash(worktree.path)} at ${(after ?? "").slice(0, 12)} ${ref} ports ${formatPorts(ports)}`);
  return 0;
};
var subcommands2 = /* @__PURE__ */ new Map([
  ["new", slotNew],
  ["show", slotShow],
  ["ready", slotReady],
  ["release", slotRelease],
  ["acquire", withStand(standAcquire)],
  ["serve", withStand(standServe)],
  ["ls", slotLs],
  ["rm", slotRm]
]);
var runSlot = (args) => {
  const [name, ...rest] = args;
  const subcommand = name === void 0 ? void 0 : subcommands2.get(name);
  if (subcommand === void 0) return fail4(`usage: slot <${[...subcommands2.keys()].join("|")}>`, 2);
  return subcommand(rest);
};

// src/ui/ui.ts
import { parseArgs as parseArgs20 } from "node:util";

// src/ui/command.ts
var EXIT_FINDINGS2 = 1;
var EXIT_USAGE5 = 2;
var UsageError3 = class extends Error {
};
var isUsageError2 = (error) => error instanceof UsageError3 || error instanceof TypeError && "code" in error && typeof error.code === "string" && error.code.startsWith("ERR_PARSE_ARGS");
var projectRootOf = (cwd) => gitToplevel(cwd) ?? resolveProjectRoot(cwd);
var requireUi = (root) => {
  const config = loadConfig(root);
  if (config.error !== void 0) throw new Error(`config: ${config.error}`);
  if (config.ui === void 0) throw new Error('no "ui" section in .jig/config.jsonc: run jig init and add the proposed ui key, or write one (docs/configuration.md)');
  return config.ui;
};
var requireReferences = (root) => {
  const references = readReferences(root);
  if (references === void 0) throw new UsageError3(MISSING_REFERENCES);
  return references;
};

// src/ui/mockup/mockup.ts
import { readFileSync as readFileSync61 } from "node:fs";
import { parseArgs as parseArgs15 } from "node:util";

// src/ui/base.ts
var resolveUiBase = (root, given, command) => {
  try {
    const base = resolveBase(root, given, command);
    return { label: `${base.ref} (merge base ${base.mergeBase.slice(0, 8)})`, mergeBase: base.mergeBase, tracked: base.stats.map((stat) => stat.path) };
  } catch (error) {
    if (given !== void 0) throw error;
    return { label: "HEAD (no upstream: uncommitted and untracked files only)", mergeBase: "HEAD", tracked: [] };
  }
};

// src/ui/proof.ts
var recordPassed = (root, kind, message, io) => {
  try {
    const entry = recordUiProof(root, kind, message);
    io.out(`jig: recorded ${kind} proof at ${entry.ts}
`);
    return true;
  } catch (error) {
    io.err(`jig: ${kind} proof not recorded: ${error instanceof Error ? error.message : String(error)}
`);
    return false;
  }
};

// src/ui/reuse.ts
import { existsSync as existsSync40 } from "node:fs";
import { join as join62 } from "node:path";

// src/ui/text.ts
import { readFileSync as readFileSync59, statSync as statSync19 } from "node:fs";
var MAX_BYTES = 1e6;
var SNIFF_BYTES = 8e3;
var readText6 = (path2) => {
  try {
    if (statSync19(path2).size > MAX_BYTES) return void 0;
    const buffer = readFileSync59(path2);
    return buffer.subarray(0, SNIFF_BYTES).includes(0) ? void 0 : buffer.toString("utf8");
  } catch {
    return void 0;
  }
};

// src/ui/reuse.ts
var REUSE_RULE = "ui/raw-element";
var CREATE_CALLS = ["h", "createElement", "createVNode", "createElementVNode", "_createElementVNode", "jsx", "jsxs", "_jsx", "_jsxs", "jsxDEV", "_jsxDEV"];
var COMMENT_START = /^\s*(?:\/\/|\/\*|\*|<!--)/;
var escapeRegExp2 = (text6) => text6.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var elementPatterns = (element) => {
  const name = escapeRegExp2(element);
  return [
    new RegExp(`(?<![\\w$.])<${name}(?=[\\s/>]|$)`),
    new RegExp(`\\b(?:${CREATE_CALLS.join("|")})\\(\\s*(['"\`])${name}\\1`)
  ];
};
var rawElementsIn = (text6, elements, lines2) => {
  const patterns = elements.map((element) => ({ element, patterns: elementPatterns(element) }));
  const found = [];
  text6.split(/\r?\n/).forEach((content, index) => {
    const line = index + 1;
    if (!isOnChangedLine(lines2, line) || COMMENT_START.test(content)) return;
    for (const { element, patterns: own } of patterns) {
      if (own.some((pattern) => pattern.test(content))) found.push({ line, element });
    }
  });
  return found;
};
var changedFiles3 = (root, tracked) => {
  const untracked = (gitStatus(root) ?? []).filter((entry) => entry.status === "??").map((entry) => entry.path);
  return [.../* @__PURE__ */ new Set([...tracked, ...untracked])].map((path2) => path2.replace(/\\/g, "/")).filter((path2) => existsSync40(join62(root, path2)));
};
var checkReuse = (root, components, given) => {
  const base = resolveUiBase(root, given, "ui reuse");
  const isShared = createMatcher(components.dirs.map((dir2) => `${dir2.replace(/\\/g, "/").replace(/\/+$/, "")}/**`));
  const files = changedFiles3(root, base.tracked).filter((path2) => !isShared(path2) && exclusionOf(path2, root) === void 0);
  const lines2 = changedLines(root, files, base.mergeBase);
  const elements = Object.keys(components.map);
  const findings = [];
  for (const file of files) {
    const own = lines2.get(file);
    if (own === void 0) continue;
    const text6 = readText6(join62(root, file));
    if (text6 === void 0) continue;
    for (const { line, element } of rawElementsIn(text6, elements, own)) {
      const use = components.map[element] ?? "";
      findings.push({ tool: "ui", rule: REUSE_RULE, severity: "error", file, line, message: `use ${use} instead of <${element}>`, element, use });
    }
  }
  return { base: base.label, files: files.length, findings };
};
var formatReuse = (result) => {
  const lines2 = result.findings.map(formatFinding);
  const summary = result.findings.length === 0 ? "no raw elements on changed lines" : `${result.findings.length} raw elements on changed lines`;
  return [...lines2, `ui reuse: ${summary} (${result.files} files read, base ${result.base})`];
};

// src/ui/run.ts
import { spawnSync as spawnSync10 } from "node:child_process";
var CALL_TIMEOUT_MS = 3e5;
var MAX_BUFFER4 = 64 * 1024 * 1024;
var shellRunner = (command, cwd) => {
  const result = spawnSync10(command, { cwd, shell: true, encoding: "utf8", timeout: CALL_TIMEOUT_MS, maxBuffer: MAX_BUFFER4, windowsHide: true });
  return {
    code: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    ...result.error === void 0 ? {} : { error: result.error.message }
  };
};
var quoted2 = (value) => `"${value.replace(/"/g, '\\"')}"`;
var fillTemplate = (template, values) => template.replace(/\{(\w+)\}/g, (match, name) => {
  const value = values[name];
  if (value === void 0) return quoted2("");
  return typeof value === "number" ? String(value) : quoted2(value);
});
var ERROR_LINE = /^(?:\w*Error|error)\b/;
var failureOf = (result) => {
  if (result.error !== void 0) return result.error;
  const lines2 = (result.stderr.trim() || result.stdout.trim()).split("\n").map((line) => line.trim()).filter(Boolean);
  return lines2.find((line) => ERROR_LINE.test(line)) ?? lines2.at(-1) ?? `exit ${result.code}`;
};

// src/ui/tokens.ts
import { existsSync as existsSync41, readFileSync as readFileSync60 } from "node:fs";
import { resolve as resolve28 } from "node:path";

// src/ui/tree.ts
var NODE_KINDS = ["text", "shape", "group", "instance"];
var NODE_KEYS = ["id", "name", "kind", "text", "fill", "stroke", "font", "bounds", "radius", "opacity", "children"];
var FONT_KEYS = ["family", "size", "weight", "lineHeight"];
var BOUNDS_KEYS = ["x", "y", "width", "height"];
var STROKE_KEYS = ["color", "weight"];
var TREE_KEYS = ["$schema", "version", "name", "nodes"];
var normHex = (raw) => {
  let hex = raw.toUpperCase();
  if (hex.length === 3) hex = hex.split("").map((char) => char + char).join("");
  if (hex.length === 8) hex = hex.slice(0, 6) + (hex.slice(6) === "FF" ? "" : ` @${(parseInt(hex.slice(6), 16) / 255).toFixed(2)}`);
  return `#${hex}`;
};
var hexOf = (value) => {
  const out = [];
  for (const item of [value ?? []].flat()) {
    if (typeof item !== "string") continue;
    const text6 = item.trim();
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text6);
    if (hex !== null) out.push(normHex(hex[1] ?? ""));
    const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(text6);
    if (rgba !== null) {
      const channels = [1, 2, 3].map((index) => Number(rgba[index]).toString(16).padStart(2, "0")).join("").toUpperCase();
      out.push(`#${channels}${rgba[4] !== void 0 && rgba[4] !== "1" ? ` @${rgba[4]}` : ""}`);
    }
  }
  return out;
};
var normText = (text6) => text6.normalize("NFKD").replace(new RegExp("\\p{M}", "gu"), "").toLowerCase().replace(/\s+/g, " ").trim();
var readNumber = (validator, value, path2) => typeof value === "number" && Number.isFinite(value) ? value : validator.report(path2, "expected a number");
var readColor = (validator, value, path2) => {
  const color = validator.string(value, path2);
  if (color === void 0) return void 0;
  return hexOf(color).length > 0 ? color : validator.report(path2, "expected a color: #RGB, #RRGGBB, #RRGGBBAA, rgb() or rgba()");
};
var readStroke = (validator, value, path2) => {
  const object = validator.object(value, path2, STROKE_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["color"])) return void 0;
  const color = readColor(validator, object["color"], childPath(path2, "color"));
  const weight = object["weight"] === void 0 ? void 0 : readNumber(validator, object["weight"], childPath(path2, "weight"));
  return color === void 0 ? void 0 : { color, ...weight === void 0 ? {} : { weight } };
};
var readFont = (validator, value, path2) => {
  const object = validator.object(value, path2, FONT_KEYS);
  if (object === void 0) return void 0;
  const font = {};
  if (object["family"] !== void 0) {
    const family = validator.string(object["family"], childPath(path2, "family"));
    if (family !== void 0) font.family = family;
  }
  for (const key of ["size", "weight", "lineHeight"]) {
    if (object[key] === void 0) continue;
    const number = readNumber(validator, object[key], childPath(path2, key));
    if (number !== void 0) font[key] = number;
  }
  return font;
};
var readBounds = (validator, value, path2) => {
  const object = validator.object(value, path2, BOUNDS_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["width", "height"])) return void 0;
  const numbers = {};
  for (const key of BOUNDS_KEYS) {
    if (object[key] !== void 0) numbers[key] = readNumber(validator, object[key], childPath(path2, key));
  }
  return typeof numbers["width"] === "number" && typeof numbers["height"] === "number" ? numbers : void 0;
};
var readNode = (validator, value, path2, seen) => {
  const object = validator.object(value, path2, NODE_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["id"])) return void 0;
  const at2 = (key) => childPath(path2, key);
  const id = validator.string(object["id"], at2("id"));
  if (id === void 0) return void 0;
  if (id === "") validator.report(at2("id"), "is empty");
  if (seen.has(id)) validator.report(at2("id"), `duplicate id ${id}`);
  seen.add(id);
  const node = { id };
  const name = object["name"] === void 0 ? void 0 : validator.string(object["name"], at2("name"));
  const kind = object["kind"] === void 0 ? void 0 : validator.oneOf(object["kind"], at2("kind"), NODE_KINDS);
  const text6 = object["text"] === void 0 ? void 0 : validator.string(object["text"], at2("text"));
  const fill = object["fill"] === void 0 ? void 0 : readColor(validator, object["fill"], at2("fill"));
  const radius = object["radius"] === void 0 ? void 0 : readNumber(validator, object["radius"], at2("radius"));
  const opacity = object["opacity"] === void 0 ? void 0 : readNumber(validator, object["opacity"], at2("opacity"));
  const stroke = object["stroke"] === void 0 ? void 0 : readStroke(validator, object["stroke"], at2("stroke"));
  const font = object["font"] === void 0 ? void 0 : readFont(validator, object["font"], at2("font"));
  const bounds = object["bounds"] === void 0 ? void 0 : readBounds(validator, object["bounds"], at2("bounds"));
  let children;
  if (object["children"] !== void 0) {
    if (Array.isArray(object["children"])) {
      children = object["children"].flatMap((child, index) => readNode(validator, child, childPath(at2("children"), index), seen) ?? []);
    } else {
      validator.report(at2("children"), "expected an array");
    }
  }
  return {
    ...node,
    ...name === void 0 ? {} : { name },
    ...kind === void 0 ? {} : { kind },
    ...text6 === void 0 ? {} : { text: text6 },
    ...fill === void 0 ? {} : { fill },
    ...stroke === void 0 ? {} : { stroke },
    ...font === void 0 ? {} : { font },
    ...bounds === void 0 ? {} : { bounds },
    ...radius === void 0 ? {} : { radius },
    ...opacity === void 0 ? {} : { opacity },
    ...children === void 0 ? {} : { children }
  };
};
var parseTree = (text6) => {
  let value;
  try {
    value = JSON.parse(text6);
  } catch (error) {
    return { errors: [`$: not JSON: ${error instanceof Error ? error.message : String(error)}`] };
  }
  const validator = new Validator();
  const object = validator.object(value, "$", TREE_KEYS);
  if (object === void 0 || !required(validator, object, "$", ["version", "nodes"])) return { errors: validator.errors };
  if (object["version"] !== 1) validator.report("$.version", "expected 1");
  const list2 = object["nodes"];
  if (!Array.isArray(list2) || list2.length === 0) validator.report("$.nodes", "expected a non-empty array");
  const seen = /* @__PURE__ */ new Set();
  const nodes2 = Array.isArray(list2) ? list2.flatMap((node, index) => readNode(validator, node, childPath("$.nodes", index), seen) ?? []) : [];
  const name = object["name"] === void 0 ? void 0 : validator.string(object["name"], "$.name");
  if (validator.errors.length > 0) return { errors: validator.errors };
  return { tree: { version: 1, ...name === void 0 ? {} : { name }, nodes: nodes2 }, errors: [] };
};
var kindOf2 = (node) => node.kind ?? (node.text !== void 0 ? "text" : (node.children?.length ?? 0) > 0 ? "group" : "shape");
var flattenTree = (tree) => {
  const out = [];
  const visit = (node, depth) => {
    out.push({
      depth,
      kind: kindOf2(node),
      id: node.id,
      name: node.name ?? "",
      text: node.text ?? "",
      fill: hexOf(node.fill),
      stroke: { color: hexOf(node.stroke?.color), ...node.stroke?.weight === void 0 ? {} : { weight: node.stroke.weight } },
      ...node.font === void 0 ? {} : { font: node.font },
      ...node.bounds === void 0 ? {} : { bounds: node.bounds },
      ...node.radius === void 0 ? {} : { radius: node.radius },
      ...node.opacity === void 0 ? {} : { opacity: node.opacity }
    });
    node.children?.forEach((child) => visit(child, depth + 1));
  };
  tree.nodes.forEach((node) => visit(node, 0));
  return out;
};

// src/ui/tokens.ts
var MAX_ALIAS_DEPTH = 8;
var ALIAS = /^\{([^{}]+)\}$/;
var colorValue = (value) => isObject(value) && typeof value["hex"] === "string" ? value["hex"] : value;
var readJigExtension = (validator, value, path2) => {
  const empty = { themes: {}, refs: [] };
  if (value === void 0) return empty;
  const extensions = validator.object(value, path2, void 0);
  const jig = extensions?.["jig"];
  if (jig === void 0) return empty;
  const object = validator.object(jig, childPath(path2, "jig"), ["themes", "refs"]);
  if (object === void 0) return empty;
  const themes = object["themes"] === void 0 ? {} : validator.object(object["themes"], childPath(childPath(path2, "jig"), "themes"), void 0) ?? {};
  const refs = object["refs"] === void 0 ? [] : validator.strings(object["refs"], childPath(childPath(path2, "jig"), "refs")) ?? [];
  return { themes, refs };
};
var collect = (validator, value, names, path2, out) => {
  if (!isObject(value)) {
    validator.report(path2, "expected an object");
    return;
  }
  if (Object.hasOwn(value, "$value")) {
    const { themes, refs } = readJigExtension(validator, value["$extensions"], childPath(path2, "$extensions"));
    out.push({ name: names.join("."), type: value["$type"], value: value["$value"], themes, refs });
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (key.startsWith("$")) continue;
    collect(validator, child, [...names, key], childPath(path2, key), out);
  }
};
var parseTokens = (text6, label) => {
  let value;
  try {
    value = JSON.parse(text6);
  } catch (error) {
    return { raw: [], errors: [`${label}: not JSON: ${error instanceof Error ? error.message : String(error)}`] };
  }
  const validator = new Validator();
  const raw = [];
  collect(validator, value, [], "$", raw);
  return { raw, errors: validator.errors.map((error) => `${label}: ${error}`) };
};
var resolveColor = (value, byName, depth = 0) => {
  const plain = colorValue(value);
  if (typeof plain !== "string") return void 0;
  const alias = ALIAS.exec(plain.trim());
  if (alias === null) return hexOf(plain)[0];
  const target = byName.get(alias[1] ?? "");
  return target === void 0 || depth >= MAX_ALIAS_DEPTH ? void 0 : resolveColor(target.value, byName, depth + 1);
};
var resolveTokens = (raw) => {
  const byName = /* @__PURE__ */ new Map();
  for (const token of raw) if (!byName.has(token.name)) byName.set(token.name, token);
  const tokens = [];
  for (const token of byName.values()) {
    if (token.type === "dimension") continue;
    const value = resolveColor(token.value, byName);
    if (value === void 0) continue;
    const themes = {};
    for (const [theme, themed] of Object.entries(token.themes)) {
      const color = resolveColor(themed, byName);
      if (color !== void 0) themes[theme] = color;
    }
    tokens.push({ name: token.name, value, themes, refs: token.refs });
  }
  return tokens;
};
var resolveSize = (value, byName, depth = 0) => {
  if (typeof value === "number") return value;
  if (isObject(value) && typeof value["value"] === "number" && (value["unit"] === void 0 || value["unit"] === "px")) return value["value"];
  if (typeof value !== "string") return void 0;
  const alias = ALIAS.exec(value.trim());
  if (alias !== null) {
    const target = byName.get(alias[1] ?? "");
    return target === void 0 || depth >= MAX_ALIAS_DEPTH ? void 0 : resolveSize(target.value, byName, depth + 1);
  }
  const plain = /^(\d+(?:\.\d+)?)(px)?$/.exec(value.trim());
  return plain === null ? void 0 : Number(plain[1]);
};
var resolveSizeTokens = (raw) => {
  const byName = /* @__PURE__ */ new Map();
  for (const token of raw) if (!byName.has(token.name)) byName.set(token.name, token);
  const sizes = [];
  for (const token of byName.values()) {
    if (token.type !== "dimension") continue;
    const size2 = resolveSize(token.value, byName);
    if (size2 !== void 0) sizes.push({ name: token.name, size: size2, refs: token.refs });
  }
  return sizes;
};
var tokenColor = (token, theme) => theme === void 0 ? token.value : token.themes[theme] ?? token.value;
var loadTokens = (root, cwd, source2, extraFiles, run3) => {
  const raw = [];
  const errors = [];
  const files = extraFiles.length > 0 ? extraFiles.map((file) => resolve28(cwd, file)) : source2.files.map((file) => resolve28(root, file));
  for (const file of files) {
    if (!existsSync41(file)) {
      errors.push(`${file}: no such token file`);
      continue;
    }
    const parsed = parseTokens(readFileSync60(file, "utf8"), file);
    raw.push(...parsed.raw);
    errors.push(...parsed.errors);
  }
  if (source2.command !== void 0 && extraFiles.length === 0) {
    const result = run3(source2.command, root);
    if (result.code !== 0) {
      errors.push(`ui.tokens.command exited ${result.code ?? "without a code"}: ${(result.error ?? result.stderr).trim().split("\n").at(-1) ?? ""}`);
    } else {
      const parsed = parseTokens(result.stdout, "ui.tokens.command");
      raw.push(...parsed.raw);
      errors.push(...parsed.errors);
    }
  }
  return { tokens: resolveTokens(raw), sizes: resolveSizeTokens(raw), errors };
};

// src/ui/mockup/code.ts
import { readdirSync as readdirSync24, statSync as statSync20 } from "node:fs";
import { join as join63, posix as posix9 } from "node:path";
var TEST_PATH = /^_?_?tests?_?_?$|\.(test|spec|stories)\.[a-z]+$/;
var isTestFile2 = (file) => file.split(/[\\/]/).some((part) => TEST_PATH.test(part));
var statOrUndefined = (path2) => statSync20(path2, { throwIfNoEntry: false });
var loadCode = (root, paths, skip) => {
  const files = [];
  const walk2 = (path2) => {
    const stat = statOrUndefined(join63(root, path2));
    if (stat === void 0) {
      skip(`skip ${path2}: not found`);
      return;
    }
    if (stat.isDirectory()) {
      for (const entry of readdirSync24(join63(root, path2))) {
        if (entry !== "node_modules" && !entry.startsWith(".") && !TEST_PATH.test(entry)) walk2(posix9.join(path2, entry));
      }
    } else if (!TEST_PATH.test(posix9.basename(path2))) {
      files.push(path2);
    }
  };
  paths.forEach((path2) => walk2(posix9.normalize(path2.replace(/\\/g, "/"))));
  return files.flatMap((file) => {
    const text6 = readText6(join63(root, file));
    return text6 === void 0 ? [] : [{ file, lines: text6.split(/\r?\n/) }];
  });
};
var location = (file, index) => `${file}:${index + 1}`;
var escapeRegExp3 = (text6) => text6.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var refPattern = (ref) => new RegExp(`(?<![\\w-])${escapeRegExp3(ref)}(?![\\w-]|\\.\\w)`);
var collectCodeColors = (code, tokens, theme) => {
  const lookups = tokens.flatMap((token) => token.refs.map((ref) => ({ ref, pattern: refPattern(ref), hex: tokenColor(token, theme).split(" ")[0] ?? "" })));
  const colors = /* @__PURE__ */ new Map();
  const add2 = (hex, where2) => {
    const places = colors.get(hex) ?? [];
    places.push(where2);
    colors.set(hex, places);
  };
  for (const { file, lines: lines2 } of code) {
    lines2.forEach((line, index) => {
      for (const match of line.matchAll(/(?:#|\b0x)([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
        const digits = match[1] ?? "";
        if (match[0].startsWith("#") && digits.length === 3 && /^\d+$/.test(digits)) continue;
        add2(normHex(digits), location(file, index));
      }
      for (const { ref, pattern, hex } of lookups) {
        if (pattern.test(line)) add2(hex, `${location(file, index)} (${ref})`);
      }
    });
  }
  return { colors };
};
var parseRoles = (roles, normalize2) => roles.map((raw) => {
  const at2 = raw.lastIndexOf("=");
  const target = raw.slice(at2 + 1);
  const colon = target.lastIndexOf(":");
  return {
    sample: normalize2(raw.slice(0, at2)),
    file: colon > 0 ? target.slice(0, colon).replace(/\\/g, "/") : null,
    key: colon > 0 ? target.slice(colon + 1) : target,
    raw
  };
});
var declarationMentionsFont = (lines2, index) => {
  for (let at2 = index; at2 >= 0; at2--) {
    const line = lines2[at2] ?? "";
    if (/font/i.test(line)) return true;
    if (at2 < index && /^(export\b|const\b|let\b|function\b|class\b|\}|[A-Za-z_$])/.test(line)) return false;
  }
  return false;
};
var sizeTokenHits = (code, role, sizes) => {
  const token = sizes.find((candidate) => candidate.name === role.key || candidate.refs.includes(role.key));
  if (token === void 0) return [];
  const names = [.../* @__PURE__ */ new Set([role.key, ...token.refs])];
  const hits2 = [];
  for (const { file, lines: lines2 } of code) {
    if (role.file !== null && !file.endsWith(role.file)) continue;
    lines2.forEach((line, index) => {
      if (names.some((name) => line.includes(name))) hits2.push({ size: token.size, where: `${location(file, index)} (token ${token.name})` });
    });
  }
  return hits2;
};
var sizesInCode = (code, role, sizes = []) => {
  const viaToken = sizeTokenHits(code, role, sizes);
  if (viaToken.length > 0) return viaToken;
  const hits2 = [];
  const esc = role.key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const direct = new RegExp(`(?:^\\s*|[{,]\\s*|\\b(?:const|let|var|readonly|static)\\s+)${esc}\\s*[:=]\\s*(\\d+(?:\\.\\d+)?)\\b`);
  const block = new RegExp(`\\b${esc}\\s*:\\s*\\{\\s*$|\\b${esc}\\s*:\\s*\\{(?![^}]*\\})`);
  for (const { file, lines: lines2 } of code) {
    if (role.file !== null && !file.endsWith(role.file)) continue;
    lines2.forEach((line, index) => {
      if (!declarationMentionsFont(lines2, index)) return;
      for (const match of line.matchAll(new RegExp(direct, "g"))) hits2.push({ size: Number(match[1]), where: location(file, index) });
      if (!block.test(line)) return;
      for (let at2 = index + 1; at2 < Math.min(lines2.length, index + 10); at2++) {
        const next = lines2[at2] ?? "";
        const preset = /\bdefault\s*:\s*(\d+(?:\.\d+)?)\b/.exec(next);
        if (preset !== null) {
          hits2.push({ size: Number(preset[1]), where: location(file, at2) });
          break;
        }
        if (/^\s*\},?\s*$/.test(next)) break;
      }
    });
  }
  return hits2;
};

// src/ui/mockup/report.ts
var LIBRARY_UI_SHARE = 0.3;
var NEAR = 4;
var UI_KEY = /\b(label|title|text|placeholder|tooltip|caption|header|heading|description|hint)\s*[:=]\s*$/i;
var IDENTIFIER_LIKE = /^[a-z][\w.-]*$|^[A-Z0-9_]+$|^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+$/;
var PATH_LIKE = /^[#.\/@]|^[\w.-]+\.[a-z]{2,4}$|^\S+\/\S+$/;
var FAIL_LINES = [
  "FAIL. The mockup is the source of truth for the whole component, not only for the part the task names.",
  "  MISSING: set the code to the mockup value.",
  "  UNMAPPED, NOT FOUND, TYPO (typography): map every text role with --role, then set each font size default to the mockup.",
  "  WRONG NODE: check the component drawn on the canvas, not the app UI around it.",
  "  NOT IN MOCKUP, DUPLICATE: the mockup has no such control. Make the control that already exists do the job instead of adding one; renaming a label does not clear the line.",
  "  Fix every line before jig pre-mr, also one that predates your change or changes how saved data looks: that goes in the merge request, not in a question.",
  "  Ask the user only where the task text itself contradicts the mockup.",
  "EXTRA lines are for review only: a color of a state the mockup does not draw (hover, tooltip) may stay."
];
var PASS_LINE = "PASS. EXTRA lines are for review only: a color of a state the mockup does not draw (hover, tooltip) may stay.";
var text5 = (value, fallback = "") => value === void 0 || value === null ? fallback : String(value);
var subtreeOf = (nodes2, rootIndex) => {
  const root = nodes2[rootIndex];
  if (root === void 0) return [];
  const out = [];
  for (let at2 = rootIndex + 1; at2 < nodes2.length && (nodes2[at2]?.depth ?? 0) > root.depth; at2++) out.push(nodes2[at2]);
  return out;
};
var sampleTexts = (list2, max = 4) => [...new Set(list2.map((node) => node.text).filter(Boolean))].slice(0, max);
var libraryShare = (list2) => list2.filter((node) => node.kind === "instance").length / Math.max(1, list2.length);
var rgbOf = (hex) => [1, 3, 5].map((at2) => parseInt(hex.slice(at2, at2 + 2), 16));
var isNear = (a, b) => {
  const [r, g, bl] = rgbOf(a);
  const [r2, g2, b2] = rgbOf(b);
  return Math.max(Math.abs((r ?? 0) - (r2 ?? 0)), Math.abs((g ?? 0) - (g2 ?? 0)), Math.abs((bl ?? 0) - (b2 ?? 0))) <= NEAR;
};
var topNodes = (nodes2) => {
  const roots = nodes2.filter((node) => node.depth === 0);
  const single = roots.length === 1 && nodes2.length > 1;
  return nodes2.filter((node) => node.depth === (single ? 1 : 0));
};
var listTopNodes = (nodes2) => {
  const lines2 = ["Top nodes of the reference (pass the component with --component <id>):"];
  for (const node of topNodes(nodes2)) {
    const own = subtreeOf(nodes2, nodes2.indexOf(node));
    const texts = sampleTexts(own, 3).map((sample) => JSON.stringify(sample)).join(", ");
    const kind = own.length >= 10 ? libraryShare(own) > LIBRARY_UI_SHARE ? "  [app UI from library instances]" : "  [drawn shapes: a scene component?]" : "";
    lines2.push(`  ${node.id}  ${node.kind}${node.name === "" ? "" : ` "${node.name}"`}  ${own.length} nodes  ${texts}${kind}`);
  }
  return lines2;
};
var describeNode = (node) => {
  const size2 = node.bounds === void 0 ? "" : ` ${node.bounds.width}\xD7${node.bounds.height}`;
  return `${node.kind}${node.name === "" ? "" : ` "${node.name}"`}${node.text === "" ? size2 : ` ${JSON.stringify(node.text)}`}`;
};
var colorsSection = (ctx) => {
  const { input, comp, counts } = ctx;
  const mockColors = /* @__PURE__ */ new Map();
  const addColor = (hex, role, node) => {
    const entry = mockColors.get(hex) ?? { uses: 0, roles: /* @__PURE__ */ new Map() };
    entry.uses++;
    const key = `${role} ${describeNode(node)}`;
    entry.roles.set(key, (entry.roles.get(key) ?? 0) + 1);
    mockColors.set(hex, entry);
  };
  for (const node of comp) {
    for (const hex of node.fill) addColor(hex, node.kind === "text" ? "text" : "fill", node);
    for (const hex of node.stroke.color) addColor(hex, `stroke ${text5(node.stroke.weight)}`.trim(), node);
  }
  const out = ["", "## colors (mockup component \u2192 code)"];
  const codeColors = input.colors.colors;
  const nearest = (hex) => {
    for (const [other, where2] of codeColors) if (isNear(hex, other)) return { hex: other, where: where2 };
    return null;
  };
  for (const [hex, entry] of [...mockColors].sort((a, b) => b[1].uses - a[1].uses)) {
    const base = hex.split(" ")[0] ?? hex;
    const exact = codeColors.get(base);
    const near = exact === void 0 ? nearest(base) : null;
    const where2 = exact ?? near?.where;
    if (where2 === void 0) counts.missing++;
    const roles = [...entry.roles].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([role, count]) => `${role}${count > 1 ? ` \xD7${count}` : ""}`).join("; ");
    const tag = exact !== void 0 ? "ok     " : near !== null ? `\u2248${near.hex}` : "MISSING";
    const source2 = where2 === void 0 ? "" : `  \u2190 ${where2.slice(0, 2).join(", ")}${where2.length > 2 ? ` +${where2.length - 2}` : ""}`;
    out.push(`${tag} ${hex.padEnd(8)} ${String(entry.uses).padStart(3)} uses: ${roles}${source2}`);
  }
  out.push("", "## extra colors (code \u2192 not in the mockup component)");
  const mockBases = [...mockColors.keys()].map((hex) => hex.split(" ")[0] ?? hex);
  for (const [hex, where2] of codeColors) {
    if (mockBases.some((mock) => isNear(hex, mock))) continue;
    counts.extra++;
    out.push(`EXTRA   ${hex}  ${where2.slice(0, 3).join(", ")}${where2.length > 3 ? ` +${where2.length - 3}` : ""}`);
  }
  if (counts.extra === 0) out.push("none");
  return out;
};
var typographySection = (ctx) => {
  const { input, comp, counts } = ctx;
  const groups = /* @__PURE__ */ new Map();
  for (const node of comp) {
    if (node.kind !== "text" || node.font === void 0) continue;
    const { font } = node;
    const lineHeight = font.lineHeight === void 0 ? "" : ` lh ${font.lineHeight}`;
    const key = `${text5(font.family, "?")} ${text5(font.weight)} ${text5(font.size, "?")}px${lineHeight} ${node.fill.join(",")}`;
    groups.set(key, [...groups.get(key) ?? [], node]);
  }
  const roles = parseRoles(input.roles, normText);
  const out = ["", "## typography (mockup component)"];
  for (const [key, list2] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    const size2 = list2[0]?.font?.size;
    const texts = [...new Set(list2.map((node) => node.text).filter(Boolean))];
    const role = roles.find((candidate) => texts.some((sample) => normText(sample) === candidate.sample));
    let verdict2;
    if (role === void 0) {
      counts.typography++;
      verdict2 = "UNMAPPED";
    } else {
      const hits2 = sizesInCode(input.code, role, input.sizeTokens);
      const wrong = hits2.filter((hit) => hit.size !== size2);
      if (hits2.length === 0) {
        counts.typography++;
        verdict2 = `NOT FOUND ${role.key}`;
      } else if (wrong.length > 0) {
        counts.typography++;
        verdict2 = `TYPO ${role.key} = ${wrong.map((hit) => `${hit.size} at ${hit.where}`).join(", ")}; mockup ${text5(size2)}`;
      } else {
        verdict2 = `ok ${role.key} \u2190 ${hits2.slice(0, 2).map((hit) => hit.where).join(", ")}`;
      }
    }
    out.push(`${key.padEnd(44)} ${String(list2.length).padStart(3)} \xD7  ${texts.slice(0, 5).map((sample) => JSON.stringify(sample)).join(", ")}  ${verdict2}`);
  }
  if (counts.typography > 0) {
    out.push(`Each UNMAPPED row needs --role "<one of its texts>=[<file>:]<key>": the code key that holds that text's font size, or the name or a ref of the size token ($type dimension in the token table) the code styles that text with; NOT FOUND and TYPO rows need the code default set to the mockup size.`);
  }
  return out;
};
var geometrySection = (ctx) => {
  const { nodes: nodes2, comp, variants } = ctx;
  const first = variants[0];
  const out = ["", `## geometry (first child ${first?.id ?? "-"}, and shapes outside it)`];
  const firstVariant = first === void 0 ? [] : subtreeOf(nodes2, nodes2.indexOf(first));
  const shapeKey = (node) => {
    const fill = node.fill.join(",");
    const stroke = node.stroke.color.join(",");
    const hasRadius = node.radius !== void 0 && node.radius !== 0;
    const size2 = node.bounds === void 0 ? "?\xD7?" : `${node.bounds.width}\xD7${node.bounds.height}`;
    return `${node.kind} ${size2}${fill ? ` fill ${fill}` : ""}${stroke ? ` stroke ${stroke} ${text5(node.stroke.weight)}` : ""}${hasRadius ? ` radius ${node.radius}` : ""}${node.opacity !== void 0 ? ` opacity ${node.opacity}` : ""}`;
  };
  const isShape = (node) => node.kind !== "text" && node.kind !== "group";
  const outside = comp.filter((node) => !firstVariant.includes(node) && !variants.includes(node) && isShape(node));
  const shapes = /* @__PURE__ */ new Map();
  for (const node of [...firstVariant.filter(isShape), ...outside]) {
    const key = shapeKey(node);
    shapes.set(key, (shapes.get(key) ?? 0) + 1);
  }
  for (const [key, count] of shapes) out.push(`${key}${count > 1 ? `  \xD7${count}` : ""}`);
  return out;
};
var pathspec2 = (paths) => paths.length > 0 ? ["--", ...paths] : [];
var baseCodeOf = (root, base, paths, code) => {
  const deleted = git(["-c", "core.quotePath=false", "diff", "--name-only", "--diff-filter=D", base, ...pathspec2(paths)], root);
  const files = [...code.map((entry) => entry.file), ...deleted.stdout.split("\n").filter((file) => file !== "" && !isTestFile2(file))];
  return files.map((file) => {
    const shown = git(["show", `${base}:${file}`], root);
    return { file, lines: shown.ok ? shown.stdout.split(/\r?\n/) : [] };
  });
};
var isVisibleString = (label, before) => {
  if (!new RegExp("\\p{L}", "u").test(label) || PATH_LIKE.test(label)) return false;
  return UI_KEY.test(before) || !IDENTIFIER_LIKE.test(label);
};
var labelHits = (code) => {
  const hits2 = /* @__PURE__ */ new Map();
  for (const { file, lines: lines2 } of code) {
    const source2 = languageFor(file)?.labelSource?.(lines2.join("\n")).split("\n") ?? lines2;
    source2.forEach((line, index) => {
      for (const match of line.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
        const label = match[2] ?? "";
        if (label.includes("${") || label.length < 2 || !isVisibleString(label, line.slice(0, match.index))) continue;
        const places = hits2.get(label) ?? [];
        places.push({ file, index });
        hits2.set(label, places);
      }
    });
  }
  return hits2;
};
var labelsSection = (ctx) => {
  const { input, nodes: nodes2, counts } = ctx;
  const out = [];
  const changed = changedLines(input.root, input.code.map(({ file }) => file), input.base);
  const previous = labelHits(baseCodeOf(input.root, input.base, input.paths, input.code));
  const mockTexts = nodes2.map((node) => node.text).filter(Boolean).map((sample) => normText(sample.replace(/\{\/?\w+\}|\*\*/g, "")));
  const inMockup = (label) => {
    const wanted = normText(label);
    return mockTexts.some((sample) => sample === wanted || ` ${sample} `.includes(` ${wanted} `));
  };
  let kept = 0;
  for (const [label, hits2] of labelHits(input.code)) {
    const earlier = previous.get(label) ?? [];
    const added = hits2.find(({ file, index }) => isOnChangedLine(changed.get(file), index + 1)) ?? (hits2.length > earlier.length ? hits2.find(({ file }) => hits2.filter((hit) => hit.file === file).length > earlier.filter((hit) => hit.file === file).length) : void 0);
    if (added === void 0) continue;
    const after = hits2.map(({ file, index }) => location(file, index));
    const before = earlier.length;
    if (after.length <= before) {
      kept++;
      continue;
    }
    const notIn = before === 0 && !inMockup(label);
    const duplicate = after.length > 1;
    if (notIn) counts.notInMockup++;
    if (duplicate) counts.duplicate++;
    const tags = [notIn && "NOT IN MOCKUP", duplicate && "DUPLICATE"].filter(Boolean).join(" + ") || "ok";
    out.push(`${tags.padEnd(13)} ${JSON.stringify(label)}  ${duplicate ? `now ${after.length}\xD7, was ${before}\xD7: ${after.slice(0, 4).join(", ")}` : added.file}`);
  }
  if (kept > 0) out.push(`(${kept} strings on changed lines stand in the code no more often than before)`);
  if (out.length === 0) out.push(`none (diff against ${input.base.slice(0, 12)})`);
  return ["", "## labels the change adds", ...out];
};
var buildReport2 = (input) => {
  const nodes2 = flattenTree(input.tree);
  const rootIndex = nodes2.findIndex((node) => node.id === input.componentId);
  const root = nodes2[rootIndex];
  if (root === void 0) return { type: "unknown-node" };
  const comp = subtreeOf(nodes2, rootIndex);
  const variants = nodes2.filter((node, at2) => at2 > rootIndex && node.depth === root.depth + 1 && at2 <= rootIndex + comp.length);
  const counts = { missing: 0, extra: 0, notInMockup: 0, duplicate: 0, typography: 0, wrongNode: 0 };
  const ctx = { input, nodes: nodes2, rootIndex, comp, variants, counts };
  const out = [`# ui mockup ${input.referenceName} ${root.id}${root.name === "" ? "" : ` "${root.name}"`}: ${comp.length} nodes, ${variants.length} children`];
  if (!input.isAppUi && libraryShare(comp) > LIBRARY_UI_SHARE) {
    counts.wrongNode++;
    out.push(
      `WRONG NODE: ${Math.round(libraryShare(comp) * 100)}% of this node is library instances, so it is app UI (a panel, a toolbar), not the component drawn on the canvas. Pick the node of the component itself from the list without --component; pass --ui only when the task is that app UI.`
    );
  }
  for (const variant of variants.slice(0, 12)) {
    const texts = sampleTexts(subtreeOf(nodes2, nodes2.indexOf(variant)).concat(variant), 3).map((sample) => JSON.stringify(sample)).join(", ");
    out.push(`  ${variant.id} ${describeNode(variant)}${texts === "" ? "" : `  ${texts}`}`);
  }
  out.push(...colorsSection(ctx), ...typographySection(ctx), ...geometrySection(ctx), ...labelsSection(ctx));
  out.push("", `summary: ${counts.missing} MISSING, ${counts.extra} EXTRA, ${counts.notInMockup} NOT IN MOCKUP, ${counts.duplicate} DUPLICATE, ${counts.typography} TYPOGRAPHY${counts.wrongNode > 0 ? ", WRONG NODE" : ""}`);
  const blocking = counts.missing + counts.notInMockup + counts.duplicate + counts.typography + counts.wrongNode;
  out.push(...blocking > 0 ? FAIL_LINES : [PASS_LINE]);
  return { type: "report", report: { lines: out, counts, blocking } };
};

// src/ui/mockup/mockup.ts
var MOCKUP_USAGE = `usage: jig ui mockup <n> [--component <node id>] [--theme <name>] [--tokens <DTCG file>]... [--base <ref>] [--role "<text>=[<file>:]<key>"]... [--ui] [<code path>...]

Compares the node tree attached to reference <n> (jig ui reference attach <n> --tree, schema/ui-tree.schema.json) with the code that implements it.
  <n>          the reference number from jig ui reference
  --component  node id of one component in the tree; without it, lists the top nodes and exits
  --theme      the theme whose token values stand for the reference (default: the first of ui.themes)
  --tokens     DTCG token files (schema/ui-tokens.schema.json) instead of ui.tokens: a token whose refs the code names counts as its color
  --base       git ref the change started from (default: merge base with the upstream or origin/HEAD)
  --role       "<mockup text>=[<file>:]<key>": the code key that holds the font size of the text role the sample belongs to, or the name or a ref of a size token ($type dimension) the code uses for it; one per typography row
  --ui         the component is app UI assembled from library instances (a panel, a toolbar), not a drawn one
  code paths   files or folders holding the component and its spec, tests are skipped; default: every changed file

Exit 1 while a MISSING, NOT IN MOCKUP, DUPLICATE, typography or WRONG NODE line stands.`;
var EXIT_FAILURE = 2;
var mockup = (args, ctx) => {
  const { values, positionals } = parseArgs15({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      component: { type: "string" },
      theme: { type: "string" },
      tokens: { type: "string", multiple: true },
      base: { type: "string" },
      role: { type: "string", multiple: true },
      ui: { type: "boolean" },
      help: { type: "boolean", short: "h" }
    }
  });
  if (values.help === true) {
    ctx.io.out(`${MOCKUP_USAGE}
`);
    return 0;
  }
  const [reference2, ...codePaths] = positionals;
  const n = Number(reference2);
  if (reference2 === void 0 || !Number.isInteger(n)) throw new UsageError3(MOCKUP_USAGE);
  const root = projectRootOf(ctx.cwd);
  const config = loadConfig(root);
  if (config.error !== void 0) throw new Error(`config: ${config.error}`);
  const entry = requireReferences(root).entries.find((own) => own.n === n);
  if (entry === void 0) throw new UsageError3(`no reference ${n}: jig ui reference lists them`);
  if (entry.tree === void 0) throw new UsageError3(`reference ${n} has no tree: jig ui reference attach ${n} --tree <json>`);
  const parsed = parseTree(readFileSync61(referencePath2(root, entry.tree), "utf8"));
  if (parsed.tree === void 0) throw new Error(`reference ${n} tree is not a jig node tree (schema/ui-tree.schema.json):
${parsed.errors.join("\n")}`);
  const { tree } = parsed;
  if (values.component === void 0) {
    ctx.io.out(`${listTopNodes(flattenTree(tree)).join("\n")}
`);
    return 0;
  }
  if (!flattenTree(tree).some((node) => node.id === values.component)) {
    ctx.io.err(`node ${values.component} not in the tree of reference ${n}
`);
    return EXIT_FAILURE;
  }
  const base = resolveUiBase(root, values.base, "ui mockup");
  const given = toRootPaths(root, ctx.cwd, codePaths);
  const paths = given.length > 0 ? given : changedFiles3(root, base.tracked).filter((path2) => exclusionOf(path2, root) === void 0);
  if (paths.length === 0) throw new UsageError3(`no code paths: pass the files or folders of the component

${MOCKUP_USAGE}`);
  const skip = (message) => ctx.io.err(`${message}
`);
  const loaded = loadTokens(root, ctx.cwd, config.ui?.tokens ?? { files: [] }, values.tokens ?? [], ctx.run ?? shellRunner);
  if (loaded.errors.length > 0) {
    ctx.io.err(`${loaded.errors.map((error) => `jig: tokens: ${error}`).join("\n")}
`);
    return EXIT_FAILURE;
  }
  const code = loadCode(root, paths, skip);
  const colors = collectCodeColors(code, loaded.tokens, values.theme ?? config.ui?.themes[0]?.name);
  const result = buildReport2({
    root,
    referenceName: `reference ${n}`,
    tree,
    componentId: values.component,
    code,
    colors,
    roles: values.role ?? [],
    sizeTokens: loaded.sizes,
    isAppUi: values.ui === true,
    base: base.mergeBase,
    paths
  });
  if (result.type === "unknown-node") return EXIT_FAILURE;
  ctx.io.out(`${result.report.lines.join("\n")}
`);
  if (result.report.blocking > 0) return EXIT_FINDINGS2;
  recordPassed(root, mockupRule(n), `jig ui mockup ${n} --component ${values.component}`, ctx.io);
  return 0;
};

// src/ui/prove/prove.ts
import { existsSync as existsSync43, mkdirSync as mkdirSync29, readFileSync as readFileSync65, rmSync as rmSync19, statSync as statSync22, writeFileSync as writeFileSync27 } from "node:fs";
import { dirname as dirname25, join as join65, relative as relative16 } from "node:path";
import { parseArgs as parseArgs16 } from "node:util";

// src/ui/prove/report.ts
import { existsSync as existsSync42, readFileSync as readFileSync62 } from "node:fs";
import { join as join64 } from "node:path";

// src/ui/prove/acceptance.ts
function readAcceptance(raw, validator) {
  const root = validator.object(raw, "acceptance", ["title", "summary", "risks", "wording", "examples", "diagrams", "files", "checks"]) ?? {};
  function records(object, name, keys, path2, parse3) {
    const value = object[name];
    if (value === void 0) return [];
    if (!Array.isArray(value)) {
      validator.report(path2, "expected an array");
      return [];
    }
    return value.map((item, index) => {
      const key = path2 + "[" + index + "]";
      return parse3(validator.object(item, key, keys) ?? {}, key);
    });
  }
  function rows2(name, keys, parse3) {
    return records(root, name, keys, "acceptance." + name, parse3);
  }
  function text6(row, path2, key) {
    const value = validator.string(row[key], path2 + "." + key);
    if (value?.trim() === "") validator.report(path2 + "." + key, "expected nonempty text");
    return value ?? "";
  }
  function optional(row, path2, key) {
    return row[key] === void 0 ? void 0 : text6(row, path2, key);
  }
  function rectangle(value, path2) {
    if (Array.isArray(value) && value.length === 4 && value.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0) && value[2] > 0 && value[3] > 0 && value[0] + value[2] <= 100 && value[1] + value[3] <= 100) return value;
    validator.report(path2 + ".area", "expected [left, top, width, height] in percent inside the capture");
    return [];
  }
  return {
    title: optional(root, "acceptance", "title"),
    summary: optional(root, "acceptance", "summary"),
    checks: rows2("checks", ["title", "result", "evidence"], (row, path2) => ({
      title: text6(row, path2, "title"),
      result: text6(row, path2, "result"),
      evidence: text6(row, path2, "evidence")
    })),
    risks: rows2("risks", ["title", "impact", "cause", "action", "evidence"], (row, path2) => ({
      title: text6(row, path2, "title"),
      impact: text6(row, path2, "impact"),
      cause: text6(row, path2, "cause"),
      action: text6(row, path2, "action"),
      evidence: text6(row, path2, "evidence")
    })),
    wording: rows2("wording", ["text", "component", "shot", "area"], (row, path2) => {
      if (row.area !== void 0 && !row.shot) validator.report(path2 + ".area", "requires a shot");
      return {
        text: text6(row, path2, "text"),
        component: text6(row, path2, "component"),
        shot: optional(row, path2, "shot"),
        area: row.area === void 0 ? void 0 : rectangle(row.area, path2)
      };
    }),
    examples: rows2("examples", ["title", "shot", "reference", "before", "notes"], (row, path2) => {
      if (row.reference !== void 0 && row.before !== void 0) validator.report(path2, "choose reference or before");
      return {
        title: text6(row, path2, "title"),
        shot: text6(row, path2, "shot"),
        reference: optional(row, path2, "reference"),
        before: optional(row, path2, "before"),
        notes: records(row, "notes", ["text", "area"], path2 + ".notes", (note, key) => ({
          text: text6(note, key, "text"),
          area: rectangle(note.area, key)
        }))
      };
    }),
    diagrams: rows2("diagrams", ["title", "source"], (row, path2) => ({ title: text6(row, path2, "title"), source: text6(row, path2, "source") })),
    files: rows2("files", ["path", "change", "description", "kind"], (row, path2) => ({
      path: text6(row, path2, "path"),
      change: text6(row, path2, "change"),
      description: text6(row, path2, "description"),
      kind: row.kind === void 0 ? void 0 : validator.oneOf(row.kind, path2 + ".kind", ["added", "modified", "deleted", "renamed"])
    }))
  };
}

// src/ui/prove/report.ts
function readReport(dir2, lang) {
  const file = join64(dir2, "report.json");
  const validator = new Validator();
  let raw = {};
  if (existsSync42(file)) {
    try {
      raw = JSON.parse(readFileSync62(file, "utf8"));
    } catch {
      throw new UsageError3(`${file}: invalid JSON`);
    }
  }
  const input = validator.object(raw, "$", ["screens", "labels", "review", "mockup", "decisions", "acceptance"]) ?? {};
  const acceptance = readAcceptance(input.acceptance === void 0 ? {} : input.acceptance, validator);
  const screens = /* @__PURE__ */ new Map();
  const labels = /* @__PURE__ */ new Map();
  for (const [id, value] of Object.entries(validator.object(input.screens ?? {}, "screens", void 0) ?? {})) {
    const screen = validator.string(value, `screens.${id}`);
    if (screen) screens.set(id, screen);
  }
  for (const [id, value] of Object.entries(validator.object(input.labels ?? {}, "labels", void 0) ?? {})) {
    const pair = validator.object(value, `labels.${id}`, ["en", "ru"]);
    for (const [key, text6] of Object.entries(pair ?? {})) {
      const label = validator.string(text6, `labels.${id}.${key}`);
      if (label && key === lang) labels.set(id, label);
    }
  }
  const summary = (key) => input[key] === void 0 ? void 0 : validator.string(input[key], key);
  const review = summary("review");
  const mockup2 = summary("mockup");
  const decisions = summary("decisions");
  if (validator.errors.length) throw new UsageError3(`${file}: ${validator.errors.join("; ")}`);
  return { lang, screens, labels, review, mockup: mockup2, decisions, acceptance };
}

// src/ui/prove/formats.ts
var SHOT_FILE = "shot.png";
var AUDIT_FILE = "audit.json";
var COMBO_RESULT_FILE = "result.json";
var DEFAULT_STATE = "screen";
var AUDIT_KINDS = ["layout", "scene"];
var SEVERITIES3 = ["error", "warn"];
var FILE_KEYS2 = ["$schema", "version", "audits"];
var AUDIT_KEYS = ["kind", "scanned", "findings", "note", "shot"];
var FINDING_KEYS = ["rule", "severity", "target", "rect", "detail"];
var TARGET_KEYS2 = ["testid", "role", "name", "text", "selector"];
var RECT_KEYS = ["x", "y", "width", "height"];
var RESULT_KEYS = ["$schema", "version", "scaleFactor", "failure", "states"];
var STATE_KEYS = ["name", "shot", "audit", "failure"];
var readTarget2 = (validator, value, path2) => {
  const object = validator.object(value, path2, TARGET_KEYS2);
  if (object === void 0 || !required(validator, object, path2, ["selector"])) return void 0;
  const text6 = (key) => object[key] === void 0 ? void 0 : validator.string(object[key], childPath(path2, key));
  const selector = text6("selector");
  if (selector === void 0) return void 0;
  const [testid, role, name, label] = [text6("testid"), text6("role"), text6("name"), text6("text")];
  return {
    selector,
    ...testid === void 0 ? {} : { testid },
    ...role === void 0 ? {} : { role },
    ...name === void 0 ? {} : { name },
    ...label === void 0 ? {} : { text: label }
  };
};
var readRect = (validator, value, path2) => {
  const object = validator.object(value, path2, RECT_KEYS);
  if (object === void 0 || !required(validator, object, path2, [...RECT_KEYS])) return void 0;
  const [x, y, width, height] = RECT_KEYS.map((key) => typeof object[key] === "number" ? object[key] : validator.report(childPath(path2, key), "expected a number"));
  return x === void 0 || y === void 0 || width === void 0 || height === void 0 ? void 0 : { x, y, width, height };
};
var readFinding = (validator, value, path2) => {
  const object = validator.object(value, path2, FINDING_KEYS);
  if (object === void 0 || !required(validator, object, path2, [...FINDING_KEYS])) return void 0;
  const rule = validator.string(object["rule"], childPath(path2, "rule"));
  const severity = validator.oneOf(object["severity"], childPath(path2, "severity"), SEVERITIES3);
  const target = readTarget2(validator, object["target"], childPath(path2, "target"));
  const rect = readRect(validator, object["rect"], childPath(path2, "rect"));
  const detail = validator.string(object["detail"], childPath(path2, "detail"));
  if (rule === void 0 || severity === void 0 || target === void 0 || rect === void 0 || detail === void 0) return void 0;
  return { rule, severity, target, rect, detail };
};
var readAudit = (validator, value, path2) => {
  const object = validator.object(value, path2, AUDIT_KEYS);
  if (object === void 0 || !required(validator, object, path2, ["kind", "findings"])) return void 0;
  const kind = validator.oneOf(object["kind"], childPath(path2, "kind"), AUDIT_KINDS);
  const list2 = object["findings"];
  if (!Array.isArray(list2)) return validator.report(childPath(path2, "findings"), "expected an array");
  const findings = list2.flatMap((finding, index) => readFinding(validator, finding, childPath(childPath(path2, "findings"), index)) ?? []);
  const scanned = object["scanned"] === void 0 ? void 0 : validator.integer(object["scanned"], childPath(path2, "scanned"), 0);
  const note = object["note"] === void 0 ? void 0 : validator.string(object["note"], childPath(path2, "note"));
  const shot = object["shot"] === void 0 ? void 0 : validator.string(object["shot"], childPath(path2, "shot"));
  if (kind === void 0) return void 0;
  return {
    kind,
    errors: findings.filter((finding) => finding.severity === "error").length,
    warnings: findings.filter((finding) => finding.severity === "warn").length,
    ...scanned === void 0 ? {} : { scanned },
    findings,
    ...note === void 0 ? {} : { note },
    ...shot === void 0 ? {} : { shot }
  };
};
var parseJson2 = (text6) => {
  try {
    return { value: JSON.parse(text6), errors: [] };
  } catch (error) {
    return { errors: [`$: not JSON: ${error instanceof Error ? error.message : String(error)}`] };
  }
};
var parseAudit = (text6) => {
  const json = parseJson2(text6);
  if (json.errors.length > 0) return { errors: json.errors };
  const validator = new Validator();
  const object = validator.object(json.value, "$", FILE_KEYS2);
  if (object === void 0 || !required(validator, object, "$", ["version", "audits"])) return { errors: validator.errors };
  if (object["version"] !== 1) validator.report("$.version", "expected 1");
  const list2 = object["audits"];
  if (!Array.isArray(list2) || list2.length === 0) validator.report("$.audits", "expected a non-empty array");
  const audits = Array.isArray(list2) ? list2.flatMap((audit, index) => readAudit(validator, audit, childPath("$.audits", index)) ?? []) : [];
  return validator.errors.length > 0 ? { errors: validator.errors } : { audits, errors: [] };
};
var parseComboResult = (text6) => {
  const json = parseJson2(text6);
  if (json.errors.length > 0) return { errors: json.errors };
  const validator = new Validator();
  const object = validator.object(json.value, "$", RESULT_KEYS);
  if (object === void 0 || !required(validator, object, "$", ["version"])) return { errors: validator.errors };
  if (object["version"] !== 1) validator.report("$.version", "expected 1");
  let scaleFactor = 1;
  if (object["scaleFactor"] !== void 0) {
    if (typeof object["scaleFactor"] === "number" && object["scaleFactor"] > 0) scaleFactor = object["scaleFactor"];
    else validator.report("$.scaleFactor", "expected a number > 0");
  }
  const failure2 = object["failure"] === void 0 ? void 0 : validator.string(object["failure"], "$.failure");
  const states = [];
  if (object["states"] === void 0) {
    states.push({ name: DEFAULT_STATE, shot: SHOT_FILE, audit: AUDIT_FILE });
  } else if (!Array.isArray(object["states"]) || object["states"].length === 0) {
    validator.report("$.states", "expected a non-empty array");
  } else {
    object["states"].forEach((raw, index) => {
      const path2 = childPath("$.states", index);
      const state = validator.object(raw, path2, STATE_KEYS);
      if (state === void 0 || !required(validator, state, path2, ["name"])) return;
      const text7 = (key) => state[key] === void 0 ? void 0 : validator.string(state[key], childPath(path2, key));
      const name = text7("name");
      const [shot, audit, stateFailure] = [text7("shot"), text7("audit"), text7("failure")];
      if (name === void 0) return;
      if (stateFailure === void 0 && (shot === void 0 || audit === void 0)) validator.report(path2, "expected shot and audit, or a failure");
      states.push({ name, ...shot === void 0 ? {} : { shot }, ...audit === void 0 ? {} : { audit }, ...stateFailure === void 0 ? {} : { failure: stateFailure } });
    });
  }
  if (validator.errors.length > 0) return { errors: validator.errors };
  return { result: { scaleFactor, ...failure2 === void 0 ? {} : { failure: failure2 }, states }, errors: [] };
};

// src/ui/prove/portable.ts
import { mkdirSync as mkdirSync28, readFileSync as readFileSync64, realpathSync as realpathSync6, statSync as statSync21 } from "node:fs";
import { isAbsolute as isAbsolute14, relative as relative15, resolve as resolve29, sep } from "node:path";

// src/ui/prove/result.ts
var pixelPercent = (diff) => diff.differing > 0 && diff.ratio < 5e-5 ? "<0.01" : (diff.ratio * 100).toFixed(2);
var auditErrors = (combo) => combo.states.reduce((sum, state) => sum + state.audits.reduce((inner, audit) => inner + audit.errors, 0), 0);
var failuresOf = (combo) => [
  ...combo.failure === void 0 ? [] : [combo.failure],
  ...combo.states.flatMap((state) => state.failure === void 0 ? [] : [`${state.state}: ${state.failure}`])
];

// src/ui/prove/viewer.ts
var STYLE = `
:root{color-scheme:light;--bg:#fff;--paper:#f7f8fa;--ink:#20232a;--sub:#485365;--line:#c8cfd8;--link:#123e82;--warn:#764100;--err:#a2162a}
:root[data-theme=dark]{color-scheme:dark;--bg:#1e1f22;--paper:#2b2d30;--ink:#f2f4f8;--sub:#c0c6d1;--line:#525863;--link:#c2dfff;--warn:#ffd08c;--err:#ffacb3}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif;max-width:1280px;margin:auto;padding:clamp(10px,2vw,28px);overflow-wrap:anywhere}
h1,h2,p{margin:0 0 .45rem}
h1{font-size:clamp(22px,3vw,32px);line-height:1.2}
h2{font-size:18px}
header,section,footer{background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:clamp(12px,2vw,24px);margin-bottom:14px}
header{border-top:4px solid var(--link)}
header strong{font-size:17px}
.row{display:flex;align-items:center;gap:8px 18px;flex-wrap:wrap}
.stats{margin:12px 0;font-variant-numeric:tabular-nums}
small,label,th{font-size:13px;font-weight:550;color:var(--sub)}
a,summary{color:var(--link)}
summary{cursor:pointer;padding:7px 0;font-weight:600}
details{border-top:1px solid var(--line);margin-top:8px}
a{display:inline-block;padding-block:4px}
a:focus-visible,select:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid var(--link);outline-offset:3px}
.warn,.sev-warn{color:var(--warn)}
.error,.sev-error{color:var(--err)}
.filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(185px,100%),1fr));gap:12px}
select{min-height:40px;display:block;width:100%;padding:8px;border:1px solid var(--line);border-radius:6px;color:var(--ink);background:var(--bg);font:inherit;font-size:15px}
input{min-height:32px;accent-color:var(--link);max-width:100%;vertical-align:middle}
article{margin-top:12px}
article figure{margin:6px 0 0;overflow:auto;max-height:76vh;background:var(--bg);border-radius:6px}
.jig-diagram{margin:20px 0 32px}
.jig-diagram figcaption{font-size:17px;font-weight:650;margin-bottom:12px}
.jig-diagram iframe{display:block;width:100%;border:0;background:transparent}
.diagram-actions{display:flex;justify-content:flex-end;align-items:center;gap:12px;margin-top:8px;color:var(--sub)}
.code-tree{list-style:none;padding:clamp(10px,2vw,22px);margin:12px 0 0;background:var(--paper);border:1px solid var(--line);border-radius:12px;font-size:14px;line-height:1.75}
.code-file{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:8px 20px}
.code-path{display:flex;min-width:0;font-family:"JetBrains Mono",Consolas,ui-monospace,monospace}
.code-path code{font:inherit;min-width:0}
.code-branches{white-space:pre;color:var(--sub);flex-shrink:0}
.code-description{color:var(--sub)}
.code-path .file-added{color:#075c32;font-weight:650}
.code-path .file-modified,.code-path .file-renamed{color:var(--link);font-weight:650}
.code-path .file-deleted{color:var(--err);font-weight:650}
:root[data-theme=dark] .code-path .file-added{color:#85edaa}
@media(max-width:720px){.code-file{grid-template-columns:minmax(0,1fr);gap:0;margin-bottom:6px}.code-description{padding-inline-start:1rem}}
.canvas{position:relative;width:var(--zoom,100%)}
img{display:block;width:100%;background:white}
.overlay{position:absolute;inset:0;clip-path:inset(0 calc(100% - var(--split,50%)) 0 0)}
.line{position:absolute;top:0;bottom:0;left:var(--split,50%);border-left:2px solid white;box-shadow:0 0 2px black}
table{width:100%;border-collapse:collapse;font-size:14px}
td,th{text-align:left;vertical-align:top;padding:6px;border-bottom:1px solid var(--line)}
.scroll{overflow:auto}
pre{white-space:pre-wrap;font:inherit}
.layout{display:grid;grid-template-columns:minmax(155px,205px) minmax(0,1fr);gap:clamp(16px,4vw,48px)}
nav{position:sticky;top:24px;align-self:start;display:grid;gap:4px}nav a{font-size:14px;text-decoration:none;padding:7px 10px;border-radius:6px}nav a:hover,nav a:focus-visible{background:var(--paper)}
header{background:var(--bg);border:0;border-bottom:1px solid var(--line);border-radius:0;padding:24px 0;margin-bottom:26px}
section,footer{background:var(--bg);border:0;padding:0 0 24px;margin:0 0 24px;border-bottom:1px solid var(--line);border-radius:0;scroll-margin:20px}
h1{font-size:clamp(28px,4vw,44px)}h2{font-size:clamp(20px,3vw,26px)}h3{margin:12px 0 8px}
.risk{padding:14px 18px;background:var(--paper);border-inline-start:4px solid var(--warn);margin:10px 0}
dl{margin:4px 0}dt{font-weight:bold}dd{margin:0 0 6px}
button,select{font:inherit;color:var(--ink);background:var(--paper);border:1px solid var(--sub);border-radius:6px;padding:7px 10px}button{cursor:pointer}button:focus-visible{outline:3px solid var(--link);outline-offset:3px}
#theme-switch{float:right;margin-left:12px}.word-table{table-layout:fixed}.word-table th:first-child{width:50%}.word-table th:last-child{width:clamp(76px,15%,125px)}
.image-link{background:none;color:var(--link);border:0;text-decoration:underline;text-align:start;padding:4px}
.example>.image-link{display:block}.pair{display:flex;gap:12px;align-items:flex-start}.pair>div{flex:1;min-width:0}.thumbnail{display:block;width:100%;border:0;padding:0;cursor:zoom-in}
.picture{display:block;position:relative}.mark{position:absolute;border:2px solid #ffcf38;box-shadow:0 0 0 1px #171717;pointer-events:none}.mark b{position:absolute;bottom:100%;left:0;background:#ffcf38;color:#141414;font:700 13px/1.3 system-ui;padding:1px 5px}
dialog{width:min(96vw,1500px);max-width:96vw;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:12px}dialog::backdrop{background:#121820da}dialog .row{justify-content:space-between;margin-bottom:8px}.detail-body{max-height:73vh;overflow:auto}
@media(max-width:720px){.layout{display:block}nav{position:static;display:flex;flex-wrap:wrap;gap:0;margin-bottom:16px}.pair{flex-direction:column}.pair>div{width:100%}}
`;
var SCRIPT = `
const themeButton=document.getElementById('theme-switch')
const root=document.documentElement
root.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'
themeButton.onclick=()=>{root.dataset.theme=root.dataset.theme==='dark'?'light':'dark'}
const dialog=document.getElementById('detail')
if(dialog){
  const body=dialog.querySelector('.detail-body'), zoom=document.getElementById('detail-zoom')
  let mark
  const center=()=>{if(mark){const a=body.getBoundingClientRect(),b=mark.getBoundingClientRect();body.scrollLeft+=b.left-a.left+(b.width-a.width)/2;body.scrollTop+=b.top-a.top+(b.height-a.height)/2}}
  zoom.oninput=()=>{body.firstElementChild.style.width=zoom.value+'%';center()}
  document.getElementById('close-detail').onclick=()=>dialog.close()
  for(const button of document.querySelectorAll('[data-image]')){
    const template=document.getElementById('image-'+button.dataset.image)
    if(button.hasAttribute('data-preview'))button.append(template.content.cloneNode(true))
    button.onclick=()=>{
      body.replaceChildren(template.content.cloneNode(true))
      document.getElementById('detail-title').textContent=button.getAttribute('aria-label')
      mark=button.dataset.point===undefined?null:body.querySelectorAll('.mark')[Number(button.dataset.point)]
      const img=body.querySelector('img');img.onload=center
      zoom.value=mark?Math.max(100,Math.min(450,8500/parseFloat(mark.style.width))):100
      dialog.showModal();zoom.oninput()
    }
  }
}
const frames = Array.from(document.querySelectorAll('article'))
const filters = Array.from(document.querySelectorAll('.filters select'))
function show(frame, changed) {
  let matches = frames
  for (const select of filters) {
    const key = select.name
    const options = new Map(matches.map(item => [item.dataset[key],item.dataset[key+'Label']]))
    const value = frame ? frame.dataset[key] : select.value
    select.replaceChildren(...Array.from(options, ([id,label]) => new Option(label,id)))
    if (options.has(value)) select.value = value
    matches = matches.filter(item => item.dataset[key] === select.value)
  }
  for (const item of frames) item.hidden = item !== (frame ?? matches[0])
  if (changed) document.getElementById('current').textContent = filters.map(s => s.selectedOptions[0].text).join(' \xB7 ')
}
if (frames.length) {
  const fromLink = () => {
    const frame = frames.find(item => '#' + item.id === location.hash)
    if(frame) frame.closest('.captures').open=true
    show(frame ?? frames[0], false)
  }
  fromLink()
  addEventListener('hashchange', fromLink)
  for (const filter of filters) filter.onchange = () => show(null,true)
  for (const link of document.querySelectorAll('[data-frame]')) {
    link.onclick = () => {
      const frame = frames[Number(link.dataset.frame)]
      frame.closest('.captures').open=true
      show(frame,true)
      frame.focus()
    }
  }
  for (const input of document.querySelectorAll('.captures input[type=range]')) {
    input.oninput = () => {
      input.closest('section').style.setProperty('--'+input.name, input.value+'%')
      for (const peer of document.getElementsByName(input.name)) {
        peer.value = input.value
        peer.nextElementSibling.textContent = input.value+'%'
      }
    }
  }
}
`;

// src/ui/prove/acceptance-view.ts
var escapeHtml = (text6) => text6.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function acceptanceView(report, asset) {
  const { risks, wording, examples } = report.acceptance;
  const t = (en, ru) => report.lang === "ru" ? ru : en;
  const section = (id, title, body) => body ? `<section id="${id}"><h2>${title}</h2>${body}</section>` : "";
  const riskList = risks.map((risk) => `<div class="risk"><h3>${escapeHtml(risk.title)}</h3><p>${escapeHtml(risk.impact)}</p><dl>${[
    [t("Cause", "\u041F\u0440\u0438\u0447\u0438\u043D\u0430"), risk.cause],
    [t("Action", "\u0427\u0442\u043E \u0441\u0434\u0435\u043B\u0430\u0442\u044C"), risk.action],
    [t("Evidence", "\u0414\u043E\u043A\u0430\u0437\u0430\u0442\u0435\u043B\u044C\u0441\u0442\u0432\u043E"), risk.evidence]
  ].filter(([, value]) => value).map(([label, value]) => `<dt>${label}</dt><dd>${escapeHtml(value)}</dd>`).join("")}</dl></div>`).join("");
  const shots = [];
  function image(path2, title, notes = []) {
    const url = asset(path2);
    if (!url) return;
    const index = shots.length;
    const marks = notes.map((note, i) => {
      const [x, y, w, h] = note.area;
      return `<span aria-hidden="true" class="mark" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"><b>${i + 1}</b></span>`;
    }).join("");
    shots.push(`<template id="image-${index}"><span class="picture"><img alt="${escapeHtml(title)}" src="${url}">${marks}</span></template>`);
    return index;
  }
  const button = (index, title, text6, point) => `<button type="button" class="image-link" data-image="${index}"${point === void 0 ? "" : ` data-point="${point}"`} aria-label="${escapeHtml(title)}">${escapeHtml(text6)}</button>`;
  const words = wording.map((row) => {
    const index = image(row.shot, row.component, row.area ? [{ text: row.text, area: row.area }] : []);
    return `<tr><td>${escapeHtml(row.text)}</td><td>${escapeHtml(row.component)}</td><td>${index === void 0 ? t("No capture", "\u041D\u0435\u0442 \u043A\u0430\u0434\u0440\u0430") : button(index, row.text, t("Open", "\u041E\u0442\u043A\u0440\u044B\u0442\u044C"), row.area ? 0 : void 0)}</td></tr>`;
  }).join("");
  const wordTable = words && `<table class="word-table"><thead><tr>${[t("Interface text", "\u0422\u0435\u043A\u0441\u0442 \u0432 \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0435"), t("Component / screen", "\u041A\u043E\u043C\u043F\u043E\u043D\u0435\u043D\u0442 / \u044D\u043A\u0440\u0430\u043D"), t("Screenshot", "\u0421\u043A\u0440\u0438\u043D\u0448\u043E\u0442")].map((title) => `<th scope="col">${title}</th>`).join("")}</tr></thead><tbody>${words}</tbody></table>`;
  const pairs = examples.map((item) => {
    const baseline = item.reference || item.before;
    const renderShot = (index, title) => `<div><b>${title}</b>${index === void 0 ? `<p class="warn">${t("Image unavailable", "\u0418\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E")}</p>` : `<button type="button" class="thumbnail" data-image="${index}" data-preview aria-label="${title} \xB7 ${escapeHtml(item.title)}"></button>`}</div>`;
    const result = t("Implementation", "\u0420\u0435\u0430\u043B\u0438\u0437\u0430\u0446\u0438\u044F");
    const first = item.reference ? t("Design", "\u041C\u0430\u043A\u0435\u0442") : t("Before", "\u0411\u044B\u043B\u043E");
    const ref = image(baseline, first);
    const shot = image(item.shot, item.title, item.notes);
    return `<div class="example"><h3>${escapeHtml(item.title)}</h3><div class="pair">${baseline ? renderShot(ref, first) : ""}${renderShot(shot, result)}</div>${shot === void 0 ? "" : item.notes.map((note, i) => button(shot, note.text, i + 1 + ". " + note.text, i)).join("")}</div>`;
  }).join("");
  return {
    risks: section("risks", t("Risks and decisions", "\u0420\u0438\u0441\u043A\u0438 \u0438 \u0440\u0435\u0448\u0435\u043D\u0438\u044F"), riskList),
    wording: section("words", t("Interface text", "\u0422\u0435\u043A\u0441\u0442\u044B \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430"), wordTable),
    examples: section("examples", t("Visual changes", "\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430"), pairs),
    dialog: shots.length ? `${shots.join("")}<dialog id="detail" aria-labelledby="detail-title"><div class="row"><strong id="detail-title"></strong><button type="button" id="close-detail">${t("Close", "\u0417\u0430\u043A\u0440\u044B\u0442\u044C")} \xD7</button></div><div class="detail-body"></div><label>${t("Zoom", "\u041C\u0430\u0441\u0448\u0442\u0430\u0431")} <input id="detail-zoom" type="range" min="100" max="450" value="100" step="5"></label></dialog>` : ""
  };
}

// src/ui/prove/architecture.ts
import { readFileSync as readFileSync63 } from "node:fs";
import { gunzipSync } from "node:zlib";
var escape = (text6) => text6.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
var layers = ["app", "pages", "features", "entities", "shared", "core"];
var kindOf3 = (file) => {
  if (file.kind) return file.kind;
  const change = file.change.trim().toLowerCase();
  if (/^(a|add(?:ed)?|new|новый|новая|добавлен[ао]?)$/.test(change)) return "added";
  if (/^(d|deleted|removed|удал[её]н[ао]?)$/.test(change)) return "deleted";
  if (/^(r|renamed|переименован[ао]?)$/.test(change)) return "renamed";
  return "modified";
};
function codeTree(files) {
  const root = { children: /* @__PURE__ */ new Map() };
  for (const file of files) {
    let node = root;
    for (const part of file.path.split("/").filter(Boolean)) {
      if (!node.children.has(part)) node.children.set(part, { children: /* @__PURE__ */ new Map() });
      node = node.children.get(part);
    }
    node.file = file;
  }
  const rank2 = (name) => layers.includes(name) ? layers.indexOf(name) : layers.length;
  const lines2 = [];
  function walk2(node, prefix) {
    const children = [...node.children].sort(([a], [b]) => rank2(a) - rank2(b) || a.localeCompare(b));
    children.forEach(([name, child], index) => {
      const last = index === children.length - 1;
      const branch2 = '<span class="code-branches" aria-hidden="true">' + prefix + (last ? "\u2514\u2500 " : "\u251C\u2500 ") + "</span>";
      if (child.file) {
        const { change, description } = child.file;
        lines2.push('<li class="code-file"><span class="code-path">' + branch2 + '<code class="file-' + kindOf3(child.file) + '">' + escape(name) + '</code></span><span class="code-description"><strong>' + escape(change) + "</strong> \xB7 " + escape(description) + "</span></li>");
      } else {
        lines2.push('<li><span class="code-path">' + branch2 + "<code>" + escape(name) + "/</code></span></li>");
      }
      walk2(child, prefix + (last ? "   " : "\u2502  "));
    });
  }
  walk2(root, "");
  return '<ul class="code-tree">' + lines2.join("\n") + "</ul>";
}
var frameScript = `
addEventListener('message', async event => {
  if(event.source !== parent || !event.data?.diagram) return;
  const {diagram, dark, failure} = event.data;
  const host = document.getElementById('diagram');
  document.documentElement.style.backgroundColor = dark ? '#1e1f22' : '#fff';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  try {
    if(!/^\\s*(?:flowchart|graph)\\s+(?:LR|RL|TB|BT|TD)\\b/.test(diagram) || /%%\\{|^\\s*click\\s/im.test(diagram)) throw Error();
    mermaid.initialize({startOnLoad:false, securityLevel:'strict', htmlLabels:false,
      theme:'base', themeVariables:{fontFamily:'system-ui', primaryTextColor:dark?'#f2f4f8':'#20232a',
      primaryColor:dark?'#303339':'#ffffff', primaryBorderColor:dark?'#b4bec7':'#54616d',
      textColor:dark?'#f2f4f8':'#20232a', lineColor:dark?'#b4bec7':'#54616d',
      clusterBkg:dark?'#24262b':'#f3f6fb', clusterBorder:dark?'#697585':'#a0afc2',
      edgeLabelBackground:dark?'#303339':'#fff'}, flowchart:{htmlLabels:false}});
    const {svg} = await mermaid.render('flow', diagram);
    host.innerHTML = svg;
  } catch {host.textContent = failure;}
  const resize = () => parent.postMessage({architectureHeight:Math.ceil(host.getBoundingClientRect().height + 4)}, '*');
  new ResizeObserver(resize).observe(host);
  resize();
}, {once:true});
`;
function diagramsView(diagrams, lang) {
  const asset = "mermaid-11.12.3.js.gz";
  const location2 = new URL(import.meta.url.endsWith(".ts") ? "../../../bin/" + asset : "./" + asset, import.meta.url);
  const license = readFileSync63(new URL("mermaid-LICENSE", location2), "utf8");
  const library = Buffer.concat([Buffer.from("/* Mermaid 11.12.3\n" + license + "\n*/\n"), gunzipSync(readFileSync63(location2))]).toString("base64");
  const frame = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'nonce-jig';style-src 'unsafe-inline';form-action 'none';base-uri 'none'"><style>html,body{background:transparent;overflow:hidden}body{margin:0;font:15px system-ui;color:#757575}#diagram{text-align:center}svg{display:block;margin:auto;max-width:100%;height:auto}</style><div id="diagram"></div><script nonce="jig" src="data:text/javascript;base64,` + library + '"></script><script nonce="jig">' + frameScript + "</script>";
  const copy = lang === "ru" ? "\u041A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C Mermaid" : "Copy Mermaid";
  const figures = diagrams.map((d) => '<figure class="jig-diagram"><figcaption>' + escape(d.title) + '</figcaption><iframe sandbox="allow-scripts" title="' + escape(d.title) + '"></iframe><div class="diagram-actions"><span role="status"></span><button type="button">' + copy + "</button></div><template>" + escape(d.source) + "</template></figure>").join("");
  return figures + `<script>(()=>{
    const frames = new Map();
    const dark = () => (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'))==='dark';
    const markup = ${JSON.stringify(frame).replace(/</g, "\\u003c")};
    for(const figure of document.querySelectorAll('.jig-diagram')){
      const frame=figure.querySelector('iframe'), source=figure.querySelector('template').content.textContent;
      frames.set(frame.contentWindow,frame);
      frame.onload=()=>frame.contentWindow.postMessage({diagram:source,dark:dark(),failure:${JSON.stringify(lang === "ru" ? "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0441\u0445\u0435\u043C\u0443" : "Diagram could not be rendered")}},'*');
      frame.srcdoc=markup;
      figure.querySelector('button').onclick=async()=>{
        let copied=false;
        try{await navigator.clipboard.writeText(source);copied=true}catch{
          const field=document.createElement('textarea');field.style.cssText='position:fixed;left:-10000px';field.value=source;
          document.body.append(field);field.select();try{copied=document.execCommand('copy')}catch{copied=false}finally{field.remove();figure.querySelector('button').focus()}
        }
        figure.querySelector('[role=status]').textContent=copied?${JSON.stringify(lang === "ru" ? "\u0421\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u043E" : "Copied")}:${JSON.stringify(lang === "ru" ? "\u041A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E" : "Copy unavailable")};
      }
    }
    addEventListener('message',e=>{const frame=frames.get(e.source);if(frame&&Number.isFinite(e.data?.architectureHeight))frame.style.height=Math.max(32,e.data.architectureHeight)+'px'});
    let theme=dark();const update=()=>{if(dark()===theme)return;theme=dark();for(const f of frames.values())f.srcdoc=markup};
    new MutationObserver(update).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    matchMedia('(prefers-color-scheme:dark)').addEventListener('change',update);
  })()</script>`;
}
function renderArchitecture(diagrams, files, lang) {
  const architecture = diagrams.length ? '<section id="architecture"><h2>' + (lang === "ru" ? "\u0410\u0440\u0445\u0438\u0442\u0435\u043A\u0442\u0443\u0440\u0430" : "Architecture") + "</h2>" + diagramsView(diagrams, lang) + "</section>" : "";
  const structure = files.length ? '<section id="code"><h2>' + (lang === "ru" ? "\u0421\u0442\u0440\u0443\u043A\u0442\u0443\u0440\u0430 \u043A\u043E\u0434\u0430" : "Code structure") + "</h2>" + codeTree(files) + "</section>" : "";
  return architecture + structure;
}

// src/ui/prove/page.ts
function relativeAsset(path2) {
  if (!path2 || !/(?:\.png|(?:^|\/)[^.\/]+)$/i.test(path2) || /[:\\\x00-\x1f]/.test(path2)) return "";
  const parts = path2.split("/");
  return parts.some((part) => !part || part === ".." || part === ".") ? "" : parts.map(encodeURIComponent).join("/");
}
var size = (combo) => combo.width + (combo.height ? " \xD7 " + combo.height : "") + " px";
function targetName({ target }) {
  const id = target.testid ? "testid=" + target.testid : target.name ?? target.text ?? target.selector;
  return target.role ? target.role + " " + id : id;
}
var fold = (title, content) => content ? `<details><summary>${escapeHtml(title)}</summary>${content}</details>` : "";
var link = (path2, title) => path2 ? `<a href="${path2}">${escapeHtml(title)}</a>` : "";
var range = (name, title, start, min, max) => `<label>${title} <input name="${name}" type="range" min="${min}" max="${max}" value="${start}"><output>${start}%</output></label>`;
var renderPage2 = (result, deviations, report, asset = relativeAsset, embeddedAssets = "") => {
  const ru = report.lang === "ru";
  const t = (en, russian) => ru ? russian : en;
  const label = (id) => report.labels.get(id) ?? id;
  const missing = t("No data", "\u041D\u0435\u0442 \u0434\u0430\u043D\u043D\u044B\u0445");
  const frames = result.combos.flatMap(({ combo, states }) => states.map((state) => {
    const screen = report.screens.get(state.state) ?? combo.target;
    const resolution = [combo.target, size(combo), combo.locale].filter(Boolean).join(" \xB7 ");
    const theme = label(combo.theme);
    const title = [label(screen), label(state.state), resolution, theme].join(" \xB7 ");
    return { combo, state, screen, resolution, theme, title };
  }));
  const errors = result.combos.reduce((sum, combo) => sum + auditErrors(combo), 0);
  const failures = result.combos.flatMap((combo) => failuresOf(combo).map((reason) => combo.id + " \xB7 " + reason));
  const warnings = frames.flatMap(({ state }) => state.audits).reduce((sum, audit) => sum + audit.warnings, 0);
  const groups = /* @__PURE__ */ new Map();
  const issues = [...result.notes, ...result.skipped.map((item) => item.id + " \xB7 " + item.why)];
  const shots = frames.filter(({ state }) => asset(state.shot)).length;
  const compared = frames.filter(({ state }) => state.diffs.length).length;
  const manual = result.manual.map((item) => `<code>${escapeHtml(item.name)}</code> (${escapeHtml(item.runtime)} ${escapeHtml(item.widths.join(", "))})`).join(", ");
  const articles = frames.map(({ combo, state, screen, resolution, theme, title }, i) => {
    const shot = asset(state.shot);
    const resultTitle = t("Capture", "\u0421\u043D\u0438\u043C\u043E\u043A");
    const refTitle = t("Reference", "\u041C\u0430\u043A\u0435\u0442");
    const attrs = Object.entries({
      screen: [screen, label(screen)],
      state: [state.state, label(state.state)],
      resolution: [resolution, resolution],
      theme: [combo.theme, theme]
    }).map(([key, pair]) => `data-${key}="${escapeHtml(pair[0] ?? "")}" data-${key}-label="${escapeHtml(pair[1] ?? "")}"`).join(" ");
    const details = state.audits.map((audit) => {
      const rows2 = audit.findings.map((finding) => {
        const { rule, severity, detail } = finding;
        const key = JSON.stringify([rule, severity, detail]);
        const group = groups.get(key) ?? { finding, examples: [] };
        group.examples.push(i);
        groups.set(key, group);
        return `<tr><td>${escapeHtml(rule)}</td><td class="sev-${escapeHtml(severity)}">${escapeHtml(severity)}</td><td><code>${escapeHtml(targetName(finding))}</code></td><td>${escapeHtml(detail)}</td></tr>`;
      }).join("");
      return `<p>${escapeHtml(audit.kind)} \xB7 ${t("Scanned", "\u041F\u0440\u043E\u0432\u0435\u0440\u0435\u043D\u043E \u044D\u043B\u0435\u043C\u0435\u043D\u0442\u043E\u0432")} ${escapeHtml(String(audit.scanned ?? "\u2014"))} ${link(asset(audit.shot), t("Annotated shot", "\u0421\u043D\u0438\u043C\u043E\u043A \u0441 \u043E\u0442\u043C\u0435\u0442\u043A\u0430\u043C\u0438"))}</p>
        ${audit.note ? "<pre>" + escapeHtml(audit.note) + "</pre>" : ""}
        ${rows2 ? `<div class="scroll"><table><thead><tr><th>${t("Rule", "\u041F\u0440\u0430\u0432\u0438\u043B\u043E")}</th><th>${t("Level", "\u0423\u0440\u043E\u0432\u0435\u043D\u044C")}</th><th>${t("Target", "\u042D\u043B\u0435\u043C\u0435\u043D\u0442")}</th><th>${t("Evidence", "\u0414\u0430\u043D\u043D\u044B\u0435")}</th></tr></thead><tbody>${rows2}</tbody></table></div>` : ""}`;
    }).join("");
    const views = (state.diffs.length ? state.diffs : [void 0]).map((diff) => {
      const ref = asset(diff?.reference);
      const compare = ref && diff ? `${link(ref, refTitle + " " + diff.n)} ${range("split", refTitle + " \u2194 " + resultTitle, 50, 0, 100)}` : "";
      const overlay = ref ? `<img class="overlay" src="${ref}" alt="${refTitle}" loading="lazy"><span class="line"></span>` : "";
      const map = diff ? fold(t("Difference map", "\u041A\u0430\u0440\u0442\u0430 \u0440\u0430\u0437\u043B\u0438\u0447\u0438\u0439") + " \xB7 " + pixelPercent(diff) + "% \xB7 " + diff.differing + " / " + diff.total, link(asset(diff.map), t("Open map", "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043A\u0430\u0440\u0442\u0443"))) : "";
      return shot ? `<div class="row">${link(shot, resultTitle)}${compare}</div>
        <figure tabindex="0" aria-label="${escapeHtml(title)}"><div class="canvas"><img src="${shot}" alt="${escapeHtml(title)}" loading="lazy">${overlay}</div></figure>${map}` : "";
    }).join("");
    issues.push(...state.referenceNotes.map((note) => title + " \xB7 " + note));
    const mismatch = state.referenceNotes.filter((note) => note.includes("\u2260"));
    const geometry = mismatch.length ? `<p class="warn">${t("Different dimensions. Comparison skipped.", "\u0420\u0430\u0437\u043C\u0435\u0440\u044B \u043E\u0442\u043B\u0438\u0447\u0430\u044E\u0442\u0441\u044F. \u0421\u0440\u0430\u0432\u043D\u0435\u043D\u0438\u0435 \u043F\u0440\u043E\u043F\u0443\u0449\u0435\u043D\u043E.")} ${escapeHtml(mismatch.join(", "))}</p>` : "";
    const info = [combo.target, size(combo).replace("\xD7", "x"), combo.input, t("theme ", "\u0442\u0435\u043C\u0430 ") + combo.theme, combo.locale].filter(Boolean).join(" \xB7 ");
    return `<article id="frame-${i}" tabindex="-1" ${attrs}${i ? " hidden" : ""}>
      ${state.failure ? '<p class="error">' + escapeHtml(state.failure) + "</p>" : ""}
      ${geometry}${views}${fold(t("Audit details", "\u041F\u043E\u0434\u0440\u043E\u0431\u043D\u043E\u0441\u0442\u0438 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438"), "<small>" + escapeHtml(info) + "</small>" + details)}</article>`;
  }).join("");
  const problems = [...groups.values()].sort((a, b) => b.examples.length - a.examples.length).map(({ finding, examples }) => {
    const links = [...new Set(examples)].map((i) => `<a data-frame="${i}" href="#frame-${i}">${escapeHtml(frames[i]?.title ?? "")}</a>`).join("<br>");
    const rule = finding.rule === "contrast" ? t("Contrast", "\u041A\u043E\u043D\u0442\u0440\u0430\u0441\u0442") : finding.rule;
    const ratio = finding.rule === "contrast" ? /^([\d.]+:1), below ([\d.]+:1)/.exec(finding.detail) : null;
    const title = ratio ? ratio[1] + t(" below ", " \u043F\u0440\u0438 \u043D\u043E\u0440\u043C\u0435 ") + ratio[2] : finding.detail;
    const level = finding.severity === "error" ? t("Error \xB7 ", "\u041E\u0448\u0438\u0431\u043A\u0430 \xB7 ") : "";
    return fold(`${level}${rule} \xD7 ${examples.length} \xB7 ${title}`, (ratio ? "<p>" + escapeHtml(finding.detail) + "</p>" : "") + links);
  }).join("");
  const failed2 = errors || failures.length || result.exactFailed;
  const incomplete = !shots || issues.length || manual;
  const headline = failed2 ? t("Checks failed", "\u0415\u0441\u0442\u044C \u043E\u0448\u0438\u0431\u043A\u0438") : incomplete ? t("Some checks remain open", "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u043D\u0435\u043F\u043E\u043B\u043D\u0430\u044F") : warnings ? t("Review the warnings", "\u0415\u0441\u0442\u044C \u043F\u0440\u0435\u0434\u0443\u043F\u0440\u0435\u0436\u0434\u0435\u043D\u0438\u044F") : t("No audit errors", "\u041E\u0448\u0438\u0431\u043E\u043A \u0430\u0443\u0434\u0438\u0442\u0430 \u043D\u0435\u0442");
  const filters = Object.entries({ screen: t("Screen", "\u042D\u043A\u0440\u0430\u043D"), state: t("State", "\u0421\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u0435"), resolution: t("Resolution", "\u0420\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u0435"), theme: t("Theme", "\u0422\u0435\u043C\u0430") }).map(([key, title]) => `<label>${title}<select name="${key}"></select></label>`).join("");
  const acceptance = report.acceptance;
  const view = acceptanceView(report, asset);
  const architecture = renderArchitecture(acceptance.diagrams, acceptance.files, report.lang);
  const checks = acceptance.checks.map((check2) => `<tr><th scope="row">${escapeHtml(check2.title)}</th><td>${escapeHtml(check2.result)}</td><td>${escapeHtml(check2.evidence)}</td></tr>`).join("");
  const checkTable = checks && `<table><thead><tr><th>${t("Check", "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430")}</th><th>${t("Result", "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442")}</th><th>${t("Evidence", "\u0414\u043E\u043A\u0430\u0437\u0430\u0442\u0435\u043B\u044C\u0441\u0442\u0432\u043E")}</th></tr></thead><tbody>${checks}</tbody></table>`;
  const sections = [
    ["risks", t("Risks and decisions", "\u0420\u0438\u0441\u043A\u0438 \u0438 \u0440\u0435\u0448\u0435\u043D\u0438\u044F"), view.risks],
    ["words", t("Interface text", "\u0422\u0435\u043A\u0441\u0442\u044B \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430"), view.wording],
    ["examples", t("Visual changes", "\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430"), view.examples],
    ["architecture", t("Architecture", "\u0410\u0440\u0445\u0438\u0442\u0435\u043A\u0442\u0443\u0440\u0430"), acceptance.diagrams.length],
    ["code", t("Code structure", "\u0421\u0442\u0440\u0443\u043A\u0442\u0443\u0440\u0430 \u043A\u043E\u0434\u0430"), acceptance.files.length],
    ["checks", t("Checks", "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0438"), !result.taskOnly || checks]
  ];
  return `<!doctype html>
<html lang="${report.lang}">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(acceptance.title || result.branch)} \xB7 ${t("Acceptance report", "\u041F\u0440\u0438\u0451\u043C\u043A\u0430")}</title>
<style>${STYLE}</style>
<header>
<button id="theme-switch" type="button" aria-label="${t("Switch theme", "\u041F\u0435\u0440\u0435\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0442\u0435\u043C\u0443")}">${t("Theme", "\u0422\u0435\u043C\u0430")} \u25D0</button>
<h1>${escapeHtml(acceptance.title || result.branch)}</h1>
${!result.taskOnly ? `<p class="${failed2 ? "error" : ""}"><strong>${t("UI verification", "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430")} \xB7 ${headline}</strong></p>` : ""}
${acceptance.summary ? "<p>" + escapeHtml(acceptance.summary) + "</p>" : ""}
</header>
<div class="layout"><nav aria-label="${t("Contents", "\u0421\u043E\u0434\u0435\u0440\u0436\u0430\u043D\u0438\u0435")}">${sections.filter(([, , content]) => content).map(([id, title]) => `<a href="#${id}">${title}</a>`).join("")}</nav><main>
${view.risks}${view.wording}${view.examples}
${architecture}
${result.taskOnly ? checks ? `<section id="checks"><h2>${t("Checks", "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0438")}</h2>${checkTable}</section>` : "" : `<section id="checks"><h2>${t("Checks", "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0438")}</h2>${checkTable}
<div class="row stats">
<span>${t("Captures", "\u041A\u0430\u0434\u0440\u044B")} <strong>${shots}</strong></span>
<span>${t("Compared", "\u0421\u0440\u0430\u0432\u043D\u0435\u043D\u043E \u0441 \u043C\u0430\u043A\u0435\u0442\u043E\u043C")} <strong>${compared} / ${shots}</strong></span>
<span>${t("Audit errors", "\u041E\u0448\u0438\u0431\u043A\u0438 \u0430\u0443\u0434\u0438\u0442\u0430")} <strong>${errors}</strong></span>
<span class="warn">${t("Warnings", "\u041F\u0440\u0435\u0434\u0443\u043F\u0440\u0435\u0436\u0434\u0435\u043D\u0438\u044F")} <strong>${warnings}</strong></span>
</div>
${failures.map((text6) => '<p class="error">' + escapeHtml(text6) + "</p>").join("")}
${result.exactFailed ? '<p class="error">' + t("Exact match not proven", "\u0422\u043E\u0447\u043D\u043E\u0435 \u0441\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u0435 \u043D\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u043E") + "</p>" : ""}
${issues.some((text6) => text6.includes("\u2260")) ? '<p class="warn">' + t("Dimensions differ. Incompatible pairs excluded.", "\u0420\u0430\u0437\u043C\u0435\u0440\u044B \u043E\u0442\u043B\u0438\u0447\u0430\u044E\u0442\u0441\u044F. \u041F\u0430\u0440\u044B \u0441 \u0440\u0430\u0437\u043D\u043E\u0439 \u0433\u0435\u043E\u043C\u0435\u0442\u0440\u0438\u0435\u0439 \u0438\u0441\u043A\u043B\u044E\u0447\u0435\u043D\u044B.") + "</p>" : ""}
${result.skipped.length ? '<p class="warn">' + t("Missing combinations", "\u041D\u0435\u0442 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u043E\u0432 \u043F\u043E \u043A\u043E\u043C\u0431\u0438\u043D\u0430\u0446\u0438\u044F\u043C") + " \xB7 " + result.skipped.length + "</p>" : ""}
${manual ? "<p>" + t("Check manually", "\u041F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u0432\u0440\u0443\u0447\u043D\u0443\u044E") + " \xB7 " + manual + "</p>" : ""}
<p><b>${t("Independent UI review", "\u041D\u0435\u0437\u0430\u0432\u0438\u0441\u0438\u043C\u043E\u0435 UI-\u0440\u0435\u0432\u044C\u044E")}</b> \xB7 ${escapeHtml(report.review || missing)}</p>
<p><b>${t("Static comparison", "\u0421\u0442\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0430\u044F \u0441\u0432\u0435\u0440\u043A\u0430")}</b> \xB7 ${escapeHtml(report.mockup || missing)}</p>
${report.decisions ? "<p><b>" + t("Decisions", "\u0420\u0435\u0448\u0435\u043D\u0438\u044F") + "</b> \xB7 " + escapeHtml(report.decisions) + "</p>" : ""}
${fold(t("Deviations and decisions", "\u041E\u0442\u043A\u043B\u043E\u043D\u0435\u043D\u0438\u044F \u0438 \u0440\u0435\u0448\u0435\u043D\u0438\u044F"), deviations ? "<pre>" + escapeHtml(deviations) + "</pre>" : "")}
${fold(t("Audit findings", "\u0417\u0430\u043C\u0435\u0447\u0430\u043D\u0438\u044F \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438"), problems)}
${fold(t("Skipped and notes", "\u041F\u0440\u043E\u043F\u0443\u0441\u043A\u0438 \u0438 \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u044F") + " \xB7 " + issues.length, issues.map((text6) => "<p>" + escapeHtml(text6) + "</p>").join(""))}
</section>`}
${frames.length ? `<section><details class="captures"${view.examples ? "" : " open"}><summary>${t("All captures", "\u0412\u0441\u0435 \u043A\u0430\u0434\u0440\u044B")} \xB7 ${shots}</summary><div class="filters">${filters}</div>
<div class="row">${range("zoom", t("Zoom", "\u041C\u0430\u0441\u0448\u0442\u0430\u0431"), 100, 50, 300)}<small id="current" aria-live="polite"></small></div>
${articles}</details></section>` : ""}
<footer><small>${escapeHtml(result.branch)} \xB7 ${escapeHtml(result.generatedAt)}</small>
${fold(t("Sources", "\u0418\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u0438"), escapeHtml([result.reference, result.root, result.tree].filter(Boolean).join(" \xB7 ")))}</footer></main></div>
${view.dialog}
${embeddedAssets}
<script>${SCRIPT}</script>
</html>`;
};

// src/ui/prove/portable.ts
function readEvidenceImage(directory, file) {
  if (/[:\\\x00-\x1f]/.test(file) || file.split("/").some((part) => !part || part === "." || part === "..")) throw new Error("invalid evidence path");
  const root = realpathSync6(directory);
  const path2 = realpathSync6(resolve29(root, file));
  const inside = relative15(root, path2);
  if (!inside || inside === ".." || inside.startsWith(".." + sep) || isAbsolute14(inside) || !statSync21(path2).isFile()) throw new Error("image outside evidence directory");
  return readFileSync64(path2);
}
function embeddedPng(directory) {
  const images = /* @__PURE__ */ new Map();
  return (file) => {
    if (!file) return "";
    const known = images.get(file);
    if (known !== void 0) return known;
    try {
      const image = readEvidenceImage(directory, file);
      pngSize(image);
      const url = "data:image/png;base64," + image.toString("base64");
      images.set(file, url);
      return url;
    } catch {
      return "";
    }
  };
}
var restoreImages = `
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
`;
function writeAcceptancePage(dir2, result, deviations, report) {
  mkdirSync28(dir2, { recursive: true });
  const image = embeddedPng(dir2);
  const sources = /* @__PURE__ */ new Map();
  const asset = (file) => {
    const url = image(file);
    if (!url) return "";
    const id = sources.get(url) ?? sources.size;
    sources.set(url, id);
    return "#jig-png-" + id;
  };
  const marker = "<!--jig-embedded-images-->";
  const page = renderPage2(result, deviations, report, asset, marker).replace(/\b(src|href)="#jig-png-(\d+)"/g, 'data-jig-$1="$2"');
  const embedded = sources.size ? `<script type="application/json" id="jig-images">${JSON.stringify([...sources.keys()])}</script><script>{${restoreImages}}</script>` : "";
  writeFileAtomic(resolve29(dir2, EVIDENCE_PAGE), page.replace(marker, () => embedded));
}

// src/ui/prove/prove.ts
var PROVE_USAGE = `usage: jig ui prove [--lang en|ru] [--collect] [--states <use case>[,<use case>...]] [--target <name>] [--exact] [--launched <theme or locale>[,...]] [--json]

Proves every combination of \`jig ui matrix\` on the running app and writes .jig/ui/<branch>/index.html. Two ways to get the results:
  ui.driver   command templates in .jig/config.local.jsonc: prepare (optional), capture, reset (optional), with {width} {height} {pointer} {theme} {locale} {state} {target} {out}.
              jig runs them per combination and state; capture writes {out}/shot.png and {out}/audit.json (schema/ui-audit.schema.json)
  --collect   the results were produced by the agent itself under .jig/ui/<branch>/<target>-<width>-<theme>[-<locale>]/: shot.png, audit.json and result.json
              (schema/ui-result.schema.json); jig checks that every combination is there, the shot is as wide as the combination, and the files are newer than the last edit
Each reference with an image (jig ui reference attach <n> --image) is compared with the shots of the combinations it covers, with no covers only a single default screen and a single image are inferred. Use --covers context for legends.
  --states     states (use cases) to capture in each combination; the names are passed as {state}, or must be in each result.json with --collect
  --target     only this target's combinations (the proof is recorded when every combination has a result for the current working tree)
  --exact      a nonzero pixel diff against a reference fails (a reference that is an existing implementation)
  --launched   theme or locale names the app was launched with: a variant with a launch switch can only be proven when named here (driver only)

Exit 1 while an audit error, a failed state, a collect problem or (with --exact) a pixel diff stands, 2 when neither ui.driver nor --collect is available or the driver cannot reach the app.`;
var EXIT_ENVIRONMENT = 2;
var PIXEL_TOLERANCE = 12;
var RESULT_FILE = "result.json";
var slug = (text6) => text6.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "screen";
var comboId = (combo) => slug(`${combo.target}-${combo.width}-${combo.theme}${combo.locale === void 0 ? "" : `-${combo.locale}`}`);
var comboLabel = (combo) => `${combo.target} ${combo.width}${combo.height === void 0 ? "" : `x${combo.height}`} ${combo.input ?? ""} theme ${combo.theme}${combo.locale === void 0 ? "" : ` locale ${combo.locale}`}`.replace(/\s+/g, " ");
var splitList = (values) => (values ?? []).flatMap((value) => value.split(",")).map((item) => item.trim()).filter(Boolean);
var parseOptions = (args) => {
  const { values, positionals } = parseArgs16({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      lang: { type: "string" },
      collect: { type: "boolean" },
      states: { type: "string", multiple: true },
      target: { type: "string" },
      exact: { type: "boolean" },
      launched: { type: "string", multiple: true },
      json: { type: "boolean" }
    }
  });
  if (positionals.length > 0) throw new UsageError3(PROVE_USAGE);
  const lang = values.lang ?? "en";
  if (lang !== "ru" && lang !== "en") throw new UsageError3("--lang en|ru");
  return {
    lang,
    collect: values.collect === true,
    states: splitList(values.states),
    ...values.target === void 0 ? {} : { target: values.target },
    exact: values.exact === true,
    launched: splitList(values.launched),
    json: values.json === true
  };
};
var needsRelaunch = (switchTo, name, launched, lang) => switchTo?.launch === void 0 || launched.includes(name) ? void 0 : lang === "ru" ? `${name} \u0442\u0440\u0435\u0431\u0443\u0435\u0442 \u0437\u0430\u043F\u0443\u0441\u043A\u0430 \u0441 ${switchTo.launch}. \u041F\u0435\u0440\u0435\u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0443 \u0441 --launched ${name}` : `${name} switches by launch (${switchTo.launch}): relaunch the app with it and rerun with --launched ${name}`;
var variantOf = (list2, name) => list2?.find((variant) => variant.name === name);
var skipReason = (ui2, combo, { launched, lang }) => {
  const theme = needsRelaunch(variantOf(ui2.themes, combo.theme)?.switch, combo.theme, launched, lang);
  return theme ?? needsRelaunch(variantOf(ui2.locales?.list, combo.locale)?.switch, combo.locale ?? "", launched, lang);
};
var readPrevious = (file) => {
  try {
    return JSON.parse(readFileSync65(file, "utf8"));
  } catch {
    return void 0;
  }
};
var loadRefImages = (dir2, entries, notes) => entries.flatMap((entry) => {
  if (entry.image === void 0 || entry.covers === "context") return [];
  try {
    const image = readEvidenceImage(dir2, entry.image);
    return [{ entry, image, ...pngSize(image), rel: entry.image }];
  } catch (error) {
    notes.push(`reference ${entry.n} image not read: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
});
function compareReferences(dir2, ui2, combos, report, refs, exact, notes) {
  const scopedPairs = /* @__PURE__ */ new Set();
  const states = new Set(combos.flatMap((combo) => combo.states.map((item) => item.state)));
  const targets = ui2.targets.map((t) => t.name);
  const themes = ui2.themes.map((t) => t.name);
  const screens = new Set([...states].map((name) => report.screens.get(name)).filter((name) => name !== void 0));
  const ru = report.lang === "ru";
  for (const ref of refs) {
    const { covers: covers4, n } = ref.entry;
    const scope2 = covers4?.trim().split(/[\s,]+/) ?? [];
    const names = scope2.filter((id) => states.has(id));
    const groups = scope2.filter((id) => screens.has(id));
    const target = scope2.filter((id) => targets.includes(id));
    const theme = scope2.filter((id) => themes.includes(id));
    const implicit = states.size === 1 && states.has(DEFAULT_STATE) && refs.length === 1;
    const label = (ru ? "\u041C\u0430\u043A\u0435\u0442 " : "Reference ") + n;
    if (!implicit && !names.length && !groups.length || scope2.some((id) => [names, groups, target, theme].filter((list2) => list2.includes(id)).length !== 1)) {
      notes.push(`${label} \xB7 ${ru ? "\u043D\u0435\u044F\u0441\u043D\u0430\u044F \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0430" : "ambiguous scope"} --covers ${covers4 ?? "\u2014"}`);
      continue;
    }
    let compared = false;
    for (const { id, combo, states: frames } of combos) {
      if (target.length && !target.includes(combo.target)) continue;
      if (theme.length ? !theme.includes(combo.theme) : combo.theme !== themes[0]) continue;
      for (const [index, frame] of frames.entries()) {
        if (!frame.shot || names.length && !names.includes(frame.state)) continue;
        if (groups.length && !groups.includes(report.screens.get(frame.state) ?? "")) continue;
        try {
          const image = readEvidenceImage(dir2, frame.shot);
          const { width, height } = pngSize(image);
          scopedPairs.add(JSON.stringify([frame.shot, ref.rel]));
          if (width !== ref.width || height !== ref.height) {
            frame.referenceNotes.push(`${label} \xB7 ${ref.width}\xD7${ref.height} \u2260 ${width}\xD7${height}`);
            continue;
          }
          const diff = diffImages(decodePng(ref.image), decodePng(image), exact ? 0 : PIXEL_TOLERANCE);
          const map = `diffs/${id}/${index}-ref${n}.png`;
          mkdirSync29(dirname25(join65(dir2, map)), { recursive: true });
          writeFileSync27(join65(dir2, map), diff.map);
          frame.diffs.push({ n, reference: ref.rel, map, differing: diff.differing, total: diff.total, ratio: diff.ratio, sizeMismatch: false });
          compared = true;
        } catch (error) {
          frame.referenceNotes.push(`${label} \xB7 ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
    if (!compared) notes.push(`${label} \xB7 ${ru ? "\u043D\u0435\u0442 \u043F\u043E\u0434\u0445\u043E\u0434\u044F\u0449\u0435\u0433\u043E \u043A\u0430\u0434\u0440\u0430" : "no matching frame"}`);
  }
  return scopedPairs;
}
var loadState = (state, combo, comboDir, files, scaleFactor) => {
  const shown = (file) => toSlash(relative16(state.dir, join65(comboDir, file)));
  if (files.failure !== void 0) return { state: { state: files.name, failure: files.failure, audits: [], diffs: [], referenceNotes: [] } };
  const shot = join65(comboDir, files.shot ?? SHOT_FILE);
  const auditFile = join65(comboDir, files.audit ?? AUDIT_FILE);
  if (!existsSync43(shot)) return { problem: `${shown(files.shot ?? SHOT_FILE)}: no such file` };
  if (!existsSync43(auditFile)) return { problem: `${shown(files.audit ?? AUDIT_FILE)}: no such file` };
  let width;
  try {
    width = pngSize(readEvidenceImage(state.dir, shown(files.shot ?? SHOT_FILE))).width;
  } catch (error) {
    return { problem: `${shown(files.shot ?? SHOT_FILE)}: ${error instanceof Error ? error.message : String(error)}` };
  }
  const expected = Math.round(combo.width * scaleFactor);
  if (width !== expected) return { problem: `${shown(files.shot ?? SHOT_FILE)} is ${width} px wide, the combination ${combo.width} px${scaleFactor === 1 ? "" : ` at device scale ${scaleFactor}`}: capture it at the combination's width` };
  const parsed = parseAudit(readFileSync65(auditFile, "utf8"));
  if (parsed.audits === void 0) return { problem: `${shown(files.audit ?? AUDIT_FILE)} is not a jig audit (schema/ui-audit.schema.json): ${parsed.errors.join("; ")}` };
  const audits = parsed.audits.map((audit) => audit.shot === void 0 ? audit : { ...audit, shot: toSlash(relative16(state.dir, join65(dirname25(auditFile), audit.shot))) });
  return { state: { state: files.name, shot: shown(files.shot ?? SHOT_FILE), audits, diffs: [], referenceNotes: [] } };
};
var latestEdit = (root) => {
  const base = resolveUiBase(root, void 0, "ui prove");
  let latest2;
  for (const file of changedFiles3(root, base.tracked).filter((path2) => !path2.startsWith(".jig/"))) {
    const at2 = statSync22(join65(root, file)).mtimeMs;
    if (latest2 === void 0 || at2 > latest2.at) latest2 = { file, at: at2 };
  }
  return latest2;
};
var collectCombo = (state, combo, edit) => {
  const id = comboId(combo);
  const comboDir = join65(state.dir, id);
  const resultFile = join65(comboDir, COMBO_RESULT_FILE);
  if (!existsSync43(resultFile)) return { problems: [`${id}/${COMBO_RESULT_FILE}: no result for ${comboLabel(combo)}`] };
  const parsed = parseComboResult(readFileSync65(resultFile, "utf8"));
  if (parsed.result === void 0) return { problems: [`${id}/${COMBO_RESULT_FILE} is not a jig result (schema/ui-result.schema.json): ${parsed.errors.join("; ")}`] };
  const { scaleFactor, failure: failure2, states: files } = parsed.result;
  const problems = [];
  for (const name of state.options.states) {
    if (!files.some((file) => file.name === name)) problems.push(`${id}/${COMBO_RESULT_FILE}: no state ${name}`);
  }
  const states = [];
  for (const file of files) {
    for (const name of [file.shot, file.audit]) {
      if (name === void 0 || edit === void 0 || !existsSync43(join65(comboDir, name))) continue;
      if (statSync22(join65(comboDir, name)).mtimeMs < edit.at) problems.push(`${id}/${name} was written before the last edit of ${edit.file}: capture ${comboLabel(combo)} again`);
    }
    const loaded = loadState(state, combo, comboDir, file, scaleFactor);
    if ("problem" in loaded) problems.push(loaded.problem);
    else states.push(loaded.state);
  }
  if (problems.length > 0) return { problems };
  return { id, combo, tree: state.tree, scaleFactor, ...failure2 === void 0 ? {} : { failure: failure2 }, states };
};
var quotedValues = (combo, stateName, out) => ({
  width: combo.width,
  height: combo.height,
  pointer: combo.input,
  theme: combo.theme,
  locale: combo.locale,
  state: stateName,
  out,
  target: combo.target
});
var driveCombo = (state, combo, driver, run3, root) => {
  const id = comboId(combo);
  const comboDir = join65(state.dir, id);
  const names = state.options.states.length > 0 ? state.options.states : [DEFAULT_STATE];
  const result = { id, combo, tree: state.tree, states: [] };
  const files = [];
  for (const [index, name] of names.entries()) {
    const out = state.options.states.length > 0 ? join65(comboDir, index + "-" + slug(name)) : comboDir;
    mkdirSync29(out, { recursive: true });
    rmSync19(join65(out, SHOT_FILE), { force: true });
    rmSync19(join65(out, AUDIT_FILE), { force: true });
    const values = quotedValues(combo, name, out);
    const toCombo = (file) => toSlash(relative16(comboDir, join65(out, file)));
    if (driver.prepare !== void 0) {
      const prepared = run3(fillTemplate(driver.prepare, values), root);
      if (prepared.code !== 0) {
        const failure2 = `prepare exited ${prepared.code ?? "without a code"}: ${failureOf(prepared)}`;
        files.push({ name, failure: failure2 });
        result.states.push({ state: name, failure: failure2, audits: [], diffs: [], referenceNotes: [] });
        continue;
      }
    }
    const captured = run3(fillTemplate(driver.capture, values), root);
    if (captured.code !== 0) return { abort: `capture exited ${captured.code ?? "without a code"}: ${failureOf(captured)}` };
    const own = { name, shot: toCombo(SHOT_FILE), audit: toCombo(AUDIT_FILE) };
    const loaded = loadState(state, combo, comboDir, own, 1);
    if ("problem" in loaded) {
      files.push({ name, failure: loaded.problem });
      result.states.push({ state: name, failure: loaded.problem, audits: [], diffs: [], referenceNotes: [] });
    } else {
      files.push(own);
      result.states.push(loaded.state);
    }
  }
  writeFileSync27(join65(comboDir, COMBO_RESULT_FILE), `${JSON.stringify({ version: 1, states: files }, null, 2)}
`);
  return result;
};
var describeCombo = (result) => {
  const lines2 = [`${comboLabel(result.combo)}`];
  for (const state of result.states) {
    const counts = state.audits.map((audit) => `${audit.kind} ${audit.errors} errors ${audit.warnings} warnings`).join(", ");
    const diffs = state.diffs.map((diff) => `, ${pixelPercent(diff)} % of pixels differ from reference ${diff.n}`).join("");
    lines2.push(`  ${state.state}: ${state.failure ?? counts}${diffs}${state.shot === void 0 ? "" : `  ${state.shot}`}`);
    for (const audit of state.audits) {
      for (const finding of audit.findings.filter((entry) => entry.severity === "error")) {
        lines2.push(`    error ${finding.rule} ${finding.target.testid === void 0 ? finding.target.selector : `testid=${finding.target.testid}`}: ${finding.detail}`);
      }
      if (audit.note !== void 0) lines2.push(`    ${audit.note}`);
    }
    for (const note of state.referenceNotes) lines2.push(`    ${note}`);
  }
  for (const failure2 of result.failure === void 0 ? [] : [result.failure]) lines2.push(`  ${failure2}`);
  return lines2;
};
var NO_EXECUTOR = "jig: ui prove has nothing to drive the app with. Either set ui.driver in .jig/config.local.jsonc (prepare, capture, reset command templates; jig then runs `jig ui prove` itself), or capture every combination yourself with the app control tool of your environment into .jig/ui/<branch>/<target>-<width>-<theme>[-<locale>]/ (shot.png, audit.json, result.json) and run `jig ui prove --collect`.\n";
var prove = async (args, ctx) => {
  const options = parseOptions(args);
  const root = projectRootOf(ctx.cwd);
  const ui2 = requireUi(root);
  const references = requireReferences(root);
  const full = buildMatrix(ui2);
  const known = /* @__PURE__ */ new Set([...full.combos.map((combo) => combo.target), ...full.manual.map((target) => target.name)]);
  if (options.target !== void 0 && !known.has(options.target)) throw new UsageError3(`--target ${options.target}: no such target, expected ${[...known].join(", ")}`);
  const combos = full.combos.filter((combo) => options.target === void 0 || combo.target === options.target);
  const manual = full.manual.filter((target) => options.target === void 0 || target.name === options.target);
  if (combos.length === 0) throw new UsageError3(`no combination to prove${options.target === void 0 ? "" : ` for target ${options.target}`}: the target is proven by hand`);
  const driver = options.collect ? void 0 : ui2.driver;
  if (!options.collect && driver === void 0) {
    ctx.io.err(NO_EXECUTOR);
    return EXIT_ENVIRONMENT;
  }
  const run3 = ctx.run ?? shellRunner;
  const dir2 = uiBranchDir(root);
  mkdirSync29(dir2, { recursive: true });
  const tree = (() => {
    try {
      return workingTree(root);
    } catch {
      return "";
    }
  })();
  const notes = [];
  const report = readReport(dir2, options.lang);
  const refs = loadRefImages(dir2, references.entries, notes);
  const state = { dir: dir2, options, tree };
  const ran = [];
  let skipped = [];
  const problems = [];
  let aborted;
  const edit = options.collect ? latestEdit(root) : void 0;
  for (const combo of combos) {
    const why = options.collect ? void 0 : skipReason(ui2, combo, options);
    if (why !== void 0) {
      skipped.push({ id: comboId(combo), combo, why });
      ctx.io.out(`skipped ${comboLabel(combo)}: ${why}
`);
      continue;
    }
    if (driver === void 0) {
      const collected = collectCombo(state, combo, edit);
      if ("problems" in collected) {
        problems.push(...collected.problems);
        continue;
      }
      ran.push(collected);
      continue;
    }
    let outcome;
    try {
      outcome = driveCombo(state, combo, driver, run3, root);
    } finally {
      if (driver.reset !== void 0) {
        const reset = run3(fillTemplate(driver.reset, quotedValues(combo, "", join65(dir2, comboId(combo)))), root);
        if (reset.code !== 0) notes.push(`reset after ${comboLabel(combo)} failed: ${failureOf(reset)}`);
      }
    }
    if ("abort" in outcome) {
      aborted = `${comboLabel(combo)}: ${outcome.abort}`;
      break;
    }
    ran.push(outcome);
  }
  if (aborted !== void 0) notes.push(`run stopped: ${aborted}`);
  notes.push(...problems.map((problem) => `collect: ${problem}`));
  const resultFile = join65(dir2, RESULT_FILE);
  const previous = readPrevious(resultFile);
  const kept = (previous?.combos ?? []).filter((old) => tree !== "" && old.tree === tree && full.combos.some((item) => comboId(item) === old.id) && (!combos.some((item) => comboId(item) === old.id) || skipped.some((item) => item.id === old.id)) && options.states.every((name) => old.states.some((frame) => frame.state === name)));
  skipped = skipped.filter((item) => !kept.some((old) => old.id === item.id));
  const merged2 = [...kept, ...ran];
  for (const combo of kept) {
    for (const frame of combo.states) {
      frame.diffs = [];
      frame.referenceNotes = [];
    }
  }
  const scopedPairs = compareReferences(dir2, ui2, merged2, report, refs, options.exact, notes);
  const invalidPairs = report.acceptance.examples.filter((example) => example.reference && !scopedPairs.has(JSON.stringify([example.shot, example.reference])));
  const scopeErrors = invalidPairs.map((example) => options.lang === "ru" ? `\u041F\u0440\u0438\u043C\u0435\u0440 \xAB${example.title}\xBB: \u043C\u0430\u043A\u0435\u0442 ${example.reference} \u043D\u0435 \u043F\u0440\u0438\u0432\u044F\u0437\u0430\u043D \u043A \u043A\u0430\u0434\u0440\u0443 ${example.shot}` : `Example "${example.title}": reference ${example.reference} is not scoped to capture ${example.shot}`);
  notes.push(...scopeErrors);
  report.acceptance.examples = report.acceptance.examples.filter((example) => !invalidPairs.includes(example));
  for (const item of ran) ctx.io.out(`${describeCombo(item).join("\n")}
`);
  const pixelFailures = options.exact ? merged2.flatMap((combo) => combo.states).filter((frame) => frame.diffs.some((diff) => diff.differing > 0)).length : 0;
  const unavailable = merged2.some((combo) => combo.states.some((frame) => frame.referenceNotes.length > 0 && !frame.diffs.length));
  const exactFailed = options.exact && (notes.length > 0 || !refs.length || unavailable || pixelFailures > 0);
  if (exactFailed) notes.push(options.lang === "ru" ? "\u0422\u043E\u0447\u043D\u043E\u0435 \u0441\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u0435 \u043D\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u043E" : "Exact match not proven");
  const missing = full.combos.filter((combo) => !merged2.some((entry) => entry.id === comboId(combo)));
  for (const combo of missing) {
    if (!skipped.some((item) => item.id === comboId(combo))) skipped.push({ id: comboId(combo), combo, why: options.lang === "ru" ? "\u041D\u0435\u0442 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u0430" : "No result" });
  }
  const proven = {
    branch: dir2.replace(/\\/g, "/").split("/").pop() ?? "",
    generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    tree,
    ...references.entries.length === 0 ? {} : { reference: references.entries.map((entry) => `${entry.n} ${entry.source}`).join("; ") },
    exactFailed,
    combos: merged2,
    skipped,
    manual: full.manual,
    notes
  };
  writeFileSync27(resultFile, `${JSON.stringify(proven, null, 2)}
`);
  const deviationsFile = join65(dir2, DEVIATIONS_FILE);
  writeAcceptancePage(dir2, proven, existsSync43(deviationsFile) ? readFileSync65(deviationsFile, "utf8") : void 0, report);
  if (aborted !== void 0) {
    ctx.io.err(`jig: ${aborted}
evidence of the ${ran.length} combinations done: ${join65(dir2, EVIDENCE_PAGE)}
`);
    return EXIT_ENVIRONMENT;
  }
  if (problems.length > 0) {
    ctx.io.err(`jig: ui prove --collect found ${problems.length} problems:
${problems.map((problem) => `  ${problem}`).join("\n")}
evidence of the ${ran.length} combinations read: ${join65(dir2, EVIDENCE_PAGE)}
`);
    return EXIT_FINDINGS2;
  }
  if (scopeErrors.length) throw new UsageError3(scopeErrors.join("\n"));
  const errors = merged2.reduce((sum, combo) => sum + auditErrors(combo), 0);
  const failures = merged2.flatMap(failuresOf);
  for (const note of notes) ctx.io.out(`${note}
`);
  const summary = `ui prove: ${ran.length} combinations ${options.collect ? "read" : "driven"}, ${errors} audit errors${failures.length > 0 ? `, ${failures.length} failed states` : ""}${pixelFailures > 0 ? `, ${pixelFailures} states differ from the reference` : ""}${skipped.length > 0 ? `, ${skipped.length} skipped` : ""}`;
  if (options.json) ctx.io.out(`${JSON.stringify(proven, null, 2)}
`);
  ctx.io.out(`${summary}
evidence: ${join65(dir2, EVIDENCE_PAGE)}
`);
  if (manual.length > 0) ctx.io.out(`check by hand: ${manual.map((target) => target.name).join(", ")}
`);
  if (errors > 0 || failures.length > 0 || exactFailed) return EXIT_FINDINGS2;
  if (missing.length) {
    ctx.io.err(`jig: ui-matrix proof not recorded, no result for the current working tree for: ${missing.map(comboLabel).join("; ")}
`);
    return 0;
  }
  recordPassed(root, "ui-matrix", `jig ui prove: ${merged2.length} combinations, 0 audit errors`, ctx.io);
  return 0;
};

// src/ui/reference.ts
import { existsSync as existsSync44, readFileSync as readFileSync66 } from "node:fs";
import { join as join66, resolve as resolve30 } from "node:path";
import { parseArgs as parseArgs17 } from "node:util";
var REFERENCE_USAGE = `usage: jig ui reference
       jig ui reference add "<source>" [--covers "<screen or state>"] [--no-fetch]
       jig ui reference none "<reason>"
       jig ui reference attach <n> [--image <png>] [--tree <json>] [--fetch]
       jig ui reference attach <n> --none "<why no image or tree can be made>"

add      list one reference of the task: its source exactly as the user gave it (a link, a path, a name) and the screen or state it covers
none     the task has no reference: the user said so, answered so, or nobody can be asked (afk)
attach   give reference <n> its jig-format files: a PNG and a node tree (schema/ui-tree.schema.json); jig pre-mr asks this for every listed reference
--none   reference <n> has no visual form (a text spec): its criteria go to the reviewer; never for a design, a screenshot or an export
fetch    with ui.reference.fetch set in .jig/config.local.jsonc, add runs it for the source and attaches {out}/image.png and {out}/tree.json (--no-fetch skips it); attach --fetch reruns it
no args  print the list`;
var PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
var emptyReferences = () => ({ version: 1, entries: [] });
var describeEntry = (entry) => {
  const files = [entry.image === void 0 ? void 0 : "image", entry.tree === void 0 ? void 0 : "tree"].filter((part) => part !== void 0);
  const state = entry.unattached === void 0 ? files.length === 0 ? "no files attached" : files.join(", ") : `no files: ${entry.unattached}`;
  return `${entry.n}  ${entry.source}${entry.covers === void 0 ? "" : `  covers: ${entry.covers}`}  [${state}]`;
};
var list = (root, ctx) => {
  const references = readReferences(root);
  if (references === void 0) {
    ctx.io.out("no references recorded for this branch\n");
    return 0;
  }
  const lines2 = references.none === void 0 ? references.entries.map(describeEntry) : [`none: ${references.none}`];
  ctx.io.out(`${lines2.join("\n")}
`);
  return 0;
};
var fetchInto = (root, entry, ctx) => {
  const config = loadConfig(root);
  if (config.error !== void 0) throw new Error(`config: ${config.error}`);
  const template = config.ui?.reference?.fetch;
  if (template === void 0) throw new UsageError3("--fetch: ui.reference.fetch is not set; put it in .jig/config.local.jsonc");
  const out = referenceDir(root, entry.n);
  const result = (ctx.run ?? shellRunner)(fillTemplate(template, { source: entry.source, out }), root);
  if (result.code !== 0) throw new Error(`ui.reference.fetch failed for reference ${entry.n}: ${failureOf(result)}`);
  const image = join66(out, REFERENCE_IMAGE);
  const tree = join66(out, REFERENCE_TREE);
  if (!existsSync44(image) && !existsSync44(tree)) throw new Error(`ui.reference.fetch wrote neither ${image} nor ${tree}`);
  return attachChecked(root, entry, existsSync44(image) ? image : void 0, existsSync44(tree) ? tree : void 0);
};
var attachChecked = (root, entry, image, tree) => {
  let next = entry;
  if (image !== void 0) {
    if (!existsSync44(image)) throw new UsageError3(`${image}: no such file`);
    if (!readFileSync66(image).subarray(0, 8).equals(PNG_SIGNATURE)) throw new UsageError3(`${image}: not a PNG file`);
    next = attachFile(root, next, "image", image);
  }
  if (tree !== void 0) {
    if (!existsSync44(tree)) throw new UsageError3(`${tree}: no such file`);
    const parsed = parseTree(readFileSync66(tree, "utf8"));
    if (parsed.tree === void 0) throw new UsageError3(`${tree} is not a jig node tree (schema/ui-tree.schema.json):
${parsed.errors.join("\n")}`);
    next = attachFile(root, next, "tree", tree);
  }
  return next;
};
var fetchConfigured = (root) => loadConfig(root).ui?.reference?.fetch !== void 0;
var replaceEntry = (references, entry) => ({ ...references, entries: references.entries.map((own) => own.n === entry.n ? entry : own) });
var add = (args, root, ctx) => {
  const { values, positionals } = parseArgs17({ args, allowPositionals: true, strict: true, options: { covers: { type: "string" }, fetch: { type: "boolean" }, "no-fetch": { type: "boolean" } } });
  const source2 = positionals.join(" ").trim();
  if (source2 === "") throw new UsageError3(REFERENCE_USAGE);
  const current = readReferences(root) ?? emptyReferences();
  const n = current.entries.reduce((max, entry2) => Math.max(max, entry2.n), 0) + 1;
  const covers4 = values.covers?.trim();
  const entry = { n, source: source2, ...covers4 === void 0 || covers4 === "" ? {} : { covers: covers4 } };
  const entries = [...current.entries, entry];
  writeReferences(root, { version: 1, entries });
  ctx.io.out(`reference ${n} listed
`);
  if (!recordPassed(root, "ui-reference", `jig ui reference add: ${entries.length} references listed`, ctx.io)) return EXIT_FINDINGS2;
  if (values["no-fetch"] === true || values.fetch !== true && !fetchConfigured(root)) return 0;
  try {
    writeReferences(root, replaceEntry({ version: 1, entries }, fetchInto(root, entry, ctx)));
  } catch (error) {
    ctx.io.err(`jig: reference ${n} is listed but not attached: ${error instanceof Error ? error.message : String(error)}
Fix the cause and run jig ui reference attach ${n} --fetch
`);
    return EXIT_FINDINGS2;
  }
  ctx.io.out(`reference ${n} fetched: ${describeEntry(readReferences(root)?.entries.find((own) => own.n === n) ?? entry)}
`);
  return recordPassed(root, attachRule(n), `jig ui reference add ${n}: fetched`, ctx.io) ? 0 : EXIT_FINDINGS2;
};
var none = (args, root, ctx) => {
  const { positionals } = parseArgs17({ args, allowPositionals: true, strict: true, options: {} });
  const reason = positionals.join(" ").trim();
  if (reason === "") throw new UsageError3(REFERENCE_USAGE);
  const current = readReferences(root);
  if ((current?.entries.length ?? 0) > 0) throw new UsageError3("references are already listed: none would contradict them");
  writeReferences(root, { version: 1, none: reason, entries: [] });
  return recordPassed(root, "ui-reference", `jig ui reference none: ${reason}`, ctx.io) ? 0 : EXIT_FINDINGS2;
};
var attach = (args, root, ctx) => {
  const { values, positionals } = parseArgs17({
    args,
    allowPositionals: true,
    strict: true,
    options: { image: { type: "string" }, tree: { type: "string" }, fetch: { type: "boolean" }, none: { type: "string" } }
  });
  const n = Number(positionals[0]);
  const files = values.image !== void 0 || values.tree !== void 0 || values.fetch === true;
  const reason = values.none?.trim();
  if (positionals.length !== 1 || !Number.isInteger(n) || files === (reason !== void 0) || reason === "") throw new UsageError3(REFERENCE_USAGE);
  const references = readReferences(root);
  const entry = references?.entries.find((own) => own.n === n);
  if (references === void 0 || entry === void 0) throw new UsageError3(`no reference ${n}: list it first with jig ui reference add "<source>"`);
  if (values.tree !== void 0 && fetchConfigured(root)) throw new UsageError3(`ui.reference.fetch is set: the tree comes from it, run jig ui reference attach ${n} --fetch and fix the cause if it fails`);
  const fetched2 = () => {
    if (values.fetch === true) return fetchInto(root, entry, ctx);
    if (!fetchConfigured(root)) return entry;
    try {
      return fetchInto(root, entry, ctx);
    } catch (error) {
      ctx.io.err(`jig: ui.reference.fetch could not prepare reference ${n} (${error instanceof Error ? error.message : String(error)}): attaching the given files only
`);
      return entry;
    }
  };
  const next = reason === void 0 ? attachChecked(root, fetched2(), values.image === void 0 ? void 0 : resolve30(ctx.cwd, values.image), values.tree === void 0 ? void 0 : resolve30(ctx.cwd, values.tree)) : { ...entry, unattached: reason };
  writeReferences(root, replaceEntry(references, next));
  ctx.io.out(`${describeEntry(next)}
`);
  return recordPassed(root, attachRule(n), `jig ui reference attach ${n}: ${reason === void 0 ? "files attached" : `none: ${reason}`}`, ctx.io) ? 0 : EXIT_FINDINGS2;
};
var reference = (args, ctx) => {
  const [action, ...rest] = args;
  const root = projectRootOf(ctx.cwd);
  if (action === void 0) return list(root, ctx);
  if (action === "add") return add(rest, root, ctx);
  if (action === "none") return none(rest, root, ctx);
  if (action === "attach") return attach(rest, root, ctx);
  ctx.io.err(`jig: ${REFERENCE_USAGE}
`);
  return EXIT_USAGE5;
};

// src/ui/council/council.ts
import { spawnSync as spawnSync11 } from "node:child_process";
import { createHash as createHash15 } from "node:crypto";
import { existsSync as existsSync45, mkdirSync as mkdirSync30, readFileSync as readFileSync67, rmSync as rmSync20, writeFileSync as writeFileSync28 } from "node:fs";
import { join as join67 } from "node:path";
import { parseArgs as parseArgs18 } from "node:util";

// src/ui/council/verdict.ts
var HARMS = ["broken", "ugly", "fragile"];
var ANSWERS = ["A", "B", "same"];
var isRecord3 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var lastJsonBlock = (text6) => [...text6.matchAll(/```json\s*\n([\s\S]*?)```/g)].at(-1)?.[1];
var parseReply = (text6, key) => {
  const block = lastJsonBlock(text6);
  if (block === void 0) return { problems: ["the answer has no ```json block"] };
  let value;
  try {
    value = JSON.parse(block);
  } catch (error) {
    return { problems: [`the json block does not parse: ${error instanceof Error ? error.message : String(error)}`] };
  }
  if (!isRecord3(value) || !isRecord3(value["pairs"])) return { problems: ['the json block needs "pairs" and "fixes"'] };
  const pairs = value["pairs"];
  const problems = [];
  for (const pair of key.pairs) {
    const answers = pairs[pair.id];
    if (!isRecord3(answers)) {
      problems.push(`no answers for pair ${pair.id}`);
      continue;
    }
    for (const axis of key.axes) {
      if (!ANSWERS.includes(String(answers[axis.id]))) problems.push(`${pair.id}.${axis.id} is ${JSON.stringify(answers[axis.id])}, expected A, B or same`);
    }
  }
  const rawFixes = value["fixes"] ?? [];
  if (!Array.isArray(rawFixes)) problems.push('"fixes" must be a list');
  const ids = new Set(key.pairs.map((pair) => pair.id));
  const fixes = (Array.isArray(rawFixes) ? rawFixes : []).flatMap((fix, index) => {
    if (!isRecord3(fix) || !ids.has(String(fix["pair"])) || fix["side"] !== "A" && fix["side"] !== "B" || !HARMS.includes(fix["harm"]) || typeof fix["fix"] !== "string") {
      problems.push(`fixes[${index}] needs a known pair, side A or B, harm ${HARMS.join("|")} and fix`);
      return [];
    }
    return [{ pair: String(fix["pair"]), side: fix["side"], harm: fix["harm"], fix: fix["fix"] }];
  });
  if (problems.length > 0) return { problems };
  return { reply: { pairs, fixes }, problems: [] };
};
var judge2 = (key, replies) => {
  const reviewers = Object.keys(replies);
  const answerOf = (reviewer, pair, axis) => replies[reviewer]?.pairs[pair]?.[axis];
  const axes = key.axes.map((axis) => {
    const votes = { axis: axis.id, label: axis.label, after: 0, before: 0, same: 0 };
    for (const reviewer of reviewers) {
      for (const pair of key.pairs) {
        const answer = answerOf(reviewer, pair.id, axis.id);
        if (answer === "same") votes.same++;
        else if (answer === pair.after) votes.after++;
        else votes.before++;
      }
    }
    return votes;
  });
  const afterSide = new Map(key.pairs.map((pair) => [pair.id, pair.after]));
  const brokenAfter = reviewers.flatMap(
    (reviewer) => (replies[reviewer]?.fixes ?? []).filter((fix) => fix.harm === "broken" && afterSide.get(fix.pair) === fix.side).map((fix) => ({ ...fix, reviewer }))
  );
  const preferredBefore = (pair, axis) => reviewers.length > 0 && reviewers.every((reviewer) => {
    const answer = answerOf(reviewer, pair.id, axis);
    return answer !== void 0 && answer !== "same" && answer !== pair.after;
  });
  const unanimousBefore = key.pairs.flatMap((pair) => key.axes.filter((axis) => preferredBefore(pair, axis.id)).map((axis) => `${pair.id}.${axis.id}`));
  const worse = axes.filter((votes) => votes.before > votes.after);
  return { axes, worse, brokenAfter, unanimousBefore, passed: worse.length === 0 && brokenAfter.length === 0 };
};
var formatVerdict2 = (key, verdict2, replies) => {
  const reviewers = Object.keys(replies);
  const afterSide = new Map(key.pairs.map((pair) => [pair.id, pair.after]));
  const fixLines = reviewers.flatMap(
    (reviewer) => (replies[reviewer]?.fixes ?? []).map((fix) => `- ${reviewer}, ${fix.pair} (${afterSide.get(fix.pair) === fix.side ? "after" : "before"}), \`${fix.harm}\`: ${fix.fix}`)
  );
  return [
    `# UI council: ${verdict2.passed ? "passed" : "worse than before"}`,
    "",
    `Head: ${key.head || "unknown"}; ${key.pairs.length} pairs; reviewers: ${reviewers.join(", ")}.`,
    "",
    "| axis | after better | before better | same |",
    "| --- | --- | --- | --- |",
    ...verdict2.axes.map((votes) => `| ${votes.label} (\`${votes.axis}\`) | ${votes.after} | ${votes.before} | ${votes.same} |`),
    "",
    ...verdict2.worse.length > 0 ? [`Worse: ${verdict2.worse.map((votes) => votes.axis).join(", ")}.`, ""] : [],
    ...verdict2.brokenAfter.length > 0 ? ["Broken on the new version:", "", ...verdict2.brokenAfter.map((fix) => `- ${fix.reviewer}, ${fix.pair}: ${fix.fix}`), ""] : [],
    ...verdict2.unanimousBefore.length > 0 ? [`Every reviewer preferred the old version: ${verdict2.unanimousBefore.join(", ")}.`, ""] : [],
    "## Fixes",
    "",
    ...fixLines.length > 0 ? fixLines : ["none"],
    ""
  ].join("\n");
};

// src/ui/council/council.ts
var COUNCIL_USAGE = "usage: jig ui council pack | score <reviewer> [--file <answer>] | run | summarize";
var DEFAULT_REVIEWERS = [{ name: "host-1" }, { name: "host-2" }];
var REVIEW_TIMEOUT_MS = 20 * 6e4;
var MAX_BUFFER5 = 64 * 1024 * 1024;
var reviewRunner = (command, cwd) => {
  const result = spawnSync11(command, { cwd, shell: true, encoding: "utf8", timeout: REVIEW_TIMEOUT_MS, maxBuffer: MAX_BUFFER5, windowsHide: true });
  return { code: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "", ...result.error === void 0 ? {} : { error: result.error.message } };
};
var independentReviewers = (reviewers) => {
  const identity = (value) => value?.trim().toLowerCase();
  if (reviewers.some((reviewer) => !identity(reviewer.command) || !identity(reviewer.harness) || !identity(reviewer.model))) return false;
  return reviewers.some((left, index) => reviewers.slice(index + 1).some((right) => identity(left.command) !== identity(right.command) && identity(left.harness) !== identity(right.harness) && identity(left.model) !== identity(right.model)));
};
var reviewersOf = (ui2) => {
  const reviewers = ui2.council?.reviewers ?? DEFAULT_REVIEWERS;
  if (ui2.council?.requireIndependent === true && !independentReviewers(reviewers)) {
    throw new UsageError3("independent UI council needs at least two distinct commands, harnesses and models; set each in the reviewer roster");
  }
  return reviewers;
};
var readKey = (dir2) => {
  const path2 = join67(dir2, KEY_FILE);
  if (!existsSync45(path2)) throw new UsageError3("no council pack on this branch: capture before and after, then run jig ui council pack");
  return JSON.parse(readFileSync67(path2, "utf8"));
};
var scoreFile = (dir2, name) => join67(dir2, SCORES_DIR, `${name}.md`);
var provenanceFile = (dir2, name) => scoreFile(dir2, name) + ".command";
var scoreHash = (dir2, reviewer, text6) => createHash15("sha256").update(JSON.stringify([reviewer.name, reviewer.command, reviewer.harness, reviewer.model, text6])).update(readFileSync67(join67(dir2, KEY_FILE))).digest("hex");
var saveScore = (dir2, key, name, text6) => {
  const { problems } = parseReply(text6, key);
  if (problems.length > 0) return problems;
  mkdirSync30(join67(dir2, SCORES_DIR), { recursive: true });
  writeFileSync28(scoreFile(dir2, name), text6);
  return [];
};
var hostNames = (reviewers) => reviewers.filter((reviewer) => reviewer.command === void 0).map((reviewer) => reviewer.name).join(", ");
var packStep = (args, ctx) => {
  if (args.length > 0) throw new UsageError3(COUNCIL_USAGE);
  const root = projectRootOf(ctx.cwd);
  requireReferences(root);
  const ui2 = requireUi(root);
  const reviewers = reviewersOf(ui2);
  uiBranchDir(root);
  const dir2 = councilDir(root);
  const result = pack(dir2, ui2.council?.axes ?? DEFAULT_AXES, ctx.cwd);
  if (result.missing.length > 0) {
    ctx.io.err(`jig: before and after must show the same scenes and poses:
${result.missing.map((line) => `  ${line}`).join("\n")}
`);
    return EXIT_FINDINGS2;
  }
  const hosts = hostNames(reviewers);
  ctx.io.out(
    [
      `pack: ${join67(dir2, PACK_DIR)} (${result.pairs.length} pairs, ${result.context.length} neighbor screens)`,
      `brief: ${join67(dir2, PACK_DIR, BRIEF_FILE)}`,
      ...hosts === "" ? [] : [`host reviewers: ${hosts}: spawn agent jig:design-judge once per name, then jig ui council score <name>`],
      ...reviewers.some((reviewer) => reviewer.command !== void 0) ? ["command reviewers: jig ui council run"] : [],
      ""
    ].join("\n")
  );
  return 0;
};
var readAnswer = (file) => readFileSync67(file ?? 0, "utf8");
var scoreStep = (args, ctx) => {
  const { values, positionals } = parseArgs18({ args, allowPositionals: true, strict: true, options: { file: { type: "string" } } });
  const [name] = positionals;
  if (name === void 0 || positionals.length > 1) throw new UsageError3(COUNCIL_USAGE);
  const root = projectRootOf(ctx.cwd);
  const reviewers = reviewersOf(requireUi(root));
  if (requireUi(root).council?.requireIndependent === true) throw new UsageError3("independent council scores must come from jig ui council run");
  if (!reviewers.some((reviewer) => reviewer.name === name)) throw new UsageError3(`unknown reviewer ${name}: expected ${reviewers.map((reviewer) => reviewer.name).join(", ")}`);
  const dir2 = councilDir(root);
  rmSync20(provenanceFile(dir2, name), { force: true });
  const problems = saveScore(dir2, readKey(dir2), name, readAnswer(values.file));
  if (problems.length > 0) {
    ctx.io.err(`jig: the answer of ${name} is not usable; send it back with these:
${problems.map((line) => `  ${line}`).join("\n")}
`);
    return EXIT_FINDINGS2;
  }
  ctx.io.out(`jig: saved ${scoreFile(dir2, name)}
`);
  return 0;
};
var runStep = (args, ctx) => {
  if (args.length > 0) throw new UsageError3(COUNCIL_USAGE);
  const root = projectRootOf(ctx.cwd);
  const dir2 = councilDir(root);
  const key = readKey(dir2);
  const commands2 = reviewersOf(requireUi(root)).filter((reviewer) => reviewer.command !== void 0);
  if (commands2.length === 0) {
    ctx.io.out("no command reviewers in ui.council.reviewers\n");
    return 0;
  }
  const packDir = join67(dir2, PACK_DIR);
  const run3 = ctx.run ?? reviewRunner;
  let failed2 = 0;
  for (const reviewer of commands2) {
    rmSync20(provenanceFile(dir2, reviewer.name), { force: true });
    const result = run3(fillTemplate(reviewer.command ?? "", { brief: join67(packDir, BRIEF_FILE), pack: packDir }), packDir);
    const problems = result.code === 0 ? saveScore(dir2, key, reviewer.name, result.stdout) : [failureOf(result)];
    if (problems.length > 0) failed2++;
    else writeFileSync28(provenanceFile(dir2, reviewer.name), scoreHash(dir2, reviewer, result.stdout));
    ctx.io.out(problems.length === 0 ? `${reviewer.name}: saved
` : `${reviewer.name}: ${problems.join("; ")}
`);
  }
  return failed2 > 0 ? EXIT_FINDINGS2 : 0;
};
var summarizeStep = (args, ctx) => {
  if (args.length > 0) throw new UsageError3(COUNCIL_USAGE);
  const root = projectRootOf(ctx.cwd);
  const dir2 = councilDir(root);
  const key = readKey(dir2);
  const ui2 = requireUi(root);
  const reviewers = reviewersOf(ui2);
  const missing = reviewers.filter((reviewer) => !existsSync45(scoreFile(dir2, reviewer.name))).map((reviewer) => reviewer.name);
  if (missing.length > 0) {
    ctx.io.err(`jig: no answer yet from ${missing.join(", ")}: a round counts only with every reviewer
`);
    return EXIT_FINDINGS2;
  }
  const replies = {};
  for (const reviewer of reviewers) {
    const score = readFileSync67(scoreFile(dir2, reviewer.name), "utf8");
    const proof = provenanceFile(dir2, reviewer.name);
    if (ui2.council?.requireIndependent === true && (!existsSync45(proof) || readFileSync67(proof, "utf8") !== scoreHash(dir2, reviewer, score))) {
      throw new UsageError3("reviewer " + reviewer.name + " has no command score for this pack and route; run jig ui council run");
    }
    const { reply, problems } = parseReply(score, key);
    if (reply === void 0) throw new Error(`${scoreFile(dir2, reviewer.name)}: ${problems.join("; ")}`);
    replies[reviewer.name] = reply;
  }
  const verdict2 = judge2(key, replies);
  const summary = formatVerdict2(key, verdict2, replies);
  writeFileSync28(join67(dir2, SUMMARY_FILE), summary);
  ctx.io.out(summary);
  if (!verdict2.passed) return EXIT_FINDINGS2;
  const votes = verdict2.axes.map((axis) => `${axis.axis} ${axis.after}/${axis.before}`).join(", ");
  const roster = ui2.council?.requireIndependent === true ? " " + councilRosterStamp(reviewers) : "";
  recordPassed(root, "ui-council", `jig ui council: ${key.pairs.length} pairs, ${reviewers.length} reviewers, no axis worse (after/before: ${votes})${roster}`, ctx.io);
  return 0;
};
var STEPS = /* @__PURE__ */ new Map([
  ["pack", packStep],
  ["score", scoreStep],
  ["run", runStep],
  ["summarize", summarizeStep]
]);
var council = (args, ctx) => {
  const [step, ...rest] = args;
  const handler = step === void 0 ? void 0 : STEPS.get(step);
  if (handler === void 0) throw new UsageError3(COUNCIL_USAGE);
  return handler(rest, ctx);
};

// src/ui/scope.ts
import { parseArgs as parseArgs19 } from "node:util";
var SCOPE_USAGE = `usage: ${SCOPE_HINT}`;
var isScope = (value) => UI_SCOPES.some((scope2) => scope2 === value);
var scope = (args, ctx) => {
  const { positionals } = parseArgs19({ args, allowPositionals: true, strict: true, options: {} });
  const [value, ...rest] = positionals;
  const why = rest.join(" ").trim();
  if (!isScope(value) || why === "") throw new UsageError3(SCOPE_USAGE);
  return recordPassed(projectRootOf(ctx.cwd), "ui-scope", scopeMessage(value, why), ctx.io) ? 0 : 1;
};

// src/ui/ui.ts
var MATRIX_USAGE = "usage: jig ui matrix [--locales one|all] [--json]";
var isLocaleCheck = (value) => value === void 0 || value === "one" || value === "all";
var matrix = (args, ctx) => {
  const { values, positionals } = parseArgs20({ args, allowPositionals: true, strict: true, options: { json: { type: "boolean" }, locales: { type: "string" } } });
  if (positionals.length > 0 || !isLocaleCheck(values.locales)) throw new UsageError3(MATRIX_USAGE);
  const result = buildMatrix(requireUi(projectRootOf(ctx.cwd)), values.locales);
  ctx.io.out(values.json === true ? `${JSON.stringify(result, null, 2)}
` : `${formatMatrix(result).join("\n")}
`);
  return 0;
};
var REUSE_USAGE = "usage: jig ui reuse [--base <ref>] [--json]";
var reuse2 = (args, ctx) => {
  const { values, positionals } = parseArgs20({ args, allowPositionals: true, strict: true, options: { json: { type: "boolean" }, base: { type: "string" } } });
  if (positionals.length > 0) throw new UsageError3(REUSE_USAGE);
  const root = projectRootOf(ctx.cwd);
  requireReferences(root);
  const components = requireUi(root).components;
  if (components === void 0 || Object.keys(components.map).length === 0) {
    throw new Error("ui.components.map is empty: name the raw elements and the component to use for each (docs/configuration.md#ui-profile)");
  }
  const result = checkReuse(root, components, values.base);
  ctx.io.out(values.json === true ? `${JSON.stringify(result, null, 2)}
` : `${formatReuse(result).join("\n")}
`);
  if (result.findings.length > 0) return EXIT_FINDINGS2;
  recordPassed(root, "ui-reuse", `jig ui reuse: no raw elements on changed lines (${result.files} files read)`, ctx.io);
  return 0;
};
var SUBCOMMANDS2 = /* @__PURE__ */ new Map([
  ["matrix", matrix],
  ["reuse", reuse2],
  ["mockup", mockup],
  ["scope", scope],
  ["reference", reference],
  ["council", council]
]);
var ASYNC_SUBCOMMANDS = /* @__PURE__ */ new Map([["prove", prove]]);
var reportUsage = (error, ctx) => {
  if (!isUsageError2(error)) throw error;
  ctx.io.err(`jig: ${error.message}
`);
  return EXIT_USAGE5;
};
var ui = (args, ctx) => {
  const [name, ...rest] = args;
  const subcommand = name === void 0 ? void 0 : SUBCOMMANDS2.get(name);
  if (subcommand === void 0) {
    ctx.io.err(`jig: usage: jig ui ${[...SUBCOMMANDS2.keys(), ...ASYNC_SUBCOMMANDS.keys()].join("|")} ...
`);
    return EXIT_USAGE5;
  }
  try {
    return subcommand(rest, ctx);
  } catch (error) {
    return reportUsage(error, ctx);
  }
};
var uiAsync = async (args, ctx) => {
  const [name, ...rest] = args;
  const subcommand = name === void 0 ? void 0 : ASYNC_SUBCOMMANDS.get(name);
  if (subcommand === void 0) return ui(args, ctx);
  try {
    return await subcommand(rest, ctx);
  } catch (error) {
    return reportUsage(error, ctx);
  }
};
var runUi = (args) => uiAsync(args, { cwd: process.cwd(), io: { out: (text6) => process.stdout.write(text6), err: (text6) => process.stderr.write(text6) } });

// src/ui/task-report.ts
import { existsSync as existsSync46 } from "node:fs";
import { join as join68 } from "node:path";
import { parseArgs as parseArgs21 } from "node:util";
function runReport(args) {
  const { values } = parseArgs21({ args, options: { lang: { type: "string", default: "en" } } });
  if (values.lang !== "en" && values.lang !== "ru") throw new UsageError3("usage: jig report [--lang en|ru]");
  const root = projectRootOf(process.cwd());
  const dir2 = uiBranchDir(root);
  if (existsSync46(join68(dir2, "result.json"))) throw new UsageError3("UI evidence exists: regenerate the acceptance page with jig ui prove --collect and the original proof options");
  const report = readReport(dir2, values.lang);
  if (!report.acceptance.summary) throw new UsageError3("write acceptance.summary in " + join68(dir2, "report.json"));
  if (report.acceptance.examples.length || report.acceptance.wording.some((row) => row.shot)) {
    throw new UsageError3("use jig ui prove to bind screenshots to their verified states");
  }
  writeAcceptancePage(dir2, {
    taskOnly: true,
    branch: gitCurrentBranch(root) ?? "",
    tree: "",
    generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    combos: [],
    skipped: [],
    notes: [],
    manual: []
  }, void 0, report);
  process.stdout.write(join68(dir2, EVIDENCE_PAGE) + "\n");
  return 0;
}

// src/worktree/worktree.ts
import { existsSync as existsSync47 } from "node:fs";
import { basename as basename12, resolve as resolve32 } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs as parseArgs22 } from "node:util";

// src/worktree/sweep.ts
import { spawnSync as spawnSync12 } from "node:child_process";
import { basename as basename11, resolve as resolve31 } from "node:path";
var KEPT_BUCKETS = /* @__PURE__ */ new Set(["hold-current", "hold-locked", "hold-wip"]);
var RECENT_MS = 24 * 60 * 60 * 1e3;
var MS_PER_SECOND = 1e3;
var SLOT_ITEM = /^s?(\d+)$/;
var runJson = (bin, args, cwd) => {
  const result = spawnSync12(bin, args, { cwd, encoding: "utf8", windowsHide: true });
  if (result.status !== 0) return void 0;
  try {
    return JSON.parse(result.stdout);
  } catch {
    return void 0;
  }
};
var branchNames = (value, field) => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => typeof item[field] === "string" ? [item[field]] : []);
};
var openMrBranches = (cwd) => {
  const remote = git(["remote", "get-url", "origin"], cwd).stdout;
  const isGithub = (loadConfig(cwd).reviewCycle?.forge ?? detectForge(remote)) === "github";
  const tool = isGithub ? findInPath("gh") : findInPath("glab");
  if (tool === void 0) return /* @__PURE__ */ new Set();
  const branches2 = isGithub ? branchNames(runJson(tool, ["pr", "list", "--state", "open", "--limit", "200", "--json", "headRefName"], cwd), "headRefName") : branchNames(runJson(tool, ["mr", "list", "--per-page", "100", "--output", "json"], cwd), "source_branch");
  return new Set(branches2);
};
var isRecent = (path2, now) => {
  const result = git(["log", "-1", "--format=%ct"], path2);
  const committedAt = Number(result.stdout.trim()) * MS_PER_SECOND;
  return result.ok && now - committedAt < RECENT_MS;
};
var bucketOf = (worktree, scope2) => {
  if (worktree.isPrunable) return "prunable";
  if (scope2.current !== void 0 && samePath(worktree.path, scope2.current)) return "hold-current";
  if (worktree.isLocked) return "hold-locked";
  const status = git(["status", "--porcelain=v1"], worktree.path);
  if (!status.ok || status.stdout.trim() !== "") return "hold-wip";
  if (worktree.branch !== void 0 && scope2.openBranches.has(worktree.branch)) return "hold-open-mr";
  return isRecent(worktree.path, scope2.now) ? "recent" : "safe";
};
var auditWorktrees = (worktrees, scope2) => worktrees.filter((worktree) => !samePath(worktree.path, scope2.mainRoot)).map((worktree) => ({
  bucket: bucketOf(worktree, scope2),
  slot: slotNumber(basename11(worktree.path), scope2.repo) ?? null,
  path: toSlash(worktree.path),
  branch: worktree.branch ?? null
}));
var currentWorktree = (cwd) => gitToplevel(cwd);
var matchItems = (rows2, items, cwd) => {
  const matched = [];
  const unknown = [];
  for (const item of items) {
    const slot = SLOT_ITEM.exec(item)?.[1];
    const row = rows2.find(
      (candidate) => slot === void 0 ? samePath(candidate.path, resolve31(cwd, item)) : candidate.slot === Number(slot)
    );
    if (row === void 0) {
      unknown.push(item);
    } else if (!matched.includes(row)) {
      matched.push(row);
    }
  }
  return { rows: matched, unknown };
};
var removeWorktree = (row, mainRoot) => {
  if (row.bucket !== "prunable") {
    const { error, leftover } = removeLinkedWorktree(row.path, mainRoot);
    return { error, leftover };
  }
  const result = git(["worktree", "prune"], mainRoot);
  return { error: result.ok ? void 0 : result.stderr.trim(), leftover: void 0 };
};
var formatRow2 = (row) => `${row.bucket}  ${row.path}  ${row.branch ?? "(detached)"}${row.slot === null ? "" : `  slot ${row.slot}`}`;

// src/worktree/worktree.ts
var fail5 = (message, code) => {
  process.stderr.write(`jig: ${message}
`);
  return code;
};
var print3 = (text6) => {
  process.stdout.write(`${text6}
`);
};
var mainCheckout = (cwd) => {
  const main = listWorktrees(cwd)[0]?.path;
  if (main === void 0) throw new Error(`no git worktrees found from ${toSlash(cwd)}`);
  return main;
};
var checkoutTarget = (positionals, usage2) => {
  const [target] = positionals;
  if (positionals.length !== 1 || target === void 0) return fail5(`usage: ${usage2}`, 2);
  const dir2 = resolve32(target);
  if (!existsSync47(dir2)) return fail5(`no such dir ${toSlash(dir2)}`, 1);
  const toplevel = gitToplevel(dir2);
  if (toplevel === void 0 || !samePath(toplevel, dir2)) return fail5(`${toSlash(dir2)} is not the root of a git worktree`, 1);
  const main = mainCheckout(dir2);
  const config = loadConfig(main);
  if (config.error !== void 0) return fail5(`.jig/config.jsonc: ${config.error}`, 1);
  return { dir: dir2, main, config };
};
var worktreeSeed = (args) => {
  const { positionals } = parseArgs22({ args, options: {}, allowPositionals: true, strict: true });
  const target = checkoutTarget(positionals, "worktree seed <dir>");
  if (typeof target === "number") return target;
  if (samePath(target.main, target.dir)) return fail5(`${toSlash(target.dir)} is the main checkout, seed fills another worktree from it`, 1);
  const items = seedWorktree(target.main, target.dir, target.config.worktree);
  for (const line of formatSeed(items)) {
    print3(line);
  }
  return items.some((item) => item.action === "failed") ? 1 : 0;
};
var DEPS_USAGE = "worktree deps <dir> [--save [--force] | --refresh] | worktree deps --prune [--dry-run]";
var worktreeDeps = (args) => {
  const { values, positionals } = parseArgs22({
    args,
    options: { save: { type: "boolean" }, force: { type: "boolean" }, refresh: { type: "boolean" }, prune: { type: "boolean" }, "dry-run": { type: "boolean" } },
    allowPositionals: true,
    strict: true
  });
  const isSave = values.save === true;
  const refresh = values.refresh === true;
  if (values.prune === true) {
    if (positionals.length > 0 || isSave || refresh || values.force === true) return fail5(`usage: ${DEPS_USAGE}`, 2);
    const pruned = prunePool(mainCheckout(process.cwd()), values["dry-run"] === true);
    formatPrune(pruned).forEach((line) => print3(line));
    return pruned.kind === "failed" ? 1 : 0;
  }
  if (values["dry-run"] === true || values.force === true && !isSave || refresh && isSave) return fail5(`usage: ${DEPS_USAGE}`, 2);
  const target = checkoutTarget(positionals, DEPS_USAGE);
  if (typeof target === "number") return target;
  const { dir: dir2, main, config } = target;
  const install = config.slots?.install;
  const outcome = isSave ? saveDeps(dir2, { main, install, force: values.force }) : provideDeps(dir2, { main, install, after: config.worktree?.depsPool?.after, refresh });
  formatDeps(outcome).forEach((line) => print3(line));
  return outcome.kind === "failed" ? 1 : 0;
};
var worktreeRemove = (args) => {
  const { positionals } = parseArgs22({ args, options: {}, allowPositionals: true, strict: true });
  const [target] = positionals;
  if (positionals.length !== 1 || target === void 0) return fail5("usage: worktree remove <dir>", 2);
  const dir2 = resolve32(target);
  const worktrees = listWorktrees(existsSync47(dir2) ? dir2 : process.cwd());
  const main = worktrees[0]?.path;
  if (main === void 0) return fail5(`no git worktrees found from ${toSlash(dir2)}`, 1);
  if (samePath(main, dir2)) return fail5(`${toSlash(dir2)} is the main checkout, remove takes a linked worktree`, 1);
  if (!worktrees.some((worktree) => samePath(worktree.path, dir2))) return fail5(`${toSlash(dir2)} is not a worktree of ${toSlash(main)}`, 1);
  const removal = removeLinkedWorktree(dir2, main);
  if (removal.error !== void 0) return fail5(`could not remove ${toSlash(dir2)}: ${removal.error}`, 1);
  print3(`removed ${toSlash(dir2)} (${removal.unlinked} links unlinked first)`);
  if (removal.leftover !== void 0) process.stderr.write(`jig: warning: ${removal.leftover}
`);
  return 0;
};
var terminalConfirm = () => {
  if (process.stdin.isTTY !== true) return void 0;
  return async (question) => {
    const prompt2 = createInterface({ input: process.stdin, output: process.stderr });
    try {
      return /^y(es)?$/i.test((await prompt2.question(`${question} [y/N] `)).trim());
    } finally {
      prompt2.close();
    }
  };
};
var removeRows = (rows2, mainRoot) => {
  let code = 0;
  for (const row of rows2) {
    if (KEPT_BUCKETS.has(row.bucket)) {
      code = fail5(`kept ${row.path}: ${row.bucket}`, 1);
      continue;
    }
    const { error, leftover } = removeWorktree(row, mainRoot);
    if (error === void 0) {
      print3(`removed ${row.path}`);
      if (leftover !== void 0) process.stderr.write(`jig: warning: ${leftover}
`);
    } else {
      code = fail5(`git could not remove ${row.path}: ${error}`, 1);
    }
  }
  return code;
};
var worktreeSweep = async (args, confirm = terminalConfirm()) => {
  const { values } = parseArgs22({
    args,
    options: { json: { type: "boolean" }, ask: { type: "boolean" }, yes: { type: "string", multiple: true } },
    strict: true
  });
  const projectRoot = resolveProjectRoot(process.cwd());
  const worktrees = listWorktrees(projectRoot);
  const mainRoot = worktrees[0]?.path ?? projectRoot;
  const rows2 = auditWorktrees(worktrees, {
    mainRoot,
    repo: basename12(mainRoot),
    current: currentWorktree(process.cwd()),
    openBranches: openMrBranches(projectRoot),
    now: Date.now()
  });
  if (values.json === true) {
    print3(JSON.stringify(rows2, null, 2));
  } else {
    rows2.forEach((row) => print3(formatRow2(row)));
  }
  const named = matchItems(rows2, values.yes ?? [], process.cwd());
  if (named.unknown.length > 0) return fail5(`not a worktree of this repo: ${named.unknown.join(", ")}`, 1);
  if (values.ask === true) {
    if (confirm === void 0) return fail5("--ask needs an interactive terminal; ask the user, then pass --yes <path|slot> per item", 1);
    for (const row of rows2.filter((candidate) => !KEPT_BUCKETS.has(candidate.bucket) && !named.rows.includes(candidate))) {
      if (await confirm(`remove ${row.bucket} ${row.path}?`)) {
        named.rows.push(row);
      }
    }
  }
  return removeRows(named.rows, mainRoot);
};
var subcommands3 = /* @__PURE__ */ new Map([
  ["seed", worktreeSeed],
  ["deps", worktreeDeps],
  ["remove", worktreeRemove],
  ["sweep", (args) => worktreeSweep(args)]
]);
var runWorktree = (args) => {
  const [name, ...rest] = args;
  const subcommand = name === void 0 ? void 0 : subcommands3.get(name);
  if (subcommand === void 0) return fail5(`usage: worktree <${[...subcommands3.keys()].join("|")}>`, 2);
  return subcommand(rest);
};

// src/cli/main.ts
var EXIT_FAILURE2 = 2;
var MIN_NODE_MAJOR2 = 20;
var runVersion = () => {
  process.stdout.write(`jig ${version}
`);
  return 0;
};
var commands = /* @__PURE__ */ new Map([
  ["hook", runHook],
  ["hooks", runHooks],
  ["check", runCheck],
  ["build", runBuild],
  ["context", runContext],
  ["slot", runSlot],
  ["worktree", runWorktree],
  ["task-status", runTaskStatus],
  ["policy", runPolicy],
  ["architecture", runArchitecture],
  ["blueprint", runBlueprint],
  ["score", runScore],
  ["rules", runRules],
  ["correct", runCorrect],
  ["loop", runLoop],
  ["init", runInit],
  ["doctor", runDoctor],
  ["tiers", runTiers],
  ["review", runReview],
  ["review-plan", runReviewPlan],
  ["test-reason", runTestReason],
  ["review-handoff", runReviewHandoff],
  ["review-cycle", runReviewCycle],
  ["mr", (args) => runMr(args)],
  ["pre-mr", runPreMr],
  ["skip-verify", runSkipVerify],
  ["ui", runUi],
  ["report", runReport],
  ["version", runVersion]
]);
var fail6 = (message) => {
  process.stderr.write(`jig: ${message}
`);
  return EXIT_FAILURE2;
};
var run2 = async (argv) => {
  const nodeVersion = process.versions.node;
  const nodeMajor = Number(nodeVersion.split(".")[0]);
  if (nodeMajor < MIN_NODE_MAJOR2) {
    return fail6(`Node >= ${MIN_NODE_MAJOR2} required, found ${nodeVersion}`);
  }
  const [name, ...args] = argv;
  if (name === void 0) {
    return fail6(`missing command, expected one of: ${[...commands.keys()].join(", ")}`);
  }
  const command = commands.get(name);
  if (command === void 0) {
    return fail6(`unknown command ${name}`);
  }
  try {
    return await command(args);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return fail6(message);
  }
};
process.exitCode = await run2(process.argv.slice(2));
