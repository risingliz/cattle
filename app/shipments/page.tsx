import Link from "next/link";
import { Card, StatTile } from "@/components/ui/Card";
import { TraceNoLink } from "@/components/cattle/TraceNoLink";
import { HorizontalBarList } from "@/components/ui/HorizontalBarList";
import { SortableTh } from "@/components/ui/SortableTh";
import { SortChips } from "@/components/ui/SortChips";
import { YearFilterForm } from "@/components/shipments/YearFilterForm";
import { EbvGradeCode } from "@/components/cattle/EbvGradeCode";
import { LabelChips } from "@/components/cattle/LabelChips";
import { LabelFilterChips } from "@/components/ui/LabelFilterChips";
import { labelFilterParam, labelFilterTitle, matchesLabelFilter, parseLabelFilter } from "@/lib/labels";
import {
  EBV_TRAIT_ORDER,
  formatDate,
  formatKRW,
  formatPercent,
  getEbvGradeCode,
  getManagementNumber,
} from "@/lib/format";
import { getAllCattleWithProfitability, type CattleWithSummary } from "@/lib/queries";
import { calcMonthsBetween, type ProfitabilitySummary } from "@/lib/calculations";
import type { Cattle } from "@/lib/types";

export const dynamic = "force-dynamic";

const GRADE_ORDER = [
  "1++A",
  "1++B",
  "1++C",
  "1+A",
  "1+B",
  "1+C",
  "1A",
  "1B",
  "1C",
  "2A",
  "2B",
  "2C",
  "3A",
  "3B",
  "3C",
  "등외",
];

function exitDate(cattle: Cattle): string | null {
  return cattle.status === "폐사" ? cattle.death_date : cattle.shipment_date;
}

function exitYear(cattle: Cattle): number | null {
  const date = exitDate(cattle);
  return date ? Number(date.slice(0, 4)) : null;
}

function exitAgeMonths(cattle: Cattle): number | null {
  if (!cattle.birth_date) return null;
  const ed = exitDate(cattle);
  if (!ed) return null;
  return calcMonthsBetween(new Date(cattle.birth_date), new Date(ed));
}

function gradeDisplay(cattle: Cattle): string {
  if (!cattle.grade_nm) return "-";
  if (cattle.grade_nm.startsWith("1++") && cattle.insfat != null) {
    return `${cattle.grade_nm} (${cattle.insfat})`;
  }
  return cattle.grade_nm;
}

function ProfitCell({ summary }: { summary: ProfitabilitySummary | null | undefined }) {
  if (!summary || summary.netProfit == null) return <span>-</span>;
  const positive = summary.netProfit >= 0;
  return (
    <span className={positive ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}>
      {formatKRW(summary.netProfit)}
      {summary.usedEstimatedPrice && <span className="text-black/40 dark:text-white/40">(추정)</span>}
      {summary.annualizedReturnPct != null && ` (${formatPercent(summary.annualizedReturnPct)})`}
    </span>
  );
}

function sortExited(
  rows: CattleWithSummary[],
  sort: string | undefined,
  dir: string | undefined
): CattleWithSummary[] {
  const factor = dir === "asc" ? 1 : -1;
  const sorted = [...rows];

  switch (sort) {
    case "grade":
      sorted.sort((a, b) => factor * (a.cattle.grade_nm ?? "").localeCompare(b.cattle.grade_nm ?? ""));
      break;
    case "weight":
      sorted.sort(
        (a, b) => factor * ((a.cattle.carcass_weight ?? -1) - (b.cattle.carcass_weight ?? -1))
      );
      break;
    case "exitDate":
      sorted.sort(
        (a, b) => factor * ((exitDate(a.cattle) ?? "").localeCompare(exitDate(b.cattle) ?? ""))
      );
      break;
    case "profit":
      sorted.sort(
        (a, b) => factor * ((a.summary?.netProfit ?? -Infinity) - (b.summary?.netProfit ?? -Infinity))
      );
      break;
    case "ebv":
      // 사육 목록과 같은 규칙: "AABC" 문자열 비교(오름차순이 우수순), 유전자료 없는 개체는 항상 뒤로.
      sorted.sort((a, b) => {
        const ac = getEbvGradeCode(a.cattle);
        const bc = getEbvGradeCode(b.cattle);
        if (!ac && !bc) return 0;
        if (!ac) return 1;
        if (!bc) return -1;
        return factor * ac.localeCompare(bc);
      });
      break;
    default:
      sorted.sort((a, b) => (exitDate(b.cattle) ?? "").localeCompare(exitDate(a.cattle) ?? ""));
  }

  return sorted;
}

