"use client";
import { useState } from "react";
import { PHOTO_TOKEN, photoNumbers } from "@/lib/drafting/photos";
import type { DraftJob, Photo } from "@/lib/drafting/model";
function InlinePhoto({
  jobId,
  photo,
  caption,
}: {
  jobId: string;
  photo: Photo;
  caption: string;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <figure>
      {failed ? (
        <p className="draft-photo-error">
          사진을 불러오지 못했어요. 페이지를 새로고침해 주세요.
        </p>
      ) : (
        <img
          src={`/api/drafts?id=${encodeURIComponent(jobId)}&photo=${encodeURIComponent(photo.id)}`}
          alt={caption}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
export default function DraftArticle({
  job,
  title,
  body,
}: {
  job: DraftJob;
  title: string;
  body: string;
}) {
  const parts = body.split(new RegExp(`(${PHOTO_TOKEN.source})`, "g"));
  const used = new Set<string>();
  function photoBlock(photo: Photo, index: number, key: string) {
    const caption =
      job.result?.photoNotes.find((n) => n.photoId === photo.id)?.caption ||
      photo.caption ||
      `사진 ${index + 1}`;
    return (
      <InlinePhoto
        key={`${job.id}-${key}`}
        jobId={job.id}
        photo={photo}
        caption={caption}
      />
    );
  }
  return (
    <article className="draft-article" aria-label="사진 포함 글 미리보기">
      <h2>{title}</h2>
      {parts.map((part, i) => {
        const numbers = photoNumbers(part);
        if (numbers?.length === 1 && job.photos[numbers[0] - 1]) {
          const photo = job.photos[numbers[0] - 1];
          used.add(photo.id);
          return photoBlock(photo, numbers[0] - 1, String(i));
        }
        if (numbers) {
          return (
            <div
              className={
                numbers.length > 1 ? "draft-photo-group" : "draft-photo-single"
              }
              data-count={numbers.length}
              key={i}
              aria-label={
                numbers.length > 1
                  ? `사진 ${numbers.join(", ")} 묶음`
                  : undefined
              }
            >
              {numbers.map((number, position) => {
                const photo = job.photos[number - 1];
                if (!photo)
                  return (
                    <p className="draft-photo-error" key={position}>
                      사진 {number}이 없습니다. 본문에서 사진 번호를 수정해
                      주세요.
                    </p>
                  );
                used.add(photo.id);
                return photoBlock(photo, number - 1, `${i}-${position}`);
              })}
            </div>
          );
        }
        return part.trim() ? (
          <div className="draft-article-text" key={i}>
            {part
              .trim()
              .split(/\n\s*\n/)
              .map((paragraph, n) =>
                /^##\s+/.test(paragraph) ? (
                  <h3 key={n}>{paragraph.replace(/^##\s+/, "")}</h3>
                ) : (
                  <p key={n}>{paragraph}</p>
                ),
              )}
          </div>
        ) : null;
      })}
      {job.photos.some((p) => !used.has(p.id)) && (
        <aside>
          <details>
            <summary>
              본문에 배치하지 않은 사진{" "}
              {job.photos.filter((p) => !used.has(p.id)).length}장
            </summary>
            <p>글 수정에서 사진을 넣을 위치를 선택해 주세요.</p>
            <div className="draft-unused-photos">
              {job.photos.map((p, i) =>
                !used.has(p.id) ? photoBlock(p, i, `unused-${i}`) : null,
              )}
            </div>
          </details>
        </aside>
      )}
    </article>
  );
}
