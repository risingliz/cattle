// 현황판(/tv) 전용 날짜 계산. 서버(Vercel)는 UTC로 돌기 때문에 "오늘"은 한국 시간으로 따로 구한다.

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/**
 * 횡성축협 송아지 경매는 매달 2·12·22일에 열린다 (2026-11-02, 11-22, 12-02, 12-12 실적 기준).
 * 휴일 등으로 일정이 바뀌면 이 규칙이 틀릴 수 있다.
 */
export const CALF_AUCTION_DAYS = [2, 12, 22] as const;

export interface KstDate {
  year: number;
  month: number; // 1~12
  day: number;
}

/** 이 시각(한국 시간) 이후에는 그날 경매가 끝난 것으로 보고 다음 경매를 보여준다 */
const AUCTION_OVER_HOUR = 14;

export function kstHour(now: Date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", hourCycle: "h23" }).format(now)
  );
}

export function kstToday(now: Date = new Date()): KstDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** 날짜 계산용으로 그 날 정오(UTC)를 쓴다. 시간대 때문에 하루가 밀리는 일을 막는다. */
export function kstToDate(d: KstDate): Date {
  return new Date(Date.UTC(d.year, d.month - 1, d.day, 12));
}

export function daysBetween(from: KstDate, to: KstDate): number {
  return Math.round((kstToDate(to).getTime() - kstToDate(from).getTime()) / 86_400_000);
}

/** "12월 12일 토요일" */
export function formatKstLong(d: KstDate): string {
  return `${d.month}월 ${d.day}일 ${WEEKDAYS[kstToDate(d).getUTCDay()]}요일`;
}

/** "12/22 (월)" */
export function formatKstShort(d: KstDate): string {
  return `${d.month}/${d.day} (${WEEKDAYS[kstToDate(d).getUTCDay()]})`;
}

/** 다음 송아지 경매일. 오늘이 경매일이면 오후 2시 전까지는 오늘을 돌려준다. */
export function nextCalfAuction(today: KstDate, hour: number): KstDate {
  const includeToday = hour < AUCTION_OVER_HOUR;
  const day = CALF_AUCTION_DAYS.find((d) => (includeToday ? d >= today.day : d > today.day));
  if (day != null) return { ...today, day };
  const nextMonth = today.month === 12 ? 1 : today.month + 1;
  return {
    year: today.month === 12 ? today.year + 1 : today.year,
    month: nextMonth,
    day: CALF_AUCTION_DAYS[0],
  };
}

/** ISO 날짜("2026-11-24")를 "11/24"로. */
export function shortMonthDay(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}`;
}
