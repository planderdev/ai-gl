import type { ExpenseVoucher, VoucherStatus } from "@/types";

/** 지출결의서 표시용 상수(화면·서버 공용, 저장소를 읽지 않는다) */
export const VOUCHER_STATUS_LABEL: Record<VoucherStatus, string> = { draft: "작성", submitted: "결재상신", approved: "결재완료", paid: "지급완료" };
export const VOUCHER_STATUSES: VoucherStatus[] = ["draft", "submitted", "approved", "paid"];
export const VOUCHER_CHIP: Record<VoucherStatus, string> = { draft: "admin-chip admin-chip--gray", submitted: "admin-chip admin-chip--warning", approved: "admin-chip", paid: "admin-chip admin-chip--success" };
export const PAY_METHOD_LABEL: Record<ExpenseVoucher["payMethod"], string> = { transfer: "계좌이체", card: "카드", cash: "현금" };
/** 사용계정 기본 목록(직접 적어도 된다) */
export const ACCOUNTS = ["행사경비", "임차료", "복리후생비", "광고선전비", "통신비", "소모품비", "지급수수료", "여비교통비", "접대비", "세금과공과", "기타"];

/** 문구에 넣는 번호 묶음: `(A, B, C 외 2장)`. 번호가 없으면 빈 글자 */
const codeNames = (list: string[], unit: string) => { const codes = [...new Set(list)].sort(); return codes.length ? `(${codes.slice(0, 3).join(", ")}${codes.length > 3 ? ` 외 ${codes.length - 3}${unit}` : ""})` : ""; };
/** 결의서를 지울 수 있는 ‘작성’ 단계까지 되돌리는 순서(지급취소·결재취소는 관리자) */
export const VOUCHER_UNDO_PATH = "지급완료면 지급취소 → 결재완료면 결재취소 → 결재상신이면 반려";

/**
 * 본인이 결재상신한 결의서인가. me 는 지금 계정의 로그인 아이디 — 관리자 지정 전이거나 로그인 없는 요청이면 빈 값으로 넘겨 규칙을 적용하지 않는다.
 * 상신한 계정이 남아 있지 않은 결의서(이 규칙을 넣기 전에 올린 것)는 가릴 수 없어 막지 않는다. 서버(`setVoucherStatus`)가 막고 화면은 같은 계산으로 미리 잠근다.
 */
export const selfSubmitted = (v: Pick<ExpenseVoucher, "submittedById">, me: string | null | undefined) => !!me && !!v.submittedById && v.submittedById === me;
/** 본인이 올린 결의서라 결재완료하지 못한 이유 문구 */
export const selfApproveMessage = (vouchers = 1) => `본인이 결재상신한 결의서${vouchers > 1 ? ` ${vouchers}장은` : "는"} 결재완료할 수 없습니다. 다른 관리자가 결재하거나, 반려한 뒤 다른 계정이 다시 상신해야 합니다.`;

/** 정산 줄을 가리키는 키(`정산 id:줄 id`). 결의서의 `links` 와 지급 내역 화면이 같은 키를 쓴다 */
export const lineKey = (l: { settlementId: string; lineId: string }) => `${l.settlementId}:${l.lineId}`;
/** 정산 줄(`lineKey`) → 묶인 결의번호. 결의서에 묶인 줄은 결의서로만 지급 상태를 바꾼다(서버의 `payLines` 가 건너뛰고 지급 내역 화면은 같은 계산으로 미리 잠근다) */
export const voucherCodeByLine = (vouchers: Pick<ExpenseVoucher, "code" | "links">[]) => new Map(vouchers.flatMap((v) => (v.links ?? []).map((l) => [lineKey(l), v.code] as const)));
/** 결의서에 묶여 있어 직접 바꾸지 못한 이유 문구. voucherCodes: 걸린 결의번호, lines: 걸린 줄 수 */
export function linkedLockMessage(voucherCodes: string[], lines = 1) {
  return `지출결의서${codeNames(voucherCodes, "장")}에 묶인 ${lines > 1 ? `${lines}줄` : "줄"}입니다. 지급 상태는 회계 › 지출결의서에서 바꾸세요(지급처리 · 지급취소 · 작성 단계의 결의서를 지우면 미지급).`;
}
/**
 * 결의서에 묶인 줄이 없어지는 일을 막은 이유 문구(서버가 막고, 정산 상세 화면은 같은 계산으로 미리 잠근다).
 * what — line: 줄 지우기, reload: 원가 가져오기(새 원가에 그 줄이 없음), settlement: 정산 삭제
 */
export function linkedRemoveMessage(voucherCodes: string[], what: "line" | "reload" | "settlement" = "line") {
  const names = codeNames(voucherCodes, "장");
  const head = what === "settlement" ? `지출결의서${names}에 묶인 줄이 있어 이 정산을 지울 수 없습니다.`
    : what === "reload" ? `지출결의서${names}에 묶인 줄이 새 원가에는 없어(구분·거래처·내역이 달라짐) 원가를 다시 가져올 수 없습니다.`
    : `지출결의서${names}에 묶인 줄은 지울 수 없습니다.`;
  return `${head} 먼저 회계 › 지출결의서에서 그 결의서를 작성 단계로 되돌려 지우세요(${VOUCHER_UNDO_PATH}).`;
}

/** 결의서가 묶인 정산 가운데 마감된 것의 id. 마감된 정산은 줄을 바꿀 수 없으므로, 그 결의서는 지급처리·지급취소·삭제를 하지 않는다(서버가 막고 화면은 같은 계산으로 미리 잠근다) */
export const closedLinksOf = (v: Pick<ExpenseVoucher, "links">, closed: { has(id: string): boolean }) => [...new Set((v.links ?? []).map((l) => l.settlementId))].filter((id) => closed.has(id));
/** 마감 때문에 넘기지 못한 이유 문구. settlementCodes: 걸린 정산번호, vouchers: 걸린 결의서 장수 */
export function closedLockMessage(settlementCodes: string[], vouchers = 1) {
  return `마감된 정산${codeNames(settlementCodes, "건")}에 묶인 결의서${vouchers > 1 ? ` ${vouchers}장` : ""}입니다. 먼저 정산 마감을 취소하세요.`;
}
