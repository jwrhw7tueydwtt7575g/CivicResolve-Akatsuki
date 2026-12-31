import { tileOrigin } from "../../packages/design/tileOrigin.mjs";
const tileHost = tileOrigin(
  process.env.VITE_MAP_TILE_URL ?? process.env.MAP_TILE_URL,
);
import { createServer, request } from "node:http";
import { DatabaseSync } from "node:sqlite";
import {
  existsSync,
  readdirSync,
  createReadStream,
  statSync,
  mkdirSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { join, extname, dirname } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { render } from "./site.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const dbPath =
  process.env.SITE_INBOX || join(root, ".cache/site-inbox/messages.sqlite");
process.umask(0o077);
mkdirSync(dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(
  "CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, created TEXT DEFAULT CURRENT_TIMESTAMP, email TEXT, topic TEXT, message TEXT) STRICT",
);
if (process.argv.includes("--inbox")) {
  for (const row of db
    .prepare("SELECT * FROM messages ORDER BY created DESC")
    .iterate())
    console.log(JSON.stringify(row));
  db.close();
  process.exit(0);
}
const assets = new Map();
const types = {
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".txt": "text/plain",
};
function addDir(prefix, dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory())
      addDir(prefix + entry.name + "/", join(dir, entry.name));
    if (entry.isFile() && types[extname(entry.name)])
      assets.set(prefix + entry.name, join(dir, entry.name));
  }
}
addDir("/", join(root, "apps/site/public"));
addDir("/app/", join(root, "apps/desktop/dist"));
assets.set("/app/", assets.get("/app/index.html"));
assets.set("/logo.svg", join(root, "packages/design/civicresolve.svg"));
for (const name of ["chat", "join", "district", "thread"])
  assets.set(
    "/" + name + ".jpg",
    join(root, "../../03_Demo/Screenshots", name + ".jpg"),
  );
const installers = {
  android: [
    "apps/mobile/android/app/build/outputs/apk/release/app-release.apk",
    "CivicResolve-Android-preview.apk",
  ],
  linux: [
    "apps/desktop/release/CivicResolve-demo-0.1.0-x86_64.AppImage",
    "CivicResolve-Linux-x86_64.AppImage",
  ],
  deb: [
    "apps/desktop/release/CivicResolve-demo-0.1.0-amd64.deb",
    "CivicResolve-Linux-amd64.deb",
  ],
};
const downloads = {};
for (const [key, [path, name]] of Object.entries(installers)) {
  const file = join(root, path);
  if (!existsSync(file)) continue;
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  const route = "/downloads/" + name;
  assets.set(route, file);
  downloads[key] = {
    route,
    name,
    hash: hash.digest("hex"),
    mb: Math.ceil(statSync(file).size / 1e6),
  };
}
const limits = new Map();
const host = "127.0.0.1",
  port = Number(process.env.PORT || 4173);
