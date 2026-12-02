"use client";
import { useEffect, useState } from "react";
import type { DraftJob } from "@/lib/drafting/model";
export default function DraftProgress({ job }: { job: DraftJob | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const running = !!job && !["done", "failed"].includes(job.status);
  function elapsed(timestamp?: string) {
    const start = timestamp ? Date.parse(timestamp) : NaN;
    return now && Number.isFinite(start)
      ? Math.max(0, Math.floor((now - start) / 1000))
      : 0;
  }
  const idleSeconds = elapsed(job?.updatedAt);
  const engine = job?.engine?.stage === job?.status ? job?.engine : undefined;
  const requestSeconds = engine ? elapsed(engine.startedAt) : idleSeconds;
  const totalSeconds = elapsed(job?.createdAt);
  const analyzed = job?.knowledge?.analyses.length || 0;
  const references = job?.references.length || 0;
  const delayed = running && requestSeconds >= 90;
  const stages =
    job?.kind === "review"
      ? [
          ["queued", "수정본 저장"],
          ["reviewing", "Codex 검토"],
          ["done", "결과 확인"],
        ]
      : job?.promptVersion === "honey-reference-v9"
        ? [
            ["queued", "요청 접수"],
            ["searching", "자료 수집"],
            ["writing", "분석·작성·자체 퇴고"],
            ["done", "완성"],
          ]
        : [
            ["queued", "요청 접수"],
            ["searching", "자료 수집"],
            ["analyzing", "글별 분석"],
            ["planning", "지식·구성"],
            ["writing", "본문 작성"],
            ["refining", "퇴고"],
            ["done", "완성"],
          ];
  const stage = job?.status || "queued";
  const failed = stage === "failed";
  const last =
    job?.progress?.filter((p) => p.stage !== "failed").at(-1)?.stage ||
    "queued";
  const current = stages.findIndex(([key]) => key === (failed ? last : stage));
  return (
    <div className="draft-progress" aria-label="작업 진행 상황">
      <ol>
        {stages.map(([key, label], i) => (
          <li
            key={key}
            aria-current={i === current ? "step" : undefined}
            className={
              i < current
                ? "complete"
                : i === current
                  ? failed
                    ? "stopped"
                    : "current"
                  : ""
            }
          >
            <span>
              {i < current ? "✓" : failed && i === current ? "!" : i + 1}
            </span>
            {label}
          </li>
        ))}
      </ol>
      <p role="status">{job?.message || "요청을 보내고 있어요."}</p>
      {running && job?.status === "analyzing" && references > analyzed && (
        <p>
          참고 글 {references}개 중 {analyzed}개 완료 · 지금 {analyzed + 1}~
          {Math.min(analyzed + 2, references)}번째 글 분석 응답을 기다리고
          있어요.
        </p>
      )}
      {running && (
        <small>
          전체 경과 {Math.floor(totalSeconds / 60)}분 {totalSeconds % 60}초 ·
          이번 AI 요청 {Math.floor(requestSeconds / 60)}분 {requestSeconds % 60}
          초
        </small>
      )}
      {running && (
        <p className="draft-footnote">
          {job?.promptVersion === "honey-reference-v9"
            ? "참고 글을 읽은 뒤 AI 요청 한 번으로 작성합니다. 별도 재검토는 완성 후 선택할 수 있어요."
            : "글 분석·구성·작성·퇴고를 차례로 진행합니다. 결과가 도착할 때 진행 내용이 갱신됩니다."}
        </p>
      )}
      {running && (
        <small>
          마지막 진행 업데이트 이후 {Math.floor(idleSeconds / 60)}분{" "}
          {idleSeconds % 60}초
        </small>
      )}
      {delayed && (
        <div className="draft-wait" role="status">
          현재 단계의 AI 응답을 기다리고 있어요. 완료된 자료는 저장되어
          있습니다. 한 번의 요청이 5분을 넘으면 시간 초과로 표시합니다.
        </div>
      )}
      {failed && (
        <div className="draft-error" role="alert">
          작업 중단: {job?.error || "작업을 완료하지 못했습니다."} 사진과 수집
          자료는 저장되어 있습니다.
        </div>
      )}
      {job?.collection && job.kind !== "review" && (
        <small>
          후보 {job.collection.candidates}개 · 본문 {job.collection.read}개 ·
          선정 {job.collection.selected}개
        </small>
      )}
      {job?.knowledge && (
        <details>
          <summary>
            추출한 작성 지식 ·{" "}
            {job.knowledge.analyses.reduce((n, a) => n + a.patterns.length, 0)}
            개 패턴
          </summary>
          {job.knowledge.analyses.map((a) => (
            <article key={a.referenceId}>
              <strong>
                {job.references.find((r) => r.id === a.referenceId)?.title}
              </strong>
              {a.patterns.map((p, i) => (
                <div key={i}>
                  <p>
                    <b>{p.category}</b> · {p.technique}
                  </p>
                  <blockquote>{p.quote}</blockquote>
                  <p>적용 방법: {p.reuse}</p>
                  <small>{p.boundary}</small>
                </div>
              ))}
            </article>
          ))}
          {job.knowledge.blueprint && (
            <>
              <h3>이번 글 구성안</h3>
              <p>{job.knowledge.blueprint.angle}</p>
              {!!job.knowledge.blueprint.ownerEvidence?.length && (
                <details>
                  <summary>연결된 내 방문 기록</summary>
                  <p>
                    기존에 발행한 본인 기록입니다. 이번 방문이나 현재 가격으로
                    새로 확인한 정보는 아닙니다.
                  </p>
                  {job.knowledge.blueprint.ownerEvidence.map((e, i) => {
                    const source = job.ownerContext?.find(
                      (s) => s.sourceId === e.sourceId,
                    );
                    return (
                      <article key={i}>
                        <strong>{e.topic}</strong>
                        {source && (
                          <p>
                            <a
                              href={source.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {source.title}
                            </a>
                          </p>
                        )}
                        <blockquote>{e.quote}</blockquote>
                        <p>{e.matchReason}</p>
                        <p>{e.framing}</p>
                      </article>
                    );
                  })}
                </details>
              )}
              {!!job.knowledge.blueprint.contentEvidence?.length && (
                <details>
                  <summary>본문 정보의 출처와 사용 계획</summary>
                  {job.knowledge.blueprint.contentEvidence.map((e, i) => {
                    const source = job.references.find(
                      (r) => r.id === e.referenceId,
                    );
                    const label = {
                      background: "배경 설명",
                      reported_fact: "참고 후기의 정보",
                      reported_opinion: "다른 방문자의 평가",
                      do_not_use: "사용 제외",
                    }[e.useAs];
                    return (
                      <article key={i}>
                        <strong>
                          {e.topic} · {label}
                        </strong>
                        {source && (
                          <p>
                            <a
                              href={source.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {source.title}
                            </a>
                          </p>
                        )}
                        <blockquote>{e.quote}</blockquote>
                        <p>{e.framing}</p>
                      </article>
                    );
                  })}
                </details>
              )}
              {job.knowledge.blueprint.outline.map((s, i) => (
                <article key={i}>
                  <strong>{s.heading}</strong>
                  <p>{s.purpose}</p>
                  <ul>
                    {s.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </>
          )}
        </details>
      )}
      {job?.progress && job.progress.length > 0 && (
        <details>
          <summary>진행 기록</summary>
          {job.progress.map((p, i) => (
            <p key={i}>
              {new Date(p.at).toLocaleTimeString("ko-KR")} · {p.message}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}
