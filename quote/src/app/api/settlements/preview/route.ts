import { fail, json } from "@/lib/api";
import { previewCost } from "@/lib/settlements/service";
import { guard } from "../guard";

/** 정산을 만들기 전에 보는 값: ?productId=&date=YYYY-MM-DD&people= → 1인 판매가·원가 합계 */
export const GET = guard(async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const productId = q.get("productId") ?? "", date = q.get("date") ?? "", people = Math.max(1, Number(q.get("people")) || 1);
  if (!productId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("productId 와 date(YYYY-MM-DD)가 필요합니다", 400);
  const p = await previewCost(productId, date, people);
  return p ? json(p) : fail("not_found", 404);
});
