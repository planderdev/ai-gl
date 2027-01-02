import ExcelJS from "exceljs";
import { dateOf, num, str } from "@/lib/excel/import-util";
import { formatDate, weekdayOf, WEEKDAY_KO } from "@/lib/pricing/date";
import type { RateDoc, RateItem, RateKind } from "./rate-doc";

/**
 * 일자별 요금표 엑셀 → 변환표. 양식(2026-12-28 에 받은 ‘벳부 호텔 골프장 원가표’):
 * 시트 한 장 = 호텔 또는 골프장 하나 · 제목 · `기간 : yy.mm.dd~yy.mm.dd` · 머리줄 `날짜 | 요일 | 요금` · 그 아래 하루 한 줄.
 *
 * 지킬 것(그때 겪은 일 — AGENTS.md 의 ‘골프장의 일자별 요금’ 줄):
 * - **연도는 날짜 칸이 아니라 적힌 요일과 맞는 해로 정한다**(날짜 칸의 연도가 한 해 어긋난 파일이 있었다). 기간 줄 · 날짜 칸 · 앞뒤 해를 후보로 놓고 요일이 가장 많이 맞는 해를 고른다.
 * - **값은 고치지 않는다**(주말 요금이 하루 밀려 있어도 파일 그대로). 이상한 곳은 경고로만 알린다.
 * - 시트에 붙은 그림(계약 요금 확인서)은 읽지 않는다.
 */
export interface ExcelConvert { doc: RateDoc | null; warnings: string[]; sheets: { name: string; rows: number; note?: string }[] }

const HOTEL_WORD = /호텔|골프텔|hotel|리조트|료칸|로지|lodge|숙박|스테이/i;
const GOLF_WORD = /골프|코스|클럽|cc|gc|c\.c|g\.c|컨트리/i;
export const guessKind = (name: string, title: string, header: string): RateKind => {
  const all = `${name} ${title} ${header}`;
  if (/골프텔|호텔|hotel|료칸|리조트/i.test(name) || /1박|숙박|객실/.test(header)) return "hotel";
  if (GOLF_WORD.test(name) || /그린피|라운드|플레이/.test(header)) return "golf";
  return HOTEL_WORD.test(all) && !GOLF_WORD.test(all) ? "hotel" : GOLF_WORD.test(all) ? "golf" : "hotel";
};
/** `기간 : 27.02.01~27.09.30` · `2027-02-01 ~ 2027-09-30` 에서 시작 연도 */
const periodYear = (text: string): number | null => {
  const m = text.match(/(\d{2,4})[.\-/년]\s*\d{1,2}[.\-/월]\s*\d{1,2}/);
  if (!m) return null;
  const y = Number(m[1]);
  return y < 100 ? 2000 + y : y;
};
const monthDay = (v: ExcelJS.CellValue): { m: number; d: number; y: number | null } | null => {
  const iso = dateOf(v);
  if (iso) return { y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)), d: Number(iso.slice(8, 10)) };
  const t = str(v).trim();
  const full = t.match(/^(\d{4})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})/);
  if (full) return { y: Number(full[1]), m: Number(full[2]), d: Number(full[3]) };
  const md = t.match(/^(\d{1,2})\s*[./\-월]\s*(\d{1,2})/);
  return md ? { y: null, m: Number(md[1]), d: Number(md[2]) } : null;
};
const weekdayIdx = (t: string) => { const c = t.trim().replace(/요일$/, "")[0] ?? ""; const i = (WEEKDAY_KO as readonly string[]).indexOf(c); return i >= 0 ? i : ["日", "月", "火", "水", "木", "金", "土"].indexOf(c); };
const iso = (y: number, m: number, d: number) => { const dt = new Date(Date.UTC(y, m - 1, d)); return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? formatDate(dt) : null; };

interface Row { m: number; d: number; y: number | null; wd: number; value: number }
/** 첫 줄의 해를 y0 로 놓고, 달이 줄어들면 해를 넘긴다 */
function datesFor(rows: Row[], y0: number): (string | null)[] {
  let y = y0, prev = rows[0]?.m ?? 1;
  return rows.map((r) => { if (r.m < prev) y++; prev = r.m; return iso(y, r.m, r.d); });
}

