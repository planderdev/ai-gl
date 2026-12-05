import { weekdayLabel } from "@/lib/pricing/date";

/** 예약 문서의 종류·주소·날짜 표기. 클라이언트 컴포넌트(정산 상세)에서도 쓰므로 저장소를 읽는 모듈을 가져오지 않는다 */
export const DOC_KINDS = ["confirm", "itinerary"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export const DOC_LABEL: Record<DocKind, string> = { confirm: "예약 확정서", itinerary: "여행 일정표" };
/** key = 예약번호 또는 정산 id */
export const docHref = (key: string, doc: DocKind = "confirm") => `/bookings/docs/${encodeURIComponent(key)}${doc === "confirm" ? "" : `?doc=${doc}`}`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** 2026-12-18 → "2026년 12월 18일 (금)" */
export const fullDay = (iso: string) => (DAY.test(iso) ? `${Number(iso.slice(0, 4))}년 ${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일 (${weekdayLabel(iso)})` : "");
/** 2026-12-18 → "12/18 (금)" */
export const shortDay = (iso: string) => (DAY.test(iso) ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))} (${weekdayLabel(iso)})` : "");

/** 예약 현황 › 고른 예약의 하단 상세 탭 */
export const DETAIL_TABS = ["sale", "party", "money", "costs", "arrange", "log"] as const;
export type DetailTab = (typeof DETAIL_TABS)[number];
export const DETAIL_TAB_LABEL: Record<DetailTab, string> = { sale: "판매요금", party: "예약 일행", money: "입금 · 환불", costs: "지급 항목", arrange: "라운딩 · 숙박", log: "변경 이력" };
export const REFUND_LABEL = { none: "없음", requested: "환불 요청", done: "환불 완료" } as const;

/**
 * 환불할 취소 예약: 취소됐고 환불 완료가 아닌데 환불을 요청했거나 받은 돈이 있는 건.
 * 환불 현황의 ‘환불할 것’과 첫 화면의 할 일이 같은 조건을 쓴다(건수와 목록이 어긋나지 않게).
 */
export const needsRefund = (t: { status: string; refundStatus: "none" | "requested" | "done"; paidAmount: number }) => t.status === "cancelled" && t.refundStatus !== "done" && (t.refundStatus === "requested" || t.paidAmount > 0);
