# rephrase

Rex plugin + Bun TypeScript CLI that detects terminal coding agent input and rewrites it into a structured prompt.

Powered by **`@anvia/core`**, **`@anvia/anthropic`**, and **`@anvia/openai`**.

## Features

- **Agent adapters:** `claude`, `codex`, `agy`, `pi`, `opencode`, plus `generic` fallback
- **Token preservation:** keeps `@mentions`, `[Image #1]` / `[Pasted ...]` chips, and leading `/commands` verbatim
- **Project context:** automatically loads `AGENTS.md` and `README.md` from the nearest repo root
- **Inline loading indicator:** shows `⏳ Improving...` in the composer while running (restores original draft on error)
- **Configurable LLM backend:** defaults to **Anthropic `claude-haiku-4-5`**, effort **`low`**, mode **`balanced`**

## Quick Start

```bash
bun install
bun run build
./dist/rephrase setup
```

Then activate in Rex:

```bash
rex config check && rex config reload
```

Default keybind in Rex: **`Option + Space`** (`alt+space`).
For double-tap Option (`⌥⌥`) on macOS via Karabiner-Elements or Hammerspoon, trigger:

```bash
/Volumes/indrazm-ext/personal/promptimprove/dist/rephrase run
```

Logs are written to `/tmp/rephrase.log`.

## CLI Commands

```bash
rephrase                     # runs interactive setup wizard in a TTY
rephrase setup               # runs interactive setup wizard
rephrase install             # registers plugin in ~/.config/rex/init.lua
rephrase run                 # detect, improve, and replace draft in place
rephrase tap --window-ms 400 # double-tap gate that triggers 'run'
rephrase inspect             # inspects focused Rex pane & extracts draft
rephrase improve --mode plan # extracts and rewrites draft prompt
rephrase rewrite             # rewrites draft or JSON from stdin
rephrase inject --text "..." # safely replaces prompt in focused Rex pane
rephrase adapters            # lists supported adapters
rephrase config [init]       # shows resolved config or writes defaults
```

## Build & Test

```bash
bun test
bun run typecheck
bun run build
```
