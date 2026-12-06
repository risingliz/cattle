import Link from "next/link";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getLabelsWithAssignments } from "@/lib/queries";
import { createLabel, deleteLabel, updateLabel } from "@/app/settings/labels/actions";
import { Card } from "@/components/ui/Card";
import { ConfirmSubmitButton } from "@/components/ui/ConfirmSubmitButton";
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/components/ui/classes";
import { LABEL_COLORS, LABEL_COLOR_KEYS } from "@/lib/labels";
import type { LabelColor } from "@/lib/types";

export const dynamic = "force-dynamic";

function ColorPicker({ idPrefix, defaultColor }: { idPrefix: string; defaultColor: LabelColor }) {
  return (
    <fieldset>
      <legend className={labelClass}>색</legend>
      <div className="flex flex-wrap gap-1.5">
        {LABEL_COLOR_KEYS.map((key) => (
          <label
            key={key}
            htmlFor={`${idPrefix}-${key}`}
            className="flex min-h-11 cursor-pointer items-center sm:min-h-0"
          >
            <input
              id={`${idPrefix}-${key}`}
              type="radio"
              name="color"
              value={key}
              defaultChecked={key === defaultColor}
              className="peer sr-only"
            />
            <span
              className={`rounded px-2 py-1 text-xs font-semibold ring-offset-1 peer-checked:ring-2 peer-checked:ring-black peer-focus-visible:outline-2 dark:ring-offset-black dark:peer-checked:ring-white ${LABEL_COLORS[key].chip}`}
            >
              {LABEL_COLORS[key].name}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default async function LabelsSettingsPage() {
  const supabase = getSupabaseServerClient();
  const [{ labels, labelsByCattle }, labelTable, { data: cattle }] = await Promise.all([
    getLabelsWithAssignments(),
    supabase.from("labels").select("id").limit(1),
    supabase.from("cattle").select("id, status"),
  ]);
  // 마이그레이션 전이면 labels 표 자체가 없다
  const tableMissing = !!labelTable.error;

  const statusById = new Map((cattle ?? []).map((c: { id: string; status: string }) => [c.id, c.status]));
  const counts = new Map<string, { active: number; total: number }>();
  for (const [cattleId, cattleLabels] of labelsByCattle) {
    for (const label of cattleLabels) {
      const c = counts.get(label.id) ?? { active: 0, total: 0 };
      c.total += 1;
      if (statusById.get(cattleId) === "사육중") c.active += 1;
      counts.set(label.id, c);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Link href="/settings" className="text-sm text-black/50 hover:underline dark:text-white/50">
        ← 설정
      </Link>
      <h1 className="text-lg font-semibold">라벨 관리</h1>
      <p className="text-sm text-black/60 dark:text-white/60">
        라벨은 개체 상세 화면에서 붙이고, 사육·출하 목록과 대시보드, 현금흐름에서 라벨별로 나눠 볼 수 있습니다.
      </p>

      {tableMissing ? (
        <Card>
          <p className="text-sm text-red-600 dark:text-red-400">
            라벨 표가 아직 없습니다. Supabase SQL Editor에서 supabase/migrations/0008_labels.sql 을 실행해 주세요.
          </p>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {labels.map((label) => {
              const count = counts.get(label.id) ?? { active: 0, total: 0 };
              return (
                <Card key={label.id}>
                  <form action={updateLabel.bind(null, label.id)} className="flex flex-col gap-3">
                    <div>
                      <label htmlFor={`name-${label.id}`} className={labelClass}>
                        이름
                      </label>
                      <input
                        id={`name-${label.id}`}
                        name="name"
                        defaultValue={label.name}
                        maxLength={20}
                        required
                        className={inputClass}
                      />
                    </div>
                    <ColorPicker idPrefix={`color-${label.id}`} defaultColor={label.color} />
                    <button type="submit" className={`${secondaryButtonClass} self-start`}>
                      저장
                    </button>
                  </form>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/5 pt-3 text-sm dark:border-white/10">
                    <Link href={`/cattle?label=${label.id}`} className="underline">
                      사육중 {count.active}두
                    </Link>
                    <span className="text-xs text-black/50 dark:text-white/50">출하 포함 {count.total}두</span>
                    <form action={deleteLabel.bind(null, label.id)}>
                      <ConfirmSubmitButton
                        confirmMessage={`"${label.name}" 라벨을 삭제할까요? 붙어 있던 ${count.total}두에서도 떨어집니다. 개체 정보는 그대로입니다.`}
                        className="text-xs text-red-600 hover:underline dark:text-red-400"
                      >
                        삭제
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card title="새 라벨">
            <form action={createLabel} className="flex flex-col gap-3 sm:max-w-md">
              <div>
                <label htmlFor="name-new" className={labelClass}>
                  이름
                </label>
                <input
                  id="name-new"
                  name="name"
                  maxLength={20}
                  required
                  placeholder="예: 관찰 필요"
                  className={inputClass}
                />
              </div>
              <ColorPicker idPrefix="color-new" defaultColor="blue" />
              <button type="submit" className={`${primaryButtonClass} self-start`}>
                추가
              </button>
            </form>
          </Card>
        </>
      )}
    </div>
  );
}
