import { describe, expect, test } from "bun:test";
import { DEFAULT_CONFIG } from "../src/config.ts";
import { buildSystemPrompt, buildUserPrompt } from "../src/rewrite.ts";

describe("default config", () => {
  test("uses Anthropic Haiku low as default settings", () => {
    expect(DEFAULT_CONFIG.llm.provider).toBe("anthropic");
    expect(DEFAULT_CONFIG.llm.model).toBe("claude-haiku-4-5");
    expect(DEFAULT_CONFIG.llm.effort).toBe("low");
    expect(DEFAULT_CONFIG.llm.apiKeyEnv).toBe("ANTHROPIC_API_KEY");
    expect(DEFAULT_CONFIG.defaultMode).toBe("balanced");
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
