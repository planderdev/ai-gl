import type { ExpenseVoucher, Settlement, SettlementLine, SettlementReceipt } from "@/types";
import { collection, newId, nowIso, recordCollection } from "@/lib/store/collection";
import { addDays } from "@/lib/pricing/date";
import { computeRow } from "@/lib/pricing/engine";
import { buildContext, products } from "@/lib/products/service";
import { getSettingsForSave } from "@/lib/masters/service";
import type { SglBooking } from "@/lib/sgl/bookings";
import { ForbiddenError, assertCan, canActor, denyMessage, type Actor } from "@/lib/auth/roles";
import { lineKey, linkedEditMessage, linkedLockMessage, linkedRemoveMessage, voucherCodeByLine } from "@/lib/expenses/labels";
import { linesFromCost, paidEditNote, paidLockMessage, paidRemoveNote, sameLineBody, salePerPersonOf, totalsOf } from "./calc";

/**
 * 정산 저장소. 정산 한 건 = 예약(행사) 한 건이고, 지급 항목 줄과 입금 내역이 그 안에 들어 있다(컬렉션 `settlements`, 한 파일).
 * 결제된 고객 사이트 예약(cms-bookings)은 syncPaidBookings 가 정산으로 만들어 준다.
 */
const store = () => collection<Settlement>("settlements");
const bookings = () => recordCollection<SglBooking>("cms-bookings");
/** 지출결의서는 읽기만 한다(줄이 결의서에 묶였는지 확인). 쓰는 곳은 `expenses/service.ts` 한 곳이다 */
const vouchers = () => collection<ExpenseVoucher>("expense-vouchers");

/** 단계 잠금·연결 누락처럼 요청이 틀린 경우. API 는 409 로 돌려준다 */
export class SettlementError extends Error {}

/** 예전 기록에 없는 칸을 채운다(입금 내역이 생기기 전에 만든 정산 등) */
function normalize(s: Settlement): Settlement {
  const receipts = s.receipts ?? (s.paidAmount ? [{ id: "rc_legacy", date: s.createdAt.slice(0, 10), amount: s.paidAmount }] : []);
  return { ...s, receipts, paidAmount: receipts.reduce((a, r) => a + r.amount, 0), lines: s.lines ?? [] };
}
export const listSettlements = async () => (await store().list()).map(normalize).sort((a, b) => b.departDate.localeCompare(a.departDate) || b.createdAt.localeCompare(a.createdAt));
export const getSettlement = async (id: string) => { const s = await store().get(id); return s ? normalize(s) : null; };

/** 정산번호: S-출발일(YYMMDD)-순번 */
function nextCode(all: Settlement[], departDate: string) {
  const head = `S-${departDate.slice(2).replace(/-/g, "")}-`;
  const used = all.filter((s) => s.code.startsWith(head)).map((s) => Number(s.code.slice(head.length)) || 0);
  return `${head}${String(Math.max(0, ...used) + 1).padStart(2, "0")}`;
}

/** 여행상품의 그 출발일 원가를 정산 항목으로 */
async function costOf(productId: string, departDate: string, people: number) {
  const product = await products().get(productId);
  if (!product) return null;
  const ctx = await buildContext(product);
  const row = computeRow(product, ctx, departDate);
  return { product, row, lines: linesFromCost(product, row, people, ctx.vehicle?.name ?? "") };
}
/** 정산을 만들기 전에 미리 보는 값: 그 출발일의 1인 판매가와 원가 합계 */
export async function previewCost(productId: string, departDate: string, people: number) {
  const cost = await costOf(productId, departDate, people);
  if (!cost) return null;
  const { product, row, lines } = cost;
  const t = totalsOf({ lines, saleAmount: 0, paidAmount: 0, people });
  return {
    productName: product.name, region: product.region, nights: product.nights, returnDate: row.returnDate, exchangeRate: product.exchangeRate,
    inRange: departDate >= product.dateFrom && departDate <= product.dateTo, dateFrom: product.dateFrom, dateTo: product.dateTo,
    salePerPerson: salePerPersonOf(row), cost: t.cost, costPerPerson: people ? Math.round(t.cost / people) : 0, lineCount: lines.length,
    airMissing: product.saleType !== "land" && typeof row.airIndiv !== "number",
  };
}

