/** 0=일 … 6=토 (JS Date.getDay 기준) */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type DayType = "weekday" | "weekend" | "holiday";
export type WeekdayRates = Record<Weekday, number>;

/** 요일별 1인 1박 단가(엔). 우선순위: 일자별 요금(dateRates) → 시즌 구간 → 요일 단가. */
export interface Hotel {
  id: string;
  name: string;
  region: string;
  nightlyRates: WeekdayRates;
  seasons?: { label: string; from: string; to: string; rates: Partial<WeekdayRates> }[];
  /** 일자별 요금 캘린더(숙박일 YYYY-MM-DD → 1인 1박 엔). 호텔이 날짜마다 요금을 주는 경우 */
  dateRates?: Record<string, number>;
  roomBasis?: string; // 예: 트윈룸 1인 기준
  memo?: string;
  /** 상품 코드의 호텔 자리에 들어가는 코드(영문 대문자·숫자 2자, 예: SK — 박수가 뒤에 붙어 SK03). 규칙은 `lib/products/codes.ts` */
  code?: string;
  updatedAt: string;
}

/** 골프장 요금표 한 행(기간별 평일/주말/연휴 1인 그린피, 엔). 우선순위: 스타일을 고른 라운드의 스타일 행 → 일자별 요금(dateRates) → 기간 요금 */
export interface GolfRatePeriod {
  label?: string;
  from: string;
  to: string;
  weekday: number | null;
  weekend: number | null;
  holiday: number | null;
  /** 플레이 스타일(셀프플레이·캐디포함 등). 값이 있는 행은 상품 라운드가 그 스타일을 지정했을 때만 쓴다 */
  style?: string;
}
export interface GolfCourse {
  id: string;
  name: string;
  region: string;
  tel?: string;
  holes: number;
  playStyle: string;
  periods: GolfRatePeriod[];
  /**
   * 일자별 요금 캘린더(플레이 날짜 YYYY-MM-DD → 1인 그린피 엔, 홀 수는 holes 기준). 골프장이 날짜마다 요금을 주는 경우
   * (토요일과 일요일 요금이 다르거나 주마다 다른 골프장). 적힌 날은 기간 요금 대신 이 금액을 쓴다 — 스타일을 고른 라운드는 그 스타일의 기간 요금을 그대로 쓴다.
   */
  dateRates?: Record<string, number>;
  notes?: string;
  /** 상품 코드의 골프장 자리에 들어가는 코드(영문 대문자·숫자 2자) */
  code?: string;
  updatedAt: string;
}

/** 출발 요일별 차량+지원비(원, 1인) */
export interface VehicleRule {
  id: string;
  name: string;
  region: string;
  feesByWeekday: WeekdayRates;
  memo?: string;
  /** 상품 코드의 이동(차량) 자리에 들어가는 코드(영문 대문자·숫자 2자) */
  code?: string;
  updatedAt: string;
}

export interface Settings {
  exchangeRate: number; // 1엔당 원
  margins: number[]; // 예: [0.15, 0.2]
  holidays: string[]; // 일본 공휴일(YYYY-MM-DD) — 골프 연휴요금 판정
  updatedAt: string;
}

/** 항공 운임 상태: 운임 확인 / 운항없음 / 미정 */
export type FareStatus = "ok" | "no_flight" | "sold_out" | "unknown";
export interface FlightFare {
  id: string; // `${flightNo}_${date}`
  airline: string; // RS
  flightNo: string; // RS741
  origin: string; // ICN
  destination: string; // TAK
  date: string; // 출발일 YYYY-MM-DD
  fareKrw: number | null; // 총액(세금 포함) 1인 원화
  status: FareStatus;
  source: "crawler" | "manual" | "import";
  capturedAt: string;
  meta?: Record<string, unknown>;
}

export type FareRequestStatus = "pending" | "in_progress" | "done" | "failed";
export interface FareRequest {
  id: string;
  flights: { flightNo: string; origin: string; destination: string }[];
  from: string;
  to: string;
  pax?: number; // 조회 기준 인원(기본 4)
  status: FareRequestStatus;
  productId?: string;
  note?: string;
  createdAt: string;
  claimedAt?: string;
  completedAt?: string;
  resultCount?: number;
  error?: string;
}

