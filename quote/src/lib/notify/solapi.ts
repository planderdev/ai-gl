import { createHmac, randomBytes } from "node:crypto";

/**
 * 솔라피(Solapi) 카카오 알림톡 발송 — 서버 전용. 키는 환경 변수에만 둔다(`SOLAPI_API_KEY` · `SOLAPI_API_SECRET`).
 * - 인증: `Authorization: HMAC-SHA256 apiKey=…, date=…, salt=…, signature=…` — signature = HMAC-SHA256(date + salt, API Secret) 의 hex.
 * - 발송: `POST /messages/v4/send-many/detail` `{ messages: [{ to, type: "ATA", kakaoOptions: { pfId, templateId, variables, disableSms } }] }`.
 *   접수에 실패한 건은 응답의 `failedMessageList` 에 온다. **접수됨 ≠ 도착**: 카카오 전달 결과는 솔라피 콘솔에서 본다.
 * - 대체 문자는 보내지 않는다(`disableSms: true`) — 카카오톡을 쓰지 않는 번호에는 아무것도 가지 않는다.
 * - 전화번호 · 키 · 응답 본문을 로그에 남기지 않는다. 돌려주는 코드는 영문 · 숫자만 남긴 짧은 값이다.
 */
const API = "https://api.solapi.com";
/** 시험용 주소(로컬 가짜 서버). 운영 빌드에서는 읽지 않는다 */
const base = () => (process.env.NODE_ENV !== "production" && process.env.SOLAPI_API_URL?.trim()) || API;
const env = (k: string) => process.env[k]?.trim() ?? "";

export const solapiReady = () => !!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET"));

export interface AlimtalkMessage { to: string; templateId: string; variables: Record<string, string> }
export type AlimtalkResult = { ok: true } | { ok: false; code: string };

function authHeader() {
  const date = new Date().toISOString(), salt = randomBytes(16).toString("hex");
  const signature = createHmac("sha256", env("SOLAPI_API_SECRET")).update(date + salt).digest("hex");
  return `HMAC-SHA256 apiKey=${env("SOLAPI_API_KEY")}, date=${date}, salt=${salt}, signature=${signature}`;
}
const code = (v: unknown, fallback: string) => String(v ?? "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 40) || fallback;
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/**
 * 한 번의 요청으로 여러 번호에 보낸다. 같은 요청 안의 `to` 는 서로 달라야 한다(같은 번호에 두 템플릿을 보낼 때는 요청을 나눈다).
 * 실패해도 던지지 않고 건별 결과를 돌려준다.
 */
export async function sendAlimtalk(pfId: string, messages: AlimtalkMessage[], sender = ""): Promise<AlimtalkResult[]> {
  if (!messages.length) return [];
  const all = (c: string): AlimtalkResult[] => messages.map(() => ({ ok: false, code: c }));
  if (!solapiReady() || !pfId) return all("not_configured");
  const from = digits(sender); // 발신번호(선택). 대체 문자를 끄고 보내므로 없어도 되지만, 솔라피가 요구하면 설정에 적은 값을 싣는다
  const body = { messages: messages.map((m) => ({ to: m.to, ...(from ? { from } : {}), type: "ATA", kakaoOptions: { pfId, templateId: m.templateId, variables: m.variables, disableSms: true } })) };
  try {
    const res = await fetch(`${base()}/messages/v4/send-many/detail`, { method: "POST", headers: { Authorization: authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000), cache: "no-store" });
    const j = (await res.json().catch(() => null)) as { errorCode?: unknown; failedMessageList?: { to?: unknown; statusCode?: unknown }[] } | null;
    if (!res.ok) return all(code(j?.errorCode, `http_${res.status}`));
    const failed = new Map<string, string>();
    for (const f of Array.isArray(j?.failedMessageList) ? j.failedMessageList : []) failed.set(digits(f?.to), code(f?.statusCode, "failed"));
    return messages.map((m) => (failed.has(m.to) ? { ok: false, code: failed.get(m.to)! } : { ok: true }));
  } catch (e) {
    return all(e instanceof Error && e.name === "TimeoutError" ? "timeout" : "network");
  }
}
