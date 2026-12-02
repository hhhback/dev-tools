import { z } from "zod";
import type { State, Run, Finding } from "./model";
import { id, validateEvidence } from "./domain";
export const SYNTHESIS = "__comparison__";
const clip = (text: string, n: number) => Array.from(text).slice(0, n).join("");
export function comparisonInput(s: State, r: Run) {
  return JSON.stringify({
    research_prompt: r.promptText,
    project: r.projectSnapshot,
    coverage: {
      selected: r.versionIds.length,
      successful: r.attempts.filter(
        (a) => a.versionId !== SYNTHESIS && a.status === "done",
      ).length,
    },
    scope:
      "Bounded comparison: only first validated finding/excerpt per article. Not whole-corpus evidence.",
    sources: r.versionIds.map((key) => {
      const v = s.versions.find((v) => v.id === key)!,
        src = s.sources.find((src) => src.id === v.sourceId)!;
      const f = s.findings.find(
        (f) =>
          f.reportId === r.reportId &&
          f.evidence.length === 1 &&
          f.evidence[0].versionId === key,
      );
      return {
        versionId: key,
        hash: v.hash,
        start: f?.evidence[0].start || 0,
        kind: f?.kind || null,
        title: clip(src.title, 200),
        author: clip(src.author, 100),
        place: clip(src.place, 100),
        region: clip(src.region, 100),
        publishedAt: src.publishedAt,
        visitedAt: src.visitedAt,
        observation: f ? clip(f.detail, 200) : null,
        excerpt: clip(f?.evidence[0].quote || v.text, 400),
      };
    }),
  });
}
export const comparisonSchema = z
  .object({
    findings: z
      .array(
        z
          .object({
            title: z.string().max(300),
            detail: z.string().max(1500),
            kind: z.enum(["interpretation", "hypothesis"]),
            citations: z
              .array(
                z
                  .object({
                    versionId: z.string(),
                    quote: z.string().min(1).max(400),
                  })
                  .strict(),
              )
              .min(2)
              .max(10),
            comparison: z.string().min(1).max(1000),
            counterexample: z.string().max(1000),
            alternatives: z.string().max(1000),
            limitations: z.string().max(1000),
            period: z.string().nullable(),
          })
          .strict(),
      )
      .max(3),
  })
  .strict();
export function comparisonFindings(
  s: State,
  r: Run,
  output: unknown,
  inputSnapshot: string,
): Finding[] {
  const parsed = comparisonSchema.parse(output),
    input = JSON.parse(inputSnapshot) as {
      sources: {
        versionId: string;
        excerpt: string;
        start: number;
        hash: string;
      }[];
    };
  return parsed.findings.map((f) => {
    const evidence = f.citations.map((c) => {
      const supplied = input.sources.find((x) => x.versionId === c.versionId);
      if (!supplied || !supplied.excerpt.includes(c.quote))
        throw Error("비교 입력에 없는 인용");
      const v = s.versions.find((v) => v.id === c.versionId);
      if (!v) throw Error("비교 버전 없음");
      if (
        supplied.hash !== v.hash ||
        supplied.excerpt.indexOf(c.quote) !==
          supplied.excerpt.lastIndexOf(c.quote)
      )
        throw Error("비교 인용 해시/유일성 불일치");
      const start = supplied.start + supplied.excerpt.indexOf(c.quote);
      const e = {
        versionId: v.id,
        hash: v.hash,
        quote: c.quote,
        start,
        end: start + c.quote.length,
      };
      validateEvidence(s, e, r.versionIds);
      return e;
    });
    const size = new Set(evidence.map((e) => e.versionId)).size;
    if (size < 2) throw Error("서로 다른 원문 두 개 이상의 근거가 필요합니다.");
    const unsupported =
      /조회수|유입|전환율|예약률|매출|클릭률|검색\s*순위|상위\s*노출|사진\s*품질/.test(
        f.detail + " " + f.title,
      );
    return {
      id: id(),
      reportId: r.reportId,
      title: f.title,
      detail: f.detail,
      kind: unsupported ? "hypothesis" : f.kind,
      evidence,
      unresolved: unsupported ? ["성과 관련 주장: 추가 검증 필요"] : [],
      limitations:
        "각 글의 첫 검증 관찰/발췌(최대 400자)만 비교. " + f.limitations,
      alternatives: `반례: ${f.counterexample}\n대안: ${f.alternatives}`,
      sampleSize: size,
      denominator: r.versionIds.length,
      comparison: f.comparison,
      period: f.period,
      review: "unreviewed",
    };
  });
}
