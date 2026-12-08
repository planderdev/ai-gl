import { createHmac, randomBytes } from "node:crypto";
import type { AlimtalkLog } from "@/types";
import { getSiteSettings } from "@/lib/cms/service";
import { collection } from "@/lib/store/collection";
import { alimtalkSettings, customerThrottled, customerVariables, isMobile, normalizePhone, pruneAlimtalkLogs, sentToday, skipLogged, staffVariables, type AlimtalkSettings, type InquiryNotice } from "./labels";
import { sendAlimtalk, solapiReady, type AlimtalkMessage } from "./solapi";

/**
 * 문의 접수 알림톡(서버 전용). 문의폼으로 문의가 들어오면
 *  - 담당자에게 ‘새 문의 접수’ 알림(설정 › 알림 설정의 담당자 번호 모두),
 *  - 고객에게 ‘접수 확인’(자체 문의폼에서, 그 폼이 안내 문구를 보여 준 접수만)을 보낸다.
 *
 * 규칙
 * - **문의 저장이 먼저다.** 알림은 응답을 보낸 뒤(`after`) 돌고, 실패해도 던지지 않는다.
 * - 스위치가 꺼져 있으면 아무것도 하지 않는다(기록도 남기지 않는다). 설정을 읽지 못해도 꺼진 것으로 본다.
 * - 고객 접수 확인은 남의 번호로 보낼 수 있는 길이다: 같은 번호에는 10분에 한 번 · 하루 3번까지, 전체는 하루 한도(`alimtalk_daily_max`)까지,
 *   내용은 등록된 템플릿과 서버가 만든 접수 일시뿐이다(고객이 적은 글을 싣지 않는다).
 * - 발송 기록(`alimtalk-log`)에는 전화번호 · 이름 · 문의 내용을 적지 않는다. 콘솔 로그에도 적지 않는다.
 * - 하루 한도와 번호별 제한은 발송 기록으로 센다. 한 서버 안에서는 차례로 처리하지만(아래 `chain`), 서버가 여러 대로 늘어난 순간에는
 *   한도를 조금 넘을 수 있다(공개 주소의 IP 횟수 제한 · 10분 중복 접수 묶음이 그 앞에서 막는다).
 */
const store = () => collection<AlimtalkLog>("alimtalk-log");
const secret = () => process.env.AUTH_SECRET || process.env.CRAWLER_API_KEY || "aigl-dev-secret";
/** 고객 번호의 해시(기록 · 반복 제한용). 번호로 되돌릴 수 없게 비밀 키로 서명하고 앞 16자만 쓴다 */
const phoneKey = (digits: string) => createHmac("sha256", secret()).update(`alimtalk:${digits}`).digest("hex").slice(0, 16);

type Draft = Omit<AlimtalkLog, "id" | "at">;
const entry = (d: Draft, now: number): AlimtalkLog => ({ id: `at_${now.toString(36)}${randomBytes(5).toString("hex")}`, at: new Date(now).toISOString(), ...d });

/** 보내기 전 검사에서 걸린 이유(없으면 빈 문자열) */
function blocked(s: AlimtalkSettings, templateId: string, count: number, used: number) {
  if (!solapiReady() || !s.pfId) return "not_configured";
  if (!templateId) return "no_template";
  if (!count) return "no_phone";
  if (used + count > s.dailyMax) return "daily_cap";
  return "";
}

async function saveLogs(all: AlimtalkLog[], added: AlimtalkLog[], now: number) {
  if (!added.length) return;
  const kept = pruneAlimtalkLogs([...all, ...added], now);
  if (kept.length === all.length + added.length) await store().upsertMany(added);
  else await store().replaceAll(kept);
}

async function run(n: InquiryNotice) {
  const s = alimtalkSettings(await getSiteSettings());
  const digits = normalizePhone(n.phone ?? "");
  const wantStaff = s.staffOn;
  const wantCustomer = s.customerOn && n.source === "own-form" && n.confirm === true && isMobile(digits);
  if (!wantStaff && !wantCustomer) return;
  const now = Date.now(), logs = await store().list(), added: AlimtalkLog[] = [];
  let used = sentToday(logs, now);
  const skip = (kind: AlimtalkLog["kind"], code: string, extra: Partial<Draft> = {}) => {
    if (!skipLogged([...logs, ...added], kind, code, now)) added.push(entry({ kind, source: n.source, ok: false, code, ...(n.ref ? { ref: n.ref } : {}), ...extra }, now));
  };
  const send = async (kind: "staff" | "customer", messages: AlimtalkMessage[], extra: Partial<Draft> = {}) => {
    const results = await sendAlimtalk(s.pfId, messages, s.sender);
    used += messages.length;
    for (const r of results) added.push(entry({ kind, source: n.source, ok: r.ok, code: r.ok ? "" : r.code, ...(n.ref ? { ref: n.ref } : {}), ...extra }, now));
  };

  if (wantStaff) {
    const why = blocked(s, s.tplStaff, s.staffPhones.length, used);
    if (why) skip("staff", why);
    else await send("staff", s.staffPhones.map((to) => ({ to, templateId: s.tplStaff, variables: staffVariables(n, now) })));
  }
  if (wantCustomer) {
    const key = phoneKey(digits);
    const why = blocked(s, s.tplCustomer, 1, used) || (customerThrottled([...logs, ...added], key, now) ? "throttled" : "");
    if (why) skip("customer", why);
    else await send("customer", [{ to: digits, templateId: s.tplCustomer, variables: customerVariables(now) }], { key });
  }
  await saveLogs(logs, added, now);
}

