import { fail, handle, json, decodeId } from "@/lib/api";
import { collectionById } from "@/lib/cms/schema";
import { getItem, removeItem, updateItem } from "@/lib/cms/service";
import { requireActor } from "@/lib/auth/access";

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
  await guardWrite(decodeId(p.collection));
  try { const item = await updateItem(decodeId(p.collection), decodeId(p.id), await req.json()); return item ? json(item) : fail("not_found", 404); }
  catch (e) { return fail((e as Error).message, 422); }
});
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/cms/[collection]/[id]">) => {
  const p = await ctx.params;
  await guardWrite(decodeId(p.collection));
  return (await removeItem(decodeId(p.collection), decodeId(p.id))) ? json({ ok: true }) : fail("not_found", 404);
});
