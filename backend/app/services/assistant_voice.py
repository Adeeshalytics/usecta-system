"""The Ask assistant's spoken voice, from Google's text-to-speech (same Gemini
key, free tier). An original voice in a calm British style.

When it can't be used (no key, free limit reached) the browser's own voice reads
the answer instead: see frontend/lib/speech.ts.
"""
import base64
import json
from collections.abc import Iterator
from itertools import chain

import httpx

from app.config import settings
from app.services.assistant import URL, AssistantUnavailable

STYLE = ("refined British accent, calm and composed, courteous, quietly confident, "
         "with a trace of dry warmth; smooth, measured pace")
# Greetings and the like are said again and again: keep them to save the allowance.
KEEP_UP_TO = 80  # characters
_kept: dict[str, bytes] = {}


def _client() -> httpx.Client:
    return httpx.Client(timeout=httpx.Timeout(20, connect=5))


def _stream(text: str) -> Iterator[bytes]:
    body = {
        "model": settings.ASSISTANT_VOICE_MODEL,
        "store": False,
        "stream": True,
        "input": [{"type": "user_input", "content": [{
            "type": "text", "text": text, "annotations": [{"type": "speech_metadata", "style": STYLE}]}]}],
        "response_format": {"type": "audio"},
        "generation_config": {"speech_config": [{"voice": settings.ASSISTANT_VOICE}]},
    }
    sound = []
    try:
        with _client() as client, client.stream(
                "POST", URL, json=body, headers={"x-goog-api-key": settings.GEMINI_API_KEY}) as r:
            if r.status_code != 200:
                print(f"[assistant voice] Gemini said {r.status_code}: {r.read()[:300]!r}")
                return
            for line in r.iter_lines():
                if not line.startswith("data: {"):
                    continue
                event = json.loads(line[6:])
                delta = event.get("delta") or {}
                if event.get("event_type") == "step.delta" and delta.get("type") == "audio" and delta.get("data"):
                    sound.append(base64.b64decode(delta["data"]))
                    yield sound[-1]
                elif event.get("event_type") == "error":
                    print(f"[assistant voice] {str(event.get('error'))[:300]}")
                elif event.get("event_type") == "interaction.completed" and len(text) <= KEEP_UP_TO and len(_kept) < 100:
                    _kept[text] = b"".join(sound)
    except (httpx.HTTPError, ValueError) as exc:
        print(f"[assistant voice] {type(exc).__name__}")


def speech(text: str) -> Iterator[bytes]:
    """The words as sound (16-bit mono, 24 kHz), in pieces as they are made."""
    if not settings.GEMINI_API_KEY:
        raise AssistantUnavailable("No voice without a Gemini key.")
    text = text.replace("<", "").replace(">", "").strip()  # <...> would be taken as a stage direction
    if text in _kept:
        return iter([_kept[text]])
    pieces = _stream(text)
    first = next(pieces, b"")
    if not first:
        raise AssistantUnavailable("The voice is not available right now.")
    return chain([first], pieces)
