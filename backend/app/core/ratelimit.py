"""Tiny in-process rate limiter for public auth endpoints (sign-up, login,
password reset). Per worker process, which is enough to blunt brute force and
sign-up spam on a single small server."""
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

_hits: dict[tuple[str, str], deque] = defaultdict(deque)


def check(bucket: str, key: str, max_calls: int, per_seconds: int, message: str) -> None:
    q = _hits[(bucket, key)]
    now = time.monotonic()
    while q and now - q[0] > per_seconds:
        q.popleft()
    if len(q) >= max_calls:
        raise HTTPException(status_code=429, detail=message)
    q.append(now)


def limit(bucket: str, max_calls: int, per_seconds: int):
    def dependency(request: Request) -> None:
        ip = request.client.host if request.client else "unknown"
        check(bucket, ip, max_calls, per_seconds, "Too many attempts. Please wait a few minutes.")

    return dependency