const cleanLine = (l: SettlementLine): SettlementLine => { const o = { ...l } as Record<string, unknown>; for (const k of ["amountKrw", "payRequestDate", "payDate", "memo"]) if (o[k] == null || o[k] === "") delete o[k]; return o as unknown as SettlementLine; };
const cleanReceipt = (r: SettlementReceipt): SettlementReceipt => { const o = { ...r } as Record<string, unknown>; for (const k of ["method", "memo"]) if (o[k] == null || o[k] === "") delete o[k]; return o as unknown as SettlementReceipt; };
const sumReceipts = (rs: SettlementReceipt[]) => rs.reduce((a, r) => a + r.amount, 0);
/** 저장 직전 정리: 빈 선택 칸 제거, 입금 합계 맞춤 */
function tidy(s: Settlement): Settlement {
  const o = { ...s, receipts: s.receipts.map(cleanReceipt), lines: s.lines.map(cleanLine) } as Settlement;
  o.paidAmount = sumReceipts(o.receipts);
  for (const k of ["memo", "manager", "confirmedAt", "closedAt", "bookingId", "productId"] as const) if (!o[k]) delete o[k];
  return o;
}

export interface SettlementInput {
  productId?: string;
  productName?: string;
  region?: string;
  customerName: string;
  departDate: string;
  nights?: number;
  people: number;
  saleAmount?: number; // 총 판매금액. 비우면 여행상품의 1인 판매가 × 인원
  paidAmount?: number; // 이미 받은 금액이 있으면 입금 내역 한 줄로 넣는다
  paidDate?: string;
  exchangeRate?: number;
  manager?: string;
  bookingId?: string;
  memo?: string;
}
export async function createSettlement(input: SettlementInput): Promise<Settlement> {
  const all = await store().list();
  const cost = input.productId ? await costOf(input.productId, input.departDate, input.people) : null;
  if (input.productId && !cost) throw new SettlementError("여행상품을 찾지 못했습니다");
  const nights = cost?.product.nights ?? input.nights ?? 0;
  const now = nowIso();
  const receipts: SettlementReceipt[] = input.paidAmount ? [{ id: input.bookingId ? `rc_bk_${input.bookingId}` : newId("rc"), date: input.paidDate ?? now.slice(0, 10), amount: input.paidAmount, ...(input.bookingId ? { memo: "고객 사이트 결제" } : {}) }] : [];
  return store().upsert(tidy({
    id: newId("stl"), code: nextCode(all, input.departDate), bookingId: input.bookingId, productId: cost?.product.id,
    productName: cost?.product.name ?? input.productName ?? "", region: cost?.product.region ?? input.region ?? "", customerName: input.customerName,
    departDate: input.departDate, returnDate: addDays(input.departDate, nights), nights, people: input.people,
    saleAmount: input.saleAmount ?? (cost ? salePerPersonOf(cost.row) * input.people : 0), receipts, paidAmount: 0,
    exchangeRate: cost?.product.exchangeRate ?? input.exchangeRate ?? (await getSettingsForSave()).exchangeRate, lines: cost?.lines ?? [],
    manager: input.manager, confirmed: false, closed: false, memo: input.memo, createdAt: now, updatedAt: now,
  }));
}

export type SettlementPatch = Partial<Pick<Settlement, "customerName" | "productName" | "region" | "departDate" | "nights" | "people" | "saleAmount" | "exchangeRate" | "manager" | "memo" | "confirmed" | "closed">> & { lines?: SettlementLine[]; receipts?: SettlementReceipt[] };
const PAY_FIELDS = ["payStatus", "payRequestDate", "payDate", "memo", "timing"] as const;

