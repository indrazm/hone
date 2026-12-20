import { existsSync } from "node:fs";
import type { AgentId, TerminalSnapshot } from "./types.ts";

function resolveBinary(envVar: string, name: string): string {
  const override = process.env[envVar]?.trim();

  if (override && existsSync(override)) return override;

  return Bun.which(name) ?? name;
}

async function runCmd(bin: string, args: string[], stdinText?: string): Promise<string> {
  const proc = Bun.spawn([bin, ...args], {
    stdin: stdinText !== undefined ? new TextEncoder().encode(stdinText) : "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  if (exitCode !== 0) {
    throw new Error(
      `${bin} ${args.join(" ")} failed (${exitCode}): ${stderr.trim() || stdout.trim()}`,
    );
  }

  return stdout;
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
    } catch {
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

export async function writeHerdrText(options: {
  paneId: string;
  text: string;
  clear?: boolean;
  submit?: boolean;
}): Promise<{ blockId: string; bytesWritten: number }> {
  if (options.clear !== false) {
    await runHc(["keys", options.paneId, "ctrl+e", "ctrl+u"]);
  }

  await runCmd("pbcopy", [], options.text);
  await runHerdrApp(["do", "terminal.paste"]);

  if (options.submit) {
    await runHc(["keys", options.paneId, "enter"]);
  }

  return {
    blockId: options.paneId,
    bytesWritten: Buffer.byteLength(options.text, "utf8"),
  };
}
