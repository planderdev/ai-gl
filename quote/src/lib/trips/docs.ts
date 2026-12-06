import { cache } from "react";
import type { RoundNote } from "@/types";
import { collectionById } from "@/lib/cms/schema";
import { getItem, getSiteSettings } from "@/lib/cms/service";
import { airlineName } from "@/lib/format";
import { golfCourses, hotels } from "@/lib/masters/service";
import { addDays } from "@/lib/pricing/date";
import { productGroups, products } from "@/lib/products/service";
import { publicOutline, publicTitleOf, toConfig } from "@/lib/sgl/catalog";
import { airportName, cancelPolicy, type PublicSheet } from "@/lib/sgl/config";
import { arrangementsOf, listRoundNotes } from "./rounds";
import { listTrips, type Trip } from "./service";

/**
 * 예약 문서(예약 확정서 · 여행 일정표) — 행사 한 건을 고객에게 보낼 문서 내용으로 바꾼다(읽기만, 저장하지 않는다).
 * - 고객에게 나가는 문서다. 금액은 행사(Trip)의 판매·입금·미수만 쓰고, 정산의 지급 줄·원가·마진은 읽지 않는다.
 * - 일정은 `arrangementsOf()`(원가표에 출발일 대입)와 `round-notes`(티오프·메모)에서 온다. 원가표와 이어지지 않은 행사는 일정·포함 사항이 비어 있다.
 * - 귀국일 줄: 항공 포함 상품은 오는 편이 실리고, 현지착 상품은 항공편이 없으므로 ‘귀국’이라고만 적는다(편명·시간은 비운다).
 * - 상품명은 고객이 본 이름을 쓴다: 예약의 상품명 → 상품군의 고객용 이름 · 일정(고객 사이트와 같은 표기) → 행사의 상품명. 원가표(시트) 이름은 내부용이라 그대로 쓰지 않는다.
 * - 회사·연락처·계좌·안내 문구는 설정(고객 사이트와 같은 값)에서만 가져오고, 설정에 없는 값은 빈칸으로 둔다.
 */
export interface DocFlight { label: "가는 편" | "오는 편"; date: string; flightNo: string; airline: string; from: string; to: string; dep: string; arr: string }
/** return: 항공편을 싣지 않는 문서(현지착)의 귀국일 표시. 그날이 귀국일이라는 것만 적고 편명·시간은 지어내지 않는다 */
export interface DocEvent { kind: "flight" | "golf" | "return"; time: string; title: string; detail: string; memo: string }
export interface DocDay { n: number; date: string; events: DocEvent[]; stay: string }
export interface DocStay { hotel: string; checkIn: string; checkOut: string; nights: number }
export interface TripDoc {
  trip: Pick<Trip, "key" | "code" | "href" | "bookingId" | "settlementId" | "settlementCode" | "customerName" | "people" | "productName" | "region" | "departDate" | "returnDate" | "nights" | "status" | "saleAmount" | "paidAmount" | "receivable">;
  /** 원가표와 이어져 일정을 만들 수 있었는가 */
  linked: boolean;
  outline: Pick<PublicSheet, "saleType" | "includes" | "excludes" | "note"> | null;
  flights: DocFlight[];
  days: DocDay[];
  stays: DocStay[];
  /** 메모가 하나라도 있는가(화면의 '메모 빼기' 버튼용) */
  hasMemo: boolean;
  issuer: { brand: string; company: string; ceo: string; bizNo: string; license: string; address: string; tel: string; hours: string };
  /** 설정 › 결제 설정에서 '예약 문서에 계좌 표시'를 켜고 계좌를 적었을 때만 채워진다 */
  bank: { name: string; holder: string; account: string } | null;
  /** 잔금 기한(출발 N일 전). 설정에 일수를 적었고 그 날짜가 아직 지나지 않았을 때만 */
  balanceDue: string;
  notices: { title: string; lines: string[] }[];
  /** 설정이 비어 문서에 빈칸으로 나가는 항목(화면 안내용, 인쇄되지 않는다) */
  missing: string[];
}

