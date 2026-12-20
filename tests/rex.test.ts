import { describe, expect, test } from "bun:test";
import { DEFAULT_CLEAR_BYTES } from "../src/adapters/helpers.ts";
import { formatInjectionPayload, isBracketedPasteEnabled } from "../src/rex.ts";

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
