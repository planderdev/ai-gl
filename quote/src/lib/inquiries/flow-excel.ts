import ExcelJS from "exceljs";
import { AIRFARE_NOTICE, ARRANGE_ITEM_LABEL, ARRANGE_KEYS, FLOW_ARRANGE_LABEL, FLOW_DOC_LABEL, PAY_KIND_LABEL, PAY_STATUS_LABEL, QUOTE_KIND_LABEL, SCHEDULE_TERMS, checkOutOf, dayShort, dayText, lineTotal, periodText, type FlowDocKind } from "./flow";
import type { FlowDocData } from "./flow-docs";

/**
 * 문의 진행 문서의 엑셀. 담당자가 쓰던 양식(확정서 · 일정표 · 예약서)의 구역 순서와 칸 이름을 그대로 따른다 — 구역이나 칸을 바꾸려면 사용자 확인.
 * - 견적서: 여행정보 → 요금안내(선택안별 총합계 · 합계는 엑셀 수식) → 상품정보(호텔 · 이용 골프장 · 포함 · 불포함) → 상세일정 → 참고사항 → 결제 안내 → 안내(일정 변경 조건 · 항공 요금 · 취소). 유효기간 칸은 없다.
 * - 확정서: 예약정보 → 판매요금(합계는 엑셀 수식) → 항공정보 → 숙박정보 → 골프장정보 → 예약일행 → 비고(포함 · 불포함)
 * - 일정표: 날짜 | 일정 | 비고(식사) + 호텔정보 · 입국심사등록 · 현지안내문의처 · 유의사항
 * - 수배서(예약서 Booking Form): 기간 · 대리점 · 인원 · 담당 · 항공 · 보험 · 호텔 · 식사 · 상품명 · 상품가 … + Name list. Name list 에 일행의 여권번호 · 여권만료일이 실린다(2026-12-08 사용자 결정 — `d.passports`, 라우트가 로그인한 세션에만 채운다). 생년월일 칸은 빈칸이다(저장하지 않는다). 입금이 확인되지 않은 건은 제목에 ‘결제 확인 전’이 붙는다.
 * 고객 문서(견적서 · 확정서 · 일정표)는 남색, 내부 문서(수배서)는 주황색 머리로 구분한다.
 */
type Cell = [value: ExcelJS.CellValue, span: number, opt?: Opt];
interface Opt { bold?: boolean; fill?: string; color?: string; align?: "left" | "center" | "right"; size?: number; fmt?: string; wrap?: boolean; border?: boolean }
const FONT = "맑은 고딕";
const THIN = { style: "thin", color: { argb: "FF9AA3AF" } } as const;
const BOX = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const TONE = { customer: { head: "FF1F3A5F", soft: "FFEAF1FB" }, internal: { head: "FFB45309", soft: "FFFDF0E1" } };
const WON = '#,##0"원"';

function put(ws: ExcelJS.Worksheet, r: number, c1: number, c2: number, value: ExcelJS.CellValue, o: Opt = {}) {
  if (c2 > c1) ws.mergeCells(r, c1, r, c2);
  for (let c = c1; c <= c2; c++) {
    const cell = ws.getCell(r, c);
    if (o.border !== false) cell.border = BOX;
    if (o.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: o.fill } };
  }
  const cell = ws.getCell(r, c1);
  cell.value = value;
  cell.font = { name: FONT, size: o.size ?? 10, bold: !!o.bold, ...(o.color ? { color: { argb: o.color } } : {}) };
  cell.alignment = { vertical: "middle", horizontal: o.align ?? "center", wrapText: o.wrap ?? true };
  if (o.fmt) cell.numFmt = o.fmt;
}
/** 한 줄을 왼쪽부터 칸 너비(span)대로 채운다 */
function line(ws: ExcelJS.Worksheet, r: number, cells: Cell[], start = 1, height?: number) {
  let c = start;
  for (const [v, span, o] of cells) { put(ws, r, c, c + span - 1, v, o); c += span; }
  if (height) ws.getRow(r).height = height;
  return r + 1;
}
const linesHeight = (text: string, perLine = 15, min = 18) => Math.max(min, text.split("\n").length * perLine + 4);
const colLetter = (n: number) => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

