export interface TtsSettings {
  voice?: string
  rate?: string
  pitch?: string
  volume?: string
  tts?: string
  proxy?: string | boolean
  settingsFile?: string
}

export interface TtsStep {
  rate?: string
  pitch?: string
  volume?: string
}

export interface ExecResult {
  status: number | null
  stdout?: string
  stderr?: string
  error?: Error
}

export type ExecFn = (bin: string, args: string[], options?: Record<string, unknown>) => ExecResult

export interface ProxyRuntime {
  env?: Record<string, string | undefined>
  platform?: NodeJS.Platform
  exec?: ExecFn
}

export interface SynthesizeRuntime extends ProxyRuntime {
  edgeTtsCmd?: string[]
  retryPausesSec?: number[]
  sleep?: (ms: number) => Promise<void>
}

export declare const PROJECT_SETTINGS_FILE: string
export declare function loadProjectSettings(from?: string): TtsSettings
export declare function edgeTtsCommand(): string[] | undefined
export declare function resolveEdgeTtsProxy(settings?: TtsSettings, runtime?: ProxyRuntime): string | undefined
export declare function voiceKey(text: string, settings: TtsSettings, step?: TtsStep): string
export declare function synthesize(text: string, outBase: string, settings: TtsSettings, step?: TtsStep, runtime?: SynthesizeRuntime): Promise<string>
export declare function audioFiles(outBase: string): string[]
export declare function splitCommand(command: string): string[]
