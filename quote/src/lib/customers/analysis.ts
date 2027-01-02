import { collectionById, type CollectionDef } from "@/lib/cms/schema";
import { cmsStore, listItems, nextId, nowLocal, type CmsItem } from "@/lib/cms/service";
import { listTrips, type Trip } from "@/lib/trips/service";

/**
 * 고객 분석: 예약·정산(행사)을 고객별로 묶는다. 같은 고객은 연락처(숫자만)로, 연락처가 없으면 이름으로 본다.
 * 취소한 예약은 여행 횟수·금액에서 빼고 취소 횟수로만 센다. 나이·성별은 고객 목록(cms-customers)에 적힌 값을 쓴다.
 */
export interface CustomerStat {
  key: string; name: string; phone: string; customerId?: string; grade: string; birthDate: string; age: number | null; gender: string;
  trips: number; cancels: number; people: number; sale: number; paid: number; firstDepart: string; lastDepart: string; lastProduct: string; regions: string[]; upcoming: number; history: Trip[];
}
const s = (v: unknown) => (v == null ? "" : String(v).trim());
export const phoneKey = (v: unknown) => s(v).replace(/\D/g, "");
const keyOf = (name: string, phone: string) => phoneKey(phone) || `name:${name.replace(/\s/g, "")}`;
const ageOf = (birth: string, today: string) => { if (!/^\d{4}-\d{2}-\d{2}/.test(birth)) return null; const a = Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - (today.slice(5, 10) < birth.slice(5, 10) ? 1 : 0); return a >= 0 && a < 120 ? a : null; };

export const COUNT_BUCKETS = ["1회", "2회", "3~4회", "5회 이상"] as const;
export const countBucket = (n: number) => (n <= 1 ? "1회" : n === 2 ? "2회" : n <= 4 ? "3~4회" : "5회 이상");
export const AGE_BANDS = ["20대 이하", "30대", "40대", "50대", "60대", "70대 이상", "미입력"] as const;
export const ageBand = (age: number | null) => (age == null ? "미입력" : age < 30 ? "20대 이하" : age < 40 ? "30대" : age < 50 ? "40대" : age < 60 ? "50대" : age < 70 ? "60대" : "70대 이상");
export const GENDER_LABEL: Record<string, string> = { M: "남", F: "여" };

/** 고객 분석. 여기서 나온 값을 고객 목록에 저장할 때는 `strict` — 예약 · 정산 · 고객 목록 가운데 하나라도 읽지 못하면 던진다(실적을 줄여 적거나 있는 고객을 또 만들지 않게) */
export async function customerStats(today: string, opts: { strict?: boolean } = {}): Promise<{ stats: CustomerStat[]; trips: Trip[]; customers: CmsItem[] }> {
  const c = collectionById("customers")!;
  const [trips, customers] = await Promise.all([listTrips(opts), opts.strict ? listItems(c) : listItems(c).catch(() => [] as CmsItem[])]);
  const byKey = new Map(customers.map((x) => [keyOf(s(x.name), s(x.phone)), x]));
  const m = new Map<string, CustomerStat>();
  for (const t of trips) {
    if (!t.customerName && !t.phone) continue;
    const key = keyOf(t.customerName, t.phone), reg = byKey.get(key);
    const birth = s(reg?.birth_date);
    const g = m.get(key) ?? { key, name: t.customerName || s(reg?.name), phone: t.phone, customerId: reg?.id, grade: s(reg?.grade), birthDate: birth, age: ageOf(birth, today), gender: s(reg?.gender).toUpperCase(), trips: 0, cancels: 0, people: 0, sale: 0, paid: 0, firstDepart: "", lastDepart: "", lastProduct: "", regions: [], upcoming: 0, history: [] };
    g.history.push(t);
    if (t.status === "cancelled") g.cancels++;
    else {
      g.trips++; g.people += t.people; g.sale += t.saleAmount; g.paid += t.paidAmount;
      if (t.region && !g.regions.includes(t.region)) g.regions.push(t.region);
      if (t.departDate) { if (!g.firstDepart || t.departDate < g.firstDepart) g.firstDepart = t.departDate; if (t.departDate >= g.lastDepart) { g.lastDepart = t.departDate; g.lastProduct = t.productName; } if (t.departDate >= today) g.upcoming++; }
    }
    m.set(key, g);
  }
  return { stats: [...m.values()].sort((a, b) => b.trips - a.trips || b.sale - a.sale || a.name.localeCompare(b.name, "ko")), trips, customers };
}

