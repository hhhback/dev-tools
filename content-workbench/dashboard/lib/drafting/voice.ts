import { readState } from "../store";
export interface VoiceExample {
  url: string;
  title: string;
  text: string;
}
export async function loadOwnerVoice(): Promise<VoiceExample[]> {
  const { data } = await readState();
  return data.sources
    .filter(
      (s) =>
        s.group === "owner" &&
        s.status === "ok" &&
        s.title.startsWith("[맛집]"),
    )
    .slice(0, 3)
    .flatMap((s) => {
      const v = data.versions.find(
        (v) => v.id === (s.currentVersionId || s.versions.at(-1)),
      );
      if (!v?.text) return [];
      const text = v.text;
      return [
        {
          url: s.url,
          title: s.title,
          text:
            text.length <= 6000
              ? text
              : text.slice(0, 3500) + "\n[중략]\n" + text.slice(-2500),
        },
      ];
    });
}

export interface OwnerReview extends VoiceExample {
  sourceId: string;
  versionId: string;
}
export function ownerReviewScore(
  title: string,
  keyword: string,
  place: string,
) {
  const tokens = [
    ...new Set(
      keyword
        .split(/\s+/)
        .filter(
          (t) =>
            t.length > 1 &&
            !["맛집", "후기", "추천", "솔직후기", "내돈내산"].includes(t),
        ),
    ),
  ];
  const matches = tokens.filter((t) => title.includes(t)).length;
  if (place.trim().length >= 2)
    return title.includes(place.trim()) ? 100 + matches : 0;
  return tokens.length >= 2 && matches === tokens.length ? matches : 0;
}
export async function loadRelevantOwnerReviews(input: {
  keyword: string;
  place: string;
}): Promise<OwnerReview[]> {
  const { data } = await readState();
  return data.sources
    .filter((s) => s.group === "owner" && s.status === "ok")
    .map((s) => ({
      s,
      score: ownerReviewScore(s.title, input.keyword, input.place),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .flatMap(({ s }) => {
      const v = data.versions.find(
        (v) => v.id === (s.currentVersionId || s.versions.at(-1)),
      );
      return v?.text
        ? [
            {
              sourceId: s.id,
              versionId: v.id,
              url: s.url,
              title: s.title,
              text: v.text.slice(0, 10000),
            },
          ]
        : [];
    });
}
