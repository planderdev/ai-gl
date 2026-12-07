import { decodeId, fail } from "@/lib/api";
import { todayKst } from "@/lib/crawler/airseoul";
import { FLOW_DOCS } from "@/lib/inquiries/flow";
import { withFlow } from "@/lib/inquiries/flow-api";
import { flowDocData } from "@/lib/inquiries/flow-docs";
import { buildFlowWorkbook, flowDocFileName } from "@/lib/inquiries/flow-excel";
import { oneOf } from "@/lib/period";

/** 문의 진행 문서의 엑셀: `?doc=quote|booking|confirm|itinerary|pack`. 확정서 · 일정표는 출발 확정 전이면 제목에 ‘미리 보기 · 미확정’이 붙는다 */
export const GET = withFlow(async (req: Request, ctx: RouteContext<"/api/inquiries/[id]/docs">) => {
  const kind = oneOf(new URL(req.url).searchParams.get("doc"), FLOW_DOCS, "quote");
  const d = await flowDocData(decodeId((await ctx.params).id), todayKst());
  if (!d) return fail("not_found", 404);
  return new Response(new Uint8Array(await buildFlowWorkbook(d, kind)), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(flowDocFileName(d, kind))}`, "Cache-Control": "no-store" } });
});
