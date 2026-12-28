import { listInquiries } from "@/lib/inquiries/service";
import { listVouchers } from "@/lib/expenses/service";
import { listTrips } from "@/lib/trips/service";
import { pendingBookings, pendingHref } from "@/lib/trips/dashboard";
import { todayKst } from "@/lib/crawler/airseoul";
import { canActor, type Actor } from "@/lib/auth/roles";
import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { VIP_APPLICATION_COLLECTION } from "@/lib/members/vip-match";
import { ALERTS, type AlertItem, type AlertKey } from "./labels";

/**
 * 머리줄 알림 건수(읽기만). 모든 화면의 머리줄이 주기적으로 물어보므로 인스턴스 메모리에 잠깐(60초) 담아 둔다.
 * 건수와 눌렀을 때 열리는 목록이 어긋나지 않게, 예약은 목록과 같은 기간(예약일 기준 최근 1년)으로 센다.
 * VIP 사전신청은 눌러서 열리는 목록 화면과 같은 함수(`listItems`)에 같은 상태를 넣어 센다.
 * 그 기간과 주소는 첫 화면 ‘오늘의 할 일’과 함께 쓴다(`trips/dashboard.ts` 의 `pendingBookings` · `pendingHref`).
 */
const TTL_MS = 60_000;
type Counts = { at: number; n: Record<AlertKey, number | null>; href: Partial<Record<AlertKey, string>> };
const g = globalThis as unknown as { __aiglAlerts?: Counts };

async function count(): Promise<Counts> {
  const today = todayKst();
  const [inquiries, vip, trips, vouchers] = await Promise.all([
    listInquiries().catch((e) => { console.error("[alerts] 문의를 읽지 못했습니다", e); return null; }),
    listItems(collectionById(VIP_APPLICATION_COLLECTION)!, { status: "new" }).catch((e) => { console.error("[alerts] VIP 사전신청을 읽지 못했습니다", e); return null; }),
    listTrips().catch((e) => { console.error("[alerts] 예약을 읽지 못했습니다", e); return null; }),
    listVouchers().catch((e) => { console.error("[alerts] 결의서를 읽지 못했습니다", e); return null; }),
  ]);
  return {
    at: Date.now(),
    n: {
      inquiries: inquiries ? inquiries.filter((q) => q.status === "new").length : null,
      vip: vip ? vip.length : null,
      bookings: trips ? pendingBookings(trips, today).length : null,
      vouchers: vouchers ? vouchers.filter((v) => v.status === "submitted").length : null,
    },
    href: { bookings: pendingHref(today) },
  };
}

/** 담아 둔 건수를 버린다(건수가 한 번에 많이 바뀌는 일을 한 뒤 — 다음 읽기가 새로 센다). 다른 인스턴스가 담아 둔 값은 60초 안에 저절로 바뀐다 */
export const dropAlertCounts = () => { g.__aiglAlerts = undefined; };

/** 그 사람이 볼 알림만(결재는 결재할 수 있는 사람에게만 — 관리자와 관리자가 결재를 열어 준 계정) */
export async function headerAlerts(actor: Pick<Actor, "role" | "pending" | "grants"> | null | undefined): Promise<AlertItem[]> {
  if (!g.__aiglAlerts || Date.now() - g.__aiglAlerts.at > TTL_MS) g.__aiglAlerts = await count();
  const c = g.__aiglAlerts;
  return ALERTS.filter((a) => !a.perm || canActor(actor, a.perm)).map((a) => ({ key: a.key, n: c.n[a.key], href: c.href[a.key] ?? a.href }));
}
