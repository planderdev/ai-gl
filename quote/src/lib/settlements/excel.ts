import ExcelJS from "exceljs";
import type { Settlement, SettlementCategory } from "@/types";
import { CATEGORIES, CATEGORY_LABEL, COST_CATEGORIES, PAY_LABEL, RECEIPT_METHOD_LABEL, STAGE_LABEL, TIMING_LABEL, lineForeign, lineKrw, payablesOf, stageOf, sumOf, summarize, totalsOf, type GroupSummary } from "./calc";

/**
 * 정산 엑셀.
 * - 정산서(한 건): 머리(정산번호·상품·예약자·일정) + 지급 항목(구분별 소계) + 입금 내역 + 수익 요약
 * - 정산 현황(전체): 정산 현황 · 지급 내역 · 월별 수익 세 시트(월별 수익 시트와 건별 총경비 · 수익 열은 opt.profit 일 때만)
 */
export const FONT = { name: "맑은 고딕", size: 10 } as const;
const thin = { style: "thin" as const, color: { argb: "FFBFBFBF" } };
export const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
export const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
export const WON = "#,##0";
const YEN = "#,##0";
const PCT = "0.0%";
export type Col = { h: string; w: number; fmt?: string; align?: "left" | "center" | "right" };

export function head(ws: ExcelJS.Worksheet, r: number, cols: Col[]) {
  cols.forEach((c, i) => { const cell = ws.getCell(r, i + 1); cell.value = c.h; cell.font = { ...FONT, bold: true }; cell.fill = fill("FFF2F2F2"); cell.border = BORDER; cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; ws.getColumn(i + 1).width = Math.max(ws.getColumn(i + 1).width ?? 0, c.w); });
  ws.getRow(r).height = 22;
}
export function body(ws: ExcelJS.Worksheet, r: number, cols: Col[], values: (ExcelJS.CellValue | undefined)[], opt: { bold?: boolean; bg?: string } = {}) {
  cols.forEach((c, i) => {
    const cell = ws.getCell(r, i + 1); const v = values[i];
    cell.value = v === undefined || v === "" ? null : v;
    cell.font = { ...FONT, bold: !!opt.bold }; cell.border = BORDER;
    if (opt.bg) cell.fill = fill(opt.bg);
    if (c.fmt && typeof v === "number") cell.numFmt = c.fmt;
    cell.alignment = { vertical: "middle", horizontal: c.align ?? (typeof v === "number" ? "right" : "center"), wrapText: c.align === "left" };
  });
}
const dayRange = (s: Settlement) => `${s.departDate} ~ ${s.returnDate} (${s.nights}박${s.nights + 1}일)`;

