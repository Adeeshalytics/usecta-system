// Preparing words and sound for the spoken voice. No browser code here.

interface Voice {
  name: string;
  lang: string;
}

// The browser's voices, best first: natural British men, then the plainer ones.
const FAVOURITES = [
  /(Ryan|Thomas).*Natural/,
  /Google UK English Male/,
  /\b(Daniel|Arthur|Oliver|George|Ryan|Thomas)\b/,
];

/** The most natural British male voice there is, or the nearest thing to it. */
export function pickVoice<V extends Voice>(voices: V[]): V | undefined {
  const british = voices.filter((v) => /^en[-_]GB/i.test(v.lang));
  for (const name of FAVOURITES) {
    const found = british.find((v) => name.test(v.name));
    if (found) return found;
  }
  return british[0] ?? voices.find((v) => /^en/i.test(v.lang) && /Natural/.test(v.name)) ?? voices.find((v) => /^en/i.test(v.lang));
}

/** "SPMC/03/2026" is said "SPMC 3 of 2026"; currencies and weights in full. */
export const sayable = (text: string) =>
  text
    .replace(/\b([A-Z]{2,})\/0*(\d+)\/(\d{4})\b/g, "$1 $2 of $3")
    .replace(/\bUSD ([\d,.]*\d)/g, "$1 US dollars")
    .replace(/\bLKR ([\d,.]*\d)/g, "$1 rupees")
    .replace(/(\d) kg\b/g, "$1 kilograms")
    .trim();

export const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);

/** Turns 16-bit sound arriving in pieces of any size into samples to play. */
export function samples() {
  let odd: number | null = null; // half a sample left over from the last piece
  return (piece: Uint8Array): Float32Array => {
    const bytes = odd === null ? piece : Uint8Array.from([odd, ...piece]);
    odd = bytes.length % 2 ? bytes[bytes.length - 1] : null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length - (bytes.length % 2));
    return Float32Array.from({ length: view.byteLength / 2 }, (_, i) => view.getInt16(i * 2, true) / 32768);
  };
}
