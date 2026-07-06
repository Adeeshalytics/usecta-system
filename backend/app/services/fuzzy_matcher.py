from rapidfuzz import fuzz, process, utils
from sqlalchemy.orm import Session

from app.models.item import Item

# Normalises case + strips punctuation so "Amoxicillin (Trihydrate) BP" and
# "Amoxicillin Trihydrate" compare cleanly.
_PROCESSOR = utils.default_process


def find_best_item_match(raw_name: str, db: Session, threshold: int = 75):
    """Find the best matching canonical item for a raw name.

    Searches canonical names and aliases. Returns a dict with the match
    context, or None when nothing clears the threshold.
    """
    items = db.query(Item).all()
    candidates: list[tuple] = []  # (item, name, matched_on)
    for item in items:
        candidates.append((item, item.canonical_name, "canonical"))
        for alias in item.aliases:
            candidates.append((item, alias.alias, "alias"))

    if not candidates:
        return None

    names = [c[1] for c in candidates]
    match = process.extractOne(
        raw_name, names, scorer=fuzz.token_sort_ratio, processor=_PROCESSOR
    )
    if not match or match[1] < threshold:
        return None

    idx = match[2]
    item, matched_name, matched_on = candidates[idx]
    return {
        "item_id": item.id,
        "canonical_name": item.canonical_name,
        "confidence": float(match[1]),
        "matched_on": matched_on,
        "matched_name": matched_name,
    }


def suggest_items(raw_name: str, db: Session, limit: int = 5, threshold: int = 60):
    """Return up to `limit` candidate item matches, best first (deduped by item)."""
    items = db.query(Item).all()
    candidates: list[tuple] = []
    for item in items:
        candidates.append((item, item.canonical_name, "canonical"))
        for alias in item.aliases:
            candidates.append((item, alias.alias, "alias"))

    if not candidates:
        return []

    names = [c[1] for c in candidates]
    results = process.extract(
        raw_name,
        names,
        scorer=fuzz.token_sort_ratio,
        processor=_PROCESSOR,
        limit=limit * 3,
    )

    seen: set = set()
    out: list[dict] = []
    for _matched_name, score, idx in results:
        if score < threshold:
            continue
        item, matched_name, matched_on = candidates[idx]
        if item.id in seen:
            continue
        seen.add(item.id)
        out.append(
            {
                "item_id": item.id,
                "canonical_name": item.canonical_name,
                "confidence": float(score),
                "matched_on": matched_on,
                "matched_name": matched_name,
            }
        )
        if len(out) >= limit:
            break
    return out
