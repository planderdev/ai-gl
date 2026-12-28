import ExcelJS from "exceljs";
import type { Settlement } from "@/types";
import { CATEGORY_LABEL, PAY_LABEL, TIMING_LABEL, lineForeign, lineKrw, payablesOf } from "@/lib/settlements/calc";
import { BORDER, FONT, WON, body, fill, head, type Col } from "@/lib/settlements/excel";
import { NO_SUPPLIER, PAY_TERMS_LABEL, type PartnerInfo } from "./service";

/**
 * 거래처 지급 명세서 — 거래처 한 곳에 지급할(지급한) 항목을 출발일 순으로 적은 엑셀. 용도가 다른 두 가지가 있다.
 * - 내부 확인용(`buildPartnerStatement`): 송금 전에 우리 쪽에서 맞춰 보는 용도. 내부 여행상품 이름 · 환율 · 원화 환산 · 정산 줄 비고가 실린다. **거래처에 보내지 않는다.**
 * - 거래처 전달용(`buildPartnerStatementForSend`): 거래처에 보내 거래처 청구서와 맞춰 보는 용도. 아래 ‘거래처 전달용’ 주석의 칸만 싣는다.
 */
const COLS: Col[] = [
  { h: "출발일", w: 11 }, { h: "정산번호", w: 13 }, { h: "예약자", w: 12 }, { h: "상품", w: 30, align: "left" }, { h: "구분", w: 11 }, { h: "지급 항목", w: 34, align: "left" }, { h: "직/후불", w: 8 }, { h: "화폐", w: 7 },
  { h: "단가", w: 12, fmt: WON }, { h: "수량", w: 7 }, { h: "환율", w: 8, fmt: "0.00" }, { h: "외화합계", w: 13, fmt: WON }, { h: "원화합계", w: 14, fmt: WON }, { h: "지급상태", w: 10 }, { h: "지급요청일", w: 12 }, { h: "지급일자", w: 12 }, { h: "비고", w: 26, align: "left" },
];
export async function buildPartnerStatement(name: string, settlements: Settlement[], partner: PartnerInfo | undefined, opt: { from?: string; to?: string; openOnly?: boolean } = {}): Promise<Buffer> {
  const rows = payablesOf(settlements)
    .filter((p) => (p.line.supplier.trim() || NO_SUPPLIER) === name && (!opt.from || p.departDate >= opt.from) && (!opt.to || p.departDate <= opt.to) && (!opt.openOnly || p.line.payStatus !== "paid"))
    .sort((a, b) => a.departDate.localeCompare(b.departDate) || a.code.localeCompare(b.code));
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("지급 명세서", { views: [{ state: "frozen", ySplit: 6 }], pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  COLS.forEach((c, i) => { ws.getColumn(i + 1).width = c.w; });
  ws.mergeCells(1, 1, 1, COLS.length);
  const title = ws.getCell(1, 1); title.value = `지급 명세서(내부 확인용)  ${name}`; title.font = { ...FONT, size: 14, bold: true }; title.alignment = { vertical: "middle" }; ws.getRow(1).height = 28;
  const info: [string, string][] = [
    ["기간(출발일)", opt.from || opt.to ? `${opt.from ?? "처음"} ~ ${opt.to ?? "끝"}` : "전체"], ["범위", opt.openOnly ? "지급 전 항목만" : "전체 항목"],
    ["담당자 · 연락처", [partner?.manager, partner?.phone, partner?.email].filter(Boolean).join(" · ")], ["결제 조건", [PAY_TERMS_LABEL[partner?.payTerms ?? ""], partner?.payDay].filter(Boolean).join(" · ")],
    ["지급 계좌", partner?.bankInfo ?? ""], ["사업자번호", partner?.bizNo ?? ""],
  ];
  info.forEach(([k, v], i) => {
    const r = 2 + Math.floor(i / 2), c = i % 2 ? 9 : 1;
    const kc = ws.getCell(r, c); kc.value = k; kc.font = { ...FONT, bold: true }; kc.fill = fill("FFF2F2F2"); kc.border = BORDER; kc.alignment = { horizontal: "center", vertical: "middle" };
    ws.mergeCells(r, c + 1, r, c + (i % 2 ? 8 : 7));
    const vc = ws.getCell(r, c + 1); vc.value = v || null; vc.font = { ...FONT }; vc.border = BORDER; vc.alignment = { horizontal: "left", vertical: "middle" };
  });
  let r = 6;
  head(ws, r++, COLS);
  const sum = { foreign: 0, krw: 0, paid: 0 };
  for (const p of rows) {
    const l = p.line;
    body(ws, r++, COLS, [p.departDate, p.code, p.customerName, p.productName, CATEGORY_LABEL[l.category], l.item, TIMING_LABEL[l.timing], l.currency, l.unitAmount, l.qty, l.currency === "JPY" ? l.exchangeRate : undefined, l.currency === "JPY" ? p.foreign : undefined, p.krw, PAY_LABEL[l.payStatus], l.payRequestDate, l.payDate, l.memo]);
    sum.foreign += p.foreign; sum.krw += p.krw; if (l.payStatus === "paid") sum.paid += p.krw;
  }
  if (!rows.length) { ws.mergeCells(r, 1, r, COLS.length); const c = ws.getCell(r, 1); c.value = "해당하는 지급 항목이 없습니다."; c.font = { ...FONT }; c.alignment = { horizontal: "center" }; r++; }
  body(ws, r++, COLS, ["합계", `${rows.length}줄`, "", "", "", "", "", "", undefined, undefined, undefined, sum.foreign || undefined, sum.krw, "", "", "", ""], { bold: true, bg: "FFFFF2CC" });
  r++;
  ([["합계", sum.krw], ["지급완료", sum.paid], ["지급할 금액", sum.krw - sum.paid]] as [string, number][]).forEach(([k, v]) => {
    const kc = ws.getCell(r, 12); kc.value = k; kc.font = { ...FONT, bold: true }; kc.fill = fill("FFF2F2F2"); kc.border = BORDER; kc.alignment = { horizontal: "center" };
    const vc = ws.getCell(r, 13); vc.value = v; vc.numFmt = WON; vc.font = { ...FONT, bold: true }; vc.border = BORDER; r++;
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/* ---------- 거래처 전달용 ---------- */
/**
 * 거래처에 보내는 명세서. **싣는 것**: 보내는 회사(상호 · 연락처) · 받는 거래처 · 기간 · 작성일, 줄마다 관리번호(정산번호) · 행사일(출발일) · 대표 예약자 · 인원 ·
 * 구분 · 내용 · 수량 · 단가 · 금액(그 줄의 화폐 그대로 — 엔화 줄은 엔화만) · 지급 상태 · 지급일, 화폐별 합계(청구 합계 · 지급 완료 · 남은 금액).
 * **싣지 않는 것**: 내부 여행상품 이름, 환율 · 원화 환산, 정산 줄 비고 · 내부 메모, 직/후불 · 지급요청일, 판매금액 · 수익, 다른 거래처의 줄, 담당자 이름 · 고객 연락처.
 * 칸을 더할 때는 거래처가 봐도 되는 값인지 먼저 따진다. 지급 상태는 지급완료 · 미지급 두 가지로만 적는다(지급요청은 우리 쪽 결재 단계라 미지급으로 나간다).
 */
const SEND_COLS: Col[] = [
  { h: "No", w: 5 }, { h: "관리번호", w: 13 }, { h: "행사일", w: 11 }, { h: "대표 예약자", w: 13 }, { h: "인원", w: 6 }, { h: "구분", w: 11 }, { h: "내용", w: 38, align: "left" },
  { h: "수량", w: 7 }, { h: "화폐", w: 7 }, { h: "단가", w: 12, fmt: WON }, { h: "금액", w: 14, fmt: WON }, { h: "지급 상태", w: 12 }, { h: "지급일", w: 12 },
];
const CURRENCY_NAME: Record<"KRW" | "JPY", string> = { KRW: "원화(KRW)", JPY: "엔화(JPY)" };
/** 보내는 회사: 설정 › 고객 사이트의 상호 · 고객센터 전화(`loadConfig()`, 예약 문서와 같은 값) */
export interface StatementSender { company: string; tel: string }
export async function buildPartnerStatementForSend(name: string, settlements: Settlement[], sender: StatementSender, opt: { from?: string; to?: string; openOnly?: boolean; today: string }): Promise<Buffer> {
  // 이 거래처의 지급 줄만(기타수익 줄 · 다른 거래처의 줄은 읽지 않는다)
  const rows = settlements.flatMap((s) => s.lines.filter((l) => l.category !== "income" && l.supplier.trim() === name).map((l) => ({ s, l })))
    .filter(({ s, l }) => (!opt.from || s.departDate >= opt.from) && (!opt.to || s.departDate <= opt.to) && (!opt.openOnly || l.payStatus !== "paid"))
    .sort((a, b) => a.s.departDate.localeCompare(b.s.departDate) || a.s.code.localeCompare(b.s.code));
  const n = SEND_COLS.length;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("지급 명세서", { views: [{ state: "frozen", ySplit: 6 }], pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  SEND_COLS.forEach((c, i) => { ws.getColumn(i + 1).width = c.w; });
  ws.mergeCells(1, 1, 1, n);
  const title = ws.getCell(1, 1); title.value = "지급 명세서"; title.font = { ...FONT, size: 16, bold: true }; title.alignment = { horizontal: "center", vertical: "middle" }; ws.getRow(1).height = 32;
  const info: [string, string][] = [
    ["받는 곳", `${name} 귀중`], ["보내는 곳", sender.company],
    ["기간(행사일)", opt.from || opt.to ? `${opt.from ?? "처음"} ~ ${opt.to ?? "끝"}` : "전체"], ["연락처", sender.tel],
    ["범위", opt.openOnly ? "지급 전 항목만" : "전체 항목(지급 완료 포함)"], ["작성일", opt.today],
  ];
  info.forEach(([k, v], i) => {
    const r = 2 + Math.floor(i / 2), c = i % 2 ? 8 : 1, span = i % 2 ? 5 : 6; // 왼쪽 1~7열, 오른쪽 8~13열
    ws.mergeCells(r, c, r, c + 1);
    const kc = ws.getCell(r, c); kc.value = k; kc.font = { ...FONT, bold: true }; kc.fill = fill("FFF2F2F2"); kc.border = BORDER; kc.alignment = { horizontal: "center", vertical: "middle" };
    ws.mergeCells(r, c + 2, r, c + span);
    const vc = ws.getCell(r, c + 2); vc.value = v || null; vc.font = { ...FONT, bold: i < 2 }; vc.border = BORDER; vc.alignment = { horizontal: "left", vertical: "middle" };
    ws.getRow(r).height = 20;
  });
  let r = 6;
  head(ws, r++, SEND_COLS);
  const sums = new Map<"KRW" | "JPY", { lines: number; total: number; paid: number }>();
  rows.forEach(({ s, l }, i) => {
    const amount = l.currency === "JPY" ? lineForeign(l) : lineKrw(l), paid = l.payStatus === "paid";
    body(ws, r++, SEND_COLS, [i + 1, s.code, s.departDate, s.customerName, s.people, CATEGORY_LABEL[l.category], l.item, l.qty, l.currency, l.unitAmount, amount, paid ? PAY_LABEL.paid : PAY_LABEL.unpaid, paid ? l.payDate : undefined]);
    const sum = sums.get(l.currency) ?? { lines: 0, total: 0, paid: 0 };
    sum.lines++; sum.total += amount; if (paid) sum.paid += amount;
    sums.set(l.currency, sum);
  });
  if (!rows.length) { ws.mergeCells(r, 1, r, n); const c = ws.getCell(r, 1); c.value = "해당하는 항목이 없습니다."; c.font = { ...FONT }; c.alignment = { horizontal: "center" }; r++; }
  r++;
  // 화폐별 합계: 원화와 엔화를 한 숫자로 더하지 않는다(환산하지 않는다)
  const cell = (row: number, from: number, to: number, v: ExcelJS.CellValue, o: { head?: boolean; num?: boolean } = {}) => {
    if (to > from) ws.mergeCells(row, from, row, to);
    for (let c = from; c <= to; c++) ws.getCell(row, c).border = BORDER;
    const x = ws.getCell(row, from); x.value = v; x.font = { ...FONT, bold: true }; x.alignment = { horizontal: o.num ? "right" : "center", vertical: "middle" };
    if (o.head) x.fill = fill("FFF2F2F2");
    if (o.num) x.numFmt = WON;
  };
  cell(r, 7, 7, "화폐별 합계", { head: true }); cell(r, 8, 9, "청구 합계", { head: true }); cell(r, 10, 11, "지급 완료", { head: true }); cell(r, 12, 13, "남은 금액", { head: true }); r++;
  for (const cur of ["KRW", "JPY"] as const) {
    const sum = sums.get(cur);
    if (!sum) continue;
    cell(r, 7, 7, `${CURRENCY_NAME[cur]} · ${sum.lines}줄`); cell(r, 8, 9, sum.total, { num: true }); cell(r, 10, 11, sum.paid, { num: true }); cell(r, 12, 13, sum.total - sum.paid, { num: true }); r++;
  }
  if (!sums.size) { cell(r, 7, 7, "-"); cell(r, 8, 9, 0, { num: true }); cell(r, 10, 11, 0, { num: true }); cell(r, 12, 13, 0, { num: true }); r++; }
  r++;
  ws.mergeCells(r, 1, r, n);
  const note = ws.getCell(r, 1); note.value = "귀사의 청구 내역과 다른 부분이 있으면 위 연락처로 알려 주시기 바랍니다."; note.font = { ...FONT }; note.alignment = { horizontal: "left", vertical: "middle" };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
