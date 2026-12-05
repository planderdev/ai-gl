import type { LoginLog } from "@/types";
import { getSiteSettings } from "@/lib/cms/service";
import { collection, newId, nowIso, readDocStrict } from "@/lib/store/collection";

/**
 * 로그인 이력(컬렉션 `login-logs`). 비밀번호는 어떤 경우에도 적지 않는다.
 * 보관 기간은 설정 › 기본 설정의 ‘로그인 이력 보관 일수’(`login_log_keep_days`)를 따른다. 기록을 더할 때 그보다 오래된 것을 지운다.
 * 건수로는 자르지 않되, 한 파일이 끝없이 커지지 않도록 안전 상한(20,000건)을 넘으면 오래된 것부터 지운다.
 */
const store = () => collection<LoginLog>("login-logs");
export const LOG_KEEP_DEFAULT = 365, LOG_KEEP_MIN = 30, LOG_KEEP_MAX = 1825;
export const LOG_HARD_CAP = 20_000;
const DAY_MS = 86_400_000;

/** 설정 값 → 보관 일수. 비었거나 30~1825 사이의 정수가 아니면 365 */
export function keepDaysOf(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isInteger(n) && n >= LOG_KEEP_MIN && n <= LOG_KEEP_MAX ? n : LOG_KEEP_DEFAULT;
}
/** 화면에 보여 줄 보관 일수(설정을 읽지 못하면 기본값) */
export const loginLogKeepDays = async () => keepDaysOf((await getSiteSettings()).login_log_keep_days);
/** 지울 때 쓸 보관 일수. 설정을 읽지 못하면 null — 그때는 기간으로 지우지 않는다(짧은 기본값으로 넘어가 이력이 지워지면 안 된다) */
async function keepDaysForPrune(): Promise<number | null> {
  try { return keepDaysOf((await readDocStrict<Record<string, unknown>>("cms-settings"))?.login_log_keep_days); }
  catch (e) { console.error("[login-log] 보관 일수 설정을 읽지 못해 이번에는 오래된 기록을 지우지 않습니다", e); return null; }
}
/**
 * 남길 기록(순수 함수): 보관 기간이 지난 것과, 안전 상한을 넘는 오래된 것을 뺀다. keepDays 가 null 이면 기간으로는 빼지 않는다.
 * 일시를 읽을 수 없는 기록은 기간으로 지우지 않는다.
 */
export function pruneLogs(list: LoginLog[], keepDays: number | null, now: number): LoginLog[] {
  const cutoff = keepDays == null ? null : now - keepDays * DAY_MS;
  const fresh = cutoff == null ? list : list.filter((l) => { const t = Date.parse(l.at); return Number.isNaN(t) || t >= cutoff; });
  return fresh.length > LOG_HARD_CAP ? [...fresh].sort((a, b) => b.at.localeCompare(a.at)).slice(0, LOG_HARD_CAP) : fresh;
}

export const listLoginLogs = async () => (await store().list()).sort((a, b) => b.at.localeCompare(a.at));
export async function recordLogin(e: { name: string; ok: boolean; reason?: string; ip?: string; ua?: string }) {
  const item: LoginLog = { id: newId("lg"), at: nowIso(), name: e.name.slice(0, 40), ok: e.ok, ...(e.reason ? { reason: e.reason } : {}), ...(e.ip ? { ip: e.ip.slice(0, 60) } : {}), ...(e.ua ? { ua: e.ua.slice(0, 300) } : {}) };
  const [all, keepDays] = await Promise.all([store().list(), keepDaysForPrune()]);
  const kept = pruneLogs([...all, item], keepDays, Date.now());
  // 지울 것이 없으면 한 건만 더한다(전체를 다시 쓰지 않는다)
  if (kept.length === all.length + 1) await store().upsert(item);
  else await store().replaceAll(kept);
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
