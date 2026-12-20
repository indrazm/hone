import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export interface ProjectDoc {
  name: string;
  path: string;
  content: string;
  truncated: boolean;
}

export interface LoadProjectDocsOptions {
  fileNames?: string[];
  maxCharsPerFile?: number;
  maxTotalChars?: number;
  maxParentLevels?: number;
}

const DEFAULT_FILES = ["AGENTS.md", "README.md"];

function findSearchDirs(startDir: string, maxLevels = 6): string[] {
  const dirs: string[] = [];
  let current = resolve(startDir);

  for (let i = 0; i <= maxLevels; i++) {
    dirs.push(current);

    if (existsSync(join(current, ".git"))) {
      break;
    }

    const parent = dirname(current);

    if (parent === current) break;

    current = parent;
  }

  return dirs;
}

export function loadProjectDocs(
  pwd: string | undefined,
  options: LoadProjectDocsOptions = {},
): { docs: ProjectDoc[]; formatted: string } {
  if (!pwd || !existsSync(pwd)) {
    return { docs: [], formatted: "" };
  }

  const fileNames = options.fileNames ?? DEFAULT_FILES;
  const maxCharsPerFile = options.maxCharsPerFile ?? 2500;
  const maxTotalChars = options.maxTotalChars ?? 4500;
  const searchDirs = findSearchDirs(pwd, options.maxParentLevels ?? 6);

  const docs: ProjectDoc[] = [];
  let remaining = maxTotalChars;

  for (const name of fileNames) {
    if (remaining <= 0) break;

    let foundPath: string | undefined;
    for (const dir of searchDirs) {
      const candidate = join(dir, name);

      if (!existsSync(candidate)) continue;

      try {
        if (statSync(candidate).isFile()) {
          foundPath = candidate;
          break;
        }
      } catch {
        continue;
      }
    }

    if (!foundPath) continue;

    let raw: string;

    try {
      raw = readFileSync(foundPath, "utf8").trim();
    } catch {
      continue;
    }

    if (!raw) continue;

    const limit = Math.min(maxCharsPerFile, remaining);
    const truncated = raw.length > limit;
    const content = truncated ? `${raw.slice(0, limit).trimEnd()}\n[truncated]` : raw;
    docs.push({ name, path: foundPath, content, truncated });
    remaining -= content.length;
  }

  if (docs.length === 0) {
    return { docs: [], formatted: "" };
  }

  const formatted = docs.map((doc) => `### ${doc.name}\n${doc.content}`).join("\n\n");

  return { docs, formatted };
}
