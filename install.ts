import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

export function getRexInitPath(): string {
  const override = process.env.REX_CONFIG?.trim();

  if (override) return override;

  const xdg = process.env.XDG_CONFIG_HOME?.trim();

  if (xdg) return join(xdg, "rex", "init.lua");

  if (process.platform === "win32" && process.env.APPDATA) {
    return join(process.env.APPDATA, "rex", "init.lua");
  }

  return join(homedir(), ".config", "rex", "init.lua");
}

export function resolveDefaultLuaPath(): string {
  const execDir = dirname(process.execPath);
  const candidates = [
    join(import.meta.dir, "lua", "rephrase.lua"),
    join(execDir, "lua", "rephrase.lua"),
    join(execDir, "..", "lua", "rephrase.lua"),
    join(homedir(), ".local", "share", "rephrase", "lua", "rephrase.lua"),
    join(process.cwd(), "lua", "rephrase.lua"),
  ];
  for (const candidate of candidates) {
    if (!candidate.startsWith("/$bunfs/") && existsSync(candidate)) {
      return resolve(candidate);
    }
  }
  return resolve(join(process.cwd(), "lua", "rephrase.lua"));
}

export function installRexPlugin(pluginLuaPath?: string): {
  initPath: string;
  luaPath: string;
  added: boolean;
} {
  const initPath = getRexInitPath();
  const luaPath = resolve(pluginLuaPath || resolveDefaultLuaPath());
  const loadLine = `dofile(${JSON.stringify(luaPath)})`;

  mkdirSync(dirname(initPath), { recursive: true });
  let existing = existsSync(initPath) ? readFileSync(initPath, "utf8") : "";

  const legacyRegex =
    /(-- promptimprove plugin\n)?dofile\(["'][^"']*rex-promptimprove\.lua["']\)\n?/g;

  if (legacyRegex.test(existing)) {
    existing = existing.replace(legacyRegex, "").trimEnd();
    const next = existing
      ? `${existing}\n\n-- rephrase plugin\n${loadLine}\n`
      : `-- rephrase plugin\n${loadLine}\n`;
    writeFileSync(initPath, next, "utf8");
    return { initPath, luaPath, added: true };
  }

  if (existing.includes(luaPath)) {
    return { initPath, luaPath, added: false };
  }

  const next =
    existing.length > 0 && !existing.endsWith("\n")
      ? `${existing}\n\n-- rephrase plugin\n${loadLine}\n`
      : `${existing}${existing.length > 0 ? "\n" : ""}-- rephrase plugin\n${loadLine}\n`;

  writeFileSync(initPath, next, "utf8");
  return { initPath, luaPath, added: true };
}

if (import.meta.main) {
  const result = installRexPlugin();
  console.log(
    result.added
      ? `Installed rephrase into ${result.initPath}`
      : `rephrase is already registered in ${result.initPath}`,
  );
  console.log("Run: rex config check && rex config reload");
}
