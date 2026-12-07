/**
 * 계정별 역할과 권한(화면·서버 공용, 환경 변수·쿠키를 읽지 않는다).
 * 역할은 담당자 < 관리자 두 단계이고, 관리자는 담당자가 하는 일을 모두 할 수 있다.
 * 누가 관리자인지는 `access.ts` 가 환경 변수 `LOGIN_ADMIN_IDS` 에서 읽는다.
 */
export type Role = "staff" | "admin";
export const ROLES: Role[] = ["staff", "admin"];
export const ROLE_LABEL: Record<Role, string> = { staff: "담당자", admin: "관리자" };
const RANK: Record<Role, number> = { staff: 0, admin: 1 };

/** 역할로 막는 일. 새로 막을 일이 생기면 여기에 더하고, 서버(서비스·API·페이지)에서 `assertCan` 으로 검사한다 */
export type Permission = "voucher.approve" | "voucher.pay" | "line.pay" | "settlement.stage" | "profit.view" | "logs.view" | "masters.write" | "localfee.view";
const RULES: Record<Permission, { min: Role; what: string }> = {
  "voucher.approve": { min: "admin", what: "지출결의서 결재완료·결재취소는" },
  "voucher.pay": { min: "admin", what: "지출결의서 지급처리·지급취소는" },
  "line.pay": { min: "admin", what: "정산 줄을 지급완료로 바꾸거나 지급완료를 되돌리는 일은" }, // 지급 내역 · 정산 상세에서 줄을 직접 처리할 때(결의서에 묶인 줄은 voucher.pay)
  "settlement.stage": { min: "admin", what: "정산확정·정산마감(취소 포함)과 확정된 정산의 삭제는" },
  "profit.view": { min: "admin", what: "수익 현황·수지계산서와 정산 건별 총경비·수익은" }, // 정산 현황 · 상세 · 정산서 엑셀에서 총경비 · 수익 · 수익률을 가린다(지급 줄 하나하나는 담당자도 본다)
  "logs.view": { min: "admin", what: "로그인 이력은" },
  "masters.write": { min: "admin", what: "부서·직원의 등록·수정·삭제와 거래처의 수정·삭제는" }, // 거래처 등록(새로 만들기)은 담당자도 한다
  "localfee.view": { min: "admin", what: "현지 현금 수취 기록을 보고 고치는 일은" }, // 문의 진행 화면의 숨은 칸과 현지 현금 수취 현황(히든 메뉴). 매출에 넣지 않는 금액이라 관리자에게만 보낸다
};

/**
 * 요청한 사람. id 는 로그인 아이디(소문자, 크롤러 키 요청은 빈 값), name 은 기록에 남기는 이름, note 는 관리자로 적혀 있는데도 적용하지 못한 이유.
 * pending 은 ‘관리자 지정 전’(역할을 넣기 전처럼 모든 계정이 관리자로 동작)이라는 표시다 — 사람을 가려서 막는 규칙(본인이 올린 결의서 결재 금지)은 이때 적용하지 않는다.
 */
export interface Actor { id: string; name: string; role: Role; note?: string; pending?: boolean }

export const can = (role: Role | null | undefined, perm: Permission) => !!role && RANK[role] >= RANK[RULES[perm].min];
/** “…만 할 수 있습니다” 한 줄(버튼 설명에도 쓴다) */
export const whoCan = (perm: Permission) => `${RULES[perm].what} ${ROLES.filter((r) => RANK[r] >= RANK[RULES[perm].min]).map((r) => ROLE_LABEL[r]).join(" 또는 ")}만 할 수 있습니다.`;

/** 권한이 없어 거절한 요청. API 는 403 과 이 문구를 돌려준다 */
export class ForbiddenError extends Error {}
export function denyMessage(actor: Actor | null | undefined, perm: Permission) {
  if (!actor) return `${whoCan(perm)} 로그인한 계정으로 다시 시도하세요.`;
  return `${whoCan(perm)} 지금 계정(${actor.name})은 ${ROLE_LABEL[actor.role]}입니다.${actor.note ? ` ${actor.note}` : ""}`;
}
export function assertCan(actor: Actor | null | undefined, perm: Permission): asserts actor is Actor {
  if (!actor || !can(actor.role, perm)) throw new ForbiddenError(denyMessage(actor, perm));
}
