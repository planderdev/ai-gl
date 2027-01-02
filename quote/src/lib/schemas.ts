import { z } from "zod";
import { isValidInstagram, isValidPhone, normalizeInstagram, normalizePhone, VIP_REGIONS } from "@/lib/sgl-vip/config";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const money = z.union([z.number(), z.literal("미정"), z.literal("운항없음"), z.literal("마감")]);
const weekdayRates = z.object({ 0: z.number(), 1: z.number(), 2: z.number(), 3: z.number(), 4: z.number(), 5: z.number(), 6: z.number() });

export const fareInputSchema = z.object({
  flightNo: z.string().min(3),
  origin: z.string().length(3),
  destination: z.string().length(3),
  date,
  fareKrw: z.number().nullable().optional(),
  status: z.enum(["ok", "no_flight", "sold_out", "unknown"]).optional(),
  source: z.enum(["crawler", "manual", "import"]).optional(),
  airline: z.string().optional(),
  capturedAt: z.string().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});
export const faresPostSchema = z.object({ fares: z.array(fareInputSchema).min(1).max(5000), requestId: z.string().optional() });

export const fareRequestSchema = z.object({
  flights: z.array(z.object({ flightNo: z.string(), origin: z.string(), destination: z.string() })).min(1),
  from: date,
  to: date,
  pax: z.number().int().min(1).max(9).optional(),
  productId: z.string().optional(),
  note: z.string().optional(),
});
export const fareRequestPatchSchema = z.object({
  status: z.enum(["pending", "in_progress", "done", "failed"]).optional(),
  resultCount: z.number().optional(),
  error: z.string().optional(),
  note: z.string().optional(),
});

const leg = z.object({ flightNo: z.string(), origin: z.string(), destination: z.string(), dep: z.string(), arr: z.string() });
// 수정(PATCH)용 스키마는 기본값이 없는 원형에서 만든다. zod 4 는 .partial() 뒤에도 .default() 를 채우므로,
// 기본값이 붙은 스키마로 부분 수정을 받으면 보내지 않은 필드(overrides·groupFares 등)가 빈 값으로 덮인다.
const productGroupBase = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  country: z.string().min(1),
  region: z.string().min(1),
  airline: z.string().optional(),
  summary: z.string().optional(),
  fileName: z.string().optional(),
  sortOrder: z.number().optional(),
  publicStatus: z.enum(["publish", "hidden"]).optional(),
  publicTitle: z.string().max(80).optional(),
  publicImage: z.string().max(600).optional(),
  publicGallery: z.array(z.string().max(600)).max(12).optional(),
  publicDescription: z.string().max(2000).optional(),
  publicHighlights: z.array(z.string().max(120)).max(8).optional(),
});
export const productGroupSchema = productGroupBase.extend({ country: z.string().min(1).default("일본") });
export const productGroupPatchSchema = productGroupBase.partial();

const productBase = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  groupId: z.string().optional(),
  saleType: z.enum(["air", "land"]).optional(),
  publicHidden: z.boolean().optional(),
  paxBasis: z.number().int().min(1).max(40).nullable().optional(),
  region: z.string().min(1),
  airline: z.string().min(1),
  outbound: leg,
  inbound: leg,
  nights: z.number().int().min(1).max(14),
  golfPlan: z.array(z.number().int().min(0)),
  hotelId: z.string(),
  stays: z.array(z.object({ hotelId: z.string().min(1), nights: z.number().int().min(1).max(14) })).optional(),
  hotelLabel: z.string().optional(),
  golfCourseIds: z.array(z.string()),
  golfStyles: z.array(z.string()).optional(),
  golfLabel: z.string().optional(),
  vehicleRuleId: z.string(),
  extras: z.array(z.object({ label: z.string().min(1), krw: z.number().optional(), jpy: z.number().optional() })).optional(),
  note: z.string().optional(),
  publicCourse: z.string().max(120).optional(),
  publicIncludes: z.array(z.string().max(120)).max(12).optional(),
  publicNotes: z.array(z.string().max(300)).max(12).optional(),
  careFee: z.object({ krw: z.number().int().positive(), pay: z.enum(["prepaid", "onsite"]) }).nullable().optional(),
  exchangeRate: z.number().positive(),
  margins: z.array(z.number().min(0).max(0.9)).min(1),
  dateFrom: date,
  dateTo: date,
  groupFares: z.record(z.string(), money),
  groupTaxByMonth: z.record(z.string(), money),
  overrides: z.record(z.string(), z.record(z.string(), z.unknown())),
  legend: z.string().optional(),
});
export const productSchema = productBase.extend({
  groupFares: productBase.shape.groupFares.default({}),
  groupTaxByMonth: productBase.shape.groupTaxByMonth.default({}),
  overrides: productBase.shape.overrides.default({}),
});
export const productPatchSchema = productBase.partial();

