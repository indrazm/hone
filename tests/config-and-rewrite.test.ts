import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extractDraft } from "../src/adapters/index.ts";
import { DEFAULT_CONFIG, loadConfig, resolveApiKey } from "../src/config.ts";
import { buildSystemPrompt, buildUserPrompt, rewritePrompt } from "../src/rewrite.ts";

describe("default config", () => {
  test("uses Anthropic Haiku low as default settings", () => {
    expect(DEFAULT_CONFIG.llm.provider).toBe("anthropic");
    expect(DEFAULT_CONFIG.llm.model).toBe("claude-haiku-4-5");
    expect(DEFAULT_CONFIG.llm.effort).toBe("low");
    expect(DEFAULT_CONFIG.llm.apiKeyEnv).toBe("ANTHROPIC_API_KEY");
    expect(DEFAULT_CONFIG.defaultMode).toBe("balanced");
    expect(DEFAULT_CONFIG.keybind).toBe("alt+space");
  });
});

describe("prompt builders", () => {
  test("includes target agent and literal preservation rules", () => {
    const system = buildSystemPrompt("debug", "codex");
    expect(system).toContain("codex");
    expect(system).toContain("root-cause debugging");
    expect(system).toContain("Preserve every literal file path");
  });

  test("includes pwd, context, and user draft", () => {
    const user = buildUserPrompt({
      draft: "fix timeout in fetchUser",
      context: "Error: TimeoutError at src/api.ts:42",
      pwd: "/repo/app",
    });
    expect(user).toContain("/repo/app");
    expect(user).toContain("Error: TimeoutError at src/api.ts:42");
    expect(user).toContain("fix timeout in fetchUser");
  });
});

describe("config loading and api key resolution", () => {
  test("prefers REPHRASE_* env vars over PROMPTIMPROVE_* and file values", () => {
    const dir = mkdtempSync(join(tmpdir(), "rephrase-cfg-"));
    const cfgPath = join(dir, "config.json");
    writeFileSync(
      cfgPath,
      JSON.stringify({
        llm: { provider: "openai", model: "file-model", effort: "high" },
        defaultMode: "thorough",
        keybind: "ctrl+shift+r",
      }),
      "utf8",
    );

    const prevKeys = {
      REPHRASE_CONFIG: process.env.REPHRASE_CONFIG,
      REPHRASE_MODEL: process.env.REPHRASE_MODEL,
      PROMPTIMPROVE_MODEL: process.env.PROMPTIMPROVE_MODEL,
      REPHRASE_MODE: process.env.REPHRASE_MODE,
      PROMPTIMPROVE_MODE: process.env.PROMPTIMPROVE_MODE,
      REPHRASE_KEYBIND: process.env.REPHRASE_KEYBIND,
    };

    try {
      process.env.REPHRASE_CONFIG = cfgPath;
      process.env.PROMPTIMPROVE_MODEL = "legacy-model";
      process.env.REPHRASE_MODEL = "primary-model";
      process.env.PROMPTIMPROVE_MODE = "debug";
      delete process.env.REPHRASE_MODE;
      delete process.env.REPHRASE_KEYBIND;

      const loaded = loadConfig();
      expect(loaded.llm.provider).toBe("openai");
      expect(loaded.llm.model).toBe("primary-model");
      expect(loaded.defaultMode).toBe("debug");
      expect(loaded.keybind).toBe("ctrl+shift+r");

      process.env.REPHRASE_KEYBIND = "none";
      expect(loadConfig().keybind).toBe("none");
    } finally {
      for (const [k, v] of Object.entries(prevKeys)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }

      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("throws contextual error on invalid JSON config file", () => {
    const dir = mkdtempSync(join(tmpdir(), "rephrase-bad-cfg-"));
    const cfgPath = join(dir, "config.json");
    writeFileSync(cfgPath, "{invalid json", "utf8");
    const prev = process.env.REPHRASE_CONFIG;

    try {
      process.env.REPHRASE_CONFIG = cfgPath;
      expect(() => loadConfig()).toThrow(cfgPath);
    } finally {
      if (prev === undefined) delete process.env.REPHRASE_CONFIG;
      else process.env.REPHRASE_CONFIG = prev;

      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("resolveApiKey handles command provider, direct key, and literal key in apiKeyEnv", () => {
    expect(
      resolveApiKey({
        ...DEFAULT_CONFIG,
        llm: { ...DEFAULT_CONFIG.llm, provider: "command", apiKey: "sk-ignored" },
      }),
    ).toBeUndefined();

    expect(
      resolveApiKey({
        ...DEFAULT_CONFIG,
        llm: { ...DEFAULT_CONFIG.llm, apiKey: "direct-secret" },
      }),
    ).toBe("direct-secret");

    expect(
      resolveApiKey({
        ...DEFAULT_CONFIG,
        llm: { ...DEFAULT_CONFIG.llm, apiKey: undefined, apiKeyEnv: "sk-literal-test" },
      }),
    ).toBe("sk-literal-test");
  });
});

describe("extractDraft context options", () => {
  test("respects contextLines and maxContextChars options", () => {
    const lines = [
      "line 1",
      "line 2",
      "line 3",
      "line 4",
      "──────────────",
      "❯ fix bug",
      "──────────────",
    ];
    const result = extractDraft({ screenText: lines.join("\n") }, "claude", {
      contextLines: 2,
      maxContextChars: 20,
    });
    expect(result.draft).toBe("fix bug");
    expect(result.context).toBe("line 3\nline 4");
  });
});

describe("rewritePrompt command provider", () => {
  test("runs custom command and restores missing preserved tokens", async () => {
    const result = await rewritePrompt(
      {
        draft: "/plan update @src/cli.ts",
        agent: "claude",
      },
      {
        ...DEFAULT_CONFIG,
        includeProjectDocs: false,
        llm: {
          ...DEFAULT_CONFIG.llm,
          provider: "command",
          command: ["echo", "Update the CLI entrypoint."],
        },
      },
    );
    expect(result.provider).toBe("command");
    expect(result.improved).toContain("/plan");
    expect(result.improved).toContain("@src/cli.ts");
    expect(result.restoredTokens).toEqual(["/plan", "@src/cli.ts"]);
  });
});
