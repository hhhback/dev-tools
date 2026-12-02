import { photoNumbers } from "./photos";
/** Keep unfinished worksheets out of the publishable body. */
export function assertEditorialBody(body: string) {
  const slots = body.match(/\[[^\]\n]+\]/g) || [];
  if (
    slots.some((slot) => !photoNumbers(slot) && !slot.startsWith("[광고/협찬:"))
  )
    throw Error("본문에 작성용 빈칸이 남았습니다. 다시 생성해 주세요.");
  if (
    /사진만으로는? (?:알|판단|확인)|확인 후 (?:입력|덧붙)|한 줄 후기 입력/.test(
      body,
    )
  )
    throw Error("본문에 작성 안내가 남았습니다. 다시 생성해 주세요.");
}
