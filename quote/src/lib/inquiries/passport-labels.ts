/**
 * 여권 정보의 화면 · 서버 공용 값(순수 — 저장소 · 열쇠를 읽지 않는다).
 * 화면에 내려가는 것은 ‘등록됐는가 · 만료일 · 사본이 있는가 · 누가 언제 넣었는가’뿐이다. 여권번호와 사본은 ‘보기’ 동작으로만 받고 그때마다 이력에 남는다.
 * 여권번호 · 만료일은 수배서(인쇄 화면 · 엑셀)에도 실린다(2026-12-08 사용자 결정) — 그때도 서버가 로그인한 세션에만 채우고 이력에 남긴다.
 */
export interface PassportStatus { hasNo: boolean; expiry: string; hasImage: boolean; at: string; by: string }
/**
 * 고유식별정보(여권번호) 처리 동의를 받은 날짜(2026-12-08 사용자 결정 — 적은 뒤에만 여권 정보를 넣는다).
 * 문의 한 건에 하나다(일행 모두에게 받은 날). 동의서 자체는 시스템에 저장하지 않는다.
 */
export interface PassportConsent { date: string; by: string; at: string }
/** ready = 금고가 열려 있는가(환경 변수 `PASSPORT_KEY`). 닫혀 있으면 넣지도 보지도 못한다. consent = 동의 받은 날짜(없으면 넣을 수 없다) */
export interface PassportState { ready: boolean; items: Record<string, PassportStatus>; consent: PassportConsent | null }
export const EMPTY_PASSPORTS: PassportState = { ready: false, items: {}, consent: null };
export const CONSENT_NEEDED_MESSAGE = "고유식별정보(여권번호) 처리 동의를 받은 날짜를 먼저 적어 주세요";
/**
 * 수배서(인쇄 화면 · 엑셀)에 싣는 여권번호 · 만료일. 서버가 로그인한 세션에만 채운다(`arrangePassports`).
 * ready = 금고가 열려 있는가, shown = 여권번호가 실린 사람 수(실을 때마다 이력에 남는다), failed = 열쇠가 달라 풀지 못한 사람 수(빈칸으로 나간다).
 */
export interface ArrangePassports { ready: boolean; items: Record<string, { no: string; expiry: string }>; shown: number; failed: number }

/** 여권번호: 영문 대문자 · 숫자 5~20자(나라마다 길이가 달라 형식을 더 좁히지 않는다) */
export const PASSPORT_NO = /^[A-Z0-9]{5,20}$/;
export const cleanPassportNo = (v: string) => v.toUpperCase().replace(/[\s-]/g, "");
export const PASSPORT_NO_MESSAGE = "여권번호는 영문 · 숫자 5~20자로 넣어 주세요";

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const addMonths = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
/**
 * 만료일 알림. base = 귀국일(없으면 출발일, 그것도 없으면 오늘).
 * 입국 조건은 나라마다 달라 ‘몇 개월 남아야 한다’고 단정하지 않고, 기준일 전 만료(위험)와 6개월 안 만료(확인 필요)만 알린다.
 */
export function expiryNote(expiry: string, base: string): { tone: "danger" | "warning"; text: string } | null {
  if (!isDay(expiry) || !isDay(base)) return null;
  if (expiry < base) return { tone: "danger", text: "여행이 끝나기 전에 만료됩니다" };
  if (expiry < addMonths(base, 6)) return { tone: "warning", text: "귀국일로부터 6개월 안에 만료됩니다 — 방문국 입국 조건을 확인하세요" };
  return null;
}
/** 보관 현황의 한 줄(문의 한 건) */
export interface PassportHolding { inquiryId: string; bookerName: string; title: string; departDate: string; returnDate: string; numbers: number; images: number; people: number; oldest: string; latest: string; consentDate: string }
/** 여행이 끝난 뒤 지난 날수(귀국일 기준). 귀국일이 없거나 아직 끝나지 않았으면 null */
export function daysAfterTrip(returnDate: string, today: string): number | null {
  if (!isDay(returnDate) || !isDay(today) || returnDate >= today) return null;
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${returnDate}T00:00:00Z`)) / 86_400_000);
}