/** 이 정산의 줄 가운데 지출결의서에 묶인 줄: 줄 id → 결의번호(화면과 같은 계산 — `voucherCodeByLine` · `lineKey`) */
async function linkedCodeOf(settlementId: string, lines: SettlementLine[]) {
  const voucherOf = voucherCodeByLine(await vouchers().list());
  return new Map(lines.flatMap((l) => { const code = voucherOf.get(lineKey({ settlementId, lineId: l.id })); return code ? [[l.id, code] as const] : []; }));
}
/**
 * 지출결의서에 묶인 줄은 결의서가 있는 동안 없어지면 안 된다(결의서의 `links` 가 없는 줄을 가리키게 된다).
 * before 에 있던 묶인 줄이 after 에 없으면 SettlementError(409). what 은 이유 문구의 종류(줄 지우기 · 원가 가져오기)
 */
function assertLinkedKept(linked: Map<string, string>, after: SettlementLine[], what: "line" | "reload") {
  const left = new Set(after.map((l) => l.id));
  const gone = [...linked].filter(([id]) => !left.has(id)).map(([, code]) => code);
  if (gone.length) throw new SettlementError(linkedRemoveMessage(gone, what));
}
/**
 * 지출결의서에 묶인 줄은 아직 지급완료가 아닌 동안 내용(구분·거래처·내역·금액 — `sameLineBody`)이 바뀌면 안 된다.
 * 결의서의 거래처·금액은 만들 때의 줄에서 적어 둔 값이라, 줄이 바뀌면 결재받는(받은) 금액과 어긋난다 → 역할과 상관없이 SettlementError(409).
 * before 에서 묶여 있고 지급완료가 아닌 줄이 after 에 남아 있는데 내용이 다르면 거절한다. 비고·직후불은 보지 않는다.
 * 지급완료된 묶인 줄은 여기서 보지 않는다 — 그 줄의 내용은 assertPaidSame(`line.pay`)이 본다. what 은 이유 문구의 종류(저장 · 원가 가져오기)
 */
function assertLinkedSame(linked: Map<string, string>, before: SettlementLine[], after: SettlementLine[], what: "line" | "reload") {
  if (!linked.size) return;
  const next = new Map(after.map((l) => [l.id, l]));
  const codes = before.flatMap((o) => { const code = linked.get(o.id), l = next.get(o.id); return code && o.payStatus !== "paid" && l && !sameLineBody(o, l) ? [code] : []; });
  if (codes.length) throw new SettlementError(`${linkedEditMessage(codes, what)}${what === "line" ? " 손대지 않은 줄이라면 화면을 연 뒤에 바뀐 것이니, 새로 고친 뒤 다시 저장하세요." : ""}`);
}
/** 줄을 지급완료로 바꾸거나 지급완료를 되돌릴 수 있는 사람인가(`line.pay`). actor 가 없으면 권한 없음 */
const mayPayLines = (actor?: Actor | null) => !!actor && canActor(actor, "line.pay");
/**
 * 지급완료된 줄을 없애는 것은 지급완료를 되돌리는 것과 같다(지웠다 다시 넣으면 미지급이 된다) → `line.pay` 권한이 없으면 거절한다.
 * before 에 있던 지급완료 줄이 after 에 없으면 ForbiddenError(403). 구분은 가리지 않는다(구분만 바꿔 지우는 길을 남기지 않게).
 * what 은 이유 문구의 종류(줄 지우기 · 원가 가져오기 · 정산 삭제)
 */
function assertPaidKept(actor: Actor | null | undefined, before: SettlementLine[], after: SettlementLine[], what: "line" | "reload" | "settlement") {
  if (mayPayLines(actor)) return;
  const left = new Set(after.map((l) => l.id));
  if (before.some((l) => l.payStatus === "paid" && !left.has(l.id))) throw new ForbiddenError(`${paidRemoveNote(what)} ${denyMessage(actor, "line.pay")}`);
}
/**
 * 지급완료된 줄의 내용(구분·거래처·내역·금액 — `sameLineBody`)을 고치는 것도 `line.pay` 권한이 있어야 한다(나간 돈의 기록이 바뀐다).
 * before 에서 지급완료인 줄이 after 에 남아 있는데 내용이 다르면 ForbiddenError(403). 비고·직후불은 보지 않는다(확정된 정산에서 고칠 수 있는 칸과 같다).
 * 지키지 않고 거절하는 이유: 내용을 고친 것은 손댄 것이라, 조용히 되돌리면 고친 줄 알게 된다. what 은 이유 문구의 종류(저장 · 원가 가져오기)
 */
