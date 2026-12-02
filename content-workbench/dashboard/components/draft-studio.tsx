"use client";
import { useEffect, useState, useRef } from "react";
import type { DraftJob } from "@/lib/drafting/model";
import "./draft-studio.css";
import DraftArticle from "./draft-article";
import DraftPhotoEditor from "./draft-photo-editor";
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  arrangePhotos,
} from "@/lib/drafting/photos";
import DraftProgress from "./draft-progress";
import DraftPublish from "./draft-publish";
type Upload = { file: File; url: string; caption: string };
export default function DraftStudio() {
  const [editing, setEditing] = useState(false);
  const [pollEpoch, setPollEpoch] = useState(0);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const uploadUrls = useRef(new Set<string>());
  useEffect(() => {
    const urls = uploadUrls.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);
  const [ready, setReady] = useState<boolean | null>(null),
    [keyword, setKeyword] = useState(""),
    [photos, setPhotos] = useState<Upload[]>([]),
    [job, setJob] = useState<DraftJob | null>(null),
    [active, setActive] = useState(""),
    [sending, setSending] = useState(false),
    [error, setError] = useState(""),
    [body, setBody] = useState(""),
    [title, setTitle] = useState(""),
    [copied, setCopied] = useState(false),
    [reviewSending, setReviewSending] = useState(false),
    [undoEdit, setUndoEdit] = useState<{ title: string; body: string } | null>(
      null,
    ),
    [recent, setRecent] = useState<
      { id: string; keyword: string; title?: string | null }[]
    >([]);
  const busy =
    sending ||
    reviewSending ||
    (!!active && !job) ||
    (!!job && !["done", "failed"].includes(job.status));
  async function refresh() {
    const r = await fetch("/api/drafts");
    const d = await r.json();
    if (!r.ok) throw Error(d.error);
    setReady(d.ready);
    setRecent(d.jobs);
  }
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
    const requested = new URLSearchParams(window.location.search).get("draft");
    setActive(requested || localStorage.getItem("draft-last") || "");
  }, []);
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const r = await fetch(`/api/drafts?id=${active}`);
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        if (stopped) return;
        setJob(d);
        if (d.status === "done") {
          const saved = localStorage.getItem(`draft-edit-${active}`);
          const edit = saved ? JSON.parse(saved) : null;
          setBody(edit?.body ?? d.result?.body ?? "");
          setTitle(edit?.title ?? d.result?.titles[0] ?? "");
          refresh().catch(() => {});
        } else if (d.status === "failed" && d.result) {
          const saved = localStorage.getItem(`draft-edit-${active}`);
          const edit = saved ? JSON.parse(saved) : null;
          setBody(edit?.body ?? d.result.body);
          setTitle(edit?.title ?? d.result.titles[0]);
        } else if (d.status !== "failed") timer = setTimeout(poll, 2000);
      } catch (e) {
        if (!stopped) {
          setError((e as Error).message);
          timer = setTimeout(poll, 5000);
        }
      }
    }
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, pollEpoch]);
  function edit(nextTitle: string, nextBody: string) {
    setTitle(nextTitle);
    setBody(nextBody);
    localStorage.setItem(
      `draft-edit-${active}`,
      JSON.stringify({ title: nextTitle, body: nextBody }),
    );
  }
  async function upload(files: FileList | null) {
    if (!files) return;
    const selected = Array.from(files);
    if (photos.length + selected.length > MAX_PHOTOS) {
      setError("사진은 최대 30장까지 넣을 수 있어요.");
      return;
    }
    if (selected.some((file) => file.size > MAX_PHOTO_BYTES)) {
      setError("사진 한 장은 8MB 이하여야 해요.");
      return;
    }
    const added = selected.map((file) => {
      const url = URL.createObjectURL(file);
      uploadUrls.current.add(url);
      return { file, url, caption: "" };
    });
    setPhotos((p) => [...p, ...added]);
    setError("");
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      const form = new FormData(e.currentTarget);
      photos.forEach((p, i) => {
        form.append("photos", p.file);
        form.append(`caption-${i}`, p.caption);
      });
      const r = await fetch("/api/drafts", { method: "POST", body: form });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setJob(null);
      setBody("");
      setTitle("");
      selectJob(d.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }
  function selectJob(id: string) {
    setEditing(false);
    setJob(null);
    setUndoEdit(null);
    setActive(id);
    localStorage.setItem("draft-last", id);
    const url = new URL(window.location.href);
    url.searchParams.set("draft", id);
    window.history.replaceState(null, "", url);
  }
  async function reviewEdits() {
    if (!job) return;
    setReviewSending(true);
    setError("");
    try {
      const r = await fetch("/api/drafts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: job.id, title, body }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      selectJob(data.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReviewSending(false);
    }
  }
  async function retryJob() {
    if (!job) return;
    setSending(true);
    setError("");
    try {
      const r = await fetch("/api/drafts/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: job.id }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      setJob({
        ...job,
        status: "queued",
        error: null,
        message: "저장된 자료부터 이어서 실행합니다.",
      });
      setPollEpoch((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([`# ${title}\n\n${body}`], {
        type: "text/markdown;charset=utf-8",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "블로그-초안.md";
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <main className="draft-app">
      <header className="draft-top">
        <a href="/" className="draft-brand">
          콘텐츠 초안
        </a>
        <span className="draft-connection">
          ●{" "}
          {ready === null
            ? "연결 확인 중"
            : ready
              ? "사용 준비 완료"
              : "로컬 Codex 연결 필요"}
        </span>
      </header>
      <section className="draft-intro">
        <h1>키워드를 넣으면 글이 시작돼요.</h1>
        <p>
          참고 글의 말투와 구성을 살려 작성해요. 사진과 방문 메모는 선택이에요.
        </p>
      </section>
      {error && (
        <div className="draft-error" role="alert">
          {error}
        </div>
      )}
      <div className="draft-grid">
        <details className="draft-input-wrap" open={!active && !sending}>
          <summary>입력 내용 · 다시 만들기</summary>
          <form className="draft-panel" onSubmit={submit}>
            <label>
              어떤 키워드로 쓸까요?
              <input
                name="keyword"
                placeholder="예: 성수 파스타 맛집"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                required
                minLength={2}
                maxLength={100}
              />
            </label>
            <label className="draft-upload">
              + 사진 선택{" "}
              <span>
                {photos.length
                  ? `${photos.length}/30장 선택됨 · 더 추가하기`
                  : "선택 사항 · 최대 30장 · JPG, PNG, WebP"}
              </span>
              <input
                aria-label="사진 추가"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => {
                  upload(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <div className="draft-photos">
              {photos.map((p, i) => (
                <article key={p.url}>
                  <img src={p.url} alt={`사진 ${i + 1}`} />
                  <button
                    type="button"
                    className="draft-remove"
                    aria-label={`사진 ${i + 1} 삭제`}
                    onClick={() => {
                      URL.revokeObjectURL(p.url);
                      uploadUrls.current.delete(p.url);
                      setPhotos(photos.filter((_, n) => n !== i));
                    }}
                  >
                    ×
                  </button>
                </article>
              ))}
            </div>
            <details>
              <summary>
                메모·추가 설정 <span>선택</span>
              </summary>
              <label>
                가게 이름
                <input
                  name="place"
                  maxLength={150}
                  placeholder="다녀온 가게 이름"
                />
              </label>
              <label>
                실제 경험과 꼭 넣을 내용
                <textarea
                  name="notes"
                  maxLength={3000}
                  rows={4}
                  placeholder="먹은 메뉴, 맛, 가격, 대기 시간 등 직접 확인한 내용을 적어주세요."
                />
              </label>
              <label>
                광고·협찬 여부
                <select name="disclosure" defaultValue="unknown">
                  <option value="unknown">아직 선택하지 않음</option>
                  <option value="none">광고·협찬 없음</option>
                  <option value="sponsored">광고·협찬 있음</option>
                </select>
              </label>
              <label>
                참고 글 본문 (선택)
                <textarea
                  name="referenceText"
                  rows={4}
                  maxLength={12000}
                  placeholder="참고하고 싶은 글의 본문을 붙여넣으세요."
                />
              </label>
            </details>
            <button
              className="draft-generate"
              disabled={!ready || keyword.trim().length < 2 || busy}
            >
              {busy ? "초안 만드는 중…" : "초안 만들기"}
            </button>
            <p className="draft-footnote">
              사진·참고 글을 Codex에 보내 분석합니다. 현재 계정 한도를 사용해요.
            </p>
          </form>
        </details>
        {(job || sending || active) && <DraftProgress job={job} />}
        {(job || sending || active) && (
          <section className="draft-panel draft-output">
            <div className="draft-panel-heading">
              <span>나의 초안</span>
              <small>검토 후 발행</small>
            </div>
            {job?.status === "failed" && (
              <div role="alert" className="draft-error">
                {job.error}
                <button disabled={sending} onClick={retryJob}>
                  저장된 자료로 이어서 실행
                </button>
                {job.result &&
                  " 저장된 글은 아래에서 수정하거나 다시 검토할 수 있어요."}
              </div>
            )}
            {!job || !["done", "failed"].includes(job.status) ? (
              <div className="draft-empty">
                <span className="draft-pulse">✳</span>
                <p>단계별로 처리 중입니다. 새로고침해도 작업은 계속됩니다.</p>
              </div>
            ) : !job.result ? (
              <p>입력 내용을 펼쳐 다시 시도해 주세요.</p>
            ) : (
              <>
                <details>
                  <summary>다른 제목 보기</summary>
                  <div className="draft-title-options">
                    {job.result?.titles.map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={title === t ? "selected" : ""}
                        onClick={() => edit(t, body)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </details>
                <label>
                  제목
                  <input
                    value={title}
                    onChange={(e) => edit(e.target.value, body)}
                  />
                </label>
                <div
                  className="draft-view-switch"
                  role="group"
                  aria-label="글 보기 방식"
                >
                  <button
                    aria-pressed={!editing}
                    onClick={() => setEditing(false)}
                  >
                    글 보기
                  </button>
                  <button
                    aria-pressed={editing}
                    onClick={() => setEditing(true)}
                  >
                    글 수정
                  </button>
                </div>
                <div hidden={!editing}>
                  <label>
                    본문
                    <textarea
                      ref={editorRef}
                      aria-label="본문"
                      className="draft-body"
                      value={body}
                      onChange={(e) => edit(title, e.target.value)}
                    />
                  </label>
                  <DraftPhotoEditor
                    key={job.id}
                    job={job}
                    onArrange={(numbers, grouped) => {
                      const el = editorRef.current;
                      const result = arrangePhotos(
                        body,
                        numbers,
                        el?.selectionStart ?? body.length,
                        grouped,
                      );
                      edit(title, result.body);
                      requestAnimationFrame(() => {
                        el?.focus();
                        el?.setSelectionRange(result.cursor, result.cursor);
                      });
                    }}
                  />
                </div>
                <DraftArticle
                  key={job.id}
                  job={job}
                  title={title}
                  body={body}
                />
                <div className="draft-actions">
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          `${title}\n\n${body}`,
                        );
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2000);
                      } catch {
                        setError(
                          "복사가 차단됐습니다. 본문을 선택해 복사해주세요.",
                        );
                      }
                    }}
                  >
                    {copied ? "복사했어요" : "텍스트 복사"}
                  </button>
                  <button onClick={download}>파일 저장</button>
                  <button
                    disabled={
                      busy ||
                      !title.trim() ||
                      body.trim().length < 100 ||
                      title.length > 150 ||
                      body.length > 18000
                    }
                    onClick={reviewEdits}
                  >
                    {reviewSending ? "검토 요청 중…" : "수정한 글 검토"}
                  </button>
                  <small>수정 내용은 이 브라우저에 자동 저장</small>
                </div>
                <DraftPublish job={job} title={title} body={body} />
                {job.kind === "review" && job.review && (
                  <section
                    className="draft-review"
                    aria-label="Codex 검토 결과"
                  >
                    <h2>
                      Codex 검토 결과 ·{" "}
                      {
                        {
                          ready: "주요 문제 없음",
                          needs_confirmation: "사실 확인 필요",
                          needs_revision: "수정 권장",
                        }[job.review.verdict]
                      }
                    </h2>
                    <p>{job.review.summary}</p>
                    <small>
                      검토 대상은 제출 당시 글입니다. 이후 수정 내용은 다시
                      검토해 주세요.
                    </small>
                    {job.review.issues.map((issue, i) => (
                      <article key={i}>
                        {issue.quote && <blockquote>{issue.quote}</blockquote>}
                        <p>{issue.reason}</p>
                        <strong>제안</strong>
                        <p>{issue.suggestion}</p>
                      </article>
                    ))}
                    <details>
                      <summary>제출한 글 보기</summary>
                      <strong>{job.submitted?.title}</strong>
                      <pre>{job.submitted?.body}</pre>
                    </details>
                    <details>
                      <summary>Codex 수정 제안문 보기</summary>
                      <strong>{job.review.draft.titles[0]}</strong>
                      <pre>{job.review.draft.body}</pre>
                    </details>
                    {job.review.draft.checks.length > 0 && (
                      <ul>
                        {job.review.draft.checks.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    )}
                    <button
                      onClick={() => {
                        setUndoEdit({ title, body });
                        edit(
                          job.review!.draft.titles[0],
                          job.review!.draft.body,
                        );
                      }}
                    >
                      제안 적용
                    </button>
                    {undoEdit && (
                      <button
                        onClick={() => {
                          edit(undoEdit.title, undoEdit.body);
                          setUndoEdit(null);
                        }}
                      >
                        적용 취소
                      </button>
                    )}
                  </section>
                )}
                {job.kind !== "review" && job.review && (
                  <p className="draft-footnote">
                    별도 퇴고 완료 ·{" "}
                    {job.result?.checks.length
                      ? "발행 전 확인 사항이 남아 있어요."
                      : "제공 자료 기준으로 검토했어요."}
                  </p>
                )}
                <details>
                  <summary>
                    발행 전 확인 · {job.result?.checks.length || 0}개
                  </summary>
                  <ul>
                    {job.result?.checks.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </details>
                <details>
                  <summary>사진 분석과 캡션</summary>
                  {job.result?.photoNotes.map((n) => (
                    <article className="draft-photo-note" key={n.photoId}>
                      <img
                        src={`/api/drafts?id=${job.id}&photo=${n.photoId}`}
                        alt={n.caption}
                      />
                      <div>
                        <strong>{n.caption}</strong>
                        <p>{n.observation}</p>
                      </div>
                    </article>
                  ))}
                </details>
                <details>
                  <summary>
                    참고 사례에서 적용한 점 · {job.references.length}개
                  </summary>
                  {job.references.map((r) => (
                    <article className="draft-reference" key={r.id}>
                      {r.url ? (
                        <a href={r.url} target="_blank" rel="noreferrer">{r.title} ↗</a>
                      ) : <strong>{r.title}</strong>}
                      {job.result?.referenceLessons
                        .filter((l) => l.referenceId === r.id)
                        .map((l) => (
                          <div key={l.referenceId}>
                            <blockquote>{l.quote}</blockquote>
                            <p>{l.lesson}</p>
                            <strong>초안에 적용</strong>
                            <p>{l.application}</p>
                          </div>
                        ))}
                    </article>
                  ))}
                  {job.warnings.map((w) => (
                    <p className="draft-footnote" key={w}>
                      {w}
                    </p>
                  ))}
                </details>
              </>
            )}
          </section>
        )}
      </div>
      {recent.length > 0 && (
        <details className="draft-recents">
          <summary>이전 초안 보기</summary>
          {recent.map((r) => (
            <button
              disabled={busy}
              key={r.id}
              onClick={() => {
                selectJob(r.id);
              }}
            >
              {r.title || r.keyword} ↗
            </button>
          ))}
        </details>
      )}
    </main>
  );
}