function sheet(wb: ExcelJS.Workbook, name: string, widths: number[], landscape = false) {
  const ws = wb.addWorksheet(name, { pageSetup: { paperSize: 9, orientation: landscape ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } } });
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  return ws;
}
const footer = (ws: ExcelJS.Worksheet, r: number, cols: number, d: FlowDocData, start = 1) => {
  const i = d.issuer;
  const text = [[i.company, i.ceo && `대표 ${i.ceo}`, i.bizNo && `사업자등록번호 ${i.bizNo}`, i.license && `관광사업 등록번호 ${i.license}`].filter(Boolean).join(" · "), [i.address, i.tel && `고객센터 ${i.tel}${i.hours ? ` (${i.hours})` : ""}`].filter(Boolean).join(" · ")].filter(Boolean).join("\n");
  if (text) put(ws, r + 1, start, start + cols - 1, text, { align: "left", size: 9, color: "FF6B7280", border: false });
  if (text) ws.getRow(r + 1).height = linesHeight(text, 14);
};

/** 확정서 · 견적서가 함께 쓰는 40칸짜리 표(원본 확정서의 칸 나눔) */
const N = 40;
function priceBlock(ws: ExcelJS.Worksheet, r: number, d: FlowDocData, t: { head: string; soft: string }, title = "■ 판매요금") {
  const f = d.flow, many = d.alts.length > 1;
  r = line(ws, r, [[title, N, { bold: true, align: "left", fill: t.soft }]]);
  const H: Opt = { bold: true, fill: t.soft };
  r = line(ws, r, [["판매항목", 8, H], ["요금구분", 8, H], ["구분", 4, H], ["금액", 7, H], ["인원", 4, H], ["합계금액", 9, H]]);
  const SUMCOL = colLetter(32), first = r, rowOf = new Map<string, number>();
  for (const l of f.priceLines) {
    rowOf.set(l.id, r);
    // 금액(21~27번째 칸) × 인원(28~31번째 칸) — 원본 양식처럼 합계는 수식으로 둔다
    r = line(ws, r, [[many && l.alt?.trim() ? `${l.item}\n[${l.alt.trim()}]` : l.item, 8], [l.fareType, 8], [l.paxType, 4], [l.unit, 7, { fmt: WON, align: "right" }], [l.qty, 4], [{ formula: `${colLetter(21)}${r}*${colLetter(28)}${r}`, result: lineTotal(l) }, 9, { fmt: WON, align: "right" }]], 1, many && l.alt?.trim() ? 32 : undefined);
  }
  if (!f.priceLines.length) r = line(ws, r, [["", 8], ["", 8], ["", 4], ["", 7], ["", 4], ["", 9]]);
  const last = r - 1;
  let discountRow = 0;
  if (f.discount > 0) { discountRow = r; r = line(ws, r, [[`할인${f.discountNote ? ` (${f.discountNote})` : ""}`, 31, { align: "right" }], [-f.discount, 9, { fmt: WON, align: "right" }]]); }
  // 총합계: 선택안이 하나 이하면 전체 합, 둘 이상이면 선택안마다 한 줄(공통 줄 + 그 안의 줄)
  for (const a of d.alts) {
    const rows = f.priceLines.filter((l) => !l.alt?.trim() || l.alt.trim() === a.alt).map((l) => rowOf.get(l.id)!);
    const sum = !many ? `SUM(${SUMCOL}${first}:${SUMCOL}${last})` : rows.length ? rows.map((n) => `${SUMCOL}${n}`).join("+") : "0";
    const label = `총합계${many ? ` · ${a.alt}` : ""}${a.perPerson != null && a.total > 0 ? ` (1인 ${a.perPerson.toLocaleString("ko-KR")}원)` : ""}`;
    r = line(ws, r, [[label, 31, { bold: true, align: "right", fill: t.soft }], [{ formula: discountRow ? `MAX(0,${sum}+${SUMCOL}${discountRow})` : sum, result: a.total }, 9, { bold: true, fmt: WON, align: "right", fill: t.soft }]]);
  }
  return r;
}
function tripBlocks(ws: ExcelJS.Worksheet, r: number, d: FlowDocData, t: { head: string; soft: string }, opt: { reservationNo: boolean }) {
  const f = d.flow, H: Opt = { bold: true, fill: t.soft };
  r = line(ws, r + 1, [["■ 항공정보", N, { bold: true, align: "left", fill: t.soft }]]);
  r = line(ws, r, [["구분", 4, H], ["항공사", 6, H], ["항공편", 4, H], ["출발일자", 5, H], ["출발시간", 4, H], ["출발지", 4, H], ["도착지", 4, H], ["도착일자", 5, H], ["도착시간", 4, H]]);
  for (const x of f.flights) r = line(ws, r, [[x.label === "out" ? "출발편" : "도착편", 4], [x.airline, 6], [x.flightNo, 4], [x.date, 5], [x.dep, 4], [x.from, 4], [x.to, 4], [x.arrDate, 5], [x.arr, 4]]);
  if (!f.flights.length) r = line(ws, r, [[f.saleType === "land" ? "항공권은 고객이 직접 준비합니다" : "", N]]);
  r = line(ws, r + 1, [["■ 숙박정보", N, { bold: true, align: "left", fill: t.soft }]]);
  r = line(ws, r, [["호텔명", 11, H], ["룸타입", 5, H], ["체크인", 5, H], ["박수", 3, H], ["체크아웃", 5, H], ["방수", 3, H], ["호텔예약번호", 8, H]]);
  for (const s of f.stays) r = line(ws, r, [[s.hotel, 11], [s.roomType, 5], [s.checkIn, 5], [s.nights || "", 3], [checkOutOf(s), 5], [s.rooms || "", 3], [opt.reservationNo ? s.reservationNo : "", 8]]);
  if (!f.stays.length) r = line(ws, r, [["", 11], ["", 5], ["", 5], ["", 3], ["", 5], ["", 3], ["", 8]]);
  r = line(ws, r + 1, [["■ 골프장정보", N, { bold: true, align: "left", fill: t.soft }]]);
  r = line(ws, r, [["골프장명", 12, H], ["라운딩일자", 6, H], ["티업시간", 5, H], ["홀수", 4, H], ["비고", 13, H]]);
  for (const g of f.rounds) r = line(ws, r, [[g.course, 12], [g.date, 6], [g.teeOff, 5], [g.holes ? `${g.holes}H` : "", 4], [g.memo, 13, { align: "left" }]]);
  if (!f.rounds.length) r = line(ws, r, [["", 12], ["", 6], ["", 5], ["", 4], ["", 13]]);
  return r;
}
function noteBlock(ws: ExcelJS.Worksheet, r: number, d: FlowDocData, t: { head: string; soft: string }) {
  const f = d.flow;
  r = line(ws, r + 1, [["■ 비고", N, { bold: true, align: "left", fill: t.soft }]]);
  for (const [label, list] of [["포함사항", f.includes], ["불포함사항", f.excludes]] as const) {
    const text = list.map((x) => `- ${x}`).join("\n");
    r = line(ws, r, [[label, 6, { bold: true, fill: t.soft }], [text, 34, { align: "left" }]], 1, linesHeight(text));
  }
  return r;
}
/** 확정서 · 일정표의 판 표기(정식 문서의 2판부터 — 견적서와 같은 자리) */
const confirmTag = (d: FlowDocData) => (d.issued && d.confirmVersion > 1 ? ` · ${d.confirmVersion}판` : "");
function headBlock(ws: ExcelJS.Worksheet, title: string, d: FlowDocData, t: { head: string; soft: string }, extra: Cell[][] = [], tag = "") {
  const f = d.flow;
  put(ws, 1, 1, N, title, { bold: true, size: 20, fill: t.head, color: "FFFFFFFF", border: false });
  ws.getRow(1).height = 40;
  put(ws, 2, 1, N, `${d.issuer.brand}${d.issuer.company ? ` · ${d.issuer.company}` : ""}   발행일 ${dayText(d.today)}${tag}`, { align: "right", size: 9, color: "FF6B7280", border: false });
  let r = line(ws, 4, [["■ 예약정보", N, { bold: true, align: "left", fill: t.soft }]]);
  const L: Opt = { bold: true, fill: t.soft }, V: Opt = { align: "left" };
  r = line(ws, r, [["행사명", 6, L], [f.code || f.title, 14, V], ["예약자명", 6, L], [f.bookerName, 14, V]]);
  r = line(ws, r, [["출발일", 6, L], [dayText(f.departDate), 14, V], ["인원", 6, L], [f.people ? `${f.people}명` : "", 14, V]]);
  r = line(ws, r, [["도착일", 6, L], [dayText(f.returnDate), 14, V], ["행사기간", 6, L], [periodText(f), 14, V]]);
  if (f.code && f.title) r = line(ws, r, [["상품명", 6, L], [f.title, 34, V]]);
  for (const row of extra) r = line(ws, r, row);
  return r + 1;
}