/** 그룹 운임 / 유택은 날짜·월별로 사람이 입력(항공사 그룹 견적) */
export type MoneyOrLabel = number | "미정" | "운항없음" | "마감";

export interface RowOverride {
  outboundFare?: MoneyOrLabel;
  inboundFare?: MoneyOrLabel;
  airIndivKrw?: number; // 인디비 항공 합계 직접 지정(운임 합과 다를 때)
  soldOut?: boolean; // 인디비 항공 마감
  hotelJpy?: number;
  golfJpy?: number;
  vehicleKrw?: number;
  extrasKrw?: number; // 기타 원가 합계 직접 지정
  airSurchargeKrw?: number;
  spotSpecial?: boolean; // 날짜 강조(스팟특가)
  groupSpecial?: boolean; // 그룹가 강조
  directSalePrice?: string; // 실제 판매가 표기(만원 단위, 예: "82,9" = 829,000원). 항공 포함 상품은 인스타직판 열
  memo?: string;
  hidden?: boolean; // 표에서 제외(출발 없는 날 등)
}

export interface FlightLeg {
  flightNo: string;
  origin: string;
  destination: string;
  dep: string; // HH:MM
  arr: string; // HH:MM
}

/**
 * 상위 상품(상품군) — 여행상품 엑셀 파일 1개에 해당.
 * 국가 › 지역 › 상품군 › 여행상품(Product, 시트) › 출발일별 행 순으로 내려간다.
 */
export interface ProductGroup {
  id: string;
  name: string; // 예: 다카마쓰 사카이데 그랜드호텔 (에어서울 조조)
  country: string; // 일본
  region: string; // 다카마쓰
  airline?: string; // RS
  summary?: string; // 한 줄 설명
  fileName?: string; // 원본·출력 엑셀 파일명
  sortOrder?: number;
  /** 고객 사이트(/sgl) 노출. 값이 없으면 공개(출발일이 남은 상품군만 실제로 보인다) */
  publicStatus?: "publish" | "hidden";
  publicTitle?: string; // 고객에게 보이는 상품명(없으면 name 에서 괄호 부분을 뺀 것)
  publicImage?: string; // 대표 사진 URL
  publicGallery?: string[]; // 상세 사진 URL
  publicDescription?: string; // 상세 소개 문단
  publicHighlights?: string[]; // 핵심 포인트(한 줄씩)
  createdAt: string;
  updatedAt: string;
}

/** 판매 유형: air = 항공 포함(인디비·그룹 원가), land = 현지착(항공 제외, 운임은 참고용) */
export type SaleType = "air" | "land";
/** 숙박 구성 한 구간(호텔과 박수). 순서대로 묵는다 */
export interface StaySpec { hotelId: string; nights: number }
/** 기타 원가 항목(석식·가이드비 등, 1인). krw 와 jpy 를 함께 주면 합산 */
export interface ExtraCost { label: string; krw?: number; jpy?: number }
/** 현지 케어비(1인 · 원) — 판매가에 들어 있지 않고 고객이 따로 내는 금액. prepaid = 출발 전, onsite = 현지에서 낸다 */
export interface CareFee { krw: number; pay: "prepaid" | "onsite" }

