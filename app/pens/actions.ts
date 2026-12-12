"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { buildLanes, planLaneShift } from "@/lib/pens";

function revalidatePenViews() {
  revalidatePath("/pens");
  revalidatePath("/cattle");
  revalidatePath("/settings/pens");
  revalidatePath("/tv");
}

export async function unassignCattleFromPen(cattleId: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("cattle").update({ pen_id: null }).eq("id", cattleId);
  if (error) throw new Error(`우방 배정 해제 실패: ${error.message}`);

  revalidatePenViews();
}

/** 고른 소들을 한 칸에 넣는다. 다른 칸에 있던 소는 이 칸으로 옮겨진다. */
export async function assignManyToPen(penId: string, formData: FormData) {
  const ids = formData
    .getAll("cattleId")
    .map((v) => String(v).trim())
    .filter(Boolean);

  if (ids.length > 0) {
    const supabase = getSupabaseServerClient();
    const { error } = await supabase
      .from("cattle")
      .update({ pen_id: penId })
      .in("id", ids)
      .eq("status", "사육중");
    if (error) throw new Error(`우방 배정 실패: ${error.message}`);
    revalidatePenViews();
  }

  redirect("/pens");
}

/** 한 칸에 있는 소 전부를 다른 칸으로 옮긴다 (무리 그대로) */
export async function movePenCattle(fromPenId: string, formData: FormData) {
  const toPenId = String(formData.get("toPenId") ?? "").trim();
  if (!toPenId) throw new Error("옮길 칸을 선택하세요.");
  if (toPenId === fromPenId) return;

  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("cattle")
    .update({ pen_id: toPenId })
    .eq("pen_id", fromPenId)
    .eq("status", "사육중");
  if (error) throw new Error(`칸 이동 실패: ${error.message}`);

  revalidatePenViews();
}

/**
 * 한 줄을 한 칸씩 내린다 (예: B1 출하 후 B2→B1, B3→B2, B4→B3).
 * 화면에 보였던 계획을 믿지 않고, 지금 DB 상태로 다시 계산해서 아래 칸부터 차례로 옮긴다.
 */
export async function shiftLane(group: string, col: number) {
  const supabase = getSupabaseServerClient();
  const [{ data: pens, error: penError }, { data: cattle, error: cattleError }] = await Promise.all([
    supabase.from("pens").select("*"),
    supabase.from("cattle").select("id,pen_id").eq("status", "사육중").not("pen_id", "is", null),
  ]);
  if (penError) throw new Error(`우방 조회 실패: ${penError.message}`);
  if (cattleError) throw new Error(`개체 조회 실패: ${cattleError.message}`);

  const lane = buildLanes(pens ?? []).find((l) => l.group === group && l.col === col);
  if (!lane) throw new Error("해당 줄을 찾을 수 없습니다.");

  const countByPen = new Map<string, number>();
  for (const c of cattle ?? []) countByPen.set(c.pen_id!, (countByPen.get(c.pen_id!) ?? 0) + 1);

  for (const move of planLaneShift(lane, countByPen)) {
    const { error } = await supabase
      .from("cattle")
      .update({ pen_id: move.toPenId })
      .eq("pen_id", move.fromPenId)
      .eq("status", "사육중");
    if (error) throw new Error(`${move.fromName} → ${move.toName} 이동 실패: ${error.message}`);
  }

  revalidatePenViews();
}