const MAX_DAYS = 31; // 날짜가 잘못 들어간 예약이 수백 줄짜리 표를 만들지 않게
const on = (v: unknown) => v === true || v === 1 || v === "1" || v === "true";
const filled = (v: unknown) => (typeof v === "number" ? Number.isFinite(v) : typeof v === "string" && v.trim() !== "");

/**
 * 주소의 값(예약번호 · 정산 id · 정산번호)으로 행사 한 건을 찾는다. 정산 상세에서는 정산 id 로 열고,
 * 정산번호(S-YYMMDD-NN)는 화면에 보이는 번호라 손으로 적어 열 때 쓴다(대소문자 · 앞뒤 빈칸은 가리지 않는다).
 */
export const findTrip = cache(async (key: string): Promise<Trip | null> => {
  const trips = await listTrips();
  const code = key.trim().toUpperCase();
  return trips.find((t) => t.key === key) ?? trips.find((t) => t.settlementId === key) ?? (code ? trips.find((t) => t.settlementCode?.toUpperCase() === code) : undefined) ?? null;
});

export async function tripDocument(key: string, opt: { today: string; memo?: boolean }): Promise<TripDoc | null> {
  const t = await findTrip(key);
  if (!t) return null;
  const [settings, product, notes, booking] = await Promise.all([
    getSiteSettings(),
    t.productId ? products().get(t.productId).catch(() => null) : null,
    listRoundNotes().catch(() => [] as RoundNote[]),
    t.bookingId ? getItem(collectionById("bookings")!, t.bookingId).catch(() => null) : null,
  ]);
  const group = product?.groupId ? await productGroups().get(product.groupId).catch(() => null) : null;
  let productName = typeof booking?.product_title === "string" ? booking.product_title.trim() : "";
  const cfg = toConfig(settings);
  const usable = !!product && t.status !== "cancelled" && !!t.departDate;

  let outline: TripDoc["outline"] = null;
  const flights: DocFlight[] = [], days: DocDay[] = [], stays: DocStay[] = [];
  let hasMemo = false;
  if (product && usable) {
    const [arr, allHotels, allCourses] = await Promise.all([arrangementsOf([t]), hotels().list(), golfCourses().list()]);
    const o = publicOutline(product, { hotelsById: new Map(allHotels.map((h) => [h.id, h])), coursesById: new Map(allCourses.map((c) => [c.id, c])) });
    outline = { saleType: o.saleType, includes: o.includes, excludes: o.excludes, note: o.note };
    if (!productName && group) productName = `${publicTitleOf(group)} · ${o.label}`;
    const back = addDays(t.departDate, product.nights);
    if (o.saleType === "air") {
      const leg = (label: DocFlight["label"], date: string, l: typeof product.outbound): DocFlight => ({ label, date, flightNo: l.flightNo, airline: airlineName(product.airline), from: airportName(l.origin), to: airportName(l.destination), dep: l.dep, arr: l.arr });
      flights.push(leg("가는 편", t.departDate, product.outbound), leg("오는 편", back, product.inbound));
    }
    for (const s of arr.stays) stays.push({ hotel: s.hotelName, checkIn: s.checkIn, checkOut: s.checkOut, nights: s.nights });
    const noteOf = new Map(notes.map((n) => [n.id, n]));
    // 현지착은 오는 편이 없어 귀국일 줄이 통째로 비므로 그날이 귀국일임을 적는다. 예약에 적힌 귀국일을 먼저 쓴다(문서 머리의 귀국일과 같은 날)
    const homeDay = o.saleType === "land" ? (t.returnDate >= t.departDate ? t.returnDate : back) : "";
    const last = [back, t.returnDate, ...arr.rounds.map((r) => r.date), ...arr.stays.map((s) => s.checkOut)].filter(Boolean).sort().at(-1) ?? t.departDate;
    for (let n = 1, d = t.departDate; d <= last && n <= MAX_DAYS; n++, d = addDays(d, 1)) {
      const events: DocEvent[] = [];
      for (const f of flights) if (f.label === "가는 편" && f.date === d) events.push({ kind: "flight", time: f.dep, title: `${f.from} → ${f.to}`, detail: `${f.airline} ${f.flightNo} · ${f.dep} 출발 · ${f.arr} 도착`, memo: "" });
      const golf = arr.rounds.filter((r) => r.date === d).map((r): DocEvent => {
        const note = noteOf.get(r.id);
        const memo = opt.memo === false ? "" : (note?.memo ?? "");
        if (note?.memo) hasMemo = true;
        // 패키지 그린피(golf-pkg-…)는 원가 계산용 가상 골프장이라 고객에게는 지역 골프장으로만 안내한다(고객 사이트와 같은 규칙)
        return { kind: "golf", time: note?.teeOff ?? "", title: r.courseId.startsWith("golf-pkg-") || r.courseName === "-" ? `${product.region} 지역 골프장` : r.courseName, detail: `${r.holes}홀${r.style ? ` · ${r.style}` : ""}`, memo };
      });
      events.push(...golf.sort((a, b) => (a.time || "99").localeCompare(b.time || "99")));
      for (const f of flights) if (f.label === "오는 편" && f.date === d) events.push({ kind: "flight", time: f.dep, title: `${f.from} → ${f.to}`, detail: `${f.airline} ${f.flightNo} · ${f.dep} 출발 · ${f.arr} 도착`, memo: "" });
      if (d === homeDay) events.push({ kind: "return", time: "", title: "귀국", detail: "", memo: "" });
      days.push({ n, date: d, events, stay: arr.stays.find((s) => s.checkIn <= d && d < s.checkOut)?.hotelName ?? "" });
    }
  } else if (t.status !== "cancelled" && t.departDate && t.returnDate >= t.departDate) {
    // 원가표와 이어지지 않은 행사: 날짜만 채우고 일정 칸은 비워 둔다
    for (let n = 1, d = t.departDate; d <= t.returnDate && n <= MAX_DAYS; n++, d = addDays(d, 1)) days.push({ n, date: d, events: [], stay: "" });
  }

  const bank = on(settings.doc_bank_enabled) && cfg.bank.account ? cfg.bank : null;
  const due = filled(settings.sgl_balance_due_days) && t.departDate ? addDays(t.departDate, -cfg.balanceDueDays) : "";
  const notices = [
    { title: "예약 안내", lines: [cfg.notice.booking].filter(Boolean) },
    { title: "결제 안내", lines: t.receivable > 0 ? [cfg.notice.payment].filter(Boolean) : [] },
    { title: "취소 · 환불 안내", lines: cancelPolicy(cfg) },
  ].filter((x) => x.lines.length);
  const missing = [
    ...(bank ? [] : [cfg.bank.account ? "입금 계좌 — 설정 › 결제 설정에서 계좌가 실제 입금 계좌인지 확인한 뒤 ‘예약 문서에 계좌 표시’를 켜세요" : "입금 계좌 — 설정 › 결제 설정에 은행·예금주·계좌번호를 적고 ‘예약 문서에 계좌 표시’를 켜세요"]),
    ...(filled(settings.sgl_balance_due_days) ? [] : ["잔금 기한 — 설정 › 결제 설정의 ‘잔금 기한(출발 며칠 전)’"]),
    ...(notices.some((x) => x.title === "취소 · 환불 안내") ? [] : ["취소 · 환불 안내 — 설정 › 취소/환불 설정"]),
  ];
  return {
    trip: { key: t.key, code: t.code, href: t.href, bookingId: t.bookingId, settlementId: t.settlementId, settlementCode: t.settlementCode, customerName: t.customerName, people: t.people, productName: productName || t.productName, region: t.region, departDate: t.departDate, returnDate: t.returnDate, nights: t.nights, status: t.status, saleAmount: t.saleAmount, paidAmount: t.paidAmount, receivable: t.receivable },
    linked: !!product, outline, flights, days, stays, hasMemo,
    issuer: { brand: cfg.brand, company: cfg.company, ceo: cfg.ceo, bizNo: cfg.bizNo, license: cfg.license, address: cfg.address, tel: cfg.tel, hours: cfg.hours },
    bank, balanceDue: due && due >= opt.today ? due : "", notices, missing,
  };
}
