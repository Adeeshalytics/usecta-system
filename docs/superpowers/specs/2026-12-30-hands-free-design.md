# Hands-free Ask: design

Approved by the user in chat on 2026-12-30. Extends 2026-12-30-ask-assistant-design.md.

## Intent
Talk to the portal like Jarvis: say "Hello USECTA", hear the answer, keep talking, no clicking.

## Behaviour
- Waiting: listens only for "Hello USECTA", on the device. Office talk does not go online.
- "Hello USECTA" opens the panel and greets; "Hello USECTA, <question>" answers straight away.
- After each answer it listens again. "Stop" cuts an answer short. "Thank you" / "goodbye", or
  about 20 seconds of silence, returns it to waiting.
- The state is always visible: waiting, listening, thinking, speaking.
- Turned on once per computer (microphone permission and a language download); remembered.
- General questions are answered in a separate, labelled part. Prices, quantities, dates and
  names from the business still come only from look-ups.

## Approaches
1. **On-device wake word, browser speech once awake (picked).** Private while waiting, no licence.
2. Online recognition all the time: works in more browsers, but streams office audio all day.
3. Picovoice: a purpose-made wake word, but paid. The fallback if Chrome mishears the name.

## Rules and limits
- No on-device recognition in the browser: hands-free is unavailable; never falls back to online.
- Only one open portal tab listens.
- Works only while the portal is open. After a reload Chrome may need one click before speaking.

## Builder's calls
- `lib/wake.ts` (what was said), `lib/handsfree.ts` (conversation states, no browser code, tested
  with fakes), `lib/speech.ts` (browser speech), `useHandsFree` (React), panel changes.
- Tests run with Node's own test runner: `npm test` in `frontend`.
- The API reply gains `general`, separate from `answer`.
