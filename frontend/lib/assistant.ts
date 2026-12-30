import { request } from "./api";

export interface AssistantTable {
  title: string;
  columns: string[];
  rows: { cells: string[]; link: string }[];
}

export interface AssistantTurn {
  role: "user" | "assistant";
  content: string; // from the portal's records
  general?: string; // general knowledge, shown under its own label
  tables?: AssistantTable[];
}

export interface AssistantReply {
  answer: string;
  general: string;
  tables: AssistantTable[];
}

/** What to read out: general knowledge is announced as such. */
export const spokenReply = (r: AssistantReply) =>
  [r.answer, r.general && `From general knowledge: ${r.general}`].filter(Boolean).join(" ");

// The server accepts at most 20 turns of 4,000 characters, starting with a question.
const MAX_TURNS = 11;
export const MAX_QUESTION = 2000;

export const assistantStatus = () => request<{ configured: boolean }>("/api/assistant/status");

export function askAssistant(turns: AssistantTurn[]) {
  const messages = turns.slice(-MAX_TURNS).map(({ role, content, general }) => ({
    role,
    content: [content, general && `(General knowledge) ${general}`].filter(Boolean).join("\n").slice(0, 4000),
  }));
  while (messages[0]?.role === "assistant") messages.shift();
  return request<AssistantReply>("/api/assistant/ask", {
    method: "POST",
    body: JSON.stringify({ messages }),
  });
}