export const overridePatchSchema = z.object({
  date,
  patch: z.object({
    outboundFare: money.nullable().optional(),
    inboundFare: money.nullable().optional(),
    airIndivKrw: z.number().nullable().optional(),
    soldOut: z.boolean().nullable().optional(),
    hotelJpy: z.number().nullable().optional(),
    golfJpy: z.number().nullable().optional(),
    vehicleKrw: z.number().nullable().optional(),
    extrasKrw: z.number().nullable().optional(),
    airSurchargeKrw: z.number().nullable().optional(),
    spotSpecial: z.boolean().nullable().optional(),
    groupSpecial: z.boolean().nullable().optional(),
    directSalePrice: z.string().nullable().optional(),
    memo: z.string().nullable().optional(),
    hidden: z.boolean().nullable().optional(),
    groupFare: money.nullable().optional(), // product.groupFares 로 저장
  }),
});

// 상품 코드의 호텔 · 골프장 · 이동 자리 코드. 보내지 않으면 지금 값을 지키고 빈 값이면 지운다(`resolveCode`) — 형식 검사도 거기서 한다
const masterCode = z.string().max(12).optional();
export const hotelSchema = z.object({
  id: z.string().optional(), name: z.string().min(1), region: z.string().min(1), nightlyRates: weekdayRates,
  seasons: z.array(z.object({ label: z.string(), from: date, to: date, rates: weekdayRates.partial() })).optional(),
  dateRates: z.record(date, z.number()).optional(), roomBasis: z.string().optional(), memo: z.string().optional(), code: masterCode,
});
export const golfCourseSchema = z.object({
  id: z.string().optional(), name: z.string().min(1), region: z.string().min(1), tel: z.string().optional(), holes: z.number().int().default(18), playStyle: z.string().default("셀프플레이"),
  periods: z.array(z.object({ label: z.string().optional(), from: z.string(), to: z.string(), weekday: z.number().nullable(), weekend: z.number().nullable(), holiday: z.number().nullable(), style: z.string().optional() })),
  dateRates: z.record(date, z.number()).optional(), notes: z.string().optional(), code: masterCode,
});
export const vehicleRuleSchema = z.object({ id: z.string().optional(), name: z.string().min(1), region: z.string().min(1), feesByWeekday: weekdayRates, memo: z.string().optional(), code: masterCode });
/** 기초 코드를 고치는 동작(`/api/product-codes`). 형식 · 겹침 검사는 서비스(`products/codes-service.ts`)가 한다 */
export const productCodeActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("region"), id: z.string().min(1).max(80).optional(), name: z.string().max(60).optional(), country: z.string().max(60), code: z.string().max(12) }),
  z.object({ action: z.literal("code"), kind: z.enum(["hotel", "golf", "vehicle"]), id: z.string().min(1).max(200), code: z.string().max(12) }),
  z.object({ action: z.literal("link"), id: z.string().min(1).max(80), name: z.string().min(1).max(60) }),
]);
export const settingsSchema = z.object({ exchangeRate: z.number().positive().optional(), margins: z.array(z.number()).optional(), holidays: z.array(date).optional() });

