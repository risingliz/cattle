import type { Metadata, Viewport } from "next";
import { TvRotator, type TvSlide } from "@/components/tv/TvRotator";
import {
  AgeHistogramSlide,
  OverviewSlide,
  PensSlide,
  PriceSlide,
  ShipmentsSlide,
  UpcomingSlide,
  type AgeBucket,
  type PenGroupData,
  type PriceData,
  type ShipmentRow,
  type UpcomingRow,
} from "@/components/tv/TvSlides";
import { getAllCattleWithProfitability } from "@/lib/queries";
import { bestAgeByNetProfit, buildAgePerformance } from "@/lib/shipTiming";
import { addMonths, calcFeedingStage, calcMonthsBetween, type FeedingStage } from "@/lib/calculations";
import {
  fetchAllGradeDetailPricesPerKg,
  fetchAllGradePricesPerKg,
  fetchWeeklyGradePriceHistory,
  getTueFriForWeeksAgo,
} from "@/lib/eumseong-api";
import { getEbvGradeCode, getManagementNumber } from "@/lib/format";
import { LABEL_COLORS } from "@/lib/labels";
import {
  daysBetween,
  formatKstLong,
  formatKstShort,
  kstToDate,
  kstHour,
  kstToday,
  nextCalfAuction,
  shortMonthDay,
} from "@/lib/tv";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "농장 현황판" };
export const viewport: Viewport = { themeColor: "#0a0a0a" };

const UPCOMING_ROWS = 7;
const SHIPMENT_ROWS = 6;
/** 이 일수 안에 적기 월령에 들어서는 소를 "두 달 안에 적기"로 센다 */
const DUE_SOON_DAYS = 60;
const PRICE_GRADE = "1++B";
const PRICE_BMS = 8;
const PRICE_WEEKS = 12;
const CARCASS_KG = 500;
/** 오른쪽 등급표. 1++ 는 근내지방도 8 단가 (농장 소는 9가 거의 안 나온다) */
const TABLE_GRADES = ["1++A", "1++B", "1++C", "1+A", "1+B", "1+C", "1B"];
const STAGES: FeedingStage[] = ["육성비육", "비육전기", "비육후기", "출하대기"];

function diffPct(cur: number | null | undefined, base: number | null | undefined): number | null {
  if (cur == null || base == null || base === 0) return null;
  return ((cur - base) / base) * 100;
}

async function loadPrices(today: Date): Promise<PriceData> {
  const lastWeek = getTueFriForWeeksAgo(today, 0);
  const [history, grades, detail] = await Promise.all([
    // 전월 대비를 내려면 4주 전 값이 필요해서 12주보다 4주 더 받는다
    fetchWeeklyGradePriceHistory(PRICE_GRADE, PRICE_WEEKS + 4, today, true, PRICE_BMS).catch(() => []),
    fetchAllGradePricesPerKg(lastWeek.start, lastWeek.end).catch(() => null),
    fetchAllGradeDetailPricesPerKg(lastWeek.start, lastWeek.end).catch(() => null),
  ]);

  const lastIdx = history.findLastIndex((w) => w.pricePerKg != null);
  const head = lastIdx >= 0 ? history[lastIdx] : null;
  const prevWeek = lastIdx >= 1 ? history[lastIdx - 1] : null;
  const prevMonth = lastIdx >= 4 ? history[lastIdx - 4] : null;

  return {
    headlineLabel: `${PRICE_GRADE} 근내 ${PRICE_BMS} ${head?.isPartial ? "이번 주 (진행 중)" : "지난주"}`,
    rangeLabel: head ? `${shortMonthDay(head.weekStart)}~${shortMonthDay(head.weekEnd)}` : "",
    pricePerKg: head?.pricePerKg ?? null,
    wow: diffPct(head?.pricePerKg, prevWeek?.pricePerKg),
    mom: diffPct(head?.pricePerKg, prevMonth?.pricePerKg),
    carcassKg: CARCASS_KG,
    weeks: history.slice(-PRICE_WEEKS),
    table: TABLE_GRADES.map((grade) => ({
      grade,
      pricePerKg: grade.startsWith("1++")
        ? (detail?.get(`${grade}:${PRICE_BMS}`)?.pricePerKg ?? grades?.get(grade) ?? null)
        : (grades?.get(grade) ?? null),
    })),
  };
}

