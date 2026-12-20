import { existsSync } from "node:fs";
import {
  type HostWriteResult,
  type LoadingIndicator,
  type TerminalHost,
  createLoadingIndicator,
} from "./host.ts";
import { debugLog } from "./log.ts";
import { runProcess } from "./process.ts";
import type { AgentId, TerminalSnapshot } from "./types.ts";

function resolveBinary(envVar: string, name: string): string {
  const override = process.env[envVar]?.trim();

  if (override && existsSync(override)) return override;

  return Bun.which(name) ?? name;
}

function runCmd(bin: string, args: string[], stdinText?: string): Promise<string> {
  return runProcess([bin, ...args], { stdinText });
}

function runHc(args: string[]): Promise<string> {
  return runCmd(resolveBinary("HC_BIN", "hc"), args);
}

function runHerdrApp(args: string[]): Promise<string> {
  return runCmd(resolveBinary("HERDR_APP_BIN", "herdr-app"), args);
}

function mapProgramToAgent(name: string | undefined): AgentId | undefined {
  if (!name) return undefined;

  const lower = name.toLowerCase();

  if (lower.includes("claude")) return "claude";

  if (lower.includes("codex")) return "codex";

  if (lower.includes("antigravity") || lower === "agy") return "agy";

  if (lower === "pi" || lower.includes("pi-coding")) return "pi";

  if (lower.includes("opencode")) return "opencode";

  return undefined;
}

export async function resolveHerdrPaneId(explicit?: string): Promise<string> {
  if (explicit) return explicit;

  if (process.env.HC_TERMINAL_ID) return process.env.HC_TERMINAL_ID;

  const raw = await runHerdrApp(["status"]);
  const data = JSON.parse(raw) as {
    focused?: { terminal?: string } | string;
    terminal?: string;
    agent?: string;
  };
  const focusedTerminal =
    typeof data.focused === "object" && data.focused ? data.focused.terminal : undefined;
  const terminalId = focusedTerminal ?? data.terminal ?? data.agent;

  if (!terminalId) {
    throw new Error("Could not determine focused herdr-app terminal. Pass --block TERMINAL_ID.");
  }

  return terminalId;
}

export async function captureHerdrSnapshot(explicitTerminalId?: string): Promise<TerminalSnapshot> {
  const terminalId = await resolveHerdrPaneId(explicitTerminalId);
  const [screenText, infoRaw] = await Promise.all([
    runHc(["read", terminalId]),
    runHc(["get", terminalId, "--json"]).catch(() => ""),
  ]);

  let pwd: string | undefined;
  let title: string | undefined;
  let program: string | undefined;
  let programStatus: string | null = null;

  if (infoRaw) {
    try {
      const info = JSON.parse(infoRaw) as {
        cwd?: string;
        title?: string;
        program?: string;
        status?: string;
        command?: string[];
        argv?: string[];
      };
      pwd = info.cwd;
      title = info.title;
      program = info.program ?? info.command?.[0] ?? info.argv?.[0];
      programStatus = info.status ?? null;
    } catch (err) {
      debugLog("herdr", "Failed to parse hc get JSON", {
        terminalId,
        error: err instanceof Error ? err.message : String(err),
      });
      pwd = undefined;
    }
  }

  const detectedKind = mapProgramToAgent(program) ?? mapProgramToAgent(title);

  return {
    blockId: terminalId,
    title,
    pwd,
    screenText,
    process: detectedKind
      ? {
          foreground: {
            pid: 0,
            name: detectedKind,
          },
        }
      : null,
    programStatus,
  };
}

function resolveClipboardCommand(): [string, string[]] {
  if (process.platform === "darwin") return ["pbcopy", []];

  if (Bun.which("wl-copy")) return ["wl-copy", []];

  if (Bun.which("xclip")) return ["xclip", ["-selection", "clipboard"]];

  throw new Error("No supported clipboard command found (expected pbcopy, wl-copy, or xclip).");
}

function getHerdrClearKeys(agent?: AgentId): string[] {
  if (agent === "claude") {
    const keys: string[] = [];

    for (let i = 0; i < 40; i++) {
      keys.push("ctrl+e", "ctrl+u", "backspace");
    }

    return keys;
  }

  return ["ctrl+e", "ctrl+u"];
}

export async function writeHerdrText(options: {
  paneId: string;
  text: string;
  agent?: AgentId;
  clear?: boolean;
  submit?: boolean;
}): Promise<HostWriteResult> {
  if (options.clear !== false) {
    await runHc(["keys", options.paneId, ...getHerdrClearKeys(options.agent)]);
  }

  const [clipBin, clipArgs] = resolveClipboardCommand();
  await runCmd(clipBin, clipArgs, options.text);
  await runHerdrApp(["do", "terminal.paste"]);

  if (options.submit) {
    await runHc(["keys", options.paneId, "enter"]);
  }

  return {
    blockId: options.paneId,
    bracketedPaste: false,
    bytesWritten: Buffer.byteLength(options.text, "utf8"),
  };
}

export async function startHerdrLoadingIndicator(options: {
  paneId: string;
  agent?: AgentId;
  originalDraft: string;
}): Promise<LoadingIndicator> {
  return createLoadingIndicator({
    scope: "herdr",
    originalDraft: options.originalDraft,
    write: async (text) => {
      await writeHerdrText({
        paneId: options.paneId,
        text,
        agent: options.agent,
        clear: true,
        submit: false,
      });
    },
  });
}

export const herdrHost: TerminalHost = {
  id: "herdr",
  captureSnapshot: (target) => captureHerdrSnapshot(target?.blockId),
  startLoadingIndicator: ({ snapshot, agent, originalDraft }) =>
    startHerdrLoadingIndicator({
      paneId: snapshot.blockId!,
      agent,
      originalDraft,
    }),
  writeText: ({ snapshot, text, agent, clear, submit }) =>
    writeHerdrText({
      paneId: snapshot.blockId!,
      text,
      agent,
      clear,
      submit,
    }),
};
