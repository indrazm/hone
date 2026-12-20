-- Rex plugin for rephrase
-- Detects terminal coding agent input (claude, codex, agy, pi, opencode)
-- and rewrites it into a structured prompt, replacing the draft in place.

local HOME = os.getenv("HOME") or ""
local LOCAL_BIN = HOME ~= "" and (HOME .. "/.local/bin/rephrase") or ""
local DEV_ROOT = os.getenv("REPHRASE_DEV_ROOT") or ""
local DEV_BIN = DEV_ROOT ~= "" and (DEV_ROOT .. "/dist/rephrase") or ""
local DEV_CLI = DEV_ROOT ~= "" and (DEV_ROOT .. "/src/cli.ts") or ""
-- NOTE: Rex init.lua requires a non-modifier key in rex.bind (bare Option/Alt
-- double-tap is not supported by Rex's keymap parser). For true double-Option
-- (⌥⌥) on macOS, set "keybind": "none" in config.json and trigger `rephrase run`
-- from Karabiner/Hammerspoon.
local function read_config_keybind()
  local override = os.getenv("REPHRASE_CONFIG") or os.getenv("PROMPTIMPROVE_CONFIG")
  local xdg = os.getenv("XDG_CONFIG_HOME")
  local base = (xdg and xdg ~= "") and xdg or (HOME ~= "" and (HOME .. "/.config") or "")
  local config_path = (override and override ~= "") and override or (base ~= "" and (base .. "/rephrase/config.json") or "")

  if config_path == "" or not io or not io.open then
    return nil
  end

  local ok, file = pcall(io.open, config_path, "r")
  if not ok or not file then
    return nil
  end

  local content = file:read("*a")
  file:close()

  if not content then
    return nil
  end

  local match = content:match('"keybind"%s*:%s*"([^"]*)"')
  return match
end

local function resolve_keybind()
  local env_key = os.getenv("REPHRASE_KEYBIND")
  if env_key ~= nil and env_key ~= "" then
    return env_key
  end

  local cfg_key = read_config_keybind()
  if cfg_key ~= nil then
    return cfg_key
  end

  return "alt+space"
end

local KEYBIND = resolve_keybind()

local function shell_quote(s)
  return "'" .. tostring(s):gsub("'", "'\\''") .. "'"
end

local function run_async(mode, block_id)
  local args = "run --mode " .. shell_quote(mode)
  if block_id and block_id ~= "" then
    args = args .. " --block " .. shell_quote(block_id)
  end

  local script = string.format(
    "if command -v rephrase >/dev/null 2>&1; then nohup rephrase %s >>/tmp/rephrase.log 2>&1 </dev/null & elif [ -n %s ] && [ -x %s ]; then nohup %s %s >>/tmp/rephrase.log 2>&1 </dev/null & elif [ -n %s ] && [ -x %s ]; then nohup %s %s >>/tmp/rephrase.log 2>&1 </dev/null & elif [ -n %s ] && [ -f %s ]; then nohup bun run %s %s >>/tmp/rephrase.log 2>&1 </dev/null & else echo 'rephrase binary not found' >>/tmp/rephrase.log; fi",
    args,
    shell_quote(LOCAL_BIN),
    shell_quote(LOCAL_BIN),
    shell_quote(LOCAL_BIN),
    args,
    shell_quote(DEV_BIN),
    shell_quote(DEV_BIN),
    shell_quote(DEV_BIN),
    args,
    shell_quote(DEV_CLI),
    shell_quote(DEV_CLI),
    shell_quote(DEV_CLI),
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

if KEYBIND ~= "" and KEYBIND:lower() ~= "none" then
  rex.bind(KEYBIND, "rephrase_rewrite")
end
