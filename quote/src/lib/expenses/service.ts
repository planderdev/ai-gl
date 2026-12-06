import type { ExpenseVoucher, Settlement, VoucherStatus } from "@/types";
import { collection, newId, nowIso } from "@/lib/store/collection";
import { CATEGORY_LABEL, lineForeign, lineKrw } from "@/lib/settlements/calc";
import { listSettlements, payLines } from "@/lib/settlements/service";
import { listPartners } from "@/lib/partners/service";
import { assertCan, ForbiddenError, type Actor, type Permission } from "@/lib/auth/roles";
import { getSiteSettings } from "@/lib/cms/service";
import { accountList, accountNotListedMessage, ACCOUNTS_SETTING, closedLinksOf, closedLockMessage, defaultAccount, lineKey, selfApproveMessage, selfSubmitted, settlementAccount, SETTLEMENT_ACCOUNT_SETTING, voucherCodeByLine, VOUCHER_STATUS_LABEL, VOUCHER_UNDO_PATH } from "./labels";
export * from "./labels";

/**
 * 지출결의서 저장소(컬렉션 `expense-vouchers`, 한 파일).
 * 진행: 작성 → 결재상신 → 결재완료 → 지급완료. 금액·거래처는 ‘작성’ 단계에서만 고칠 수 있다(setStatus·updateVoucher 가 지킨다).
 * 결재완료·지급처리·지급취소는 관리자만 한다(setVoucherStatus 가 역할을 검사한다).
 * 관리자라도 본인이 결재상신한 결의서는 결재완료할 수 없다(상신한 계정을 `submittedById` 에 남겨 견준다 — 관리자 지정 전에는 적용하지 않는다).
 * 지급 내역에서 고른 줄로 만든 결의서는 정산 줄과 묶여, 지급완료로 넘기면 그 줄도 지급완료가 된다.
 * 마감된 정산은 줄을 바꿀 수 없으므로, 그런 정산에 묶인 결의서는 지급처리·지급취소·삭제를 하지 않는다(결의서와 정산 줄이 서로 어긋나지 않게).
 * 묶인 줄의 지급 상태는 여기서만 바꾼다: `payLines` 는 결의서에 묶인 줄을 건너뛰므로, 이 파일의 호출만 `FROM_VOUCHER` 를 넘겨 그 줄을 바꾼다.
 */
const store = () => collection<ExpenseVoucher>("expense-vouchers");
export class ExpenseError extends Error {}
/** 보낸 값이 틀린 요청(목록에 없는 사용계정). API 는 400 + 이유 문구로 돌려준다(`guard`) */
export class ExpenseInputError extends Error {}
/**
 * 사용계정 목록 = 설정 › 회계 설정의 ‘계정과목 목록’(비어 있으면 기본 목록). settlement: 정산 줄로 만드는 결의서의 계정.
 * 결의서를 새로 만들거나 계정을 바꿀 때는 이 목록에 있는 값만 받는다. 이미 저장된 결의서의 계정은 목록에서 빠져도 그대로 둔다.
 */
export async function loadAccounts() {
  const s = await getSiteSettings(), list = accountList(s[ACCOUNTS_SETTING]);
  return { list, settlement: settlementAccount(list, s[SETTLEMENT_ACCOUNT_SETTING]) };
}
/** 결의서 쪽에서 묶인 정산 줄을 바꾸는 호출임을 `payLines` 에 알린다 */
const FROM_VOUCHER = { fromVoucher: true } as const;

/** 마감된 정산: id → 정산번호 */
const closedSettlements = async () => new Map((await listSettlements()).filter((s) => s.closed).map((s) => [s.id, s.code] as const));

export const listVouchers = async () => (await store().list()).sort((a, b) => b.date.localeCompare(a.date) || b.code.localeCompare(a.code));
export const getVoucher = (id: string) => store().get(id);