const clipped = z.string().transform((v) => v.slice(0, 300)).default("");
export const vipApplySchema = z.object({
  name: z.string().trim().min(1, "이름을 입력해 주세요").max(30, "이름은 30자까지 입력할 수 있어요"),
  phone: z.string().transform(normalizePhone).refine(isValidPhone, "휴대폰 번호를 정확히 입력해 주세요"),
  instagram: z.string().transform(normalizeInstagram).refine(isValidInstagram, "인스타그램 아이디를 확인해 주세요").default(""),
  regions: z.array(z.enum(VIP_REGIONS)).max(VIP_REGIONS.length).default([]),
  usedBefore: z.boolean().default(false),
  privacyConsent: z.literal(true, "개인정보 수집·이용에 동의해 주세요"),
  marketingConsent: z.boolean().default(false),
  website: z.string().max(300).default(""), // 허니팟: 사람에게는 보이지 않는 입력란
  utm_source: clipped, utm_medium: clipped, utm_campaign: clipped, utm_content: clipped, referrer: clipped,
});
export type VipApplyInput = z.infer<typeof vipApplySchema>;

/* ---------- SGL 고객 사이트(/sgl) 공개 폼 ---------- */
const personName = z.string().trim().min(1, "이름을 입력해 주세요").max(30, "이름은 30자까지 입력할 수 있어요");
const mobile = z.string().transform(normalizePhone).refine(isValidPhone, "휴대폰 번호를 정확히 입력해 주세요");
const utm = { utm_source: clipped, utm_medium: clipped, utm_campaign: clipped, utm_content: clipped, referrer: clipped };
const honeypot = z.string().max(300).default("");
export const sglInquirySchema = z.object({
  name: personName,
  phone: mobile,
  contact: z.enum(["phone", "kakao"]).default("phone"),
  region: z.string().trim().max(40).default(""),
  packageId: z.string().max(200).default(""),
  sheetId: z.string().max(200).default(""),
  date: z.union([date, z.literal("")]).default(""),
  people: z.number().int().min(1).max(99).nullable().default(null),
  message: z.string().trim().max(2000, "문의 내용은 2,000자까지 입력할 수 있어요").default(""),
  privacyConsent: z.literal(true, "개인정보 수집·이용에 동의해 주세요"),
  marketingConsent: z.boolean().default(false),
  website: honeypot,
  ...utm,
});
export type SglInquiryInput = z.infer<typeof sglInquirySchema>;
/**
 * 자체 문의폼(/sgl-inquiry, POST /api/public/sgl-inquiry). 고객 사이트의 상품 목록과 상관없이 받는다.
 * 출발 시기는 날짜(date)나 글(when — "1월 하순") 가운데 아는 쪽만 적는다. 접수 채널은 링크의 `?ch=` 로 정해진다.
 */
