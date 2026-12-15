"""Local JSON-file store under data/. Every write is atomic (temp file + os.replace)."""

from __future__ import annotations

import os
import re
import secrets
import shutil
import tempfile
import threading
from pathlib import Path
from typing import TypeVar

from pydantic import BaseModel

from .models import CandidateMeta, InterviewRecord, JDMeta, QuestionSet, now_iso

M = TypeVar("M", bound=BaseModel)

_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,80}$")


class NotFound(Exception):
    pass


def slugify(text: str, max_len: int = 40) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return (s[:max_len].rstrip("-")) or "item"


def new_id(label: str) -> str:
    return f"{slugify(label)}-{secrets.token_hex(2)}"


def _atomic_write_bytes(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def _write_model(path: Path, model: BaseModel) -> None:
    _atomic_write_bytes(path, model.model_dump_json(indent=2).encode("utf-8"))


def _read_model(path: Path, cls: type[M]) -> M:
    if not path.exists():
        raise NotFound(str(path))
    return cls.model_validate_json(path.read_bytes())


class Store:
    def __init__(self, root: Path):
        self.root = root
        self.jd_dir = root / "jds"
        self.cand_dir = root / "candidates"
        self.jd_dir.mkdir(parents=True, exist_ok=True)
        self.cand_dir.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()

    # ------------------------------------------------------------- helpers
    @staticmethod
    def _check_id(id_: str) -> str:
        if not _ID_RE.match(id_):
            raise NotFound(id_)
        return id_

    def _jd_path(self, jd_id: str) -> Path:
        return self.jd_dir / self._check_id(jd_id)

    def _cand_path(self, cand_id: str) -> Path:
        return self.cand_dir / self._check_id(cand_id)

    # ----------------------------------------------------------------- JDs
    def create_jd(self, title: str, pdf_bytes: bytes, text: str, pages: int) -> JDMeta:
        meta = JDMeta(id=new_id(title), title=title.strip(), created_at=now_iso(), chars=len(text), pages=pages)
        d = self._jd_path(meta.id)
        _atomic_write_bytes(d / "jd.pdf", pdf_bytes)
        _atomic_write_bytes(d / "jd.txt", text.encode("utf-8"))
        _write_model(d / "meta.json", meta)
        return meta

    def list_jds(self) -> list[JDMeta]:
        out = []
        for d in self.jd_dir.iterdir():
            if (d / "meta.json").exists():
                out.append(_read_model(d / "meta.json", JDMeta))
        return sorted(out, key=lambda m: m.created_at, reverse=True)

    def get_jd(self, jd_id: str) -> JDMeta:
        return _read_model(self._jd_path(jd_id) / "meta.json", JDMeta)

    def get_jd_text(self, jd_id: str) -> str:
        p = self._jd_path(jd_id) / "jd.txt"
        if not p.exists():
            raise NotFound(jd_id)
        return p.read_text(encoding="utf-8")

    def delete_jd(self, jd_id: str) -> None:
        d = self._jd_path(jd_id)
        if not d.exists():
            raise NotFound(jd_id)
        shutil.rmtree(d)

    # ---------------------------------------------------------- candidates
    def create_candidate(self, meta: CandidateMeta, cv_pdf: bytes, cv_text: str) -> None:
        d = self._cand_path(meta.id)
        _atomic_write_bytes(d / "cv.pdf", cv_pdf)
        _atomic_write_bytes(d / "cv.txt", cv_text.encode("utf-8"))
        _write_model(d / "meta.json", meta)
        _write_model(d / "interview.json", InterviewRecord())

    def list_candidates(self) -> list[CandidateMeta]:
        out = []
        for d in self.cand_dir.iterdir():
            if (d / "meta.json").exists():
                out.append(_read_model(d / "meta.json", CandidateMeta))
        return sorted(out, key=lambda m: m.created_at, reverse=True)

    def get_candidate(self, cand_id: str) -> CandidateMeta:
        return _read_model(self._cand_path(cand_id) / "meta.json", CandidateMeta)

    def save_candidate(self, meta: CandidateMeta) -> None:
        with self._lock:
            _write_model(self._cand_path(meta.id) / "meta.json", meta)

    def get_cv_text(self, cand_id: str) -> str:
        p = self._cand_path(cand_id) / "cv.txt"
        if not p.exists():
            raise NotFound(cand_id)
        return p.read_text(encoding="utf-8")

    def delete_candidate(self, cand_id: str) -> None:
        d = self._cand_path(cand_id)
        if not d.exists():
            raise NotFound(cand_id)
        shutil.rmtree(d)

    def get_questions(self, cand_id: str) -> QuestionSet | None:
        p = self._cand_path(cand_id) / "questions.json"
        return _read_model(p, QuestionSet) if p.exists() else None

    def save_questions(self, cand_id: str, qs: QuestionSet) -> None:
        _write_model(self._cand_path(cand_id) / "questions.json", qs)

    def get_interview(self, cand_id: str) -> InterviewRecord:
        p = self._cand_path(cand_id) / "interview.json"
        if not p.exists():
            self.get_candidate(cand_id)  # raises NotFound if candidate missing
            return InterviewRecord()
        return _read_model(p, InterviewRecord)

    def save_interview(self, cand_id: str, rec: InterviewRecord) -> None:
        with self._lock:
            _write_model(self._cand_path(cand_id) / "interview.json", rec)

    def find_by_hash(self, input_hash: str) -> CandidateMeta | None:
        for m in self.list_candidates():
            if m.input_hash == input_hash and m.status != "failed":
                return m
        return None