/** 결의번호: V-결의일(YYMMDD)-순번 */
function nextCode(all: ExpenseVoucher[], date: string, taken: Set<string> = new Set()) {
  const head = `V-${date.slice(2).replace(/-/g, "")}-`;
  const used = [...all.map((v) => v.code), ...taken].filter((c) => c.startsWith(head)).map((c) => Number(c.slice(head.length)) || 0);
  return `${head}${String(Math.max(0, ...used) + 1).padStart(2, "0")}`;
}
function tidy(v: ExpenseVoucher): ExpenseVoucher {
  const o = { ...v } as Record<string, unknown>;
  for (const k of ["foreignAmount", "bankInfo", "payDueDate", "payDate", "submittedAt", "submittedBy", "submittedById", "approver", "approvedAt", "memo"]) if (o[k] == null || o[k] === "") delete o[k];
  if (!v.links?.length) { delete o.links; delete o.settlementCodes; }
  return o as unknown as ExpenseVoucher;
}

export type VoucherInput = Pick<ExpenseVoucher, "date" | "payee" | "summary" | "amountKrw"> & Partial<Pick<ExpenseVoucher, "account" | "currency" | "foreignAmount" | "payMethod" | "bankInfo" | "payDueDate" | "memo">>;
export async function createVoucher(input: VoucherInput, writer: string): Promise<ExpenseVoucher> {
  const now = nowIso(), accounts = (await loadAccounts()).list;
  if (input.account && !accounts.includes(input.account)) throw new ExpenseInputError(accountNotListedMessage(input.account));
  return store().upsert(tidy({
    id: newId("vch"), code: nextCode(await store().list(), input.date), date: input.date, status: "draft", account: input.account || defaultAccount(accounts), payee: input.payee, summary: input.summary,
    currency: input.currency ?? "KRW", foreignAmount: input.foreignAmount, amountKrw: input.amountKrw, payMethod: input.payMethod ?? "transfer", bankInfo: input.bankInfo, payDueDate: input.payDueDate,
    writer, memo: input.memo, createdAt: now, updatedAt: now,
  }));
}
/** 작성 단계에서는 전부, 그 뒤에는 메모·지급 예정일·지급 계좌만 고친다 */
export async function updateVoucher(id: string, patch: Partial<VoucherInput>): Promise<ExpenseVoucher | null> {
  const cur = await store().get(id);
  if (!cur) return null;
  const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<VoucherInput>;
  const locked = cur.status !== "draft";
  if (locked && Object.keys(clean).some((k) => !["memo", "payDueDate", "bankInfo"].includes(k))) throw new ExpenseError(`${VOUCHER_STATUS_LABEL[cur.status]} 단계에서는 메모·지급 예정일·지급 계좌만 고칠 수 있습니다. 금액을 고치려면 먼저 ‘작성’으로 되돌리세요.`);
  if (cur.links?.length && (clean.amountKrw !== undefined || clean.payee !== undefined || clean.foreignAmount !== undefined || clean.currency !== undefined)) throw new ExpenseError("정산 지급 항목과 묶인 결의서는 금액·거래처를 여기서 고칠 수 없습니다. 이 결의서를 지우고 정산에서 고친 뒤 다시 만드세요(결의서가 있는 동안에는 정산에서도 그 줄의 금액·거래처를 고칠 수 없습니다).");
  // 사용계정을 바꿀 때는 계정과목 목록에 있는 값만 받는다(목록에서 빠진 예전 계정을 그대로 두는 것은 된다)
  if (clean.account !== undefined && clean.account !== cur.account && !(await loadAccounts()).list.includes(clean.account)) throw new ExpenseInputError(accountNotListedMessage(clean.account));
  return store().upsert(tidy({ ...cur, ...clean, id, code: cur.code, updatedAt: nowIso() }));
}
export async function removeVoucher(id: string) {
  const cur = await store().get(id);
  if (!cur) return false;
  if (cur.status !== "draft") throw new ExpenseError(`작성 단계의 결의서만 지울 수 있습니다. 먼저 ‘작성’으로 되돌리세요(${VOUCHER_UNDO_PATH}).`);
  if (cur.links?.length) {
    // 지우면 묶인 줄을 미지급으로 되돌려야 하는데, 마감된 정산의 줄은 바꿀 수 없다
    const closed = await closedSettlements(), lock = closedLinksOf(cur, closed);
    if (lock.length) throw new ExpenseError(closedLockMessage(lock.map((x) => closed.get(x)!)));
  }
  await store().remove(id);
  if (cur.links?.length) await payLines(cur.links, { payStatus: "unpaid" }, FROM_VOUCHER); // 지급요청으로 올려 둔 줄을 되돌린다
  return true;
}

