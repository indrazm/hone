import { describe, expect, test } from "bun:test";
import { CLAUDE_CLEAR_BYTES } from "../src/adapters/claude.ts";
import { detectAgent, extractDraft } from "../src/adapters/index.ts";
import { formatInjectionPayload } from "../src/rex.ts";
import type { TerminalSnapshot } from "../src/types.ts";

function makeSnapshot(
  fgName: string,
  screenText: string,
  extra?: Partial<TerminalSnapshot>,
): TerminalSnapshot {
  return {
    screenText,
    process: {
      foreground: { pid: 123, name: fgName },
    },
    ...extra,
  };
}

describe("agent detection and extraction", () => {
  test("claude adapter detects and extracts draft between dividers", () => {
    const screen = [
      "● Reading src/app.ts",
      "Done.",
      "────────────────────────────────────────",
      "❯ fix the login redirect bug",
      "  and keep existing tests green",
      "────────────────────────────────────────",
      "  ? for shortcuts",
    ].join("\n");

    const snap = makeSnapshot("claude", screen);
    expect(detectAgent(snap).adapter.id).toBe("claude");

    const extracted = extractDraft(snap);
    expect(extracted.agent).toBe("claude");
    expect(extracted.draft).toBe("fix the login redirect bug\nand keep existing tests green");
    expect(extracted.context).toContain("Reading src/app.ts");
    expect(extracted.confidence).toBeGreaterThan(0.8);
  });

  test("codex adapter detects and extracts draft from boxed composer", () => {
    const screen = [
      "Edited src/auth.ts",
      "╭──────────────────────────────────────╮",
      "│ › add rate limiting to /api/login    │",
      "╰──────────────────────────────────────╯",
      "  100% context left · ⏎ send",
    ].join("\n");

    const snap = makeSnapshot("codex", screen);
    expect(detectAgent(snap).adapter.id).toBe("codex");

    const extracted = extractDraft(snap);
    expect(extracted.agent).toBe("codex");
    expect(extracted.draft).toBe("add rate limiting to /api/login");
  });

  test("agy adapter detects and extracts draft from divider composer", () => {
    const screen = [
      "Antigravity CLI ready",
      "────────────────────────────────────────",
      "❯ refactor parser to be streaming",
      "────────────────────────────────────────",
      "  /plan · /boost",
    ].join("\n");

    const snap = makeSnapshot("agy", screen);
    expect(detectAgent(snap).adapter.id).toBe("agy");

    const extracted = extractDraft(snap);
    expect(extracted.agent).toBe("agy");
    expect(extracted.draft).toBe("refactor parser to be streaming");
  });

  test("pi adapter detects and extracts draft from divider composer", () => {
    const screen = [
      "pi-coding-agent session started",
      "────────────────────────────────────────",
      "❯ write unit tests for retry backoff",
      "────────────────────────────────────────",
      "  thinking: low",
    ].join("\n");

    const snap = makeSnapshot("node", screen, {
      process: {
        foreground: {
          pid: 456,
          name: "node",
          script: "/usr/local/bin/pi-coding-agent",
        },
      },
    });
    expect(detectAgent(snap).adapter.id).toBe("pi");

    const extracted = extractDraft(snap);
    expect(extracted.agent).toBe("pi");
    expect(extracted.draft).toBe("write unit tests for retry backoff");
  });

  test("opencode adapter detects and extracts draft from left-accent panel", () => {
    const screen = [
      "Session ready",
      "┃ refactor db pool config",
      "┃ Build · claude-haiku-4-5",
      "  tab agents   ctrl+p commands",
    ].join("\n");

    const snap = makeSnapshot("opencode", screen);
    expect(detectAgent(snap).adapter.id).toBe("opencode");

    const extracted = extractDraft(snap);
    expect(extracted.agent).toBe("opencode");
    expect(extracted.draft).toBe("refactor db pool config");
  });

  test("falls back to generic adapter for unknown shells", () => {
    const snap = makeSnapshot("zsh", "last cmd output\n$ git status");
    expect(detectAgent(snap).adapter.id).toBe("generic");
    expect(extractDraft(snap).draft).toBe("git status");
  });

  test("ignores known placeholder text", () => {
    const screen = [
      "────────────────────────────────────────",
      "❯ Ask anything...",
      "────────────────────────────────────────",
    ].join("\n");
    const snap = makeSnapshot("claude", screen);
    expect(extractDraft(snap).draft).toBe("");
  });
});

describe("formatInjectionPayload", () => {
  test("wraps multiline text in bracketed paste when enabled", () => {
    const payload = formatInjectionPayload("line 1\nline 2", {
      agent: "claude",
      clear: true,
      bracketedPaste: true,
      submit: false,
    });
    expect(payload).toBe(`${CLAUDE_CLEAR_BYTES}\u001b[200~line 1\nline 2\u001b[201~`);
  });

  test("appends carriage return only when submit is true", () => {
    const payload = formatInjectionPayload("hello", {
      agent: "codex",
      clear: false,
      bracketedPaste: true,
      submit: true,
    });
    expect(payload).toBe("hello\r");
  });
});
