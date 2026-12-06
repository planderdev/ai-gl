import type { BankDeposit, SettlementReceipt } from "@/types";
import { collection, newId, nowIso } from "@/lib/store/collection";
import { getSettlement, updateSettlement } from "@/lib/settlements/service";
import { allDuplicateMessage, depositKey, duplicateMessage, isDuplicate, markDuplicates, matchedOf, sameDepositCount } from "./labels";
export * from "./labels";

/**
 * 은행 입금 저장소(컬렉션 `bank-deposits`, 한 파일).
 * 통장에 들어온 돈을 적어 두고 정산과 ‘연결’하면 그 정산의 입금 내역에 한 줄이 생긴다(입금 줄 id 는 rc_dp_<입금 id>_<순번>).
 * 한 건을 여러 정산에 나눠 연결할 수 있고, 연결을 풀면 정산의 입금 줄도 지워진다. 마감된 정산에는 연결하지 못한다.
 */
const store = () => collection<BankDeposit>("bank-deposits");
export class DepositError extends Error {}
/** 같은 입금(입금일 · 입금자 · 금액)이 있어 멈춤. same: 같은 입금의 건수(여러 줄을 보냈으면 건너뛴 줄 수). API 는 409 + `{ duplicate: same }` 로 돌려준다 */
export class DuplicateDepositError extends DepositError { constructor(message: string, public same: number) { super(message); } }
/** 연결할 때 정산 입금 줄에 넣는 메모 */
const receiptMemo = (depositor: string) => `은행 입금${depositor ? ` · ${depositor}` : ""}`;

export const listDeposits = async () => (await store().list()).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
const tidy = (d: BankDeposit): BankDeposit => { const o = { ...d } as Record<string, unknown>; for (const k of ["bank", "memo"]) if (!o[k]) delete o[k]; return o as unknown as BankDeposit; };

export type DepositInput = Pick<BankDeposit, "date" | "depositor" | "amount"> & Partial<Pick<BankDeposit, "bank" | "memo" | "kind">>;
/**
 * 입금 등록(여러 건 한 번에). 입금일 · 입금자 · 금액이 같은 입금이 이미 있거나 같이 보낸 앞줄과 같은 줄은 **중복**이다(`markDuplicates`).
 * 중복인 줄은 그 줄에 `allowDuplicate` 를 표시해 보낸 것만 넣고 나머지는 건너뛴다(`skipped`).
 * 중복 때문에 한 건도 넣지 못했으면 DuplicateDepositError(409) — 한 줄만 보냈으면 같은 입금이 몇 건인지 알려 준다.
 */
export async function createDeposits(rows: (DepositInput & { allowDuplicate?: boolean })[], user: string) {
  const now = nowIso();
  const marks = markDuplicates(await store().list(), rows);
  const keep = rows.filter((r, i) => !isDuplicate(marks[i]) || r.allowDuplicate);
  const skipped = rows.length - keep.length;
  if (!keep.length && skipped) throw new DuplicateDepositError(rows.length === 1 ? duplicateMessage(marks[0].existing) : allDuplicateMessage(rows.length), rows.length === 1 ? marks[0].existing : skipped);
  const items = keep.map((r) => tidy({ id: newId("dp"), date: r.date, bank: r.bank, depositor: r.depositor, amount: r.amount, kind: r.kind ?? "booking", matches: [], memo: r.memo, createdBy: user, createdAt: now, updatedAt: now }));
  if (items.length) await store().upsertMany(items);
  return { items, skipped };
}
/**
 * 입금 고치기. 정산과 연결된 입금은 금액 · 날짜 · 구분을 바꿀 수 없다(입금자 · 은행 · 메모만).
 * 입금일 · 입금자 · 금액을 바꿔 다른 입금과 같아지면 DuplicateDepositError(409), `allowDuplicate` 를 주면 그대로 고친다.
 * 연결된 입금의 입금자를 고치면 정산 입금 줄의 메모(‘은행 입금 · 입금자’)도 맞춘다(`syncReceiptMemo`).
 */
