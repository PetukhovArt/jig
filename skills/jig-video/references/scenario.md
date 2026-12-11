# scenario.json

```json
{
  "title": "Report tab in its own window",
  "subtitle": "Merge request 123",
  "setup": [
    "Reset the demo data: git checkout <start commit> -- data/demo.json",
    "Place the Main window on the left of the screen: fv.mjs window place --left Main"
  ],
  "cases": [
    {
      "id": "report-window",
      "setup": ["Click the tab Report in the window Main"],
      "steps": [
        {
          "id": "open-report",
          "say": "A report tab now opens in its own window from the tab menu.",
          "do": [
            "Right-click the tab Report in the window Main",
            "Click the menu item Open in separate window",
            "Wait until the window Report shows the button with the title Fit to window",
            "Place the window Report on the right: fv.mjs window place --right Report --wait 5"
          ]
        }
      ]
    }
  ]
}
```

- `cases` run in order, each recorded as its own clip. Step ids are unique across all cases (`audio/<id>.<ext>` is per step).
- **Start state.** Before every case you bring the app to the scenario's `setup`, then the case's own `setup` (optional). `setup` works from any state the last run left: close windows, reset the demo data, hide the sidebars, set zoom, lay the windows out. A case's `setup` adds what this use case needs. So any case can be recorded alone and two runs in a row pass without cleanup. `teardown` (optional) runs after each case's capture stops, for data that is not disposable.
- `setup`, `teardown` and `do` are lists of actions in words, one per item: what the user does, naming the element as the user sees it (test id, label, title or visible text, and its window when the app has several). You carry them out with your app control tool (`skills/jig/SKILL.md`, App control); the scripts read only `id`, `say` and `delay` of steps. Never an action the user could not take: no script calls or injected events as the demo's action. An item may name a command every teammate's OS has (`git checkout ...`, `fv.mjs window place ...`), never a shell script. A step whose Proof is that nothing happens needs a visible attempt, or the frame shows nothing.
- **The cursor is mandatory**: every click in the video shows a dot. The capture draws no real cursor by default, and a tool that sends input to the page moves none. Before the first action of a window, give the page the dot with `scripts/cursor-dot.js` through the tool's script-running capability (a page overlay is not app state), then call `__fvCursor.toElement(element)` or `__fvCursor.to(x, y)` before each click or drag start; the dot follows mouse events during a drag. A tool that moves the real mouse (computer use) needs no dot: record with `--cursor`. With neither, tell the user the video will show no cursor. A video without the cursor cannot be fixed after recording.
- **Pace**: a control tool acts at machine speed. Give a visible action room: one action per item, a pause of 0.8 to 1.5 s after an action whose result the viewer must notice. The opposite failure is a long still frame: a step lasts until its slowest wait (a backend event, a reconnect). Do such waits in `setup` when the video does not need them, and after `assemble` run `node "${CLAUDE_PLUGIN_ROOT}/skills/jig-video/scripts/speed-gaps.mjs" <dir> [factor=3]`: it speeds up every stretch with no narration, keeps spoken parts at 1x and writes `video-fast.mp4` without re-recording.
- **Timing while recording.** `fv.mjs mark <dir> <stepId>` waits until the previous step's `delay` + narration + 0.6 s have passed, stamps this step and prints its sentence. Do the step's actions right after it, the action the sentence describes first. `fv.mjs stop <dir>` waits out the last step plus a 1 s tail.

## Windows

- `fv.mjs window place --left "<title>" --right "<title>" --split-x "<px>" --wait "<s>"` (each flag optional): places windows left and right of `--split-x` on the primary work area (default: half of it); fails when a title matches no window within `--wait`. A new window shows up where the OS put it and jumps into place a moment later; the jump is in the video.
- `fv.mjs window pin --title "<title>" --width "<px>" --height "<px>" --secondary`: restores the window and sets its client area to that size, at the top-left of the primary screen's work area or of the other screen. The size is in physical pixels on Windows and Linux and in points on macOS (there add `--inner <innerWidth>x<innerHeight>`, read from the app, to correct for the title bar). CSS pixels equal it only at 100% scaling: check `innerWidth` after pinning.
- **Title matching.** A title matches whole and case-insensitive. `*` and `?` wildcards (`"*Demo"`) work in `place` on every OS, and in `pin` and `record --window` on macOS and Linux. On Windows `pin` and `record --window` need the exact title: they look the window up by its full title.

## Voice and subtitles

- `voice`, `rate`, `pitch`, `volume`, `proxy`, `tts`, `subtitles` default to `.jig/video.json`; a key in `scenario.json` overrides it for this video. A step may set its own `rate`, `pitch`, `volume`.
- `voice`: an Edge TTS voice for the narration language (`edge-tts --list-voices`), e.g. `en-US-GuyNeural`. `rate` such as `+10%` shortens the whole video; `pitch` (`-5Hz`) and `volume` (`+10%`) work the same way. Edge TTS takes no SSML: a pause inside a sentence comes from punctuation (a full stop pauses longer than a comma) or from splitting the sentence into two steps.
- `proxy`: optional Edge TTS proxy URL (overrides env vars and OS system proxy), or `false` to disable proxy auto-detection. Does not affect the narration cache key.
- A step's `delay` (seconds) starts its narration and subtitle that much after the step starts, for a sentence that describes an action's result rather than the action.
- `subtitles`: `false` burns none; otherwise `{ "size": 18, "color": "#ffffff", "position": "bottom", "margin": 24 }`, every key optional (these are the defaults). `size` is in ASS units, 1/288 of the frame height. `position` is `bottom`, `top` or `below`. At `bottom` and `top` each line sits on a translucent box over the capture, with `margin` from the edge: when a step's Proof is near the bottom edge (dialog buttons, a toolbar), use `top` or a larger `margin`. `below` adds a strip under the capture that holds two lines, so the subtitles never cover the UI (`margin` is ignored).
