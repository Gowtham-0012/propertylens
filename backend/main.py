import asyncio
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from dotenv import load_dotenv

from sqlalchemy.exc import SQLAlchemyError

load_dotenv(Path(__file__).resolve().parent.parent / ".env", override=False)

from backend.routes.library import router as library_router
from backend.routes.exports import router as exports_router
from backend.routes.auth import router as auth_router
from backend.routes.review import router as review_router
from backend.routes.analysis import router as analysis_router
from backend.routes.photos import router as photos_router
from backend.services.evidence import cleanup, initialize
from backend.routes.maps import router as maps_router


async def reap():
    while True:
        await asyncio.sleep(900)
        try:
            await asyncio.to_thread(cleanup)
        except SQLAlchemyError:
            logging.exception("Evidence cleanup failed. Will retry next interval.")


@asynccontextmanager
async def lifespan(app):
    await asyncio.to_thread(initialize)
    async with asyncio.TaskGroup() as tasks:
        task = tasks.create_task(reap())
        try:
            yield
        finally:
            task.cancel()


production_origin = os.getenv("PROPERTYLENS_ORIGIN", "").rstrip("/")
if production_origin and not production_origin.startswith("https://"):
    raise RuntimeError("Production requires an HTTPS origin")
app = FastAPI(title="PropertyLens", lifespan=lifespan, max_body_size=10 * 1024**2 + 16384,
              openapi_url=None if production_origin else "/openapi.json")
app.include_router(photos_router)
app.include_router(analysis_router)
app.include_router(library_router)
app.include_router(auth_router)
app.include_router(exports_router)
app.include_router(review_router)
app.include_router(maps_router)


@app.exception_handler(RequestValidationError)
async def validation_error(request, error):
    # Default validation details may echo raw password inputs.
    if request.url.path.startswith("/api/auth/"):
        return JSONResponse({"detail": "Check username and password requirements."}, status_code=422)
    return JSONResponse({"detail": [{"loc": e["loc"], "msg": e["msg"] if e["type"] == "value_error"
                                     else "Invalid request field."} for e in error.errors()]}, status_code=422)


@app.middleware("http")
async def private_responses(request, call_next):
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.url.path.startswith("/api/"):
        origin = request.headers.get("origin")
        # Vite can forward the API host while preserving the browser Origin.
        allowed = {f"{request.url.scheme}://{request.headers.get('host')}"}
        if request.url.hostname in ("127.0.0.1", "localhost"):
            allowed.update({"http://127.0.0.1:5181", "http://localhost:5181"})
        if production_origin:
            allowed = {production_origin}
        if ((production_origin and not origin) or (origin and origin not in allowed)
                or request.headers.get("sec-fetch-site") == "cross-site"):
            return JSONResponse({"detail": "Use the same origin."}, status_code=403)
        size = request.headers.get("content-length")
        if request.headers.get("content-type", "").split(";")[0] != "multipart/form-data":
            if request.headers.get("transfer-encoding") or (size and (not size.isdecimal() or len(size)>8 or int(size)>65536)):
                return JSONResponse({"detail": "Request too large."}, status_code=413)
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["X-Robots-Tag"] = "noindex, nofollow"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        response.headers["Cache-Control"] = "private, no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.get("/api/health")
def health():
    return {"service": "PropertyLens", "status": "ok"}
