import type { AlimtalkLog } from "@/types";

/**
 * 문의 접수 알림톡의 순수 규칙(화면 · 서버 공용 — 저장소 · 환경 변수를 읽지 않는다).
 * - 템플릿 문안과 변수 이름은 여기 한 곳에 둔다. **솔라피에 등록한 템플릿의 변수 이름과 한 글자도 다르면 발송이 실패한다.**
 *   문안을 고치면(변수를 더하거나 이름을 바꾸면) 솔라피 템플릿도 다시 등록 · 검수받아야 한다.
 * - 고객에게 가는 변수에는 고객이 적은 글을 싣지 않는다(남의 번호로 글이 나가는 일을 막는다).
 */
export const ALIMTALK_DAILY_DEFAULT = 200;
export const ALIMTALK_DAILY_LIMIT = 1000;
export const STAFF_PHONE_MAX = 10;
/** 같은 번호에 접수 확인을 다시 보내지 않는 간격과 하루 상한 */
export const CUSTOMER_GAP_MS = 10 * 60_000;
export const CUSTOMER_DAY_MAX = 3;
export const LOG_KEEP_DAYS = 30;
/** 기록 상한. 하루 한도의 최댓값보다 커야 한다(오늘 보낸 건수를 이 기록으로 센다) */
export const LOG_KEEP_MAX = 3000;
/** 솔라피에 보내지 않고 끝난 이유. 하루 한도에 세지 않고, 같은 이유는 한 시간에 한 번만 기록한다 */
export const SKIP_CODES = new Set(["not_configured", "no_template", "no_phone", "daily_cap", "throttled"]);
export const SKIP_LOG_GAP_MS = 3600_000;

export const normalizePhone = (v: string) => v.replace(/\D/g, "");
export const isMobile = (digits: string) => /^01[016789]\d{7,8}$/.test(digits);
const on = (v: unknown) => v === true || v === 1 || v === "1" || v === "true" || v === "on";
const text = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

export interface AlimtalkSettings {
  staffOn: boolean;
  /** 숫자만 남긴, 쓸 수 있는 휴대폰 번호(중복 제거 · 10개까지) */
  staffPhones: string[];
  /** 적어 둔 줄 수(쓸 수 없는 줄 포함) — 화면에서 ‘n줄 중 m개’로 알린다 */
  staffLines: number;
  customerOn: boolean;
  pfId: string;
  /** 발신번호(숫자만 · 선택) */
  sender: string;
  tplStaff: string;
  tplCustomer: string;
  dailyMax: number;
}
/** 설정 값(`cms-settings`) → 알림톡 설정. 번호는 줄바꿈 · 쉼표로 나눠 읽는다 */
/** 알림 설정 칸의 이름 앞머리(`cms-settings`). 이 칸을 바꾸는 저장은 관리자만 한다(`notify.manage` — `/api/cms/settings`) */
export const NOTIFY_SETTING_PREFIX = "alimtalk_";
/** 설정 값이 같은가(저장 모양의 차이는 무시한다: 비어 있음 = 없음 · 0 · 꺼짐 · 빈 목록, 켜짐 = true · 1 · "1", 숫자 = 숫자 글자) */
export function sameSetting(a: unknown, b: unknown): boolean {
  const norm = (v: unknown): string => {
    if (v == null || v === "" || v === 0 || v === "0" || v === false) return "";
    if (v === true) return "1";
    if (Array.isArray(v)) { const x = v.map((i) => String(i ?? "").trim()).filter(Boolean); return x.length ? JSON.stringify(x) : ""; }
    if (typeof v === "string" && v.includes("\n")) return norm(v.split("\n"));
    return typeof v === "object" ? JSON.stringify(v) : String(v).trim();
  };
  return norm(a) === norm(b);
}
export function alimtalkSettings(s: Record<string, unknown>): AlimtalkSettings {
  const raw = s.alimtalk_staff_phones;
  const lines = (Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? raw.split(/[\r\n,]+/) : []).map((x) => x.trim()).filter(Boolean);
  const phones = [...new Set(lines.map(normalizePhone).filter(isMobile))].slice(0, STAFF_PHONE_MAX);
  const cap = Number(text(s.alimtalk_daily_max));
  return {
    staffOn: on(s.alimtalk_staff_on), staffPhones: phones, staffLines: lines.length,
    customerOn: on(s.alimtalk_customer_on),
    pfId: text(s.alimtalk_pf_id), sender: normalizePhone(text(s.alimtalk_sender)).slice(0, 12), tplStaff: text(s.alimtalk_tpl_staff), tplCustomer: text(s.alimtalk_tpl_customer),
    dailyMax: Number.isInteger(cap) && cap >= 1 && cap <= ALIMTALK_DAILY_LIMIT ? cap : ALIMTALK_DAILY_DEFAULT,
  };
}

/** 알림을 부른 접수 경로 */
export type InquirySource = "own-form" | "consult" | "hook";
const CHANNEL_LABEL: Record<string, string> = { instagram: "인스타그램", kakao: "카카오 채널", direct: "직접 안내", web: "홈페이지" };
export function sourceLabel(source: InquirySource, channel?: string) {
  if (source === "consult") return "고객 사이트 상담";
  if (source === "hook") return "외부 문의폼";
  return `문의폼(${CHANNEL_LABEL[channel ?? ""] ?? "홈페이지"})`;
}

/** 변수 값 한 칸: 줄바꿈 · 연속 공백을 없애고 길이를 자른다. 비면 대신 쓸 글 */
export function clip(v: unknown, empty: string, max = 30) {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return s ? (s.length > max ? `${s.slice(0, max - 1)}…` : s) : empty;
}
/** 접수 일시 표기: 2026-12-08 14:05 (한국 시간) */
export const noticeTime = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 16).replace("T", " ");

