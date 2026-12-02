export const MAX_PHOTOS = 30;
export const MAX_PHOTO_BYTES = 8_000_000;
export const MAX_UPLOAD_BYTES = MAX_PHOTOS * MAX_PHOTO_BYTES + 1_000_000;
export const PHOTO_TOKEN = /\[사진\s*\d+(?:\s*,\s*\d+)*\]/g;
export function photoNumbers(token: string): number[] | null {
  if (!/^\[사진\s*\d+(?:\s*,\s*\d+)*\]$/.test(token)) return null;
  return token.match(/\d+/g)!.map(Number);
}
export function placedPhotos(body: string) {
  return [...body.matchAll(PHOTO_TOKEN)].flatMap((m) => photoNumbers(m[0])!);
}
/** Move selected photos without duplicating them; keep other photos in existing groups. */
export function arrangePhotos(
  body: string,
  selected: number[],
  cursor: number,
  grouped: boolean,
) {
  const chosen = [...new Set(selected)];
  if (!chosen.length) return { body, cursor };
  let adjusted = Math.max(0, Math.min(cursor, body.length));
  const next = body.replace(PHOTO_TOKEN, (token: string, offset: number) => {
    const remaining = photoNumbers(token)!.filter((n) => !chosen.includes(n));
    const replacement = remaining.length ? `[사진 ${remaining.join(",")}]` : "";
    if (offset < cursor)
      adjusted += replacement.length - Math.min(token.length, cursor - offset);
    return replacement;
  });
  const marker =
    "\n\n" +
    (grouped
      ? `[사진 ${chosen.join(",")}]`
      : chosen.map((n) => `[사진 ${n}]`).join("\n\n")) +
    "\n\n";
  return {
    body: next.slice(0, adjusted) + marker + next.slice(adjusted),
    cursor: adjusted + marker.length,
  };
}