export const ownInquirySchema = z.object({
  name: personName,
  phone: mobile,
  contact: z.enum(["phone", "kakao"]).default("phone"),
  channel: z.enum(["instagram", "kakao", "direct", "web"]).default("web"),
  departure: z.string().trim().max(20).default(""),
  destination: z.string().trim().max(60).default(""),
  date: z.union([date, z.literal("")]).default(""),
  when: z.string().trim().max(60, "출발 시기는 60자까지 입력할 수 있어요").default(""),
  people: z.number("인원은 숫자로 입력해 주세요").int("인원은 1~99명으로 입력해 주세요").min(1, "인원은 1~99명으로 입력해 주세요").max(99, "인원은 1~99명으로 입력해 주세요").nullable().default(null),
  plan: z.string().trim().max(200, "희망 일정은 200자까지 입력할 수 있어요").default(""),
  message: z.string().trim().max(2000, "문의 내용은 2,000자까지 입력할 수 있어요").default(""),
  privacyConsent: z.literal(true, "개인정보 수집·이용에 동의해 주세요"),
  marketingConsent: z.boolean().default(false),
  /** 폼이 ‘접수 확인을 카카오 알림톡으로 보냅니다’ 안내를 보여 준 접수인가. 참일 때만 고객에게 접수 확인을 보낸다(안내를 못 본 고객에게 보내지 않게) */
  alimtalkNotice: z.boolean().default(false),
  website: honeypot,
  ...utm,
});
export type OwnInquiryInput = z.infer<typeof ownInquirySchema>;
/** 예약 대상은 여행상품(sheetId) 아니면 포스터 상품(posterId) 하나다(포스터 상품은 ‘예약 받기’를 켠 것만 — 금액은 서버가 포스터 기록에서 다시 계산한다) */
export const sglBookingSchema = z.object({
  sheetId: z.string().max(200).default(""),
  posterId: z.string().max(200).default(""),
  date,
  people: z.number().int().min(1).max(40),
  name: personName,
  phone: mobile,
  email: z.union([z.email("이메일 주소를 확인해 주세요"), z.literal("")]).default(""),
  companions: z.string().trim().max(1000).default(""),
  request: z.string().trim().max(2000).default(""),
  privacyConsent: z.literal(true, "개인정보 수집·이용에 동의해 주세요"),
  termsConsent: z.literal(true, "예약·취소 규정을 확인해 주세요"),
  website: honeypot,
  ...utm,
}).refine((v) => !!v.sheetId !== !!v.posterId, { path: ["sheetId"], message: "예약할 상품을 다시 선택해 주세요" });
export type SglBookingInput = z.infer<typeof sglBookingSchema>;
export const sglPaymentSchema = z.object({
  k: z.string().min(8).max(64),
  method: z.enum(["card", "bank", "onsite"]),
  plan: z.enum(["deposit", "full"]).default("full"),
  depositor: z.string().trim().max(30).default(""),
});
export const sglLookupSchema = z.object({ no: z.string().trim().min(6).max(30), phone: mobile });
/** 고객 사이트 회원 가입(카카오 로그인 뒤 한 번) · 내 정보 수정. 카카오 회원번호는 서명된 쿠키에서만 읽는다 — 요청 본문으로 받지 않는다 */
export const memberJoinSchema = z.object({ name: personName, phone: mobile, privacyConsent: z.literal(true, "개인정보 수집·이용에 동의해 주세요"), website: honeypot });
export const memberProfileSchema = z.object({ name: personName, phone: mobile });
/** 마이페이지 예약 내역에서 빼기(예약번호만 받는다 — 누구의 목록인지는 로그인 쿠키로 안다) */
export const memberBookingRemoveSchema = z.object({ no: z.string().trim().min(1).max(30) });
/** 관리자 화면: 회원의 내역에 예약을 담아 주거나(add) 목록에서 뺀다(remove). 문의는 빼기만 한다 */
export const memberLinkActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), no: z.string().trim().min(1).max(30) }),
  z.object({ action: z.literal("remove"), kind: z.enum(["bookings", "inquiries"]), ref: z.string().trim().min(1).max(80) }),
]);

