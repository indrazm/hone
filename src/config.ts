import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { EffortLevel, LlmProvider, PluginConfig, RewriteMode } from "./types.ts";

export const DEFAULT_CONFIG: PluginConfig = {
  llm: {
    provider: "anthropic",
    model: "claude-haiku-4-5",
    effort: "low",
    apiKeyEnv: "ANTHROPIC_API_KEY",
    baseUrl: "https://api.anthropic.com",
    maxTokens: 1024,
    temperature: 0.2,
    timeoutMs: 15_000,
    sendEffortParam: false,
  },
  defaultMode: "balanced",
  contextLines: 30,
  maxContextChars: 4000,
  includeProjectDocs: true,
  projectDocFiles: ["AGENTS.md", "README.md"],
  maxProjectDocChars: 2500,
};

const PROVIDER_DEFAULT_ENV: Record<LlmProvider, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  "openai-compatible": "OPENAI_API_KEY",
  command: "",
};

const PROVIDER_DEFAULT_URL: Record<LlmProvider, string> = {
  anthropic: "https://api.anthropic.com",
  openai: "https://api.openai.com/v1",
  "openai-compatible": "http://localhost:11434/v1",
  command: "",
};

const VALID_PROVIDERS = new Set<LlmProvider>([
  "anthropic",
  "openai",
  "openai-compatible",
  "command",
]);

const VALID_EFFORTS = new Set<EffortLevel>(["low", "medium", "high"]);

const SAFE_MODE_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export function getConfigPath(): string {
  const override = process.env.REPHRASE_CONFIG?.trim() || process.env.PROMPTIMPROVE_CONFIG?.trim();

  if (override) return override;

  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  const base = xdg || join(homedir(), ".config");
  const primary = join(base, "rephrase", "config.json");
  const legacy = join(base, "promptimprove", "config.json");

  if (!existsSync(primary) && existsSync(legacy)) return legacy;

  return primary;
}

function asPartialConfig(raw: unknown): Partial<PluginConfig> {
  if (!raw || typeof raw !== "object") return {};

  return raw as Partial<PluginConfig>;
}

export function loadConfig(): PluginConfig {
  const path = getConfigPath();
  let fileConfig: Partial<PluginConfig> = {};

  if (existsSync(path)) {
    const text = readFileSync(path, "utf8");
    fileConfig = asPartialConfig(JSON.parse(text));
  }

  const rawProvider =
    (process.env.PROMPTIMPROVE_PROVIDER as LlmProvider | undefined) ??
    fileConfig.llm?.provider ??
    DEFAULT_CONFIG.llm.provider;

  const provider: LlmProvider = VALID_PROVIDERS.has(rawProvider)
    ? rawProvider
    : DEFAULT_CONFIG.llm.provider;

  const rawEffort =
    (process.env.PROMPTIMPROVE_EFFORT as EffortLevel | undefined) ??
    fileConfig.llm?.effort ??
    DEFAULT_CONFIG.llm.effort;

  const effort: EffortLevel = VALID_EFFORTS.has(rawEffort) ? rawEffort : DEFAULT_CONFIG.llm.effort;

  const rawMode =
    (process.env.PROMPTIMPROVE_MODE as RewriteMode | undefined) ??
    fileConfig.defaultMode ??
    DEFAULT_CONFIG.defaultMode;

  const defaultMode: RewriteMode =
    typeof rawMode === "string" && SAFE_MODE_NAME_RE.test(rawMode) && !rawMode.includes("..")
      ? rawMode
      : DEFAULT_CONFIG.defaultMode;

  const model =
    process.env.PROMPTIMPROVE_MODEL?.trim() || fileConfig.llm?.model || DEFAULT_CONFIG.llm.model;

  const apiKeyEnv =
    process.env.PROMPTIMPROVE_API_KEY_ENV?.trim() ||
    fileConfig.llm?.apiKeyEnv ||
    PROVIDER_DEFAULT_ENV[provider];

  const baseUrl =
    process.env.PROMPTIMPROVE_BASE_URL?.trim() ||
    fileConfig.llm?.baseUrl ||
    PROVIDER_DEFAULT_URL[provider];

  return {
    llm: {
      provider,
      model,
      effort,
      apiKeyEnv,
      apiKey: fileConfig.llm?.apiKey,
      baseUrl,
      command: fileConfig.llm?.command,
      maxTokens: fileConfig.llm?.maxTokens ?? DEFAULT_CONFIG.llm.maxTokens,
      temperature: fileConfig.llm?.temperature ?? DEFAULT_CONFIG.llm.temperature,
      timeoutMs: fileConfig.llm?.timeoutMs ?? DEFAULT_CONFIG.llm.timeoutMs,
      sendEffortParam: fileConfig.llm?.sendEffortParam ?? DEFAULT_CONFIG.llm.sendEffortParam,
    },
    defaultMode,
    contextLines: fileConfig.contextLines ?? DEFAULT_CONFIG.contextLines,
    maxContextChars: fileConfig.maxContextChars ?? DEFAULT_CONFIG.maxContextChars,
    includeProjectDocs: fileConfig.includeProjectDocs ?? DEFAULT_CONFIG.includeProjectDocs,
    projectDocFiles: fileConfig.projectDocFiles ?? DEFAULT_CONFIG.projectDocFiles,
    maxProjectDocChars: fileConfig.maxProjectDocChars ?? DEFAULT_CONFIG.maxProjectDocChars,
  };
}

export function saveConfig(config: PluginConfig): string {
  const path = getConfigPath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return path;
}

export function writeDefaultConfig(force = false): { path: string; created: boolean } {
  const path = getConfigPath();

  if (existsSync(path) && !force) {
    return { path, created: false };
  }

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`, "utf8");
  return { path, created: true };
}

export function resolveApiKey(config: PluginConfig): string | undefined {
  if (config.llm.provider === "command") return undefined;

  const direct = config.llm.apiKey?.trim();

  if (direct) return direct;

  const envName = config.llm.apiKeyEnv?.trim();

  if (!envName) return undefined;

  const fromEnv = process.env[envName]?.trim();

  if (fromEnv) return fromEnv;

  if (/^(sk-|AIza|key-)/.test(envName)) return envName;

  return undefined;
}