export interface Product {
  /** 고객 사이트에서 이 여행상품만 내린다(2027-01-02 — 목록의 스위치). 상품군이 숨김이면 이 값과 상관없이 보이지 않는다 */
  publicHidden?: boolean;
  id: string;
  name: string; // 시트명 (예: 다카마쓰 사카이데 그랜드호텔 3박 36홀)
  groupId?: string; // 상위 상품(상품군)
  saleType?: SaleType; // 기본 air
  paxBasis?: number; // 기준 인원(예: 4인)
  region: string;
  airline: string;
  outbound: FlightLeg;
  inbound: FlightLeg;
  nights: number;
  golfPlan: number[]; // 일자별 홀수 (예: [0,18,18,0])
  hotelId: string;
  stays?: StaySpec[]; // 호텔을 나눠 묵는 경우(박수 합 = nights). 없으면 hotelId 에서 nights 박
  hotelLabel?: string; // 헤더에 표시할 호텔 문구(대체 호텔 포함)
  golfCourseIds: string[]; // 라운드 순서대로 배정(부족하면 순환)
  golfStyles?: string[]; // 라운드별 플레이 스타일(golfCourseIds 와 같은 순서). 비우면 골프장 기본 요금
  golfLabel?: string; // 헤더에 표시할 골프 문구
  vehicleRuleId: string;
  extras?: ExtraCost[]; // 기타 원가(1인)
  note?: string; // 헤더 비고(추천 조합 등)
  /** 고객 사이트에 보이는 문구(원가 계산 · 엑셀에는 쓰지 않는다). 비우면 여행상품 구성에서 만든 문구만 보인다 */
  publicCourse?: string; // 골프장을 정해 두지 않은 일정의 골프장 문구. 예: 사카이데 · 고토히라 중 한 곳
  publicIncludes?: string[]; // 자동으로 만든 포함 사항 뒤에 더 적을 줄(조식 · 공항 송영 등)
  publicNotes?: string[]; // 알아 두실 점
  careFee?: CareFee; // 판매가와 따로 내는 현지 케어비
  exchangeRate: number;
  margins: number[];
  dateFrom: string;
  dateTo: string;
  groupFares: Record<string, MoneyOrLabel>; // date → 그룹 항공 기본가
  groupTaxByMonth: Record<string, MoneyOrLabel>; // YYYY-MM → 유류할증+택스
  overrides: Record<string, RowOverride>; // date → 수동 조정
  legend?: string; // 예: **노란색날짜 : 스팟특가**
  createdAt: string;
  updatedAt: string;
}

/** 견적 엔진 출력 — 엑셀 한 행 */
export interface QuoteRow {
  date: string;
  weekday: Weekday;
  weekdayLabel: string;
  returnDate: string;
  outboundFare: MoneyOrLabel | null;
  inboundFare: MoneyOrLabel | null;
  groupFare: MoneyOrLabel | null;
  groupTax: MoneyOrLabel | null;
  airIndiv: number | "미정" | "마감";
  airGroup: number | "미정";
  hotelJpy: number;
  hotelKrw: number;
  golfJpy: number;
  golfKrw: number;
  vehicleKrw: number;
  extrasKrw: number; // 기타 원가 합계(원)
  airSurchargeKrw: number;
  /** 현지착(land)은 항공을 뺀 원가. costGroup·salesGroup 은 인디비와 같은 값 */
  costIndiv: number | "미정" | "마감";
  costGroup: number | "미정";
  salesIndiv: (number | "미정" | "마감")[];
  salesGroup: (number | "미정" | "마감")[];
  salePriceKrw: number | null; // directSalePrice 를 원으로 환산
  saleMargin: number | null; // 판매가 기준 실제 수익률 = 1 − 원가 ÷ 판매가
  override: RowOverride;
  breakdown: {
    hotelNights: { date: string; weekday: Weekday; jpy: number; hotelId: string; hotelName: string }[];
    golfRounds: { date: string; weekday: Weekday; dayType: DayType; courseId: string; courseName: string; holes: number; jpy: number; style?: string }[];
    extras: { label: string; krw: number }[];
    fareMissing: boolean;
  };
}

export interface QuoteContext {
  hotel: Hotel | null;
  /** 숙박 구성(stays)에 쓰는 호텔들. 없으면 hotel 하나로 계산 */
  hotelsById?: Map<string, Hotel>;
  courses: GolfCourse[];
  vehicle: VehicleRule | null;
  holidays: Set<string>;
  fares: Map<string, FlightFare>; // `${flightNo}_${date}`
  /** 편명이 계절 등으로 바뀐 경우 대체 조회용: `${origin}_${destination}_${date}` → 같은 노선 운임들 */
  routeFares?: Map<string, FlightFare[]>;
}

/** 차량(택시·셔틀) 요금표 — 크롤링 원본 단위(1대 기준 엔) */
export interface VehicleFare {
  id: string; // `${provider}|${section}|${route}|${vehicleClass}`
  provider: string; // mk-tokyo …
  providerLabel: string; // MK택시 도쿄
  area: string; // 도쿄
  section: string; // 나리타 송영 / 하네다 샌딩 / 하네다 픽업
  validity?: string; // 2026년 5월 21일～
  route: string; // 도쿄도 23구⇒나리타 공항 / 大田(오오타)・品川(시나가와)
  vehicleClass: string; // Rolls-Royce / Mercedes-Maybach GLS 600
  priceJpy: number;
  unit: string; // 1대 / 30분당
  notes?: string;
  sourceUrl: string;
  capturedAt: string;
}

