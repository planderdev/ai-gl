import type { Permission } from "@/lib/auth/roles";

/**
 * 머리줄 알림 — 지금 누군가 손대야 하는 일. 화면(클라이언트)과 서버가 함께 쓰므로 저장소를 읽는 모듈을 가져오지 않는다.
 * 새로 알릴 일이 생기면 여기에 더하고 `service.ts` 의 `count` 에서 센다.
 */
export const ALERT_KEYS = ["inquiries", "vip", "bookings", "vouchers"] as const;
export type AlertKey = (typeof ALERT_KEYS)[number];
export interface AlertDef {
  key: AlertKey;
  label: string; // 머리줄에 보이는 짧은 이름
  what: string; // 풍선 설명의 앞부분(“… N건”)
  unit: string;
  icon: string;
  href: string; // 건수를 받기 전의 기본 주소
  perm?: Permission; // 이 권한이 있는 사람에게만 보인다(그 사람이 처리할 일일 때)
}
export const ALERTS: AlertDef[] = [
  { key: "inquiries", label: "새 문의", what: "아직 상담을 시작하지 않은 신규 문의", unit: "건", icon: "ri-customer-service-2-line", href: "/mng/inquiries?status=new" },
  { key: "vip", label: "VIP 신청", what: "아직 안내하지 않은 신규 VIP 가입 신청", unit: "건", icon: "ri-vip-crown-line", href: "/mng/cms/vip-applications?status=new" },
  { key: "bookings", label: "예약 대기", what: "결제(입금 확인)를 기다리는 예약", unit: "건", icon: "ri-calendar-check-line", href: "/mng/bookings/status?status=pending" },
  { key: "vouchers", label: "결재", what: "결재를 기다리는 지출결의서", unit: "장", icon: "ri-file-paper-2-line", href: "/mng/expenses?status=submitted", perm: "voucher.approve" },
];
/** 화면에서 처리할 일을 바꾼 뒤 이 이름의 window 이벤트를 보내면 머리줄이 건수를 바로 다시 받는다 */
export const ALERTS_CHANGED = "aigl:alerts-changed";
/** 건수는 세지 못했으면 null(화면은 숫자를 비워 둔다 — 0 으로 보이지 않게) */
export interface AlertItem { key: AlertKey; n: number | null; href: string }
