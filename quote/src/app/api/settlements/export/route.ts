import { buildSettlementWorkbook } from "@/lib/settlements/excel";
import { listSettlements } from "@/lib/settlements/service";
import { todayKst } from "@/lib/crawler/airseoul";
import { guard } from "../guard";

/** 정산 전체를 엑셀로: 정산 현황 · 지급 내역 · 월별 수익. ?month=YYYY-MM 이면 그 출발 달만 */
export const GET = guard(async (req: Request) => {
  const month = new URL(req.url).searchParams.get("month") ?? "";
  const list = (await listSettlements()).filter((s) => !month || s.departDate.startsWith(month));
  const name = `${todayKst().slice(2).replace(/-/g, "")} 정산 현황${month ? ` ${month}` : ""}.xlsx`;
  return new Response(new Uint8Array(await buildSettlementWorkbook(list)), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "Cache-Control": "no-store" } });
});
