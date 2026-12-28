import { fail, json } from "@/lib/api";
import { withFlow } from "@/lib/inquiries/flow-api";
import { productDraft } from "@/lib/inquiries/flow-service";
import { isDay, str } from "@/lib/period";

/** 여행상품 불러오기: 여행상품 + 출발일 + 인원 → 견적에 채울 값(저장하지 않는다). 원가 · 운임은 내보내지 않는다 */
export const GET = withFlow(async (req: Request) => {
  const sp = new URL(req.url).searchParams;
  const productId = str(sp.get("productId")), date = str(sp.get("date")), people = Math.max(0, Math.min(999, Math.floor(Number(sp.get("people")) || 0)));
  if (!productId) return fail("여행상품을 고르세요", 400);
  if (!isDay(date)) return fail("출발일을 넣으세요", 400);
  return json(await productDraft(productId, date, people));
});