/** 고객 목록의 실적 칸: 예약 수 · 취소 수 · 누적 결제 · 최근 예약(예약에서 계산한 값) */
const perfOf = (g: CustomerStat) => ({
  booking_count: g.trips, cancel_count: g.cancels, total_amount: g.paid, avg_amount: g.trips ? Math.round(g.paid / g.trips) : 0, last_booking_date: g.lastDepart, last_product: g.lastProduct,
  recent_bookings: g.history.slice().sort((a, b) => b.departDate.localeCompare(a.departDate)).slice(0, 5).map((t) => ({ code: t.code, date: t.departDate, product: t.productName, people: t.people, amount: t.saleAmount, status: t.status })),
});
type Perf = ReturnType<typeof perfOf>;
const PERF_KEYS = ["booking_count", "cancel_count", "total_amount", "last_booking_date", "last_product"] as const;
const RECENT_KEYS = ["code", "date", "product", "people", "amount", "status"] as const;
/** 최근 예약 목록을 견줄 글로 바꾼다(줄 순서 · 번호 · 출발일 · 상품 · 인원 · 금액 · 상태) */
const recentKey = (v: unknown) => JSON.stringify((Array.isArray(v) ? v : []).map((x) => RECENT_KEYS.map((k) => String((x as Record<string, unknown> | null)?.[k] ?? ""))));
/** 저장된 실적이 지금 계산한 값과 같은가. 숫자 칸뿐 아니라 최근 예약의 상태 · 인원 · 금액까지 본다(같으면 다시 쓰지 않는다) */
const samePerf = (cur: CmsItem, perf: Perf) => PERF_KEYS.every((k) => String(cur[k] ?? "") === String(perf[k] ?? "")) && recentKey(cur.recent_bookings) === recentKey(perf.recent_bookings);
/** 같은 사람 찾기: 연락처(숫자만). 같은 번호가 여럿이면 목록의 마지막 고객 */
const byPhoneOf = (customers: CmsItem[]) => new Map(customers.filter((x) => phoneKey(x.phone)).map((x) => [phoneKey(x.phone), x]));

/**
 * 예약자 한 명을 고객 목록의 한 줄로: 없던 고객이면 새 줄, 있던 고객이면 실적 칸만 바꾼 줄, 바뀐 것이 없으면 null.
 * 있던 고객의 이름·등급·메모·수신 동의는 건드리지 않는다. ‘예약에서 고객 불러오기’와 예약 확정 때의 자동 등록이 함께 쓴다.
 */
function customerChange(c: CollectionDef, g: CustomerStat, cur: CmsItem | undefined, newId: () => string, today: string): { item: CmsItem; kind: "created" | "updated" } | null {
  const perf = perfOf(g);
  if (cur) return samePerf(cur, perf) ? null : { item: { ...cur, ...perf, updated_at: nowLocal() }, kind: "updated" };
  return { item: { ...(c.defaults ?? {}), id: newId(), name: g.name, phone: g.phone, region: "", joined_at: g.history.map((t) => t.bookedAt).filter(Boolean).sort()[0] ?? today, preferred_destinations: g.regions, segment: g.trips >= 2 ? "loyal" : "new", ...perf, created_at: nowLocal(), updated_at: nowLocal() }, kind: "created" };
}

/**
 * 예약에서 고객 불러오기: 연락처가 있는 예약자를 고객 목록에 넣거나(없던 고객), 예약 수·누적 결제·최근 예약을 갱신한다(있던 고객).
 * 고객이 직접 고친 이름·등급·메모·수신 동의는 건드리지 않는다. 연락처가 없는 예약자는 같은 사람인지 알 수 없어 건너뛴다.
 */
