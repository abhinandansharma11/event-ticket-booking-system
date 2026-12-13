/**
 * Escapes every character with a special meaning in a regular expression, so user input is
 * matched literally: ".*" finds the text ".*", and patterns such as "(a+)+$" cannot cause
 * catastrophic backtracking.
 */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
