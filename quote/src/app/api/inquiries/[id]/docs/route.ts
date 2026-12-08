import { decodeId, fail } from "@/lib/api";
import { sessionActor } from "@/lib/auth/access";
import { todayKst } from "@/lib/crawler/airseoul";
import { FLOW_DOCS } from "@/lib/inquiries/flow";
import { withFlow } from "@/lib/inquiries/flow-api";
import { flowDocData } from "@/lib/inquiries/flow-docs";
import { buildFlowWorkbook, flowDocFileName } from "@/lib/inquiries/flow-excel";
import { arrangePassports } from "@/lib/inquiries/passports";
import { oneOf } from "@/lib/period";

/** 문의 진행 문서의 엑셀: `?doc=quote|booking|confirm|itinerary|pack`. 확정서 · 일정표는 출발 확정 전이면 제목에 ‘미리 보기 · 미확정’이 붙는다. 수배서(booking)에만 여권번호 · 만료일이 실린다 */
export const GET = withFlow(async (req: Request, ctx: RouteContext<"/api/inquiries/[id]/docs">) => {
  const kind = oneOf(new URL(req.url).searchParams.get("doc"), FLOW_DOCS, "quote");
  const d = await flowDocData(decodeId((await ctx.params).id), todayKst());
  if (!d) return fail("not_found", 404);
  // 수배서에는 일행의 여권번호 · 만료일을 싣는다(로그인한 세션에만 · 실을 때마다 이력에 남는다 — 연동 키 요청과 읽지 못한 때는 빈칸)
  if (kind === "booking") d.passports = await arrangePassports(d.inquiry.id, await sessionActor(), "excel").catch((e) => { console.error("[inquiry-docs] 수배서의 여권 정보를 읽지 못했습니다", d.inquiry.id, String((e as Error)?.message ?? e).slice(0, 120)); return undefined; });
  return new Response(new Uint8Array(await buildFlowWorkbook(d, kind)), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(flowDocFileName(d, kind))}`, "Cache-Control": "private, no-store" } });
});
