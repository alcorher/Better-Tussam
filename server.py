"""Static app server plus a narrow same-origin proxy for TUSSAM bus positions.

Run with: python server.py
The upstream buses endpoint is unofficial and may change or be unavailable.
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlsplit
from urllib.request import Request, urlopen
from datetime import datetime
import json
import re

ROOT = Path(__file__).resolve().parent
HOST = "reddelineas.tussam.es"
PORT = 5173


class AppHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".md": "text/markdown; charset=utf-8",
        ".webmanifest": "application/manifest+json; charset=utf-8",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        path = unquote(urlsplit(self.path).path).strip("/")
        parts = path.split("/")
        if len(parts) == 3 and parts[:2] == ["proxy", "buses"]:
            line = parts[2].upper()
            if not re.fullmatch(r"[A-Z0-9]{1,4}", line):
                self._json(400, {"detail": "Código de línea no válido"})
                return
            if line.isdigit():
                line = line.zfill(2)
            self._proxy_buses(line)
            return
        if len(parts) == 4 and parts[:2] == ["proxy", "nodos-linea"]:
            line, direction = parts[2].upper(), parts[3]
            if not re.fullmatch(r"[A-Z0-9]{1,4}", line) or direction not in {"1", "2"}:
                self._json(400, {"detail": "Línea o sentido no válido"})
                return
            if line.isdigit():
                line = line.zfill(2)
            stamp = datetime.now().astimezone().strftime("%d-%m-%YT%H:%M:%S")
            self._proxy_line_stops(line, direction, stamp)
            return
        super().do_GET()

    def _proxy_buses(self, line):
        url = f"https://{HOST}/api/infotus-ui/buses/{line}"
        request = Request(url, headers={"Accept": "application/json", "User-Agent": "TUSSAM-Sevilla-map/1.0"})
        try:
            with urlopen(request, timeout=12) as response:
                payload = response.read(2_000_001)
                if len(payload) > 2_000_000:
                    self._json(502, {"detail": "Respuesta del servicio demasiado grande"})
                    return
                data = json.loads(payload.decode("utf-8-sig"))
                self._json(200, data, cache_seconds=8)
        except HTTPError as exc:
            self._json(502, {"detail": f"El servicio de autobuses respondió HTTP {exc.code}"})
        except (URLError, TimeoutError, OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            self._json(502, {"detail": f"No se pudieron consultar las posiciones: {exc.__class__.__name__}"})

    def _proxy_line_stops(self, line, direction, stamp):
        url = f"https://{HOST}/API/infotus-ui/nodosLinea/{line}/{direction}/{stamp}"
        request = Request(url, headers={"Accept": "application/json", "User-Agent": "Better-TUSSAM/1.0"})
        try:
            with urlopen(request, timeout=12) as response:
                payload = response.read(2_000_001)
                if len(payload) > 2_000_000:
                    self._json(502, {"detail": "Respuesta del servicio demasiado grande"})
                    return
                data = json.loads(payload.decode("utf-8-sig"))
                self._json(200, data, cache_seconds=45)
        except HTTPError as exc:
            self._json(502, {"detail": f"El servicio de paradas respondió HTTP {exc.code}"})
        except (URLError, TimeoutError, OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            self._json(502, {"detail": f"No se pudieron consultar las paradas: {exc.__class__.__name__}"})

    def _json(self, status, data, cache_seconds=0):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", f"public, max-age={cache_seconds}" if cache_seconds else "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), AppHandler)
    print(f"App TUSSAM disponible en http://localhost:{PORT}")
    print("API de líneas/paradas: configura tu instancia en los ajustes de la app.")
    print("Pasarela de posiciones: /proxy/buses/{LINEA} (proxy local; servicio upstream no oficial).")
    print("Pasarela de paradas por sentido: /proxy/nodos-linea/{LINEA}/{1|2}.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor detenido.")
    finally:
        server.server_close()
