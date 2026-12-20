import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getConfigPath } from "./config.ts";

export type BuiltInMode = "balanced" | "concise" | "thorough" | "debug" | "plan";

export const DEFAULT_MODE_PROMPTS: Record<BuiltInMode, string> = {
  balanced:
    "Produce a clear, structured, actionable prompt that keeps the user's intent concise without unnecessary bloat.",
  concise: "Produce a tight, minimal structured prompt. Use short bullet points and remove fluff.",
  thorough:
    "Produce a comprehensive structured prompt including edge cases, constraints, and explicit verification steps.",
  debug:
    "Frame the prompt as a root-cause debugging request: observed behavior, expected behavior, relevant context, and verification steps.",
  plan: "Frame the prompt as a planning request: ask for a concrete step-by-step plan, risks/trade-offs, and files to change before editing.",
};

export const BUILT_IN_MODES = Object.keys(DEFAULT_MODE_PROMPTS) as BuiltInMode[];

const SAFE_MODE_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export interface ModeEntry {
  name: string;
  source: "file" | "builtin";
  path?: string;
}

export interface LoadedModePrompt extends ModeEntry {
  content: string;
}

export function getModesDir(): string {
  return join(dirname(getConfigPath()), "modes");
}

export function isSafeModeName(mode: string): boolean {
  return SAFE_MODE_NAME_RE.test(mode) && !mode.includes("..");
}

function isBuiltInMode(mode: string): mode is BuiltInMode {
  return Object.prototype.hasOwnProperty.call(DEFAULT_MODE_PROMPTS, mode);
}

export function loadModePrompt(mode: string, modesDir: string = getModesDir()): LoadedModePrompt {
  if (!isSafeModeName(mode)) {
    throw new Error(`Invalid mode name: "${mode}".`);
  }

  const filePath = join(modesDir, `${mode}.md`);

  if (existsSync(filePath)) {
    const content = readFileSync(filePath, "utf8").trim();

    if (content) {
      return { name: mode, content, source: "file", path: filePath };
    }
  }

  if (isBuiltInMode(mode)) {
    return {
      name: mode,
      content: DEFAULT_MODE_PROMPTS[mode],
      source: "builtin",
    };
  }

  throw new Error(
    `Unknown mode "${mode}". Create ${filePath} or choose one of: ${BUILT_IN_MODES.join(", ")}.`,
  );
}

export function listModes(modesDir: string = getModesDir()): ModeEntry[] {
  const entries = new Map<string, ModeEntry>();

  for (const name of BUILT_IN_MODES) {
    const filePath = join(modesDir, `${name}.md`);

    if (existsSync(filePath)) {
      entries.set(name, { name, source: "file", path: filePath });
    } else {
      entries.set(name, { name, source: "builtin" });
    }
  }

  if (existsSync(modesDir)) {
    const files = readdirSync(modesDir).sort();

    for (const file of files) {
      if (!file.endsWith(".md")) continue;

      const name = file.slice(0, -3);

      if (!isSafeModeName(name)) continue;

      if (!entries.has(name)) {
        entries.set(name, { name, source: "file", path: join(modesDir, file) });
      }
    }
  }

  return Array.from(entries.values());
}

export function initDefaultModeFiles(options?: { force?: boolean; modesDir?: string }): {
  dir: string;
  written: string[];
  skipped: string[];
} {
  const dir = options?.modesDir ?? getModesDir();
  mkdirSync(dir, { recursive: true });

  const written: string[] = [];
  const skipped: string[] = [];

  for (const name of BUILT_IN_MODES) {
    const filePath = join(dir, `${name}.md`);

    if (existsSync(filePath) && !options?.force) {
      skipped.push(filePath);
      continue;
    }

    writeFileSync(filePath, `${DEFAULT_MODE_PROMPTS[name]}\n`, "utf8");
    written.push(filePath);
  }

  return { dir, written, skipped };
}
