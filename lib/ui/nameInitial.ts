/**
 * The one character that stands for a person in a small round badge: the first LETTER or NUMBER of
 * their name, so a handle ("@ragesoss") shows its R and not the "@". A name with neither falls back to
 * its first character.
 */
export function nameInitial(name: string): string {
  const match = name.match(/[\p{L}\p{N}]/u);
  return (match?.[0] ?? name.slice(0, 1)).toUpperCase();
}
