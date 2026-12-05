const TUSSAM_ORIGIN = 'https://reddelineas.tussam.es';
const LINE = /^[A-Z0-9]{1,4}$/;
const STOP = /^\d{1,7}$/;
const TIMESTAMP = /^\d{2}-\d{2}-\d{4}T\d{2}:\d{2}:\d{2}$/;

function corsHeaders(origin, allowedOrigin) {
  const headers = new Headers({
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept, Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  });
  if (origin && (allowedOrigin === '*' || origin === allowedOrigin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  }
  return headers;
}

function upstreamPath(path) {
  let match = path.match(/^\/api\/infotus-ui\/buses\/([A-Z0-9]{1,4})$/i);
  if (match && LINE.test(match[1].toUpperCase())) {
    return `/api/infotus-ui/buses/${match[1].toUpperCase()}`;
  }

  match = path.match(/^\/API\/infotus-ui\/tiempos\/(\d{1,7})$/);
  if (match && STOP.test(match[1])) return path;

  match = path.match(/^\/API\/infotus-ui\/nodosLinea\/([A-Z0-9]{1,4})\/([12])\/(\d{2}-\d{2}-\d{4}T\d{2}:\d{2}:\d{2})$/i);
  if (match && LINE.test(match[1].toUpperCase()) && TIMESTAMP.test(match[3])) {
    return `/API/infotus-ui/nodosLinea/${match[1].toUpperCase()}/${match[2]}/${match[3]}`;
  }

  match = path.match(/^\/API\/infotus-ui\/lineas\/(\d{2}-\d{2}-\d{4}T\d{2}:\d{2}:\d{2})$/);
  if (match && TIMESTAMP.test(match[1])) return path;
  return null;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const headers = corsHeaders(origin, env.ALLOWED_ORIGIN || '');

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'GET') return Response.json({ detail: 'Método no permitido' }, { status: 405, headers });

    const url = new URL(request.url);
    if (url.pathname === '/health') return Response.json({ ok: true }, { headers });
    let decodedPath;
    try { decodedPath = decodeURIComponent(url.pathname); }
    catch { return Response.json({ detail: 'Ruta no válida' }, { status: 400, headers }); }
    const path = upstreamPath(decodedPath);
    if (!path) return Response.json({ detail: 'Ruta no permitida' }, { status: 404, headers });

    try {
      const upstream = await fetch(`${TUSSAM_ORIGIN}${path}${url.search}`, {
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'es-ES,es;q=0.9',
          Referer: `${TUSSAM_ORIGIN}/`,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        },
        cf: { cacheTtl: 0, cacheEverything: false },
      });
      const responseHeaders = new Headers(headers);
      responseHeaders.set('Content-Type', upstream.headers.get('Content-Type') || 'application/json; charset=utf-8');
      responseHeaders.set('Cache-Control', 'no-store');
      return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
    } catch {
      return Response.json({ detail: 'TUSSAM no está disponible en este momento' }, { status: 502, headers });
    }
  },
};
