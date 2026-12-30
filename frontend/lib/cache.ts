/** Answers already loaded in this tab, so a page you come back to shows at once
 *  while it checks for changes. Kept in memory only, and forgotten at sign-in
 *  and sign-out (see setTokens / clearTokens in ./api). */
const answers = new Map<string, { value: unknown; turn: number }>();
let turns = 0;
let session = 0;

/** The last answer for this key, if there is one. */
export function peek<T>(key: string): T | undefined {
  return answers.get(key)?.value as T | undefined;
}

/** Always asks again, and remembers the newest answer. */
export async function load<T>(key: string, ask: () => Promise<T>): Promise<T> {
  const turn = ++turns;
  const asked = session;
  const value = await ask();
  if (asked === session && turn > (answers.get(key)?.turn ?? 0)) answers.set(key, { value, turn });
  return value;
}

export function forget() {
  answers.clear();
  session++;
}
