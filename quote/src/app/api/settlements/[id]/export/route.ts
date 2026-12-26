import { decodeId, fail } from "@/lib/api";
import { buildStatementWorkbook } from "@/lib/settlements/excel";
import { getSettlement } from "@/lib/settlements/service";
import { currentActor } from "@/lib/auth/access";
import { canActor } from "@/lib/auth/roles";
import { guard } from "../../guard";

/** 정산서(한 건) 엑셀. 총경비 · 수익은 수익을 볼 수 있는 역할(`profit.view`)에게만 싣는다 */
export const GET = guard(async (_req: Request, ctx: RouteContext<"/api/settlements/[id]/export">) => {
  const s = await getSettlement(decodeId((await ctx.params).id));
  if (!s) return fail("not_found", 404);
  const name = `정산서 ${s.code} ${s.productName}.xlsx`.replace(/[\\/:*?"<>|]/g, " ");
  return new Response(new Uint8Array(await buildStatementWorkbook(s, { profit: canActor(await currentActor(), "profit.view") })), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "Cache-Control": "no-store" } });
});
