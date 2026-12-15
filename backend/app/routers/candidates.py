from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse

from ..generator import check_input_size, generate_for_candidate, input_hash
from ..models import CandidateMeta, InterviewRecord, now_iso
from ..pdf_extract import PdfError, extract_pdf_text
from ..scoring import summarize
from ..storage import NotFound, Store, new_id
from .jds import create_jd_from_upload

router = APIRouter(prefix="/api/candidates", tags=["candidates"])


def _store(request: Request) -> Store:
    return request.app.state.store


def _get_meta(store: Store, cand_id: str) -> CandidateMeta:
    try:
        return store.get_candidate(cand_id)
    except NotFound:
        raise HTTPException(404, "Candidate not found") from None


@router.get("")
def list_candidates(request: Request, q: str = "") -> list[dict]:
    store = _store(request)
    out = []
    for m in store.list_candidates():
        if q and q.lower() not in m.name.lower():
            continue
        row = m.model_dump()
        rec = store.get_interview(m.id)
        row["interview_status"] = rec.status
        row["verdict"] = rec.verdict
        row["average"] = None
        if m.status == "ready" and rec.status != "not_started":
            qs = store.get_questions(m.id)
            if qs:
                row["average"] = summarize(qs, rec).average
        out.append(row)
    return out


@router.post("", status_code=202)
async def create_candidate(
    request: Request,
    background: BackgroundTasks,
    name: str = Form(...),
    cv: UploadFile = File(...),
    jd_id: str | None = Form(None),
    jd_title: str | None = Form(None),
    jd_file: UploadFile | None = File(None),
    force: bool = Form(False),
):
    store = _store(request)
    cfg = request.app.state.config
    name = name.strip()
    if not name:
        raise HTTPException(422, "Candidate name is required.")

    cv_bytes = await cv.read()
    try:
        cv_text = extract_pdf_text(cv_bytes, "CV").text
    except PdfError as e:
        raise HTTPException(422, str(e)) from e

    if jd_file is not None and jd_file.filename:
        jd = create_jd_from_upload(store, jd_title or "", await jd_file.read())
    elif jd_id:
        try:
            jd = store.get_jd(jd_id)
        except NotFound:
            raise HTTPException(404, "Selected JD not found.") from None
    else:
        raise HTTPException(422, "Select a JD from the library or upload a new one.")

    jd_text = store.get_jd_text(jd.id)
    try:
        check_input_size(cfg, cv_text, jd_text)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e

    h = input_hash(cv_text, jd_text)
    if not force:
        dup = store.find_by_hash(h)
        if dup:
            return JSONResponse(
                status_code=409,
                content={"detail": "duplicate", "existing": dup.model_dump()},
            )

    meta = CandidateMeta(
        id=new_id(name), name=name, jd_id=jd.id, jd_title=jd.title, created_at=now_iso(), input_hash=h
    )
    store.create_candidate(meta, cv_bytes, cv_text)
    background.add_task(generate_for_candidate, store, cfg, meta.id)
    return meta.model_dump()


@router.get("/{cand_id}")
def get_candidate(request: Request, cand_id: str) -> dict:
    store = _store(request)
    meta = _get_meta(store, cand_id)
    qs = store.get_questions(cand_id)
    return {
        "meta": meta.model_dump(),
        "questions": qs.model_dump() if qs else None,
        "interview": store.get_interview(cand_id).model_dump(),
    }


@router.post("/{cand_id}/generate", status_code=202)
def retry_generation(request: Request, cand_id: str, background: BackgroundTasks) -> dict:
    store = _store(request)
    meta = _get_meta(store, cand_id)
    if meta.status in ("ready", "generating"):
        raise HTTPException(409, f"Generation is already {meta.status}.")
    meta.status, meta.error = "pending", None
    store.save_candidate(meta)
    background.add_task(generate_for_candidate, store, request.app.state.config, cand_id)
    return meta.model_dump()


@router.delete("/{cand_id}", status_code=204)
def delete_candidate(request: Request, cand_id: str) -> None:
    try:
        _store(request).delete_candidate(cand_id)
    except NotFound:
        raise HTTPException(404, "Candidate not found") from None


@router.put("/{cand_id}/interview")
def save_interview(request: Request, cand_id: str, rec: InterviewRecord) -> dict:
    store = _store(request)
    _get_meta(store, cand_id)
    qs = store.get_questions(cand_id)
    if qs is None:
        raise HTTPException(409, "Questions are not ready yet.")
    valid = {q.id for q in qs.questions}
    unknown = set(rec.responses) - valid
    if unknown:
        raise HTTPException(422, f"Unknown question ids: {sorted(unknown)}")
    for qid, r in rec.responses.items():
        if r.state == "rated" and r.rating is None:
            raise HTTPException(422, f"{qid} is marked rated but has no rating.")
        if r.state != "rated":
            r.rating = None

    prev = store.get_interview(cand_id)
    rec.started_at = prev.started_at
    rec.completed_at = prev.completed_at
    if rec.status != "not_started" and not rec.started_at:
        rec.started_at = now_iso()
    if rec.status == "completed" and prev.status != "completed":
        rec.completed_at = now_iso()
    if rec.status != "completed":
        rec.completed_at = None
    store.save_interview(cand_id, rec)
    return {"interview": rec.model_dump(), "summary": summarize(qs, rec).model_dump()}


@router.get("/{cand_id}/summary")
def get_summary(request: Request, cand_id: str) -> dict:
    store = _store(request)
    meta = _get_meta(store, cand_id)
    qs = store.get_questions(cand_id)
    if qs is None:
        raise HTTPException(409, "Questions are not ready yet.")
    return summarize(qs, store.get_interview(cand_id)).model_dump() | {"name": meta.name}
