"""Tiny in-process rate limiter for public auth endpoints (sign-up, login,
password reset). Per worker process, which is enough to blunt brute force and
sign-up spam on a single small server."""
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

_hits: dict[tuple[str, str], deque] = defaultdict(deque)


def limit(bucket: str, max_calls: int, per_seconds: int):
    def dependency(request: Request) -> None:
        ip = request.client.host if request.client else "unknown"
        q = _hits[(bucket, ip)]
        now = time.monotonic()
        while q and now - q[0] > per_seconds:
            q.popleft()
        if len(q) >= max_calls:
            raise HTTPException(status_code=429, detail="Too many attempts. Please wait a few minutes.")
        q.append(now)

    return dependency
