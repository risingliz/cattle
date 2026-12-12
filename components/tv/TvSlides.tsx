// 현황판 화면들. 멀리서 보는 화면이라 글자 크기를 화면 높이(vh) 기준으로 잡는다.
import { LABEL_COLORS } from "@/lib/labels";
import type { FeedingStage } from "@/lib/calculations";
import type { Label } from "@/lib/types";

const won = (v: number) => new Intl.NumberFormat("ko-KR").format(Math.round(v));
/** 만 원 단위: 3,612,000 -> "361만" / 음수는 "−45만" */
const manwon = (v: number) => `${v < 0 ? "−" : ""}${won(Math.abs(v) / 10_000)}만`;

function signedPct(v: number | null): string {
  if (v == null) return "-";
  return `${v > 0 ? "▲" : v < 0 ? "▼" : ""} ${Math.abs(v).toFixed(1)}%`;
}

function deltaClass(v: number | null): string {
  if (v == null || v === 0) return "text-white/60";
  return v > 0 ? "text-emerald-400" : "text-red-400";
}

function LabelTags({ labels }: { labels: Label[] }) {
  if (labels.length === 0) return null;
  return (
    <span className="inline-flex gap-[0.5vw]">
      {labels.map((l) => (
        <span
          key={l.id}
          className={`rounded-md px-[0.6vw] py-[0.2vh] text-[2.2vh] font-semibold whitespace-nowrap ${LABEL_COLORS[l.color].chip}`}
        >
          {l.name.replace(/^위탁\((.+)\)$/, "$1")}
        </span>
      ))}
    </span>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "warn" }) {
  return (
    <div className="flex flex-col justify-between rounded-2xl bg-white/[0.06] px-[2vw] py-[2.4vh]">
      <p className="text-[2.8vh] text-white/60">{label}</p>
      <p className={`mt-[1vh] text-[7vh] leading-none font-semibold tabular-nums ${tone === "warn" ? "text-amber-300" : ""}`}>
        {value}
      </p>
      {sub && <p className="mt-[1.2vh] text-[2.4vh] text-white/50">{sub}</p>}
    </div>
  );
}

// ─── 1. 오늘 현황 ──────────────────────────────────────────────

export interface OverviewData {
  dateLabel: string;
  activeCount: number;
  /** 라벨별 사육중 두수. 라벨 없는 소는 "자가"로 묶는다 */
  breakdown: { name: string; count: number; dot: string }[];
  bestAge: number | null;
  overdueCount: number;
  dueSoonCount: number;
  nextAuction: { label: string; dDay: number };
  shippedThisYear: number;
  year: number;
}

