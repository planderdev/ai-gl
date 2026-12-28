import { handle, json } from "@/lib/api";
import { headerAlerts } from "@/lib/alerts/service";
import { currentActor } from "@/lib/auth/access";

export const dynamic = "force-dynamic";

/** 머리줄 알림 건수: 새 문의 · 신규 VIP 사전신청 · 결제를 기다리는 예약 · (결재할 수 있는 사람에게) 결재를 기다리는 결의서 */
export const GET = handle(async () => {
  const actor = await currentActor();
  return json({ items: await headerAlerts(actor) }, { headers: { "Cache-Control": "no-store" } });
});