export async function convertWorkbook(buf: Buffer | ArrayBuffer, fileName = ""): Promise<ExcelConvert> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as ArrayBuffer);
  const items: RateItem[] = [], warnings: string[] = [], sheets: ExcelConvert["sheets"] = [];
  for (const ws of wb.worksheets) {
    // 머리줄: 한 줄에 ‘날짜’와 ‘요일’이 함께 있는 줄(앞 15줄 안)
    let head = 0, cDate = 0, cWd = 0, cVal = 0, headerText = "", top = "";
    for (let r = 1; r <= Math.min(15, ws.rowCount) && !head; r++) {
      const cells: string[] = [];
      ws.getRow(r).eachCell({ includeEmpty: false }, (c, col) => { cells[col] = str(c.value).replace(/\s/g, ""); });
      const d = cells.findIndex((t) => t && /^(날짜|일자|日付)/.test(t)), w = cells.findIndex((t) => t && /^(요일|曜日)/.test(t));
      if (d > 0 && w > 0) { head = r; cDate = d; cWd = w; cVal = cells.findIndex((t, i) => !!t && i !== d && i !== w && i > Math.min(d, w)); headerText = cells[cVal] ?? ""; }
      else top += ` ${cells.filter(Boolean).join(" ")}`;
    }
    if (!head || cVal <= 0) { sheets.push({ name: ws.name, rows: 0, note: "‘날짜 · 요일 · 요금’ 머리줄을 찾지 못해 건너뜀" }); continue; }
    const rows: Row[] = [];
    let skipped = 0;
    for (let r = head + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r), md = monthDay(row.getCell(cDate).value), v = num(row.getCell(cVal).value);
      if (!md && v == null) continue;
      if (!md || v == null) { skipped++; continue; }
      rows.push({ ...md, wd: weekdayIdx(str(row.getCell(cWd).value)), value: Math.round(v) });
    }
    if (!rows.length) { sheets.push({ name: ws.name, rows: 0, note: "요금 줄이 없어 건너뜀" }); continue; }

    // 연도: 후보마다 적힌 요일과 맞는 줄 수를 세어 가장 많이 맞는 해
    const candidates = [...new Set([periodYear(top), rows[0].y, rows[0].y != null ? rows[0].y + 1 : null, rows[0].y != null ? rows[0].y - 1 : null, new Date().getUTCFullYear(), new Date().getUTCFullYear() + 1].filter((y): y is number => !!y))];
    const score = (y: number) => datesFor(rows, y).reduce((n, d, i) => n + (d && rows[i].wd >= 0 && weekdayOf(d) === rows[i].wd ? 1 : 0), 0);
    const withWd = rows.filter((r) => r.wd >= 0).length;
    const best = candidates.map((y) => ({ y, s: score(y) })).sort((a, b) => b.s - a.s)[0];
    const year = withWd ? best.y : candidates[0];
    const dates = datesFor(rows, year);
    const label = ws.name.trim();
    if (rows[0].y != null && rows[0].y !== year) warnings.push(`${label}: 날짜 칸의 연도는 ${rows[0].y}년이지만 적힌 요일이 ${year}년 달력과 맞아 ${year}년으로 읽었습니다`);
    if (withWd && best.s < withWd) warnings.push(`${label}: 적힌 요일이 ${year}년 달력과 다른 줄이 ${withWd - best.s}개 있습니다(날짜 기준으로 넣습니다)`);
    if (!withWd) warnings.push(`${label}: 요일 칸을 읽지 못해 연도를 ${year}년으로 어림했습니다 — 날짜 범위를 확인하세요`);
    if (skipped) warnings.push(`${label}: 날짜나 금액을 읽지 못한 줄 ${skipped}개를 건너뛰었습니다`);

    const dateRates: Record<string, number> = {};
    let dup = 0, bad = 0;
    dates.forEach((d, i) => { if (!d) { bad++; return; } if (d in dateRates) dup++; dateRates[d] = rows[i].value; });
    if (bad) warnings.push(`${label}: 달력에 없는 날짜 ${bad}줄을 건너뛰었습니다`);
    if (dup) warnings.push(`${label}: 같은 날짜가 ${dup}번 겹쳐 뒤의 값을 썼습니다`);
    const keys = Object.keys(dateRates).sort();
    items.push({ kind: guessKind(label, top, headerText), name: label, dateRates, memo: `일자별 요금 ${keys[0]}~${keys[keys.length - 1]}${fileName ? ` · 출처: ${fileName}` : ""}` });
    sheets.push({ name: label, rows: keys.length });
  }
  if (!items.length) warnings.push("읽을 수 있는 시트가 없습니다. 이 변환은 ‘날짜 · 요일 · 요금’이 하루 한 줄씩 적힌 표를 읽습니다 — 다른 양식은 AI 변환이나 변환표(JSON)로 넣습니다.");
  return { doc: items.length ? { version: 1, title: fileName || undefined, source: fileName || undefined, items } : null, warnings, sheets };
}

/** 모르는 양식의 엑셀을 AI 에 넘길 때 쓰는 글(시트별 칸 값). 그림은 싣지 않는다 */
export async function workbookText(buf: Buffer | ArrayBuffer, maxChars = 60_000): Promise<string> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as ArrayBuffer);
  let out = "";
  for (const ws of wb.worksheets) {
    out += `\n## 시트: ${ws.name}\n`;
    for (let r = 1; r <= ws.rowCount && out.length < maxChars; r++) {
      const cells: string[] = [];
      ws.getRow(r).eachCell({ includeEmpty: true }, (c, col) => { const iso = dateOf(c.value); cells[col - 1] = iso ?? str(c.value).replace(/\s+/g, " ").trim(); });
      const line = cells.map((x) => x ?? "").join("\t").replace(/\t+$/, "");
      if (line.trim()) out += `${r}\t${line}\n`;
    }
  }
  return out.slice(0, maxChars);
}
