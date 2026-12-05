import { allowedIds, currentUser, displayName, hasOwnPassword } from "./session";
import { assertCan, can, type Actor, type Permission, type Role } from "./roles";

/**
 * 계정 → 역할(서버 전용). 환경 변수 `LOGIN_ROLES`("아이디:역할" 콤마 구분, 역할은 admin · manager · staff)에서 읽는다.
 * 적지 않은 계정과 알 수 없는 역할은 담당자(staff)다. 역할은 세션 쿠키에 넣지 않고 요청마다 다시 읽으므로, 값을 바꿔 배포하면 다시 로그인하지 않아도 적용된다.
 */
const norm = (id: string) => id.trim().toLowerCase();
const isRole = (v: string): v is Role => v === "admin" || v === "manager" || v === "staff";
const assigned = () => new Map(
  (process.env.LOGIN_ROLES ?? "").split(",").map((s) => s.trim()).filter(Boolean)
    .map((s) => { const i = s.lastIndexOf(":"); return [norm(s.slice(0, i)), s.slice(i + 1).trim().toLowerCase()] as const; })
    .filter((e): e is readonly [string, Role] => !!e[0] && isRole(e[1])),
);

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

/** 운영에서는 주인만 로그인할 수 있는 계정에만 책임자·관리자 역할을 준다(로컬 개발은 적힌 대로) */
export function roleOf(rawId: string): { role: Role; note?: string } {
  const id = norm(rawId), want = assigned().get(id) ?? "staff";
  if (want === "staff" || process.env.NODE_ENV !== "production" || soleLogin(id)) return { role: want };
  return { role: "staff", note: "LOGIN_ROLES 에 적힌 역할은 다른 계정과 같은 비밀번호로 로그인하는 동안 적용되지 않습니다. 이 계정의 개별 비밀번호(LOGIN_ACCOUNTS)를 만들어야 합니다." };
}

/** 로그인한 사람과 역할. 세션 쿠키가 없으면(크롤러 키 요청 등) null */
export async function currentActor(): Promise<Actor | null> {
  const s = await currentUser();
  if (!s) return null;
  return { id: norm(s.name), name: displayName(s.name) || "관리자", ...roleOf(s.name) };
}

/** 페이지(서버 컴포넌트)용: 권한이 없으면 403 화면(`forbidden.tsx`)으로 넘긴다 */
export async function requirePage(perm: Permission): Promise<Actor> {
  const actor = await currentActor();
  if (!actor || !can(actor.role, perm)) { const { forbidden } = await import("next/navigation"); forbidden(); }
  return actor!;
}
/** API 라우트용: 권한이 없으면 ForbiddenError(→ 403) */
export async function requireActor(perm: Permission): Promise<Actor> {
  const actor = await currentActor();
  assertCan(actor, perm);
  return actor;
}
