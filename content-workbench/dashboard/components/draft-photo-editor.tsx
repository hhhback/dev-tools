"use client";
import { useState } from "react";
import type { DraftJob } from "@/lib/drafting/model";
export default function DraftPhotoEditor({
  job,
  onArrange,
}: {
  job: DraftJob;
  onArrange: (numbers: number[], grouped: boolean) => void;
}) {
  const [selected, setSelected] = useState<number[]>([]);
  return (
    <details className="draft-photo-editor" open>
      <summary>사진 배치 편집</summary>
      <p className="draft-footnote">
        사진을 원하는 순서로 선택하고 본문에 커서를 놓으세요. 선택한 사진은 기존
        위치에서 옮겨집니다.
      </p>
      <div className="draft-photo-picker">
        {job.photos.map((photo, i) => (
          <button
            key={photo.id}
            type="button"
            aria-label={`사진 ${i + 1} 선택`}
            aria-pressed={selected.includes(i + 1)}
            onClick={() =>
              setSelected((current) =>
                current.includes(i + 1)
                  ? current.filter((n) => n !== i + 1)
                  : [...current, i + 1],
              )
            }
          >
            <img
              loading="lazy"
              src={`/api/drafts?id=${job.id}&photo=${photo.id}`}
              alt=""
            />
            <span>
              사진 {i + 1}
              {selected.includes(i + 1)
                ? ` · ${selected.indexOf(i + 1) + 1}번째`
                : ""}
            </span>
          </button>
        ))}
      </div>
      <div className="draft-actions">
        <button
          type="button"
          disabled={selected.length < 2 || selected.length > 6}
          onClick={() => {
            onArrange(selected, true);
            setSelected([]);
          }}
        >
          선택 사진 묶어 넣기
        </button>
        <button
          type="button"
          disabled={!selected.length}
          onClick={() => {
            onArrange(selected, false);
            setSelected([]);
          }}
        >
          한 장씩 넣기 / 묶음 풀기
        </button>
        <button
          type="button"
          disabled={!selected.length}
          onClick={() => setSelected([])}
        >
          선택 해제
        </button>
      </div>
      <p className="draft-footnote">
        한 묶음은 2~6장입니다. 다른 순서로 다시 선택하면 순서도 바뀝니다. 묶음
        표시를 글에서 옮겨 위치를 조정할 수도 있어요.
      </p>
    </details>
  );
}