export interface InquiryNotice {
  source: InquirySource;
  channel?: string;
  region?: string;
  /** 희망 출발일 또는 시기 글 */
  when?: string;
  people?: number | null;
  /** 고객 휴대폰(접수 확인용). 담당자 알림에는 쓰지 않는다 */
  phone?: string;
  /** 고객이 본 폼에 ‘접수 확인 안내’ 고지가 있었는가 — 참일 때만 고객에게 보낸다 */
  confirm?: boolean;
  /** 문의 id(기록용 · 개인정보 아님) */
  ref?: string;
}
/** 담당자 알림 변수. 고객 이름 · 연락처 · 문의 내용은 싣지 않는다(문의관리에서 본다) */
export function staffVariables(n: InquiryNotice, at: number): Record<string, string> {
  return {
    "#{접수경로}": sourceLabel(n.source, n.channel),
    "#{희망지역}": clip(n.region, "미정"),
    "#{출발시기}": clip(n.when, "미정"),
    "#{인원}": n.people ? `${n.people}명` : "미정",
    "#{접수일시}": noticeTime(at),
  };
}
/** 고객 접수 확인 변수. 서버가 만든 값만 싣는다 */
export const customerVariables = (at: number): Record<string, string> => ({ "#{접수일시}": noticeTime(at) });

/** 솔라피에 등록할 템플릿 문안(권장안). 변수 이름은 위 함수와 같아야 한다 */
export function templateTexts(brand: string) {
  const b = brand.trim() || "SGL";
  return {
    staff: [
      `[${b}] 새 문의가 접수되었습니다.`,
      "",
      "접수 경로: #{접수경로}",
      "희망 지역: #{희망지역}",
      "출발 시기: #{출발시기}",
      "인원: #{인원}",
      "접수 일시: #{접수일시}",
      "",
      "관리자 화면의 문의관리에서 내용을 확인해 주세요.",
      "※ 이 메시지는 문의 접수 알림을 받기로 한 담당자에게 발송됩니다.",
    ].join("\n"),
    customer: [
      `[${b}] 문의가 접수되었습니다.`,
      "",
      "문의해 주셔서 감사합니다.",
      "접수 일시: #{접수일시}",
      "",
      "담당자가 내용을 확인한 뒤 순서대로 연락드리겠습니다.",
      "※ 이 메시지는 문의를 남기신 분께 발송되는 접수 확인 안내입니다.",
    ].join("\n"),
  };
}

/** 발송 결과 코드 → 화면 문구 */
export function resultLabel(l: Pick<AlimtalkLog, "ok" | "code">) {
  if (l.ok) return "접수됨";
  const known: Record<string, string> = {
    not_configured: "보내지 않음 · 솔라피 키 또는 발신프로필 없음",
    no_template: "보내지 않음 · 템플릿 ID 없음",
    no_phone: "보내지 않음 · 받을 번호 없음",
    daily_cap: "보내지 않음 · 하루 한도 초과",
    throttled: "보내지 않음 · 같은 번호의 반복 접수",
    timeout: "실패 · 솔라피 응답 없음",
    network: "실패 · 솔라피에 연결하지 못함",
    InvalidApiKey: "실패 · 솔라피 API Key 가 올바르지 않음",
    SignatureDoesNotMatch: "실패 · 솔라피 API Secret 이 올바르지 않음",
    TooManyRequests: "실패 · 솔라피 호출 한도 초과",
    NotEnoughBalance: "실패 · 솔라피 잔액 부족",
  };
  return known[l.code] ?? `실패 · 솔라피 응답 ${l.code}`;
}
export const KIND_LABEL: Record<AlimtalkLog["kind"], string> = { staff: "담당자 알림", customer: "고객 접수 확인", test: "시험 발송" };

/** 한국 날짜(YYYY-MM-DD)가 같은가 */
const kstDay = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
/** 오늘(한국 날짜) 솔라피에 보낸 건수(접수 · 실패 모두 — 실패가 이어져도 한도 안에서 멈추게) */
export const sentToday = (logs: AlimtalkLog[], now: number) => logs.filter((l) => !SKIP_CODES.has(l.code) && kstDay(Date.parse(l.at)) === kstDay(now)).length;
/** 보내지 않은 이유를 또 적을 것인가: 같은 종류 · 같은 이유의 기록이 한 시간 안에 있으면 적지 않는다(기록이 넘치지 않게) */
export const skipLogged = (logs: AlimtalkLog[], kind: AlimtalkLog["kind"], code: string, now: number) => logs.some((l) => l.kind === kind && l.code === code && now - Date.parse(l.at) < SKIP_LOG_GAP_MS);
/** 같은 번호(해시)에 방금 보냈거나 하루 상한을 채웠는가 */
export function customerThrottled(logs: AlimtalkLog[], key: string, now: number) {
  const mine = logs.filter((l) => l.kind === "customer" && l.ok && l.key === key).map((l) => Date.parse(l.at)).filter((t) => !Number.isNaN(t));
  return mine.some((t) => now - t < CUSTOMER_GAP_MS) || mine.filter((t) => now - t < 86_400_000).length >= CUSTOMER_DAY_MAX;
}
/** 남길 기록: 30일이 지난 것과 상한을 넘는 오래된 것을 뺀다 */
export function pruneAlimtalkLogs(logs: AlimtalkLog[], now: number): AlimtalkLog[] {
  const fresh = logs.filter((l) => { const t = Date.parse(l.at); return Number.isNaN(t) || now - t < LOG_KEEP_DAYS * 86_400_000; });
  return fresh.length > LOG_KEEP_MAX ? [...fresh].sort((a, b) => b.at.localeCompare(a.at)).slice(0, LOG_KEEP_MAX) : fresh;
}
