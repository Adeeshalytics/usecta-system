"""Zip downloads of stored files (offer documents, sample documents)."""
import os
import re
import tempfile
import zipfile

from fastapi import HTTPException
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from app.services import storage

_UNSAFE = re.compile(r'[\\/:*?"<>|\x00-\x1f]+')


def safe_name(name: str) -> str:
    """A string usable as a file or folder name inside a zip."""
    return _UNSAFE.sub("_", name or "").strip(" .")[:120] or "file"


def zip_response(entries: list[tuple[str, str]], filename: str) -> FileResponse:
    """entries: (path inside zip, storage key). Built in a temp file that is
    deleted after it has been sent."""
    if not entries:
        raise HTTPException(status_code=404, detail="No documents to download")
    fd, path = tempfile.mkstemp(suffix=".zip")
    os.close(fd)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        used: set[str] = set()
        for arc, key in entries:
            name, n = arc, 2
            while name in used:  # same name twice: add a counter
                stem, ext = os.path.splitext(arc)
                name, n = f"{stem} ({n}){ext}", n + 1
            used.add(name)
            zf.write(storage.open_path(key), name)
    return FileResponse(path, media_type="application/zip", filename=filename,
                        background=BackgroundTask(os.remove, path))
