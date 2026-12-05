"""Vercel adapter for the API-TUSSAM submodule and its live-data proxies."""

from __future__ import annotations

import json
import os
import re
import shutil
import sys
import tempfile
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
from fastapi import FastAPI, HTTPException, Response


PROJECT_ROOT = Path(__file__).resolve().parent
API_ROOT = PROJECT_ROOT / "API-TUSSAM"
DATABASE_SOURCE = API_ROOT / "data" / "tussam.db"
DEPLOYMENT_KEY = os.getenv("VERCEL_GIT_COMMIT_SHA", "local")[:16]
RUNTIME_ROOT = Path(tempfile.gettempdir()) / "better-tussam" / DEPLOYMENT_KEY

if not DATABASE_SOURCE.is_file():
    raise RuntimeError(f"No se encontró la base de datos incluida: {DATABASE_SOURCE}")

RUNTIME_ROOT.mkdir(parents=True, exist_ok=True)
RUNTIME_DATABASE = RUNTIME_ROOT / "data" / "tussam.db"
RUNTIME_DATABASE.parent.mkdir(parents=True, exist_ok=True)
if not RUNTIME_DATABASE.exists():
    shutil.copy2(DATABASE_SOURCE, RUNTIME_DATABASE)

# API-TUSSAM usa una ruta SQLite relativa al directorio de trabajo. En Vercel
# copiamos el catálogo versionado a /tmp para que las escrituras de caché y las
# migraciones de arranque nunca intenten modificar el checkout de solo lectura.
os.chdir(RUNTIME_ROOT)
os.environ["APP_ENV"] = "production"
os.environ["SYNC_ENABLED"] = "false"
sys.path.insert(0, str(API_ROOT))

from app.main import app as tussam_api  # noqa: E402
from app.services.tussam import tussam_service  # noqa: E402


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with tussam_api.router.lifespan_context(tussam_api):
        yield


app = FastAPI(title="Better TUSSAM API", lifespan=lifespan)

UPSTREAM = "https://reddelineas.tussam.es"
TUSSAM_EDGE_API = os.getenv("TUSSAM_EDGE_API", "").rstrip("/")
LINE_PATTERN = re.compile(r"^[A-Z0-9]{1,4}$")

# Vercel functions salen por IPs de centro de datos que TUSSAM bloquea. Si se
# configura el Worker gratuito de Cloudflare, se usa como pasarela de salida.
if TUSSAM_EDGE_API:
    tussam_service.base_url = TUSSAM_EDGE_API


def normalize_line(value: str) -> str:
    line = value.upper()
    if not LINE_PATTERN.fullmatch(line):
        raise HTTPException(status_code=400, detail="Código de línea no válido")
    return line.zfill(2) if line.isdigit() else line


async def proxy_json(url: str, response: Response, description: str) -> dict:
    try:
        async with httpx.AsyncClient(timeout=12) as client:
            upstream = await client.get(
                url,
                headers={"Accept": "application/json", "User-Agent": "Better-TUSSAM/1.0"},
            )
        if upstream.status_code >= 400:
            raise HTTPException(
                status_code=502,
                detail=f"El servicio de {description} respondió HTTP {upstream.status_code}",
            )
        payload = upstream.json()
    except HTTPException:
        raise
    except (httpx.HTTPError, json.JSONDecodeError, ValueError) as exc:
        raise HTTPException(
            status_code=502,
            detail=f"No se pudieron consultar {description}: {exc.__class__.__name__}",
        ) from exc
    response.headers["Cache-Control"] = "public, max-age=8" if description == "autobuses" else "public, max-age=45"
    return payload


@app.get("/proxy/buses/{line}")
@app.get("/api/proxy/buses/{line}")
async def bus_positions(line: str, response: Response):
    number = normalize_line(line)
    base = TUSSAM_EDGE_API or UPSTREAM
    return await proxy_json(f"{base}/api/infotus-ui/buses/{number}", response, "autobuses")


@app.get("/proxy/nodos-linea/{line}/{direction}")
@app.get("/api/proxy/nodos-linea/{line}/{direction}")
async def line_stops(line: str, direction: int, response: Response):
    number = normalize_line(line)
    if direction not in (1, 2):
        raise HTTPException(status_code=400, detail="El sentido debe ser 1 o 2")
    stamp = datetime.now(ZoneInfo("Europe/Madrid")).strftime("%d-%m-%YT%H:%M:%S")
    base = TUSSAM_EDGE_API or UPSTREAM
    url = f"{base}/API/infotus-ui/nodosLinea/{number}/{direction}/{stamp}"
    return await proxy_json(url, response, "paradas de línea")


# Las rutas de proxy con prefijo /api se registran antes de montar la aplicación
# original; el resto de solicitudes /api/* se despachan a API-TUSSAM.
app.mount("/api", tussam_api)
