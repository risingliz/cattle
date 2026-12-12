import type { Pen } from "./types";

/**
 * 우방 "줄" 운영 규칙.
 *
 * 같은 구역(layout_group)의 같은 열(layout_col)이 한 줄이다. 소는 줄의 위쪽 칸으로 들어와
 * 한 칸씩 내려오다가 1행(출하 트럭이 대는 쪽)에서 출하된다. 예: B4 → B3 → B2 → B1 → 출하.
 * 배치도에서는 1행을 맨 아래에 그린다.
 */

export interface PositionedPen extends Pen {
  layout_group: string;
  layout_row: number;
  layout_col: number;
}

export function isPositioned(pen: Pen): pen is PositionedPen {
  return pen.layout_group != null && pen.layout_row != null && pen.layout_col != null;
}

export interface Lane {
  group: string;
  col: number;
  /** "B" 처럼 줄 이름. 칸 이름 끝의 숫자를 뗀 공통 부분이 없으면 "2열" */
  name: string;
  /** 1행(출하 쪽)부터 위로 */
  pens: PositionedPen[];
}

function laneName(pens: PositionedPen[], col: number): string {
  const prefixes = new Set(pens.map((p) => p.name.replace(/\s*\d+\s*$/, "").trim()));
  const [only] = prefixes;
  return prefixes.size === 1 && only ? only : `${col}열`;
}

export function buildLanes(pens: Pen[]): Lane[] {
  const map = new Map<string, PositionedPen[]>();
  for (const p of pens) {
    if (!isPositioned(p)) continue;
    const key = `${p.layout_group}\u0000${p.layout_col}`;
    const list = map.get(key) ?? [];
    list.push(p);
    map.set(key, list);
  }
  return [...map.values()]
    .map((list) => {
      const sorted = [...list].sort((a, b) => a.layout_row - b.layout_row);
      const { layout_group: group, layout_col: col } = sorted[0];
      return { group, col, name: laneName(sorted, col), pens: sorted };
    })
    .sort((a, b) => a.group.localeCompare(b.group) || a.col - b.col);
}

export interface LaneMove {
  fromPenId: string;
  toPenId: string;
  fromName: string;
  toName: string;
  count: number;
}

/**
 * "한 칸씩 내리기": 바로 아래 칸이 비어 있는 무리는 모두 한 칸씩 내려간다.
 * 아래쪽부터 순서대로 옮기므로, 1행이 비면 2행→1행, 3행→2행 … 이 연달아 일어나 맨 위 칸이 빈다.
 * 반환 순서대로 옮겨야 한다.
 */
export function planLaneShift(lane: Lane, countByPen: Map<string, number>): LaneMove[] {
  const counts = lane.pens.map((p) => countByPen.get(p.id) ?? 0);
  const moves: LaneMove[] = [];
  for (let i = 0; i < lane.pens.length - 1; i++) {
    if (counts[i] === 0 && counts[i + 1] > 0) {
      moves.push({
        fromPenId: lane.pens[i + 1].id,
        toPenId: lane.pens[i].id,
        fromName: lane.pens[i + 1].name,
        toName: lane.pens[i].name,
        count: counts[i + 1],
      });
      counts[i] = counts[i + 1];
      counts[i + 1] = 0;
    }
  }
  return moves;
}

/** 칸 안 소들의 월령 범위 표시 ("28~29개월") */
export function formatAgeRange(ages: number[]): string | null {
  if (ages.length === 0) return null;
  const min = Math.min(...ages);
  const max = Math.max(...ages);
  return min === max ? `${min}개월` : `${min}~${max}개월`;
}
