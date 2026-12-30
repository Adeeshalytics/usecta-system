# Ask assistant: design

Approved by the user in chat on 2026-12-30.

## Intent
USECTA staff ask a question by voice or typing and get the recorded figure back,
without searching the portal. Example questions, from the user:
- When was the closing date for SPMC 3 2026?
- What was the quantity for prednisolone in SPMC 3 2026?
- Which manufacturer had the lowest price, what was it, and who was their local agent?

## What staff get
- An "Ask" button on every staff page, opening a chat panel with a microphone.
- Short answers with proof: a small table and a link to the tender.
- Follow-up questions within the conversation.
- Flexible names: "SPMC 3 2026" finds SPMC/03/2026; misspelt or misheard products
  still match. When several products fit, it asks which one.
- Voice in and out, English first, using the browser's speech feature (Chrome/Edge).
  The heard text is shown. Spoken replies can be switched off.
- Coverage: tenders, bids, quotes, companies, USECTA's own bids, trade data.

## Rules
- Staff only. Suppliers and buyers never see it, and the API refuses them.
- Look-up only: no tool can change data.
- Figures come only from look-up results. Blank fields are "not recorded"; never guessed.
- Recorded prices are the original quoted USD, never derived from LKR.
- Item names are shown in the tender's own wording.
- "Local agent for a manufacturer" is read from the bid record, per bid.
- The API key lives only in the server environment. Without it, the panel says the
  assistant is not set up; the rest of the portal is unaffected.

## Approaches
1. **Claude with fixed look-ups (picked by the user).** Understands free wording; the
   portal's own code supplies the numbers. Costs per question, and matching records
   are sent to Anthropic (kept up to 30 days). The user agreed to this.
2. Fixed phrasings, no AI: free and private, but breaks on natural wording.
3. AI writes its own database queries: most flexible, riskier for accuracy and access.

## Builder's calls
- Messages API with a tool loop in the existing backend, so data access stays behind
  staff sign-in and no agent session history is stored elsewhere.
- Model `claude-opus-5-6`, configurable.
- The conversation lives in the open panel; nothing new is stored in the database.
- Per-user rate limit and a cap on look-up rounds, to bound cost.

## Not in this version
Sinhala or Tamil voice, making changes by chat, reading uploaded documents.
