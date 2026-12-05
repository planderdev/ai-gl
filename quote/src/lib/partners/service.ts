import type { Settlement } from "@/types";
import { collectionById, PARTNER_KINDS } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { CATEGORY_LABEL, payablesOf } from "@/lib/settlements/calc";

/**
 * 거래처 = 기준정보 › 거래처(cms-partners)에 적은 곳. 정산 줄의 지출거래처와 ‘이름’으로 잇는다.
 * 거래처별 지급 현황은 정산의 지급 항목을 거래처 이름으로 모은 것이라, 등록부에 없는 거래처도 한 줄로 나온다.
 */
export interface PartnerInfo { id: string; name: string; kind: string; kindLabel: string; region: string; manager: string; phone: string; email: string; bizNo: string; bankInfo: string; payTerms: string; payDay: string; active: boolean }
const s = (v: unknown) => (v == null ? "" : String(v).trim());
const KIND = new Map(PARTNER_KINDS);
export const PAY_TERMS_LABEL: Record<string, string> = { deferred: "후불", prepaid: "선급", direct: "직불" };
export const NO_SUPPLIER = "(거래처 미지정)";

export async function listPartners(): Promise<PartnerInfo[]> {
  const c = collectionById("partners");
  const items = c ? await listItems(c).catch(() => []) : [];
  return items.map((p) => ({
    id: p.id, name: s(p.name), kind: s(p.kind), kindLabel: KIND.get(s(p.kind)) ?? s(p.kind), region: s(p.region), manager: s(p.manager), phone: s(p.phone), email: s(p.email), bizNo: s(p.biz_no),
    bankInfo: [p.bank_name, p.bank_account, p.bank_holder].map(s).filter(Boolean).join(" · "), payTerms: s(p.pay_terms), payDay: s(p.pay_day), active: s(p.status) !== "inactive",
  })).filter((p) => p.name);
}
/** 담당자 자동완성용: 재직 중인 직원 이름 */
export async function staffNames(): Promise<string[]> {
  const c = collectionById("staff");
  const items = c ? await listItems(c).catch(() => []) : [];
  return [...new Set(items.filter((x) => s(x.status) !== "retired").map((x) => s(x.name)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
}

export interface LedgerRow { name: string; partner?: PartnerInfo; lines: number; settlements: number; total: number; paid: number; requested: number; unpaid: number; foreignOpen: number; categories: string[]; firstDepart: string; lastDepart: string }
/** 거래처별 지급 합계. period 는 출발일 기준 */
export function ledgerOf(settlements: Settlement[], partners: PartnerInfo[], period?: { from: string; to: string }): LedgerRow[] {
  const byName = new Map(partners.map((p) => [p.name, p]));
  const m = new Map<string, LedgerRow & { ids: Set<string>; cats: Set<string> }>();
  for (const p of payablesOf(settlements)) {
    if (period && (p.departDate < period.from || p.departDate > period.to)) continue;
    const name = p.line.supplier.trim() || NO_SUPPLIER;
    const r = m.get(name) ?? { name, partner: byName.get(name), lines: 0, settlements: 0, total: 0, paid: 0, requested: 0, unpaid: 0, foreignOpen: 0, categories: [], firstDepart: p.departDate, lastDepart: p.departDate, ids: new Set<string>(), cats: new Set<string>() };
    r.lines++; r.ids.add(p.settlementId); r.cats.add(CATEGORY_LABEL[p.line.category]); r.total += p.krw;
    if (p.line.payStatus === "paid") r.paid += p.krw; else { if (p.line.payStatus === "requested") r.requested += p.krw; else r.unpaid += p.krw; r.foreignOpen += p.foreign; }
    if (p.departDate < r.firstDepart) r.firstDepart = p.departDate;
    if (p.departDate > r.lastDepart) r.lastDepart = p.departDate;
    m.set(name, r);
  }
  return [...m.values()].map(({ ids, cats, ...r }) => ({ ...r, settlements: ids.size, categories: [...cats] })).sort((a, b) => (b.total - b.paid) - (a.total - a.paid) || b.total - a.total);
}