/** 문의관리. 수정(PATCH)에 기본값이 끼어들지 않도록 어느 칸에도 .default() 를 두지 않는다 */
const inquiryBase = z.object({
  channel: z.enum(["instagram", "kakao", "direct", "web", "etc"]),
  receivedDate: z.union([date, z.literal("")]),
  name: z.string().trim().min(1, "이름을 입력하세요").max(60),
  phone: z.string().trim().max(30).nullable(),
  departText: z.string().trim().max(100),
  departDate: z.union([date, z.literal("")]).nullable(),
  productText: z.string().trim().max(300),
  route: z.string().trim().max(100),
  people: z.number().int().min(1).max(999).nullable(),
  status: z.enum(["new", "in_progress", "quoted", "confirmed", "closed"]),
  consult: z.enum(["hold", "quoting"]).nullable(),
  confirmText: z.string().trim().max(200).nullable(),
  revisit: z.boolean().nullable(),
  memo: z.string().max(4000),
});
/** force: 단계 조건이 남아 있어도 넘긴다(‘강제로 넘기기’). 문의에 저장하는 칸이 아니다 */
export const inquiryPatchSchema = inquiryBase.partial().extend({ force: z.boolean().optional() });
export const inquiryCreateSchema = inquiryBase.partial().extend({ name: inquiryBase.shape.name });
/**
 * 문의폼 자동 접수(POST /api/hooks/inquiries). 문의폼 서비스가 보내는 값이라 글자 그대로 받고(숫자·날짜도 글로 올 수 있다) 서버에서 문의 칸으로 옮긴다.
 * 모르는 칸은 버린다(zod 기본 동작). 길이 제한은 문의관리의 칸과 같다.
 */
const formText = (max: number) => z.string().trim().max(max);
export const formInquirySchema = z.object({
  name: inquiryBase.shape.name,
  phone: formText(30).nullish(),
  channel: inquiryBase.shape.channel.optional(),
  departure: formText(40).nullish(), // 출발지(인천)
  destination: formText(60).nullish(), // 가고 싶은 지역(가고시마)
  departDate: formText(100).nullish(), // 출발 날짜: 2027-01-15 또는 “1월 중순” 같은 글
  people: z.union([z.number().int().min(1).max(999), formText(20)]).nullish(), // 4 또는 “4명”
  product: formText(300).nullish(), // 상품 · 일정(3박4일 …)
  message: z.string().trim().max(2000).nullish(), // 고객이 적은 문의 내용
  externalId: z.string().trim().min(1).max(120).regex(/^[\w.:@-]+$/, "externalId 는 영문·숫자와 . : @ _ - 만 씁니다").nullish(),
});

/** 정산관리. 수정(PATCH)에 기본값이 끼어들지 않도록 .default() 를 두지 않는다 */
const settlementLineSchema = z.object({
  id: z.string().min(1).max(60),
  category: z.enum(["air", "hotel", "golf", "vehicle", "meal", "insurance", "etc", "income"]),
  supplier: z.string().trim().max(100),
  item: z.string().trim().max(200),
  currency: z.enum(["KRW", "JPY"]),
  unitAmount: z.number().min(-1e10).max(1e10),
  qty: z.number().min(0).max(100000),
  exchangeRate: z.number().positive().max(10000),
  amountKrw: z.number().min(-1e11).max(1e11).nullable().optional(),
  timing: z.enum(["direct", "deferred", "prepaid"]),
  payStatus: z.enum(["unpaid", "requested", "paid"]),
  payRequestDate: z.union([date, z.literal("")]).nullable().optional(),
  payDate: z.union([date, z.literal("")]).nullable().optional(),
  memo: z.string().max(500).nullable().optional(),
  source: z.enum(["cost", "manual"]),
});
const settlementReceiptSchema = z.object({
  id: z.string().min(1).max(120),
  date,
  amount: z.number().min(-1e11).max(1e11),
  method: z.enum(["bank", "card", "cash", "etc"]).nullable().optional(),
  memo: z.string().max(200).nullable().optional(),
});
const settlementHead = z.object({
  customerName: z.string().trim().min(1, "예약자 이름을 입력하세요").max(60),
  productName: z.string().trim().max(200),
  region: z.string().trim().max(40),
  departDate: date,
  nights: z.number().int().min(0).max(60),
  people: z.number().int().min(1, "인원은 1명 이상이어야 합니다").max(999),
  saleAmount: z.number().min(0).max(1e11),
  exchangeRate: z.number().positive().max(10000),
  manager: z.string().trim().max(40),
  memo: z.string().max(2000),
});
export const settlementCreateSchema = settlementHead.partial().extend({
  customerName: settlementHead.shape.customerName, departDate: date, people: settlementHead.shape.people,
  productId: z.string().max(200).optional(), bookingId: z.string().max(100).optional(), paidAmount: z.number().min(0).max(1e11).optional(), paidDate: date.optional(),
});
export const settlementPatchSchema = settlementHead.partial().extend({ lines: z.array(settlementLineSchema).max(300).optional(), receipts: z.array(settlementReceiptSchema).max(100).optional(), confirmed: z.boolean().optional(), closed: z.boolean().optional() });
export const settlementPaySchema = z.object({
  lines: z.array(z.object({ settlementId: z.string().min(1), lineId: z.string().min(1) })).min(1).max(2000),
  payStatus: z.enum(["unpaid", "requested", "paid"]),
  date: date.optional(),
});
export const settlementStageSchema = z.object({ ids: z.array(z.string().min(1)).min(1).max(500), action: z.enum(["confirm", "unconfirm", "close", "reopen"]) });

