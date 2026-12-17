# Tiers

Use `node "<root>/bin/jig.mjs" tiers --effort medium` with the role's actual effort (low, medium or high). Add `--review` for every review role. Use the first available model and pass effort explicitly. Report unsupported settings.

- max (fable) requires an explicit request outside reviews.
- pro (opus) covers complex reasoning and investigation.
- balanced (sonnet) covers scoped work requiring judgment.
- fast (haiku) covers mechanical tasks.

The host comes from `--agent`, JIG_AGENT or environment detection. Codex and Antigravity use their model lists, Claude uses native aliases. An unavailable CLI falls back to the bundled catalog. A missing tier requires an explicit compatible host choice. Never silently upgrade to Max. OpenCode uses jig-pro, jig-balanced and jig-fast during review.

The user file `~/.jig/config.jsonc` pins ordered model IDs per host under tiers. Older deep and standard keys map to pro and balanced. The review plan chooses the second model from the verify list, then Balanced for Pro verification.