function assertPaidSame(actor: Actor | null | undefined, before: SettlementLine[], after: SettlementLine[], what: "line" | "reload") {
  if (mayPayLines(actor)) return;
  const next = new Map(after.map((l) => [l.id, l]));
  const edited = before.some((o) => { const l = next.get(o.id); return o.payStatus === "paid" && !!l && !sameLineBody(o, l); });
  if (edited) throw new ForbiddenError(`${paidEditNote(what)} ${denyMessage(actor, "line.pay")}${what === "line" ? " 손대지 않은 줄이라면 화면을 연 뒤에 바뀐 것이니, 새로 고친 뒤 다시 저장하세요." : ""}`);
}
/**
 * 정산을 저장할 때 바뀌면 안 되는 지급 정보(상태·요청일·지급일)를 지킨다.
 * 1) 지출결의서에 묶인 줄: 결의서로만 바뀐다 → 보낸 값과 상관없이 지금 값을 지키고, 그 줄을 빼고 보낸 저장은 거절한다(assertLinkedKept).
 *    아직 지급완료가 아닌 묶인 줄의 내용(구분·거래처·내역·금액)을 고쳐 보낸 저장도 거절한다(assertLinkedSame, 409 — 누구든).
 * 2) `line.pay` 권한이 없는 사람(담당자 · actor 없는 호출)의 저장: 줄을 지급완료로 바꾸면 ForbiddenError(403).
 *    이미 지급완료인 줄은 보낸 값과 상관없이 지금 값을 지키고, 지급완료가 아닌 줄의 지급일도 그대로 둔다.
 *    지급완료인 줄을 빼고 보낸 저장은 거절한다(assertPaidKept — 뺀 것은 손댄 것이므로 지키지 않고 403).
 *    지급완료인 줄의 내용(구분·거래처·내역·금액)을 고쳐 보낸 저장도 거절한다(assertPaidSame, 403).
 * (지급완료인 줄을 거절하지 않고 지키는 이유: 화면은 줄을 통째로 보내므로, 열어 둔 사이에 결의서·관리자가 지급처리하면 손대지 않은 저장도 예전 값을 싣고 온다)
 * 직후불·비고는 여기서 잠그지 않는다. 화면(정산 상세)은 같은 계산으로 지급 칸과 묶인 줄 · 지급완료된 줄의 내용 칸을 잠근다.
 */
async function keepLockedPay(settlementId: string, before: SettlementLine[], after: SettlementLine[], actor?: Actor | null): Promise<SettlementLine[]> {
  const linked = await linkedCodeOf(settlementId, before);
  if (linked.size) { assertLinkedKept(linked, after, "line"); assertLinkedSame(linked, before, after, "line"); }
  assertPaidKept(actor, before, after, "line");
  assertPaidSame(actor, before, after, "line");
  const mayPay = mayPayLines(actor);
  if (!linked.size && mayPay) return after;
  const old = new Map(before.map((l) => [l.id, l]));
  const keep = (l: SettlementLine, o: SettlementLine): SettlementLine => ({ ...l, payStatus: o.payStatus, payRequestDate: o.payRequestDate, payDate: o.payDate });
  return after.map((l) => {
    const o = old.get(l.id);
    if (o && linked.has(l.id)) return keep(l, o);
    if (mayPay) return l;
    if (o?.payStatus === "paid") return keep(l, o);
    if (l.payStatus === "paid") throw new ForbiddenError(`${denyMessage(actor, "line.pay")} 손대지 않은 줄이라면 화면을 연 뒤에 지급 상태가 바뀐 것이니, 새로 고친 뒤 다시 저장하세요.`);
    return l.payDate === o?.payDate ? l : { ...l, payDate: o?.payDate };
  });
}

