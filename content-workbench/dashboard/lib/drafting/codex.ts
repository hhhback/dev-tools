import { placedPhotos, photoNumbers, PHOTO_TOKEN } from "./photos";
import type { DraftJob, DraftResult } from "./model";
import type { VoiceExample } from "./voice";
import type { z } from "zod";
import { assertEditorialBody } from "./editorial";

export function codexEnvironment(): Record<string, string | undefined> { return {}; }
export async function codexReady() { return false; }
export function draftingPrompt(_job: DraftJob, _voice: VoiceExample[] = []) { return ""; }
export async function generateWithCodex(_job: DraftJob, _dir: string): Promise<never> {
  throw new Error("공개 소스 예제에서는 AI 생성 기능을 제공하지 않습니다.");
}
export async function reviewWithCodex(_job: DraftJob, _dir: string): Promise<never> {
  throw new Error("공개 소스 예제에서는 AI 검토 기능을 제공하지 않습니다.");
}
export async function callCodex<T>(
  _job: DraftJob, _dir: string, _schema: z.ZodType<T>,
  _prompt: string, _images = true,
): Promise<T> {
  throw new Error("공개 소스 예제에서는 외부 프로세스 실행을 제공하지 않습니다.");
}
export function validateDraft(job: DraftJob, result: DraftResult) {
  if (
    result.photoNotes.length !== job.photos.length ||
    new Set(result.photoNotes.map((n) => n.photoId)).size !==
      job.photos.length ||
    result.photoNotes.some((n) => !job.photos.some((p) => p.id === n.photoId))
  )
    throw Error("사진 근거 연결이 일치하지 않습니다.");
  if (
    result.referenceLessons.length !== job.references.length ||
    new Set(result.referenceLessons.map((l) => l.referenceId)).size !==
      job.references.length
  )
    throw Error("참고 글 분석이 누락되거나 중복되었습니다.");
  for (const lesson of result.referenceLessons) {
    const ref = job.references.find((r) => r.id === lesson.referenceId);
    if (!ref || !lesson.quote.trim() || !ref.text.includes(lesson.quote))
      throw Error("참고 사례 인용이 원문과 일치하지 않습니다.");
  }
  if (
    [...result.body.matchAll(PHOTO_TOKEN)].some(
      (m) => photoNumbers(m[0])!.length > 6,
    )
  )
    throw Error("사진 묶음은 최대 6장까지 가능합니다.");
  const placements = placedPhotos(result.body);
  if (
    placements.some((n) => n < 1 || n > job.photos.length) ||
    new Set(placements).size !== placements.length
  )
    throw Error("본문 사진 번호가 잘못되었거나 중복되었습니다.");
  for (let i = 1; i <= job.photos.length; i++)
    if (!placements.includes(i))
      throw Error("본문 사진 배치가 누락되었습니다.");
  assertEditorialBody(result.body);
}
