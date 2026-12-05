import type { LoginLog } from "@/types";
import { collection, newId, nowIso } from "@/lib/store/collection";

/** 로그인 이력(컬렉션 `login-logs`). 최근 1,000건만 남긴다. 비밀번호는 어떤 경우에도 적지 않는다 */
const store = () => collection<LoginLog>("login-logs");
const KEEP = 1000;

export const listLoginLogs = async () => (await store().list()).sort((a, b) => b.at.localeCompare(a.at));
export async function recordLogin(e: { name: string; ok: boolean; reason?: string; ip?: string; ua?: string }) {
  const item: LoginLog = { id: newId("lg"), at: nowIso(), name: e.name.slice(0, 40), ok: e.ok, ...(e.reason ? { reason: e.reason } : {}), ...(e.ip ? { ip: e.ip.slice(0, 60) } : {}), ...(e.ua ? { ua: e.ua.slice(0, 300) } : {}) };
  const all = await store().list();
  if (all.length >= KEEP) await store().replaceAll([...all.sort((a, b) => b.at.localeCompare(a.at)).slice(0, KEEP - 1), item]);
  else await store().upsert(item);
}
/** 요청에서 접속 주소·브라우저를 꺼내 기록한다. 기록이 실패하거나 늦어도 로그인은 막지 않는다 */
export async function recordLoginFrom(req: Request, e: { name: string; ok: boolean; reason?: string }) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || undefined;
  await Promise.race([recordLogin({ ...e, ip, ua: req.headers.get("user-agent") ?? undefined }).catch((err) => console.error("[login-log] 기록 실패", err)), new Promise((r) => setTimeout(r, 1500))]);
}
/** User-Agent → "Chrome · macOS" */
export function browserOf(ua?: string) {
  if (!ua) return "";
  const b = /Edg\//.test(ua) ? "Edge" : /Whale\//.test(ua) ? "Whale" : /SamsungBrowser\//.test(ua) ? "Samsung Internet" : /KAKAOTALK/i.test(ua) ? "카카오톡" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /curl|node|python/i.test(ua) ? "스크립트" : "기타";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${b} · ${os}` : b;
}