/**
 * 단계별로 고칠 수 있는 범위가 다르다.
 * - 정산중: 전부
 * - 정산확정: 입금 내역·담당자·메모와 줄의 지급 정보(상태·요청일·지급일·직후불·비고)만. 확정취소·마감은 가능
 * - 마감: 마감취소만
 * 단계가 실제로 바뀌는 요청(확정·확정취소·마감·마감취소)은 actor 의 역할을 검사한다. actor 없이 부르면 단계를 바꿀 수 없다(입금 연결 같은 내부 호출용).
 * 어느 단계든 지출결의서에 묶인 줄의 지급 상태·요청일·지급일은 바꾸지 않고, 그 줄을 빼고 보낸 저장과 (아직 지급완료가 아닌) 그 줄의 내용을 고친 저장은 409 로 거절한다(keepLockedPay).
 * 줄을 지급완료로 바꾸거나 지급완료를 되돌리는 저장도 actor 의 역할(`line.pay`)을 본다: 권한이 없으면 지급완료로 바꾸는 저장 · 지급완료인 줄을 뺀 저장 · 지급완료인 줄의 내용(구분·거래처·내역·금액)을 고친 저장은 403, 지급완료인 줄의 지급 정보는 그대로 둔다.
 */
export async function updateSettlement(id: string, patch: SettlementPatch, actor?: Actor | null): Promise<Settlement | null> {
  const cur = await getSettlement(id);
  if (!cur) return null;
  const now = nowIso();
  let next: Settlement = { ...cur };
  if (cur.closed) {
    if (patch.closed !== false) throw new SettlementError("마감된 정산은 고칠 수 없습니다. 먼저 마감을 취소하세요.");
    next = { ...cur, closed: false, closedAt: undefined };
  } else if (cur.confirmed) {
    if (patch.receipts) next.receipts = patch.receipts;
    if (patch.memo !== undefined) next.memo = patch.memo;
    if (patch.manager !== undefined) next.manager = patch.manager;
    if (patch.lines) { const by = new Map(patch.lines.map((l) => [l.id, l])); next.lines = cur.lines.map((l) => { const p = by.get(l.id); return p ? ({ ...l, ...Object.fromEntries(PAY_FIELDS.map((k) => [k, p[k]])) } as SettlementLine) : l; }); }
    if (patch.confirmed === false) { next.confirmed = false; next.confirmedAt = undefined; }
    if (patch.closed === true) { next.closed = true; next.closedAt = now; }
  } else {
    const { lines, receipts, confirmed, closed, ...head } = patch;
    next = { ...cur, ...Object.fromEntries(Object.entries(head).filter(([, v]) => v !== undefined)) } as Settlement;
    if (lines) next.lines = lines;
    if (receipts) next.receipts = receipts;
    if (head.departDate !== undefined || head.nights !== undefined) next.returnDate = addDays(next.departDate, next.nights);
    if (confirmed === true || closed === true) { next.confirmed = true; next.confirmedAt = now; }
    if (closed === true) { next.closed = true; next.closedAt = now; }
  }
  if (!!next.confirmed !== !!cur.confirmed || !!next.closed !== !!cur.closed) assertCan(actor, "settlement.stage");
  if (next.lines !== cur.lines) next.lines = await keepLockedPay(id, cur.lines, next.lines, actor);
  return store().upsert(tidy({ ...next, id, code: cur.code, createdAt: cur.createdAt, updatedAt: now }));
}

/** 목록에서 여러 건을 한 번에 확정·확정취소·마감·마감취소. 이미 그 단계이거나 순서가 맞지 않는 건은 건너뛴다. 권한이 없으면 ForbiddenError */
export async function setStage(ids: string[], action: "confirm" | "unconfirm" | "close" | "reopen", actor: Actor | null) {
  assertCan(actor, "settlement.stage");
  const want = new Set(ids);
  const now = nowIso();
  const changed: Settlement[] = [];
  let skipped = 0;
  for (const raw of await store().list()) {
    if (!want.has(raw.id)) continue;
    const s = normalize(raw);
    if (action === "confirm" && !s.confirmed) changed.push(tidy({ ...s, confirmed: true, confirmedAt: now, updatedAt: now }));
    else if (action === "unconfirm" && s.confirmed && !s.closed) changed.push(tidy({ ...s, confirmed: false, confirmedAt: undefined, updatedAt: now }));
    else if (action === "close" && !s.closed) changed.push(tidy({ ...s, confirmed: true, confirmedAt: s.confirmedAt ?? now, closed: true, closedAt: now, updatedAt: now }));
    else if (action === "reopen" && s.closed) changed.push(tidy({ ...s, closed: false, closedAt: undefined, updatedAt: now }));
    else skipped++;
  }
  if (changed.length) await store().upsertMany(changed);
  return { updated: changed.length, skipped };
}