function confirmSheet(wb: ExcelJS.Workbook, d: FlowDocData) {
  const t = TONE.customer, f = d.flow;
  const ws = sheet(wb, "예약확정서", Array(N).fill(2.6));
  let r = headBlock(ws, d.issued ? "확 정 서" : "확 정 서 (미리 보기 · 미확정)", d, t, [], confirmTag(d));
  r = priceBlock(ws, r, d, t);
  r = tripBlocks(ws, r, d, t, { reservationNo: true });
  const H: Opt = { bold: true, fill: t.soft };
  r = line(ws, r + 1, [["■ 예약일행", N, { bold: true, align: "left", fill: t.soft }]]);
  r = line(ws, r, [["NO", 3, H], ["한글명", 8, H], ["영문명", 11, H], ["성별", 4, H], ["구분", 4, H], ["연락처", 10, H]]);
  f.travelers.forEach((p, i) => { r = line(ws, r, [[i + 1, 3], [p.nameKo, 8], [[p.surname, p.given].filter(Boolean).join(" "), 11], [p.gender === "M" ? "남" : p.gender === "F" ? "여" : "", 4], [p.type, 4], [p.phone, 10]]); });
  if (!f.travelers.length) r = line(ws, r, [["", 3], ["", 8], ["", 11], ["", 4], ["", 4], ["", 10]]);
  r = noteBlock(ws, r, d, t);
  footer(ws, r, N, d);
}
function quoteSheet(wb: ExcelJS.Workbook, d: FlowDocData) {
  const t = TONE.customer, f = d.flow;
  const ws = sheet(wb, "견적서", Array(N).fill(2.6));
  const L: Opt = { bold: true, fill: t.soft }, V: Opt = { align: "left" }, S: Opt = { bold: true, align: "left", fill: t.soft };
  // 선택안이 둘 이상이면 결제용으로 발행했더라도 확인용 견적이다
  const kind = d.alts.length > 1 && d.quoteKind ? "check" : d.quoteKind;
  put(ws, 1, 1, N, `견 적 서${kind ? ` (${QUOTE_KIND_LABEL[kind]}${kind === "pay" ? " · 최종" : ""})` : ""}`, { bold: true, size: 20, fill: t.head, color: "FFFFFFFF", border: false });
  ws.getRow(1).height = 40;
  put(ws, 2, 1, N, `발신 ${d.issuer.brand}${d.issuer.company ? ` · ${d.issuer.company}` : ""}   발행일 ${dayText(d.today)}${f.quote.version > 1 ? ` · ${f.quote.version}판` : ""}`, { align: "right", size: 9, color: "FF6B7280", border: false });
  let r = line(ws, 4, [["■ 여행정보", N, S]]);
  r = line(ws, r, [["상품명", 6, L], [f.title || f.code, 34, V]]);
  r = line(ws, r, [["여행기간", 6, L], [[[dayText(f.departDate), dayText(f.returnDate)].filter(Boolean).join(" ~ "), periodText(f)].filter(Boolean).join("  "), 34, V]]);
  r = line(ws, r, [["예약자", 6, L], [f.bookerName ? `${f.bookerName} 님` : "", 14, V], ["인원", 6, L], [f.people ? `${f.people}명` : "", 14, V]]);
  r = priceBlock(ws, r + 1, d, t, "■ 요금안내");

  const hotels = [...new Set(f.stays.map((x) => [x.hotel, x.roomType].filter(Boolean).join(" ")).filter(Boolean))].join(" · ");
  const courses = [...new Set(f.rounds.map((g) => g.course).filter(Boolean))].join(" · ");
  const holes = f.rounds.reduce((a, g) => a + (g.holes || 0), 0);
  const numbered = (list: string[]) => list.map((x, i) => `${i + 1}. ${x}`).join("\n");
  r = line(ws, r + 1, [["■ 상품정보", N, S]]);
  if (hotels) r = line(ws, r, [["호텔", 6, L], [hotels, 34, V]]);
  if (courses) r = line(ws, r, [["이용 골프장", 6, L], [`${courses}${holes > 0 ? ` (총 ${holes}홀)` : ""}`, 34, V]]);
  r = line(ws, r, [["포함사항", 6, L], [numbered(f.includes), 34, V]], 1, linesHeight(numbered(f.includes)));
  r = line(ws, r, [["불포함사항", 6, L], [numbered(f.excludes), 34, V]], 1, linesHeight(numbered(f.excludes)));

  if (d.days.some((day) => day.lines.length > 0)) {
    r = line(ws, r + 1, [["■ 상세일정", N, S]]);
    r = line(ws, r, [["날짜", 6, L], ["일정", 25, L], ["식사", 9, L]]);
    for (const day of d.days) {
      const lines = day.lines.join("\n"), meals = day.meals.join("\n");
      r = line(ws, r, [[`${day.n}일차${day.date ? `\n${dayShort(day.date)}` : ""}`, 6, { bold: true }], [lines, 25, V], [meals, 9, { align: "left", size: 9 }]], 1, linesHeight(lines.split("\n").length >= meals.split("\n").length ? lines : meals, 15, 32));
    }
  }
  if (f.quoteNote.trim()) {
    r = line(ws, r + 1, [["■ 참고사항", N, S]]);
    r = line(ws, r, [[f.quoteNote.trim(), N, V]], 1, linesHeight(f.quoteNote.trim()));
  }
  const live = f.payments.filter((p) => p.status !== "cancelled");
  if (live.length || d.bank) {
    r = line(ws, r + 1, [["■ 결제 안내", N, S]]);
    for (const p of live) r = line(ws, r, [[PAY_KIND_LABEL[p.kind], 6, L], [p.amount, 10, { fmt: WON, align: "right" }], [p.dueDate ? `${dayText(p.dueDate)}까지` : "", 14, V], [PAY_STATUS_LABEL[p.status], 10]]);
    if (d.bank) r = line(ws, r, [["입금 계좌", 6, L], [[d.bank.name, d.bank.account, d.bank.holder && `예금주 ${d.bank.holder}`].filter(Boolean).join(" · "), 34, V]]);
  }
  const terms = `${SCHEDULE_TERMS.head}\n${SCHEDULE_TERMS.items.map((x, i) => `${i + 1}. ${x}`).join("\n")}`;
  const small: Opt = { align: "left", size: 9 };
  r = line(ws, r + 1, [["■ 안내", N, S]]);
  r = line(ws, r, [["일정 변경", 6, L], [terms, 34, small]], 1, linesHeight(terms, 15) + 15);
  if (d.airNotice) r = line(ws, r, [["항공 요금", 6, L], [AIRFARE_NOTICE, 34, small]], 1, 32);
  if (d.cancelLines.length) { const text = d.cancelLines.map((x) => `- ${x}`).join("\n"); r = line(ws, r, [["취소 · 환불", 6, L], [text, 34, small]], 1, linesHeight(text)); }
  footer(ws, r, N, d);
}
function itinerarySheet(wb: ExcelJS.Workbook, d: FlowDocData) {
  const t = TONE.customer, f = d.flow;
  // 원본처럼 B~I 열을 쓴다: 날짜(B:C) | 일정(D:H) | 비고(I)
  const ws = sheet(wb, "일정표", [2, 7, 11, 13, 13, 13, 13, 13, 24]);
  put(ws, 1, 2, 9, d.issued ? "일 정 표" : "일 정 표 (미리 보기 · 미확정)", { bold: true, size: 20, fill: t.head, color: "FFFFFFFF", border: false });
  ws.getRow(1).height = 40;
  put(ws, 2, 2, 9, `${d.issuer.brand}${d.issuer.company ? ` · ${d.issuer.company}` : ""}   발행일 ${dayText(d.today)}${confirmTag(d)}`, { align: "right", size: 9, color: "FF6B7280", border: false });
  const L: Opt = { bold: true, fill: t.soft }, V: Opt = { align: "left" };
  let r = line(ws, 4, [["행사명", 2, L], [f.code || f.title, 3, V], ["예약자명", 1, L], [`${f.bookerName}${f.people ? ` 외 ${Math.max(0, f.people - 1)}명 (총 ${f.people}명)` : ""}`, 2, V]], 2);
  r = line(ws, r, [["여행기간", 2, L], [[dayText(f.departDate), dayText(f.returnDate)].filter(Boolean).join(" ~ "), 3, V], ["행사기간", 1, L], [periodText(f), 2, V]], 2);
  if (f.itinerary.head.trim()) r = line(ws, r + 1, [["<일정표>", 2, { bold: true }], [f.itinerary.head.trim(), 6, { align: "left", bold: true, color: "FFB91C1C" }]], 2, linesHeight(f.itinerary.head.trim()));
  else r += 1;
  r = line(ws, r, [["날짜", 2, L], ["일정", 5, L], ["비고", 1, L]], 2);
  for (const day of d.days) {
    const rows = Math.max(day.lines.length, day.meals.length, 1), top = r;
    for (let i = 0; i < rows; i++) {
      put(ws, r, 4, 8, day.lines[i] ?? "", { align: "left" });
      put(ws, r, 9, 9, day.meals[i] ?? "", { align: "left", size: 9 });
      for (const c of [2, 3]) ws.getCell(r, c).border = BOX;
      ws.getRow(r).height = 19;
      r++;
    }
    ws.mergeCells(top, 2, r - 1, 3);
    const cell = ws.getCell(top, 2);
    cell.value = `${day.n}일차${day.date ? `\n${dayShort(day.date)}` : ""}`;
    cell.font = { name: FONT, size: 10, bold: true };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  }
  if (!d.days.length) r = line(ws, r, [["", 2], ["", 5], ["", 1]], 2, 60);
  for (const n of f.itinerary.notes) {
    if (!n.text.trim()) continue;
    r = line(ws, r, [[n.label, 2, L], [n.text.trim(), 6, V]], 2, linesHeight(n.text.trim()));
  }
  footer(ws, r, 8, d, 2);
}
function bookingSheet(wb: ExcelJS.Workbook, d: FlowDocData) {
  const t = TONE.internal, f = d.flow;
  const ws = sheet(wb, "예약서", [13, 13, 14, 9, 18, 16, 14, 16, 16], true);
  put(ws, 1, 1, 9, "내부용 · 현지 수배(컨펌 요청) 문서 — 고객에게 보내지 않습니다", { align: "left", size: 9, bold: true, color: "FFB45309", border: false });
  put(ws, 2, 1, 9, `예약서(Booking Form)${d.paidOk ? "" : " — 결제 확인 전"}`, { bold: true, size: 18, fill: t.head, color: "FFFFFFFF", border: false });
  ws.getRow(2).height = 36;
  const L: Opt = { bold: true, fill: t.soft }, V: Opt = { align: "left" };
  const pair = (r: number, a: string, av: ExcelJS.CellValue, b: string, bv: ExcelJS.CellValue, h?: number) => line(ws, r, [[a, 1, L], [av, 3, V], [b, 1, L], [bv, 4, V]], 1, h);
  const flights = f.flights.map((x) => `${x.label === "out" ? "출발" : "도착"} ${[x.airline, x.flightNo].filter(Boolean).join(" ")} ${dayShort(x.date)} ${x.from} ${x.dep} → ${x.to} ${x.arr}`.replace(/\s+/g, " ").trim()).join("\n") || (f.saleType === "land" ? "손님 발권" : "");
  const stays = f.stays.map((s) => `${s.hotel} ${s.nights ? `${s.nights}Night` : ""} ${s.roomType}${s.rooms ? ` × ${s.rooms}실` : ""} (${dayShort(s.checkIn)} ~ ${dayShort(checkOutOf(s))})`.replace(/\s+/g, " ").trim()).join("\n");
  const rounds = f.rounds.map((g) => `${dayShort(g.date)} ${g.course} ${g.holes ? `${g.holes}H` : ""}${g.teeOff ? ` 티업 ${g.teeOff}` : ""}`.replace(/\s+/g, " ").trim()).join("\n");
  const price = f.priceLines.map((l) => `${[l.item, l.fareType].filter(Boolean).join(" · ")} ${l.unit.toLocaleString("ko-KR")}원 / 1인${l.qty ? ` × ${l.qty}` : ""}`).join("\n");
  let r = 4;
  r = pair(r, "기간(Period)", [[dayText(f.departDate), dayText(f.returnDate)].filter(Boolean).join(" ~ "), periodText(f)].filter(Boolean).join("  "), "대리점(Agent)", f.agent);
  r = pair(r, "인원(PAX)", f.people ? `${f.people}명` : "", "담당(연락처)", f.manager);
  r = pair(r, "항공(Airline)", flights, "보험(Insurance)", f.booking.insurance, linesHeight(flights));
  r = pair(r, "호텔(Hotel)", stays, "식사(Meal)", f.booking.meal, linesHeight(stays));
  r = pair(r, "상품명(Type)", [f.code, f.title].filter(Boolean).join(" · "), "상품가(Price)", price, linesHeight(price));
  r = pair(r, "항공온리(Only e-Ticket)", "", "리피터팩", "");
  r = pair(r, "에어텔(AirTel)", "", "골프팩(Golf Pack)", [f.booking.golfPack, rounds].filter(Boolean).join("\n"), linesHeight([f.booking.golfPack, rounds].filter(Boolean).join("\n")));
  r = line(ws, r, [["옵션(Option)", 1, L], [f.booking.option, 8, V]]);
  r = line(ws, r, [["참고사항(Remark)", 1, L], [f.booking.remark, 8, V]], 1, linesHeight(f.booking.remark, 15, 36));
  r = line(ws, r, [["수배 체크", 1, L], [ARRANGE_KEYS.map((k) => `${ARRANGE_ITEM_LABEL[k]}: ${FLOW_ARRANGE_LABEL[f.arrange[k]]}`).join("   ") + (f.arrange.memo.trim() ? `\n${f.arrange.memo.trim()}` : ""), 8, V]], 1, linesHeight(f.arrange.memo.trim() ? `x\n${f.arrange.memo.trim()}` : "x"));
  r = line(ws, r + 1, [["<Name list>", 9, { bold: true, align: "left", fill: t.soft }]]);
  const H: Opt = { bold: true, fill: t.soft };
  r = line(ws, r, [["한글이름", 1, H], ["성(Surname)", 1, H], ["이름(Given name)", 1, H], ["성별", 1, H], ["생년월일/주민번호", 1, H], ["여권번호", 1, H], ["여권만료일", 1, H], ["대표자 연락처", 1, H], ["이메일", 1, H]]);
  const people = f.travelers.length ? f.travelers : [{ id: "", nameKo: f.bookerName, surname: "", given: "", gender: "" as const, phone: f.bookerPhone }];
  const pp = d.passports?.items ?? {};
  people.forEach((p, i) => { const x = pp[p.id]; r = line(ws, r, [[p.nameKo, 1], [p.surname, 1], [p.given, 1], [p.gender === "M" ? "남" : p.gender === "F" ? "여" : "", 1], ["", 1], [x?.no ?? "", 1], [x?.expiry ?? "", 1], [p.phone || (i === 0 ? f.bookerPhone : ""), 1], ["", 1]]); });
  put(ws, r + 1, 1, 9, d.passports?.shown
    ? "여권번호 · 여권만료일은 고유식별정보입니다 — 현지 수배 목적으로만 쓰고 다른 곳에 전달하지 마세요. 생년월일은 시스템에 저장하지 않아 빈칸입니다(필요하면 직접 적어 보내세요)."
    : "여권번호 칸이 비어 있습니다(저장된 여권번호가 없거나 열 수 없습니다 — 문의 진행 화면 수배서 탭의 ‘여권 정보’에서 확인). 생년월일은 시스템에 저장하지 않습니다. 필요한 경우 이 파일에 직접 적어 현지에 보내세요.", { align: "left", size: 9, color: "FF6B7280", border: false });
}

export const flowDocFileName = (d: FlowDocData, kind: FlowDocKind) => `${(d.flow.code || d.flow.bookerName || "문의").replace(/[\\/:*?"<>|]/g, " ").trim()} ${FLOW_DOC_LABEL[kind].replace(/\s*\+\s*/g, "·")}.xlsx`;
export async function buildFlowWorkbook(d: FlowDocData, kind: FlowDocKind): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  if (kind === "quote") quoteSheet(wb, d);
  if (kind === "booking") bookingSheet(wb, d);
  if (kind === "confirm" || kind === "pack") confirmSheet(wb, d);
  if (kind === "itinerary" || kind === "pack") itinerarySheet(wb, d);
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
