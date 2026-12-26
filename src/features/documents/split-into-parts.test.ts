import { describe, expect, it } from "vitest";
import { splitIntoParts } from "@/features/documents/split-into-parts";

describe("splitIntoParts", () => {
  it("keeps short and empty text in one part", () => {
    expect(splitIntoParts("hello", 10)).toEqual(["hello"]);
    expect(splitIntoParts("", 10)).toEqual([""]);
  });

  it("prefers to split after a line break", () => {
    expect(splitIntoParts("1234567\n89012345", 10)).toEqual([
      "1234567\n",
      "89012345",
    ]);
  });

  it("does not cut an emoji in half", () => {
    expect(splitIntoParts("123😀56", 4)).toEqual(["123", "😀56"]);
  });

  it("splits a 5 MB line without losing text", () => {
    const text = "a".repeat(5 * 1024 * 1024);
    const parts = splitIntoParts(text);
    expect(parts.length).toBe(263);
    expect(parts.join("") === text).toBe(true);
  });
});
