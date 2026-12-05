import type { BankDeposit } from "@/types";

/** 은행 입금 표시용 계산(화면·서버 공용, 저장소를 읽지 않는다) */
export const matchedOf = (d: Pick<BankDeposit, "matches">) => d.matches.reduce((a, m) => a + m.amount, 0);
/** 연결 상태: 기타 입금 / 미연결 / 일부 연결 / 연결 완료 */
export type DepositState = "open" | "partial" | "done" | "etc";
export const depositState = (d: Pick<BankDeposit, "kind" | "matches" | "amount">): DepositState => (d.kind === "etc" ? "etc" : !d.matches.length ? "open" : matchedOf(d) < d.amount ? "partial" : "done");
export const DEPOSIT_STATE_LABEL: Record<DepositState, string> = { open: "미연결", partial: "일부 연결", done: "연결 완료", etc: "기타 입금" };
export const DEPOSIT_STATE_CHIP: Record<DepositState, string> = { open: "admin-chip admin-chip--warning", partial: "admin-chip", done: "admin-chip admin-chip--success", etc: "admin-chip admin-chip--gray" };
