import { describe, expect, test } from "bun:test";
import { DEFAULT_CLEAR_BYTES } from "../src/adapters/helpers.ts";
import {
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
    expect(payload).toBe(`${DEFAULT_CLEAR_BYTES}\u001b[200~line 1\nline 2\u001b[201~\r`);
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
