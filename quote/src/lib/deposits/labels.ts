import type { BankDeposit } from "@/types";

/** 은행 입금 표시용 계산(화면·서버 공용, 저장소를 읽지 않는다) */
export const matchedOf = (d: Pick<BankDeposit, "matches">) => d.matches.reduce((a, m) => a + m.amount, 0);
/** 연결 상태: 기타 입금 / 미연결 / 일부 연결 / 연결 완료 */
export type DepositState = "open" | "partial" | "done" | "etc";
export const depositState = (d: Pick<BankDeposit, "kind" | "matches" | "amount">): DepositState => (d.kind === "etc" ? "etc" : !d.matches.length ? "open" : matchedOf(d) < d.amount ? "partial" : "done");
export const DEPOSIT_STATE_LABEL: Record<DepositState, string> = { open: "미연결", partial: "일부 연결", done: "연결 완료", etc: "기타 입금" };
export const DEPOSIT_STATE_CHIP: Record<DepositState, string> = { open: "admin-chip admin-chip--warning", partial: "admin-chip", done: "admin-chip admin-chip--success", etc: "admin-chip admin-chip--gray" };

/**
 * 같은 입금인지 견주는 키: 입금일 · 입금자(앞뒤 공백 제거, 빈 값끼리도 같다) · 금액이 모두 같으면 같은 입금으로 본다.
 * 화면(등록 · 붙여넣기 미리 보기 · 수정)과 서버(`createDeposits` · `updateDeposit`)가 같은 키를 쓴다.
 */
export type DepositLike = { date: string; depositor?: string | null; amount: number };
export const depositKey = (d: DepositLike) => JSON.stringify([d.date, (d.depositor ?? "").trim(), d.amount]);
/** 목록에서 같은 입금의 건수. exceptId: 고치는 중인 그 입금은 뺀다 */
export const sameDepositCount = (list: (DepositLike & { id?: string })[], d: DepositLike, exceptId?: string) => { const k = depositKey(d); return list.filter((x) => (!exceptId || x.id !== exceptId) && depositKey(x) === k).length; };
/**
 * 여러 줄(붙여넣기)의 줄마다 중복 표시. existing: 이미 등록된 입금 가운데 같은 것의 건수, batch: 같이 보낸 줄 가운데 앞줄과 같음.
 * 같은 줄이 여럿이면 첫 줄만 중복이 아니다(이미 등록된 입금과 같으면 첫 줄부터 중복).
 */
export interface DuplicateMark { existing: number; batch: boolean }
export function markDuplicates(existing: DepositLike[], rows: DepositLike[]): DuplicateMark[] {
  const had = new Map<string, number>(), seen = new Set<string>();
  for (const d of existing) { const k = depositKey(d); had.set(k, (had.get(k) ?? 0) + 1); }
  return rows.map((row) => { const k = depositKey(row), mark = { existing: had.get(k) ?? 0, batch: seen.has(k) }; seen.add(k); return mark; });
}
export const isDuplicate = (m: DuplicateMark) => m.existing > 0 || m.batch;
/** 같은 입금이 있어 등록 · 수정을 멈춘 이유 문구(서버가 409 로 돌려준다. 화면은 이 문구 뒤에 ‘그래도 등록할까요?’를 붙여 묻는다) */
export const duplicateMessage = (same: number) => `같은 입금이 이미 ${same}건 있습니다(입금일 · 입금자 · 금액이 같음).`;
/** 여러 줄을 보냈는데 모두 중복이라 한 건도 등록하지 못한 이유 문구 */
export const allDuplicateMessage = (rows: number) => `보낸 ${rows}줄이 모두 중복이라 등록하지 않았습니다(입금일 · 입금자 · 금액이 같은 입금이 이미 있거나 보낸 줄끼리 같음). 그래도 넣으려면 미리 보기에서 그 줄의 ‘포함’을 고르세요.`;
/** 여러 줄 가운데 중복이라 건너뛴 줄이 있을 때의 안내 문구(응답의 `skippedReason`) */
export const skippedDuplicateNote = (skipped: number) => `중복 ${skipped}줄은 건너뛰었습니다(입금일 · 입금자 · 금액이 같은 입금이 이미 있거나 보낸 줄끼리 같음).`;
