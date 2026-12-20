import { describe, expect, test } from "bun:test";
import { CLAUDE_CLEAR_BYTES } from "../src/adapters/claude.ts";
import { LOADING_INDICATOR_TEXT, createLoadingIndicator } from "../src/host.ts";
import {
  callBlockMethod,
  formatInjectionPayload,
  isBracketedPasteEnabled,
  isPasswordPrompt,
  normalizeTerminalPwd,
} from "../src/rex.ts";

describe("isBracketedPasteEnabled", () => {
  test("returns true when mode name or number 2004 is set", () => {
    expect(
      isBracketedPasteEnabled({
        screenText: "",
        modes: {
          screen: "main",
          modes: [{ name: "bracketed_paste", number: 2004, set: true }],
        },
      }),
    ).toBe(true);

    expect(
      isBracketedPasteEnabled({
        screenText: "",
        modes: {
          screen: "main",
          modes: [{ name: "other", number: 2004, set: true }],
        },
      }),
    ).toBe(true);

    expect(
      isBracketedPasteEnabled({
        screenText: "",
        modes: {
          screen: "main",
          modes: [{ name: "bracketed_paste", number: 2004, set: false }],
        },
      }),
    ).toBe(false);
  });
});

describe("formatInjectionPayload", () => {
  test("wraps multiline text in bracketed paste sequences when enabled", () => {
    const payload = formatInjectionPayload("line 1\nline 2", {
      agent: "claude",
      clear: true,
      bracketedPaste: true,
      submit: true,
    });
    expect(payload).toBe(`${CLAUDE_CLEAR_BYTES}\u001b[200~line 1\nline 2\u001b[201~\r`);
  });

  test("omits bracketed paste for single-line text and respects clear=false", () => {
    const payload = formatInjectionPayload("single line", {
      agent: "generic",
      clear: false,
      bracketedPaste: true,
      submit: false,
    });
    expect(payload).toBe("single line");
  });
});

describe("normalizeTerminalPwd", () => {
  test("converts file URLs with hostnames to local paths", () => {
    expect(normalizeTerminalPwd("file://Indras-Mac-mini.local/Volumes/indrazm-ext/my%20repo")).toBe(
      "/Volumes/indrazm-ext/my repo",
    );
  });

  test("preserves plain paths and returns undefined for empty values", () => {
    expect(normalizeTerminalPwd("/tmp/project")).toBe("/tmp/project");
    expect(normalizeTerminalPwd("  ")).toBeUndefined();
    expect(normalizeTerminalPwd(undefined)).toBeUndefined();
  });
});

describe("isPasswordPrompt", () => {
  test("blocks canonical no-echo prompts and allows raw-mode TUIs", () => {
    expect(isPasswordPrompt({ echo: false, canonical: true, signals: true })).toBe(true);
    expect(isPasswordPrompt({ echo: false, canonical: false, signals: false })).toBe(false);
    expect(isPasswordPrompt({ echo: true, canonical: true, signals: true })).toBe(false);
    expect(isPasswordPrompt(null)).toBe(false);
  });
});

describe("callBlockMethod", () => {
  test("calls rex block call with short method name before falling back to rex api call", async () => {
    const calls: string[][] = [];
    const result = await callBlockMethod<{ bytes_written: number }>(
      "com.superlogical.terminal.write",
      { sessionId: "session:abc", blockId: "block:123" },
      { data: "hello" },
      async (args) => {
        calls.push(args);
        return JSON.stringify({ bytes_written: 5 });
      },
    );

    expect(result).toEqual({ bytes_written: 5 });
    expect(calls).toEqual([
      ["block", "call", "-b", "block:123", "-s", "session:abc", "write", '{"data":"hello"}'],
    ]);
  });

  test("falls back to rex api call when rex block call fails", async () => {
    const calls: string[][] = [];
    const result = await callBlockMethod<{ bytes_written: number }>(
      "com.superlogical.terminal.write",
      { sessionId: "session:abc", blockId: "block:123" },
      { data: "hello" },
      async (args) => {
        calls.push(args);

        if (args[0] === "block") throw new Error("unsupported");

        return JSON.stringify({ bytes_written: 5 });
      },
    );

    expect(result).toEqual({ bytes_written: 5 });
    expect(calls).toEqual([
      ["block", "call", "-b", "block:123", "-s", "session:abc", "write", '{"data":"hello"}'],
      [
        "api",
        "call",
        "-s",
        "session:abc",
        "com.superlogical.terminal.write",
        '{"block_id":"block:123","data":"hello"}',
      ],
    ]);
  });

  test("omits -s when sessionId equals blockId", async () => {
    const calls: string[][] = [];
    await callBlockMethod(
      "com.superlogical.terminal.write",
      { sessionId: "block:123", blockId: "block:123" },
      { data: "x" },
      async (args) => {
        calls.push(args);
        return '{"bytes_written":1}';
      },
    );

    expect(calls).toEqual([["block", "call", "-b", "block:123", "write", '{"data":"x"}']]);
  });
});

describe("createLoadingIndicator", () => {
  test("writes indicator on start and restores draft only once on error", async () => {
    const writes: string[] = [];
    const indicator = await createLoadingIndicator({
      scope: "test",
      originalDraft: "my draft",
      write: async (text) => {
        writes.push(text);
      },
    });

    await indicator.stop("error");
    await indicator.stop("error");

    expect(writes).toEqual([LOADING_INDICATOR_TEXT, "my draft"]);
  });

  test("does not restore draft when stopped with success", async () => {
    const writes: string[] = [];
    const indicator = await createLoadingIndicator({
      scope: "test",
      originalDraft: "my draft",
      write: async (text) => {
        writes.push(text);
      },
    });

    await indicator.stop("success");

    expect(writes).toEqual([LOADING_INDICATOR_TEXT]);
  });
});