/** SGL VIP 사전신청 · 가입 신청(CMS 컬렉션 vip-applications). id 는 휴대폰 번호 해시 → 번호당 한 건 */
export interface VipApplication {
  id: string;
  name: string;
  phone: string; // 010-1234-5678
  instagram: string;
  regions: string[];
  used_sgl_before: boolean; // SGL 을 1번 이상 이용해 봤다고 체크
  status: "new" | "contacted" | "joined" | "cancelled";
  marketing_consent: boolean;
  privacy_consent_at: string;
  marketing_consent_at: string;
  consent_version: string;
  /** 가입 신청한 때(2026-12-28 부터). 없으면 사전신청만 한 건 */
  join_applied_at?: string;
  join_consent_version?: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_content: string;
  referrer: string;
  created_at: string;
  updated_at: string;
}
/** 매주 공개되는 VIP 혜택(CMS 컬렉션 vip-benefits) */
export interface VipBenefit {
  id: string;
  sort_order: number;
  status: string;
  reveal_at: string; // KST "2026-11-08T19:00"
  title: string;
  highlight: string;
  items?: string[];
  before_text?: string;
  after_text?: string;
  note?: string;
  image?: string;
  image_alt?: string;
}

/** 문의 접수 채널: 인스타(플러그인) · 카카오 채널 · 직판 · 홈페이지(/sgl 상담 폼) · 기타 */
export type InquiryChannel = "instagram" | "kakao" | "direct" | "web" | "etc";
/**
 * 문의 진행 단계(저장되는 값): 신규(상담 대기) → 상담 완료 → 견적서 송부 → 출발 확정 | 종료.
 * `in_progress` 는 예전 ‘상담중’과 같은 값이다(이름만 ‘상담 완료’로 바뀌었다). ‘여행 중’과 여행을 마친 뒤의 ‘종료’는 저장하지 않고 출발일·귀국일로 읽을 때 정한다(`phaseOf`).
 */
export type InquiryStatus = "new" | "in_progress" | "quoted" | "confirmed" | "closed";
/** 상담 완료 뒤의 갈래: 보류 · 견적 중 */
export type InquiryConsult = "hold" | "quoting";
/**
 * 문의 한 건(문의관리). 엑셀 '문의관리현황 목록' 한 줄에 해당한다.
 * 출발날짜·지역은 담당자가 적은 글 그대로 두고, 날짜·출발지·목적지·인원은 읽을 때 풀어낸다(src/lib/inquiries/parse.ts).
 */
export interface Inquiry {
  id: string;
  channel: InquiryChannel;
  receivedDate: string; // 접수일 YYYY-MM-DD, 모르면 ""
  /** 같은 고객이 다른 채널로도 문의한 경우(엑셀에서 채널 칸이 둘 이상 채워진 줄) */
  extraChannels?: { channel: InquiryChannel; date: string }[];
  name: string;
  phone?: string;
  departText: string; // 출발날짜 원문(12월4일 · 10월하순 · 날짜미정)
  departDate?: string; // 폼에서 날짜로 받은 경우 YYYY-MM-DD
  productText: string; // 상품내용(인천-벳부 3박4일 2명)
  route: string; // 고객이 원하는 지역(인천-가고시마)
  people?: number | null;
  status: InquiryStatus;
  /** 상담 완료(in_progress)일 때의 갈래. 다른 단계에서는 쓰지 않는다 */
  consult?: InquiryConsult;
  /** 귀국일 YYYY-MM-DD. 진행 화면에서 일정을 저장하면 채워진다(‘여행 중 → 종료’ 자동 전환의 기준) */
  returnDate?: string;
  confirmText?: string; // 출발 확정 내용(12월20일 출발 2명 확정)
  revisit?: boolean; // 재방문 고객
  memo: string; // 비고(상담 경과)
  message?: string; // 고객이 폼에 직접 적은 문의 내용
  /** 어디서 들어왔는가: sheet 엑셀 · manual 직접 등록 · sgl-web 고객 사이트 상담 폼 · sgl-form 자체 문의폼(/sgl-inquiry) · api 외부 연동(x-api-key) · form 외부 문의폼 자동 접수(/api/hooks/inquiries) */
  source: "sheet" | "manual" | "sgl-web" | "sgl-form" | "api" | "form";
  /** 문의폼 서비스가 준 접수 번호(같은 접수를 두 번 받지 않으려고 적어 둔다). form 으로 들어온 문의에만 있다 */
  externalId?: string;
  sheetRow?: number; // 엑셀에서 가져온 줄 번호(같은 날 접수된 문의의 순서 유지용)
  createdAt: string;
  updatedAt: string;
}

