import Link from "next/link";
import type { CSSProperties } from "react";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { assignManyToPen, movePenCattle, shiftLane, unassignCattleFromPen } from "@/app/pens/actions";
import { Card } from "@/components/ui/Card";
import { inputClass, primaryButtonClass, secondaryButtonClass } from "@/components/ui/classes";
import { getManagementNumber } from "@/lib/format";
import { getLabelsWithAssignments } from "@/lib/queries";
import { calcMonthsBetween } from "@/lib/calculations";
import { buildLanes, formatAgeRange, isPositioned, planLaneShift, type Lane, type PositionedPen } from "@/lib/pens";
import { kstToDate, kstToday } from "@/lib/tv";
import { LabelDots } from "@/components/cattle/LabelChips";
import { LABEL_COLORS } from "@/lib/labels";
import type { Cattle, Label, Pen } from "@/lib/types";

export const dynamic = "force-dynamic";

interface CattleRow {
  cattle: Cattle;
  mgmtNo: string;
  ageMonths: number | null;
  labels: Label[];
}

/** 나이 많은 순 (출하가 가까운 소가 앞) */
function byAgeDesc(a: CattleRow, b: CattleRow): number {
  return (b.ageMonths ?? -1) - (a.ageMonths ?? -1) || a.mgmtNo.localeCompare(b.mgmtNo);
}

