import { fail, handle, json, parseBody } from "@/lib/api";
import { codeRule } from "@/lib/products/codes";
import { CodeInputError, linkRegion, productCodes, saveRegion, setMasterCode } from "@/lib/products/codes-service";
import { getSiteSettings } from "@/lib/cms/service";
import { products } from "@/lib/products/service";
import { productCodeActionSchema } from "@/lib/schemas";

/**
 * 상품 코드(항공(현지착) → 지역 → 호텔 → 골프장 → 이동).
 * GET  → 여행상품마다 지금의 상품 코드. 코드는 저장해 둔 값이 아니라 기초데이터의 코드로 그때그때 만든다(complete 가 false 면 빠진 자리가 `??`).
 * POST → 기초 코드를 고친다: { action: "region", id?, name?, country, code } · { action: "code", kind: "hotel"|"golf"|"vehicle", id, code }
 *        · { action: "link", id, name } — 표기만 다르게 등록된(아무 데도 쓰이지 않는) 지역을 원가표 · 여행상품이 쓰는 이름에 잇는다
 * 형식이 틀렸거나 겹치는 지역 코드는 400 + 이유 문구.
 */
export const GET = handle(async () => {
  const [list, settings] = await Promise.all([products().list(), getSiteSettings()]);
  const codes = await productCodes(list);
  return json({
    rule: codeRule(settings),
    items: list.map((p) => { const c = codes.get(p.id)!; return { id: p.id, name: p.name, region: p.region, groupId: p.groupId ?? null, code: c.code, complete: c.complete, missing: c.missing, parts: c.parts.map((x) => ({ slot: x.slot, text: x.text, state: x.state })) }; }),
  });
});

export const POST = handle(async (req: Request) => {
  const r = await parseBody(req, productCodeActionSchema);
  if ("error" in r) return r.error;
  try {
    if (r.data.action === "region") return json({ ok: true, region: await saveRegion(r.data) });
    if (r.data.action === "link") return json({ ok: true, region: await linkRegion(r.data) });
    const item = await setMasterCode(r.data.kind, r.data.id, r.data.code);
    return item ? json({ ok: true, item }) : fail("not_found", 404);
  } catch (e) {
    if (e instanceof CodeInputError) return fail(e.message, 400);
    throw e;
  }
});