/** 수배 체크: 미수배 · 수배 요청 · 수배 확정 · 해당 없음(손님 발권 항공처럼 수배하지 않는 항목) */
export type FlowArrange = "none" | "requested" | "confirmed" | "na";
export interface FlowFlight { id: string; label: "out" | "in"; airline: string; flightNo: string; date: string; dep: string; from: string; to: string; arrDate: string; arr: string }
export interface FlowStay { id: string; hotel: string; roomType: string; checkIn: string; nights: number; rooms: number; reservationNo: string; tel: string; address: string }
export interface FlowRound { id: string; course: string; date: string; teeOff: string; holes: number; memo: string }
/**
 * 예약 일행. 여권번호 · 만료일 · 여권 사본은 **이 기록에 넣지 않고** 따로 잠가서 저장한다(`inquiries/passport-store.ts` — 2026-12-08 사용자 결정).
 * 생년월일 · 주민등록번호는 저장하지 않는다. 수배서(인쇄 화면 · 엑셀)에는 따로 읽은 여권번호 · 만료일이 실린다(`arrangePassports` — 같은 날 사용자 결정).
 */
export interface FlowTraveler { id: string; nameKo: string; surname: string; given: string; gender: "" | "M" | "F"; type: string; phone: string }
/**
 * 판매요금 한 줄: 판매항목(기본상품가 · 추가요금) · 요금구분 · 구분(성인) · 금액 · 인원.
 * alt = 선택안 이름(‘2/7 출발’ · ‘2/21 출발’처럼 확인용 견적서에 요금을 나란히 낼 때). 비우면 모든 선택안에 함께 들어가는 공통 줄이다.
 */
export interface FlowPriceLine { id: string; item: string; fareType: string; paxType: string; unit: number; qty: number; alt?: string }
/** 견적서의 종류: 확인용(고객이 보고 고르는 견적) → 결제용(고객이 확인한 최종 금액 — 결제 요청의 기준) */
export type FlowQuoteKind = "check" | "pay";
export type FlowPayKind = "deposit" | "balance" | "full";
export type FlowPayMethod = "card" | "bank";
export type FlowPayStatus = "requested" | "paid" | "cancelled";
/** 결제 요청 한 건. 금액은 견적 총액 안에서만 요청한다(취소한 요청은 합계에서 뺀다) */
export interface FlowPayment { id: string; kind: FlowPayKind; method: FlowPayMethod; amount: number; dueDate: string; link: string; memo: string; status: FlowPayStatus; requestedAt: string; requestedBy: string; paidDate?: string; paidBy?: string }
/** 일정표의 하루. 줄에는 `{출발편}` · `{귀국편}` · `{호텔}` · `{골프}` 같은 자리표를 쓸 수 있다(문서를 만들 때 그날의 값으로 바뀐다) */
export interface FlowDay { lines: string[]; breakfast: string; lunch: string; dinner: string }
export interface FlowItinerary { head: string; days: FlowDay[]; notes: { label: string; text: string }[] }
/**
 * 진행 이력 한 줄. type "edit" = 내용 수정(저장할 때 무엇이 바뀌었는지 — `flow-changes.ts` 가 문구를 만든다. 고객 이름 · 연락처 · 긴 글의 내용은 싣지 않는다).
 */
