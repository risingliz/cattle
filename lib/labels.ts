import type { Label, LabelColor } from "./types";

/**
 * 설정 화면에서 고를 수 있는 라벨 색. Tailwind가 클래스를 찾을 수 있도록 전체 문자열로 둔다.
 * checked 는 개체 상세의 체크박스(peer)가 체크됐을 때 칩을 칠하는 같은 색이다.
 */
export const LABEL_COLORS: Record<LabelColor, { name: string; chip: string; checked: string; dot: string }> = {
  amber: {
    name: "주황",
    chip: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
    checked: "peer-checked:bg-amber-100 peer-checked:text-amber-800 dark:peer-checked:bg-amber-500/20 dark:peer-checked:text-amber-200",
    dot: "bg-amber-500",
  },
  blue: {
    name: "파랑",
    chip: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200",
    checked: "peer-checked:bg-sky-100 peer-checked:text-sky-800 dark:peer-checked:bg-sky-500/20 dark:peer-checked:text-sky-200",
    dot: "bg-sky-500",
  },
  teal: {
    name: "청록",
    chip: "bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200",
    checked: "peer-checked:bg-teal-100 peer-checked:text-teal-800 dark:peer-checked:bg-teal-500/20 dark:peer-checked:text-teal-200",
    dot: "bg-teal-500",
  },
  purple: {
    name: "보라",
    chip: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200",
    checked: "peer-checked:bg-violet-100 peer-checked:text-violet-800 dark:peer-checked:bg-violet-500/20 dark:peer-checked:text-violet-200",
    dot: "bg-violet-500",
  },
  pink: {
    name: "분홍",
    chip: "bg-pink-100 text-pink-800 dark:bg-pink-500/20 dark:text-pink-200",
    checked: "peer-checked:bg-pink-100 peer-checked:text-pink-800 dark:peer-checked:bg-pink-500/20 dark:peer-checked:text-pink-200",
    dot: "bg-pink-500",
  },
  gray: {
    name: "회색",
    chip: "bg-black/10 text-black/70 dark:bg-white/15 dark:text-white/80",
    checked: "peer-checked:bg-black/10 peer-checked:text-black/70 dark:peer-checked:bg-white/15 dark:peer-checked:text-white/80",
    dot: "bg-black/40 dark:bg-white/50",
  },
};

export const LABEL_COLOR_KEYS = Object.keys(LABEL_COLORS) as LabelColor[];

export function isLabelColor(v: string): v is LabelColor {
  return (LABEL_COLOR_KEYS as string[]).includes(v);
}

/**
 * 목록 화면의 라벨 분리 보기. URL ?label= 값으로 표현한다.
 *  - 없음: 전체
 *  - "<id>": 그 라벨이 붙은 소만
 *  - "-<id>": 그 라벨이 붙지 않은 소만 (예: 위탁 제외 = 내 소)
 */
export type LabelFilter =
  | { kind: "all" }
  | { kind: "include"; label: Label }
  | { kind: "exclude"; label: Label };

export function parseLabelFilter(param: string | undefined, labels: Label[]): LabelFilter {
  if (!param) return { kind: "all" };
  const exclude = param.startsWith("-");
  const id = exclude ? param.slice(1) : param;
  const label = labels.find((l) => l.id === id);
  if (!label) return { kind: "all" };
  return exclude ? { kind: "exclude", label } : { kind: "include", label };
}

export function labelFilterParam(filter: LabelFilter): string | undefined {
  if (filter.kind === "all") return undefined;
  return filter.kind === "exclude" ? `-${filter.label.id}` : filter.label.id;
}

export function labelFilterTitle(filter: LabelFilter): string | null {
  if (filter.kind === "all") return null;
  return filter.kind === "exclude" ? `${filter.label.name} 제외` : filter.label.name;
}

export function matchesLabelFilter(cattleLabels: Label[], filter: LabelFilter): boolean {
  if (filter.kind === "all") return true;
  const has = cattleLabels.some((l) => l.id === filter.label.id);
  return filter.kind === "include" ? has : !has;
}
