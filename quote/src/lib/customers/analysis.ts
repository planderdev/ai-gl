import { collectionById } from "@/lib/cms/schema";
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

export async function customerStats(today: string): Promise<{ stats: CustomerStat[]; trips: Trip[]; customers: CmsItem[] }> {
  const c = collectionById("customers")!;
  const [trips, customers] = await Promise.all([listTrips(), listItems(c).catch(() => [] as CmsItem[])]);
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

/**
 * 예약에서 고객 불러오기: 연락처가 있는 예약자를 고객 목록에 넣거나(없던 고객), 예약 수·누적 결제·최근 예약을 갱신한다(있던 고객).
 * 고객이 직접 고친 이름·등급·메모·수신 동의는 건드리지 않는다. 연락처가 없는 예약자는 같은 사람인지 알 수 없어 건너뛴다.
 */
export async function syncCustomersFromTrips(today: string) {
  const c = collectionById("customers")!;
  const { stats, customers } = await customerStats(today);
  const byPhone = new Map(customers.filter((x) => phoneKey(x.phone)).map((x) => [phoneKey(x.phone), x]));
  let seq = Number(await nextId(c)), created = 0, updated = 0, skipped = 0;
  const changed: CmsItem[] = [];
  for (const g of stats) {
    const pk = phoneKey(g.phone);
    if (!pk) { skipped++; continue; }
    const perf = {
      booking_count: g.trips, cancel_count: g.cancels, total_amount: g.paid, avg_amount: g.trips ? Math.round(g.paid / g.trips) : 0, last_booking_date: g.lastDepart, last_product: g.lastProduct,
      recent_bookings: g.history.slice().sort((a, b) => b.departDate.localeCompare(a.departDate)).slice(0, 5).map((t) => ({ code: t.code, date: t.departDate, product: t.productName, people: t.people, amount: t.saleAmount, status: t.status })),
    };
    const cur = byPhone.get(pk);
    if (cur) {
      if (["booking_count", "cancel_count", "total_amount", "last_booking_date", "last_product"].every((k) => String(cur[k] ?? "") === String(perf[k as keyof typeof perf] ?? ""))) continue;
      changed.push({ ...cur, ...perf, updated_at: nowLocal() }); updated++;
    } else {
      changed.push({ ...(c.defaults ?? {}), id: String(seq++), name: g.name, phone: g.phone, region: "", joined_at: g.history.map((t) => t.bookedAt).filter(Boolean).sort()[0] ?? today, preferred_destinations: g.regions, segment: g.trips >= 2 ? "loyal" : "new", ...perf, created_at: nowLocal(), updated_at: nowLocal() });
      created++;
    }
  }
  if (changed.length) await cmsStore(c).upsertMany(changed);
  return { created, updated, skipped };
}
