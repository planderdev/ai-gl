import { handle, json, parseBody } from "@/lib/api";
import { applyTax } from "@/lib/surcharges/service";
import { surchargeApplySchema } from "@/lib/schemas";

/**
 * 유류할증료 기준 금액(왕복 합계)을 여행상품의 그 달 유택에 반영한다. `{ items: [{ productId, month, from, expect }] }` → `{ applied, skipped }`.
 * 금액은 서버가 기준 자료에서 다시 계산하고, 화면에서 본 값(from · expect)과 다르면 그 줄은 건너뛴다. 여행상품 저장과 같은 권한(로그인한 계정)이다.
 */
export const POST = handle(async (req: Request) => {
  const r = await parseBody(req, surchargeApplySchema);
  if ("error" in r) return r.error;
  return json(await applyTax(r.data.items));
});
