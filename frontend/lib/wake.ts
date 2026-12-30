// Understanding what was said to a hands-free assistant. No browser code here.

const GREETINGS = new Set(["hello", "hey", "hi", "hallo", "halo"]);
// "USECTA" is not a dictionary word, so recognisers write it in many ways.
const NAME_SOUNDS = ["usecta", "yousecta", "yousector", "usector", "usesector", "useecta"];
const CLOSE_ENOUGH = 0.8;

const plain = (text: string) => text.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

const nameScore = (heard: string) =>
  Math.max(...NAME_SOUNDS.map((n) => 1 - distance(heard, n) / Math.max(heard.length, n.length)));

/** "Hello USECTA, when does it close?" -> { question: "when does it close?" }.
 *  Null when the greeting and the name are not both there. */
export function findWake(said: string): { question: string } | null {
  const words = said.trim().split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    if (!GREETINGS.has(plain(words[i]))) continue;
    let best = { score: 0, end: 0 };
    for (let size = 1; size <= 3 && i + size < words.length; size++) {
      const heard = plain(words.slice(i + 1, i + 1 + size).join(" ")).replace(/ /g, "");
      const score = nameScore(heard);
      if (score > best.score) best = { score, end: i + 1 + size };
    }
    if (best.score >= CLOSE_ENOUGH) return { question: words.slice(best.end).join(" ") };
  }
  return null;
}

const withoutExtras = (said: string) =>
  plain(said).replace(/^(ok|okay|usecta) /, "").replace(/ usecta$/, "");

export const isStop = (said: string) => /^(stop|stop it|stop please|please stop|enough|be quiet)$/.test(withoutExtras(said));

export const isGoodbye = (said: string) =>
  /^(thank you|thanks|thank you very much|thanks a lot|thank you (good)?bye|(good ?)?bye( bye)?|thats all|thats it|go to sleep)$/.test(
    withoutExtras(said)
  );

/** Someone says "stop" over an answer being read aloud. The microphone also
 *  hears the answer, so the word doesn't count when the answer contains it. */
export function interrupts(said: string, answer: string): boolean {
  return isStop(said) || (/\bstop$/.test(plain(said)) && !/\bstop\b/.test(plain(answer)));
}
