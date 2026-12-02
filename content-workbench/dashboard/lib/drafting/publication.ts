import type { DraftJob } from "./model";
import { PHOTO_TOKEN, photoNumbers } from "./photos";

export function escapeHtml(text: string) {
  return text.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
}
export function publicationPhotoName(number: number) {
  return `photo-${String(number).padStart(2, "0")}.jpg`;
}
/** Export only edited prose and photo placeholders, never executable/raw model HTML. */
export function buildPublication(job: DraftJob, title: string, body: string) {
  const placements: { numbers: number[]; label: string }[] = [];
  const warnings = new Set<string>();
  const used = new Set<number>();
  const textParts: string[] = [];
  const htmlParts: string[] = [];
  for (const part of body.split(new RegExp(`(${PHOTO_TOKEN.source})`, "g"))) {
    const numbers = photoNumbers(part);
    if (numbers) {
      const names = numbers.map((number) => {
        const photo = job.photos[number - 1];
        if (!photo) {
          warnings.add(`사진 ${number}이 없습니다. 번호를 수정하세요.`);
          return `사진 ${number} 확인 필요`;
        }
        if (used.has(number))
          warnings.add(`사진 ${number}이 여러 번 배치되어 있습니다.`);
        used.add(number);
        const caption =
          job.result?.photoNotes.find((n) => n.photoId === photo.id)?.caption ||
          photo.caption ||
          "선택한 사진";
        return `${publicationPhotoName(number)} · ${caption.replace(/[\r\n]+/g, " ")}`;
      });
      const label = `[${numbers.length > 1 ? "사진 묶음" : "사진"}: ${names.join(" / ")}]`;
      placements.push({ numbers, label });
      textParts.push(label);
      htmlParts.push(
        `<p style="color:#66715d;border:1px dashed #a6b29c;padding:12px;">${escapeHtml(label)}</p>`,
      );
      continue;
    }
    for (const block of part
      .trim()
      .split(/\n\s*\n/)
      .filter(Boolean)) {
      const explicitHeading = /^#{1,3}\s+(.+)$/.exec(block);
      const text = explicitHeading ? explicitHeading[1] : block;
      textParts.push(text);
      htmlParts.push(
        explicitHeading
          ? `<h2 style="font-size:20px;line-height:1.6;">${escapeHtml(text)}</h2>`
          : `<p style="margin:0 0 20px;line-height:1.9;">${escapeHtml(text).replace(/\n/g, "<br>")}</p>`,
      );
    }
  }
  const unplaced = job.photos.map((_, i) => i + 1).filter((n) => !used.has(n));
  if (unplaced.length)
    warnings.add(`본문에 넣지 않은 사진: ${unplaced.join(", ")}번`);
  if (job.input.disclosure === "unknown")
    warnings.add("광고·협찬 여부를 확인하세요.");
  if (job.input.disclosure === "sponsored")
    warnings.add("실제 제공 업체·항목에 맞게 광고·협찬 표시를 완성하세요.");
  if (/\[광고\/협찬:/.test(body))
    warnings.add("본문의 광고·협찬 작성용 표시를 실제 문구로 교체하세요.");
  const fragment = `<article style="max-width:760px;margin:auto;color:#222;font-family:Arial,sans-serif;font-size:16px;">${htmlParts.join("\n")}</article>`;
  const html = `<!DOCTYPE html>\n<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escapeHtml(title)}</title></head><body>${fragment}</body></html>`;
  return {
    title,
    html,
    fragment,
    text: textParts.join("\n\n"),
    placements,
    warnings: [...warnings],
    unplaced,
  };
}
