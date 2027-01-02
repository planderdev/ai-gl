/**
 * 계정별 역할과 권한(화면·서버 공용, 환경 변수·쿠키를 읽지 않는다).
 * 역할은 담당자 < 관리자 두 단계이고, 관리자는 담당자가 하는 일을 모두 할 수 있다.
 * 누가 관리자인지는 `access.ts` 가 환경 변수 `LOGIN_ADMIN_IDS` 에서 읽는다.
 * 담당자마다 맡은 일이 달라서(2026-12-26 사용자 요청) 관리자만 하던 일을 **계정별로 하나씩 열어 줄 수 있다**: 열어 준 일은 `Actor.grants` 에 실려 오고
 * (저장은 `grants.ts`, 화면은 설정 › 계정 권한), 권한 검사는 역할과 함께 그것을 본다(`canActor`).
 */
export type Role = "staff" | "admin";
export const ROLES: Role[] = ["staff", "admin"];
export const ROLE_LABEL: Record<Role, string> = { staff: "담당자", admin: "관리자" };
const RANK: Record<Role, number> = { staff: 0, admin: 1 };

/** 역할로 막는 일. 새로 막을 일이 생기면 여기에 더하고, 서버(서비스·API·페이지)에서 `assertCan` 으로 검사한다 */
export type Permission = "voucher.approve" | "voucher.pay" | "line.pay" | "settlement.stage" | "profit.view" | "logs.view" | "masters.write" | "localfee.view" | "notify.manage" | "agent.manage" | "privacy.manage" | "access.manage";
/**
 * named: 관리자를 **지정한 뒤에만** 열리는 일. ‘관리자 지정 전’에는 모든 계정이 관리자로 동작하지만, 이 표시가 있는 일은 그때 아무에게도 열리지 않는다
 * (숨겨야 하는 기록을 모든 계정이 보게 되는 일을 막는다 — 2026-12-08 사용자 결정, 현지 현금 수취).
 * fixed: 계정별로 열어 줄 수 없는 일(관리자만 한다). 지금은 ‘기능을 열어 주는 일’ 자체 하나다 — 열어 줄 수 있으면 담당자가 스스로 권한을 넓힌다.
 * label · group · desc 는 설정 › 계정 권한 화면에 보이는 이름 · 묶음 · 설명이다.
 */
