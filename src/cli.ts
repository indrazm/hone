#!/usr/bin/env bun
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AGENT_ADAPTERS, extractDraft } from "./adapters/index.ts";
import { loadConfig, writeDefaultConfig } from "./config.ts";
import { captureHerdrSnapshot, writeHerdrText } from "./herdr.ts";
import { getModesDir, initDefaultModeFiles, listModes } from "./modes.ts";
import {
  captureSnapshot,
  injectText,
  isBracketedPasteEnabled,
  startLoadingIndicator,
} from "./rex.ts";
import { rewritePrompt } from "./rewrite.ts";
import { upgradeSelf } from "./upgrade.ts";
import { VERSION } from "./version.ts";
import { printConfigSummary, runSetupWizard } from "./wizard.ts";
import { installRexPlugin } from "../install.ts";
import type { AgentId, RewriteMode } from "./types.ts";

interface ParsedArgs {
  command: string;
  subcommand?: string;
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;

    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");

      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];

        if (next && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg === "-h") {
      flags.help = true;
    } else if (arg === "-v" || arg === "-V") {
      flags.version = true;
    } else {
      positionals.push(arg);
    }
  }

  return {
    command: positionals[0] || (process.stdin.isTTY ? "setup" : "help"),
    subcommand: positionals[1],
    flags,
  };
}

function printHelp(): void {
  console.log(`rephrase — Rex plugin & CLI to rewrite terminal agent prompts

Usage:
  rephrase                         Run interactive setup wizard (TTY)
  rephrase setup | wizard          Run interactive setup wizard
  rephrase install                 Register plugin in ~/.config/rex/init.lua
  rephrase run [flags]             Detect, improve, and immediately replace draft
  rephrase tap [flags]             Double-tap gate: runs 'run' on 2nd tap in window
  rephrase inspect [flags]         Inspect focused Rex pane & extract draft
  rephrase improve [flags]         Extract (or take --draft) and rewrite prompt
  rephrase rewrite [flags]         Rewrite draft/JSON read from stdin
  rephrase inject [flags]          Safely replace prompt in Rex pane
  rephrase adapters                List supported agent adapters
  rephrase modes [init]            List rewrite modes or seed ~/.config/rephrase/modes/*.md
  rephrase config [init]           Print resolved config or write defaults
  rephrase upgrade [--check]       Check for and install the latest release
  rephrase version                 Print current version

Flags:
  --block ID        Target Rex block ID or Herdr pane ID (defaults to focused)
  --session ID      Target Rex session ID
  --host HOST       Terminal host override (rex|herdr, auto-detected by default)
  --agent ID        Override agent adapter (claude|codex|agy|pi|opencode|generic)
  --mode MODE       Rewrite mode (balanced|concise|thorough|debug|plan)
  --draft TEXT      Explicit draft text instead of screen extraction
  --text TEXT       Text to inject (inject command)
  --submit          Press Enter after injecting (inject command)
  --no-clear        Do not send clear sequence before injecting
  --force           Overwrite existing config/mode files (config init, modes init) or force upgrade
  --check           Check for a newer release without installing (upgrade)
  --window-ms MS    Double-tap window in ms for 'tap' (default 400)
  --version, -v     Print current version
`);
}

function strFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const val = flags[key];
  return typeof val === "string" ? val : undefined;
}

async function readStdin(): Promise<string> {
  return await new Response(Bun.stdin.stream()).text();
}

function detectHost(hostFlag: string | undefined): "rex" | "herdr" {
  if (hostFlag === "herdr") return "herdr";

  if (hostFlag === "rex") return "rex";

  if (
    process.env.HC_TERMINAL_ID ||
    process.env.HERDR_APP_HOME ||
    process.env.HERDR_ENV === "1" ||
    process.env.HERDR_PANE_ID
  ) {
    return "herdr";
  }

  return "rex";
}

