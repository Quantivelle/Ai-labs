/** Long documents are shown in parts so low-end devices stay responsive. */
export const PART_LENGTH = 20_000;

/** Splits text after a line break where possible, without losing characters. */
export function splitIntoParts(text: string, partLength = PART_LENGTH) {
  const parts: string[] = [];
  let start = 0;

  while (text.length - start > partLength) {
    let end = start + partLength;
    const lineBreak = text.lastIndexOf("\n", end - 1);
    // Ignore a line break near the start, which would make a tiny part.
    if (lineBreak >= start + partLength / 2) {
      end = lineBreak + 1;
    } else if (/[\uD800-\uDBFF]/.test(text.charAt(end - 1))) {
      // Do not cut an emoji or other two-unit character in half.
      end -= 1;
    }
    parts.push(text.slice(start, end));
    start = end;
  }

  parts.push(text.slice(start));
  return parts;
}
