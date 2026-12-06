import { getSupabaseServerClient } from "./supabase/server";
import { calcCattleProfitability, type ProfitabilitySummary } from "./calculations";
import type { Cattle, ExtraCost, FeedCostPeriod, Label, Pen, UltrasoundScan } from "./types";

export interface CattleWithSummary {
  cattle: Cattle;
  summary: ProfitabilitySummary | null;
  /** 가장 최근 초음파 육질진단 결과 (없으면 null) */
  latestScan: UltrasoundScan | null;
  /** 붙어 있는 라벨 (라벨 목록 순서) */
  labels: Label[];
}

/**
 * 라벨 목록과 개체별 라벨. cattleIds를 주면 그 개체들 것만 가져온다.
 * 라벨은 부가 정보라서, 표가 아직 없거나(마이그레이션 전) 조회에 실패해도 화면 전체를 막지 않고 빈 값으로 둔다.
 */
export async function getLabelsWithAssignments(cattleIds?: string[]): Promise<{
  labels: Label[];
  labelsByCattle: Map<string, Label[]>;
}> {
  const supabase = getSupabaseServerClient();
  const labelsByCattle = new Map<string, Label[]>();

  const labelRes = await supabase
    .from("labels")
    .select("*")
    .order("sort_order")
    .order("created_at");
  if (labelRes.error) {
    console.error(`라벨 조회 실패: ${labelRes.error.message}`);
    return { labels: [], labelsByCattle };
  }
  const labels: Label[] = labelRes.data ?? [];
  if (labels.length === 0) return { labels, labelsByCattle };

  let assignQuery = supabase.from("cattle_labels").select("cattle_id, label_id");
  if (cattleIds) assignQuery = assignQuery.in("cattle_id", cattleIds);
  const assignRes = await assignQuery;
  if (assignRes.error) {
    console.error(`개체 라벨 조회 실패: ${assignRes.error.message}`);
    return { labels, labelsByCattle };
  }

  const labelById = new Map(labels.map((l) => [l.id, l]));
  const order = new Map(labels.map((l, i) => [l.id, i]));
  for (const row of assignRes.data ?? []) {
    const label = labelById.get(row.label_id);
    if (!label) continue;
    const list = labelsByCattle.get(row.cattle_id) ?? [];
    list.push(label);
    labelsByCattle.set(row.cattle_id, list);
  }
  for (const list of labelsByCattle.values()) {
    list.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }

  return { labels, labelsByCattle };
}

/** 전체 개체 + 계산된 수익성 요약. 대시보드/목록 페이지에서 공용으로 사용. */
export async function getAllCattleWithProfitability(): Promise<{
  items: CattleWithSummary[];
  pens: Pen[];
  extraByCattle: Map<string, ExtraCost[]>;
  feedCostPeriods: FeedCostPeriod[];
  scansByCattle: Map<string, UltrasoundScan[]>;
  labels: Label[];
}> {
  const supabase = getSupabaseServerClient();

  const [cattleRes, extraCostRes, periodRes, penRes, scanRes, { labels, labelsByCattle }] = await Promise.all([
    supabase.from("cattle").select("*").order("created_at", { ascending: false }),
    supabase.from("extra_costs").select("*"),
    supabase.from("feed_cost_periods").select("*"),
    supabase.from("pens").select("*").order("name"),
    supabase.from("ultrasound_scans").select("*").order("scan_date", { ascending: false }),
    getLabelsWithAssignments(),
  ]);

  if (cattleRes.error) throw new Error(`개체 목록 조회 실패: ${cattleRes.error.message}`);
  if (extraCostRes.error) throw new Error(`기타비용 조회 실패: ${extraCostRes.error.message}`);
  if (periodRes.error) throw new Error(`사육비 이력 조회 실패: ${periodRes.error.message}`);
  if (penRes.error) throw new Error(`우방 조회 실패: ${penRes.error.message}`);
  if (scanRes.error) throw new Error(`초음파 측정 조회 실패: ${scanRes.error.message}`);

  const cattle = cattleRes.data ?? [];
  const extraCosts = extraCostRes.data ?? [];
  const periods = periodRes.data ?? [];
  const pens = penRes.data ?? [];

  // scan_date 내림차순으로 받았으므로 각 개체의 첫 항목이 최신 측정이다.
  const scansByCattle = new Map<string, UltrasoundScan[]>();
  for (const scan of scanRes.data ?? []) {
    const list = scansByCattle.get(scan.cattle_id) ?? [];
    list.push(scan);
    scansByCattle.set(scan.cattle_id, list);
  }

  const extraByCattle = new Map<string, ExtraCost[]>();
  for (const ec of extraCosts) {
    const list = extraByCattle.get(ec.cattle_id) ?? [];
    list.push(ec);
    extraByCattle.set(ec.cattle_id, list);
  }

  const items: CattleWithSummary[] = cattle.map((c) => ({
    cattle: c,
    summary: calcCattleProfitability(c, extraByCattle.get(c.id) ?? [], periods),
    latestScan: scansByCattle.get(c.id)?.[0] ?? null,
    labels: labelsByCattle.get(c.id) ?? [],
  }));

  return { items, pens, extraByCattle, feedCostPeriods: periods, scansByCattle, labels };
}
