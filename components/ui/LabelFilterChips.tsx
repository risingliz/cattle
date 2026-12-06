import Link from "next/link";
import { LABEL_COLORS, labelFilterParam, type LabelFilter } from "@/lib/labels";
import type { Label } from "@/lib/types";

/**
 * 라벨로 나눠 보기: 전체 / 위탁 / 위탁 제외 ... 칩. ?label= 만 바꾸고 나머지 검색 조건(params)은 유지한다.
 * 라벨이 하나도 없으면 그리지 않는다.
 */
export function LabelFilterChips({
  labels,
  filter,
  basePath,
  params,
}: {
  labels: Label[];
  filter: LabelFilter;
  basePath: string;
  params: Record<string, string | undefined>;
}) {
  if (labels.length === 0) return null;

  const active = labelFilterParam(filter);
  const hrefFor = (label: string | undefined) => {
    const usp = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value && key !== "label") usp.set(key, value);
    }
    if (label) usp.set("label", label);
    const qs = usp.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  const options: { key: string | undefined; text: string; dot?: string }[] = [{ key: undefined, text: "전체" }];
  for (const label of labels) {
    options.push({ key: label.id, text: label.name, dot: LABEL_COLORS[label.color].dot });
    options.push({ key: `-${label.id}`, text: `${label.name} 제외` });
  }

  return (
    <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1">
      <span className="shrink-0 pr-0.5 text-[10px] font-semibold tracking-wider text-black/40 dark:text-white/40">
        라벨
      </span>
      {options.map((option) => {
        const isActive = option.key === active;
        return (
          <Link
            key={option.key ?? "all"}
            href={hrefFor(option.key)}
            aria-current={isActive ? "true" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold sm:min-h-8 ${
              isActive
                ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black"
                : "border-black/15 text-black/60 dark:border-white/15 dark:text-white/60"
            }`}
          >
            {option.dot && <span className={`inline-block size-2 rounded-full ${option.dot}`} />}
            {option.text}
          </Link>
        );
      })}
    </div>
  );
}