/** 라운딩 · 숙박 현황의 수배 상태(미수배 · 수배 요청 · 수배 확정) */
const arrangeStatus = z.enum(["none", "requested", "confirmed"]);
/** 라운딩 현황의 티오프·메모·수배 상태. 보낸 칸만 바꾼다(기본값을 두지 않는다) */
export const roundNoteSchema = z.object({ id: z.string().min(3).max(300), teeOff: z.union([z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM"), z.literal("")]).optional(), memo: z.string().max(300).optional(), arrangeStatus: arrangeStatus.optional() });
/** 숙박 현황의 메모·수배 상태. 보낸 칸만 바꾼다 */
export const stayNoteSchema = z.object({ id: z.string().min(3).max(300), memo: z.string().max(300).optional(), arrangeStatus: arrangeStatus.optional() });

/** 지출결의서. 수정(PATCH)에 기본값이 끼어들지 않도록 .default() 를 두지 않는다 */
const voucherBase = z.object({
  date,
  account: z.string().trim().max(40),
  payee: z.string().trim().min(1, "거래처를 입력하세요").max(100),
  summary: z.string().trim().min(1, "적요를 입력하세요").max(200),
  currency: z.enum(["KRW", "JPY"]),
  foreignAmount: z.number().min(0).max(1e11).nullable(),
  amountKrw: z.number().min(0, "금액은 0 이상이어야 합니다").max(1e11),
  payMethod: z.enum(["transfer", "card", "cash"]),
  bankInfo: z.string().trim().max(120),
  payDueDate: z.union([date, z.literal("")]),
  memo: z.string().max(1000),
});
export const voucherCreateSchema = voucherBase.partial().extend({ date, payee: voucherBase.shape.payee, summary: voucherBase.shape.summary, amountKrw: voucherBase.shape.amountKrw });
export const voucherPatchSchema = voucherBase.partial();
export const voucherStatusSchema = z.object({ ids: z.array(z.string().min(1)).min(1).max(500), action: z.enum(["submit", "approve", "unapprove", "reject", "pay", "unpay"]), date: date.optional() });
export const voucherFromLinesSchema = z.object({ lines: z.array(z.object({ settlementId: z.string().min(1), lineId: z.string().min(1) })).min(1).max(2000), date: date.optional() });

/** 유류할증료 기준 금액을 여행상품 유택에 반영(부가정보 › 유류할증료) */
export const surchargeApplySchema = z.object({ items: z.array(z.object({ productId: z.string().min(1), month: z.string().regex(/^\d{4}-\d{2}$/), from: money, expect: z.number().int().positive() })).min(1).max(500) });

/** 환불 현황 › 이 금액으로 확정. 금액은 서버가 다시 계산하고, expect(화면에서 본 환불 예정액)는 지금 계산과 같은지 견주는 데만 쓴다 */
export const refundConfirmSchema = z.object({ bookingId: z.string().trim().min(1).max(80), expect: z.number().int().min(0).max(1e11) });

/** 은행 입금 */
const depositBase = z.object({
  date,
  bank: z.string().trim().max(40),
  depositor: z.string().trim().max(60),
  amount: z.number().int("금액은 원 단위 정수로 적어 주세요").min(1, "금액은 1원 이상이어야 합니다").max(1e11),
  kind: z.enum(["booking", "etc"]),
  memo: z.string().max(300),
});
/** allowDuplicate: 같은 입금(입금일 · 입금자 · 금액)이 있어도 넣겠다고 담당자가 고른 줄. 저장하지 않는 요청 값이다. rows 밖에 주면 보낸 줄 전부에 적용 */
const depositRow = depositBase.partial().extend({ date, depositor: depositBase.shape.depositor, amount: depositBase.shape.amount, allowDuplicate: z.boolean().optional() });
export const depositCreateSchema = z.object({ rows: z.array(depositRow).min(1).max(500), allowDuplicate: z.boolean().optional() });
export const depositPatchSchema = depositBase.partial().extend({ allowDuplicate: z.boolean().optional() });
export const depositMatchSchema = z.object({ matches: z.array(z.object({ settlementId: z.string().min(1), amount: z.number().int().min(1).max(1e11) })).min(1).max(20) });

/**
 * 문의 진행(견적 · 수배 · 결제 · 확정서 · 일정표). 화면이 통째로 보내는 저장 본문이라 기본값을 두지 않는다.
 * 결제 요청 · 발행 기록 · 이력 · 현지 현금 수취 · 예약 연결은 이 본문으로 받지 않고 동작(flowActionSchema)으로만 바꾼다.
 */
const dayOrEmpty = z.union([date, z.literal("")]);
const txt = (max: number) => z.string().trim().max(max);
const rowKey = z.string().trim().min(1).max(60);
const flowItinerary = z.object({
  head: z.string().max(500),
  days: z.array(z.object({ lines: z.array(z.string().max(300)).max(30), breakfast: txt(60), lunch: txt(60), dinner: txt(60) })).max(31),
  notes: z.array(z.object({ label: txt(40), text: z.string().max(2000) })).max(12),
});
const flowArrange = z.enum(["none", "requested", "confirmed", "na"]);
export const flowBodySchema = z.object({
  expect: z.string().max(40).optional(),
  code: txt(60), title: txt(200), agent: txt(60), manager: txt(80), productId: txt(120).nullable().optional(), saleType: z.enum(["", "air", "land"]),
  departDate: dayOrEmpty, returnDate: dayOrEmpty, people: z.number().int().min(0).max(999), bookerName: txt(60), bookerPhone: txt(30),
  flights: z.array(z.object({ id: rowKey, label: z.enum(["out", "in"]), airline: txt(40), flightNo: txt(20), date: dayOrEmpty, dep: txt(10), from: txt(40), to: txt(40), arrDate: dayOrEmpty, arr: txt(10) })).max(8),
  stays: z.array(z.object({ id: rowKey, hotel: txt(100), roomType: txt(40), checkIn: dayOrEmpty, nights: z.number().int().min(0).max(60), rooms: z.number().int().min(0).max(200), reservationNo: txt(60), tel: txt(40), address: txt(200) })).max(10),
  rounds: z.array(z.object({ id: rowKey, course: txt(100), date: dayOrEmpty, teeOff: txt(20), holes: z.number().int().min(0).max(54), memo: txt(200) })).max(20),
  travelers: z.array(z.object({ id: rowKey, nameKo: txt(40), surname: txt(40), given: txt(60), gender: z.enum(["", "M", "F"]), type: txt(10), phone: txt(30) })).max(60),
  priceLines: z.array(z.object({ id: rowKey, item: txt(40), fareType: txt(60), paxType: txt(20), unit: z.number().int().min(0).max(1_000_000_000), qty: z.number().int().min(0).max(999), alt: txt(30).optional() })).max(30),
  discount: z.number().int().min(0).max(1_000_000_000), discountNote: txt(100),
  includes: z.array(txt(200)).max(40), excludes: z.array(txt(200)).max(40), quoteNote: z.string().max(2000),
  arrange: z.object({ air: flowArrange, hotel: flowArrange, golf: flowArrange, memo: z.string().max(1000) }),
  booking: z.object({ meal: txt(100), insurance: txt(100), golfPack: txt(100), option: txt(200), remark: z.string().max(1000) }),
  itinerary: flowItinerary,
  assignees: z.object({ quote: txt(40), arrange: txt(40), confirm: txt(40) }),
});
/** 결제 링크는 http(s) 주소만 받는다(화면에서 그대로 링크로 건다) */
const payLink = z.union([z.literal(""), z.string().trim().max(500).regex(/^https?:\/\//i, "결제 링크는 http:// 또는 https:// 로 시작해야 합니다")]);
/**
 * 여권 정보 동작(`/api/inquiries/[id]/passports`). 여권번호의 형식은 서비스(`passports.ts`)가 본다 — 검증 오류 응답에 값이 실리지 않게 여기서는 길이만 본다.
 * 사본 이미지는 이 본문으로 받지 않는다(`…/passports/image` 에 바이트 그대로).
 */
export const passportActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set"), travelerId: rowKey, no: z.string().max(40).default(""), expiry: z.string().max(10).default("") }),
  z.object({ action: z.literal("reveal"), travelerId: rowKey }),
  z.object({ action: z.literal("remove"), travelerId: rowKey }),
  z.object({ action: z.literal("clear") }),
  // 고유식별정보 처리 동의를 받은 날짜(빈 값 = 지움). 날짜 검사는 서비스에서 한다
  z.object({ action: z.literal("consent"), date: z.string().max(10).default("") }),
]);
export const flowActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("issue-quote"), kind: z.enum(["check", "pay"]) }),
  // 확정서 · 일정표 다시 발행(출발 확정 뒤) — note = 다시 발행하는 이유
  z.object({ action: z.literal("issue-confirm"), note: txt(200).optional() }),
  z.object({ action: z.literal("stage"), to: z.enum(["new", "in_progress", "quoted", "confirmed", "closed"]), consult: z.enum(["hold", "quoting", ""]).nullable().optional(), force: z.boolean().optional(), note: txt(200).optional() }),
  z.object({ action: z.literal("pay-add"), kind: z.enum(["deposit", "balance", "full"]), method: z.enum(["card", "bank"]), amount: z.number().int().min(1, "요청 금액을 넣으세요").max(1_000_000_000), dueDate: dayOrEmpty, link: payLink, memo: txt(300) }),
  z.object({ action: z.literal("pay-set"), paymentId: rowKey, status: z.enum(["requested", "paid", "cancelled"]).optional(), paidDate: dayOrEmpty.optional(), dueDate: dayOrEmpty.optional(), link: payLink.optional(), memo: txt(300).optional() }),
  z.object({ action: z.literal("local-add"), date, item: z.string().trim().min(1, "내역을 적으세요").max(80), currency: z.enum(["KRW", "JPY"]), amount: z.number().int().min(1, "금액을 넣으세요").max(1_000_000_000), memo: txt(300) }),
  z.object({ action: z.literal("local-remove"), entryId: rowKey }),
]);
export const itineraryTemplateSchema = z.object({ id: txt(60).optional(), name: z.string().trim().min(1, "양식 이름을 입력하세요").max(60), region: txt(40), itinerary: flowItinerary });