export interface FlowLog { at: string; by: string; type: "stage" | "quote" | "arrange" | "payment" | "confirm" | "local" | "booking" | "passport" | "edit"; text: string; forced?: boolean }
/** 확정서 · 일정표 발행 기록 한 줄(판마다 하나). note = 다시 발행한 이유 · 강제로 넘긴 이유, revokedAt = 출발 확정을 되돌린 때 */
export interface FlowConfirmIssue { version: number; at: string; by: string; note?: string; forced?: boolean; revokedAt?: string }
/**
 * 현지 현금 수취 한 건(골프장 점심비처럼 현지에서 현금으로 받은 금액 — 공식 결제금액에 더해지는 ‘알파’).
 * 매출 · 결제 요청에 넣지 않고 어느 문의에서 생긴 금액인지만 적어 둔다. `localfee.view` 가 있는 역할에만 보낸다.
 */
export interface FlowLocalCash { id: string; date: string; item: string; currency: "KRW" | "JPY"; amount: number; memo: string; at: string; by: string }
/**
 * 문의 한 건의 진행 기록(견적 · 수배 · 결제 · 확정서 · 일정표). 문의 id 와 같은 id 로 건별 저장한다(`inquiry-flows`).
 * 문의 목록(한 파일)은 가볍게 두려고 여기에 따로 둔다 — 목록은 이 기록을 읽지 않는다.
 */
export interface InquiryFlow {
  id: string;
  code: string; // 행사코드(행사명 칸에 인쇄)
  title: string; // 상품명
  agent: string; // 대리점(직판 등)
  manager: string; // 담당(연락처)
  productId?: string; // 불러온 여행상품
  saleType: "" | "air" | "land";
  departDate: string;
  returnDate: string;
  people: number;
  bookerName: string;
  bookerPhone: string;
  flights: FlowFlight[];
  stays: FlowStay[];
  rounds: FlowRound[];
  travelers: FlowTraveler[];
  priceLines: FlowPriceLine[];
  discount: number; // 총금액 할인(원)
  discountNote: string;
  includes: string[];
  excludes: string[];
  quoteNote: string;
  /** 예전 기록에만 남아 있는 칸(견적 유효기간). 2026-12-08 부터 유효기간을 두지 않아 화면 · 문서에서 쓰지 않는다 */
  quoteValidUntil?: string;
  /** 견적서 발행 기록. 고쳐서 다시 발행하면 version 이 오른다. kind 가 없는 예전 발행은 확인용으로 읽는다 */
  quote: { version: number; issuedAt?: string; issuedBy?: string; total?: number; kind?: FlowQuoteKind };
  /** 수배 체크(항공 · 호텔 · 골프장)와 수배서의 그 밖의 칸 */
  arrange: { air: FlowArrange; hotel: FlowArrange; golf: FlowArrange; memo: string };
  booking: { meal: string; insurance: string; golfPack: string; option: string; remark: string };
  payments: FlowPayment[];
  /**
   * 확정서 · 일정표 발행 기록(‘확정서로 변환하기’ · ‘다시 발행’). forced 는 조건이 채워지지 않은 채 발행한 경우.
   * version = 판(다시 발행하면 오른다 — 없는 예전 기록은 1판으로 읽는다), sig = 발행할 때 문서에 나가던 내용의 지문(그 뒤 내용이 바뀌었는지 가린다 — `confirmSig`),
   * history = 판별 발행 기록. 출발 확정을 되돌리면 issuedAt · issuedBy · forced · sig 는 지우고 version · history 는 남긴다(다음 발행이 다음 판이 된다).
   */
  confirm: { issuedAt?: string; issuedBy?: string; forced?: boolean; version?: number; sig?: string; history?: FlowConfirmIssue[] };
  itinerary: FlowItinerary;
  /** 단계별 담당자: 견적서 · 수배서 · 확정서 */
  assignees: { quote: string; arrange: string; confirm: string };
  /** 현지 현금 수취 기록. `localfee.view` 가 있는 역할에만 보내고 문서에는 싣지 않는다 */
  localCash?: FlowLocalCash[];
  /** 예전 양식의 현지 케어비 기록(2026-12-07 하루). 읽을 때 `localCash` 한 줄로 바꿔 읽고 새로 쓰지 않는다 */
  localCare?: { perPerson: number; people: number; collected: number; memo: string; updatedAt?: string; updatedBy?: string };
  /** 고유식별정보(여권번호) 처리 동의를 받은 날짜. 저장 본문으로 받지 않고 여권 API 의 동작으로만 바꾼다(적은 뒤에만 여권 정보를 넣는다 — 여권 정보 자체는 여기 두지 않는다) */
  passportConsent?: { date: string; by: string; at: string };
  /** 입금이 처음 확인될 때 자동으로 만든 예약(예약 목록 `cms-bookings`)의 예약번호 */
  bookingId?: string;
  logs: FlowLog[];
  createdAt: string;
  updatedAt: string;
}
/** 일정표 양식(‘기존 일정 불러오기’). 지역 · 박수별로 저장해 두고 다른 문의에서 불러온다 */
export interface ItineraryTemplate { id: string; name: string; region: string; itinerary: FlowItinerary; createdAt: string; updatedAt: string }