/**
 * 여행상품에서 항목을 다시 가져온다(정산중일 때만). 직접 넣은 줄은 그대로 두고, 원가에서 온 줄만 새로 만든다.
 * 구분·거래처·내역이 같은 줄은 **줄 id** 와 지급 정보(상태·날짜·직후불·비고)를 이어받는다(id 가 바뀌면 지출결의서의 묶음이 끊긴다).
 * 같은 줄이 여러 개면 결의서에 묶인 줄부터, 그다음 지급완료된 줄부터 순서대로 하나씩 짝짓는다. 지출결의서에 묶인 줄이 새 원가에 없으면 409 로 거절한다.
 * 묶인 줄(아직 지급완료가 아닌)이 새 원가 값으로 내용(단가·수량·환율·원화합계)이 바뀌게 되어도 409 로 거절한다(결의서 금액과 어긋난다 — 누구든).
 * 지급완료된 줄이 새 원가에 없어 빠지게 되거나, 새 원가 값으로 내용(단가·수량·환율·원화합계)이 바뀌게 되면 `line.pay` 권한이 있어야 한다(actor, 없으면 403).
 */
export async function reloadCost(id: string, actor?: Actor | null): Promise<Settlement | null> {
  const cur = await getSettlement(id);
  if (!cur) return null;
  if (cur.confirmed || cur.closed) throw new SettlementError("확정·마감된 정산은 원가를 다시 가져올 수 없습니다.");
  if (!cur.productId) throw new SettlementError("여행상품과 연결되지 않은 정산입니다.");
  const cost = await costOf(cur.productId, cur.departDate, cur.people);
  if (!cost) throw new SettlementError("여행상품을 찾지 못했습니다");
  const key = (l: SettlementLine) => [l.category, l.supplier, l.item].join("|");
  const linked = await linkedCodeOf(id, cur.lines);
  const old = new Map<string, SettlementLine[]>();
  for (const l of cur.lines) if (l.source === "cost") old.set(key(l), [...(old.get(key(l)) ?? []), l]);
  const rank = (l: SettlementLine) => (linked.has(l.id) ? 2 : l.payStatus === "paid" ? 1 : 0);
  for (const same of old.values()) same.sort((a, b) => rank(b) - rank(a)); // 같은 줄이 여럿이면 결의서에 묶인 줄, 지급완료된 줄부터 짝짓는다(남는 줄이 빠진다)
  const fresh = cost.lines.map((l) => { const o = old.get(key(l))?.shift(); return o ? { ...l, id: o.id, timing: o.timing, payStatus: o.payStatus, payRequestDate: o.payRequestDate, payDate: o.payDate, memo: o.memo ?? l.memo } : l; });
  const lines = [...fresh, ...cur.lines.filter((l) => l.source !== "cost")];
  assertLinkedKept(linked, lines, "reload");
  assertLinkedSame(linked, cur.lines, lines, "reload");
  assertPaidKept(actor, cur.lines, lines, "reload");
  assertPaidSame(actor, cur.lines, lines, "reload");
  return store().upsert(tidy({ ...cur, exchangeRate: cost.product.exchangeRate, productName: cost.product.name, region: cost.product.region, nights: cost.product.nights, returnDate: addDays(cur.departDate, cost.product.nights), lines, updatedAt: nowIso() }));
}

/**
 * 확정된 정산을 지우는 것은 확정을 푸는 것과 같으므로 같은 권한을 본다.
 * 지출결의서에 묶인 줄이 있는 정산은 지우지 않는다(409) — 결의서를 먼저 지워야 한다.
 * 지급완료된 줄이 있는 정산은 `line.pay` 권한이 있어야 지운다(403) — 지급완료된 줄을 없애는 일이므로.
 */