function PenCell({
  pen,
  rows,
  allPens,
  countByPen,
  gridStyle,
}: {
  pen: Pen;
  rows: CattleRow[];
  allPens: Pen[];
  countByPen: Map<string, number>;
  gridStyle?: CSSProperties;
}) {
  const ageRange = formatAgeRange(rows.map((r) => r.ageMonths).filter((v): v is number => v != null));
  const targets = allPens.filter((p) => p.id !== pen.id);
  return (
    <div
      className={`flex min-h-[150px] w-[200px] flex-col gap-2 rounded-lg border p-3 ${
        rows.length > 0
          ? "border-black/10 bg-white dark:border-white/10 dark:bg-white/5"
          : "border-dashed border-black/15 dark:border-white/15"
      }`}
      style={gridStyle}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{pen.name}</span>
        <span className="text-xs text-black/60 tabular-nums dark:text-white/60">
          {rows.length > 0 ? `${rows.length}두 · ${ageRange ?? "월령 미상"}` : "비어 있음"}
        </span>
      </div>

      {rows.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {rows.map((r) => (
            <li
              key={r.cattle.id}
              className="flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 text-xs dark:bg-white/10"
            >
              <LabelDots labels={r.labels} />
              <Link href={`/cattle/${r.cattle.id}`} className="underline">
                {r.mgmtNo}
              </Link>
              <form action={unassignCattleFromPen.bind(null, r.cattle.id)}>
                <button
                  type="submit"
                  aria-label={`${r.mgmtNo} 칸에서 빼기`}
                  className="text-black/40 hover:text-red-600 dark:text-white/40 dark:hover:text-red-400"
                >
                  ×
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto flex flex-col gap-1.5">
        <Link
          href={`/pens?assign=${pen.id}`}
          scroll={false}
          className={`${secondaryButtonClass} px-2 py-1 text-xs`}
        >
          + 소 넣기
        </Link>
        {rows.length > 0 && targets.length > 0 && (
          <form action={movePenCattle.bind(null, pen.id)} className="flex items-center gap-1">
            <select
              name="toPenId"
              defaultValue=""
              required
              aria-label={`${pen.name} 소 전부 옮길 칸`}
              className={`${inputClass} text-xs`}
            >
              <option value="" disabled>
                칸째 옮기기…
              </option>
              {targets.map((p) => {
                const n = countByPen.get(p.id) ?? 0;
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} {n > 0 ? `(${n}두 있음)` : "(비어 있음)"}
                  </option>
                );
              })}
            </select>
            <button type="submit" className={`${secondaryButtonClass} shrink-0 px-2 py-1 text-xs`}>
              옮기기
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function LaneControl({ lane, countByPen }: { lane: Lane; countByPen: Map<string, number> }) {
  const moves = planLaneShift(lane, countByPen);
  if (moves.length === 0) {
    return (
      <p className="flex h-14 items-start justify-center px-1 text-xs text-black/35 dark:text-white/35">
        {lane.name}줄 내릴 칸 없음
      </p>
    );
  }
  return (
    <form action={shiftLane.bind(null, lane.group, lane.col)} className="flex h-14 flex-col items-stretch gap-1">
      <button type="submit" className={`${primaryButtonClass} px-2 py-1 text-xs`}>
        ↓ {lane.name}줄 한 칸씩 내리기
      </button>
      <p className="text-center text-[11px] leading-tight text-black/55 dark:text-white/55">
        {moves.map((m) => `${m.fromName}→${m.toName}`).join(" · ")}
      </p>
    </form>
  );
}

function AssignPanel({
  pen,
  rows,
  penNameById,
}: {
  pen: Pen;
  rows: CattleRow[];
  penNameById: Map<string, string>;
}) {
  const candidates = rows.filter((r) => r.cattle.pen_id !== pen.id);
  const unassigned = candidates.filter((r) => !r.cattle.pen_id).sort(byAgeDesc);
  const byPen = new Map<string, CattleRow[]>();
  for (const r of candidates) {
    if (!r.cattle.pen_id) continue;
    const list = byPen.get(r.cattle.pen_id) ?? [];
    list.push(r);
    byPen.set(r.cattle.pen_id, list);
  }
  const otherPens = [...byPen.entries()]
    .map(([penId, list]) => ({ name: penNameById.get(penId) ?? "?", rows: list.sort(byAgeDesc) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const sections = [
    ...(unassigned.length > 0 ? [{ title: `미배정 ${unassigned.length}두`, rows: unassigned }] : []),
    ...otherPens.map((p) => ({ title: `${p.name}에 있는 소`, rows: p.rows })),
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <form
        action={assignManyToPen.bind(null, pen.id)}
        className="mt-8 flex w-full max-w-2xl flex-col gap-4 rounded-lg bg-white p-5 shadow-xl dark:bg-neutral-900"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{pen.name}에 넣을 소 고르기</h2>
          <Link href="/pens" scroll={false} className="text-sm text-black/50 hover:underline dark:text-white/50">
            닫기
          </Link>
        </div>
        <p className="-mt-2 text-xs text-black/55 dark:text-white/55">
          여러 마리를 한 번에 고를 수 있습니다. 다른 칸에 있는 소를 고르면 이 칸으로 옮겨집니다.
        </p>

        {sections.length === 0 ? (
          <p className="text-sm text-black/50 dark:text-white/50">넣을 수 있는 소가 없습니다.</p>
        ) : (
          sections.map((s) => (
            <fieldset key={s.title} className="flex flex-col gap-1.5">
              <legend className="mb-1 text-xs font-medium text-black/60 dark:text-white/60">{s.title}</legend>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {s.rows.map((r) => (
                  <label
                    key={r.cattle.id}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-black/10 px-2 py-1.5 text-sm has-[:checked]:border-black/60 has-[:checked]:bg-black/5 sm:min-h-0 dark:border-white/10 dark:has-[:checked]:border-white/60 dark:has-[:checked]:bg-white/10"
                  >
                    <input type="checkbox" name="cattleId" value={r.cattle.id} className="size-4" />
                    <LabelDots labels={r.labels} />
                    <span className="font-medium tabular-nums">{r.mgmtNo}</span>
                    <span className="ml-auto text-xs text-black/50 tabular-nums dark:text-white/50">
                      {r.ageMonths != null ? `${r.ageMonths}개월` : "-"}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))
        )}

        <div className="sticky -bottom-4 -mx-5 -mb-5 flex justify-end gap-2 rounded-b-lg border-t border-black/10 bg-white px-5 py-3 dark:border-white/10 dark:bg-neutral-900">
          <Link href="/pens" scroll={false} className={secondaryButtonClass}>
            취소
          </Link>
          <button type="submit" className={primaryButtonClass}>
            {pen.name}에 넣기
          </button>
        </div>
      </form>
    </div>
  );
}

export default async function PensLayoutPage({ searchParams }: PageProps<"/pens">) {
  const { assign } = await searchParams;
  const supabase = getSupabaseServerClient();
  const [{ data: pens }, { data: cattle }] = await Promise.all([
    supabase.from("pens").select("*").order("name"),
    supabase.from("cattle").select("*").eq("status", "사육중"),
  ]);

  const activeCattle: Cattle[] = cattle ?? [];
  const allPens: Pen[] = pens ?? [];
  const { labels, labelsByCattle } = await getLabelsWithAssignments(activeCattle.map((c) => c.id));
  const today = kstToDate(kstToday());

  const rows: CattleRow[] = activeCattle.map((c) => ({
    cattle: c,
    mgmtNo: getManagementNumber(c.trace_no),
    ageMonths: c.birth_date ? calcMonthsBetween(new Date(c.birth_date), today) : null,
    labels: labelsByCattle.get(c.id) ?? [],
  }));
  const usedLabels = labels.filter((l) => rows.some((r) => r.labels.some((x) => x.id === l.id)));

  const rowsByPen = new Map<string, CattleRow[]>();
  for (const r of rows) {
    if (!r.cattle.pen_id) continue;
    const list = rowsByPen.get(r.cattle.pen_id) ?? [];
    list.push(r);
    rowsByPen.set(r.cattle.pen_id, list);
  }
  for (const list of rowsByPen.values()) list.sort(byAgeDesc);
  const countByPen = new Map([...rowsByPen.entries()].map(([id, list]) => [id, list.length]));
  const unassignedCount = rows.filter((r) => !r.cattle.pen_id).length;
  const penNameById = new Map(allPens.map((p) => [p.id, p.name]));

  const positioned = allPens.filter(isPositioned);
  const unpositioned = allPens.filter((p) => !isPositioned(p));
  const lanes = buildLanes(allPens);
  const groups = new Map<string, PositionedPen[]>();
  for (const p of positioned) {
    const list = groups.get(p.layout_group) ?? [];
    list.push(p);
    groups.set(p.layout_group, list);
  }

  const assignPen = typeof assign === "string" ? allPens.find((p) => p.id === assign) : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">우방 배치도</h1>
        <span className="text-sm text-black/60 dark:text-white/60">미배정 소 {unassignedCount}마리</span>
      </div>

      <div className="-mt-3 flex flex-col gap-1 text-xs text-black/60 dark:text-white/60">
        <p>
          맨 아래 1행이 출하 쪽입니다. 1행 칸을 출하하고 나면 그 줄의 &ldquo;한 칸씩 내리기&rdquo;를 누르세요. 위
          칸 무리가 순서대로 한 칸씩 내려오고, 맨 위 칸이 비어 송아지를 넣을 수 있습니다.
        </p>
        {usedLabels.length > 0 && (
          <p className="flex flex-wrap items-center gap-3">
            {usedLabels.map((label) => (
              <span key={label.id} className="inline-flex items-center gap-1">
                <span className={`inline-block size-2 rounded-full ${LABEL_COLORS[label.color].dot}`} />
                {label.name}
              </span>
            ))}
          </p>
        )}
      </div>

      {groups.size === 0 && (
        <p className="text-sm text-black/60 dark:text-white/60">
          아직 배치가 설정된 우방이 없습니다.{" "}
          <Link href="/settings/pens" className="underline">
            우방 관리
          </Link>
          에서 각 우방의 구역/행/열을 입력하면 여기에 실제 배치대로 표시됩니다.
        </p>
      )}

      {groups.size > 0 && (
        <div className="overflow-x-auto pb-2">
          {/* 구역끼리 아래(1행, 출하 쪽)를 맞춘다 */}
          <div className="flex w-max items-end gap-8">
            {[...groups.entries()]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([groupName, groupPens]) => {
                const maxCol = Math.max(...groupPens.map((p) => p.layout_col));
                const maxRow = Math.max(...groupPens.map((p) => p.layout_row));
                const groupLanes = lanes.filter((l) => l.group === groupName);
                return (
                  <section key={groupName} className="flex flex-col gap-2">
                    <h2 className="text-sm font-semibold">{groupName}</h2>
                    <div
                      className="grid gap-2"
                      style={{
                        gridTemplateColumns: `repeat(${maxCol}, 200px)`,
                        gridTemplateRows: `repeat(${maxRow}, auto)`,
                      }}
                    >
                      {groupPens.map((pen) => (
                        <PenCell
                          key={pen.id}
                          pen={pen}
                          rows={rowsByPen.get(pen.id) ?? []}
                          allPens={allPens}
                          countByPen={countByPen}
                          gridStyle={{ gridRow: maxRow - pen.layout_row + 1, gridColumn: pen.layout_col }}
                        />
                      ))}
                    </div>
                    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${maxCol}, 200px)` }}>
                      {groupLanes.map((lane) => (
                        <div key={lane.col} style={{ gridColumn: lane.col }}>
                          <LaneControl lane={lane} countByPen={countByPen} />
                        </div>
                      ))}
                    </div>
                    <p className="rounded bg-black/5 py-1 text-center text-xs text-black/50 dark:bg-white/10 dark:text-white/50">
                      ▼ 출하 쪽 (1행)
                    </p>
                  </section>
                );
              })}
          </div>
        </div>
      )}

      {unpositioned.length > 0 && (
        <Card title="배치 미설정">
          <p className="mb-3 text-xs text-black/50 dark:text-white/50">
            <Link href="/settings/pens" className="underline">
              우방 관리
            </Link>
            에서 구역/행/열을 입력하면 위에 배치도로 표시됩니다.
          </p>
          <div className="flex flex-wrap gap-3">
            {unpositioned.map((pen) => (
              <PenCell
                key={pen.id}
                pen={pen}
                rows={rowsByPen.get(pen.id) ?? []}
                allPens={allPens}
                countByPen={countByPen}
              />
            ))}
          </div>
        </Card>
      )}

      {assignPen && <AssignPanel pen={assignPen} rows={rows} penNameById={penNameById} />}
    </div>
  );
}
