/**
 * 고객 사이트 회원(카카오 로그인) — 화면 · 서버 · 관리자 화면이 같이 쓰는 이름과 문구.
 * 클라이언트 컴포넌트도 들여오므로 서버 전용 코드(저장소 · 쿠키 · 열쇠)를 여기에 두지 않는다.
 */
export const MEMBER_COLLECTION = "members";
/** 가입 화면의 개인정보 동의 문구(수집 항목 · 이용 목적)를 바꾸면 올린다. 가입할 때 본 버전이 회원 기록에 남는다 */
export const MEMBER_CONSENT_VERSION = "member-2026-12-25.1";
export const MEMBER_CONSENT_ITEMS = "이름, 휴대폰 번호, 카카오 회원번호, 카카오 닉네임";
export const MEMBER_CONSENT_PURPOSE = "회원 가입 · 로그인, 회원 등급 관리, 예약 · 상담 안내 연락";
/** 보유 기간 문장의 기본값. 설정 › 고객 사이트 › 회원 로그인의 ‘회원 정보 보유 기간(동의 문구)’ 칸에 적으면 그 문장이 보인다 */
export const MEMBER_RETENTION_DEFAULT = "회원 탈퇴 시까지";
export const memberRetention = (v: unknown) => String(v ?? "").trim().slice(0, 80) || MEMBER_RETENTION_DEFAULT;

export const MEMBER_GRADES: [string, string][] = [["normal", "일반"], ["vip", "VIP"]];
export const MEMBER_STATUS: [string, string][] = [["active", "정상"], ["blocked", "이용 정지"]];
/** 회원에게 보이는 등급 이름 */
export const memberGradeLabel = (grade: unknown) => (grade === "vip" ? "VIP 회원" : "일반 회원");

/** 관리자 화면에서 고칠 수 없는 칸(카카오 로그인 · 가입 때 서버가 적는다). 저장 요청에 실려 와도 기존 값을 지킨다 */
export const MEMBER_LOCKED_FIELDS = ["kakao_id", "nickname", "session_key", "consent_version", "consent_at", "consent_retention", "last_login_at", "created_at"] as const;

export const MEMBER_PATHS = { login: "/sgl/login", join: "/sgl/join", me: "/sgl/me", start: "/api/public/sgl/auth/kakao/start", callback: "/api/public/sgl/auth/kakao/callback" } as const;

/**
 * 로그인 뒤 돌아갈 곳을 적어 두는 쿠키. 머리줄 · 푸터의 ‘로그인’을 누를 때 보고 있던 화면의 주소(경로 + 쿼리)를 브라우저가 적는다.
 * 카카오에서 취소했다가 다시 시도해도, 처음이라 가입 화면을 거쳐도 그 화면으로 돌아간다. 로그인 · 가입이 끝나면 지운다.
 * 브라우저가 적는 값이라 서버는 믿지 않고 `safeNext` 로 거른다(고객 화면 주소만).
 */
export const MEMBER_RETURN_COOKIE = "sgl_return";
export const MEMBER_RETURN_MAX_AGE = 30 * 60;
/** 돌아갈 곳으로 적지 않는 화면(로그인 · 가입 자신) */
export const isAuthScreen = (path: string) => path.startsWith(MEMBER_PATHS.login) || path.startsWith(MEMBER_PATHS.join);

/** 로그인 화면이 주소의 `?e=` 로 보여 주는 안내. 모르는 값은 보여 주지 않는다 */
export const LOGIN_NOTICE: Record<string, string> = {
  cancel: "카카오 로그인이 취소되었어요. 다시 시도해 주세요.",
  state: "로그인 시간이 지났거나 다른 창에서 시작한 로그인이에요. 다시 시도해 주세요.",
  fail: "카카오 로그인 중 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.",
  blocked: "이용이 정지된 회원이에요. 고객센터로 문의해 주세요.",
  join: "가입 시간이 지났어요. 카카오 로그인을 다시 진행해 주세요.",
};
/** 내 정보 화면이 주소의 `?e=` 로 보여 주는 안내(회원 탈퇴 확인이 끝나지 못한 때) */
export const ME_NOTICE: Record<string, string> = {
  cancel: "카카오 확인이 취소되어 탈퇴하지 않았어요.",
  state: "확인 시간이 지나 탈퇴하지 않았어요. 다시 시도해 주세요.",
  account: "로그인한 회원과 다른 카카오 계정으로 확인되어 탈퇴하지 않았어요.",
  fail: "카카오 연결을 끊지 못해 탈퇴하지 않았어요. 잠시 뒤 다시 시도해 주세요.",
};
