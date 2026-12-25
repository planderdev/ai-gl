import { cache } from "react";
import type { NextResponse } from "next/server";
import { nowLocal } from "@/lib/cms/service";
import { formatPhone } from "@/lib/sgl/config";
import { siteBase } from "@/lib/site-url";
import { recordCollection } from "@/lib/store/collection";
import { removeLinks } from "./links";
import { isAuthScreen, MEMBER_COLLECTION, MEMBER_CONSENT_VERSION, MEMBER_PATHS, MEMBER_RETURN_COOKIE } from "./labels";
import { randomKey, readToken, signToken } from "./tokens";

/**
 * 고객 사이트 회원. 카카오 로그인으로만 만들어진다(관리자 화면에서 새로 등록하지 않는다).
 * id 는 카카오 회원번호에서 만든다(`k<번호>`) → 같은 카카오 계정은 한 건만 생기고(동시에 두 번 가입해도), 목록을 훑지 않고 바로 읽는다.
 * 카카오 토큰은 저장하지 않는다. 이름 · 휴대폰 번호는 회원이 직접 적은 값이다(본인 인증 없음).
 */
export interface Member {
  id: string;
  kakao_id: string;
  nickname: string;          // 카카오 닉네임(로그인할 때마다 맞춘다)
  name: string;
  phone: string;             // 010-1234-5678
  status: "active" | "blocked";
  grade: "normal" | "vip";   // 관리자가 바꾼다(연회비 확인 뒤 VIP)
  vip_since: string;
  session_key: string;       // 로그인 쿠키에 함께 담는 값. 탈퇴 뒤 다시 가입하면 바뀌어 예전 쿠키가 통하지 않는다
  consent_version: string;
  consent_at: string;
  consent_retention: string; // 가입할 때 회원이 본 보유 기간 문장
  last_login_at: string;
  admin_memo: string;
  created_at: string;
  updated_at: string;
}
const store = () => recordCollection<Member>(`cms-${MEMBER_COLLECTION}`);
export const memberIdOf = (kakaoId: string) => `k${kakaoId}`;
export const getMember = (id: string) => (/^k\d{1,20}$/.test(id) ? store().get(id) : Promise.resolve(null));
export const getMemberByKakao = (kakaoId: string) => getMember(memberIdOf(kakaoId));

/** 가입. 같은 카카오 계정으로 이미 가입돼 있으면(두 번 눌렀거나 다른 창에서 먼저 끝냄) 그 회원을 그대로 돌려준다 — 적어 둔 내용을 덮어쓰지 않는다 */
export async function joinMember(input: { kakaoId: string; nickname: string; name: string; phone: string; retention: string }): Promise<Member> {
  const at = nowLocal();
  const m: Member = {
    id: memberIdOf(input.kakaoId), kakao_id: input.kakaoId, nickname: input.nickname, name: input.name, phone: formatPhone(input.phone),
    status: "active", grade: "normal", vip_since: "", session_key: randomKey(9),
    consent_version: MEMBER_CONSENT_VERSION, consent_at: at, consent_retention: input.retention,
    last_login_at: at, admin_memo: "", created_at: at, updated_at: at,
  };
  if (await store().createIfAbsent(m)) return m;
  const existing = await store().get(m.id);
  if (!existing) throw new Error("member_join_conflict");
  return existing;
}
/** 로그인할 때: 마지막 로그인 시각과 닉네임을 맞춘다 */
export async function touchLogin(m: Member, nickname: string): Promise<Member> {
  const at = nowLocal();
  return store().upsert({ ...m, nickname: nickname || m.nickname, last_login_at: at, updated_at: at });
}
export async function updateProfile(m: Member, input: { name: string; phone: string }): Promise<Member> {
  return store().upsert({ ...m, name: input.name, phone: formatPhone(input.phone), updated_at: nowLocal() });
}
/** 회원 탈퇴. 마이페이지에 담아 둔 예약 · 문의 목록(`member-links`)을 먼저 지운다 — 예약 · 문의 기록 자체는 회원과 따로라 남는다 */
export async function removeMember(id: string) { await removeLinks(id); await store().remove(id); }

/* ---------- 쿠키 ---------- */
export const MEMBER_COOKIE = "sgl_member", STATE_COOKIE = "sgl_oauth", JOIN_COOKIE = "sgl_join";
const SESSION_DAYS = 30, STATE_MINUTES = 10, JOIN_MINUTES = 30;
const cookieBase = () => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/" });
export const clearCookie = (res: NextResponse, name: string) => { res.cookies.set(name, "", { ...cookieBase(), maxAge: 0 }); };