async function main(): Promise<void> {
  const { command, subcommand, flags } = parseArgs(process.argv.slice(2));

  if (flags.help || command === "help") {
    printHelp();
    return;
  }

  if (flags.version || command === "version") {
    console.log(VERSION);
    return;
  }

  if (command === "upgrade" || command === "update") {
    const result = await upgradeSelf({
      checkOnly: Boolean(flags.check),
      force: Boolean(flags.force),
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "setup" || command === "wizard") {
    await runSetupWizard();
    return;
  }

  if (command === "install") {
    const result = installRexPlugin();
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "adapters") {
    console.log(
      JSON.stringify(
        AGENT_ADAPTERS.map((a) => ({ id: a.id, displayName: a.displayName })),
        null,
        2,
      ),
    );
    return;
  }

  if (command === "modes") {
    if (subcommand === "init") {
      const result = initDefaultModeFiles({ force: Boolean(flags.force) });
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    console.log(JSON.stringify({ dir: getModesDir(), modes: listModes() }, null, 2));
    return;
  }

  if (command === "config") {
    if (subcommand === "init") {
      const result = writeDefaultConfig(Boolean(flags.force));
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    printConfigSummary(loadConfig());
    return;
  }

  const blockId = strFlag(flags, "block");
  const sessionId = strFlag(flags, "session");
  const hostFlag = strFlag(flags, "host");
  const host = detectHost(hostFlag);
  const agentFlag = strFlag(flags, "agent") as AgentId | undefined;
  const modeFlag = strFlag(flags, "mode") as RewriteMode | undefined;

  if (command === "tap") {
    const windowMs = Number(strFlag(flags, "window-ms") || "400");
    const stateDir = join(tmpdir(), "rephrase");
    const stateFile = join(
      stateDir,
      `tap-${(blockId || "focused").replace(/[^a-zA-Z0-9_-]/g, "_")}.json`,
    );
    mkdirSync(stateDir, { recursive: true });

    const now = Date.now();
    let lastTap = 0;

    if (existsSync(stateFile)) {
      try {
        const parsed = JSON.parse(readFileSync(stateFile, "utf8")) as { lastTap?: number };

        if (typeof parsed.lastTap === "number") lastTap = parsed.lastTap;
      } catch {
        lastTap = 0;
      }
    }

    if (now - lastTap <= windowMs) {
      writeFileSync(stateFile, JSON.stringify({ lastTap: 0 }), "utf8");
      const runArgs = [process.execPath];
      const entry = process.argv[1];

      if (entry && entry.endsWith(".ts")) runArgs.push("run", entry);

      runArgs.push("run");

      if (blockId) runArgs.push("--block", blockId);

      if (sessionId) runArgs.push("--session", sessionId);

      if (agentFlag) runArgs.push("--agent", agentFlag);

      if (modeFlag) runArgs.push("--mode", modeFlag);

      if (flags.submit) runArgs.push("--submit");

      const child = Bun.spawn(runArgs, {
        stdin: "ignore",
        stdout: "ignore",
        stderr: "ignore",
        detached: true,
      });
      child.unref();
      console.log(JSON.stringify({ triggered: true, deltaMs: now - lastTap }));
      return;
    }

    writeFileSync(stateFile, JSON.stringify({ lastTap: now }), "utf8");
    console.log(JSON.stringify({ triggered: false }));
    return;
  }

  if (command === "run") {
    const config = loadConfig();
    const snapshot =
      host === "herdr"
        ? await captureHerdrSnapshot(blockId)
        : await captureSnapshot({ blockId, sessionId });

    if (snapshot.inputMode && snapshot.inputMode.echo === false) {
      throw new Error("Refusing to read input from a no-echo (password/secret) terminal prompt.");
    }

    const extracted = extractDraft(snapshot, agentFlag);
    const agent: AgentId = agentFlag ?? extracted.agent;
    const draft = strFlag(flags, "draft") ?? extracted.draft;

    if (!draft.trim()) {
      throw new Error("No draft prompt detected.");
    }

    if (host === "herdr") {
      const paneId = snapshot.blockId!;

      try {
        await writeHerdrText({ paneId, text: "⏳ Improving...", clear: true, submit: false });
      } catch {
        process.stderr.write("");
      }

      try {
        const rewritten = await rewritePrompt(
          {
            draft,
            context: extracted.context,
            agent,
            pwd: snapshot.pwd,
            mode: modeFlag,
          },
          config,
        );

        const injected = await writeHerdrText({
          paneId,
          text: rewritten.improved,
          clear: !flags["no-clear"],
          submit: Boolean(flags.submit),
        });

        console.log(JSON.stringify({ host, ...rewritten, ...injected }, null, 2));
        return;
      } catch (err) {
        await writeHerdrText({ paneId, text: draft, clear: true, submit: false }).catch(() => {});
        throw err;
      }
    }

    const indicator = await startLoadingIndicator({
      target: {
        sessionId: snapshot.sessionId,
        blockId: snapshot.blockId,
      },
      agent,
      originalDraft: draft,
      bracketedPaste: isBracketedPasteEnabled(snapshot),
    });
    try {
      const rewritten = await rewritePrompt(
        {
          draft,
          context: extracted.context,
          agent,
          pwd: snapshot.pwd,
          mode: modeFlag,
        },
        config,
      );

      const injected = await injectText({
        target: { blockId: snapshot.blockId, sessionId: snapshot.sessionId },
        text: rewritten.improved,
        agent,
        clear: !flags["no-clear"],
        submit: Boolean(flags.submit),
      });

      await indicator.stop("success");
      console.log(JSON.stringify({ ...rewritten, ...injected }, null, 2));
      return;
    } catch (err) {
      await indicator.stop("error");
      throw err;
    }
  }

  if (command === "inspect") {
    const snapshot = await captureSnapshot({ blockId, sessionId });
    const extracted = extractDraft(snapshot, agentFlag);
    console.log(
      JSON.stringify(
        {
          sessionId: snapshot.sessionId,
          blockId: snapshot.blockId,
          pwd: snapshot.pwd,
          title: snapshot.title,
          programStatus: snapshot.programStatus,
          echo: snapshot.inputMode?.echo ?? true,
          ...extracted,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (command === "rewrite") {
    const config = loadConfig();
    const raw = (await readStdin()).trim();

    if (!raw) throw new Error("Expected draft text or JSON on stdin.");

    let request: {
      draft: string;
      context?: string;
      agent?: AgentId;
      pwd?: string;
      mode?: RewriteMode;
    };

    if (raw.startsWith("{")) {
      request = JSON.parse(raw);
    } else {
      request = { draft: raw };
    }

    const result = await rewritePrompt(
      {
        ...request,
        agent: agentFlag ?? request.agent,
        mode: modeFlag ?? request.mode,
      },
      config,
    );
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "improve") {
    const config = loadConfig();
    const explicitDraft = strFlag(flags, "draft");
    let context = "";
    let pwd: string | undefined;
    let agent: AgentId = agentFlag ?? "generic";
    let draft = explicitDraft ?? "";

    if (!explicitDraft || !agentFlag) {
      const snapshot = await captureSnapshot({ blockId, sessionId });

      if (snapshot.inputMode && snapshot.inputMode.echo === false) {
        throw new Error("Refusing to read input from a no-echo (password/secret) terminal prompt.");
      }

      const extracted = extractDraft(snapshot, agentFlag);
      agent = agentFlag ?? extracted.agent;
      context = extracted.context;
      pwd = snapshot.pwd;

      if (!explicitDraft) draft = extracted.draft;
    }

    if (!draft.trim()) {
      throw new Error("No draft prompt detected. Pass --draft TEXT or type a prompt first.");
    }

    const result = await rewritePrompt(
      {
        draft,
        context,
        agent,
        pwd,
        mode: modeFlag,
      },
      config,
    );
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "inject") {
    const text = strFlag(flags, "text") ?? (await readStdin());

    if (!text.trim()) throw new Error("No text provided to inject.");

    const result = await injectText({
      target: { blockId, sessionId },
      text,
      agent: agentFlag ?? "generic",
      clear: !flags["no-clear"],
      submit: Boolean(flags.submit),
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  throw new Error(`Unknown command: ${command}. Run with --help for usage.`);
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(JSON.stringify({ error: message }));
  process.exit(1);
});
