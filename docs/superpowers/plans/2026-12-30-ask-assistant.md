# Ask Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native execution; the user asked for plan and build in one go).

**Goal:** Staff ask by voice or typing and get the recorded figure, with the matching records shown.

**Architecture:** Fixed read-only look-ups in the backend return rows, each with a ref (`b1`). Claude picks look-ups, then returns `{answer, rows}`; the server builds the table and links from the picked rows, so table figures come straight from the database. The browser handles speech.

**Tech Stack:** FastAPI, SQLAlchemy, rapidfuzz, `anthropic` SDK (Messages API), Next.js, browser speech APIs.

**Spec:** docs/superpowers/specs/2026-12-30-ask-assistant-design.md

## Global Constraints
- Staff only; look-ups run in a READ ONLY database transaction.
- Recorded prices: original quoted price and stored USD; never derived from LKR.
- Item names in the tender's own wording. Blanks are "not recorded".
- `ANTHROPIC_API_KEY` only in the server environment; model `claude-opus-5-6`, configurable.
- English voice only.

## Review Focus
1. Near-identical medicines (prednisolone / prednisone): an exact name must exclude the other.
2. A tender that isn't in the portal: say so and list known tenders, never answer from another one.
3. Blank manufacturer or agent on the lowest bid: "not recorded".
4. Two bidders tied at the lowest price: both returned.
5. Closed tenders with bid sheets but no item list: quantity still found from the bid sheet.

### Task 1: Name matching
**Files:** Create `backend/app/services/assistant_match.py`; Test `backend/tests/test_assistant_match.py`
**Produces:** `match_names(query: str, names: dict[K, list[str]]) -> tuple[set[K], bool]` (keys, is_exact); `match_references(query: str, tenders: list[tuple[K, str, str]]) -> list[K]` (key, reference, other text).
- [ ] Failing tests: "SPMC 3 2026" -> SPMC/03/2026 only; "pred nisolone" and "prednisolon" find prednisolone (not exact); prednisolone excludes prednisone; "lactose 200 mesh" excludes 100 mesh; "SPMC 9 2026" -> nothing.
- [ ] Implement, run, commit.

### Task 2: Look-ups
**Files:** Create `backend/app/services/assistant_lookups.py`; Test `backend/tests/test_assistant_lookups.py`
**Produces:** `Lookups(db)` with `find_tenders`, `tender_items`, `bid_prices`, `supplier_quotes`, `our_bids`, `find_companies`, `trade_shipments`, each returning a dict with `rows` (each with `ref`); `tables(refs: list[str]) -> list[dict]` (`title, columns, rows:[{cells, link}]`).
- [ ] Failing tests for the user's three example questions, Review Focus 2-5, and quoted USD unchanged by a newer exchange rate.
- [ ] Implement, run, commit.

### Task 3: Claude and the API
**Files:** Create `backend/app/services/assistant.py`, `backend/app/routers/assistant.py`, `backend/app/schemas/assistant.py`; Modify `main.py`, `config.py`, `core/ratelimit.py`, `requirements.txt`, env examples, `docker-compose.yml`; Test `backend/tests/test_assistant_api.py`
**Produces:** `GET /api/assistant/status -> {configured}`; `POST /api/assistant/ask {messages:[{role, content}]} -> {answer, tables}`.
- [ ] Failing tests (Claude replaced by a stub): suppliers and buyers get 403; no key gives 503; a tool round trip returns answer plus table; unknown refs ignored; writes refused by the database; look-up rounds capped; per-user limit gives 429.
- [ ] Implement, run, commit.

### Task 4: Chat and voice panel
**Files:** Create `frontend/components/assistant/AskAssistant.tsx`, `frontend/lib/assistant.ts`, `frontend/lib/speech.ts`; Modify `AppShell.tsx`
- [ ] Panel, microphone, spoken replies with an off switch, tables, links, errors, not-set-up message, phone layout.
- [ ] `npx tsc --noEmit`, build, and check in the browser.

### Task 5: Whole check
- [ ] Full backend test run; example questions against the real local data; live Claude run if a key is available; README and DEPLOY notes; code review; commit.
