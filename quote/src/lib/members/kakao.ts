/**
 * 카카오 로그인(REST API). 인가 코드 → 토큰 → 사용자 정보(회원번호 · 닉네임)만 쓴다.
 * 받은 토큰은 그 요청 안에서만 쓰고 저장하지 않는다(탈퇴 때는 다시 카카오 확인을 받아 새 토큰으로 연결을 끊는다).
 * 열쇠: `KAKAO_REST_API_KEY`(필수) · `KAKAO_CLIENT_SECRET`(카카오 앱에서 클라이언트 시크릿이 켜져 있으면 — 기본은 켜짐 — 꼭 넣는다).
 * 시험용 주소(`KAKAO_AUTH_URL` · `KAKAO_API_URL`)는 운영 빌드에서 읽지 않는다 → 열쇠가 다른 서버로 나가지 않는다.
 */
const dev = () => process.env.NODE_ENV !== "production";
const authBase = () => (dev() && process.env.KAKAO_AUTH_URL?.trim()) || "https://kauth.kakao.com";
const apiBase = () => (dev() && process.env.KAKAO_API_URL?.trim()) || "https://kapi.kakao.com";
const restKey = () => process.env.KAKAO_REST_API_KEY?.trim() ?? "";
const clientSecret = () => process.env.KAKAO_CLIENT_SECRET?.trim() ?? "";
export const kakaoKeyReady = () => !!restKey();

/** 카카오 쪽 실패. 기록에는 단계 · HTTP 상태 · 카카오 오류 코드만 남긴다(토큰 · 회원 정보는 적지 않는다) */
export class KakaoError extends Error {
  constructor(public step: "token" | "user" | "unlink", public status: number, public code = "") { super(`kakao_${step}_${status}${code ? `_${code}` : ""}`); }
}
const FORM = { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" };
const TIMEOUT_MS = 8000;

/** reauth: 카카오에 이미 로그인돼 있어도 다시 로그인하게 한다(회원 탈퇴 확인) */
export function kakaoAuthorizeUrl(o: { redirectUri: string; state: string; reauth?: boolean }) {
  const u = new URL("/oauth/authorize", authBase());
  u.searchParams.set("client_id", restKey());
  u.searchParams.set("redirect_uri", o.redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("state", o.state);
  if (o.reauth) u.searchParams.set("prompt", "login");
  return u.toString();
}

/** 인가 코드를 액세스 토큰으로 바꾼다. redirectUri 는 인가 요청 때와 같아야 한다 */
export async function kakaoToken(code: string, redirectUri: string): Promise<string> {
  const body = new URLSearchParams({ grant_type: "authorization_code", client_id: restKey(), redirect_uri: redirectUri, code });
  if (clientSecret()) body.set("client_secret", clientSecret());
  const res = await fetch(new URL("/oauth/token", authBase()), { method: "POST", headers: FORM, body, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null);
  if (!res) throw new KakaoError("token", 0);
  const data = (await res.json().catch(() => ({}))) as { access_token?: unknown; error_code?: unknown };
  if (!res.ok || typeof data.access_token !== "string" || !data.access_token) throw new KakaoError("token", res.status, typeof data.error_code === "string" ? data.error_code : "");
  return data.access_token;
}

export interface KakaoUser { id: string; nickname: string }
export async function kakaoUser(accessToken: string): Promise<KakaoUser> {
  const res = await fetch(new URL("/v2/user/me", apiBase()), { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null);
  if (!res) throw new KakaoError("user", 0);
  const data = (await res.json().catch(() => ({}))) as { id?: unknown; code?: unknown; kakao_account?: { profile?: { nickname?: unknown } }; properties?: { nickname?: unknown } };
  const id = typeof data.id === "number" || typeof data.id === "string" ? String(data.id) : "";
  if (!res.ok || !/^\d{1,20}$/.test(id)) throw new KakaoError("user", res.status, data.code != null ? String(data.code) : "");
  const nick = data.kakao_account?.profile?.nickname ?? data.properties?.nickname;
  return { id, nickname: typeof nick === "string" ? nick.trim().slice(0, 40) : "" };
}

/** 카카오 계정과 이 서비스의 연결을 끊는다(회원 탈퇴). 끊기면 그 사용자의 토큰도 함께 만료된다 */
export async function kakaoUnlink(accessToken: string): Promise<void> {
  const res = await fetch(new URL("/v1/user/unlink", apiBase()), { method: "POST", headers: { ...FORM, Authorization: `Bearer ${accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null);
  if (!res) throw new KakaoError("unlink", 0);
  if (!res.ok) { const data = (await res.json().catch(() => ({}))) as { code?: unknown }; throw new KakaoError("unlink", res.status, data.code != null ? String(data.code) : ""); }
}
