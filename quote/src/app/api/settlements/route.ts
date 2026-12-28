import { json, parseBody } from "@/lib/api";
import { createSettlement, listSettlements, syncPaidBookings } from "@/lib/settlements/service";
import { totalsOf } from "@/lib/settlements/calc";
import { settlementCreateSchema } from "@/lib/schemas";
import { guard } from "./guard";

/** 정산 목록(출발일 최근순, 합계 포함). 읽기 전에 결제된 고객 사이트 예약을 정산으로 만든다 */
export const GET = guard(async () => {
  const sync = await syncPaidBookings();
  const items = (await listSettlements()).map((s) => ({ ...s, totals: totalsOf(s) }));
  return json({ items, synced: sync.created });
});
/** 정산 등록. productId 를 주면 그 여행상품의 출발일 원가를 항목으로 가져온다 */
export const POST = guard(async (req: Request) => {
  const r = await parseBody(req, settlementCreateSchema);
  if ("error" in r) return r.error;
  return json(await createSettlement(r.data), { status: 201 });
});
