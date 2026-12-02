import type { Reference } from "./model";
export function referenceQuality(text: string) {
  const groups: [string, RegExp][] = [
    ["메뉴·가격 설명", /메뉴|가격|[0-9,]+원/],
    ["대기·예약 정보", /웨이팅|대기|예약/],
    ["주차·찾아가는 방법", /주차|출구|도보|위치/],
    ["공간·방문 맥락", /좌석|분위기|데이트|모임|혼밥/],
    ["장단점·주의 사항", /아쉬|단점|주의|추천|장점/],
  ];
  const strengths = groups
    .filter(([, re]) => re.test(text))
    .map(([label]) => label);
  return { score: strengths.length + (text.length > 900 ? 1 : 0), strengths };
}
export function topicRelevance(title: string, keyword: string) {
  const tokens = keyword
    .split(/\s+/)
    .filter(
      (t) => t.length > 1 && !["맛집", "추천", "후기", "솔직후기"].includes(t),
    );
  return tokens.reduce((score, t) => score + (title.includes(t) ? 4 : 0), 0);
}
export function pastedReferences(text: string): Reference[] {
  const content = text.trim();
  if (!content) return [];
  return [{
    id: "reference-1",
    url: "",
    title: "직접 입력한 참고 글",
    text: content,
    ...referenceQuality(content),
  }];
}