export default async function ShipmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; sort?: string; dir?: string; label?: string }>;
}) {
  const params = await searchParams;
  const { items, labels } = await getAllCattleWithProfitability();
  const labelFilter = parseLabelFilter(params.label, labels);
  const labelParam = labelFilterParam(labelFilter);
  const labelTitle = labelFilterTitle(labelFilter);

  const exited = items.filter(
    ({ cattle, labels: cattleLabels }) =>
      (cattle.status === "출하완료" || cattle.status === "폐사") && matchesLabelFilter(cattleLabels, labelFilter)
  );

  const years = Array.from(new Set(exited.map(({ cattle }) => exitYear(cattle)).filter((y): y is number => y != null))).sort(
    (a, b) => b - a
  );

  const selectedYear = params.year ? Number(params.year) : null;
  const filtered = selectedYear
    ? exited.filter(({ cattle }) => exitYear(cattle) === selectedYear)
    : exited;

  const sorted = sortExited(filtered, params.sort, params.dir);

  const shippedOnly = filtered.filter(({ cattle }) => cattle.status === "출하완료");
  const returns = shippedOnly
    .map(({ summary }) => summary?.annualizedReturnPct)
    .filter((v): v is number => v != null);
  const avgReturn = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : null;
  const totalNetProfit = filtered.reduce((sum, { summary }) => sum + (summary?.netProfit ?? 0), 0);
  const hasEstimated = filtered.some(({ summary }) => summary?.usedEstimatedPrice);

  const gradeCounts = new Map<string, number>();
  for (const { cattle } of shippedOnly) {
    const grade = cattle.grade_nm ?? "미확인";
    gradeCounts.set(grade, (gradeCounts.get(grade) ?? 0) + 1);
  }
  const knownGrades = GRADE_ORDER.filter((g) => gradeCounts.has(g)).map((g) => ({
    label: g,
    value: gradeCounts.get(g) ?? 0,
  }));
  const otherGrades = Array.from(gradeCounts.entries())
    .filter(([g]) => !GRADE_ORDER.includes(g))
    .map(([label, value]) => ({ label, value }));
  const gradeItems = [...knownGrades, ...otherGrades];

  const sortParams = { year: selectedYear ? String(selectedYear) : undefined, label: labelParam };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">출하 목록{labelTitle && ` · ${labelTitle}`}</h1>
        <YearFilterForm years={years} selectedYear={selectedYear} label={labelParam} />
      </div>

      <LabelFilterChips
        labels={labels}
        filter={labelFilter}
        basePath="/shipments"
        params={{ year: selectedYear ? String(selectedYear) : undefined, sort: params.sort, dir: params.dir }}
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <StatTile label="출하 두수 (폐사 포함)" value={`${filtered.length}두`} />
        <StatTile
          label="평균 연환산 수익률 (출하완료)"
          value={
            <span className={(avgReturn ?? 0) >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}>
              {formatPercent(avgReturn)}
            </span>
          }
        />
        <StatTile
          label="순손익 합계"
          value={
            <span className={totalNetProfit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}>
              {formatKRW(totalNetProfit)}
            </span>
          }
        />
      </div>

      {hasEstimated && (
        <p className="text-xs text-black/50 dark:text-white/50">
          * (추정) 표시된 개체는 출하가격이 아직 입력되지 않아 음성공판장 등급별 낙찰가 기준 추정값으로 계산되었습니다.
        </p>
      )}

      {gradeItems.length > 0 && (
        <Card title="등급별 분포 (출하완료)">
          <HorizontalBarList items={gradeItems} />
        </Card>
      )}

      <Card>
        {sorted.length === 0 ? (
          <p className="text-sm text-black/60 dark:text-white/60">해당 조건의 개체가 없습니다.</p>
        ) : (
          <>
            {sorted.some(({ cattle }) => getEbvGradeCode(cattle)) && (
              <p className="mb-3 text-xs text-black/50 dark:text-white/50">
                유전등급은{" "}
                <span className="font-mono tracking-[0.1em] text-black/70 dark:text-white/70">AABC</span> 순서로{" "}
                {EBV_TRAIT_ORDER.join(" · ")} 입니다. 협회 자료가 없는 출하 소는 입식 경매 당시 출장표 값입니다.
              </p>
            )}

            {/* 좁은 화면: 카드 목록 (표로는 순수익 칸이 6줄까지 쪼개진다) */}
            <div className="sm:hidden">
              <SortChips
                options={[
                  { label: "등급", column: "grade" },
                  { label: "유전등급", column: "ebv" },
                  { label: "도체중", column: "weight" },
                  { label: "출하일", column: "exitDate" },
                  { label: "순수익", column: "profit" },
                ]}
                basePath="/shipments"
                params={sortParams}
                activeSort={params.sort}
                activeDir={params.dir}
              />
              <ul className="flex flex-col gap-2">
                {sorted.map(({ cattle, summary, labels: cattleLabels }) => {
                  const ageMonths = exitAgeMonths(cattle);
                  const netProfit = summary?.netProfit ?? null;
                  const profitClass =
                    netProfit == null
                      ? ""
                      : netProfit >= 0
                        ? "text-green-600 dark:text-green-400"
                        : "text-red-600 dark:text-red-400";
                  return (
                    <li key={cattle.id}>
                      <Link
                        href={`/cattle/${cattle.id}`}
                        className="flex flex-col gap-1.5 rounded-lg border border-black/10 p-3 active:bg-black/[0.03] dark:border-white/10 dark:active:bg-white/5"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="flex items-baseline gap-2">
                            <span className="whitespace-nowrap font-mono text-xl font-semibold tabular-nums">
                              {getManagementNumber(cattle.trace_no)}
                            </span>
                            {getEbvGradeCode(cattle) && (
                              <span className="inline-flex items-center self-center rounded border border-black/10 bg-black/[0.03] px-1.5 py-1 leading-none dark:border-white/15 dark:bg-white/5">
                                <EbvGradeCode cattle={cattle} />
                              </span>
                            )}
                            <LabelChips labels={cattleLabels} className="self-center" />
                          </span>
                          <span
                            className={`whitespace-nowrap font-mono text-base font-semibold tabular-nums ${profitClass}`}
                          >
                            {netProfit == null ? "-" : formatKRW(netProfit)}
                            {summary?.annualizedReturnPct != null && (
                              <span className="text-xs"> ({formatPercent(summary.annualizedReturnPct)})</span>
                            )}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 overflow-x-auto">
                          <span className="flex gap-1">
                            {cattle.status === "폐사" ? (
                              <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-red-700 dark:bg-red-500/15 dark:text-red-300">
                                폐사
                              </span>
                            ) : (
                              <>
                                <span className="rounded bg-black px-1.5 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap text-white dark:bg-white dark:text-black">
                                  {cattle.grade_nm ?? "등급 미확인"}
                                </span>
                                {cattle.grade_nm?.startsWith("1++") && cattle.insfat != null && (
                                  <span className="rounded bg-black/5 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-black/60 dark:bg-white/10 dark:text-white/60">
                                    근내 {cattle.insfat}
                                  </span>
                                )}
                              </>
                            )}
                            {summary?.usedEstimatedPrice && (
                              <span className="rounded border border-black/15 px-1.5 py-0.5 text-[11px] whitespace-nowrap text-black/40 dark:border-white/15 dark:text-white/40">
                                추정
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 text-xs whitespace-nowrap text-black/50 tabular-nums dark:text-white/50">
                            {cattle.carcass_weight != null ? `${cattle.carcass_weight}kg · ` : ""}
                            {/* 375px에서 칩과 한 줄에 들어가도록 "26.03.04"처럼 짧게 */}
                            {exitDate(cattle)?.slice(2).replaceAll("-", ".") ?? "-"}
                            {ageMonths != null && ` · ${ageMonths}개월`}
                          </span>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* 넓은 화면: 기존 표 그대로 */}
            <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-black/60 dark:text-white/60">
                  <th className="pb-2 pr-4">관리번호</th>
                  <SortableTh
                    label="등급"
                    column="grade"
                    basePath="/shipments"
                    params={sortParams}
                    activeSort={params.sort}
                    activeDir={params.dir}
                    className="pb-2 pr-4"
                  />
                  <SortableTh
                    label="유전등급"
                    column="ebv"
                    basePath="/shipments"
                    params={sortParams}
                    activeSort={params.sort}
                    activeDir={params.dir}
                    className="pb-2 pr-4"
                  />
                  <SortableTh
                    label="도체중"
                    column="weight"
                    basePath="/shipments"
                    params={sortParams}
                    activeSort={params.sort}
                    activeDir={params.dir}
                    className="pb-2 pr-4"
                  />
                  <SortableTh
                    label="출하일"
                    column="exitDate"
                    basePath="/shipments"
                    params={sortParams}
                    activeSort={params.sort}
                    activeDir={params.dir}
                    className="pb-2 pr-4"
                  />
                  <SortableTh
                    label="순수익(수익률)"
                    column="profit"
                    basePath="/shipments"
                    params={sortParams}
                    activeSort={params.sort}
                    activeDir={params.dir}
                    className="pb-2"
                  />
                </tr>
              </thead>
              <tbody>
                {sorted.map(({ cattle, summary, labels: cattleLabels }) => {
                  const ageMonths = exitAgeMonths(cattle);
                  return (
                    <tr
                      key={cattle.id}
                      className="border-t border-black/5 hover:bg-black/[0.02] dark:border-white/10 dark:hover:bg-white/5"
                    >
                      <td className="py-2 pr-4">
                        <span className="inline-flex items-center gap-2">
                          <TraceNoLink cattleId={cattle.id} traceNo={cattle.trace_no} />
                          <LabelChips labels={cattleLabels} />
                        </span>
                      </td>
                      <td className="py-2 pr-4">{gradeDisplay(cattle)}</td>
                      <td className="py-2 pr-4">
                        <EbvGradeCode cattle={cattle} />
                      </td>
                      <td className="py-2 pr-4">
                        {cattle.carcass_weight != null ? `${cattle.carcass_weight}kg` : "-"}
                      </td>
                      <td className="py-2 pr-4">
                        {formatDate(exitDate(cattle))}
                        {ageMonths != null && ` (${ageMonths}개월)`}
                      </td>
                      <td className="py-2">
                        <ProfitCell summary={summary} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
