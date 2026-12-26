import { allowedIds, currentUser, displayName, hasOwnPassword, isAllowedId, normId } from "./session";
import { ForbiddenError, assertCan, canActor, type Actor, type Permission } from "./roles";
import { grantsOf } from "./grants";

/**
 * 계정 → 역할(서버 전용). 관리자 아이디를 환경 변수 `LOGIN_ADMIN_IDS`(콤마 구분, `LOGIN_ALLOWED_IDS` 와 같은 형식)에 적는다. 나머지 계정은 담당자다.
 * 적용되는 관리자가 한 명도 없으면 ‘관리자 지정 전’이다: 역할을 넣기 전처럼 모든 계정(크롤러 키 요청 포함)이 관리자로 동작하고 화면에 그 사실을 알린다.
 * 다만 관리자를 지정해야만 열리는 일(`roles.ts` 의 `named` — 현지 현금 수취)은 그동안 아무에게도 열리지 않는다.
 * 역할은 세션 쿠키에 넣지 않고 요청마다 다시 읽으므로, 값을 바꿔 배포하면 다시 로그인하지 않아도 적용된다.
 * 담당자 계정에는 관리자가 열어 준 일(`grants.ts`, 설정 › 계정 권한)을 함께 싣는다 — 이것도 요청마다 다시 읽는다(바꾸면 몇 초 안에 적용).
 */
const norm = normId;
const listed = () => [...new Set((process.env.LOGIN_ADMIN_IDS ?? "").split(",").map(norm).filter(Boolean))];

/**
 * 이 아이디로는 계정 주인만 로그인할 수 있는가. 공용 비밀번호(APP_PASSWORD)를 여럿이 쓰면 남의 아이디로도 로그인할 수 있어 역할이 뜻을 잃는다.
 * 개별 비밀번호(LOGIN_ACCOUNTS)가 있거나, 공용 비밀번호를 쓰는 허용 계정이 이 계정 하나뿐일 때만 참이다.
 */
function soleLogin(id: string) {
  if (hasOwnPassword(id)) return true;
  if (!process.env.APP_PASSWORD) return false;
  const shared = allowedIds().filter((x) => !hasOwnPassword(x));
  return shared.length === 1 && shared[0] === id;
}
/** 관리자로 적힌 아이디가 실제로 적용되는가: 로그인할 수 있는 계정이고, 운영에서는 주인만 로그인할 수 있어야 한다(로컬 개발은 적힌 대로) */
const usable = (id: string) => isAllowedId(id) && (process.env.NODE_ENV !== "production" || soleLogin(id));
/**
 * 이 계정에 기능을 열어 줄 수 있는가(열어 준 일이 적용되는가). 관리자 지정과 같은 기준이다:
 * 공용 비밀번호를 여럿이 쓰는 계정은 남이 그 아이디로 로그인할 수 있어, 그 계정에 연 기능은 비밀번호를 아는 모두에게 열린 셈이 된다.
 */
export const grantApplies = (id: string) => usable(norm(id));

const NOT_APPLIED = "관리자로 적혀 있지만 적용되지 않았습니다. 다른 계정과 같은 비밀번호를 쓰기 때문입니다. 이 계정의 개별 비밀번호(LOGIN_ACCOUNTS)를 만들어야 합니다.";

/** 역할 설정 상태. pending 이면 관리자 지정 전(모든 계정이 관리자로 동작), notice 는 화면에 보여 줄 안내 */
export function roleSetup(): { admins: string[]; pending: boolean; notice?: string } {
  const all = listed(), admins = all.filter(usable);
  if (admins.length) return { admins, pending: false };
  return {
    admins, pending: true,
    notice: all.length
      ? "관리자 지정 전입니다. LOGIN_ADMIN_IDS 에 적은 계정이 적용되지 않아(로그인 허용 계정이 아니거나 다른 계정과 같은 비밀번호를 씁니다) 지금은 모든 계정이 관리자 권한으로 동작합니다(현지 현금 수취 기록만 관리자를 지정할 때까지 아무에게도 보이지 않습니다). 관리자 계정의 개별 비밀번호(LOGIN_ACCOUNTS)를 만들면 적용됩니다."
      : "관리자 지정 전입니다. 지금은 모든 계정이 관리자 권한으로 동작합니다(현지 현금 수취 기록만 관리자를 지정할 때까지 아무에게도 보이지 않습니다). 환경 변수 LOGIN_ADMIN_IDS 에 관리자 아이디를 넣으면 나머지 계정은 담당자가 됩니다.",
  };
}

/** 로그인한 사람과 역할. 세션 쿠키가 없는 요청(크롤러 키)은 관리자 지정 전에만 관리자로 통과하고, 지정 뒤에는 null(역할 없음)이다 */
export async function currentActor(): Promise<Actor | null> {
  const s = await currentUser(), setup = roleSetup();
  if (!s) return setup.pending ? { id: "", name: "관리자", role: "admin", pending: true } : null;
  const id = norm(s.name), who = { id, name: displayName(s.name) || "관리자" };
  if (setup.pending) return { ...who, role: "admin", pending: true };
  if (setup.admins.includes(id)) return { ...who, role: "admin" };
  const grants = usable(id) ? await grantsOf(id) : []; // 관리자가 이 계정에 열어 준 일(담당자에게만 · 관리자 지정 뒤에만 본다)
  return { ...who, role: "staff", ...(grants.length ? { grants } : {}), ...(listed().includes(id) ? { note: NOT_APPLIED } : {}) };
}

/** 페이지(서버 컴포넌트)용: 권한이 없으면 403 화면(`forbidden.tsx`)으로 넘긴다 */
export async function requirePage(perm: Permission): Promise<Actor> {
  const actor = await currentActor();
  if (!actor || !canActor(actor, perm)) { const { forbidden } = await import("next/navigation"); forbidden(); }
  return actor!;
}
/** API 라우트용: 권한이 없으면 ForbiddenError(→ 403) */
export async function requireActor(perm: Permission): Promise<Actor> {
  const actor = await currentActor();
  assertCan(actor, perm);
  return actor;
}
/**
 * API 라우트용: **로그인한 세션**의 요청만 통과시킨다(연동 키 `x-api-key` 로 들어온 요청은 거절 — 403).
 * 여권 정보처럼 ‘누가 봤는지’를 남겨야 하는 일에 쓴다. 역할은 가리지 않는다(담당자도 통과).
 */
export async function requireSession(what = "이 일은"): Promise<Actor> {
  const actor = await sessionActor();
  if (!actor) throw new ForbiddenError(`${what} 로그인한 계정으로만 할 수 있습니다(연동 키로는 열리지 않습니다).`);
  return actor;
}
/** 로그인한 세션의 요청이면 그 사람, 아니면 null(연동 키 요청 · 비로그인). 던지지 않는다 — 세션에만 더 실어 줄 것이 있을 때 쓴다(수배서의 여권번호) */
export async function sessionActor(): Promise<Actor | null> {
  const [user, actor] = await Promise.all([currentUser(), currentActor()]);
  return user && actor ? actor : null;
}
