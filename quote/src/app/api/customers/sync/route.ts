import { handle, json } from "@/lib/api";
import { syncCustomersFromTrips } from "@/lib/customers/analysis";
import { todayKst } from "@/lib/crawler/airseoul";

/** 예약·정산의 예약자를 고객 목록에 넣고 예약 수·누적 결제를 갱신한다 */
export const POST = handle(async () => json(await syncCustomersFromTrips(todayKst())));
