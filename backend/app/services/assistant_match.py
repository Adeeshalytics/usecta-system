"""Work out which tender or product is meant when it is typed loosely, misspelt
or misheard. Medicine names can differ by two letters (prednisolone /
prednisone), so an exact word match always shuts out similar names, and
anything looser is reported as not exact."""
import re

from rapidfuzz import fuzz

_SYNONYMS = {"hcl": "hydrochloride", "sulfate": "sulphate"}
_FILLER = {"the", "of", "for", "and", "item", "product"}
_REFERENCE_FILLER = {"of", "the", "tender", "no", "number", "reference", "ref", "year"}
_MIN_SCORE = 78
_KEEP_WITHIN = 5  # of the best score


def _tokens(text: str) -> list[str]:
    """Words and numbers, so that "200mesh" and "200 mesh" are the same."""
    return [_SYNONYMS.get(t, t) for t in re.findall(r"[a-z]+|\d+", (text or "").lower())]


def _score(query: list[str], name: list[str]) -> float:
    """0-100. Compares run-together text, so "pred nisolone" finds "prednisolone"."""
    if any(t.isdigit() and t not in name for t in query):
        return 0
    if all(any(n == q or (len(q) >= 4 and n.startswith(q)) for n in name) for q in query):
        return 95
    joined = "".join(query)
    best = 0.0
    for size in range(1, len(query) + 2):
        for i in range(len(name) - size + 1):
            best = max(best, fuzz.ratio(joined, "".join(name[i:i + size])))
    return best


def match_names(query: str, names: dict) -> tuple[set, bool]:
    """names: key -> the names it goes by. Returns (matching keys, exact?)."""
    wanted = [t for t in _tokens(query) if t not in _FILLER]
    if not wanted:
        return set(), False
    tokens = {key: [_tokens(n) for n in ns if n] for key, ns in names.items()}
    exact = {key for key, ns in tokens.items() if any(set(wanted) <= set(n) for n in ns)}
    if exact:
        return exact, True
    scores = {key: max((_score(wanted, n) for n in ns), default=0) for key, ns in tokens.items()}
    best = max(scores.values(), default=0)
    if best < _MIN_SCORE:
        return set(), False
    return {k for k, s in scores.items() if s >= max(_MIN_SCORE, best - _KEEP_WITHIN)}, False


def match_references(query: str, tenders: list[tuple]) -> list:
    """tenders: (key, reference, other text such as the client). All numbers said
    must be in the reference ("26" also means 2026); never a nearby tender."""
    numbers = [int(n) for n in re.findall(r"\d+", query)]
    words = [w for w in re.findall(r"[a-z]+", query.lower()) if w not in _REFERENCE_FILLER]
    if not numbers:
        return [k for k in (t[0] for t in tenders)
                if k in match_names(query, {t[0]: [f"{t[1]} {t[2]}"] for t in tenders})[0]]
    found = []
    for key, reference, other in tenders:
        have = {int(n) for n in re.findall(r"\d+", reference)}
        if not all(n in have or (n < 100 and n + 2000 in have) for n in numbers):
            continue
        code = "".join(re.findall(r"[a-z]+", reference.lower()))
        named = (code and code in "".join(words)) or any(w in _tokens(other) for w in words if len(w) >= 4)
        if named or not words:
            found.append(key)
    return found
