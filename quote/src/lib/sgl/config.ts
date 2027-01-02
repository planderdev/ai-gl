/**
 * SGL 고객 사이트(/sgl) 공용 상수·타입·순수 함수. 클라이언트에서도 import 하므로 서버 전용 모듈을 넣지 않는다.
 * 고객에게 내려가는 데이터 타입(Public*)에는 원가·마진을 담지 않는다.
 */
import type { CareFee, SaleType } from "@/types";
import { cancelFeeLines, type CancelRule } from "./cancel";

/** 관리자 설정이 비어 있을 때 쓰는 SGL 기본 정보(VIP 랜딩 푸터와 같은 값) */
export const SGL_DEFAULTS = {
  brand: "SGL",
  tel: "1544-7567",
  hours: "평일 09:00~18:00",
  company: "주식회사 에스지엘",
  ceo: "방윤식",
  bizNo: "695-86-02339",
  license: "2020-제주광역-2331",
  address: "제주특별자치도 제주시 전농로 119, 909호",
} as const;

/**
 * 관리자에서 사진을 지정하지 않았을 때 쓰는 기본 사진. 실제 골프장·호텔 사진이 아니라 분위기 예시다.
 * Unsplash 에서 받은 사진을 저장소(`public/sgl-photos/stock-이름.webp` + 카드용 `-s.webp`)에 두고 자체 서버에서 내려 준다
 * — 방문자의 브라우저가 images.unsplash.com 에 닿지 않게(2027-01-02). 출처 id 는 `public/sgl-licenses/stock-photos.txt`,
 * 파일은 `scripts/stock-photos.mjs` 로 다시 만든다.
 */
const stock = (name: string) => `/sgl-photos/stock-${name}.webp`;
const PHOTO = {
  golfMist: stock("golf-mist"),
  golfLinks: stock("golf-links"),
  golfAerial: stock("golf-aerial"),
  golfBunker: stock("golf-bunker"),
  golfCourseMap: stock("golf-course-map"),
  golfBall: stock("golf-ball"),
  golfSwing: stock("golf-swing"),
  golfFriends: stock("golf-friends"),
  ryokan: stock("ryokan"),
  pagodaDusk: stock("pagoda-dusk"),
  roomClassic: stock("room-classic"),
  roomModern: stock("room-modern"),
} as const;
export const CARD_PHOTOS: string[] = [PHOTO.golfMist, PHOTO.golfAerial, PHOTO.golfLinks, PHOTO.golfBunker, PHOTO.golfFriends, PHOTO.golfBall, PHOTO.golfCourseMap, PHOTO.golfSwing];
export const GALLERY_PHOTOS: string[] = [PHOTO.roomModern, PHOTO.golfBall, PHOTO.ryokan, PHOTO.golfSwing, PHOTO.roomClassic];

/**
 * 사진 주소에 너비를 붙인다. 저장소에 둔 사진(`public/sgl-photos/이름.webp` — 상품 사진과 기본 사진)은
 * 카드용 작은 파일(`이름-s.webp`, 너비 900)이 함께 있다. Unsplash 주소는 주소로 크기를 바꾼다(기본 사진은 더 이상 Unsplash 가 아니지만,
 * 관리자가 상품군 사진 칸에 적어 둔 Unsplash 주소가 있을 수 있어 남겨 둔다). 그 밖의 주소는 그대로 쓴다
 */
export function sized(url: string, w: number): string {
  if (url.startsWith("/sgl-photos/")) return w <= CARD_PHOTO_W ? url.replace(/\.webp$/, "-s.webp") : url;
  if (url.startsWith("https://images.unsplash.com/")) return `${url.split("?")[0]}?auto=format&fit=crop&w=${w}&q=80`;
  return url;
}

/** 상품 카드 사진의 폭. 상세로 날아가는 사진도 같은 크기를 써야 이미 받아 둔 파일이 바로 보인다 */
export const CARD_PHOTO_W = 900;

/** title 은 한 줄에 하나씩(두 줄까지), position 은 사진에서 꼭 보여야 하는 자리(object-position) */
export interface HeroSlide { title: string[]; desc: string; photo: string; position: string }
/** 히어로 3장. 마지막 장의 설명은 화면에서 판매 중인 지역 이름으로 바뀐다 */
export const HERO_SLIDES: HeroSlide[] = [
  { title: ["이번 라운드는", "일본에서"], desc: "항공 · 숙박 · 그린피 · 차량을 한 번에 준비해 드립니다", photo: PHOTO.golfMist, position: "center 62%" },
  { title: ["라운드를 마치면", "온천으로"], desc: "골프장에서 가까운 호텔을 골라 담았습니다", photo: PHOTO.ryokan, position: "center 55%" },
  { title: ["직항으로 닿는", "일본 골프 여행지"], desc: "시코쿠와 규슈의 골프 코스", photo: PHOTO.pagodaDusk, position: "center 40%" },
];