export async function updateDeposit(id: string, patch: Partial<DepositInput>, opt: { allowDuplicate?: boolean } = {}): Promise<BankDeposit | null> {
  const cur = await store().get(id);
  if (!cur) return null;
  const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<DepositInput>;
  if (cur.matches.length && ((clean.amount !== undefined && clean.amount !== cur.amount) || (clean.date !== undefined && clean.date !== cur.date) || clean.kind === "etc")) throw new DepositError("정산과 연결된 입금은 금액·날짜·구분을 고칠 수 없습니다. 먼저 연결을 푸세요.");
  const next = { ...cur, ...clean, id };
  if (!opt.allowDuplicate && depositKey(next) !== depositKey(cur)) {
    const same = sameDepositCount(await store().list(), next, id);
    if (same) throw new DuplicateDepositError(duplicateMessage(same), same);
  }
  const saved = await store().upsert(tidy({ ...next, updatedAt: nowIso() }));
  if (saved.matches.length && saved.depositor !== cur.depositor) await syncReceiptMemo(saved, cur.depositor);
  return saved;
}
/**
 * 연결된 입금의 입금자가 바뀌면 그 정산의 입금 줄 메모를 새 이름으로 맞춘다(입금 내역은 `updateSettlement` 로만 고친다).
 * 연결할 때 넣은 메모 그대로인 줄만 바꾸고, 사람이 고친 메모와 마감된 정산의 줄은 그대로 둔다.
 */
async function syncReceiptMemo(d: BankDeposit, before: string) {
  const old = receiptMemo(before), memo = receiptMemo(d.depositor);
  for (const sid of new Set(d.matches.map((m) => m.settlementId))) {
    const s = await getSettlement(sid), ids = new Set(d.matches.filter((m) => m.settlementId === sid).map((m) => m.receiptId));
    if (!s || s.closed || !s.receipts.some((r) => ids.has(r.id) && r.memo === old)) continue;
    await updateSettlement(s.id, { receipts: s.receipts.map((r) => (ids.has(r.id) && r.memo === old ? { ...r, memo } : r)) });
  }
}
export async function removeDeposit(id: string) {
  const cur = await store().get(id);
  if (!cur) return false;
  if (cur.matches.length) throw new DepositError("정산과 연결된 입금은 지울 수 없습니다. 먼저 연결을 푸세요.");
  await store().remove(id);
  return true;
}

/** 입금을 정산에 연결(나눠서 여러 정산에 가능). 이미 연결된 금액과 합쳐 입금액을 넘을 수 없다 */
export async function matchDeposit(id: string, parts: { settlementId: string; amount: number }[]) {
  const cur = await store().get(id);
  if (!cur) return null;
  if (cur.kind === "etc") throw new DepositError("기타 입금으로 표시한 건은 연결할 수 없습니다. 구분을 예약 입금으로 바꾸세요.");
  const sum = parts.reduce((a, p) => a + p.amount, 0);
  if (matchedOf(cur) + sum > cur.amount) throw new DepositError(`연결 금액이 입금액을 넘습니다. 남은 금액은 ${(cur.amount - matchedOf(cur)).toLocaleString("ko-KR")}원입니다.`);
  const matches = [...cur.matches];
  let seq = matches.reduce((m, x) => Math.max(m, Number(x.receiptId.split("_").pop()) || 0), 0);
  for (const p of parts) {
    const s = await getSettlement(p.settlementId);
    if (!s) throw new DepositError("정산을 찾지 못했습니다.");
    if (s.closed) throw new DepositError(`${s.code} 은(는) 마감된 정산이라 입금을 넣을 수 없습니다. 먼저 마감을 취소하세요.`);
    const receipt: SettlementReceipt = { id: `rc_dp_${cur.id}_${++seq}`, date: cur.date, amount: p.amount, method: "bank", memo: receiptMemo(cur.depositor) };
    await updateSettlement(s.id, { receipts: [...s.receipts, receipt] });
    matches.push({ settlementId: s.id, code: s.code, amount: p.amount, receiptId: receipt.id });
    await store().upsert(tidy({ ...cur, matches: [...matches], updatedAt: nowIso() })); // 한 건 넣을 때마다 저장해, 중간에 실패해도 넣은 만큼은 맞는다
  }
  return store().get(id);
}
/** 연결 풀기: 정산의 입금 줄을 지운다. receiptId 를 주면 그 한 건만 */
export async function unmatchDeposit(id: string, receiptId?: string) {
  const cur = await store().get(id);
  if (!cur) return null;
  let matches = [...cur.matches];
  for (const m of cur.matches.filter((x) => !receiptId || x.receiptId === receiptId)) {
    const s = await getSettlement(m.settlementId);
    if (s) {
      if (s.closed) throw new DepositError(`${s.code} 은(는) 마감된 정산이라 입금을 뺄 수 없습니다. 먼저 마감을 취소하세요.`);
      if (s.receipts.some((r) => r.id === m.receiptId)) await updateSettlement(s.id, { receipts: s.receipts.filter((r) => r.id !== m.receiptId) });
    }
    matches = matches.filter((x) => x.receiptId !== m.receiptId);
    await store().upsert(tidy({ ...cur, matches: [...matches], updatedAt: nowIso() }));
  }
  return store().get(id);
}
