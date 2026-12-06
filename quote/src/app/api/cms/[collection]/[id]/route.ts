import { fail, handle, json, decodeId } from "@/lib/api";
import { collectionById } from "@/lib/cms/schema";
import { getItem, removeItem, updateItem } from "@/lib/cms/service";
import { requireActor } from "@/lib/auth/access";
import { todayKst } from "@/lib/crawler/airseoul";
import { customerOnBookingSaved } from "@/lib/customers/analysis";

/** 수정·삭제에 권한이 걸린 컬렉션(기준정보)은 역할을 본다 → 아니면 403. 거래처는 등록만 누구나 하고(`createOpen`) 수정·삭제는 여기서 막는다 */
const guardWrite = async (cid: string) => { const perm = collectionById(cid)?.writePerm; if (perm) await requireActor(perm); };

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/cms/[collection]/[id]">) => {
  const p = await ctx.params; const c = collectionById(decodeId(p.collection));
  if (!c) return fail("not_found", 404);
  const item = await getItem(c, decodeId(p.id));
  return item ? json(item) : fail("not_found", 404);
});
export const PUT = handle(async (req: Request, ctx: RouteContext<"/api/cms/[collection]/[id]">) => {
  const p = await ctx.params;
  const cid = decodeId(p.collection), id = decodeId(p.id);
  await guardWrite(cid);
  try {
    // 예약은 저장 전 상태를 봐 둔다: 예약확정으로 저장되면(또는 확정이던 예약이 바뀌면) 예약자를 고객 목록에 넣거나 갱신한다(실패해도 예약 저장은 성공)
    const c = cid === "bookings" ? collectionById(cid) : undefined;
    const before = c ? await getItem(c, id).catch(() => null) : null;
    const item = await updateItem(cid, id, await req.json());
    if (item && c) await customerOnBookingSaved(before, item, todayKst());
    return item ? json(item) : fail("not_found", 404);
  } catch (e) { return fail((e as Error).message, 422); }
});
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/cms/[collection]/[id]">) => {
  const p = await ctx.params;
  await guardWrite(decodeId(p.collection));
  return (await removeItem(decodeId(p.collection), decodeId(p.id))) ? json({ ok: true }) : fail("not_found", 404);
});