/** 한 서버 안에서는 알림을 차례로 처리한다(같은 번호의 동시 접수가 반복 제한을 함께 통과하지 않게) */
let chain: Promise<unknown> = Promise.resolve();
const queued = <T>(job: () => Promise<T>): Promise<T> => {
  const p = chain.then(job);
  chain = p.catch(() => undefined);
  return p;
};

/** 문의가 저장된 뒤 부른다. 던지지 않는다 */
export function notifyInquiry(n: InquiryNotice): Promise<void> {
  return queued(() => run(n)).catch((e) => { console.error("[alimtalk] 알림 처리 실패", e instanceof Error ? e.name : "error"); });
}

export interface AlimtalkStatus {
  /** 솔라피 키가 서버에 있는가 */
  keys: boolean;
  settings: Omit<AlimtalkSettings, "staffPhones"> & { staffCount: number };
  /** 담당자 알림 · 고객 접수 확인이 실제로 나갈 준비가 되었는가 */
  staffReady: boolean;
  customerReady: boolean;
  today: number;
  logs: AlimtalkLog[];
}
/** 고객 접수 확인이 나갈 수 있는 상태인가(폼의 안내 문구를 이 값으로 켠다) */
export const customerNoticeReady = (s: AlimtalkSettings) => s.customerOn && solapiReady() && !!s.pfId && !!s.tplCustomer;
export const staffNoticeReady = (s: AlimtalkSettings) => s.staffOn && solapiReady() && !!s.pfId && !!s.tplStaff && s.staffPhones.length > 0;

/** 설정 화면의 상태 · 최근 기록(전화번호는 돌려주지 않는다 — 개수만) */
export async function alimtalkStatus(): Promise<AlimtalkStatus> {
  const [raw, logs] = await Promise.all([getSiteSettings(), store().list()]);
  const { staffPhones, ...rest } = alimtalkSettings(raw);
  const s = { ...rest, staffPhones };
  return {
    keys: solapiReady(), settings: { ...rest, staffCount: staffPhones.length },
    staffReady: staffNoticeReady(s), customerReady: customerNoticeReady(s),
    today: sentToday(logs, Date.now()),
    logs: logs.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30).map((l) => ({ id: l.id, at: l.at, kind: l.kind, source: l.source, ok: l.ok, code: l.code })),
  };
}

/**
 * 시험 발송: 고른 템플릿을 **설정에 적힌 담당자 번호로만** 보낸다(다른 번호를 받지 않는다). 스위치가 꺼져 있어도 보낸다.
 * 하루 한도에 함께 센다. 돌려주는 것은 건별 결과 코드뿐이다.
 */
export function sendTestAlimtalk(which: "staff" | "customer"): Promise<{ sent: number; failed: number; code: string }> {
  return queued(async () => {
    const s = alimtalkSettings(await getSiteSettings());
    const now = Date.now(), logs = await store().list();
    const templateId = which === "staff" ? s.tplStaff : s.tplCustomer;
    const why = blocked(s, templateId, s.staffPhones.length, sentToday(logs, now));
    if (why) return { sent: 0, failed: 0, code: why };
    const variables = which === "staff" ? staffVariables({ source: "own-form", channel: "web", region: "시험 발송", when: "시험 발송", people: 4 }, now) : customerVariables(now);
    const results = await sendAlimtalk(s.pfId, s.staffPhones.map((to) => ({ to, templateId, variables })), s.sender);
    await saveLogs(logs, results.map((r) => entry({ kind: "test", source: `test-${which}`, ok: r.ok, code: r.ok ? "" : r.code }, now)), now);
    const bad = results.filter((r): r is { ok: false; code: string } => !r.ok);
    return { sent: results.length - bad.length, failed: bad.length, code: bad[0]?.code ?? "" };
  });
}
