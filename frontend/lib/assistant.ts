import { request } from "./api";

export interface AssistantTable {
  title: string;
  columns: string[];
  rows: { cells: string[]; link: string }[];
}

export interface AssistantTurn {
  role: "user" | "assistant";
  content: string;
  tables?: AssistantTable[];
}

// The server accepts at most 20 turns of 4,000 characters, starting with a question.
const MAX_TURNS = 11;
export const MAX_QUESTION = 2000;

export const assistantStatus = () => request<{ configured: boolean }>("/api/assistant/status");

export function askAssistant(turns: AssistantTurn[]) {
  const messages = turns.slice(-MAX_TURNS).map(({ role, content }) => ({ role, content: content.slice(0, 4000) }));
  while (messages[0]?.role === "assistant") messages.shift();
  return request<{ answer: string; tables: AssistantTable[] }>("/api/assistant/ask", {
    method: "POST",
    body: JSON.stringify({ messages }),
  });
}
