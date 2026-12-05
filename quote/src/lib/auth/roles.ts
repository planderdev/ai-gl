/**
 * 계정별 역할과 권한(화면·서버 공용, 환경 변수·쿠키를 읽지 않는다).
 * 역할은 담당자 < 정산·회계 책임자 < 관리자 순서이고, 위 역할은 아래 역할이 하는 일을 모두 할 수 있다.
 * 누가 어느 역할인지는 `access.ts` 가 환경 변수 `LOGIN_ROLES` 에서 읽는다.
 */
export type Role = "staff" | "manager" | "admin";
export const ROLES: Role[] = ["staff", "manager", "admin"];
export const ROLE_LABEL: Record<Role, string> = { staff: "담당자", manager: "정산·회계 책임자", admin: "관리자" };
const RANK: Record<Role, number> = { staff: 0, manager: 1, admin: 2 };

/** 역할로 막는 일. 새로 막을 일이 생기면 여기에 더하고, 서버(서비스·API·페이지)에서 `assertCan` 으로 검사한다 */
export type Permission = "voucher.approve" | "voucher.pay" | "settlement.stage" | "profit.view" | "logs.view" | "masters.write";
const RULES: Record<Permission, { min: Role; what: string }> = {
  "voucher.approve": { min: "manager", what: "지출결의서 결재완료는" },
  "voucher.pay": { min: "manager", what: "지출결의서 지급처리·지급취소는" },
  "settlement.stage": { min: "manager", what: "정산확정·정산마감(취소 포함)과 확정된 정산의 삭제는" },
  "profit.view": { min: "manager", what: "수익 현황·수지계산서는" },
  "logs.view": { min: "admin", what: "로그인 이력은" },
  "masters.write": { min: "admin", what: "기준정보(거래처·부서·직원) 등록·수정·삭제는" },
};

/** 요청한 사람. name 은 기록에 남기는 이름, note 는 적어 둔 역할을 적용하지 못한 이유 */
export interface Actor { id: string; name: string; role: Role; note?: string }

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
