import { spawn } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { buildAllPlugins, watchPlugins } from "./build-plugins.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

await buildAllPlugins();
const stopWatch = watchPlugins();

const viteBin = path.join(rootDir, "node_modules", "vite", "bin", "vite.js");
const viteProc = spawn(process.execPath, [viteBin, ...process.argv.slice(2)], {
  cwd: rootDir,
  stdio: "inherit",
});

function shutdown(signal) {
  stopWatch();
  if (!viteProc.killed) {
    viteProc.kill(signal);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

viteProc.on("exit", (code) => {
  stopWatch();
  process.exit(code ?? 0);
});