export async function syncCustomersFromTrips(today: string) {
  const c = collectionById("customers")!;
  const { stats, customers } = await customerStats(today, { strict: true });
  const byPhone = byPhoneOf(customers);
  let seq = Number(await nextId(c)), created = 0, updated = 0, skipped = 0;
  const changed: CmsItem[] = [];
  for (const g of stats) {
    const pk = phoneKey(g.phone);
    if (!pk) { skipped++; continue; }
    const ch = customerChange(c, g, byPhone.get(pk), () => String(seq++), today);
    if (!ch) continue;
    changed.push(ch.item);
    if (ch.kind === "created") created++; else updated++;
  }
  if (changed.length) await cmsStore(c).upsertMany(changed);
  return { created, updated, skipped };
}

export type CustomerSyncResult = "created" | "updated" | "same" | "skipped";
/** 한 명씩 차례로 처리한다(같은 서버에서 두 예약이 동시에 확정돼도 새 고객 번호가 겹치지 않게) */
let queue: Promise<unknown> = Promise.resolve();
/**
 * 예약자 한 명(연락처 기준)만 고객 목록에 넣거나 갱신한다. 규칙과 채우는 값은 ‘예약에서 고객 불러오기’와 같다.
 * - 연락처가 없거나 그 연락처의 예약이 없으면 건너뛴다(skipped). 값이 같으면 쓰지 않는다(same).
 * - create: false 면 이미 있는 고객만 갱신하고 새로 만들지 않는다.
 * - 고객 목록 · 예약 · 정산을 읽지 못하면 던진다(실적을 줄여 적거나, 없는 고객으로 잘못 보고 같은 사람을 또 만들지 않게).
 */
export function syncCustomerByPhone(phone: unknown, today: string, opts: { create?: boolean } = {}): Promise<CustomerSyncResult> {
  const run = async (): Promise<CustomerSyncResult> => {
    const pk = phoneKey(phone);
    if (!pk) return "skipped";
    const c = collectionById("customers")!;
    const g = (await customerStats(today, { strict: true })).stats.find((x) => x.key === pk);
    if (!g) return "skipped";
    const cur = byPhoneOf(await listItems(c)).get(pk);
    if (!cur && opts.create === false) return "skipped";
    const id = cur ? "" : await nextId(c);
    const ch = customerChange(c, g, cur, () => id, today);
    if (!ch) return "same";
    await cmsStore(c).upsert(ch.item);
    return ch.kind;
  };
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}

const statusOf = (b: CmsItem | null | undefined) => s(b?.status);
/**
 * 예약을 저장한 뒤에 부른다(예약 등록 · 수정 API). 예약확정으로 저장된 예약의 예약자를 고객 목록에 넣거나 갱신한다.
 * - 이미 확정인 예약을 다시 저장해도 부르지만, 값이 같으면 고객을 다시 쓰지 않는다.
 * - 확정이던 예약이 취소 등 다른 상태로 바뀌면 이미 있는 고객의 숫자만 맞춘다(새로 만들지 않는다). 확정된 예약의 연락처가 바뀌면 예전 연락처의 고객도 같은 식으로 맞춘다.
 * - 실패해도 예약 저장은 그대로 성공이다. 서버 로그에는 예약번호와 오류만 남긴다(이름 · 연락처는 적지 않는다).
 */
export async function customerOnBookingSaved(before: CmsItem | null, after: CmsItem, today: string): Promise<CustomerSyncResult | null> {
  const now = statusOf(after) === "confirmed", was = statusOf(before) === "confirmed";
  if (!now && !was) return null;
  try {
    const moved = was && phoneKey(before?.customer_phone) && phoneKey(before?.customer_phone) !== phoneKey(after.customer_phone);
    if (moved) await syncCustomerByPhone(before?.customer_phone, today, { create: false });
    return await syncCustomerByPhone(after.customer_phone, today, { create: now });
  } catch (e) {
    console.error("[customers] 예약 확정 뒤 고객 목록에 넣지 못했습니다", after.id, e instanceof Error ? e.message : "");
    return null;
  }
}
