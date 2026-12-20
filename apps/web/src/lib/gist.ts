/** The part of a message that matters, for places with room for a line or two. */
export function gist(text: string): string {
  const first = text.split(/(?<=[.?!])\s+(?=[A-Z])/)[0] ?? text;
  // Drop an opening clause ("To verify you before the PIN reset, ..."): what is asked comes after it.
  const body = first.replace(/^(?:To|If|When|Before|Since)\b[^,]*,\s*/, "");
  return body.charAt(0).toUpperCase() + body.slice(1);
}
