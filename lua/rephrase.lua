-- Rex plugin for rephrase
-- Detects terminal coding agent input (claude, codex, agy, pi, opencode)
-- and rewrites it into a structured prompt, replacing the draft in place.

local ROOT = "/Volumes/indrazm-ext/personal/promptimprove"
local BIN = ROOT .. "/dist/rephrase"
-- NOTE: Rex init.lua requires a non-modifier key in rex.bind (bare Option/Alt
-- double-tap is not supported by Rex's keymap parser). For true double-Option
-- (⌥⌥) on macOS, trigger `<ROOT>/dist/rephrase run` from Karabiner/Hammerspoon.
local KEYBIND = "alt+space"

local function shell_quote(s)
  return "'" .. tostring(s):gsub("'", "'\\''") .. "'"
end

local function run_async(mode, block_id)
  local args = "run --mode " .. shell_quote(mode)
  if block_id and block_id ~= "" then
    args = args .. " --block " .. shell_quote(block_id)
  end

  local script = string.format(
    "if [ -x %s ]; then nohup %s %s >>/tmp/rephrase.log 2>&1 </dev/null & else nohup bun run %s %s >>/tmp/rephrase.log 2>&1 </dev/null & fi",
    shell_quote(BIN),
    shell_quote(BIN),
    args,
    shell_quote(ROOT .. "/src/cli.ts"),
    args
  )

  -- Use Rex's sandbox-approved rex.exec API (os.execute is disabled in Rex).
  rex.exec({ "/bin/sh", "-c", script })
end

rex.action({
  name = "rephrase_rewrite",
  title = "Rephrase & Replace Agent Prompt",
  description = "Detect active agent input, rephrase it into a structured prompt, and replace the draft in place",
  category = "AI Agents",
  run = function(ctx)
    local block_id = ctx and ctx.block_id or ""
    run_async("balanced", block_id)
  end,
})

rex.action({
  name = "rephrase_pick_mode",
  title = "Rephrase & Replace Agent Prompt (Choose Mode)",
  description = "Pick a rewrite mode, then rephrase and replace the draft in place",
  category = "AI Agents",
  run = function(ctx)
    local block_id = ctx and ctx.block_id or ""
    local choice = rex.ui.pick({
      title = "Rephrase — Mode",
      placeholder = "Choose rewrite style...",
      items = {
        { id = "balanced", title = "Balanced", subtitle = "Clear, compact structured prompt (default)" },
        { id = "concise", title = "Concise", subtitle = "Tight bullet points, minimal tokens" },
        { id = "thorough", title = "Thorough", subtitle = "Includes edge cases and verification" },
        { id = "debug", title = "Debug", subtitle = "Root-cause debugging frame" },
        { id = "plan", title = "Plan", subtitle = "Step-by-step plan before editing" },
      },
    })
    if not choice then
      return
    end
    run_async(choice.id, block_id)
  end,
})

rex.bind(KEYBIND, "rephrase_rewrite")
