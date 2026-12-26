import { describe, expect, it } from "vitest";
import {
  contextBudget,
  documentAllowanceChars,
  documentSystemLine,
  estimateMessageTokens,
  sharedPrefix,
} from "./document-sharing";

describe("document sharing estimates", () => {
  it("mirrors the Rust token estimate and budget", () => {
    expect(estimateMessageTokens("")).toBe(4);
    expect(estimateMessageTokens("abc")).toBe(5);
    expect(contextBudget(40)).toBe(30);
    expect(contextBudget(3)).toBe(2);
  });

  it("flattens quotes and controls in the file name", () => {
    const line = documentSystemLine('a "quoted"\nname.pdf', "Chapter one");
    expect(line).toContain('"a  quoted  name.pdf"');
    expect(line.endsWith("Chapter one")).toBe(true);
  });

  it("shares the whole document when it fits", () => {
    expect(sharedPrefix("n.pdf", "Chapter one", "q", 4000)).toBe("Chapter one");
  });

  it("cuts at the last paragraph break within the allowance", () => {
    const text = `${"a".repeat(700)}\n\n${"b".repeat(2000)}`;
    const prefix = sharedPrefix("book.pdf", text, "q", 400);
    expect(prefix).toBe(`${"a".repeat(700)}\n\n`);
  });

  it("hard-cuts at the allowance when there is no paragraph break", () => {
    const prefix = sharedPrefix("book.pdf", "c".repeat(5000), "q", 400);
    expect(prefix.length).toBe(documentAllowanceChars("book.pdf", "q", 400));
    expect(prefix).toBe("c".repeat(prefix.length));
  });

  it("does not split a surrogate pair", () => {
    const allowance = documentAllowanceChars("book.pdf", "q", 400);
    const text = `${"x".repeat(allowance - 1)}\uD83D\uDE00${"y".repeat(50)}`;
    const prefix = sharedPrefix("book.pdf", text, "q", 400);
    expect(prefix.length).toBe(allowance - 1);
    expect(prefix.endsWith("x")).toBe(true);
  });

  it("shares nothing when the allowance is gone", () => {
    expect(documentAllowanceChars("book.pdf", "a long question here", 40)).toBe(
      0,
    );
    expect(sharedPrefix("book.pdf", "text", "a long question here", 40)).toBe(
      "",
    );
    // A prefix that is only blank lines shares nothing.
    expect(sharedPrefix("book.pdf", `\n\n${"a".repeat(5000)}`, "q", 400)).toBe(
      "",
    );
  });
});