export type VoucherAction = "submit" | "approve" | "unapprove" | "reject" | "pay" | "unpay";
const FLOW: Record<VoucherAction, { from: VoucherStatus; to: VoucherStatus }> = {
  submit: { from: "draft", to: "submitted" }, approve: { from: "submitted", to: "approved" }, reject: { from: "submitted", to: "draft" },
  unapprove: { from: "approved", to: "submitted" }, // 결재취소: 결재완료를 물려 결재상신으로(거기서 반려하면 작성 → 지울 수 있다). 정산 줄은 그대로 지급요청
  pay: { from: "approved", to: "paid" }, unpay: { from: "paid", to: "approved" },
};
/** 역할이 있어야 넘길 수 있는 단계. 결재상신·반려(작성으로 되돌리기)는 누구나 한다 */
const ACTION_PERM: Partial<Record<VoucherAction, Permission>> = { approve: "voucher.approve", unapprove: "voucher.approve", pay: "voucher.pay", unpay: "voucher.pay" };
/**
 * 여러 장을 한 번에 다음(또는 이전) 단계로. 지금 단계가 맞지 않는 결의서는 건너뛴다. 결재완료·결재취소·지급처리·지급취소는 권한이 없으면 ForbiddenError.
 * 지급처리·지급취소는 묶인 정산 줄도 함께 바꾸므로, 마감된 정산에 묶인 결의서는 넘기지 않는다(`locked`, 이유는 `lockedReason`).
 * 그 때문에 한 장도 넘기지 못했으면 ExpenseError(409)로 이유를 돌려준다.
 * 결재완료는 본인이 결재상신한 결의서를 건너뛴다(`self`, 이유는 `selfReason`). 그 때문에 한 장도 넘기지 못했으면 ForbiddenError(403).
 */
export async function setVoucherStatus(ids: string[], action: VoucherAction, actor: Actor | null, date?: string) {
  const perm = ACTION_PERM[action];
  if (perm) assertCan(actor, perm);
  const user = actor?.name || "관리자";
  const want = new Set(ids), flow = FLOW[action], now = nowIso(), day = date ?? now.slice(0, 10);
  const touchesLines = action === "pay" || action === "unpay";
  const closed = touchesLines ? await closedSettlements() : new Map<string, string>();
  const changed: ExpenseVoucher[] = [];
  const lockedCodes: string[] = [], lockedBy: string[] = [], selfCodes: string[] = [];
  // 사람을 가려서 막는 규칙은 역할이 적용된 뒤에만 쓴다(관리자 지정 전에는 모든 계정이 예전처럼 동작)
  const me = actor && !actor.pending ? actor.id : "";
  let skipped = 0;
  for (const v of await store().list()) {
    if (!want.has(v.id)) continue;
    if (v.status !== flow.from) { skipped++; continue; }
    // 결의서만 넘어가고 정산 줄은 그대로 남는 일이 없게, 마감된 정산에 묶인 결의서는 통째로 건너뛴다
    const lock = closedLinksOf(v, closed);
    if (lock.length) { skipped++; lockedCodes.push(v.code); lockedBy.push(...lock.map((x) => closed.get(x)!)); continue; }
    if (action === "approve" && selfSubmitted(v, me)) { skipped++; selfCodes.push(v.code); continue; }
    const next: ExpenseVoucher = { ...v, status: flow.to, updatedAt: now };
    if (action === "submit") { next.submittedAt = now; next.submittedBy = user; next.submittedById = actor?.id || undefined; }
    if (action === "approve") { next.approver = user; next.approvedAt = now; }
    if (action === "unapprove") { next.approver = undefined; next.approvedAt = undefined; }
    if (action === "reject") { next.submittedAt = undefined; next.submittedBy = undefined; next.submittedById = undefined; next.approver = undefined; next.approvedAt = undefined; }
    if (action === "pay") next.payDate = day;
    if (action === "unpay") next.payDate = undefined;
    changed.push(tidy(next));
  }
  const lockedReason = lockedCodes.length ? closedLockMessage(lockedBy, lockedCodes.length) : undefined;
  const selfReason = selfCodes.length ? selfApproveMessage(selfCodes.length) : undefined;
  if (!changed.length && selfReason) throw new ForbiddenError(selfReason);
  if (!changed.length && lockedReason) throw new ExpenseError(lockedReason);
  if (changed.length) await store().upsertMany(changed);
  // 묶인 정산 줄: 지급완료 → 지급완료, 지급취소 → 지급요청
  let lines = 0, lineSkipped = 0;
  if (touchesLines) {
    const refs = changed.flatMap((v) => v.links ?? []);
    if (refs.length) { const r = await payLines(refs, { payStatus: action === "pay" ? "paid" : "requested", date: day }, FROM_VOUCHER); lines = r.updated; lineSkipped = r.skipped; }
  }
  return { updated: changed.length, skipped, lines, lineSkipped, locked: lockedCodes.length, ...(lockedReason ? { lockedCodes, lockedReason } : {}), self: selfCodes.length, ...(selfReason ? { selfCodes, selfReason } : {}) };
}