const RULES: Record<Permission, { min: Role; what: string; named?: boolean; fixed?: boolean; label: string; group: string; desc: string }> = {
  "voucher.approve": { min: "admin", what: "지출결의서 결재완료·결재취소는", label: "결의서 결재", group: "회계", desc: "지출결의서를 결재완료하거나 결재취소합니다. 본인이 결재상신한 결의서는 본인이 결재완료할 수 없습니다." },
  "voucher.pay": { min: "admin", what: "지출결의서 지급처리·지급취소는", label: "결의서 지급", group: "회계", desc: "결재완료된 지출결의서를 지급처리하거나 지급취소합니다. 묶인 정산 줄도 함께 바뀝니다." },
  "line.pay": { min: "admin", what: "정산 줄을 지급완료로 바꾸거나 지급완료를 되돌리는 일은", label: "정산 줄 지급", group: "회계", desc: "정산의 지급 줄을 지급완료로 바꾸거나 되돌리고, 지급완료된 줄을 고치거나 지웁니다." }, // 지급 내역 · 정산 상세에서 줄을 직접 처리할 때(결의서에 묶인 줄은 voucher.pay)
  "settlement.stage": { min: "admin", what: "정산확정·정산마감(취소 포함)과 확정된 정산의 삭제는", label: "정산 확정 · 마감", group: "정산", desc: "정산을 확정 · 마감하거나 그 취소를 하고, 확정된 정산을 지웁니다." },
  "profit.view": { min: "admin", what: "수익 현황·수지계산서와 정산 건별 총경비·수익은", label: "수익 보기", group: "정산", desc: "수익 현황 · 수지계산서와 정산 건별 총경비 · 수익 · 수익률을 봅니다(화면 · 미리 보기 · 엑셀)." }, // 정산 현황 · 상세 · 정산서 엑셀에서 총경비 · 수익 · 수익률을 가린다(지급 줄 하나하나는 담당자도 본다)
  "logs.view": { min: "admin", what: "로그인 이력은", label: "로그인 이력", group: "기준정보", desc: "누가 언제 어디서 로그인했는지(아이디 · 접속 주소)와 실패한 시도를 봅니다." },
  "masters.write": { min: "admin", what: "부서·직원의 등록·수정·삭제와 거래처의 수정·삭제는", label: "부서 · 직원 · 거래처 수정", group: "기준정보", desc: "부서 · 직원을 등록 · 수정 · 삭제하고 거래처를 수정 · 삭제합니다(거래처 등록은 누구나 합니다)." }, // 거래처 등록(새로 만들기)은 담당자도 한다
  "localfee.view": { min: "admin", what: "현지 현금 수취 기록을 보고 고치는 일은", named: true, label: "현지 현금 수취", group: "상담", desc: "현지에서 현금으로 받은 금액의 기록을 보고 고칩니다(메뉴 · 문의 진행의 카드 · 현황 화면)." }, // 문의 진행 화면의 숨은 칸과 현지 현금 수취 현황(히든 메뉴). 매출에 넣지 않는 금액이라 관리자에게만 보낸다. 관리자 지정 전에는 아무에게도 보이지 않는다
  "notify.manage": { min: "admin", what: "알림 설정을 바꾸고 알림톡을 시험 발송하는 일은", label: "알림 설정", group: "설정", desc: "문의 접수 알림톡의 설정을 바꾸고 시험 발송합니다." }, // 설정 › 알림 설정의 저장과 시험 발송(2026-12-08 사용자 결정). 보는 일은 누구나
  "agent.manage": { min: "admin", what: "에이전트 설정(AI 채팅 켜기 · AI 로 보내는 범위 · 하루 한도)을 바꾸는 일은", label: "에이전트 설정", group: "설정", desc: "업무 에이전트의 AI 채팅 켜기 · AI 로 보내는 범위 · 하루 한도를 바꿉니다." }, // 설정 › 에이전트 설정의 저장. 고객 정보가 AI 사업자에게 나가는 범위를 정하는 스위치라 관리자만 바꾼다(관리자 지정 전에는 모든 계정). 보는 일 · 채팅을 쓰는 일은 누구나
  "privacy.manage": { min: "admin", what: "개인정보처리방침 글과 시행일을 고치는 일은", label: "개인정보처리방침", group: "설정", desc: "고객 사이트에 보이는 개인정보처리방침 글과 시행일을 고칩니다." }, // 설정 › 고객 사이트 › 개인정보처리방침 두 칸의 저장(2027-01-02 사용자 결정 — Manyfast 답). 보는 일은 누구나. 관리자 지정 전에는 모든 계정(notify.manage 와 같다)
  "access.manage": { min: "admin", what: "계정별로 기능을 열어 주거나 닫는 일은", named: true, fixed: true, label: "계정 권한", group: "설정", desc: "담당자 계정에 기능을 열어 주거나 닫습니다." }, // 설정 › 계정 권한. 관리자를 지정한 뒤에만 열리고(지정 전에는 모든 계정이 관리자라 열어 줄 것이 없다), 다른 계정에 열어 줄 수 없다
};

/**
 * 요청한 사람. id 는 로그인 아이디(소문자, 크롤러 키 요청은 빈 값), name 은 기록에 남기는 이름, note 는 관리자로 적혀 있는데도 적용하지 못한 이유.
 * pending 은 ‘관리자 지정 전’(역할을 넣기 전처럼 모든 계정이 관리자로 동작)이라는 표시다 — 사람을 가려서 막는 규칙(본인이 올린 결의서 결재 금지)은 이때 적용하지 않는다.
 * grants 는 관리자가 이 계정에 열어 준 일이다(담당자에게만 실린다 — `access.ts` 의 `currentActor` 가 `grants.ts` 에서 읽어 싣는다. 요청 값 · 쿠키에서 받지 않는다).
 */
export interface Actor { id: string; name: string; role: Role; note?: string; pending?: boolean; grants?: readonly Permission[] }

