"use client";
import { useState } from "react";
import type { DraftJob } from "@/lib/drafting/model";
import {
  buildPublication,
  publicationPhotoName,
} from "@/lib/drafting/publication";

export default function DraftPublish({
  job,
  title,
  body,
}: {
  job: DraftJob;
  title: string;
  body: string;
}) {
  const [message, setMessage] = useState("");
  const output = buildPublication(job, title, body);
  async function copy(kind: "title" | "body") {
    try {
      if (kind === "title") await navigator.clipboard.writeText(title);
      else if (
        typeof ClipboardItem !== "undefined" &&
        navigator.clipboard.write
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([output.fragment], { type: "text/html" }),
            "text/plain": new Blob([output.text], { type: "text/plain" }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(output.text);
        setMessage(
          "이 브라우저에서는 일반 텍스트로 복사했어요. HTML 파일도 사용할 수 있어요.",
        );
        return;
      }
      setMessage(
        kind === "title"
          ? "제목을 복사했어요. 편집기의 제목 칸에 붙여넣으세요."
          : "본문 서식을 복사했어요. 편집기의 본문에 붙여넣은 뒤 사진을 넣으세요.",
      );
    } catch {
      setMessage(
        "클립보드 접근이 차단됐어요. HTML 파일을 열어 본문을 선택하고 복사하세요.",
      );
    }
  }
  function downloadHtml() {
    const url = URL.createObjectURL(
      new Blob([output.html], { type: "text/html;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "article-body.html";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage(
      "HTML을 저장했어요. 브라우저에서 열면 사진을 넣을 자리가 표시됩니다.",
    );
  }
  return (
    <details className="draft-publish">
      <summary>초안 내보내기</summary>
      <p>
        제목과 본문을 따로 복사한 뒤 글쓰기 편집기에 붙여넣으세요. 사진
        안내 줄은 실제 사진으로 교체하고, 묶음은 글쓰기 편집기에서 다시
        배치하세요.
      </p>
      <div className="draft-actions">
        <button type="button" onClick={() => copy("title")}>
          제목 복사
        </button>
        <button type="button" onClick={() => copy("body")}>
          본문 복사
        </button>
        <button type="button" onClick={downloadHtml}>
          HTML 저장
        </button>
      </div>
      <p role="status" aria-live="polite">
        {message}
      </p>
      <p className="draft-footnote">
        사진은 HTML에 포함하지 않습니다. 붙여넣기 후 문단·서식·사진을
        확인하세요.
      </p>
      <h3>사진 넣을 순서</h3>
      {output.placements.length ? (
        <ol>
          {output.placements.map((group, i) => (
            <li key={i}>
              {group.numbers.length > 1
                ? `묶음 ${i + 1} · 선택한 순서대로 배치`
                : `사진 자리 ${i + 1}`}
              <div className="draft-actions">
                {group.numbers.map((n, index) => {
                  const photo = job.photos[n - 1];
                  return photo ? (
                    <a
                      key={index}
                      href={`/api/drafts?id=${encodeURIComponent(job.id)}&photo=${encodeURIComponent(photo.id)}`}
                      download={publicationPhotoName(n)}
                    >
                      {publicationPhotoName(n)} 받기
                    </a>
                  ) : (
                    <span key={index}>사진 {n} 없음</span>
                  );
                })}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p>본문에 사진 표시를 넣으면 다운로드 순서가 나타납니다.</p>
      )}
      <h3>발행 전 확인</h3>
      <ul>
        {[...output.warnings, ...(job.result?.checks || [])].map((text, i) => (
          <li key={i}>{text}</li>
        ))}
        <li>사진 안내 줄을 지우고 실제 사진으로 교체했는지 확인하세요.</li>
      </ul>
      <p className="draft-footnote">
        확인 목록과 원문 분석은 복사할 본문에 포함하지 않습니다. 현재 편집 중인
        제목과 본문이 내보내기에 반영됩니다.
      </p>
    </details>
  );
}