export interface RegionInfo { en: string; area: string; blurb: string }
export const REGION_INFO: Record<string, RegionInfo> = {
  다카마쓰: { en: "TAKAMATSU", area: "가가와현 · 시코쿠", blurb: "세토내해를 바라보는 코스와 사누키 우동의 고장" },
  마쓰야마: { en: "MATSUYAMA", area: "에히메현 · 시코쿠", blurb: "도고 온천과 명문 코스가 가까운 시코쿠 대표 골프 여행지" },
  벳부: { en: "BEPPU", area: "오이타현 · 규슈", blurb: "온천 도시 벳부, 유후다케를 마주한 36홀" },
  "후지(시즈오카)": { en: "FUJI", area: "시즈오카현", blurb: "후지산을 바라보며 도는 라운드" },
  미야자키: { en: "MIYAZAKI", area: "미야자키현 · 규슈", blurb: "겨울에도 따뜻한 남규슈의 리조트 코스" },
  삿포로: { en: "SAPPORO", area: "홋카이도", blurb: "여름에 시원한 홋카이도의 넓은 페어웨이" },
  세부: { en: "CEBU", area: "필리핀", blurb: "리조트와 함께 즐기는 따뜻한 라운드" },
};
export const regionInfo = (region: string): RegionInfo => REGION_INFO[region] ?? { en: "JAPAN", area: "일본", blurb: "" };

/* ---------- 고객에게 내려가는 데이터 ---------- */
/** s: o=예약 가능, a=가격 미정·임박(상담), c=마감 */
export interface PublicDeparture { d: string; p: number | null; s: "o" | "a" | "c"; sp?: 1 }
export interface PublicLeg { flightNo: string; origin: string; destination: string; dep: string; arr: string }
export interface PublicRound { day: number; holes: number; course: string; style?: string }
export interface PublicSheet {
  id: string;
  label: string; // 3박 4일 · 54홀(골프가 없으면 자유여행)
  nights: number;
  holes: number;
  saleType: SaleType;
  paxBasis: number | null;
  outbound: PublicLeg;
  inbound: PublicLeg;
  stay: string;
  stays: { hotel: string; nights: number }[];
  rounds: PublicRound[];
  includes: string[];
  excludes: string[];
  note: string;
  /** 알아 두실 점(여행상품에 적은 줄) */
  notes: string[];
  /** 1인 요금과 따로 내는 현지 케어비. 요금을 보여 주는 곳에는 함께 적는다 */
  careFee: CareFee | null;
  minPrice: number | null;
  departures: PublicDeparture[];
}
export interface PublicPackage {
  id: string;
  title: string;
  region: string;
  regionEn: string;
  area: string;
  country: string;
  airline: string;
  summary: string;
  description: string;
  highlights: string[];
  image: string;
  gallery: string[];
  saleTypes: SaleType[];
  minPrice: number | null;
  nextDate: string | null;
  sheets: PublicSheet[];
}

export type PayMethod = "card" | "bank" | "onsite";
export interface DepositPolicy { type: "fixed" | "percent" | "none"; amount: number; percent: number; unit: "per_person" | "per_booking" }
/** 관리자 설정 중 고객 화면에 필요한 값만 추린 것(비밀값 없음) */
export interface SglConfig {
  status: "open" | "maintenance" | "private";
  brand: string; tel: string; hours: string; kakaoUrl: string; instagramUrl: string;
  company: string; ceo: string; bizNo: string; license: string; address: string;
  minPax: number; maxPax: number; leadDays: number;
  methods: PayMethod[];
  partial: boolean;
  deposit: DepositPolicy;
  balanceDueDays: number;
  bankDeadlineHours: number;
  bank: { name: string; holder: string; account: string };
  notice: { booking: string; payment: string; refund: string; noshow: string; weather: string; extra: string };
  /** 취소 수수료: 설정의 ‘취소 수수료 표’(tiers)가 있으면 그 표, 없으면 무료 취소 일수 · 수수료율 */
  cancel: CancelRule;
  tossClientKey: string | null;
  /** 상담 문의 동의 문구의 보유 기간 줄(설정에 적은 처리방침의 문장, 없으면 기본 문장) */
  inquiryRetention: string;
  /** 개인정보처리방침 글이 설정에 있는가(푸터 링크와 `/sgl/privacy` 를 여는 조건). 글 자체는 여기 싣지 않는다 — 이 값은 화면 데이터로 내려간다 */
  privacy: boolean;
}