export function OverviewSlide({ d }: { d: OverviewData }) {
  return (
    <div className="grid h-full grid-cols-[1.1fr_1fr] gap-[3vw]">
      <div className="flex flex-col justify-center">
        <p className="text-[3.6vh] text-white/60">{d.dateLabel}</p>
        <p className="mt-[3vh] text-[3.6vh] text-white/70">지금 키우는 소</p>
        <p className="text-[24vh] leading-[0.95] font-bold tracking-tight tabular-nums">
          {d.activeCount}
          <span className="ml-[1vw] text-[8vh] font-semibold text-white/70">두</span>
        </p>
        <div className="mt-[3vh] flex flex-wrap gap-x-[2.4vw] gap-y-[1vh] text-[3.2vh] text-white/80">
          {d.breakdown.map((b) => (
            <span key={b.name} className="inline-flex items-center gap-[0.6vw]">
              <span className={`inline-block size-[1.8vh] rounded-full ${b.dot}`} />
              {b.name} <b className="tabular-nums">{b.count}</b>
            </span>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 grid-rows-2 gap-[1.6vw]">
        <Tile
          label="출하 적기 지남"
          value={`${d.overdueCount}두`}
          sub={d.bestAge != null ? `농장 실적 기준 ${d.bestAge}개월` : undefined}
          tone={d.overdueCount > 0 ? "warn" : undefined}
        />
        <Tile label="적기 · 두 달 안" value={`${d.dueSoonCount}두`} sub="곧 적기가 되는 소 포함" />
        <Tile
          label="다음 송아지 경매"
          value={d.nextAuction.dDay === 0 ? "오늘" : `D-${d.nextAuction.dDay}`}
          sub={`${d.nextAuction.label} · 횡성축협`}
        />
        <Tile label={`${d.year}년 출하`} value={`${d.shippedThisYear}두`} sub="출하 완료 기준" />
      </div>
    </div>
  );
}

// ─── 2. 출하 다가오는 소 ───────────────────────────────────────

export interface UpcomingRow {
  id: string;
  mgmtNo: string;
  labels: Label[];
  penName: string | null;
  ageMonths: number;
  geneticCode: string;
  scanGrade: string | null;
  /** 적기까지 남은 일수. 음수면 지난 일수 */
  daysToBest: number | null;
  monthsOver: number;
}

function DueBadge({ r }: { r: UpcomingRow }) {
  if (r.daysToBest == null) return <span className="text-white/40">-</span>;
  // 적기 월령에 들어선 지 며칠 됐는지 (D+0 = 오늘 들어섬)
  const since = <span className="text-[3.2vh] font-normal opacity-80 tabular-nums"> (D+{-r.daysToBest})</span>;
  if (r.monthsOver > 0)
    return (
      <span className="text-amber-300">
        {r.monthsOver}개월 지남{since}
      </span>
    );
  if (r.daysToBest <= 0)
    return (
      <span className="text-emerald-400">
        적기{since}
      </span>
    );
  return <span className="text-white/80 tabular-nums">D-{r.daysToBest}</span>;
}

export function UpcomingSlide({ rows, bestAge, total }: { rows: UpcomingRow[]; bestAge: number | null; total: number }) {
  const showPen = rows.some((r) => r.penName);
  if (rows.length === 0) {
    return <p className="text-[4vh] text-white/60">사육 중인 소가 없습니다.</p>;
  }
  return (
    <div className="flex h-full flex-col">
      <table className="w-full text-left">
        <thead>
          <tr className="text-[2.6vh] text-white/50">
            <th className="pb-[1.4vh] font-normal">번호</th>
            {showPen && <th className="pb-[1.4vh] font-normal">칸</th>}
            <th className="pb-[1.4vh] font-normal">월령</th>
            <th className="pb-[1.4vh] font-normal">유전등급</th>
            <th className="pb-[1.4vh] font-normal">초음파</th>
            <th className="pb-[1.4vh] text-right font-normal">출하 적기{bestAge != null ? ` (${bestAge}개월)` : ""}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-white/10 text-[4.6vh]">
              <td className="py-[1.3vh]">
                <span className="inline-flex items-center gap-[1vw]">
                  <span className="font-mono font-semibold tabular-nums">{r.mgmtNo}</span>
                  <LabelTags labels={r.labels} />
                </span>
              </td>
              {showPen && <td className="py-[1.3vh] text-white/80">{r.penName ?? "-"}</td>}
              <td className="py-[1.3vh] tabular-nums">{r.ageMonths}개월</td>
              <td className="py-[1.3vh] font-mono text-white/80">{r.geneticCode || "-"}</td>
              <td className="py-[1.3vh] text-white/80">{r.scanGrade ?? "-"}</td>
              <td className="py-[1.3vh] text-right font-semibold">
                <DueBadge r={r} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-auto text-[2.4vh] text-white/40">
        월령이 많은 순서로 {rows.length}두 · 사육 중 전체 {total}두
      </p>
    </div>
  );
}

// ─── 4. 칸별 현황 (칸 배정이 없으면 월령별 두수) ────────────────

export interface PenCellData {
  id: string;
  name: string;
  row: number;
  col: number;
  count: number;
  ageRange: string | null;
  dots: string[];
}

export interface PenGroupData {
  name: string;
  rows: number;
  cols: number;
  cells: PenCellData[];
}

export function PensSlide({ groups, unassigned }: { groups: PenGroupData[]; unassigned: number }) {
  // 1행(출하 쪽)을 맨 아래에 그리고, 구역끼리 아래를 맞추려고 모든 구역을 같은 행 수로 그린다
  const rows = Math.max(1, ...groups.map((g) => g.rows));
  return (
    <div className="flex h-full flex-col gap-[2vh]">
      <div className="flex min-h-0 flex-1 gap-[2vw]">
        {groups.map((g) => (
          <div key={g.name} className="flex min-w-0 flex-1 flex-col">
            <p className="mb-[1vh] text-[2.6vh] text-white/50">{g.name}</p>
            <div
              className="grid min-h-0 flex-1 gap-[0.8vw]"
              style={{
                gridTemplateColumns: `repeat(${g.cols}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
              }}
            >
              {g.cells.map((c) => (
                <div
                  key={c.id}
                  className={`flex min-h-0 flex-col justify-center gap-[0.6vh] overflow-hidden rounded-xl px-[1.2vw] ${
                    c.count > 0 ? "bg-white/[0.08]" : "border border-dashed border-white/15"
                  }`}
                  style={{ gridRow: rows - c.row + 1, gridColumn: c.col }}
                >
                  <div className="flex items-baseline justify-between gap-[0.5vw]">
                    <span className="text-[2.6vh] text-white/70">{c.name}</span>
                    <span className="text-[4.2vh] leading-none font-semibold tabular-nums">
                      {c.count}
                      <span className="ml-[0.3vw] text-[2.2vh] font-normal text-white/60">두</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-[0.5vw]">
                    <span className="text-[2.2vh] text-white/60 tabular-nums">{c.ageRange ?? "비어 있음"}</span>
                    <span className="flex flex-wrap justify-end gap-[0.3vw]">
                      {c.dots.map((dot, i) => (
                        <span key={i} className={`inline-block size-[1.2vh] rounded-full ${dot}`} />
                      ))}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="text-[2.2vh] text-white/40">
        ▼ 아래쪽이 출하 쪽
        {unassigned > 0 && ` · 칸 배정 안 된 소 ${unassigned}두`}
      </p>
    </div>
  );
}

export interface AgeBucket {
  ageMonths: number;
  count: number;
  stage: FeedingStage;
}

/** 단계가 진행될수록 진해지는 한 가지 색 계열 (사육 단계는 순서가 있는 값이라) */
const STAGE_STYLE: Record<FeedingStage, { bar: string; dot: string }> = {
  육성비육: { bar: "bg-sky-200", dot: "bg-sky-200" },
  비육전기: { bar: "bg-sky-400", dot: "bg-sky-400" },
  비육후기: { bar: "bg-sky-600", dot: "bg-sky-600" },
  출하대기: { bar: "bg-sky-800", dot: "bg-sky-800" },
};

export function AgeHistogramSlide({
  buckets,
  bestAge,
  stageTotals,
}: {
  buckets: AgeBucket[];
  bestAge: number | null;
  stageTotals: { stage: FeedingStage; count: number }[];
}) {
  const max = Math.max(1, ...buckets.map((b) => b.count));
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap gap-x-[2.4vw] gap-y-[1vh] text-[3vh]">
        {stageTotals.map((s) => (
          <span key={s.stage} className="inline-flex items-center gap-[0.6vw] text-white/80">
            <span className={`inline-block size-[1.8vh] rounded-sm ${STAGE_STYLE[s.stage].dot}`} />
            {s.stage} <b className="tabular-nums text-white">{s.count}두</b>
          </span>
        ))}
      </div>
      <div className="mt-[3vh] flex min-h-0 flex-1 items-end gap-[0.4vw] border-b border-white/25">
        {buckets.map((b, i) => (
          <div key={b.ageMonths} className="relative flex h-full min-w-0 flex-1 flex-col justify-end">
            {bestAge === b.ageMonths && (
              <div className="absolute inset-y-0 left-1/2 border-l-2 border-dashed border-amber-300/70">
                <span
                  className={`absolute top-0 text-[2.2vh] whitespace-nowrap text-amber-300 ${
                    i > buckets.length * 0.8 ? "right-[0.4vw]" : "left-[0.4vw]"
                  }`}
                >
                  적기 {bestAge}개월
                </span>
              </div>
            )}
            {b.count > 0 && (
              <p className="mb-[0.6vh] text-center text-[2.4vh] font-semibold tabular-nums">{b.count}</p>
            )}
            <div
              className={`rounded-t-[4px] ${STAGE_STYLE[b.stage].bar}`}
              style={{ height: `${(b.count / max) * 78}%`, minHeight: b.count > 0 ? 4 : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-[0.4vw] pt-[0.8vh]">
        {buckets.map((b) => (
          <p key={b.ageMonths} className="min-w-0 flex-1 text-center text-[2vh] text-white/50 tabular-nums">
            {b.ageMonths % 2 === 0 ? b.ageMonths : ""}
          </p>
        ))}
      </div>
      <p className="mt-[1.4vh] text-[2.4vh] text-white/40">
        가로: 월령(개월) · 칸 배정을 해 두면 이 화면이 칸별 현황으로 바뀝니다
      </p>
    </div>
  );
}

// ─── 5. 시세 ──────────────────────────────────────────────────

export interface PriceData {
  headlineLabel: string;
  rangeLabel: string;
  pricePerKg: number | null;
  wow: number | null;
  mom: number | null;
  carcassKg: number;
  /** 오래된 주부터. 진행 중인 금주는 isPartial */
  weeks: { weekStart: string; pricePerKg: number | null; isPartial: boolean }[];
  table: { grade: string; pricePerKg: number | null }[];
}

/**
 * 선은 SVG(가로세로 비율 무시하고 꽉 채움), 글자와 끝 점은 HTML로 얹는다.
 * SVG 하나로 그리면 화면 비율에 따라 글자와 점이 눌려 보이기 때문이다.
 */
function Sparkline({ weeks }: { weeks: PriceData["weeks"] }) {
  const known = weeks
    .map((w, i) => ({ ...w, i }))
    .filter((w): w is typeof w & { pricePerKg: number } => w.pricePerKg != null);
  if (known.length < 2) return null;
  const values = known.map((k) => k.pricePerKg);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  // 0~100 좌표. 위아래로 글자 자리를 남긴다
  const x = (i: number) => 2 + (i / Math.max(1, weeks.length - 1)) * 96;
  const y = (v: number) => 12 + (1 - (v - min) / span) * 72;
  const solid = known.filter((k) => !k.isPartial);
  const path = solid.map((k, j) => `${j === 0 ? "M" : "L"}${x(k.i)},${y(k.pricePerKg)}`).join(" ");
  const last = known.at(-1)!;
  const lastSolid = solid.at(-1);
  const minPt = known.find((k) => k.pricePerKg === min)!;
  const maxPt = known.find((k) => k.pricePerKg === max)!;
  const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
  const stroke = "rgb(125 211 252)";

  return (
    <div className="relative h-full w-full" role="img" aria-label={`최근 ${weeks.length}주 시세 추이`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <path d={path} fill="none" stroke={stroke} strokeWidth={3} vectorEffect="non-scaling-stroke" />
        {last.isPartial && lastSolid && (
          <path
            d={`M${x(lastSolid.i)},${y(lastSolid.pricePerKg)} L${x(last.i)},${y(last.pricePerKg)}`}
            fill="none"
            stroke={stroke}
            strokeWidth={3}
            strokeDasharray="8 6"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      {[
        { p: maxPt, above: true },
        { p: minPt, above: false },
      ].map(({ p, above }) => (
        <span
          key={above ? "max" : "min"}
          className="absolute text-[2.4vh] whitespace-nowrap text-white/60 tabular-nums"
          style={{
            left: `${Math.min(92, Math.max(8, x(p.i)))}%`,
            top: `${y(p.pricePerKg)}%`,
            transform: `translate(-50%, ${above ? "-130%" : "30%"})`,
          }}
        >
          {won(p.pricePerKg)}
        </span>
      ))}
      <span
        className="absolute size-[1.8vh] rounded-full border-[0.3vh] border-neutral-950"
        style={{
          left: `${x(last.i)}%`,
          top: `${y(last.pricePerKg)}%`,
          transform: "translate(-50%, -50%)",
          background: stroke,
        }}
      />
      <span className="absolute bottom-0 left-0 text-[2.2vh] text-white/45">{md(weeks[0].weekStart)}</span>
      <span className="absolute right-0 bottom-0 text-[2.2vh] text-white/45">{md(weeks.at(-1)!.weekStart)}</span>
    </div>
  );
}

export function PriceSlide({ d }: { d: PriceData }) {
  if (d.pricePerKg == null) {
    return <p className="text-[4vh] text-white/60">시세를 불러오지 못했습니다. 잠시 뒤 다시 시도합니다.</p>;
  }
  return (
    <div className="grid h-full grid-cols-[1.5fr_1fr] gap-[3vw]">
      <div className="flex min-h-0 flex-col">
        <p className="text-[3vh] text-white/60">
          {d.headlineLabel} · {d.rangeLabel}
        </p>
        <p className="mt-[1vh] text-[13vh] leading-none font-bold tabular-nums">
          {won(d.pricePerKg)}
          <span className="ml-[0.8vw] text-[4vh] font-normal text-white/60">원/kg</span>
        </p>
        <p className="mt-[1.6vh] flex flex-wrap gap-x-[2.4vw] gap-y-[0.6vh] text-[3.2vh] whitespace-nowrap">
          <span>
            <span className="text-white/50">전주 </span>
            <span className={deltaClass(d.wow)}>{signedPct(d.wow)}</span>
          </span>
          <span>
            <span className="text-white/50">전월 </span>
            <span className={deltaClass(d.mom)}>{signedPct(d.mom)}</span>
          </span>
          <span className="text-white/70">
            도체 {d.carcassKg}kg 약 <b className="text-white">{manwon(d.pricePerKg * d.carcassKg)}원</b>
          </span>
        </p>
        <div className="mt-[2vh] min-h-0 flex-1">
          <Sparkline weeks={d.weeks} />
        </div>
        <p className="text-[2.2vh] text-white/40">
          최근 {d.weeks.length}주 추이{d.weeks.at(-1)?.isPartial ? " · 점선은 아직 끝나지 않은 이번 주" : ""}
        </p>
      </div>
      <div className="flex flex-col">
        <p className="text-[2.6vh] text-white/50">지난주 등급별 (원/kg)</p>
        <table className="mt-[1vh] w-full">
          <tbody>
            {d.table.map((r) => (
              <tr key={r.grade} className="border-t border-white/10 text-[4vh]">
                <td className="py-[1vh] font-mono font-semibold">{r.grade}</td>
                <td className="py-[1vh] text-right tabular-nums">{r.pricePerKg != null ? won(r.pricePerKg) : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-auto text-[2.2vh] text-white/40">음성공판장 한우 거세 · 1++는 근내지방도 8 기준</p>
      </div>
    </div>
  );
}

// ─── 6. 최근 출하 성적 ─────────────────────────────────────────

export interface ShipmentRow {
  id: string;
  mgmtNo: string;
  date: string;
  ageMonths: number | null;
  grade: string | null;
  carcassWeight: number | null;
  netProfit: number | null;
  estimated: boolean;
}

export interface ShipmentSummary {
  label: string;
  count: number;
  plusPlusRate: number | null;
  avgCarcass: number | null;
  avgNet: number | null;
}

export function ShipmentsSlide({ rows, summary }: { rows: ShipmentRow[]; summary: ShipmentSummary }) {
  if (rows.length === 0) {
    return <p className="text-[4vh] text-white/60">출하 기록이 없습니다.</p>;
  }
  return (
    <div className="flex h-full flex-col">
      <div className="mb-[2.4vh] flex gap-[3vw] text-[3vh] text-white/70">
        <span>{summary.label} {summary.count}두</span>
        {summary.plusPlusRate != null && (
          <span>
            1++ <b className="text-white">{Math.round(summary.plusPlusRate * 100)}%</b>
          </span>
        )}
        {summary.avgCarcass != null && (
          <span>
            평균 도체중 <b className="text-white">{Math.round(summary.avgCarcass)}kg</b>
          </span>
        )}
        {summary.avgNet != null && (
          <span>
            평균 순수익 <b className="text-white">{manwon(summary.avgNet)}</b>
          </span>
        )}
      </div>
      <table className="w-full text-left">
        <thead>
          <tr className="text-[2.6vh] text-white/50">
            <th className="pb-[1.2vh] font-normal">번호</th>
            <th className="pb-[1.2vh] font-normal">출하일</th>
            <th className="pb-[1.2vh] font-normal">월령</th>
            <th className="pb-[1.2vh] font-normal">등급</th>
            <th className="pb-[1.2vh] text-right font-normal">도체중</th>
            <th className="pb-[1.2vh] text-right font-normal">순수익</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-white/10 text-[4.4vh]">
              <td className="py-[1.2vh] font-mono font-semibold tabular-nums">{r.mgmtNo}</td>
              <td className="py-[1.2vh] text-white/80 tabular-nums">{r.date}</td>
              <td className="py-[1.2vh] text-white/80 tabular-nums">{r.ageMonths != null ? `${r.ageMonths}개월` : "-"}</td>
              <td className={`py-[1.2vh] font-mono font-semibold ${r.grade?.startsWith("1++") ? "text-amber-300" : ""}`}>
                {r.grade ?? "-"}
              </td>
              <td className="py-[1.2vh] text-right tabular-nums">{r.carcassWeight != null ? `${r.carcassWeight}kg` : "-"}</td>
              <td className={`py-[1.2vh] text-right tabular-nums ${r.netProfit != null && r.netProfit < 0 ? "text-red-400" : ""}`}>
                {r.netProfit != null ? `${manwon(r.netProfit)}` : "-"}
                {r.estimated && <span className="ml-[0.4vw] text-[2.2vh] text-white/40">추정</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-auto text-[2.4vh] text-white/40">
        순수익 = 출하가 − (입식가 + 사료비 + 기타비용) · &quot;추정&quot;은 정산서 금액 대신 공판장 시세로 계산
      </p>
    </div>
  );
}
