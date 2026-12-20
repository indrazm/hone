import { describe, expect, test } from "bun:test";
import {
  isNewerVersion,
  normalizeVersion,
  parseChecksums,
  parseSemver,
  resolveAssetName,
} from "../src/upgrade.ts";

describe("version comparison", () => {
  test("normalizes leading v prefix and whitespace", () => {
    expect(normalizeVersion(" v1.2.3 ")).toBe("1.2.3");
    expect(normalizeVersion("0.1.0")).toBe("0.1.0");
  });

  test("parses valid semver triples and rejects invalid strings", () => {
    expect(parseSemver("v1.2.3")).toEqual([1, 2, 3]);
    expect(parseSemver("2.0.0-beta.1")).toEqual([2, 0, 0]);
    expect(parseSemver("1.2")).toBeNull();
    expect(parseSemver("latest")).toBeNull();
  });

  test("compares candidate against current version accurately", () => {
    expect(isNewerVersion("0.1.0", "0.1.1")).toBe(true);
    expect(isNewerVersion("0.1.0", "v0.2.0")).toBe(true);
    expect(isNewerVersion("0.1.0", "1.0.0")).toBe(true);
    expect(isNewerVersion("0.2.0", "0.2.0")).toBe(false);
    expect(isNewerVersion("0.2.0", "0.1.9")).toBe(false);
  });
});

describe("release assets and checksums", () => {
  test("maps supported platforms and architectures to asset names", () => {
    expect(resolveAssetName("darwin", "arm64")).toBe("rephrase-darwin-arm64");
    expect(resolveAssetName("darwin", "x64")).toBe("rephrase-darwin-x64");
    expect(resolveAssetName("linux", "arm64")).toBe("rephrase-linux-arm64");
    expect(resolveAssetName("linux", "x64")).toBe("rephrase-linux-x64");
  });

  test("throws on unsupported platform or architecture", () => {
    expect(() => resolveAssetName("win32", "x64")).toThrow();
    expect(() => resolveAssetName("linux", "ia32")).toThrow();
  });

  test("parses sha256sum output including binary marker", () => {
    const hashA = "a".repeat(64);
    const hashB = "B".repeat(64);
    const map = parseChecksums(`${hashA}  rephrase-darwin-arm64\n${hashB} *rephrase-linux-x64\n`);
    expect(map.get("rephrase-darwin-arm64")).toBe(hashA);
    expect(map.get("rephrase-linux-x64")).toBe(hashB.toLowerCase());
  });
});