export function setMemberSession(res: NextResponse, m: Member) {
  res.cookies.set(MEMBER_COOKIE, signToken("session", { id: m.id, k: m.session_key }, SESSION_DAYS * 86400_000), { ...cookieBase(), maxAge: SESSION_DAYS * 86400 });
}
export type AuthPurpose = "login" | "leave";
export interface AuthState { s: string; n: string; p: AuthPurpose }
export function setAuthState(res: NextResponse, state: AuthState) {
  res.cookies.set(STATE_COOKIE, signToken("state", { ...state }, STATE_MINUTES * 60_000), { ...cookieBase(), maxAge: STATE_MINUTES * 60 });
}
export interface JoinPending { k: string; nick: string; n: string }
export function setJoinPending(res: NextResponse, pending: JoinPending) {
  res.cookies.set(JOIN_COOKIE, signToken("join", { ...pending }, JOIN_MINUTES * 60_000), { ...cookieBase(), maxAge: JOIN_MINUTES * 60 });
}
const cookieValue = async (name: string) => { const { cookies } = await import("next/headers"); return (await cookies()).get(name)?.value; };
export const readAuthState = async () => readToken<AuthState>("state", await cookieValue(STATE_COOKIE));
export const readJoinPending = async () => readToken<JoinPending>("join", await cookieValue(JOIN_COOKIE));
/**
 * 로그인 뒤 돌아갈 곳: 주소의 `next` 가 있으면 그것, 없으면 ‘로그인’을 누를 때 적어 둔 쿠키(`sgl_return`).
 * 둘 다 브라우저가 보낸 값이라 `safeNext` 로 거른다.
 */
export async function returnTo(next: unknown): Promise<string> {
  if (typeof next === "string" && next) return safeNext(next);
  const raw = (await cookieValue(MEMBER_RETURN_COOKIE)) ?? "";
  let v = raw;
  if (/^%2f/i.test(raw)) { try { v = decodeURIComponent(raw); } catch { v = ""; } }
  return safeNext(v);
}
export const clearReturn = (res: NextResponse) => { res.cookies.set(MEMBER_RETURN_COOKIE, "", { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 0 }); };

/**
 * 지금 로그인한 회원. 쿠키의 서명 · 기한을 본 뒤 회원 기록을 읽어 확인한다 → 탈퇴했거나 관리자가 지웠거나 이용 정지된 회원의 쿠키는 통하지 않는다.
 * 쿠키가 없는 방문자는 저장소를 읽지 않는다. 한 번의 렌더(레이아웃 · 페이지)에서는 한 번만 읽는다.
 */
export const currentMember = cache(async (): Promise<Member | null> => {
  const t = readToken<{ id: string; k: string }>("session", await cookieValue(MEMBER_COOKIE));
  if (!t || typeof t.id !== "string" || typeof t.k !== "string") return null;
  const m = await getMember(t.id);
  return m && m.status !== "blocked" && m.session_key === t.k ? m : null;
});

/* ---------- 주소 ---------- */
/**
 * 카카오 로그인을 주고받는 주소의 앞부분. `SITE_URL` 이 있으면 그 주소(운영: https://ai-gl.ai), 없으면(로컬) 요청이 들어온 주소.
 * 카카오 앱에 등록한 Redirect URI 와 글자까지 같아야 하고, 쿠키가 호스트마다 따로라 시작과 돌아오는 곳이 같은 호스트여야 한다.
 */
/** 요청이 실제로 들어온 호스트(프록시 뒤에서는 전달된 호스트) */
export const requestHost = (req: Request) => req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host") || new URL(req.url).host;
export function authOrigin(req: Request) {
  if (process.env.SITE_URL?.trim()) return siteBase().origin;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || new URL(req.url).protocol.replace(":", "");
  return `${proto === "https" ? "https" : "http"}://${requestHost(req)}`;
}
export const callbackUrl = (req: Request) => `${authOrigin(req)}${MEMBER_PATHS.callback}`;
/**
 * 로그인 뒤에 돌아갈 곳. 고객 화면의 주소(`/` · `/sgl/…`)만 받는다 — 다른 사이트 · 관리자 화면 · API 주소는 내 정보 화면으로 바꾼다.
 * 로그인 · 가입 화면으로 돌아가면 돌게 되므로 그것도 뺀다.
 */
export function safeNext(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  if (!s || s.length > 600 || /[\\\u0000-\u001f\s]/.test(s)) return MEMBER_PATHS.me;
  if (s !== "/" && !/^\/sgl\/[A-Za-z0-9\-._~%/?&=+:@,!]*$/.test(s)) return MEMBER_PATHS.me;
  if (isAuthScreen(s)) return MEMBER_PATHS.me;
  return s;
}
/** 쿠키로 사람을 알아보는 POST 는 같은 사이트의 화면에서 온 요청만 받는다(다른 사이트가 대신 보내는 요청을 막는다) */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try { const host = new URL(origin).host; return host === requestHost(req) || host === new URL(req.url).host; } catch { return false; }
}
