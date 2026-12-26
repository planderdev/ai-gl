import type { Actor } from "@/lib/auth/roles";
import { collectionById } from "@/lib/cms/schema";
import { cmsStore, listItems, nextId, nowLocal, type CmsItem } from "@/lib/cms/service";
import { collection, newId, nowIso, readDocStrict } from "@/lib/store/collection";
import { phoneKey } from "./analysis";

/**
 * 플러그(Pluuug)로 들어온 문의 고객을 고객 목록으로 가져오기 (2026-12-22 사용자 요청 “플러그로 들어온 문의고객들을 우리 회원db로” ·
 * “고객 목록 맞아. 전부 가져오고 API 열쇠로 진행”) — 서버 전용.
 * - 플러그 오픈 API(`GET /v1/inquiry`)를 읽기만 한다. 열쇠는 환경 변수 `PLUUUG_API_KEY` 에만 둔다(화면 · 응답 · 로그에 싣지 않는다).
 * - 플러그 계정에는 다른 일의 문의도 함께 있다. **정해 둔 폴더 하나만** 읽고(`PLUUUG_FOLDER_ID`, 없으면 아래 기본값),
 *   다른 폴더의 문의가 한 건이라도 섞여 오면 아무것도 넣지 않고 멈춘다. 폴더를 화면에서 고르게 하지 않는다.
 * - 같은 사람은 연락처(숫자만)로 본다. 한 사람 한 줄로 묶어 문의 수 · 처음/최근 문의일 · 최근 문의 내용 · 선호 목적지 · 유입 경로를 적는다.
 *   연락처가 없는 문의는 같은 사람인지 알 수 없어 건너뛴다.
 * - 새 고객의 수신 동의(마케팅 · 문자)는 **미동의**로 넣는다 — 문의할 때의 동의는 상담 목적이다.
 *   이미 있는 고객의 이름 · 등급 · 상태 · 메모 · 수신 동의는 건드리지 않고 문의 이력 칸과 표지(태그) · 선호 목적지만 더한다.
 * - 다시 눌러도 된다(플러그의 지금 목록으로 다시 계산한다 — 값이 같으면 쓰지 않는다). 지우는 일은 하지 않는다.
 * - **보유 기간이 지난 문의는 빼고 가져온다**(2026-12-26 사용자 결정). 기간은 설정 › 기본 설정의 ‘플러그 문의 보유 기간(개월)’
 *   (`pluuug_retention_months`)에서 읽는다 — 플러그 문의폼의 동의 문구에 적힌 기간을 사용자가 적는다. 적지 않았으면 가져오지 않는다
 *   (어느 문의가 지났는지 알 수 없다). 문의일을 알 수 없는 문의도 뺀다. 이미 넣은 고객은 지우지 않는다(건수만 알려 준다).
 * - 가져온 기록(누가 · 언제 · 몇 명)에는 이름 · 연락처를 적지 않는다.
 */
const API = "https://openapi.pluuug.com";
/** 플랜더 플러그 계정의 ‘SGL 문의’ 폴더(2026-12-22 확인). 다른 폴더를 쓰려면 환경 변수 `PLUUUG_FOLDER_ID` */
const DEFAULT_FOLDER = "13598";
const PAGE = 100, MAX_PAGES = 300, MAX_RECORDS = 20;
export const PLUUUG_TAG = "플러그 문의", PLUUUG_PAID_TAG = "플러그 결제완료";
/** 플러그 문의 단계 가운데 결제까지 간 단계의 이름 */
const PAID_STATUS = "결제완료";
/** 플러그 문의폼의 칸 이름(폴더의 사용자 정의 칸) */
const FIELD = { dest: "해외골프투어지역", from: "출발지역", depart: "출발일", people: "인원", source: "거래처(유입경로)" } as const;

const env = (k: string) => process.env[k]?.trim() ?? "";
// 주소를 바꾸는 값은 개발에서만 읽는다(가짜 서버 시험용 — 운영은 늘 플러그로 간다)
const base = () => (process.env.NODE_ENV !== "production" && env("PLUUUG_API_URL")) || API;
const folderId = () => env("PLUUUG_FOLDER_ID") || DEFAULT_FOLDER;
export const pluuugReady = () => !!env("PLUUUG_API_KEY");
/** 설정 화면 주소와 칸 이름(안내 문구가 함께 쓴다) */
export const PLUUUG_RETENTION_FIELD = "pluuug_retention_months";
export const PLUUUG_RETENTION_MIN = 1, PLUUUG_RETENTION_MAX = 120;
export class PluuugError extends Error { constructor(message: string, public status = 502) { super(message); } }

