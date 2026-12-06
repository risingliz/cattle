"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isLabelColor } from "@/lib/labels";

/** 라벨이 보이는 모든 화면 */
function revalidateLabelViews() {
  for (const path of ["/settings/labels", "/cattle", "/shipments", "/pens", "/dashboard", "/cashflow"]) {
    revalidatePath(path);
  }
}

function readLabelForm(formData: FormData): { name: string; color: string } {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("라벨 이름을 입력하세요.");
  if (name.length > 20) throw new Error("라벨 이름은 20자 이내로 입력하세요.");
  const color = String(formData.get("color") ?? "gray");
  if (!isLabelColor(color)) throw new Error("알 수 없는 라벨 색입니다.");
  return { name, color };
}

function duplicateMessage(code: string | undefined, message: string): string {
  return code === "23505" ? "이미 있는 라벨 이름입니다." : message;
}

export async function createLabel(formData: FormData) {
  const { name, color } = readLabelForm(formData);
  const supabase = getSupabaseServerClient();

  const { data: last } = await supabase
    .from("labels")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase
    .from("labels")
    .insert({ name, color, sort_order: (last?.sort_order ?? -1) + 1 });
  if (error) throw new Error(`라벨 추가 실패: ${duplicateMessage(error.code, error.message)}`);

  revalidateLabelViews();
}

export async function updateLabel(labelId: string, formData: FormData) {
  const { name, color } = readLabelForm(formData);
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("labels").update({ name, color }).eq("id", labelId);
  if (error) throw new Error(`라벨 수정 실패: ${duplicateMessage(error.code, error.message)}`);

  revalidateLabelViews();
}

/** 라벨을 지우면 그 라벨이 붙어 있던 개체에서도 함께 떨어진다(cascade). 개체 자체는 그대로다. */
export async function deleteLabel(labelId: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("labels").delete().eq("id", labelId);
  if (error) throw new Error(`라벨 삭제 실패: ${error.message}`);

  revalidateLabelViews();
}

/** 개체 상세에서 체크한 라벨로 그 개체의 라벨을 통째로 바꾼다. */
export async function setCattleLabels(cattleId: string, formData: FormData) {
  const labelIds = formData.getAll("labelId").map(String).filter(Boolean);
  const supabase = getSupabaseServerClient();

  const { error: deleteError } = await supabase.from("cattle_labels").delete().eq("cattle_id", cattleId);
  if (deleteError) throw new Error(`라벨 저장 실패: ${deleteError.message}`);

  if (labelIds.length > 0) {
    const { error } = await supabase
      .from("cattle_labels")
      .insert(labelIds.map((labelId) => ({ cattle_id: cattleId, label_id: labelId })));
    if (error) throw new Error(`라벨 저장 실패: ${error.message}`);
  }

  revalidatePath(`/cattle/${cattleId}`);
  revalidateLabelViews();
}
