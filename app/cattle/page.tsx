import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { TraceNoLink } from "@/components/cattle/TraceNoLink";
import { HorizontalBarList } from "@/components/ui/HorizontalBarList";
import { SortableTh } from "@/components/ui/SortableTh";
import { SortChips } from "@/components/ui/SortChips";
import { primaryButtonClass } from "@/components/ui/classes";
import { EbvGradeCode } from "@/components/cattle/EbvGradeCode";
import { LabelChips } from "@/components/cattle/LabelChips";
import { LabelFilterChips } from "@/components/ui/LabelFilterChips";
import { labelFilterParam, labelFilterTitle, matchesLabelFilter, parseLabelFilter } from "@/lib/labels";
import { EBV_TRAIT_ORDER, formatKRW, getEbvGradeCode, getManagementNumber } from "@/lib/format";
import { getAllCattleWithProfitability, type CattleWithSummary } from "@/lib/queries";
import { addMonths, calcFeedingStage, calcMonthsBetween } from "@/lib/calculations";
import type { Cattle } from "@/lib/types";

export const dynamic = "force-dynamic";

// 입식 -> 약 30개월령 출하가 기준
const SHIP_AGE_MONTHS = 30;
const FLOW_MONTHS_AHEAD = 6;

function monthLabel(date: Date): string {
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function buildShipmentFlow(cattleWithBirth: Cattle[], today: Date) {
  const overdueMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const buckets = new Map<string, number>();
  let overdue = 0;

  const futureMonths: Date[] = [];
  for (let i = 0; i <= FLOW_MONTHS_AHEAD; i++) {
    const m = addMonths(overdueMonth, i);
    futureMonths.push(m);
    buckets.set(monthLabel(m), 0);
  }

  for (const cattle of cattleWithBirth) {
    if (!cattle.birth_date) continue;
    const projected = addMonths(new Date(cattle.birth_date), SHIP_AGE_MONTHS);
    if (projected < overdueMonth) {
      overdue += 1;
      continue;
    }
    const key = monthLabel(new Date(projected.getFullYear(), projected.getMonth(), 1));
    if (buckets.has(key)) {
      buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }
  }

  return {
    overdue,
    months: futureMonths.map((m) => ({ label: monthLabel(m), value: buckets.get(monthLabel(m)) ?? 0 })),
  };
}

type ActiveRow = CattleWithSummary & { ageMonths: number | null };

function sortActive(
  rows: ActiveRow[],
  sort: string | undefined,
  dir: string | undefined,
  penNameById: Map<string, string>
): ActiveRow[] {
  const factor = dir === "asc" ? 1 : -1;
  const sorted = [...rows];

  switch (sort) {
    case "pen":
      sorted.sort((a, b) => {
        const an = a.cattle.pen_id ? (penNameById.get(a.cattle.pen_id) ?? "") : "";
        const bn = b.cattle.pen_id ? (penNameById.get(b.cattle.pen_id) ?? "") : "";
        return factor * an.localeCompare(bn);
      });
      break;
    case "birth":
      sorted.sort(
        (a, b) => factor * (a.cattle.birth_date ?? "").localeCompare(b.cattle.birth_date ?? "")
      );
      break;
    case "investment":
      sorted.sort(
        (a, b) => factor * ((a.summary?.totalInvestment ?? -1) - (b.summary?.totalInvestment ?? -1))
      );
      break;
    case "ebv":
      // "AABC" 문자열 비교. A가 가장 우수하므로 오름차순이 곧 우수순이고,
      // 앞자리(냉도체중)부터 비교된다. 유전자료 없는 개체는 정렬 방향과 무관하게 뒤로.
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
      // 기본 정렬: 생년월일 오름차순 = 월령 높은(출하가 가까운) 개체가 앞으로.
      // 월령(개월)으로 정렬하면 같은 개월끼리 순서가 들쭉날쭉하므로 생년월일을 직접 쓴다.
      sorted.sort((a, b) =>
        (a.cattle.birth_date ?? "9999-12-31").localeCompare(b.cattle.birth_date ?? "9999-12-31")
      );
  }

  return sorted;
}

export default async function CattleListPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; dir?: string; label?: string }>;
}) {
  const params = await searchParams;
  const q = params.q?.trim() ?? "";

  const { items, pens, labels } = await getAllCattleWithProfitability();
  const labelFilter = parseLabelFilter(params.label, labels);
  const labelParam = labelFilterParam(labelFilter);
  const labelTitle = labelFilterTitle(labelFilter);
  const penNameById = new Map(pens.map((p) => [p.id, p.name]));
  const today = new Date();

  const filtered: ActiveRow[] = items
    .filter(({ cattle, labels: cattleLabels }) => {
      if (cattle.status !== "사육중") return false;
      if (!matchesLabelFilter(cattleLabels, labelFilter)) return false;
      if (q && !cattle.trace_no.includes(q) && !getManagementNumber(cattle.trace_no).includes(q))
        return false;
      return true;
    })
    .map(({ cattle, summary, latestScan, labels: cattleLabels }) => ({
      cattle,
      summary,
      latestScan,
      labels: cattleLabels,
      ageMonths: cattle.birth_date ? calcMonthsBetween(new Date(cattle.birth_date), today) : null,
    }));

  const active = sortActive(filtered, params.sort, params.dir, penNameById);

  const flow = buildShipmentFlow(
    active.map((i) => i.cattle),
    today
  );
  const flowItems = [
    { label: "출하시기 초과", value: flow.overdue, highlight: flow.overdue > 0 },
    ...flow.months.map((m, i) => ({ label: m.label, value: m.value, highlight: i === 0 && m.value > 0 })),
  ];

  const sortParams = { q: q || undefined, label: labelParam };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">
          사육 목록{labelTitle && ` · ${labelTitle}`} ({active.length}두)
        </h1>
        <div className="flex gap-2">
          <form className="flex gap-2">
            {labelParam && <input type="hidden" name="label" value={labelParam} />}
            <input
              type="text"
              name="q"
              defaultValue={q}
              placeholder="관리번호/이력번호 검색"
              className="rounded-md border border-black/15 bg-white px-3 py-1.5 text-sm dark:border-white/15 dark:bg-black/20"
            />
            <button
              type="submit"
              className="rounded-md border border-black/15 px-3 py-1.5 text-sm dark:border-white/15"
            >
              검색
            </button>
          </form>
          <Link href="/cattle/new" className={primaryButtonClass}>
            + 개체 등록
          </Link>
        </div>
      </div>

      <LabelFilterChips
        labels={labels}
        filter={labelFilter}
        basePath="/cattle"
        params={{ q: q || undefined, sort: params.sort, dir: params.dir }}
      />

      <Card title={`출하 예정 흐름 (월령 ${SHIP_AGE_MONTHS}개월 기준)`}>
        <HorizontalBarList items={flowItems} />
      </Card>

      <Card>
        {active.length === 0 ? (
          <p className="text-sm text-black/60 dark:text-white/60">사육중인 개체가 없습니다.</p>
        ) : (
          <>
            {active.some(({ cattle }) => getEbvGradeCode(cattle)) && (
              <p className="mb-3 text-xs text-black/50 dark:text-white/50">
                유전등급은{" "}
                <span className="font-mono tracking-[0.1em] text-black/70 dark:text-white/70">AABC</span> 순서로{" "}
                {EBV_TRAIT_ORDER.join(" · ")} 입니다.
              </p>
            )}

            {/* 좁은 화면: 카드 목록 (표를 375px에 욱여넣으면 숫자가 중간에서 끊긴다) */}
            <div className="sm:hidden">
              <SortChips
                options={[
                  { label: "우방", column: "pen" },
                  { label: "생년월일", column: "birth" },
                  { label: "유전등급", column: "ebv" },
                  { label: "투자비용", column: "investment" },
                ]}
                basePath="/cattle"
                params={sortParams}
                activeSort={params.sort}
                activeDir={params.dir}
              />
              <ul className="flex flex-col gap-2">
                {active.map(({ cattle, summary, ageMonths, labels: cattleLabels }) => (
                  <li key={cattle.id}>
                    <Link
                      href={`/cattle/${cattle.id}`}
                      className="flex flex-col gap-1.5 rounded-lg border border-black/10 p-3 active:bg-black/[0.03] dark:border-white/10 dark:active:bg-white/5"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <span className="whitespace-nowrap font-mono text-xl font-semibold tabular-nums">
                            {getManagementNumber(cattle.trace_no)}
                          </span>
                          <LabelChips labels={cattleLabels} />
                        </span>
                        <span className="whitespace-nowrap font-mono text-base font-semibold tabular-nums">
                          {formatKRW(summary?.totalInvestment)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 overflow-x-auto">
                        <span className="flex items-center gap-1">
                          {ageMonths != null && (
                            <span className="rounded bg-blue-50 px-1.5 py-1 text-[11px] leading-none font-semibold whitespace-nowrap text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                              {calcFeedingStage(ageMonths)}
                            </span>
                          )}
                          <span className="rounded bg-black/5 px-1.5 py-1 text-[11px] leading-none font-semibold whitespace-nowrap text-black/60 dark:bg-white/10 dark:text-white/60">
                            {cattle.pen_id ? (penNameById.get(cattle.pen_id) ?? "미배정") : "미배정"}
                          </span>
                          {getEbvGradeCode(cattle) && (
                            <span className="inline-flex items-center rounded border border-black/10 bg-black/[0.03] px-1.5 py-1 leading-none dark:border-white/15 dark:bg-white/5">
                              <EbvGradeCode cattle={cattle} />
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-xs whitespace-nowrap text-black/50 tabular-nums dark:text-white/50">
                          {cattle.birth_date ? `${cattle.birth_date} · ${ageMonths}개월` : "생년월일 미확인"}
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* 넓은 화면: 기존 표 그대로 */}
            <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-black/60 dark:text-white/60">
                  <th className="pb-2 pr-4">관리번호</th>
                  <SortableTh
                    label="우방"
                    column="pen"
                    basePath="/cattle"
                    params={sortParams}
                    activeSort={params.sort}
                    activeDir={params.dir}
                    className="pb-2 pr-4"
                  />
                  <SortableTh
                    label="생년월일"
                    column="birth"
                    basePath="/cattle"
                    params={sortParams}
                    activeSort={params.sort}
                    activeDir={params.dir}
                    className="pb-2 pr-4"
                  />
                  <SortableTh
                    label="유전등급"
                    column="ebv"
                    basePath="/cattle"
                    params={sortParams}
                    activeSort={params.sort}
                    activeDir={params.dir}
                    className="pb-2 pr-4"
                  />
                  <SortableTh
                    label="누적 투자비용"
                    column="investment"
                    basePath="/cattle"
                    params={sortParams}
                    activeSort={params.sort}
                    activeDir={params.dir}
                    className="pb-2"
                  />
                </tr>
              </thead>
              <tbody>
                {active.map(({ cattle, summary, ageMonths, labels: cattleLabels }) => (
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
                    <td className="py-2 pr-4">
                      {cattle.pen_id ? (penNameById.get(cattle.pen_id) ?? "-") : "-"}
                    </td>
                    <td className="py-2 pr-4">
                      {cattle.birth_date ? `${cattle.birth_date} (${ageMonths}개월)` : "-"}
                    </td>
                    <td className="py-2 pr-4">
                      <EbvGradeCode cattle={cattle} />
                    </td>
                    <td className="py-2">{formatKRW(summary?.totalInvestment)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
