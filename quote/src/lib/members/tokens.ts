import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * 회원 쪽 서명 쿠키(로그인 세션 · 카카오 로그인 진행 값 · 가입 대기 값).
 * 관리자 세션(`lib/auth/session.ts`)과 같은 비밀값에서 **용도마다 다른 열쇠**를 만들어 쓴다 →
 * 회원 쿠키의 값을 관리자 세션 쿠키로 넣어도, 관리자 세션 값을 회원 쿠키로 넣어도 서명이 맞지 않는다. 용도끼리도 서로 통하지 않는다.
 * 운영에서는 비밀값(`AUTH_SECRET` 또는 `CRAWLER_API_KEY`)이 없으면 회원 로그인을 열지 않는다(개발용 기본값은 로컬에서만).
 */
export type TokenPurpose = "session" | "state" | "join";
const secret = () => process.env.AUTH_SECRET || process.env.CRAWLER_API_KEY || (process.env.NODE_ENV === "production" ? "" : "aigl-dev-secret");
export const memberSecretReady = () => !!secret();
const keyOf = (purpose: TokenPurpose) => createHmac("sha256", secret()).update(`sgl-member|v1|${purpose}`).digest();
const sign = (purpose: TokenPurpose, payload: string) => createHmac("sha256", keyOf(purpose)).update(payload).digest();

export function signToken(purpose: TokenPurpose, data: Record<string, unknown>, ttlMs: number): string {
  const payload = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + ttlMs }), "utf8").toString("base64url");
  return `${payload}.${sign(purpose, payload).toString("base64url")}`;
}
/** 서명 · 기한이 맞을 때만 내용을 돌려준다 */
export function readToken<T extends object>(purpose: TokenPurpose, token: string | undefined | null): (T & { exp: number }) | null {
  if (!token || token.length > 2000 || !memberSecretReady()) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const want = sign(purpose, parts[0]), got = Buffer.from(parts[1], "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const v = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as T & { exp: number };
    return v && typeof v === "object" && typeof v.exp === "number" && v.exp > Date.now() ? v : null;
  } catch { return null; }
}
export const randomKey = (bytes = 24) => randomBytes(bytes).toString("base64url");
/** 길이가 달라도 시간 차이로 새지 않게 비교한다 */
export function sameText(a: string, b: string) {
  const x = createHmac("sha256", "cmp").update(a).digest(), y = createHmac("sha256", "cmp").update(b).digest();
  return timingSafeEqual(x, y);
}
