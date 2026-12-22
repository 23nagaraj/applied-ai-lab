// Local stand-in for Vercel: serves public/ and routes /api/<name> to api/<name>.js.
// Run:  MOCK_PROVIDERS=1 DEMO_PAYMENTS=1 PACKS_JSON='[...]' node test/dev-server.js
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json" };
const port = Number(process.env.PORT || 3000);

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith("/api/")) {
      const name = url.pathname.slice(5).replace(/[^a-z-]/g, "");
      const file = path.join(root, "api", name + ".js");
      if (!fs.existsSync(file)) { res.statusCode = 404; return res.end("{}"); }
      const mod = await import(pathToFileURL(file).href);
      return await mod.default(req, res);
    }
    const p = url.pathname === "/" ? "/index.html" : url.pathname;
    const file = path.join(root, "public", path.normalize(p).replace(/^(\.\.[/\\])+/, ""));
    if (!file.startsWith(path.join(root, "public")) || !fs.existsSync(file)) { res.statusCode = 404; return res.end("not found"); }
    res.setHeader("content-type", types[path.extname(file)] || "application/octet-stream");
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e);
    res.statusCode = 500; res.end(JSON.stringify({ error: "server error" }));
  }
}).listen(port, () => console.log(`http://localhost:${port}`));