/** 거래처 등록부의 지급 계좌(이름이 같은 거래처) */
const bankInfoByPartner = async () => new Map((await listPartners()).filter((p) => p.bankInfo).map((p) => [p.name, p.bankInfo] as const));

/**
 * 지급 내역에서 고른 줄 → 결의서. 거래처와 화폐가 같은 줄끼리 한 장으로 묶고, 그 줄들을 ‘지급요청’으로 올린다.
 * 이미 다른 결의서에 묶인 줄, 지급완료된 줄, 마감된 정산의 줄은 건너뛴다.
 * 사용계정은 설정의 ‘정산 지급 결의서의 계정’ → 계정과목 목록의 ‘행사경비’ → 목록의 첫 줄 순으로 정한다(`settlementAccount`).
 */
export async function createVouchersFromLines(refs: { settlementId: string; lineId: string }[], writer: string, date: string) {
  const [all, settlements, banks, accounts] = await Promise.all([store().list(), listSettlements(), bankInfoByPartner(), loadAccounts()]);
  const linked = voucherCodeByLine(all);
  const byId = new Map(settlements.map((s) => [s.id, s] as [string, Settlement]));
  const groups = new Map<string, { payee: string; currency: "KRW" | "JPY"; krw: number; foreign: number; links: { settlementId: string; lineId: string }[]; codes: Set<string>; cats: Set<string> }>();
  let skipped = 0;
  for (const ref of refs) {
    const s = byId.get(ref.settlementId), l = s?.lines.find((x) => x.id === ref.lineId);
    if (!s || !l || s.closed || l.category === "income" || l.payStatus === "paid" || linked.has(lineKey(ref))) { skipped++; continue; }
    const payee = l.supplier.trim() || "(거래처 미지정)", key = `${payee}|${l.currency}`;
    const g = groups.get(key) ?? { payee, currency: l.currency, krw: 0, foreign: 0, links: [], codes: new Set<string>(), cats: new Set<string>() };
    g.krw += lineKrw(l); g.foreign += lineForeign(l); g.links.push(ref); g.codes.add(s.code); g.cats.add(CATEGORY_LABEL[l.category]);
    groups.set(key, g);
  }
  const now = nowIso(), taken = new Set<string>();
  const created = [...groups.values()].map((g) => {
    const code = nextCode(all, date, taken); taken.add(code);
    const codes = [...g.codes].sort();
    return tidy({
      id: newId("vch"), code, date, status: "draft", account: accounts.settlement, payee: g.payee, summary: `${[...g.cats].join("·")} ${g.links.length}건 (${codes.slice(0, 3).join(", ")}${codes.length > 3 ? ` 외 ${codes.length - 3}` : ""})`,
      currency: g.currency, foreignAmount: g.currency === "JPY" ? g.foreign : undefined, amountKrw: g.krw, payMethod: "transfer", bankInfo: banks.get(g.payee), links: g.links, settlementCodes: codes,
      writer, createdAt: now, updatedAt: now,
    } as ExpenseVoucher);
  });
  if (created.length) { await store().upsertMany(created); await payLines(created.flatMap((v) => v.links ?? []), { payStatus: "requested", date }, FROM_VOUCHER); }
  return { created: created.length, lines: created.reduce((a, v) => a + (v.links?.length ?? 0), 0), skipped, codes: created.map((v) => v.code) };
}
