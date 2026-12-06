import { fail, handle, json, decodeId } from "@/lib/api";
import { collectionById } from "@/lib/cms/schema";
import { createItem, listItems } from "@/lib/cms/service";
import { requireActor } from "@/lib/auth/access";
import { todayKst } from "@/lib/crawler/airseoul";
import { customerOnBookingSaved } from "@/lib/customers/analysis";

export const GET = handle(async (req: Request, ctx: RouteContext<"/api/cms/[collection]">) => {
  const c = collectionById(decodeId((await ctx.params).collection));
  if (!c) return fail("not_found", 404);
  const q = new URL(req.url).searchParams;
  return json({ items: await listItems(c, { search: q.get("q") ?? undefined, status: q.get("status") ?? undefined }) });
});
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/cms/[collection]">) => {
  const cid = decodeId((await ctx.params).collection), c = collectionById(cid);
  if (!c) return fail("not_found", 404);
  if (c.writePerm && !c.createOpen) await requireActor(c.writePerm); // 기준정보(부서·직원)는 관리자만 → 아니면 403. 거래처 등록은 담당자도 한다(수정·삭제는 관리자)
  try {
    const item = await createItem(cid, await req.json());
    // 예약확정으로 등록한 예약은 예약자를 고객 목록에 넣는다(실패해도 예약 등록은 성공)
    if (item && cid === "bookings") await customerOnBookingSaved(null, item, todayKst());
    return json(item, { status: 201 });
  } catch (e) { return fail((e as Error).message, 422); }
});