const siteOrigins = new Set([
  "http://" + host + ":" + port,
  "http://localhost:" + port,
  ...(process.env.SITE_ORIGIN ? [process.env.SITE_ORIGIN] : []),
]);
function originAllowed(req) {
  const origin = req.headers.origin;
  if (origin) return siteOrigins.has(origin);
  // No-JS form posts from same-origin pages may omit Origin; only allow when
  // the browser marks the request same-origin and the referrer is ours.
  if (req.headers["sec-fetch-site"] !== "same-origin") return false;
  try {
    return siteOrigins.has(new URL(req.headers.referer || "").origin);
  } catch {
    return false;
  }
}
function remoteAddress(req) {
  const raw = req.socket.remoteAddress || "unknown";
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}
async function contact(req, res) {
  const form = (req.headers["content-type"] || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const isJson = form === "application/json";
  const isForm = form === "application/x-www-form-urlencoded";
  const wantsHtml = isForm && (req.headers.accept || "").includes("text/html");
  const reply = (code, result = {}) => {
    res.writeHead(code, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(result));
  };
  const html = (code, text, headers = {}) => {
    res.writeHead(code, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      ...headers,
    });
    res.end(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CivicResolve</title><p>' +
        text +
        ' <a href="/#contact">Back</a></p>',
    );
  };
  const reject = (code, result = {}) =>
    wantsHtml ? html(code, "Message could not be sent.") : reply(code, result);
  if (!originAllowed(req)) return reply(403);
  if (!isJson && !isForm) return reply(403);
  const declared = req.headers["content-length"];
  if (
    declared !== undefined &&
    (!/^\d+$/.test(declared) ||
      Number(declared) <= 0 ||
      Number(declared) > 12000)
  )
    return reject(413);
  let body = "";
  try {
    let total = 0;
    req.setEncoding("utf8");
    for await (const chunk of req) {
      total += Buffer.byteLength(chunk);
      if (total > 12000) return reject(413);
      body += chunk;
    }
  } catch {
    return reject(400);
  }
  if (!body) return reject(413);
  let data;
  try {
    data = isJson
      ? JSON.parse(body)
      : Object.fromEntries(new URLSearchParams(body));
  } catch {
    return reject(400);
  }
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    typeof data.email !== "string" ||
    typeof data.message !== "string" ||
    !["support", "feedback", "partnership"].includes(data.topic)
  )
    return reject(422);
  const email = data.email.trim(),
    message = data.message.trim();
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    message.length < 10 ||
    message.length > 2000
  )
    return reject(422);
  const ip = remoteAddress(req);
  const now = Date.now();
  for (const [key, limit] of limits) if (limit.until < now) limits.delete(key);
  const bucket = limits.get(ip) ?? { n: 0, until: now + 60000 };
  limits.set(ip, bucket);
  if (++bucket.n > 5) {
    const wait = Math.max(1, Math.ceil((bucket.until - now) / 1000));
    if (wantsHtml) {
      return html(429, "Too many messages. Try again later.", {
        "Retry-After": String(wait),
      });
    }
    res.setHeader("Retry-After", String(wait));
    return reply(429);
  }
  const id = randomUUID();
  db.prepare(
    "INSERT INTO messages(id,email,topic,message) VALUES(?,?,?,?)",
  ).run(id, email, data.topic, message);
  if (wantsHtml) {
    return html(303, "Message received.", {
      Location: "/?sent=" + id.slice(0, 8) + "#contact",
    });
  }
  reply(201, { id });
}
function isSafeApiUrl(raw) {
  if (!raw || raw.includes("\\")) return false;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return false;
  }
  if (
    decoded.includes("\\") ||
    decoded.includes("\0") ||
    /(?:^|\/)\.\.(?:\/|$|\?)/.test(decoded) ||
    /%2e|%2f|%5c/i.test(raw)
  )
    return false;
  return true;
}
function api(req, res, targetPath = req.url) {
  const headers = {};
  for (const name of [
    "content-type",
    "content-length",
    "authorization",
    "accept",
  ])
    if (req.headers[name]) headers[name] = req.headers[name];
  const isStream = targetPath.startsWith("/api/v1/events/stream");
  const upstream = request(
    {
      host,
      port: Number(process.env.SITE_API_PORT || 8741),
      method: req.method,
      path: targetPath,
      headers,
    },
    (response) => {
      response.on("error", () => res.destroy());
      res.writeHead(response.statusCode, {
        "Content-Type": response.headers["content-type"] || "application/json",
        "Cache-Control": "no-store",
        ...(response.headers["retry-after"]
          ? { "Retry-After": response.headers["retry-after"] }
          : {}),
      });
      response.pipe(res);
    },
  );
  upstream.setTimeout(isStream ? 90000 : 30000, () => {
    upstream.destroy(new Error("upstream timeout"));
  });
  upstream.on("error", () => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(502, { "Content-Type": "application/json" });
    res.end('{"detail":"CivicResolve API unavailable"}');
  });
  req.on("error", () => upstream.destroy());
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
}
const server = createServer(async (req, res) => {
  try {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    const url = new URL(req.url, "http://localhost");
    const path = url.pathname;
    if (
      path.startsWith("/api/v1/") &&
      req.url.startsWith("/api/v1/") &&
      ["GET", "POST", "PUT"].includes(req.method)
    ) {
      if (!isSafeApiUrl(req.url)) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end('{"detail":"invalid path"}');
      }
      return api(req, res, path + url.search);
    }
    if (req.method === "GET" && path === "/health/models" && !url.search)
      return api(req, res, "/health/models");
    if (path === "/contact" && req.method === "POST")
      return await contact(req, res);
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405);
      return res.end();
    }
    if (path === "/") {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
      });
      return res.end(render(url.searchParams.get("lang"), downloads));
    }
    if (path.startsWith("/app/"))
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' blob: data:" +
          (tileHost ? " " + tileHost : "") +
          "; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
      );
    if (path === "/app") {
      res.writeHead(308, { Location: "/app/" });
      return res.end();
    }
    if (path === "/downloads/SHA256SUMS.txt") {
      res.setHeader("Content-Type", "text/plain");
      return res.end(
        Object.values(downloads)
          .map((d) => d.hash + "  " + d.name + "\n")
          .join(""),
      );
    }
    // A desktop rebuild changes hashed asset names while this preview stays up.
    // Resolve only flat Vite assets, keeping the rest of the site allowlisted.
    let file = assets.get(path);
    if (
      !file &&
      /^\/app\/assets\/[a-zA-Z0-9_.-]+$/.test(path) &&
      types[extname(path)]
    ) {
      const candidate = join(
        root,
        "apps/desktop/dist/assets",
        path.slice("/app/assets/".length),
      );
      if (statSync(candidate, { throwIfNoEntry: false })?.isFile())
        file = candidate;
    }
    if (!file || !existsSync(file)) {
      res.writeHead(404);
      return res.end("Not found");
    }
    const size = statSync(file).size;
    if (path.startsWith("/downloads/"))
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="' + path.split("/").at(-1) + '"',
      );
    res.writeHead(200, {
      "Content-Type": types[extname(file)] || "application/octet-stream",
      "Content-Length": size,
    });
    if (req.method === "HEAD") return res.end();
    createReadStream(file)
      .on("error", () => res.destroy())
      .pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end("Unable to process request");
  }
});
server.listen(port, host, () => {
  const bound = server.address().port;
  const address = "http://" + host + ":" + bound;
  siteOrigins.add(address);
  siteOrigins.add("http://localhost:" + bound);
  console.log("CivicResolve • " + address);
});
