from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile

from ..models import JDMeta
from ..pdf_extract import PdfError, extract_pdf_text
from ..storage import NotFound, Store

router = APIRouter(prefix="/api/jds", tags=["jds"])


def _store(request: Request) -> Store:
    return request.app.state.store


def create_jd_from_upload(store: Store, title: str, data: bytes) -> JDMeta:
    title = (title or "").strip()
    if not title:
        raise HTTPException(422, "JD title is required.")
    try:
        ext = extract_pdf_text(data, "JD")
    except PdfError as e:
        raise HTTPException(422, str(e)) from e
    return store.create_jd(title, data, ext.text, ext.pages)


@router.get("")
def list_jds(request: Request) -> list[dict]:
    store = _store(request)
    usage: dict[str, int] = {}
    for c in store.list_candidates():
        usage[c.jd_id] = usage.get(c.jd_id, 0) + 1
    return [{**j.model_dump(), "candidate_count": usage.get(j.id, 0)} for j in store.list_jds()]


@router.post("", status_code=201)
async def upload_jd(request: Request, title: str = Form(...), file: UploadFile = File(...)) -> JDMeta:
    return create_jd_from_upload(_store(request), title, await file.read())


@router.get("/{jd_id}")
def get_jd(request: Request, jd_id: str) -> dict:
    store = _store(request)
    try:
        return {**store.get_jd(jd_id).model_dump(), "text": store.get_jd_text(jd_id)}
    except NotFound:
        raise HTTPException(404, "JD not found") from None


@router.delete("/{jd_id}", status_code=204)
def delete_jd(request: Request, jd_id: str) -> None:
    store = _store(request)
    users = [c.name for c in store.list_candidates() if c.jd_id == jd_id]
    if users:
        raise HTTPException(409, f"JD is used by {len(users)} candidate(s): {', '.join(users[:5])}")
    try:
        store.delete_jd(jd_id)
    except NotFound:
        raise HTTPException(404, "JD not found") from None
