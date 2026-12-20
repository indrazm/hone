import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProjectDocs } from "../src/project-context.ts";

describe("loadProjectDocs", () => {
  test("loads AGENTS.md and README.md from parent repo root", () => {
    const root = mkdtempSync(join(tmpdir(), "promptimprove-docs-"));
    try {
      mkdirSync(join(root, ".git"));
      const sub = join(root, "packages", "web");
      mkdirSync(sub, { recursive: true });
      writeFileSync(join(root, "AGENTS.md"), "Always use Bun and strict TS.", "utf8");
      writeFileSync(join(root, "README.md"), "# Demo Repo\nSimple CLI.", "utf8");

      const result = loadProjectDocs(sub);
      expect(result.docs.map((d) => d.name)).toEqual(["AGENTS.md", "README.md"]);
      expect(result.formatted).toContain("### AGENTS.md");
      expect(result.formatted).toContain("Always use Bun and strict TS.");
      expect(result.formatted).toContain("### README.md");
      expect(result.formatted).toContain("# Demo Repo");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("truncates oversized docs cleanly", () => {
    const root = mkdtempSync(join(tmpdir(), "promptimprove-docs-trunc-"));
    try {
      writeFileSync(join(root, "README.md"), "x".repeat(500), "utf8");
      const result = loadProjectDocs(root, { maxCharsPerFile: 120 });
      expect(result.docs[0]?.truncated).toBe(true);
      expect(result.docs[0]?.content).toContain("[truncated]");
      expect(result.docs[0]!.content.length).toBeLessThan(150);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("returns empty when pwd is missing", () => {
    expect(loadProjectDocs(undefined).docs).toEqual([]);
  });
});
