import type { ExpenseVoucher, VoucherStatus } from "@/types";

/** 지출결의서 표시용 상수(화면·서버 공용, 저장소를 읽지 않는다) */
export const VOUCHER_STATUS_LABEL: Record<VoucherStatus, string> = { draft: "작성", submitted: "결재상신", approved: "결재완료", paid: "지급완료" };
export const VOUCHER_STATUSES: VoucherStatus[] = ["draft", "submitted", "approved", "paid"];
export const VOUCHER_CHIP: Record<VoucherStatus, string> = { draft: "admin-chip admin-chip--gray", submitted: "admin-chip admin-chip--warning", approved: "admin-chip", paid: "admin-chip admin-chip--success" };
export const PAY_METHOD_LABEL: Record<ExpenseVoucher["payMethod"], string> = { transfer: "계좌이체", card: "카드", cash: "현금" };
/** 사용계정 기본 목록(직접 적어도 된다) */
export const ACCOUNTS = ["행사경비", "임차료", "복리후생비", "광고선전비", "통신비", "소모품비", "지급수수료", "여비교통비", "접대비", "세금과공과", "기타"];