/** 예약금: 정책이 없거나 부분결제를 꺼 두었거나 총액 이상이면 null(전액 결제만) */
export function depositOf(total: number, people: number, cfg: Pick<SglConfig, "deposit" | "partial">): number | null {
  if (!cfg.partial || cfg.deposit.type === "none") return null;
  const raw = cfg.deposit.type === "fixed" ? cfg.deposit.amount * (cfg.deposit.unit === "per_person" ? people : 1) : Math.ceil((total * cfg.deposit.percent) / 100 / 1000) * 1000;
  return raw > 0 && raw < total ? raw : null;
}

/**
 * 취소·환불 안내 줄(고객 사이트의 상품·예약 화면과 관리자의 예약 문서가 같은 문구를 쓴다). 설정에 없는 줄은 빠진다.
 * 수수료 문장은 `cancelFeeLines` 가 만든다: 취소 수수료 표를 넣지 않았으면 기존 두 문장 그대로, 넣었으면 표의 구간마다 한 문장.
 */
export const cancelPolicy = (cfg: Pick<SglConfig, "cancel" | "notice">): string[] => [
  ...cancelFeeLines(cfg.cancel),
  cfg.notice.refund, cfg.notice.noshow, cfg.notice.weather, cfg.notice.extra,
].filter(Boolean);

/**
 * 담당자가 예약해 드리는 범위(안내 문구용). 현지착(항공 불포함)은 항공을 고객이 직접 준비하므로 항공을 뺀다.
 * 판매 유형을 모르면(여행상품이 지워진 예약 · 관리자가 직접 넣은 예약) 빈 문자열 → 문구에서 범위를 적지 않는다.
 */
export const arrangeScope = (type: SaleType | null | undefined) => (type === "air" ? "항공·골프장·숙소" : type === "land" ? "골프장·숙소" : "");

export const BOOKING_STATUS_LABEL: Record<string, string> = { pending: "결제 대기", paid: "결제 완료", confirmed: "예약 확정", cancelled: "취소" };
/**
 * 고객에게 보이는 예약 상태 하나(예약 화면의 표시 · 마이페이지 예약 내역이 함께 쓴다).
 * 취소가 먼저, 그다음 환불 완료(취소로 바꾸지 않고 환불만 적은 예약), 예약 확정, 결제 완료, 그 밖은 결제 대기.
 */
export type BookingState = "pending" | "paid" | "confirmed" | "cancelled" | "refunded";
export const BOOKING_STATE_LABEL: Record<BookingState, string> = { ...(BOOKING_STATUS_LABEL as Record<Exclude<BookingState, "refunded">, string>), refunded: "환불 완료" };
export const bookingStateOf = (b: { status?: unknown; payment_status?: unknown }): BookingState =>
  b.status === "cancelled" ? "cancelled" : b.payment_status === "refunded" ? "refunded" : b.status === "confirmed" ? "confirmed" : b.payment_status === "paid" ? "paid" : "pending";
export const PAY_METHOD_LABEL: Record<PayMethod, string> = { card: "카드 결제", bank: "무통장 입금", onsite: "현장 결제" };

/* ---------- 표기 ---------- */
export const won = (v: number) => `${Math.round(v).toLocaleString("ko-KR")}원`;
/** 54 → "54홀", 0 → "자유여행"(라운드가 없는 일정) */
export const playText = (holes: number) => (holes > 0 ? `${holes}홀` : "자유여행");
/** "현지 케어비 1인 40,000원은 출발 전에 따로 냅니다" */
export const careFeeText = (f: CareFee) => `현지 케어비 1인 ${won(f.krw)}은 ${f.pay === "prepaid" ? "출발 전에" : "현지에서"} 따로 냅니다`;
/** 849000 → "84.9만" */
export const manwon = (v: number) => `${(Math.round(v / 1000) / 10).toLocaleString("ko-KR")}만`;
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const utc = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
export const weekdayKo = (s: string) => WD[utc(s).getUTCDay()];
/** "2026-12-18" → "12월 18일 (금)" */
export const dateKo = (s: string) => { const [, m, d] = s.split("-").map(Number); return `${m}월 ${d}일 (${weekdayKo(s)})`; };
export const dateShort = (s: string) => { const [, m, d] = s.split("-").map(Number); return `${m}.${d} ${weekdayKo(s)}`; };
export const addDaysIso = (s: string, n: number) => { const t = utc(s); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const diffDays = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);
export const todayKstIso = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