/** 정산 항목 구분: 항공비 · 호텔비 · 골프비 · 차량/이동비 · 식비 · 보험료 · 기타경비 · 기타수익 */
export type SettlementCategory = "air" | "hotel" | "golf" | "vehicle" | "meal" | "insurance" | "etc" | "income";
/** 지급 방식: 직불(현지에서 바로) · 후불(나중에 송금) · 선급(미리 지급) */
export type PayTiming = "direct" | "deferred" | "prepaid";
/** 지급 진행: 미지급 → 지급요청 → 지급완료 */
export type PayStatus = "unpaid" | "requested" | "paid";
/** 정산 항목 한 줄 = 거래처 한 곳에 줄(또는 받을) 돈 */
export interface SettlementLine {
  id: string;
  category: SettlementCategory;
  supplier: string; // 지출거래처(호텔·골프장·차량업체·식당·항공사)
  item: string; // 지급 항목 내역(12/1 숙박 1박, 12/2 18H 셀프플레이 …)
  currency: "KRW" | "JPY";
  unitAmount: number; // 1인(1단위) 금액 — currency 기준
  qty: number; // 인원(수량)
  exchangeRate: number; // 엔→원. KRW 줄은 1
  amountKrw?: number; // 원화 합계를 직접 정한 경우(실제 송금액 등). 없으면 단가 × 수량 × 환율
  timing: PayTiming;
  payStatus: PayStatus;
  payRequestDate?: string; // 지급요청일
  payDate?: string; // 지급일자
  memo?: string;
  source: "cost" | "manual"; // 여행상품에서 가져온 줄 / 직접 넣은 줄
}
/**
 * 정산 한 건 = 예약(행사) 한 건. 판매금액에서 거래처별 지급액을 빼 수익을 낸다.
 * 흐름: 예약 결제 → 여행상품에서 항목 가져오기 → 거래처별 지급 → 정산확정 → 마감.
 */
/** 고객 입금 한 건(계약금·잔금 등) */
export interface SettlementReceipt {
  id: string;
  date: string;
  amount: number;
  method?: "bank" | "card" | "cash" | "etc";
  memo?: string;
}
export interface Settlement {
  id: string;
  code: string; // 정산번호(S-261201-01)
  bookingId?: string; // 고객 사이트 예약(cms-bookings)의 id
  productId?: string; // 여행상품
  productName: string;
  region: string;
  customerName: string;
  departDate: string;
  returnDate: string;
  nights: number;
  people: number;
  saleAmount: number; // 판매금액(총액, 원)
  receipts: SettlementReceipt[]; // 입금 내역
  paidAmount: number; // 입금 합계(원) — 저장할 때 receipts 합으로 맞춘다
  exchangeRate: number; // 새 줄의 기본 환율
  lines: SettlementLine[];
  manager?: string; // 담당자
  confirmed: boolean; // 정산확정: 항목 수정 잠금(입금·지급 처리는 계속 가능)
  confirmedAt?: string;
  closed: boolean; // 정산마감: 전부 잠금
  closedAt?: string;
  memo?: string;
  createdAt: string;
  updatedAt: string;
}


/** 지출결의서 진행: 작성 → 결재상신 → 결재완료 → 지급완료 */
export type VoucherStatus = "draft" | "submitted" | "approved" | "paid";
/**
 * 지출결의서 한 장 = 거래처 한 곳에 한 번 보내는 돈. 지급 내역에서 고른 줄로 만들거나(행사 경비), 임차료처럼 행사와 무관한 지출을 직접 적는다.
 * 지급완료로 넘기면 묶인 정산 줄도 지급완료가 된다.
 */
