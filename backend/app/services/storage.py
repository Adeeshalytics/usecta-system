"""Private file storage for uploaded documents.

Files live under settings.UPLOAD_DIR (a Docker volume) and are never served
statically: callers stream them back through authenticated endpoints after an
access check. Each file is stored under a random name; the original filename is
kept by the caller in the database. Swapping this module for S3-compatible
storage later only needs these three functions to change.
"""
import hashlib
import io
import os
import uuid
import zipfile
from dataclasses import dataclass

from fastapi import HTTPException, UploadFile

from app.config import settings

# Allowed types, recognised by content (magic bytes), not by the file extension.
_SIGNATURES = {
    b"%PDF-": ("application/pdf", ".pdf"),
    b"\xff\xd8\xff": ("image/jpeg", ".jpg"),
    b"\x89PNG\r\n\x1a\n": ("image/png", ".png"),
}
DOCX = ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".docx")


def _is_docx(data: bytes) -> bool:
    """A Word document (.docx) without macros."""
    if not data.startswith(b"PK\x03\x04"):
        return False
    try:
        names = set(zipfile.ZipFile(io.BytesIO(data)).namelist())
    except zipfile.BadZipFile:
        return False
    return "word/document.xml" in names and not any(n.endswith("vbaProject.bin") for n in names)


@dataclass
class StoredFile:
    key: str  # path relative to UPLOAD_DIR, e.g. "documents/<uuid>.pdf"
    original_name: str
    content_type: str
    size: int
    sha256: str


def _root() -> str:
    return os.path.realpath(settings.UPLOAD_DIR)


def _abs_path(key: str) -> str:
    path = os.path.realpath(os.path.join(_root(), key))
    if not path.startswith(_root() + os.sep):
        raise HTTPException(status_code=400, detail="Invalid file key")
    return path


async def save_upload(upload: UploadFile, folder: str, allow_word: bool = False) -> StoredFile:
    """Validate and store an upload (PDF, JPG or PNG up to MAX_UPLOAD_MB).
    allow_word: also accept Word .docx (sample letters suppliers fill in)."""
    limit = settings.MAX_UPLOAD_MB * 1024 * 1024
    data = await upload.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(
            status_code=413, detail=f"File is larger than {settings.MAX_UPLOAD_MB} MB"
        )
    if not data:
        raise HTTPException(status_code=400, detail="File is empty")
    kind = next((v for sig, v in _SIGNATURES.items() if data.startswith(sig)), None)
    if not kind and allow_word and _is_docx(data):
        kind = DOCX
    if not kind:
        types = "PDF, JPG, PNG and Word (.docx)" if allow_word else "PDF, JPG and PNG"
        raise HTTPException(status_code=415, detail=f"Only {types} files are accepted")
    content_type, ext = kind

    key = f"{folder.strip('/')}/{uuid.uuid4().hex}{ext}"
    path = _abs_path(key)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    return StoredFile(
        key=key,
        original_name=os.path.basename(upload.filename or f"document{ext}"),
        content_type=content_type,
        size=len(data),
        sha256=hashlib.sha256(data).hexdigest(),
    )


def open_path(key: str) -> str:
    """Absolute path of a stored file, for FileResponse. 404 if missing."""
    path = _abs_path(key)
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="File not found")
    return path


def delete(key: str) -> None:
    path = _abs_path(key)
    if os.path.isfile(path):
        os.remove(path)