export const normalizePhone = (v: string) => v.replace(/\D/g, "");
export const isValidPhone = (digits: string) => /^01[016789]\d{7,8}$/.test(digits);
export function formatPhone(v: string) {
  const d = normalizePhone(v).slice(0, 11);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  const mid = d.length === 11 ? 7 : 6;
  return `${d.slice(0, 3)}-${d.slice(3, mid)}-${d.slice(mid)}`;
}
/**
 * 동의 문구를 바꾸면 함께 올린다. 예약·상담 접수 때 `consent_version` 으로 남는다.
 * - 2026-12-06.1: 예약·취소 규정의 "담당자가 …를 확인해 확정" 문구가 판매 유형을 따른다(현지착은 항공을 뺀 "골프장·숙소").
 * - 2026-11-22.1: 처음 문구(판매 유형과 관계없이 "항공·골프장·숙소").
 */
export const SGL_CONSENT_VERSION = "2026-12-06.1";
/**
 * 자체 문의폼(/sgl-inquiry)의 개인정보 수집·이용 동의 문구 버전. 문구(수집 항목 · 이용 목적 · 보유 기간)를 바꾸면 함께 올린다.
 * 접수 때 `consent_version` 으로 남는다(예약 폼의 `SGL_CONSENT_VERSION` 과 따로 센다).
 * - 2026-12-06.1: 처음 문구.
 */
export const INQUIRY_FORM_CONSENT_VERSION = "inquiry-2026-12-06.1";
/**
 * 상담 문의(자체 문의폼 · 고객 사이트 상담 폼) 동의 문구의 ‘보유 기간’ 줄. 회사 개인정보처리방침에 적힌 기간을 그대로 따른다(2026-12-08 사용자 결정):
 * 설정 › 고객 사이트의 ‘상담 문의 보유 기간’(`inquiry_retention_text`)에 처리방침의 문장을 적으면 그 문장이, 비워 두면 아래 기본 문장이 폼에 보인다.
 * 설정으로 바뀌는 문장이라 버전 상수로는 구분되지 않는다 — 접수할 때 고객이 본 문장을 `consent_retention` 으로 함께 남긴다.
 * 보유 기간이 지난 접수분을 지우는 일은 담당자가 직접 한다(자동으로 지우지 않는다 — 같은 날 사용자 결정).
 */
export const INQUIRY_RETENTION_DEFAULT = "상담 접수일로부터 1년 또는 삭제 요청 시까지";
export const INQUIRY_RETENTION_MAX = 80;
export function retentionText(v: unknown): string {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, INQUIRY_RETENTION_MAX) : "";
  return s || INQUIRY_RETENTION_DEFAULT;
}
/**
 * 접수 확인 알림톡 안내가 붙은 문의폼 동의 문구의 버전. 설정 › 알림 설정에서 고객 접수 확인이 켜져 있고 보낼 준비가 된 동안
 * 폼은 이용 목적에 ‘문의 접수 확인 안내’와 처리 위탁(카카오 알림톡 발송 대행사) 줄을 더해 보여 주고, 그 폼으로 들어온 접수에 이 버전이 남는다.
 * 안내 문구를 바꾸면 함께 올린다. 기본 문구(`INQUIRY_FORM_CONSENT_VERSION`)를 올리면 뒤의 날짜도 맞춰 올린다.
 * - 2026-12-08.1: 처음 문구.
 */
export const INQUIRY_FORM_CONSENT_VERSION_NOTICE = "inquiry-2026-12-08.1+alimtalk";
/** 문의폼에서 고르는 출발 공항과 희망 지역(글로 직접 적을 수도 있다). 문의관리가 읽는 이름과 같게 둔다(`inquiries/parse.ts`) */
export const INQUIRY_ORIGINS = ["인천", "김포", "부산", "대구", "청주", "제주", "무안"] as const;
export const INQUIRY_DESTINATIONS = ["다카마쓰", "마쓰야마", "벳부", "가고시마", "시즈오카", "미야자키", "후쿠오카", "구마모토"] as const;
/** 링크의 `?ch=` 값 → 접수 채널. 모르는 값은 홈페이지(web) */
export function inquiryChannelOf(ch: string | undefined): "instagram" | "kakao" | "direct" | "web" {
  const v = (ch ?? "").trim().toLowerCase();
  if (["insta", "instagram", "ig"].includes(v)) return "instagram";
  if (["kakao", "channel", "kakaotalk"].includes(v)) return "kakao";
  if (["direct", "tel", "call"].includes(v)) return "direct";
  return "web";
}

const AIRPORTS: Record<string, string> = { ICN: "인천", GMP: "김포", PUS: "부산", TAK: "다카마쓰", MYJ: "마쓰야마", KKJ: "기타큐슈", OIT: "오이타", FUK: "후쿠오카", KMI: "미야자키", CTS: "삿포로", FSZ: "시즈오카", NRT: "도쿄 나리타", HND: "도쿄 하네다", KIX: "오사카 간사이", TPE: "타이베이", CEB: "세부" };
export const airportName = (code: string) => (AIRPORTS[code] ? `${AIRPORTS[code]}(${code})` : code);
