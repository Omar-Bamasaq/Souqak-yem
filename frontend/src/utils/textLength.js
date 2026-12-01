export function isTextInsertionWithinLimit(value, selectionStart, selectionEnd, insertedText, maxLength) {
  const text = String(value ?? "");
  const start = Number.isInteger(selectionStart) ? selectionStart : text.length;
  const end = Number.isInteger(selectionEnd) ? selectionEnd : start;
  const insertion = String(insertedText ?? "");
  return text.length - Math.max(0, end - start) + insertion.length <= maxLength;
}