export interface ExpenseVoucher {
  id: string;
  code: string; // 결의번호(V-261205-01)
  date: string; // 결의일자
  status: VoucherStatus;
  account: string; // 사용계정(행사경비·임차료 …)
  payee: string; // 거래처
  summary: string; // 적요
  currency: "KRW" | "JPY";
  foreignAmount?: number; // 엔화 금액(엔화로 보내는 경우)
  amountKrw: number; // 원화 금액
  payMethod: "transfer" | "card" | "cash";
  bankInfo?: string; // 지급 계좌(은행 · 계좌번호 · 예금주)
  payDueDate?: string; // 지급 예정일
  payDate?: string; // 지급일자
  links?: { settlementId: string; lineId: string }[]; // 묶인 정산 지급 항목
  settlementCodes?: string[]; // 묶인 정산번호(표시용)
  writer: string; // 작성자
  submittedAt?: string;
  submittedBy?: string; // 결재상신한 사람(표시 이름)
  submittedById?: string; // 결재상신한 계정(로그인 아이디). 본인이 올린 결의서를 본인이 결재완료하지 못하게 하는 데 쓴다
  approver?: string; // 결재자
  approvedAt?: string;
  memo?: string;
  createdAt: string;
  updatedAt: string;
}

/** 통장에 들어온 돈 한 건. 정산의 입금 내역과 이어 주면(연결) 그 정산에 입금 줄이 생긴다 */
export interface BankDeposit {
  id: string;
  date: string; // 입금일
  bank?: string; // 은행·계좌 별칭
  depositor: string; // 입금자명
  amount: number;
  kind: "booking" | "etc"; // 예약 입금 / 기타 입금(예약과 무관)
  matches: { settlementId: string; code: string; amount: number; receiptId: string }[];
  memo?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * 라운딩 · 숙박 한 줄의 수배 상태: 미수배(none) → 수배 요청(requested) → 수배 확정(confirmed). 어느 단계로든 되돌릴 수 있다.
 * 골프장 · 호텔에 예약을 넣었는가를 적는 값이고, 예약 상태(결제대기 · 예약확정)와는 다르다.
 */
export type ArrangeStatus = "none" | "requested" | "confirmed";

/** 라운딩 한 건(예약 × 날짜 × 골프장)에 담당자가 적어 두는 티오프·메모·수배 상태 */
export interface RoundNote {
  id: string; // `${tripKey}|${date}|${courseId}`
  teeOff?: string; // 08:12
  memo?: string;
  arrangeStatus?: ArrangeStatus; // 없으면 미수배(none) — 미수배는 저장하지 않는다
  arrangeDate?: string; // 수배 상태를 바꾼 날(한국시간 YYYY-MM-DD)
  updatedBy?: string; // 티오프·메모를 마지막으로 고친 사람(수배 상태만 바꾼 저장은 적지 않는다)
  updatedAt: string;
}

/** 숙박 한 건(예약 × 체크인 × 호텔)에 담당자가 적어 두는 메모(호텔 예약번호 · 객실 타입 등)·수배 상태 */
export type StayNote = Omit<RoundNote, "teeOff">; // id = `${tripKey}|${체크인}|${hotelId}`

/** 로그인 기록 한 줄 */
export interface LoginLog {
  id: string;
  at: string; // ISO
  name: string; // 입력한 계정
  ok: boolean;
  reason?: string; // 실패 사유
  ip?: string;
  ua?: string;
}

/**
 * 알림톡 발송 기록(컬렉션 `alimtalk-log`). **전화번호 · 이름 · 문의 내용은 적지 않는다.**
 * 고객 번호는 반복 발송을 막는 데 쓰는 짧은 해시(`key`)로만 남긴다. 30일이 지난 기록은 다음 발송 때 지운다.
 */
export interface AlimtalkLog {
  id: string;
  at: string; // ISO
  kind: "staff" | "customer" | "test";
  /** 알림을 부른 접수 경로(own-form · consult · hook) 또는 시험 발송(test) */
  source: string;
  /** 솔라피가 접수했는가(카카오 전달 결과가 아니다) */
  ok: boolean;
  /** 접수 실패 · 보내지 않은 이유 코드. 접수되면 빈 문자열 */
  code: string;
  /** 고객 번호의 해시(고객 접수 확인에만) */
  key?: string;
  /** 문의 id */
  ref?: string;
}
