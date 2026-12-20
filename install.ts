import { installRexPlugin } from "./src/install.ts";

export { getRexInitPath, installRexPlugin, resolveDefaultLuaPath } from "./src/install.ts";

if (import.meta.main) {
  const result = installRexPlugin();
  console.log(
    result.added
      ? `Installed rephrase into ${result.initPath}`
      : `rephrase is already registered in ${result.initPath}`,
  );
  console.log("Run: rex config check && rex config reload");
}
