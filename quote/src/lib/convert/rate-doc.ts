import { z } from "zod";
import type { GolfCourse, GolfRatePeriod, Hotel, VehicleRule, Weekday, WeekdayRates } from "@/types";
import { dayTypeOf, parseDate, weekdayOf, WEEKDAY_KO } from "@/lib/pricing/date";

/**
 * 요금표 변환기(2027-01-02 사용자 요청 “표 이미지나 엑셀 파일이 들어갔을 때 우리 테이블에 맞춘 변환기”) — 순수 함수만 둔다(화면 · 서버 공용).
 *
 * 받은 자료(일자별 요금표 엑셀 · 요금 확인서 이미지 · 패키지 요금표)는 모두 한 가지 **변환표**(`RateDoc`)로 바꾼 뒤 원가표(호텔 · 골프장 · 차량)에 넣는다.
 * - 엑셀(날짜 · 요일 · 금액 한 줄씩)은 `excel.ts` 가 규칙으로 바꾼다. 이미지 · 모르는 양식은 AI(`ai.ts` — 열쇠와 스위치가 있을 때만)나 사람이 변환표(JSON)로 적는다.
 * - 변환표를 원가표에 넣는 규칙은 `mergeHotel` · `mergeCourse` · `mergeVehicle` 한 곳이다: **받은 값만 고치고 나머지는 지금 기록 그대로 둔다**
 *   (이름 · 지역 · 코드 · 적지 않은 날의 일자별 요금 · 다른 기간 요금을 지우지 않는다).
 * - 값은 달력에 맞춰 고치지 않는다(파일이 원본). 틀려 보이는 날은 `oddDates` 로 알리기만 한다.
 */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "날짜는 YYYY-MM-DD 로 적습니다");
const amount = z.number().min(0).max(100_000_000);
const weekdayPart = z.object({ 0: amount, 1: amount, 2: amount, 3: amount, 4: amount, 5: amount, 6: amount }).partial();
const periodRow = z.object({ label: z.string().max(60).optional(), from: day, to: day, weekday: amount.nullable(), weekend: amount.nullable(), holiday: amount.nullable(), style: z.string().max(40).optional() });
const seasonRow = z.object({ label: z.string().max(60), from: day, to: day, rates: weekdayPart });
export const rateItemSchema = z.object({
  kind: z.enum(["hotel", "golf", "vehicle"]),
  /** 자료에 적힌 이름(넣을 기록을 찾는 데 쓴다) */
  name: z.string().trim().min(1).max(100),
  region: z.string().trim().max(40).optional(),
  /** 넣을 기록의 id 를 알면 적는다(없으면 화면에서 고른다) */
  targetId: z.string().max(200).optional(),
  /** 호텔 = 요일별 1인 1박(엔), 차량 = 출발 요일별 1인(원). 숫자 하나면 모든 요일 */
  weekdayRates: z.union([amount, weekdayPart]).optional(),
  /** 호텔 · 골프장의 일자별 요금(YYYY-MM-DD → 1인 금액) */
  dateRates: z.record(day, amount).optional(),
  /** 골프장의 기간 요금(평일 · 주말 · 연휴). style 이 있는 줄은 그 스타일을 고른 라운드에만 쓰인다 */
  periods: z.array(periodRow).max(200).optional(),
  /** 호텔의 시즌 요금 */
  seasons: z.array(seasonRow).max(100).optional(),
  /** 메모에 덧붙일 글(출처 · 조건 · 추가 요금처럼 요금 칸에 넣을 수 없는 내용) */
  memo: z.string().max(2000).optional(),
});
export const rateDocSchema = z.object({
  version: z.literal(1),
  title: z.string().max(200).optional(),
  /** 어디서 온 자료인가(파일 이름 · 문서 제목). 사람 이름 · 연락처는 적지 않는다 */
  source: z.string().max(200).optional(),
  items: z.array(rateItemSchema).min(1).max(60),
  notes: z.array(z.string().max(500)).max(40).optional(),
});
export type RateItem = z.infer<typeof rateItemSchema>;
export type RateDoc = z.infer<typeof rateDocSchema>;
export type RateKind = RateItem["kind"];
export const KIND_LABEL: Record<RateKind, string> = { hotel: "호텔", golf: "골프장", vehicle: "차량" };

const WEEKDAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];
const fullWeek = (v: RateItem["weekdayRates"], base?: WeekdayRates): WeekdayRates | null => {
  if (v == null) return null;
  const out = { ...(base ?? { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }) } as WeekdayRates;
  for (const w of WEEKDAYS) { const x = typeof v === "number" ? v : v[w]; if (x != null) out[w] = x; }
  return out;
};
const addMemo = (cur: string | undefined, add: string | undefined) => { const a = (add ?? "").trim(), c = (cur ?? "").trim(); return !a || c.includes(a) ? c : c ? `${c}\n${a}` : a; };
const samePeriodKey = (p: GolfRatePeriod) => `${p.style ?? ""}|${p.from}|${p.to}`;
const span = (p: { from: string; to: string }) => parseDate(p.to).getTime() - parseDate(p.from).getTime();

/** 변환표 한 줄을 호텔 기록에 넣는다(없으면 새 기록). 받은 칸만 고친다 */
export function mergeHotel(cur: Hotel | null, it: RateItem, fallbackRegion: string): Omit<Hotel, "id" | "updatedAt"> & { id?: string } {
  const week = fullWeek(it.weekdayRates, cur?.nightlyRates);
  const seasons = it.seasons?.length ? [...it.seasons, ...(cur?.seasons ?? []).filter((s) => !it.seasons!.some((n) => n.from === s.from && n.to === s.to))] : cur?.seasons;
  const dateRates = it.dateRates && Object.keys(it.dateRates).length ? { ...(cur?.dateRates ?? {}), ...it.dateRates } : cur?.dateRates;
  const memo = addMemo(cur?.memo, it.memo);
  return {
    ...(cur ?? {}), ...(cur ? { id: cur.id } : {}), name: cur?.name ?? it.name, region: cur?.region ?? it.region ?? fallbackRegion,
    nightlyRates: week ?? cur?.nightlyRates ?? { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
    ...(seasons?.length ? { seasons } : {}), ...(dateRates ? { dateRates } : {}), ...(memo ? { memo } : {}),
  };
}
/**
 * 골프장: 받은 기간 줄은 같은 (스타일 · 기간)의 줄을 바꾸고, 새 줄은 **앞에** 놓는다(요금은 앞에서부터 처음 맞는 기간을 쓴다 — 새로 받은 좁은 기간이 먼저 잡히게).
 * 받은 줄끼리는 기간이 짧은 것이 앞에 온다(특별 기간 → 시즌 → 연간).
 */
export function mergeCourse(cur: GolfCourse | null, it: RateItem, fallbackRegion: string): Omit<GolfCourse, "id" | "updatedAt"> & { id?: string } {
  const incoming = [...(it.periods ?? [])].sort((a, b) => span(a) - span(b)).map((p) => ({ ...p, ...(p.style ? {} : { style: undefined }) })) as GolfRatePeriod[];
  const keys = new Set(incoming.map(samePeriodKey));
  const periods = incoming.length ? [...incoming, ...(cur?.periods ?? []).filter((p) => !keys.has(samePeriodKey(p)))] : cur?.periods ?? [];
  const dateRates = it.dateRates && Object.keys(it.dateRates).length ? { ...(cur?.dateRates ?? {}), ...it.dateRates } : cur?.dateRates;
  const notes = addMemo(cur?.notes, it.memo);
  return {
    ...(cur ?? {}), ...(cur ? { id: cur.id } : {}), name: cur?.name ?? it.name, region: cur?.region ?? it.region ?? fallbackRegion, holes: cur?.holes ?? 18, playStyle: cur?.playStyle ?? "셀프플레이",
    periods: periods.map((p) => { const { style, ...rest } = p; return style ? { ...rest, style } : rest; }),
    ...(dateRates ? { dateRates } : {}), ...(notes ? { notes } : {}),
  };
}
export function mergeVehicle(cur: VehicleRule | null, it: RateItem, fallbackRegion: string): Omit<VehicleRule, "id" | "updatedAt"> & { id?: string } {
  const week = fullWeek(it.weekdayRates, cur?.feesByWeekday);
  const memo = addMemo(cur?.memo, it.memo);
  return { ...(cur ?? {}), ...(cur ? { id: cur.id } : {}), name: cur?.name ?? it.name, region: cur?.region ?? it.region ?? fallbackRegion, feesByWeekday: week ?? cur?.feesByWeekday ?? { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }, ...(memo ? { memo } : {}) };
}

export interface Candidate { id: string; name: string; region: string; code?: string }
/** 반영하기 전에 보여 주는 한 줄의 요약: 넣으면 무엇이 얼마나 바뀌는가. 금액 자체는 표본 몇 줄만 싣는다 */
export interface ItemPlan {
  index: number; kind: RateKind; name: string; region: string;
  /** 이름으로 찾은 기록(없으면 null — 화면에서 고르거나 새로 만든다) */
  match: Candidate | null;
  dates: { total: number; from: string; to: string; added: number; changed: number; same: number } | null;
  periods: { total: number; added: number; replaced: number; styles: string[] } | null;
  seasons: number;
  weekday: { text: string; changed: boolean } | null;
  memo: string;
  warnings: string[];
  sample: { date: string; weekday: string; value: number; before: number | null }[];
}
const money = (n: number) => n.toLocaleString("ko-KR");
const weekText = (w: WeekdayRates) => { const vals = WEEKDAYS.map((d) => w[d]); return new Set(vals).size === 1 ? `모든 요일 ${money(vals[0])}` : WEEKDAYS.map((d) => `${WEEKDAY_KO[d]} ${money(w[d])}`).join(" · "); };

/**
 * 일자별 요금에서 **틀려 보이는 날**: 같은 달 · 같은 요일 종류(평일 / 주말 · 공휴일)의 가장 흔한 금액과 다른 날.
 * 고치지 않고 알리기만 한다(연휴 특별 요금처럼 맞는 값일 수 있다). 값이 한 가지뿐인 표(날마다 다른 호텔 캘린더 포함)는 보지 않는다.
 */
export function oddDates(rates: Record<string, number>, holidays: Set<string>, limit = 12): string[] {
  const dates = Object.keys(rates).sort();
  if (new Set(Object.values(rates)).size > Math.max(8, dates.length / 6)) return []; // 날마다 값이 다른 캘린더는 ‘흔한 값’이 뜻이 없다
  const groups = new Map<string, Map<number, number>>();
  const key = (d: string) => `${d.slice(0, 7)}|${dayTypeOf(d, holidays) === "weekday" ? "wd" : "we"}`;
  for (const d of dates) { const m = groups.get(key(d)) ?? new Map<number, number>(); m.set(rates[d], (m.get(rates[d]) ?? 0) + 1); groups.set(key(d), m); }
  const modeOf = (m: Map<number, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  const out: string[] = [];
  for (const d of dates) {
    const m = groups.get(key(d))!, [top, n] = modeOf(m);
    if (rates[d] === top || n < 2) continue;
    const type = dayTypeOf(d, holidays);
    out.push(`${d}(${WEEKDAY_KO[weekdayOf(d)]}${type === "holiday" ? " · 공휴일" : ""}) ${money(rates[d])} — 그 달 ${type === "weekday" ? "평일" : "주말 · 공휴일"}은 보통 ${money(top)}`);
  }
  return out.length > limit ? [...out.slice(0, limit), `… 외 ${out.length - limit}일`] : out;
}

type AnyRecord = Hotel | GolfCourse | VehicleRule;
/** 변환표 한 줄을 그 기록에 넣었을 때의 요약(저장하지 않는다) */
export function planItem(it: RateItem, index: number, target: AnyRecord | null, match: Candidate | null, holidays: Set<string>): ItemPlan {
  const warnings: string[] = [];
  const curDates = (target && "dateRates" in target ? target.dateRates : undefined) ?? {};
  const inDates = it.kind === "vehicle" ? {} : it.dateRates ?? {};
  const dkeys = Object.keys(inDates).sort();
  let added = 0, changed = 0, same = 0;
  for (const d of dkeys) { const b = curDates[d]; if (b == null) added++; else if (b === inDates[d]) same++; else changed++; }
  const sample = dkeys.filter((d) => curDates[d] !== inDates[d]).slice(0, 6).map((d) => ({ date: d, weekday: WEEKDAY_KO[weekdayOf(d)], value: inDates[d], before: curDates[d] ?? null }));
  if (dkeys.length) warnings.push(...oddDates(inDates, holidays).map((x) => `틀려 보이는 날(그대로 넣습니다): ${x}`));
  if (dkeys.some((d) => inDates[d] === 0)) warnings.push("0원으로 적힌 날이 있습니다 — 그날은 요금이 0으로 계산됩니다");

  let periods: ItemPlan["periods"] = null;
  if (it.kind === "golf" && it.periods?.length) {
    const have = new Set(((target as GolfCourse | null)?.periods ?? []).map(samePeriodKey));
    const replaced = it.periods.filter((p) => have.has(samePeriodKey(p as GolfRatePeriod))).length;
    periods = { total: it.periods.length, added: it.periods.length - replaced, replaced, styles: [...new Set(it.periods.map((p) => p.style).filter((s): s is string => !!s))] };
    for (const p of it.periods) if (p.from > p.to) warnings.push(`기간의 시작이 끝보다 늦습니다: ${p.label ?? ""} ${p.from}~${p.to}`);
  }
  if (it.kind !== "golf" && it.periods?.length) warnings.push("기간 요금(평일 · 주말 · 연휴)은 골프장에만 넣습니다 — 이 줄의 기간 요금은 넣지 않습니다");
  if (it.kind !== "hotel" && it.seasons?.length) warnings.push("시즌 요금은 호텔에만 넣습니다 — 이 줄의 시즌 요금은 넣지 않습니다");
  if (it.kind === "vehicle" && it.dateRates && Object.keys(it.dateRates).length) warnings.push("차량은 출발 요일별 금액만 넣습니다 — 일자별 요금은 넣지 않습니다");

  let weekday: ItemPlan["weekday"] = null;
  if (it.kind !== "golf" && it.weekdayRates != null) {
    const base = target ? ("nightlyRates" in target ? target.nightlyRates : "feesByWeekday" in target ? target.feesByWeekday : undefined) : undefined;
    const next = fullWeek(it.weekdayRates, base)!;
    weekday = { text: `${weekText(next)}${it.kind === "vehicle" ? "원" : "엔"}`, changed: !base || WEEKDAYS.some((d) => base[d] !== next[d]) };
  }
  if (it.kind === "golf" && it.weekdayRates != null) warnings.push("골프장은 요일 단가가 없습니다 — 기간 요금이나 일자별 요금으로 적어 주세요");
  if (!dkeys.length && !periods && !weekday && !(it.kind === "hotel" && it.seasons?.length) && !it.memo) warnings.push("넣을 요금이 없습니다");
  return {
    index, kind: it.kind, name: it.name, region: it.region ?? "", match,
    dates: dkeys.length ? { total: dkeys.length, from: dkeys[0], to: dkeys[dkeys.length - 1], added, changed, same } : null,
    periods, seasons: it.kind === "hotel" ? it.seasons?.length ?? 0 : 0, weekday, memo: it.memo ?? "", warnings, sample,
  };
}

/** 화면에서 고른 반영 대상: 기록 id 들(한 표를 여러 기록에 넣을 수 있다) 또는 새로 만들기 */
export const applyChoiceSchema = z.object({ index: z.number().int().min(0).max(59), kind: z.enum(["hotel", "golf", "vehicle"]), targets: z.array(z.string().min(1).max(200)).max(10), create: z.boolean().optional(), region: z.string().trim().max(40).optional() });
export const applyBodySchema = z.object({ doc: rateDocSchema, choices: z.array(applyChoiceSchema).min(1).max(60) });
export type ApplyChoice = z.infer<typeof applyChoiceSchema>;
