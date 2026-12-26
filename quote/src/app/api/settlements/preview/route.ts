import { fail, json } from "@/lib/api";
import { previewCost } from "@/lib/settlements/service";
import { currentActor } from "@/lib/auth/access";
import { canActor } from "@/lib/auth/roles";
import { guard } from "../guard";

/** 정산을 만들기 전에 보는 값: ?productId=&date=YYYY-MM-DD&people= → 1인 판매가·원가 합계. 원가 합계는 수익을 볼 수 있는 역할(`profit.view`)에게만 내려 준다 */
export const GET = guard(async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const productId = q.get("productId") ?? "", date = q.get("date") ?? "", people = Math.max(1, Number(q.get("people")) || 1);
  if (!productId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("productId 와 date(YYYY-MM-DD)가 필요합니다", 400);
  const p = await previewCost(productId, date, people);
  if (!p) return fail("not_found", 404);
  if (canActor(await currentActor(), "profit.view")) return json(p);
  const { cost: _cost, costPerPerson: _per, ...open } = p; void _cost; void _per;
  return json(open);
});
