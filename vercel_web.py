"""Static Better TUSSAM frontend service for Vercel Services."""

from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles


WEB_ROOT = Path(__file__).resolve().parent / "dist"
if not (WEB_ROOT / "index.html").is_file():
    raise RuntimeError(f"No se encontró el frontend compilado de Vercel: {WEB_ROOT}")

app = FastAPI(title="Better TUSSAM Web")
app.mount("/", StaticFiles(directory=str(WEB_ROOT), html=True), name="web")
