import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BUILT_IN_MODES,
  initDefaultModeFiles,
  isSafeModeName,
  listModes,
  loadModePrompt,
} from "../src/modes.ts";
import { buildSystemPrompt } from "../src/rewrite.ts";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "rephrase-modes-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();

    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("mode prompts", () => {
  test("validates safe mode names and rejects traversal", () => {
    expect(isSafeModeName("balanced")).toBe(true);
    expect(isSafeModeName("pr-review_v2")).toBe(true);
    expect(isSafeModeName("../secret")).toBe(false);
    expect(isSafeModeName("foo/bar")).toBe(false);
    expect(isSafeModeName("")).toBe(false);
  });

  test("falls back to built-in prompt when file does not exist", () => {
    const dir = makeTempDir();
    const loaded = loadModePrompt("debug", dir);
    expect(loaded.source).toBe("builtin");
    expect(loaded.name).toBe("debug");
    expect(loaded.content.length).toBeGreaterThan(0);
  });

  test("loads custom markdown override for built-in or new modes", () => {
    const dir = makeTempDir();
    writeFileSync(join(dir, "balanced.md"), "Custom balanced instructions for {{agent}}.\n");
    writeFileSync(join(dir, "commit.md"), "Write a crisp conventional commit prompt.\n");

    const overridden = loadModePrompt("balanced", dir);
    expect(overridden.source).toBe("file");
    expect(overridden.content).toBe("Custom balanced instructions for {{agent}}.");

    const custom = loadModePrompt("commit", dir);
    expect(custom.source).toBe("file");
    expect(custom.content).toBe("Write a crisp conventional commit prompt.");

    const modes = listModes(dir);
    expect(modes.find((m) => m.name === "balanced")?.source).toBe("file");
    expect(modes.find((m) => m.name === "concise")?.source).toBe("builtin");
    expect(modes.find((m) => m.name === "commit")?.source).toBe("file");
  });

  test("throws for unknown mode without a markdown file", () => {
    const dir = makeTempDir();
    expect(() => loadModePrompt("does-not-exist", dir)).toThrow();
  });

  test("initDefaultModeFiles writes defaults without overwriting unless forced", () => {
    const dir = makeTempDir();
    const first = initDefaultModeFiles({ modesDir: dir });
    expect(first.written.length).toBe(BUILT_IN_MODES.length);
    expect(first.skipped.length).toBe(0);

    const balancedPath = join(dir, "balanced.md");
    writeFileSync(balancedPath, "User custom prompt\n");

    const second = initDefaultModeFiles({ modesDir: dir });
    expect(second.written.length).toBe(0);
    expect(second.skipped.length).toBe(BUILT_IN_MODES.length);
    expect(readFileSync(balancedPath, "utf8")).toBe("User custom prompt\n");

    const forced = initDefaultModeFiles({ modesDir: dir, force: true });
    expect(forced.written.length).toBe(BUILT_IN_MODES.length);
    expect(readFileSync(balancedPath, "utf8")).not.toBe("User custom prompt\n");
  });

  test("buildSystemPrompt injects custom mode file via REPHRASE_CONFIG", () => {
    const root = makeTempDir();
    const prev = process.env.REPHRASE_CONFIG;
    process.env.REPHRASE_CONFIG = join(root, "config.json");

    try {
      const modesDir = join(root, "modes");
      initDefaultModeFiles({ modesDir });
      writeFileSync(join(modesDir, "custom.md"), "Act like a staff reviewer for {{agent}}.\n");
      const prompt = buildSystemPrompt("custom", "claude");
      expect(prompt).toContain("Act like a staff reviewer for claude.");
      expect(prompt).toContain("Target coding agent: claude.");
    } finally {
      if (prev === undefined) {
        delete process.env.REPHRASE_CONFIG;
      } else {
        process.env.REPHRASE_CONFIG = prev;
      }
    }
  });
});