export async function removeSettlement(id: string, actor?: Actor | null) {
  const cur = await store().get(id);
  if (!cur) return false;
  if (cur.closed) throw new SettlementError("마감된 정산은 지울 수 없습니다. 먼저 마감을 취소하세요.");
  if (cur.confirmed) assertCan(actor, "settlement.stage");
  const linked = await linkedCodeOf(id, cur.lines ?? []);
  if (linked.size) throw new SettlementError(linkedRemoveMessage([...linked.values()], "settlement"));
  assertPaidKept(actor, cur.lines ?? [], [], "settlement");
  await store().remove(id);
  return true;
}

/**
 * 여러 정산의 줄을 한 번에 지급 처리. 마감된 정산의 줄은 건너뛴다(`skipped`).
 * 지출결의서에 묶인 줄은 결의서로만 지급 상태를 바꾼다(결의서 단계와 줄의 지급 상태가 어긋나지 않게).
 * 지급 내역처럼 결의서 밖에서 부르면 묶인 줄을 건너뛰고 `linked`(줄 수) · `linkedCodes`(결의번호) · `linkedReason`(이유 문구)으로 알려 주며,
 * 그 때문에 한 줄도 바꾸지 못했으면 SettlementError(409)로 이유를 돌려준다.
 * 결의서 쪽 호출(지급처리·지급취소·결의서 삭제·결의서 만들기)만 `{ fromVoucher: true }` 로 묶인 줄을 바꾼다. API 요청 값으로 이 옵션을 받지 않는다.
 *
 * 줄을 지급완료로 바꾸거나 지급완료를 되돌리는 일은 `line.pay` 권한(관리자)이 있어야 한다. 요청한 사람을 `opts.actor` 로 넘긴다(없으면 권한 없음).
 * 권한 없이 지급완료로 바꾸려 하면 ForbiddenError(403). 미지급·지급요청으로 바꿀 때 이미 지급완료인 줄은 건너뛰고 `denied`(줄 수) · `deniedReason` 으로 알려 주며,
 * 그 때문에 한 줄도 바꾸지 못했으면 ForbiddenError. 결의서 쪽 호출은 `setVoucherStatus` 가 `voucher.pay` 를 이미 검사했으므로 여기서 다시 보지 않는다.
 */
