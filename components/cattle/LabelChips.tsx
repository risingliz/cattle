import { LABEL_COLORS } from "@/lib/labels";
import type { Label } from "@/lib/types";

/** 개체에 붙은 라벨을 작은 색 칩으로. 라벨이 없으면 아무것도 그리지 않는다. */
export function LabelChips({ labels, className = "" }: { labels: Label[]; className?: string }) {
  if (labels.length === 0) return null;
  return (
    <span className={`inline-flex flex-wrap items-center gap-1 ${className}`}>
      {labels.map((label) => (
        <span
          key={label.id}
          className={`rounded px-1.5 py-1 text-[11px] leading-none font-semibold whitespace-nowrap ${LABEL_COLORS[label.color].chip}`}
        >
          {label.name}
        </span>
      ))}
    </span>
  );
}

/** 배치도처럼 자리가 좁은 곳에 쓰는 색 점. 이름은 툴팁과 스크린리더로 전달한다. */
export function LabelDots({ labels }: { labels: Label[] }) {
  if (labels.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5">
      {labels.map((label) => (
        <span
          key={label.id}
          title={label.name}
          aria-label={label.name}
          role="img"
          className={`inline-block size-2 rounded-full ${LABEL_COLORS[label.color].dot}`}
        />
      ))}
    </span>
  );
}
