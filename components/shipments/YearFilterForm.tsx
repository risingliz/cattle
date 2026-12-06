"use client";

import { secondaryButtonClass } from "@/components/ui/classes";

export function YearFilterForm({
  years,
  selectedYear,
  label,
}: {
  years: number[];
  selectedYear: number | null;
  /** 라벨 분리 보기 상태를 연도를 바꿔도 유지한다 */
  label?: string;
}) {
  return (
    <form className="flex items-center gap-2">
      {label && <input type="hidden" name="label" value={label} />}
      <select
        name="year"
        defaultValue={selectedYear ?? ""}
        className="rounded-md border border-black/15 bg-white px-3 py-1.5 text-sm dark:border-white/15 dark:bg-black/20"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        <option value="">전체 연도</option>
        {years.map((y) => (
          <option key={y} value={y}>
            {y}년
          </option>
        ))}
      </select>
      <button type="submit" className={secondaryButtonClass}>
        적용
      </button>
    </form>
  );
}