export async function payLines(refs: { settlementId: string; lineId: string }[], patch: { payStatus: SettlementLine["payStatus"]; date?: string }, opts: { fromVoucher?: boolean; actor?: Actor | null } = {}) {
  const mayPay = !!opts.fromVoucher || mayPayLines(opts.actor);
  if (patch.payStatus === "paid" && !mayPay) throw new ForbiddenError(denyMessage(opts.actor, "line.pay"));
  const voucherOf = opts.fromVoucher ? new Map<string, string>() : voucherCodeByLine(await vouchers().list());
  const bySettlement = new Map<string, Set<string>>();
  const linkedKeys = new Set<string>(), linkedBy = new Set<string>();
  for (const r of refs) {
    const code = voucherOf.get(lineKey(r));
    if (code) { linkedKeys.add(lineKey(r)); linkedBy.add(code); continue; }
    bySettlement.set(r.settlementId, new Set([...(bySettlement.get(r.settlementId) ?? []), r.lineId]));
  }
  const changed: Settlement[] = [];
  let updated = 0, skipped = 0, denied = 0;
  const now = nowIso();
  const day = patch.date ?? now.slice(0, 10);
  for (const raw of await store().list()) {
    const ids = bySettlement.get(raw.id);
    if (!ids) continue;
    if (raw.closed) { skipped += ids.size; continue; }
    const s = normalize(raw);
    const before = updated;
    const lines = s.lines.map((l) => {
      if (!ids.has(l.id) || l.category === "income") return l;
      if (l.payStatus === "paid" && !mayPay) { denied++; return l; } // 지급완료를 되돌리는 일은 관리자만
      updated++;
      if (patch.payStatus === "unpaid") return { ...l, payStatus: "unpaid" as const, payRequestDate: undefined, payDate: undefined };
      if (patch.payStatus === "requested") return { ...l, payStatus: "requested" as const, payRequestDate: day, payDate: undefined };
      return { ...l, payStatus: "paid" as const, payDate: day };
    });
    if (updated > before) changed.push(tidy({ ...s, lines, updatedAt: now })); // 바뀐 줄이 없는 정산은 다시 쓰지 않는다
  }
  const linked = linkedKeys.size, linkedCodes = [...linkedBy].sort();
  const linkedReason = linked ? linkedLockMessage(linkedCodes, linked) : undefined;
  if (!updated && denied) throw new ForbiddenError(denyMessage(opts.actor, "line.pay"));
  if (!updated && linkedReason) throw new SettlementError(linkedReason);
  if (changed.length) await store().upsertMany(changed);
  return { updated, skipped, linked, ...(linkedReason ? { linkedCodes, linkedReason } : {}), ...(denied ? { denied, deniedReason: paidLockMessage(denied) } : {}) };
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;
/**
 * 결제된 고객 사이트 예약을 정산으로 만든다(이미 만든 예약은 입금액만 맞춘다).
 * 예약 상태가 결제완료·예약확정이고, 고객 사이트(sgl-web)에서 들어왔거나 여행상품과 이어진 예약만.
 * 예약관리에 손으로 넣은 예약(사이트 상품 기준)은 여행상품이 없으므로 정산 등록에서 직접 만든다.
 * 고객 사이트 예약인데 여행상품이 지워졌으면 항목 없이 만든다. 취소된 예약의 id 도 함께 돌려준다(화면 표시용).
 */
export async function syncPaidBookings(): Promise<{ created: number; cancelled: string[] }> {
  const list = await bookings().list().catch((e) => { console.error("[settlements] 예약을 읽지 못했습니다", e); return [] as SglBooking[]; });
  const cancelled = list.filter((b) => b.status === "cancelled").map((b) => b.id);
  // 문의 진행에서 만든 예약(source: inquiry)은 `inquiries/flow-booking.ts` 가 정산과 입금 줄을 맞춘다 — 여기서 또 넣으면 입금이 두 번 잡힌다
  const paid = list.filter((b) => b.source !== "inquiry" && (b.status === "paid" || b.status === "confirmed") && ISO_DAY.test(String(b.date ?? "")) && Number(b.people) >= 1);
  if (!paid.length) return { created: 0, cancelled };
  const linked = new Map((await store().list()).filter((s) => s.bookingId).map((s) => [s.bookingId!, normalize(s)]));
  let created = 0;
  for (const b of paid) {
    const paidAmount = Number(b.payment_amount) || 0;
    const paidDate = ISO_DAY.test(String(b.payment_date ?? "")) ? String(b.payment_date).slice(0, 10) : undefined;
    const cur = linked.get(b.id);
    if (cur) {
      // 고객 사이트 결제분 한 줄만 맞춘다. 관리자가 따로 넣은 입금 줄은 건드리지 않는다
      const rid = `rc_bk_${b.id}`;
      const mine = cur.receipts.find((r) => r.id === rid);
      if (cur.closed || (mine?.amount ?? 0) === paidAmount) continue;
      const receipts = mine ? cur.receipts.map((r) => (r.id === rid ? { ...r, amount: paidAmount } : r)) : [...cur.receipts, { id: rid, date: paidDate ?? nowIso().slice(0, 10), amount: paidAmount, memo: "고객 사이트 결제" }];
      await store().upsert(tidy({ ...cur, receipts: receipts.filter((r) => r.amount), updatedAt: nowIso() }));
      continue;
    }
    const hasProduct = !!(b.product_id && (await products().get(String(b.product_id))));
    if (!hasProduct && b.source !== "sgl-web") continue;
    await createSettlement({
      ...(hasProduct ? { productId: String(b.product_id) } : { productName: String(b.product_title ?? ""), nights: Number(b.nights) || 0 }),
      customerName: String(b.customer_name ?? ""), departDate: String(b.date).slice(0, 10), people: Number(b.people), saleAmount: Number(b.total_price) || 0, paidAmount, paidDate, bookingId: b.id,
    });
    created++;
  }
  return { created, cancelled };
}
