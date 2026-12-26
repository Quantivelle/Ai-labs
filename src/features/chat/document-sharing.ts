/**
 * How much of an attached document may be sent with a question.
 *
 * These mirror the estimates in Rust (`chat.rs`): roughly 3 characters
 * per token plus a per-message overhead, within three quarters of the
 * model's context. The document travels as one system message, so its
 * cost comes off the same budget as the conversation history. Rust
 * re-checks at send time and refuses rather than sending more than the
 * model can take.
 */

/** Tokens charged per message on top of its text, as in Rust. */
const MESSAGE_OVERHEAD_TOKENS = 4;

export function estimateMessageTokens(content: string): number {
  return Math.floor((content.length + 2) / 3) + MESSAGE_OVERHEAD_TOKENS;
}

export function contextBudget(contextLength: number): number {
  return Math.max(1, Math.floor((contextLength * 3) / 4));
}

/** The system line Rust prepends to the request for a shared document. */
export function documentSystemLine(name: string, shared: string): string {
  const clean = [...name]
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      const control = code < 0x20 || (code >= 0x7f && code <= 0x9f);
      return ch === '"' || control ? " " : ch;
    })
    .join("")
    .trim();
  return `The user shared a document named "${clean}". Answer their questions about it.\n\n${shared}`;
}

/**
 * How many characters of the document fit alongside the question.
 * Zero when even an empty document would not fit.
 */
export function documentAllowanceChars(
  name: string,
  question: string,
  contextLength: number,
): number {
  const prefixLength = documentSystemLine(name, "").length;
  const room =
    contextBudget(contextLength) -
    estimateMessageTokens(question) -
    MESSAGE_OVERHEAD_TOKENS;
  if (room <= 0) {
    return 0;
  }
  return Math.max(0, 3 * room - prefixLength);
}

/**
 * The exact document prefix the user will be shown and asked to consent
 * to: the whole document when it fits, otherwise cut at the last
 * paragraph break within the allowance, or at a clean character
 * boundary. Empty when nothing can be shared with this question.
 */
export function sharedPrefix(
  name: string,
  text: string,
  question: string,
  contextLength: number,
): string {
  const allowance = documentAllowanceChars(name, question, contextLength);
  if (allowance <= 0) {
    return "";
  }
  if (text.length <= allowance) {
    return text;
  }
  const breakAt = text.lastIndexOf("\n\n", allowance - 2);
  let prefix: string;
  if (breakAt >= 0) {
    prefix = text.slice(0, breakAt + 2);
  } else {
    let cut = allowance;
    const lastCode = text.charCodeAt(cut - 1);
    if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
      cut -= 1;
    }
    prefix = text.slice(0, cut);
  }
  return prefix.trim() === "" ? "" : prefix;
}
