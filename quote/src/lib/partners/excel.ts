import ExcelJS from "exceljs";
import type { Settlement } from "@/types";
import { CATEGORY_LABEL, PAY_LABEL, TIMING_LABEL, payablesOf } from "@/lib/settlements/calc";
import { BORDER, FONT, WON, body, fill, head, type Col } from "@/lib/settlements/excel";
import { NO_SUPPLIER, PAY_TERMS_LABEL, type PartnerInfo } from "./service";

/** 거래처 지급 명세서: 거래처 한 곳에 지급할(지급한) 항목을 출발일 순으로 적은 엑셀 */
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
  const title = ws.getCell(1, 1); title.value = `지급 명세서  ${name}`; title.font = { ...FONT, size: 14, bold: true }; title.alignment = { vertical: "middle" }; ws.getRow(1).height = 28;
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