/* ---------- 정산서(한 건) ---------- */
const LINE_COLS: Col[] = [
  { h: "구분", w: 12 }, { h: "직/후불", w: 8 }, { h: "지출거래처", w: 24, align: "left" }, { h: "지출항목", w: 34, align: "left" }, { h: "화폐", w: 7 },
  { h: "단가", w: 12, fmt: WON }, { h: "인원(수량)", w: 10 }, { h: "환율", w: 8, fmt: "0.00" }, { h: "외화합계", w: 13, fmt: YEN }, { h: "원화합계", w: 14, fmt: WON },
  { h: "지급상태", w: 10 }, { h: "지급요청일", w: 12 }, { h: "지급일자", w: 12 }, { h: "비고", w: 30, align: "left" },
];
function writeStatement(ws: ExcelJS.Worksheet, s: Settlement, profit: boolean) {
  const t = totalsOf(s);
  ws.mergeCells(1, 1, 1, LINE_COLS.length);
  const title = ws.getCell(1, 1); title.value = `정산서  ${s.code}`; title.font = { ...FONT, size: 14, bold: true }; title.alignment = { vertical: "middle" }; ws.getRow(1).height = 28;
  const info: [string, ExcelJS.CellValue][] = [
    ["상품", s.productName], ["지역", s.region], ["예약자", s.customerName], ["일정", dayRange(s)], ["인원", s.people], ["담당자", s.manager ?? ""], ["단계", STAGE_LABEL[stageOf(s)]], ["기준 환율", s.exchangeRate],
  ];
  info.forEach(([k, v], i) => {
    const r = 2 + Math.floor(i / 2), c = i % 2 ? 6 : 1;
    const kc = ws.getCell(r, c); kc.value = k; kc.font = { ...FONT, bold: true }; kc.fill = fill("FFF2F2F2"); kc.border = BORDER; kc.alignment = { horizontal: "center", vertical: "middle" };
    ws.mergeCells(r, c + 1, r, c + (i % 2 ? 8 : 4));
    const vc = ws.getCell(r, c + 1); vc.value = v === "" ? null : v; vc.font = { ...FONT }; vc.border = BORDER; vc.alignment = { horizontal: "left", vertical: "middle" };
  });
  let r = 7;
  head(ws, r++, LINE_COLS);
  for (const cat of CATEGORIES) {
    const lines = s.lines.filter((l) => l.category === cat);
    if (!lines.length) continue;
    for (const l of lines) {
      const income = cat === "income";
      body(ws, r++, LINE_COLS, [CATEGORY_LABEL[cat], income ? "" : TIMING_LABEL[l.timing], l.supplier, l.item, l.currency, l.unitAmount, l.qty, l.currency === "JPY" ? l.exchangeRate : "", l.currency === "JPY" ? lineForeign(l) : "", lineKrw(l), income ? "" : PAY_LABEL[l.payStatus], l.payRequestDate ?? "", l.payDate ?? "", l.memo ?? ""]);
    }
    if (profit) body(ws, r++, LINE_COLS, [`${CATEGORY_LABEL[cat]} 소계`, "", "", "", "", "", "", "", lines.reduce((a, l) => a + lineForeign(l), 0) || "", t.byCategory[cat], "", "", "", ""], { bold: true, bg: "FFFAFAFA" });
  }
  if (!s.lines.length) { ws.mergeCells(r, 1, r, LINE_COLS.length); ws.getCell(r, 1).value = "지급 항목이 없습니다"; ws.getCell(r, 1).font = { ...FONT }; r++; }

  r++;
  // 총경비 · 수익은 수익을 볼 수 있는 역할에게만 싣는다(구분별 소계도 같다). 지급 줄과 지급완료 · 미지급은 누구에게나 싣는다
  const SUM: [string, number | string, string?][] = [
    ["판매금액", s.saleAmount, WON], ["입금 합계", s.paidAmount, WON], ["미수금", t.receivable, WON],
    ...(profit ? [["총경비(지급 합계)", t.cost, WON], ["기타수익", t.income, WON], ["수익", t.profit, WON], ["수익률", t.profitRate ?? "-", PCT], ["1인당 수익", t.perPerson == null ? "-" : Math.round(t.perPerson), WON]] as [string, number | string, string?][] : []),
    ["지급완료", t.paid, WON], ["미지급", t.unpaid, WON],
  ];
  SUM.forEach(([k, v, fmt], i) => {
    const kc = ws.getCell(r + i, 1); kc.value = k; kc.font = { ...FONT, bold: true }; kc.fill = fill("FFF2F2F2"); kc.border = BORDER; kc.alignment = { horizontal: "center", vertical: "middle" };
    ws.mergeCells(r + i, 2, r + i, 3);
    const vc = ws.getCell(r + i, 2); vc.value = v; vc.font = { ...FONT, bold: k === "수익" }; vc.border = BORDER; vc.alignment = { horizontal: "right", vertical: "middle" }; if (fmt && typeof v === "number") vc.numFmt = fmt;
  });
  // 입금 내역은 요약 오른쪽에
  const RC: Col[] = [{ h: "입금일", w: 12 }, { h: "입금액", w: 14, fmt: WON }, { h: "방법", w: 10 }, { h: "비고", w: 30, align: "left" }];
  const c0 = 5;
  RC.forEach((c, i) => { const cell = ws.getCell(r, c0 + i * 2); ws.mergeCells(r, c0 + i * 2, r, c0 + i * 2 + 1); cell.value = c.h; cell.font = { ...FONT, bold: true }; cell.fill = fill("FFF2F2F2"); cell.border = BORDER; cell.alignment = { horizontal: "center", vertical: "middle" }; });
  s.receipts.forEach((rc, k) => {
    [rc.date, rc.amount, rc.method ? RECEIPT_METHOD_LABEL[rc.method] : "", rc.memo ?? ""].forEach((v, i) => { const rr = r + 1 + k; ws.mergeCells(rr, c0 + i * 2, rr, c0 + i * 2 + 1); const cell = ws.getCell(rr, c0 + i * 2); cell.value = v === "" ? null : v; cell.font = { ...FONT }; cell.border = BORDER; cell.alignment = { horizontal: typeof v === "number" ? "right" : i === 3 ? "left" : "center", vertical: "middle" }; if (typeof v === "number") cell.numFmt = WON; });
  });
  if (s.memo) { const rr = r + Math.max(SUM.length, s.receipts.length + 1) + 1; ws.getCell(rr, 1).value = "메모"; ws.getCell(rr, 1).font = { ...FONT, bold: true }; ws.mergeCells(rr, 2, rr, LINE_COLS.length); ws.getCell(rr, 2).value = s.memo; ws.getCell(rr, 2).font = { ...FONT }; ws.getCell(rr, 2).alignment = { wrapText: true, vertical: "top" }; }
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
}
export async function buildStatementWorkbook(s: Settlement, opt: { profit?: boolean } = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ai-gl 견적 시스템";
  writeStatement(wb.addWorksheet("정산서"), s, !!opt.profit);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/* ---------- 정산 현황(전체) ---------- */
const catCols = (cats: SettlementCategory[]): Col[] => cats.map((c) => ({ h: CATEGORY_LABEL[c], w: 13, fmt: WON }));
const LIST_COLS: Col[] = [
  { h: "단계", w: 9 }, { h: "출발일", w: 12 }, { h: "도착일", w: 12 }, { h: "정산번호", w: 14 }, { h: "상품", w: 36, align: "left" }, { h: "지역", w: 10 }, { h: "예약자", w: 12 }, { h: "인원", w: 6 },
  { h: "판매금액", w: 14, fmt: WON }, { h: "입금액", w: 14, fmt: WON }, { h: "미수금", w: 13, fmt: WON }, ...catCols(COST_CATEGORIES), { h: "총경비", w: 14, fmt: WON }, { h: "기타수익", w: 12, fmt: WON },
  { h: "수익", w: 14, fmt: WON }, { h: "수익률", w: 8, fmt: PCT }, { h: "미지급", w: 13, fmt: WON }, { h: "담당자", w: 10 },
];
/** 정산 현황 시트에서 수익을 볼 수 없는 역할에게 빼는 열: 구분별 경비 · 총경비 · 기타수익 · 수익 · 수익률 */
const LIST_PROFIT_ONLY = new Set([...COST_CATEGORIES.map((c) => CATEGORY_LABEL[c]), "총경비", "기타수익", "수익", "수익률"]);
const LIST_OPEN = LIST_COLS.map((c, i) => (LIST_PROFIT_ONLY.has(c.h) ? -1 : i)).filter((i) => i >= 0);
const SUM_COLS = (first: string): Col[] => [
  { h: first, w: 14 }, { h: "건수", w: 7 }, { h: "인원", w: 7 }, { h: "판매금액", w: 15, fmt: WON }, ...catCols(COST_CATEGORIES), { h: "총경비", w: 15, fmt: WON }, { h: "기타수익", w: 12, fmt: WON },
  { h: "수익", w: 15, fmt: WON }, { h: "수익률", w: 8, fmt: PCT }, { h: "1인당 수익", w: 12, fmt: WON }, { h: "미수금", w: 13, fmt: WON }, { h: "미지급", w: 13, fmt: WON },
];
const sumRow = (g: GroupSummary, label = g.key) => [label, g.count, g.people, g.sale, ...COST_CATEGORIES.map((c) => g.byCategory[c]), g.cost, g.income, g.profit, g.profitRate ?? "", g.perPerson == null ? "" : Math.round(g.perPerson), g.receivable, g.unpaid];
const PAY_COLS: Col[] = [
  { h: "지급상태", w: 10 }, { h: "출발일", w: 12 }, { h: "정산번호", w: 14 }, { h: "상품", w: 32, align: "left" }, { h: "예약자", w: 12 }, { h: "직/후불", w: 8 }, { h: "지출거래처", w: 24, align: "left" }, { h: "구분", w: 12 }, { h: "지출항목", w: 32, align: "left" },
  { h: "인원(수량)", w: 10 }, { h: "화폐", w: 7 }, { h: "환율", w: 8, fmt: "0.00" }, { h: "외화합계", w: 13, fmt: YEN }, { h: "원화합계", w: 14, fmt: WON }, { h: "지급요청일", w: 12 }, { h: "지급일자", w: 12 }, { h: "비고", w: 28, align: "left" },
];
export async function buildSettlementWorkbook(list: Settlement[], opt: { profit?: boolean } = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ai-gl 견적 시스템";
  const sorted = [...list].sort((a, b) => a.departDate.localeCompare(b.departDate) || a.code.localeCompare(b.code));

  // 건별 총경비 · 수익은 수익을 볼 수 있는 역할에게만 싣는다
  const cols = opt.profit ? LIST_COLS : LIST_OPEN.map((i) => LIST_COLS[i]);
  const pick = <T,>(row: T[]) => (opt.profit ? row : LIST_OPEN.map((i) => row[i]));
  const ws = wb.addWorksheet("정산 현황");
  head(ws, 1, cols);
  sorted.forEach((s, i) => {
    const t = totalsOf(s);
    body(ws, i + 2, cols, pick<ExcelJS.CellValue>([STAGE_LABEL[stageOf(s)], s.departDate, s.returnDate, s.code, s.productName, s.region, s.customerName, s.people, s.saleAmount, s.paidAmount, t.receivable, ...COST_CATEGORIES.map((c) => t.byCategory[c]), t.cost, t.income, t.profit, t.profitRate ?? "", t.unpaid, s.manager ?? ""]));
  });
  if (sorted.length) { const g = sumOf("합계", sorted); body(ws, sorted.length + 2, cols, pick<ExcelJS.CellValue>(["합계", "", "", "", `${g.count}건`, "", "", g.people, g.sale, g.paidIn, g.receivable, ...COST_CATEGORIES.map((c) => g.byCategory[c]), g.cost, g.income, g.profit, g.profitRate ?? "", g.unpaid, ""]), { bold: true, bg: "FFFAFAFA" }); }
  ws.views = [{ state: "frozen", ySplit: 1, xSplit: 4 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };

  const wp = wb.addWorksheet("지급 내역");
  head(wp, 1, PAY_COLS);
  payablesOf(sorted).forEach((p, i) => {
    const l = p.line;
    body(wp, i + 2, PAY_COLS, [PAY_LABEL[l.payStatus], p.departDate, p.code, p.productName, p.customerName, TIMING_LABEL[l.timing], l.supplier, CATEGORY_LABEL[l.category], l.item, l.qty, l.currency, l.currency === "JPY" ? l.exchangeRate : "", l.currency === "JPY" ? p.foreign : "", p.krw, l.payRequestDate ?? "", l.payDate ?? "", l.memo ?? ""]);
  });
  wp.views = [{ state: "frozen", ySplit: 1 }];
  wp.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: PAY_COLS.length } };

  if (!opt.profit) return Buffer.from(await wb.xlsx.writeBuffer()); // 월별 수익 시트는 수익 현황 권한이 있을 때만
  const wm = wb.addWorksheet("월별 수익");
  const mc = SUM_COLS("출발 월");
  head(wm, 1, mc);
  const months = summarize(sorted, (s) => s.departDate.slice(0, 7));
  months.forEach((g, i) => body(wm, i + 2, mc, sumRow(g)));
  if (months.length) body(wm, months.length + 2, mc, sumRow(sumOf("합계", sorted)), { bold: true, bg: "FFFAFAFA" });
  const r0 = months.length + 5;
  const rc = SUM_COLS("지역");
  head(wm, r0, rc);
  summarize(sorted, (s) => s.region || "미지정").forEach((g, i) => body(wm, r0 + 1 + i, rc, sumRow(g)));
  wm.views = [{ state: "frozen", ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
