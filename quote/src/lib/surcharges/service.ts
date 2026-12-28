import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { airlineName } from "@/lib/format";
import { products, updateProduct } from "@/lib/products/service";
import { canReplace, forMonth, legOf, roundTripKrw, type Surcharge, type TaxApplyItem, type TaxApplyResult } from "./labels";

/**
 * 유류할증료 · 교통편 기준 자료 읽기(부가정보 › 유류할증료 · 교통편, 저장은 CMS 컬렉션 `fuel-surcharges` · `carriers`).
 * 기준 자료의 등록 · 수정 · 삭제는 `/api/cms/<컬렉션>` 이 하고, 여기서는 읽기와 ‘여행상품에 반영’(`applyTax`)만 한다.
 */
const s = (v: unknown) => (v == null ? "" : String(v).trim());
const code = (v: unknown) => s(v).toUpperCase();
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(s(v)) ? s(v).slice(0, 10) : "");
const won = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n) : 0; };

export async function listSurcharges(): Promise<Surcharge[]> {
  const c = collectionById("fuel-surcharges");
  const items = c ? await listItems(c) : [];
  return items.map((x) => ({
    id: x.id, airline: code(x.airline), region: s(x.region), origin: code(x.origin), arrive: code(x.arrive), leave: code(x.leave),
    start: day(x.start_date), end: day(x.end_date), basis: s(x.basis) === "oneway" ? "oneway" as const : "round" as const,
    fuelKrw: won(x.fuel_krw), taxKrw: won(x.tax_krw), memo: s(x.memo), active: s(x.status) !== "inactive", updatedAt: s(x.updated_at),
  }));
}

/** 항공사 코드 → 이름. 교통편에 적은 이름이 먼저고, 없으면 여행상품이 쓰는 이름표, 그것도 없으면 코드 그대로 */
export async function carrierNames(): Promise<(code: string) => string> {
  const c = collectionById("carriers");
  const items = c ? await listItems(c).catch(() => []) : [];
  const m = new Map(items.filter((x) => code(x.code) && s(x.name)).map((x) => [code(x.code), s(x.name)]));
  return (k: string) => m.get(k.toUpperCase()) ?? airlineName(k);
}

/**
 * 기준 금액(왕복 합계)을 여행상품의 그 달 유택에 적는다 — 사람이 ‘여행상품에 반영’을 누른 줄만.
 * 금액은 요청 값을 믿지 않고 기준 자료에서 다시 계산한다. 화면에서 본 뒤에 여행상품이나 기준 금액이 바뀌었으면 그 줄은 건너뛴다.
 * 유택 칸이 이미 있는 달만 바꾸고(달을 새로 만들지 않는다), 숫자이거나 ‘미정’인 값만 바꾼다.
 */
export async function applyTax(items: TaxApplyItem[]): Promise<TaxApplyResult> {
  const rows = await listSurcharges();
  const out: TaxApplyResult = { applied: [], skipped: [] };
  const byProduct = new Map<string, TaxApplyItem[]>();
  for (const it of items) byProduct.set(it.productId, [...(byProduct.get(it.productId) ?? []), it]);
  for (const [productId, list] of byProduct) {
    const skip = (month: string, reason: string) => out.skipped.push({ productId, month, reason });
    const cur = await products().get(productId);
    if (!cur) { for (const it of list) skip(it.month, "여행상품을 찾을 수 없습니다"); continue; }
    if ((cur.saleType ?? "air") !== "air") { for (const it of list) skip(it.month, "현지착 여행상품은 유택을 쓰지 않습니다"); continue; }
    const leg = legOf(cur), next = { ...(cur.groupTaxByMonth ?? {}) }, done: TaxApplyResult["applied"] = [];
    for (const it of list) {
      if (!(it.month in next)) { skip(it.month, "여행상품에 그 달 유택 칸이 없습니다"); continue; }
      const before = next[it.month], ref = forMonth(rows, leg, it.month), krw = ref ? roundTripKrw(ref) : null;
      if (krw == null) { skip(it.month, "그 달에 맞는 기준 금액이 없습니다"); continue; }
      if (krw <= 0) { skip(it.month, "기준 금액이 0원입니다 — 유류할증료 금액을 확인하세요"); continue; }
      if (String(before) !== String(it.from)) { skip(it.month, "여행상품의 유택이 그사이 바뀌었습니다 — 화면을 새로 고치세요"); continue; }
      if (krw !== it.expect) { skip(it.month, "기준 금액이 그사이 바뀌었습니다 — 화면을 새로 고치세요"); continue; }
      if (!canReplace(before, krw)) { skip(it.month, before === krw ? "이미 같은 금액입니다" : "숫자나 ‘미정’이 아닌 값은 바꾸지 않습니다"); continue; }
      next[it.month] = krw;
      done.push({ productId, productName: cur.name, month: it.month, before, after: krw });
    }
    if (!done.length) continue;
    await updateProduct(productId, { groupTaxByMonth: next });
    out.applied.push(...done);
  }
  return out;
}
