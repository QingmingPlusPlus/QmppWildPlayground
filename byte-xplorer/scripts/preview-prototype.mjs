import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const prototypeDir = path.join(rootDir, "doc", "prototype");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

function readArg(name) {
  const args = process.argv.slice(2);
  const flag = args.indexOf(`--${name}`);
  if (flag !== -1 && args[flag + 1] && !args[flag + 1].startsWith("--")) {
    return args[flag + 1];
  }
  const inline = args.find((arg) => arg.startsWith(`--${name}=`));
  return inline ? inline.slice(name.length + 3) : undefined;
}

function hasFlag(name) {
  return process.argv.slice(2).includes(`--${name}`);
}

function resolvePort() {
  const raw = readArg("port") || process.env.PORT || "4174";
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port: ${raw}`);
  }
  return port;
}

function resolveRequestFile(urlPath) {
  let pathname = "/";
  try {
    pathname = decodeURIComponent(new URL(urlPath, "http://127.0.0.1").pathname);
  } catch {
    return null;
  }

  const relative = pathname.replace(/^\/+/, "");
  const target = path.resolve(prototypeDir, relative);
  const inside =
    target === prototypeDir || target.startsWith(prototypeDir + path.sep);
  if (!inside) return null;

  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    return path.join(target, "index.html");
  }
  return target;
}

function openInBrowser(url) {
  const child =
    process.platform === "win32"
      ? spawn("cmd", ["/c", "start", "", url], { stdio: "ignore", windowsHide: true })
      : process.platform === "darwin"
        ? spawn("open", [url], { stdio: "ignore" })
        : spawn("xdg-open", [url], { stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Cache-Control": "no-cache",
    ...headers,
  });
  res.end(body);
}

if (!fs.existsSync(path.join(prototypeDir, "index.html"))) {
  console.error(`[prototype] missing ${path.relative(rootDir, prototypeDir)}/index.html`);
  process.exit(1);
}

const port = resolvePort();
const host = readArg("host") || "127.0.0.1";

const server = http.createServer((req, res) => {
  if (!req.url || (req.method !== "GET" && req.method !== "HEAD")) {
    send(res, 405, "Method Not Allowed", { "Content-Type": "text/plain; charset=utf-8" });
    return;
  }

  const filePath = resolveRequestFile(req.url);
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    send(res, 404, "Not Found", { "Content-Type": "text/plain; charset=utf-8" });
    return;
  }

  const type = MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": type,
    "Cache-Control": "no-cache",
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`[prototype] port ${port} is already in use`);
  } else {
    console.error("[prototype]", err);
  }
  process.exit(1);
});

server.listen(port, host, () => {
  const url = `http://${host}:${port}/`;
  console.log(`[prototype] serving doc/prototype at ${url}`);
  if (!hasFlag("no-open")) openInBrowser(url);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
