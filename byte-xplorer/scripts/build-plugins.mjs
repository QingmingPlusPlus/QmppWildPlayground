import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const pluginsSrcRoot = path.join(rootDir, "plugins");
const pluginsDistRoot = path.join(rootDir, "plugins-dist");

function readManifest(pluginDir) {
  const manifestPath = path.join(pluginDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) return null;
  const raw = fs.readFileSync(manifestPath, "utf8");
  return JSON.parse(raw);
}

function resolveEntrySource(pluginDir, manifest) {
  const candidates = [
    path.join(pluginDir, "src", "index.ts"),
    path.join(pluginDir, "src", "index.js"),
    path.join(pluginDir, "index.ts"),
    path.join(pluginDir, manifest.entry || "index.js"),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export async function buildPlugin(pluginDir) {
  const manifest = readManifest(pluginDir);
  if (!manifest || !manifest.id) return;

  const entrySource = resolveEntrySource(pluginDir, manifest);
  if (!entrySource) {
    throw new Error(`Plugin "${manifest.id}" is missing an entry source file.`);
  }

  const outDir = path.join(pluginsDistRoot, manifest.id);
  fs.mkdirSync(outDir, { recursive: true });

  await build({
    configFile: false,
    logLevel: "silent",
    build: {
      outDir,
      emptyOutDir: true,
      minify: false,
      sourcemap: false,
      lib: {
        entry: entrySource,
        formats: ["es"],
        fileName: () => manifest.entry || "index.js",
      },
    },
  });

  fs.copyFileSync(
    path.join(pluginDir, "manifest.json"),
    path.join(outDir, "manifest.json")
  );

  if (manifest.style) {
    const styleSrc = path.join(pluginDir, manifest.style);
    if (fs.existsSync(styleSrc)) {
      const styleDest = path.join(outDir, manifest.style);
      fs.mkdirSync(path.dirname(styleDest), { recursive: true });
      fs.copyFileSync(styleSrc, styleDest);
    }
  }

  console.log(`[plugins] built ${manifest.id} -> plugins-dist/${manifest.id}`);
}

export async function buildAllPlugins() {
  fs.mkdirSync(pluginsDistRoot, { recursive: true });
  if (!fs.existsSync(pluginsSrcRoot)) return;

  const entries = fs.readdirSync(pluginsSrcRoot, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const pluginDir = path.join(pluginsSrcRoot, entry.name);
    if (fs.existsSync(path.join(pluginDir, "manifest.json"))) {
      await buildPlugin(pluginDir);
    }
  }
}

export function watchPlugins() {
  if (!fs.existsSync(pluginsSrcRoot)) return () => {};

  const timers = new Map();
  const watcher = fs.watch(pluginsSrcRoot, { recursive: true }, (_event, filename) => {
    if (!filename) return;
    const topDir = filename.split(/[\\/]/)[0];
    if (!topDir) return;
    const pluginDir = path.join(pluginsSrcRoot, topDir);
    if (!fs.existsSync(path.join(pluginDir, "manifest.json"))) return;

    const existing = timers.get(topDir);
    if (existing) clearTimeout(existing);
    timers.set(
      topDir,
      setTimeout(() => {
        timers.delete(topDir);
        buildPlugin(pluginDir).catch((err) => {
          console.error(`[plugins] rebuild failed for ${topDir}:`, err);
        });
      }, 120)
    );
  });

  return () => {
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
    watcher.close();
  };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const isWatch = process.argv.includes("--watch");
  await buildAllPlugins();
  if (isWatch) {
    console.log("[plugins] watching plugins/ for changes...");
    watchPlugins();
  }
}
