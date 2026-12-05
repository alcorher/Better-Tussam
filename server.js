const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = __dirname;
const port = 5173;
const upstreamHost = "reddelineas.tussam.es";
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function sendJson(response, status, value, cacheSeconds = 0) {
  const body = Buffer.from(JSON.stringify(value), "utf8");
  response.writeHead(status, {
    "Cache-Control": cacheSeconds ? `public, max-age=${cacheSeconds}` : "no-store",
    "Content-Length": body.length,
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(body);
}

async function proxyBusPositions(line, response) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const upstream = await fetch(
      `https://${upstreamHost}/api/infotus-ui/buses/${line}`,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "TUSSAM-Sevilla-map/1.0",
        },
        signal: controller.signal,
      },
    );

    if (!upstream.ok) {
      sendJson(response, 502, {
        detail: `El servicio de autobuses respondió HTTP ${upstream.status}`,
      });
      return;
    }

    const reader = upstream.body.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2_000_000) {
        await reader.cancel();
        sendJson(response, 502, {
          detail: "Respuesta del servicio demasiado grande",
        });
        return;
      }
      chunks.push(Buffer.from(value));
    }

    const payload = Buffer.concat(chunks)
      .toString("utf8")
      .replace(/^\uFEFF/, "");
    sendJson(response, 200, JSON.parse(payload), 8);
  } catch (error) {
    sendJson(response, 502, {
      detail: `No se pudieron consultar las posiciones: ${error.name}`,
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function proxyLineStops(line, direction, response) {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  const stamp = `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const upstream = await fetch(
      `https://${upstreamHost}/API/infotus-ui/nodosLinea/${line}/${direction}/${stamp}`,
      { headers: { Accept: "application/json", "User-Agent": "Better-TUSSAM/1.0" }, signal: controller.signal },
    );
    if (!upstream.ok) {
      sendJson(response, 502, { detail: `El servicio de paradas respondió HTTP ${upstream.status}` });
      return;
    }
    const payload = await upstream.text();
    if (Buffer.byteLength(payload, "utf8") > 2_000_000) {
      sendJson(response, 502, { detail: "Respuesta del servicio demasiado grande" });
      return;
    }
    sendJson(response, 200, JSON.parse(payload.replace(/^\uFEFF/, "")), 45);
  } catch (error) {
    sendJson(response, 502, { detail: `No se pudieron consultar las paradas: ${error.name}` });
  } finally {
    clearTimeout(timeout);
  }
}

const server = http.createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname)
      .replace(/^\/+|\/+$/g, "");
  } catch {
    response.writeHead(400);
    response.end("Invalid URL");
    return;
  }

  const parts = pathname.split("/");
  if (parts.length === 3 && parts[0] === "proxy" && parts[1] === "buses") {
    let line = parts[2].toUpperCase();
    if (!/^[A-Z0-9]{1,4}$/.test(line)) {
      sendJson(response, 400, { detail: "Código de línea no válido" });
      return;
    }
    if (/^\d+$/.test(line)) line = line.padStart(2, "0");
    proxyBusPositions(line, response);
    return;
  }
  if (parts.length === 4 && parts[0] === "proxy" && parts[1] === "nodos-linea") {
    let line = parts[2].toUpperCase();
    const direction = parts[3];
    if (!/^[A-Z0-9]{1,4}$/.test(line) || !["1", "2"].includes(direction)) {
      sendJson(response, 400, { detail: "Línea o sentido no válido" });
      return;
    }
    if (/^\d+$/.test(line)) line = line.padStart(2, "0");
    proxyLineStops(line, direction, response);
    return;
  }

  const relativePath = pathname || "index.html";
  const file = path.resolve(root, relativePath);
  if (file !== root && !file.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(file, (error, data) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    response.writeHead(200, {
      "Content-Length": data.length,
      "Content-Type": mimeTypes[path.extname(file)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(request.method === "HEAD" ? undefined : data);
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`TUSSAM app y proxy de buses disponibles en http://localhost:${port}`);
  console.log("Proxy de paradas por sentido disponible en /proxy/nodos-linea/{LINEA}/{1|2}");
});

server.on("error", (error) => {
  console.error(`No se pudo iniciar el servidor: ${error.message}`);
  process.exitCode = 1;
});