interface PField { field?: { name?: string | null } | null; value?: unknown }
interface PInquiry {
  id: number; name?: string | null; inquiryDate?: string | null; created?: string | null; isHidden?: boolean | null;
  status?: { title?: string | null; folder?: { id?: number | string | null; name?: string | null } | null } | null;
  client?: { companyName?: string | null; inCharge?: string | null; contact?: string | null; email?: string | null } | null;
  funnel?: { utmSource?: string | null; httpReferrer?: string | null } | null;
  fieldSet?: PField[] | null;
}

const s = (v: unknown) => (v == null ? "" : String(v).trim());
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 다음 쪽 표지는 플러그가 준 그대로 붙인다(이미 주소용으로 바뀐 글). 다른 글자가 섞였으면 한 번 감싼다 */
const cursorPart = (c: string) => (/^[A-Za-z0-9%._~-]+$/.test(c) ? c : encodeURIComponent(c));

async function fetchPage(cursor: string | null): Promise<{ next: string | null; results: PInquiry[] }> {
  const qs = `folder_id=${encodeURIComponent(folderId())}&page_size=${PAGE}&include=field_set${cursor ? `&cursor=${cursorPart(cursor)}` : ""}`;
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${base()}/v1/inquiry?${qs}`, { headers: { "X-API-Key": env("PLUUUG_API_KEY"), accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(25_000) });
    } catch {
      throw new PluuugError("플러그에 닿지 못했습니다. 잠시 뒤 다시 눌러 주세요.");
    }
    if (res.status === 429 && attempt < 3) { await sleep(Math.min(Math.max(Number(res.headers.get("retry-after")) || 2, 1), 20) * 1000); continue; }
    if (res.status === 401 || res.status === 403) throw new PluuugError("플러그가 열쇠를 받지 않았습니다. 환경 변수 PLUUUG_API_KEY 의 값과 플러그 요금제를 확인해 주세요.");
    if (!res.ok) throw new PluuugError(`플러그에서 문의를 읽지 못했습니다(응답 ${res.status}).`);
    const j = (await res.json().catch(() => null)) as { next?: unknown; results?: unknown } | null;
    if (!j || !Array.isArray(j.results)) throw new PluuugError("플러그의 응답 모양이 예상과 다릅니다. 가져오지 않았습니다.");
    return { next: typeof j.next === "string" && j.next ? j.next : null, results: j.results as PInquiry[] };
  }
}

/** 정해 둔 폴더의 문의를 모두 읽는다. 다른 폴더의 문의가 섞여 오면 멈춘다 */
async function fetchInquiries(): Promise<{ folder: string; list: PInquiry[] }> {
  const want = folderId(), byId = new Map<number, PInquiry>();
  let cursor: string | null = null, folder = "";
  for (let i = 0; i < MAX_PAGES; i++) {
    const p = await fetchPage(cursor);
    for (const q of p.results) {
      if (s(q?.status?.folder?.id) !== want) throw new PluuugError("플러그가 정해 둔 폴더 밖의 문의를 돌려주었습니다. 가져오지 않았습니다.");
      folder ||= s(q.status?.folder?.name);
      byId.set(q.id, q);
    }
    if (!p.next || !p.results.length) return { folder, list: [...byId.values()] };
    cursor = p.next;
  }
  throw new PluuugError("문의가 너무 많아 다 읽지 못했습니다. 가져오지 않았습니다.");
}

const fieldOf = (q: PInquiry, name: string) => (q.fieldSet ?? []).find((f) => s(f?.field?.name) === name)?.value;
/** 고르는 칸은 { title }, 그 밖의 칸은 값 그대로 */
const textOf = (v: unknown) => (v && typeof v === "object" ? s((v as { title?: unknown }).title) : s(v));
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
/** 날짜 칸은 UTC 시각으로 온다(한국 자정 = 전날 15시) → 한국 날짜 */
const kstDay = (v: unknown) => { const t = Date.parse(s(v)); return Number.isFinite(t) ? new Date(t + 9 * 3600_000).toISOString().slice(0, 10) : ""; };
const dayOf = (q: PInquiry) => { const d = s(q.inquiryDate).slice(0, 10) || s(q.created).slice(0, 10); return isDay(d) ? d : ""; };

/** 설정 값 → 보유 기간(개월). 비었거나 1~120 사이의 정수가 아니면 null(= 정해지지 않음) */
export function retentionMonthsOf(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isInteger(n) && n >= PLUUUG_RETENTION_MIN && n <= PLUUUG_RETENTION_MAX ? n : null;
}
/** `day`(YYYY-MM-DD)에서 `months` 개월 앞의 날짜. 그 달에 없는 날은 말일로(3/31 − 1개월 = 2/28) */
export function monthsBefore(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = y * 12 + (m - 1) - months, yy = Math.floor(t / 12), mm = t - yy * 12;
  const last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  return `${String(yy).padStart(4, "0")}-${String(mm + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}
/**
 * 보유 기간으로 문의를 가른다. 문의일이 `cutoff`(오늘 − 보유 기간)보다 앞이면 기간이 지난 문의다(문의일 = cutoff 인 날까지는 기간 안).
 * 문의일을 알 수 없으면 기간 안인지 알 수 없어 뺀다.
 */
export function splitByRetention<T>(list: T[], day: (q: T) => string, cutoff: string): { kept: T[]; expired: number; noDate: number } {
  const kept: T[] = [];
  let expired = 0, noDate = 0;
  for (const q of list) {
    const d = day(q);
    if (!d) noDate++; else if (d < cutoff) expired++; else kept.push(q);
  }
  return { kept, expired, noDate };
}
/** 설정에 적힌 보유 기간. 설정을 읽지 못하면 던진다(기간 없이 넘어가 지난 문의를 가져오면 안 된다) */
async function readRetention(): Promise<number | null> {
  try { return retentionMonthsOf((await readDocStrict<Record<string, unknown>>("cms-settings"))?.[PLUUUG_RETENTION_FIELD]); }
  catch { throw new PluuugError("설정을 읽지 못해 보유 기간을 확인하지 못했습니다. 가져오지 않았습니다. 잠시 뒤 다시 눌러 주세요."); }
}
/** 같은 사람을 가르는 열쇠: 숫자만, 국가번호 82 는 0 으로 */
const personKey = (phone: string) => { let d = phoneKey(phone); if (d.startsWith("82") && d.length >= 11) d = `0${d.slice(2)}`; return d.length >= 9 && d.length <= 12 ? d : ""; };
const phoneText = (key: string, raw: string) => (/^01\d{8,9}$/.test(key) ? `${key.slice(0, 3)}-${key.slice(3, key.length - 4)}-${key.slice(-4)}` : raw);
const SOURCES: [RegExp, string][] = [[/instagram/i, "인스타그램"], [/kakao/i, "카카오"], [/naver/i, "네이버"], [/facebook|fb\./i, "페이스북"], [/google/i, "구글"], [/tiktok/i, "틱톡"], [/youtube/i, "유튜브"]];
function sourceOf(q: PInquiry) {
  const picked = textOf(fieldOf(q, FIELD.source));
  if (picked) return picked;
  const raw = s(q.funnel?.utmSource) || s(q.funnel?.httpReferrer);
  if (!raw) return "";
  const hit = SOURCES.find(([re]) => re.test(raw));
  if (hit) return hit[1];
  try { return new URL(raw).hostname.replace(/^www\./, "").slice(0, 40); } catch { return raw.slice(0, 40); }
}
function inquiryText(q: PInquiry) {
  const people = Number(textOf(fieldOf(q, FIELD.people))), depart = kstDay(fieldOf(q, FIELD.depart));
  const parts = [textOf(fieldOf(q, FIELD.dest)), depart && `${depart} 출발`, people > 0 && `${people}명`].filter(Boolean);
  return (parts.length ? parts.join(" · ") : s(q.name)).slice(0, 80);
}

/** 한 사람(연락처 하나)의 문의를 묶은 것 */
interface Lead { key: string; name: string; phone: string; email: string; count: number; first: string; last: string; lastText: string; dests: string[]; region: string; source: string; paid: boolean }
function groupLeads(list: PInquiry[]) {
  const m = new Map<string, Lead>();
  let noPhone = 0;
  // 오래된 문의부터 본다 → 이름 · 최근 문의 내용은 가장 최근 문의의 것, 유입 경로는 처음 문의의 것
  for (const q of list.slice().sort((a, b) => (dayOf(a) || "9").localeCompare(dayOf(b) || "9") || a.id - b.id)) {
    const raw = s(q.client?.contact), key = personKey(raw);
    if (!key) { noPhone++; continue; }
    const g = m.get(key) ?? { key, name: "", phone: phoneText(key, raw), email: "", count: 0, first: "", last: "", lastText: "", dests: [], region: "", source: "", paid: false };
    const day = dayOf(q), dest = textOf(fieldOf(q, FIELD.dest));
    g.count++;
    g.name = (s(q.client?.companyName) || s(q.client?.inCharge) || g.name).slice(0, 40);
    g.email = s(q.client?.email) || g.email;
    if (day) { g.first ||= day; g.last = day; }
    g.lastText = inquiryText(q) || g.lastText;
    if (dest && !g.dests.includes(dest)) g.dests.push(dest);
    g.region = textOf(fieldOf(q, FIELD.from)) || g.region;
    g.source ||= sourceOf(q);
    if (s(q.status?.title) === PAID_STATUS) g.paid = true;
    m.set(key, g);
  }
  return { leads: [...m.values()], noPhone };
}

const arr = (v: unknown) => (Array.isArray(v) ? v.map(s).filter(Boolean) : []);
/** 문의에서 계산한 칸(문의 이력) */
const inquiryCols = (g: Lead) => ({ inquiry_count: g.count, first_inquiry_date: g.first, last_inquiry_date: g.last, last_inquiry: g.lastText, lead_source: g.source });
const INQ_KEYS = ["inquiry_count", "first_inquiry_date", "last_inquiry_date", "last_inquiry", "lead_source"] as const;

/** 한 사람을 고객 목록의 한 줄로: 없던 고객이면 새 줄, 있던 고객이면 문의 이력 · 표지 · 선호 목적지만 더한 줄, 바뀐 것이 없으면 null */
function leadChange(defaults: Record<string, unknown>, g: Lead, cur: CmsItem | undefined, newCustomerId: () => string, today: string): { item: CmsItem; kind: "created" | "updated" } | null {
  const marks = [PLUUUG_TAG, ...(g.paid ? [PLUUUG_PAID_TAG] : [])];
  if (!cur) {
    return { kind: "created", item: {
      ...defaults, id: newCustomerId(), name: g.name || "(이름 없음)", phone: g.phone, email: g.email, region: g.region,
      status: g.paid ? "active" : "lead", marketing: false, sms_consent: false, joined_at: g.first || today,
      preferred_destinations: g.dests, tags: marks, ...inquiryCols(g), created_at: nowLocal(), updated_at: nowLocal(),
    } };
  }
  const cols = inquiryCols(g), tags = arr(cur.tags), dests = arr(cur.preferred_destinations);
  const addTags = marks.filter((t) => !tags.includes(t)), addDests = g.dests.filter((d) => !dests.includes(d));
  const fill: Record<string, unknown> = {};
  if (!s(cur.email) && g.email) fill.email = g.email;
  if (!s(cur.region) && g.region) fill.region = g.region;
  const same = INQ_KEYS.every((k) => String(cur[k] ?? "") === String(cols[k] ?? "")) && !addTags.length && !addDests.length && !Object.keys(fill).length;
  if (same) return null;
  return { kind: "updated", item: { ...cur, ...cols, ...fill, tags: [...tags, ...addTags], preferred_destinations: [...dests, ...addDests], updated_at: nowLocal() } };
}

/**
 * `inquiries` 는 플러그에서 읽은 문의 전체, `kept` 는 그 가운데 보유 기간 안이라 가져오는 문의.
 * `retentionMonths` 가 null 이면 기간이 정해지지 않은 것이다 — 그때는 세어 보기만 하고(`kept` = 전체) 가져오지 못한다.
 * `stale` 은 고객 목록에 이미 있는 ‘플러그 문의’ 고객 가운데 남은 문의가 없고 최근 문의일이 기간을 지난 고객 수(지우지 않는다 — 알려 주기만).
 */
export interface PluuugPlan { folder: string; inquiries: number; kept: number; retentionMonths: number | null; cutoff: string; expired: number; noDate: number; stale: number; hidden: number; noPhone: number; people: number; create: number; update: number; same: number }
async function buildPlan(today: string) {
  const c = collectionById("customers")!;
  const [{ folder, list: all }, customers, first, months] = await Promise.all([fetchInquiries(), listItems(c), nextId(c), readRetention()]);
  const cutoff = months ? monthsBefore(today, months) : "";
  const { kept: list, expired, noDate } = cutoff ? splitByRetention(all, dayOf, cutoff) : { kept: all, expired: 0, noDate: 0 };
  const { leads, noPhone } = groupLeads(list);
  // 같은 사람 찾기: 연락처. 같은 번호의 고객이 여럿이면 목록의 마지막 고객(예약에서 불러올 때와 같다)
  const byPhone = new Map(customers.filter((x) => personKey(s(x.phone))).map((x) => [personKey(s(x.phone)), x]));
  let seq = Number(first), create = 0, update = 0, same = 0;
  const changed: CmsItem[] = [];
  for (const g of leads) {
    const ch = leadChange(c.defaults ?? {}, g, byPhone.get(g.key), () => String(seq++), today);
    if (!ch) { same++; continue; }
    changed.push(ch.item);
    if (ch.kind === "created") create++; else update++;
  }
  const live = new Set(leads.map((g) => g.key));
  const stale = cutoff ? customers.filter((x) => arr(x.tags).includes(PLUUUG_TAG) && !live.has(personKey(s(x.phone))) && isDay(s(x.last_inquiry_date)) && s(x.last_inquiry_date) < cutoff).length : 0;
  const plan: PluuugPlan = { folder, inquiries: all.length, kept: list.length, retentionMonths: months, cutoff, expired, noDate, stale, hidden: list.filter((q) => q.isHidden).length, noPhone, people: leads.length, create, update, same };
  return { c, plan, changed };
}

/** 가져오면 어떻게 되는지 세어 본다(아무것도 쓰지 않는다). 건수와 폴더 이름만 돌려준다 */
export async function previewPluuug(today: string): Promise<PluuugPlan> {
  return (await buildPlan(today)).plan;
}

/** `inquiries` 는 가져온 문의 수(보유 기간이 지나 뺀 문의는 `expired` — 2026-12-26 전의 기록에는 없다) */
export interface PluuugImportRecord { id: string; source: "pluuug"; at: string; by: string; byId: string; inquiries: number; people: number; created: number; updated: number; noPhone: number; expired?: number; retentionMonths?: number }
export interface PluuugImportSummary { when: string; by: string; inquiries: number; people: number; created: number; updated: number; expired: number | null }
/** `retentionMonths`: 설정에 적힌 보유 기간(없으면 null — 가져오기가 잠긴다). `imported`: 가져온 기록이 있는가(가져오기는 한 번만 하기로 했다) */
export interface PluuugState { ready: boolean; retentionMonths: number | null; imported: boolean; records: PluuugImportSummary[] }
const records = () => collection<PluuugImportRecord>("customer-imports");
/** 12/22 15:04 (한국 시각) */
const whenText = (iso: string) => { const d = new Date(Date.parse(iso) + 9 * 3600_000); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };

export async function pluuugState(): Promise<PluuugState> {
  const [all, months] = await Promise.all([records().list(), readRetention().catch(() => null)]);
  const recs = all.filter((r) => r.source === "pluuug").sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
  return { ready: pluuugReady(), retentionMonths: months, imported: recs.length > 0, records: recs.map((r) => ({ when: whenText(r.at), by: r.by, inquiries: r.inquiries, people: r.people, created: r.created, updated: r.updated, expired: typeof r.expired === "number" ? r.expired : null })) };
}

const NO_RETENTION = "플러그 문의의 보유 기간이 설정에 없어 가져오지 않았습니다. 설정 › 기본 설정의 ‘플러그 문의 보유 기간(개월)’에 플러그 문의폼의 동의 문구에 적힌 기간을 적어 주세요.";
/** 같은 서버에서 두 번 겹쳐 돌지 않게 한다(같은 사람이 두 줄로 들어가지 않게) */
let running: Promise<unknown> | null = null;
/** 플러그의 문의 고객을 고객 목록에 넣는다(없던 사람은 새로, 있던 사람은 문의 이력만) */
export async function importPluuug(actor: Actor, today: string): Promise<PluuugPlan> {
  if (running) throw new PluuugError("지금 가져오는 중입니다. 끝난 뒤 다시 눌러 주세요.", 409);
  const run = (async () => {
    // 보유 기간이 정해지지 않았으면 어느 문의가 지났는지 알 수 없다 → 플러그를 읽기 전에 멈춘다(아래에서 한 번 더 본다)
    if (!(await readRetention())) throw new PluuugError(NO_RETENTION, 409);
    const { c, plan, changed } = await buildPlan(today);
    if (!plan.retentionMonths) throw new PluuugError(NO_RETENTION, 409);
    if (changed.length) await cmsStore(c).upsertMany(changed);
    await records().upsert({ id: newId("imp"), source: "pluuug", at: nowIso(), by: actor.name, byId: actor.id, inquiries: plan.kept, people: plan.people, created: plan.create, updated: plan.update, noPhone: plan.noPhone, expired: plan.expired + plan.noDate, retentionMonths: plan.retentionMonths });
    const all = (await records().list()).sort((a, b) => b.at.localeCompare(a.at));
    for (const old of all.slice(MAX_RECORDS)) await records().remove(old.id);
    return plan;
  })();
  running = run;
  try { return await run; } finally { running = null; }
}