/** 권한 이름 전부(정의 순서)와 그 가운데 계정별로 열어 줄 수 있는 것 */
export const PERMISSIONS = Object.keys(RULES) as Permission[];
export const GRANTABLE: readonly Permission[] = PERMISSIONS.filter((p) => !RULES[p].fixed);
export const isGrantable = (p: unknown): p is Permission => typeof p === "string" && (GRANTABLE as readonly string[]).includes(p);
/** 화면에 보일 이름 · 묶음 · 설명(설정 › 계정 권한) */
export const permInfo = (p: Permission) => ({ key: p, label: RULES[p].label, group: RULES[p].group, desc: RULES[p].desc });

/**
 * **역할만** 보고 답한다(열어 준 기능은 모른다). pending = 관리자 지정 전인가(`Actor.pending`) — `named` 인 일은 그때 누구에게도 열리지 않는다.
 * 사람에게 열려 있는지 볼 때는 이 함수가 아니라 `canActor` 를 쓴다(이 함수만 부르면 관리자가 열어 준 계정이 막힌다).
 */
export const can = (role: Role | null | undefined, perm: Permission, pending = false) => !!role && RANK[role] >= RANK[RULES[perm].min] && !(pending && RULES[perm].named);
/**
 * 요청한 사람으로 검사한다: 역할로 되거나, 관리자가 그 계정에 열어 준 일이면 된다. 서버에서는 이 함수나 `assertCan` 을 쓴다.
 * 열어 준 일은 관리자 지정 전에는 보지 않고(그때는 모두 관리자다), `fixed` 인 일은 열어 준 기록이 있어도 열리지 않는다.
 */
export const canActor = (actor: Pick<Actor, "role" | "pending" | "grants"> | null | undefined, perm: Permission) =>
  can(actor?.role, perm, !!actor?.pending) || (!!actor && !actor.pending && !RULES[perm].fixed && !!actor.grants?.includes(perm));
/** 그 사람에게 열려 있는 일 전부. 화면(메뉴)에는 역할 대신 이 목록을 넘긴다 */
export const allowedPerms = (actor: Pick<Actor, "role" | "pending" | "grants"> | null | undefined) => PERMISSIONS.filter((p) => canActor(actor, p));
/** 관리자를 지정하기 전에는 닫혀 있는 일인가 */
export const needsNamedAdmin = (perm: Permission) => !!RULES[perm].named;
const NOT_NAMED = "지금은 관리자 지정 전이라 어느 계정에도 열리지 않습니다. 환경 변수 LOGIN_ADMIN_IDS 에 관리자 아이디를 넣으면 그 계정에만 열립니다.";
/** “…만 할 수 있습니다” 한 줄(버튼 설명에도 쓴다). 열어 줄 수 있는 일은 ‘관리자와 관리자가 열어 준 계정’ */
export const whoCan = (perm: Permission) => `${RULES[perm].what} ${ROLES.filter((r) => RANK[r] >= RANK[RULES[perm].min]).map((r) => ROLE_LABEL[r]).join(" 또는 ")}${RULES[perm].fixed ? "" : "와 관리자가 열어 준 계정"}만 할 수 있습니다.`;
const ASK_ADMIN = "관리자가 설정 › 계정 권한에서 이 계정에 열어 줄 수 있습니다.";

/** 권한이 없어 거절한 요청. API 는 403 과 이 문구를 돌려준다 */
export class ForbiddenError extends Error {}
export function denyMessage(actor: Actor | null | undefined, perm: Permission) {
  if (!actor) return `${whoCan(perm)} 로그인한 계정으로 다시 시도하세요.`;
  if (actor.pending && RULES[perm].named) return `${whoCan(perm)} ${NOT_NAMED}`;
  return `${whoCan(perm)} 지금 계정(${actor.name})은 ${ROLE_LABEL[actor.role]}입니다.${RULES[perm].fixed ? "" : ` ${ASK_ADMIN}`}${actor.note ? ` ${actor.note}` : ""}`;
}
export function assertCan(actor: Actor | null | undefined, perm: Permission): asserts actor is Actor {
  if (!actor || !canActor(actor, perm)) throw new ForbiddenError(denyMessage(actor, perm));
}
