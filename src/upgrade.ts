import { createHash } from "node:crypto";
import { chmodSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { VERSION } from "./version.ts";

const DEFAULT_REPO = "indrazm/rephrase";
const FETCH_TIMEOUT_MS = 30_000;

export interface ReleaseAsset {
  name: string;
  browser_download_url: string;
}

export interface GithubRelease {
  tag_name: string;
  html_url?: string;
  assets: ReleaseAsset[];
}

export interface UpgradeResult {
  currentVersion: string;
  latestVersion: string;
  updated: boolean;
  checkedOnly?: boolean;
  asset?: string;
  path?: string;
  releaseUrl?: string;
}

export function normalizeVersion(version: string): string {
  return version.trim().replace(/^v/i, "");
}

export function parseSemver(version: string): [number, number, number] | null {
  const cleaned = normalizeVersion(version).split("-", 1)[0] ?? "";
  const parts = cleaned.split(".");

  if (parts.length !== 3) return null;

  const nums = parts.map((part) => Number.parseInt(part, 10));

  if (nums.some((num) => !Number.isFinite(num) || num < 0)) return null;

  return [nums[0]!, nums[1]!, nums[2]!];
}

export function isNewerVersion(current: string, candidate: string): boolean {
  const a = parseSemver(current);
  const b = parseSemver(candidate);

  if (!a || !b) {
    return normalizeVersion(current) !== normalizeVersion(candidate);
  }

  for (let i = 0; i < 3; i++) {
    if (b[i]! > a[i]!) return true;

    if (b[i]! < a[i]!) return false;
  }

  return false;
}

export function resolveAssetName(
  platform: string = process.platform,
  arch: string = process.arch,
): string {
  let os: string | null = null;

  if (platform === "darwin" || platform === "linux") {
    os = platform;
  }

  let cpu: string | null = null;

  if (arch === "arm64" || arch === "x64") {
    cpu = arch;
  }

  if (!os || !cpu) {
    throw new Error(`Unsupported platform for automatic upgrade: ${platform}/${arch}`);
  }

  return `rephrase-${os}-${cpu}`;
}

export function parseChecksums(text: string): Map<string, string> {
  const map = new Map<string, string>();

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line) continue;

    const match = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line);

    if (!match) continue;

    map.set(match[2]!.trim(), match[1]!.toLowerCase());
  }

  return map;
}

export function isCompiledBinary(): boolean {
  const execName = basename(process.execPath).toLowerCase();
  return !execName.startsWith("bun");
}

function getRepo(): string {
  return process.env.REPHRASE_REPO?.trim() || DEFAULT_REPO;
}

export async function fetchLatestRelease(repo: string = getRepo()): Promise<GithubRelease> {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": `rephrase/${VERSION}`,
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(
      `Failed to check latest release from ${repo} (${response.status} ${response.statusText})`,
    );
  }

  return (await response.json()) as GithubRelease;
}

export async function upgradeSelf(options?: {
  checkOnly?: boolean;
  force?: boolean;
}): Promise<UpgradeResult> {
  const repo = getRepo();
  const release = await fetchLatestRelease(repo);
  const currentVersion = normalizeVersion(VERSION);
  const latestVersion = normalizeVersion(release.tag_name);
  const hasUpdate = isNewerVersion(currentVersion, latestVersion);

  if (!hasUpdate && !options?.force) {
    return {
      currentVersion,
      latestVersion,
      updated: false,
      checkedOnly: options?.checkOnly,
      releaseUrl: release.html_url,
    };
  }

  if (options?.checkOnly) {
    return {
      currentVersion,
      latestVersion,
      updated: false,
      checkedOnly: true,
      releaseUrl: release.html_url,
    };
  }

  if (!isCompiledBinary()) {
    throw new Error(
      `Cannot self-upgrade when running via source (${process.execPath}). Re-run the curl installer or pull and rebuild.`,
    );
  }

  const assetName = resolveAssetName();
  const asset = release.assets.find((item) => item.name === assetName);

  if (!asset) {
    throw new Error(`Release ${release.tag_name} does not contain binary asset ${assetName}`);
  }

  const binResponse = await fetch(asset.browser_download_url, {
    headers: { "User-Agent": `rephrase/${VERSION}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!binResponse.ok) {
    throw new Error(
      `Failed to download ${assetName} (${binResponse.status} ${binResponse.statusText})`,
    );
  }

  const binaryBuffer = Buffer.from(await binResponse.arrayBuffer());
  const checksumAsset = release.assets.find((item) => item.name === "checksums.txt");

  if (checksumAsset) {
    const checksumResponse = await fetch(checksumAsset.browser_download_url, {
      headers: { "User-Agent": `rephrase/${VERSION}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (!checksumResponse.ok) {
      throw new Error(
        `Failed to download checksums.txt (${checksumResponse.status} ${checksumResponse.statusText})`,
      );
    }

    const checksums = parseChecksums(await checksumResponse.text());
    const expected = checksums.get(assetName);

    if (!expected) {
      throw new Error(`checksums.txt does not contain an entry for ${assetName}`);
    }

    const actual = createHash("sha256").update(binaryBuffer).digest("hex");

    if (actual !== expected) {
      throw new Error(`Checksum mismatch for ${assetName}: expected ${expected}, got ${actual}`);
    }
  }

  const targetPath = process.execPath;
  const tmpPath = join(dirname(targetPath), `.rephrase-upgrade-${process.pid}-${Date.now()}`);

  try {
    writeFileSync(tmpPath, binaryBuffer);
    chmodSync(tmpPath, 0o755);
    renameSync(tmpPath, targetPath);
  } catch (err) {
    rmSync(tmpPath, { force: true });
    throw err;
  }

  return {
    currentVersion,
    latestVersion,
    updated: true,
    asset: assetName,
    path: targetPath,
    releaseUrl: release.html_url,
  };
}