export default async function TvPage({ searchParams }: PageProps<"/tv">) {
  const autoFullscreen = (await searchParams).fs === "1";
  const now = new Date();
  const kst = kstToday(now);
  const today = kstToDate(kst);

  const [{ items, pens, labels }, prices] = await Promise.all([
    getAllCattleWithProfitability(),
    loadPrices(today),
  ]);

  const best = bestAgeByNetProfit(buildAgePerformance(items));
  const bestAge = best?.ageMonths ?? null;
  const penById = new Map(pens.map((p) => [p.id, p]));

  const active = items
    .filter((i) => i.cattle.status === "사육중")
    .map((i) => {
      const birth = i.cattle.birth_date ? new Date(i.cattle.birth_date) : null;
      const ageMonths = birth ? calcMonthsBetween(birth, today) : null;
      // 적기 월령(N개월)에 들어서는 날은 출생 + (N-1)개월 (shipTiming 과 같은 기준)
      const bestDate = birth && bestAge != null ? addMonths(birth, bestAge - 1) : null;
      const daysToBest = bestDate ? Math.round((bestDate.getTime() - today.getTime()) / 86_400_000) : null;
      return { ...i, birth, ageMonths, daysToBest };
    });

  // ── 1. 오늘 현황
  const unlabeled = active.filter((a) => a.labels.length === 0).length;
  const breakdown = [
    ...labels
      .map((l) => ({
        name: l.name,
        count: active.filter((a) => a.labels.some((x) => x.id === l.id)).length,
        dot: LABEL_COLORS[l.color].dot,
      }))
      .filter((b) => b.count > 0),
    ...(unlabeled > 0 ? [{ name: "자가", count: unlabeled, dot: "bg-white/60" }] : []),
  ];
  const auction = nextCalfAuction(kst, kstHour(now));
  const overdue = bestAge != null ? active.filter((a) => a.ageMonths != null && a.ageMonths > bestAge) : [];
  // 지금 적기 월령이거나 두 달 안에 들어서는 소 (이미 지난 소는 위에서 따로 센다)
  const dueSoon = active.filter(
    (a) =>
      a.daysToBest != null &&
      a.daysToBest <= DUE_SOON_DAYS &&
      bestAge != null &&
      a.ageMonths != null &&
      a.ageMonths <= bestAge
  );
  const yearPrefix = `${kst.year}-`;
  const shippedThisYear = items.filter(
    (i) => i.cattle.status === "출하완료" && i.cattle.shipment_date?.startsWith(yearPrefix)
  );

  // ── 2. 출하 다가오는 소 (월령 많은 순)
  const upcoming: UpcomingRow[] = active
    .filter((a) => a.ageMonths != null)
    .sort((a, b) => (a.birth!.getTime() - b.birth!.getTime()))
    .slice(0, UPCOMING_ROWS)
    .map((a) => ({
      id: a.cattle.id,
      mgmtNo: getManagementNumber(a.cattle.trace_no),
      labels: a.labels,
      penName: a.cattle.pen_id ? (penById.get(a.cattle.pen_id)?.name ?? null) : null,
      ageMonths: a.ageMonths!,
      geneticCode: getEbvGradeCode(a.cattle),
      scanGrade: a.latestScan?.predicted_grade ?? null,
      daysToBest: a.daysToBest,
      monthsOver: bestAge != null ? Math.max(0, a.ageMonths! - bestAge) : 0,
    }));

  // ── 4. 칸별 현황. 배치가 잡힌 칸에 소가 한 마리도 없으면 월령별 두수로 대신한다
  const laidOut = pens.filter((p) => p.layout_group && p.layout_row != null && p.layout_col != null);
  const assignedToLaidOut = active.filter((a) => a.cattle.pen_id && laidOut.some((p) => p.id === a.cattle.pen_id));
  const groupMap = new Map<string, PenGroupData>();
  for (const p of laidOut) {
    const inPen = active.filter((a) => a.cattle.pen_id === p.id);
    const ages = inPen.map((a) => a.ageMonths).filter((v): v is number => v != null);
    const g = groupMap.get(p.layout_group!) ?? { name: p.layout_group!, rows: 1, cols: 1, cells: [] };
    g.rows = Math.max(g.rows, p.layout_row!);
    g.cols = Math.max(g.cols, p.layout_col!);
    g.cells.push({
      id: p.id,
      name: p.name,
      row: p.layout_row!,
      col: p.layout_col!,
      count: inPen.length,
      ageRange: ages.length
        ? Math.min(...ages) === Math.max(...ages)
          ? `${ages[0]}개월`
          : `${Math.min(...ages)}~${Math.max(...ages)}개월`
        : null,
      dots: inPen.flatMap((a) => a.labels.map((l) => LABEL_COLORS[l.color].dot)),
    });
    groupMap.set(p.layout_group!, g);
  }
  const penGroups = [...groupMap.values()].sort((a, b) => a.name.localeCompare(b.name));

  const ages = active.map((a) => a.ageMonths).filter((v): v is number => v != null);
  const minAge = ages.length ? Math.min(...ages) : 0;
  const maxAge = ages.length ? Math.max(...ages, bestAge ?? 0) : 0;
  const buckets: AgeBucket[] = [];
  for (let m = minAge; m <= maxAge; m++) {
    buckets.push({ ageMonths: m, count: ages.filter((a) => a === m).length, stage: calcFeedingStage(m) });
  }
  const stageTotals = STAGES.map((stage) => ({
    stage,
    count: ages.filter((a) => calcFeedingStage(a) === stage).length,
  })).filter((s) => s.count > 0);

  // ── 6. 최근 출하 성적
  const shipped = items
    .filter((i) => i.cattle.status === "출하완료" && i.cattle.shipment_date)
    .sort((a, b) => b.cattle.shipment_date!.localeCompare(a.cattle.shipment_date!));
  const shipmentRows: ShipmentRow[] = shipped.slice(0, SHIPMENT_ROWS).map(({ cattle, summary }) => ({
    id: cattle.id,
    mgmtNo: getManagementNumber(cattle.trace_no),
    date: shortMonthDay(cattle.shipment_date!),
    ageMonths: cattle.birth_date
      ? calcMonthsBetween(new Date(cattle.birth_date), new Date(cattle.shipment_date!))
      : null,
    grade: cattle.grade_nm,
    carcassWeight: cattle.carcass_weight,
    netProfit: summary?.netProfit ?? null,
    estimated: summary?.usedEstimatedPrice ?? false,
  }));
  // 올해 출하가 적은 연초에는 최근 1년(365일)으로 넓혀서 요약한다
  const summaryPool = shippedThisYear.length >= 5
    ? shippedThisYear
    : shipped.filter((i) => daysBetween(kstToday(new Date(i.cattle.shipment_date!)), kst) <= 365);
  const graded = summaryPool.filter((i) => i.cattle.grade_nm);
  const weights = summaryPool.map((i) => i.cattle.carcass_weight).filter((v): v is number => v != null);
  const nets = summaryPool.map((i) => i.summary?.netProfit).filter((v): v is number => v != null);
  const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

  const slides: TvSlide[] = [
    {
      key: "overview",
      title: "오늘 현황",
      node: (
        <OverviewSlide
          d={{
            dateLabel: formatKstLong(kst),
            activeCount: active.length,
            breakdown,
            bestAge,
            overdueCount: overdue.length,
            dueSoonCount: dueSoon.length,
            nextAuction: { label: formatKstShort(auction), dDay: daysBetween(kst, auction) },
            shippedThisYear: shippedThisYear.length,
            year: kst.year,
          }}
        />
      ),
    },
    {
      key: "upcoming",
      title: "출하 다가오는 소",
      node: <UpcomingSlide rows={upcoming} bestAge={bestAge} total={active.length} />,
    },
    assignedToLaidOut.length > 0
      ? {
          key: "pens",
          title: "칸별 현황",
          node: <PensSlide groups={penGroups} unassigned={active.filter((a) => !a.cattle.pen_id).length} />,
        }
      : {
          key: "ages",
          title: "월령별 두수",
          node: <AgeHistogramSlide buckets={buckets} bestAge={bestAge} stageTotals={stageTotals} />,
        },
    { key: "price", title: "소 값 시세", node: <PriceSlide d={prices} /> },
    {
      key: "shipments",
      title: "최근 출하 성적",
      node: (
        <ShipmentsSlide
          rows={shipmentRows}
          summary={{
            label: summaryPool === shippedThisYear ? `${kst.year}년 출하` : "최근 1년 출하",
            count: summaryPool.length,
            plusPlusRate: graded.length
              ? graded.filter((i) => i.cattle.grade_nm!.startsWith("1++")).length / graded.length
              : null,
            avgCarcass: mean(weights),
            avgNet: mean(nets),
          }}
        />
      ),
    },
  ];

  return <TvRotator slides={slides} generatedAt={now.toISOString()} autoFullscreen={autoFullscreen} />;
}
