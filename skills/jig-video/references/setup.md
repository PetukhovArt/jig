# Project settings: `.jig/video.json`

The project's video choices, made once and tested, so later runs ask nothing. `fv.mjs` reads the first `.jig/video.json` from the app checkout up to the filesystem root; a key in `scenario.json` overrides it for that video. Commit the file: every teammate gets the same voice and handover.

```json
{
  "voice": "en-US-AndrewNeural",
  "rate": "+5%",
  "tts": "edge-tts --voice en-US-AndrewNeural --text {text} --write-media {out}.mp3",
  "subtitles": { "position": "top" },
  "attach": { "to": "github" }
}
```

| Key | Value |
|---|---|
| `voice`, `rate`, `pitch`, `volume` | Edge TTS settings, used when `tts` is not set (`edge-tts --list-voices`). |
| `proxy` | Optional Edge TTS proxy URL (e.g. `http://127.0.0.1:8080`), or `false` to disable proxy auto-detection. When omitted, resolves from `HTTPS_PROXY`/`HTTP_PROXY`/`ALL_PROXY` (honoring `NO_PROXY` for `speech.platform.bing.com`), falling back to the OS system proxy on Windows and macOS. |
| `tts` | Any speech command, run without a shell. `{out}` is the output path without extension: the command writes `{out}.<mp3, wav, ogg, m4a, ...>`. `{text}` is the line; without `{text}` the line arrives on stdin. Quote with `"` or `'`. |
| `subtitles` | As in `scenario.json`. |
| `attach.to` | `github` (`gh pr comment --attach`), `gitlab` (the uploads API with the `glab` token or `GITLAB_TOKEN`, then a note on the MR), `local` (copy to `attach.dir`). Default: from the `origin` remote. |
| `attach.dir` | The folder for `local`, relative to the app checkout. |

A secret (an API key for a paid voice) never goes in the file: the `tts` command reads it from an environment variable the user sets.

## Setup

Run it when the app checkout has no `.jig/video.json`, or the user asks to change a choice. Ask in one message, each question with the recommended answer first:

1. **Voice engine**: Edge TTS (online, free, no key; recommended), the OS voice (macOS `say -o {out}.aiff {text}`, Linux `espeak-ng -w {out}.wav {text}`), or a paid service through its CLI with the key in an environment variable.
2. **Voice and language**: for Edge TTS, a voice for the narration language and a `rate`.
3. **Handover**: post on the MR or PR (from the `origin` remote), copy to a folder (`local`), or hand over the path only (no `attach`).

Then test each choice: `fv.mjs say "<one sentence in the narration language>" <tmp>/sample` and give the user the file to hear; `fv.mjs attach <dir> --to <MR/PR> --dry-run` on any video prints what would be posted. Write `.jig/video.json` with the values as tested and tell the user to commit it.
