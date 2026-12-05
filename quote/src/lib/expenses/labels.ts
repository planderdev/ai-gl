import type { ExpenseVoucher, VoucherStatus } from "@/types";

/** 지출결의서 표시용 상수(화면·서버 공용, 저장소를 읽지 않는다) */
export const VOUCHER_STATUS_LABEL: Record<VoucherStatus, string> = { draft: "작성", submitted: "결재상신", approved: "결재완료", paid: "지급완료" };
export const VOUCHER_STATUSES: VoucherStatus[] = ["draft", "submitted", "approved", "paid"];
export const VOUCHER_CHIP: Record<VoucherStatus, string> = { draft: "admin-chip admin-chip--gray", submitted: "admin-chip admin-chip--warning", approved: "admin-chip", paid: "admin-chip admin-chip--success" };
export const PAY_METHOD_LABEL: Record<ExpenseVoucher["payMethod"], string> = { transfer: "계좌이체", card: "카드", cash: "현금" };
/** 사용계정 기본 목록(직접 적어도 된다) */
export const ACCOUNTS = ["행사경비", "임차료", "복리후생비", "광고선전비", "통신비", "소모품비", "지급수수료", "여비교통비", "접대비", "세금과공과", "기타"];

/** 정산 줄을 가리키는 키(`정산 id:줄 id`). 결의서의 `links` 와 지급 내역 화면이 같은 키를 쓴다 */
export const lineKey = (l: { settlementId: string; lineId: string }) => `${l.settlementId}:${l.lineId}`;
/** 정산 줄(`lineKey`) → 묶인 결의번호. 결의서에 묶인 줄은 결의서로만 지급 상태를 바꾼다(서버의 `payLines` 가 건너뛰고 지급 내역 화면은 같은 계산으로 미리 잠근다) */
export const voucherCodeByLine = (vouchers: Pick<ExpenseVoucher, "code" | "links">[]) => new Map(vouchers.flatMap((v) => (v.links ?? []).map((l) => [lineKey(l), v.code] as const)));
/** 결의서에 묶여 있어 직접 바꾸지 못한 이유 문구. voucherCodes: 걸린 결의번호, lines: 걸린 줄 수 */
export function linkedLockMessage(voucherCodes: string[], lines = 1) {
  const codes = [...new Set(voucherCodes)].sort();
  const names = codes.length ? `(${codes.slice(0, 3).join(", ")}${codes.length > 3 ? ` 외 ${codes.length - 3}장` : ""})` : "";
  return `지출결의서${names}에 묶인 ${lines > 1 ? `${lines}줄` : "줄"}입니다. 지급 상태는 회계관리 › 지출결의서에서 바꾸세요(지급처리 · 지급취소 · 작성 단계의 결의서를 지우면 미지급).`;
}

/** 결의서가 묶인 정산 가운데 마감된 것의 id. 마감된 정산은 줄을 바꿀 수 없으므로, 그 결의서는 지급처리·지급취소·삭제를 하지 않는다(서버가 막고 화면은 같은 계산으로 미리 잠근다) */
export const closedLinksOf = (v: Pick<ExpenseVoucher, "links">, closed: { has(id: string): boolean }) => [...new Set((v.links ?? []).map((l) => l.settlementId))].filter((id) => closed.has(id));
/** 마감 때문에 넘기지 못한 이유 문구. settlementCodes: 걸린 정산번호, vouchers: 걸린 결의서 장수 */
export function closedLockMessage(settlementCodes: string[], vouchers = 1) {
  const codes = [...new Set(settlementCodes)].sort();
  const names = codes.length ? `(${codes.slice(0, 3).join(", ")}${codes.length > 3 ? ` 외 ${codes.length - 3}건` : ""})` : "";
  return `마감된 정산${names}에 묶인 결의서${vouchers > 1 ? ` ${vouchers}장` : ""}입니다. 먼저 정산 마감을 취소하세요.`;
}
