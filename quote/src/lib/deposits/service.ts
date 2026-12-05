import type { BankDeposit, SettlementReceipt } from "@/types";
import { collection, newId, nowIso } from "@/lib/store/collection";
import { getSettlement, updateSettlement } from "@/lib/settlements/service";
import { matchedOf } from "./labels";
export * from "./labels";

/**
 * 은행 입금 저장소(컬렉션 `bank-deposits`, 한 파일).
 * 통장에 들어온 돈을 적어 두고 정산과 ‘연결’하면 그 정산의 입금 내역에 한 줄이 생긴다(입금 줄 id 는 rc_dp_<입금 id>_<순번>).
 * 한 건을 여러 정산에 나눠 연결할 수 있고, 연결을 풀면 정산의 입금 줄도 지워진다. 마감된 정산에는 연결하지 못한다.
 */
const store = () => collection<BankDeposit>("bank-deposits");
export class DepositError extends Error {}

export const listDeposits = async () => (await store().list()).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
const tidy = (d: BankDeposit): BankDeposit => { const o = { ...d } as Record<string, unknown>; for (const k of ["bank", "memo"]) if (!o[k]) delete o[k]; return o as unknown as BankDeposit; };

export type DepositInput = Pick<BankDeposit, "date" | "depositor" | "amount"> & Partial<Pick<BankDeposit, "bank" | "memo" | "kind">>;
export async function createDeposits(rows: DepositInput[], user: string) {
  const now = nowIso();
  const items = rows.map((r) => tidy({ id: newId("dp"), date: r.date, bank: r.bank, depositor: r.depositor, amount: r.amount, kind: r.kind ?? "booking", matches: [], memo: r.memo, createdBy: user, createdAt: now, updatedAt: now }));
  if (items.length) await store().upsertMany(items);
  return items;
}
export async function updateDeposit(id: string, patch: Partial<DepositInput>): Promise<BankDeposit | null> {
  const cur = await store().get(id);
  if (!cur) return null;
  const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<DepositInput>;
  if (cur.matches.length && (clean.amount !== undefined || clean.date !== undefined || clean.kind === "etc")) throw new DepositError("정산과 연결된 입금은 금액·날짜·구분을 고칠 수 없습니다. 먼저 연결을 푸세요.");
  return store().upsert(tidy({ ...cur, ...clean, id, updatedAt: nowIso() }));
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
    const receipt: SettlementReceipt = { id: `rc_dp_${cur.id}_${++seq}`, date: cur.date, amount: p.amount, method: "bank", memo: `은행 입금${cur.depositor ? ` · ${cur.depositor}` : ""}` };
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
