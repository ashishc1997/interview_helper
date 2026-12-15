from __future__ import annotations

import logging
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import ROOT_DIR, AppConfig, api_key, get_config
from .generator import call_log_path
from .llm.call_log import CallLog
from .routers import candidates, jds
from .storage import Store

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("interview_helper")

FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"


def _recover_interrupted(store: Store) -> None:
    """Generations don't survive a restart; mark them failed so the UI offers Retry."""
    for m in store.list_candidates():
        if m.status in ("pending", "generating"):
            m.status, m.error = "failed", "Generation was interrupted (server restarted). Click Retry."
            store.save_candidate(m)


def create_app(cfg: AppConfig | None = None, dist: Path = FRONTEND_DIST) -> FastAPI:
    cfg = cfg or get_config()
    app = FastAPI(title="Interview Helper")
    app.state.config = cfg
    app.state.store = Store(cfg.resolved_data_dir())
    _recover_interrupted(app.state.store)

    app.include_router(jds.router)
    app.include_router(candidates.router)

    @app.get("/api/health")
    def health() -> dict:
        llm = cfg.llm
        return {
            "status": "ok",
            "primary": {
                "provider": llm.primary.provider,
                "model": llm.primary.model,
                "key_configured": api_key(llm.primary.provider) is not None,
            },
            "fallback": None
            if not llm.fallback
            else {
                "provider": llm.fallback.provider,
                "model": llm.fallback.model,
                "enabled": llm.fallback.enabled,
                "key_configured": api_key(llm.fallback.provider) is not None,
            },
        }

    @app.get("/api/usage")
    def usage(recent: int = 100) -> dict:
        """LLM call log summary: totals, per-model breakdown and the most recent calls."""
        report = CallLog(call_log_path(app.state.store)).report(recent=max(1, min(recent, 1000)))
        return report.model_dump() | {"log_file": str(call_log_path(app.state.store))}

    if (dist / "index.html").exists():
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa(full_path: str, request: Request):
            if full_path.startswith("api/"):
                return JSONResponse({"detail": "Not Found"}, status_code=404)
            f = (dist / full_path).resolve()
            if full_path and f.is_file() and dist.resolve() in f.parents:
                return FileResponse(f)
            return FileResponse(dist / "index.html")
    else:
        @app.get("/", include_in_schema=False)
        def no_frontend():
            return JSONResponse(
                {"detail": "Frontend not built. Run: cd frontend && npm install && npm run build"}
            )

    return app


# Run with: uvicorn app.main:create_app --factory
