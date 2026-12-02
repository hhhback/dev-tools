import type { State } from "./model";
export function markdown(s: State) {
  return [
    "# 콘텐츠 리서치 내보내기",
    ...s.knowledge.map(
      (k) =>
        `## ${k.title}\n종류: ${k.kind} · 현재 검토: ${k.reviewStatus || "해당 없음"}\n${k.text}`,
    ),
    ...s.reports.map(
      (r) =>
        `## 보고서: ${r.title}\n출처: ${r.origin} · 조사자: ${r.researcher ?? "미확인"} · 완료: ${r.completedAt ?? "미확인"}\n모델: ${r.model ?? "미확인"} · 비용: ${r.cost ?? "미확인"}\n첨부 자료: ${JSON.stringify(r.coverage)}\n외부 보고 표본: ${JSON.stringify(r.studyCoverage ?? null)}\n한계: ${r.limitations}\n${r.original}`,
    ),
    ...s.findings.map(
      (f) =>
        `## 발견: ${f.title}\n분류: ${f.kind} · 검토: ${f.review}\n${f.detail}\n표본: ${f.sampleSize ?? "미확인"} / 분모: ${f.denominator ?? "미확인"} · 기간: ${f.period ?? "미확인"}\n비교: ${f.comparison}\n한계: ${f.limitations}\n대안: ${f.alternatives}\n미해결: ${f.unresolved.join("; ")}\n${f.evidence
          .map((e) => {
            const v = s.versions.find((v) => v.id === e.versionId),
              src = s.sources.find((x) => x.id === v?.sourceId);
            return `[${src?.title}](${src?.url})\n버전: ${e.versionId} · SHA-256: ${e.hash} · UTF-16 [${e.start},${e.end})\n> ${e.quote}`;
          })
          .join("\n\n")}`,
    ),
    ...s.notes.map(
      (n) =>
        `### 팀 메모 · ${n.targetId}\n${n.author} · ${n.createdAt}\n${n.text}`,
    ),
  ].join("\n\n");
}
export function streamText(text: string, headers: Record<string, string> = {}) {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  return new Response(
    new ReadableStream({
      pull(c) {
        if (offset >= bytes.length) {
          c.close();
          return;
        }
        c.enqueue(bytes.slice(offset, offset + 32768));
        offset += 32768;
      },
    }),
    { headers: { "Cache-Control": "no-store", ...headers } },
  );
}
