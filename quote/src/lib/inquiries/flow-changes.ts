import type { FlowConfirmIssue, FlowFlight, FlowLog, FlowPriceLine, FlowRound, FlowStay, FlowTraveler, Inquiry, InquiryFlow } from "@/types";
import { confirmIssued, quoteTotal, won, type FlowBody } from "./flow";

/**
 * 문의 진행의 ‘내용 수정’ 이력 문구와, 확정서 · 일정표의 판(다시 발행) · ‘발행 뒤 바뀜’ 판정 — 순수 함수(서버 `flow-service.ts` 와 화면 · 문서가 함께 쓴다).
 * - 이력 문구에는 **고객 이름 · 연락처와 긴 글(일정 줄 · 참고사항 · 메모 · 안내 항목)의 내용을 싣지 않는다** — 무엇이 바뀌었는지만 적는다.
 *   금액 · 날짜 · 인원 · 항공편 · 호텔 · 골프장처럼 문서에 나가는 값은 앞뒤 값을 적는다. 칸을 더할 때 이름 · 연락처가 들어가는 칸은 `hide` 로 둔다.
 * - 수배 체크(항공 · 호텔 · 골프장의 상태)는 여기서 다루지 않는다(`saveFlow` 가 ‘수배 체크’ 이력으로 따로 남긴다).
 * - 진행 기록의 저장 칸(`FLOW_BODY_KEYS`)을 더하면 여기 `flowChanges` 에도 더한다(빠지면 그 칸의 수정이 이력에 남지 않는다).
 *   확정서 · 일정표에 나가는 칸이면 `confirmSig` 에도 더하고 `SIG_VER` 를 올린다.
 */
type Side = FlowBody;
const str = (v: unknown) => (v == null ? "" : String(v)).trim();
const short = (v: unknown, max = 36) => { const t = str(v); return t.length > max ? `${t.slice(0, max)}…` : t; };
const shown = (v: unknown) => short(v) || "없음";
const cleanLines = (list: readonly string[] | undefined) => (list ?? []).map((x) => x.trim()).filter(Boolean);
const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** 줄(행) 한 칸의 정의: 이름표 · 값을 적을지(hide = 이름표만) · 보여 줄 모양 */
interface Field<T> { key: keyof T; label: string; hide?: boolean; fmt?: (v: unknown) => string }
interface RowSpec<T extends { id: string }> { label: string; unit: string; fields: Field<T>[]; name?: (r: T) => string }
const LEG = (v: unknown) => (v === "out" ? "출발편" : v === "in" ? "도착편" : str(v));
const moneyFmt = (v: unknown) => won(Number(v) || 0);

const FLIGHT: RowSpec<FlowFlight> = {
  label: "항공편", unit: "줄", name: (r) => [LEG(r.label), r.flightNo].filter(Boolean).join(" "),
  fields: [{ key: "label", label: "구분", fmt: LEG }, { key: "airline", label: "항공사" }, { key: "flightNo", label: "항공편" }, { key: "date", label: "출발일자" }, { key: "dep", label: "출발시간" }, { key: "from", label: "출발지" }, { key: "to", label: "도착지" }, { key: "arrDate", label: "도착일자" }, { key: "arr", label: "도착시간" }],
};
const STAY: RowSpec<FlowStay> = {
  label: "숙박", unit: "줄", name: (r) => r.hotel || "호텔 미정",
  fields: [{ key: "hotel", label: "호텔명" }, { key: "roomType", label: "룸타입" }, { key: "checkIn", label: "체크인" }, { key: "nights", label: "박수" }, { key: "rooms", label: "방수" }, { key: "reservationNo", label: "호텔예약번호" }, { key: "tel", label: "호텔 전화" }, { key: "address", label: "호텔 주소" }],
};
const ROUND: RowSpec<FlowRound> = {
  label: "라운딩", unit: "줄", name: (r) => [r.course || "골프장 미정", r.date.slice(5)].filter(Boolean).join(" "),
  fields: [{ key: "course", label: "골프장명" }, { key: "date", label: "라운딩일자" }, { key: "teeOff", label: "티업시간" }, { key: "holes", label: "홀수" }, { key: "memo", label: "비고", hide: true }],
};
const PRICE: RowSpec<FlowPriceLine> = {
  label: "판매요금", unit: "줄", name: (r) => [r.item, r.fareType].filter(Boolean).join(" ") || "이름 없는 줄",
  fields: [{ key: "item", label: "판매항목" }, { key: "fareType", label: "요금구분" }, { key: "paxType", label: "구분" }, { key: "unit", label: "금액", fmt: moneyFmt }, { key: "qty", label: "인원" }, { key: "alt", label: "선택안" }],
};
/** 일행은 이름 · 연락처라 값을 적지 않는다(몇 명 · 어느 칸인지만) */
const TRAVELER: RowSpec<FlowTraveler> = {
  label: "일행", unit: "명",
  fields: [{ key: "nameKo", label: "한글명", hide: true }, { key: "surname", label: "영문 성", hide: true }, { key: "given", label: "영문 이름", hide: true }, { key: "gender", label: "성별", hide: true }, { key: "type", label: "구분", hide: true }, { key: "phone", label: "연락처", hide: true }],
};

function rowChanges<T extends { id: string }>(spec: RowSpec<T>, before: readonly T[], after: readonly T[]): string[] {
  const was = new Map(before.map((r) => [r.id, r])), now = new Map(after.map((r) => [r.id, r]));
  const added = after.filter((r) => !was.has(r.id)), removed = before.filter((r) => !now.has(r.id));
  const out: string[] = [];
  const names = (list: T[]) => (spec.name ? `: ${list.slice(0, 3).map((r) => short(spec.name!(r), 28)).join(", ")}${list.length > 3 ? ` 외 ${list.length - 3}${spec.unit}` : ""}` : "");
  if (added.length) out.push(`${spec.label} ${added.length}${spec.unit} 추가${names(added)}`);
  if (removed.length) out.push(`${spec.label} ${removed.length}${spec.unit} 삭제${names(removed)}`);
  const hidden = new Set<string>();
  let hiddenRows = 0;
  for (const r of after) {
    const b = was.get(r.id);
    if (!b) continue;
    const diff = spec.fields.filter((f) => str(b[f.key]) !== str(r[f.key]));
    if (!diff.length) continue;
    if (!spec.name) { hiddenRows++; diff.forEach((f) => hidden.add(f.label)); continue; }
    const fmt = (f: Field<T>, v: unknown) => (f.fmt ? f.fmt(v) : shown(v));
    out.push(`${spec.label} 수정(${short(spec.name(r), 28)}): ${diff.map((f) => (f.hide ? f.label : `${f.label} ${fmt(f, b[f.key])} → ${fmt(f, r[f.key])}`)).join(", ")}`);
  }
  if (hiddenRows) out.push(`${spec.label} ${hiddenRows}${spec.unit} 수정(${[...hidden].join(" · ")})`);
  return out;
}

const SALE: Record<string, string> = { "": "미정", air: "항공 포함", land: "항공 불포함" };
/** 값 한 칸: hide 면 ‘… 수정’만 적는다(이름 · 연락처 · 긴 글) */
const SCALARS: { key: keyof Side; label: string; hide?: boolean; fmt?: (v: unknown) => string }[] = [
  { key: "code", label: "행사코드" }, { key: "title", label: "상품명" }, { key: "saleType", label: "판매 유형", fmt: (v) => SALE[str(v)] ?? str(v) },
  { key: "departDate", label: "출발일" }, { key: "returnDate", label: "도착일" }, { key: "people", label: "인원", fmt: (v) => `${Number(v) || 0}명` }, { key: "agent", label: "대리점" },
  { key: "bookerName", label: "예약자명", hide: true }, { key: "bookerPhone", label: "예약자 연락처", hide: true }, { key: "manager", label: "담당(연락처)", hide: true },
  { key: "discount", label: "총금액 할인", fmt: moneyFmt }, { key: "discountNote", label: "할인 사유", hide: true }, { key: "quoteNote", label: "견적서 참고사항", hide: true },
];
const ASSIGNEE: [keyof Side["assignees"], string][] = [["quote", "견적서 담당"], ["arrange", "수배서 담당"], ["confirm", "확정서 담당"]];
const BOOKING: [keyof Side["booking"], string][] = [["insurance", "보험"], ["meal", "식사"], ["golfPack", "골프팩"], ["option", "옵션"], ["remark", "참고사항"]];
const dayKey = (d: Side["itinerary"]["days"][number]) => JSON.stringify([cleanLines(d.lines), str(d.breakfast), str(d.lunch), str(d.dinner)]);

/**
 * 저장 전 · 후의 진행 기록을 견줘 ‘무엇이 바뀌었는지’를 줄 단위 문구로 낸다(바뀐 것이 없으면 빈 배열).
 * 견적 총액이 바뀌었으면 맨 앞에 적는다. 수배 체크의 상태는 넣지 않는다(따로 남는다).
 */
export function flowChanges(before: Side, after: Side): string[] {
  const out: string[] = [];
  const t0 = quoteTotal(before), t1 = quoteTotal(after);
  if (t0 !== t1) out.push(`견적 총액 ${won(t0)} → ${won(t1)}`);
  if (str(before.productId) !== str(after.productId)) out.push(str(after.productId) ? "여행상품에서 불러옴" : "여행상품 연결 지움");
  for (const f of SCALARS) {
    if (str(before[f.key]) === str(after[f.key])) continue;
    out.push(f.hide ? `${f.label} 수정` : `${f.label} ${f.fmt ? f.fmt(before[f.key]) : shown(before[f.key])} → ${f.fmt ? f.fmt(after[f.key]) : shown(after[f.key])}`);
  }
  out.push(...rowChanges(PRICE, before.priceLines, after.priceLines), ...rowChanges(FLIGHT, before.flights, after.flights), ...rowChanges(STAY, before.stays, after.stays), ...rowChanges(ROUND, before.rounds, after.rounds), ...rowChanges(TRAVELER, before.travelers, after.travelers));
  for (const [key, label] of [["includes", "포함사항"], ["excludes", "불포함사항"]] as const) {
    const a = cleanLines(before[key]), b = cleanLines(after[key]);
    if (sameList(a, b)) continue;
    const add = b.filter((x) => !a.includes(x)).length, del = a.filter((x) => !b.includes(x)).length;
    out.push(`${label} 수정(${[add && `추가 ${add}줄`, del && `삭제 ${del}줄`].filter(Boolean).join(" · ") || "순서 바꿈"})`);
  }
  const i0 = before.itinerary, i1 = after.itinerary;
  if (str(i0.head) !== str(i1.head)) out.push("일정표 머리 안내문 수정");
  if (i0.days.length !== i1.days.length) out.push(`일정표 ${i0.days.length}일 → ${i1.days.length}일`);
  const days = i1.days.map((d, i) => (i < i0.days.length && dayKey(i0.days[i]) !== dayKey(d) ? `${i + 1}일차` : "")).filter(Boolean);
  if (days.length) out.push(`일정표 ${days.join(" · ")} 수정`);
  const noteKey = (n: { label: string; text: string }) => `${str(n.label)}\u0000${str(n.text)}`;
  if (!sameList(i0.notes.map(noteKey), i1.notes.map(noteKey))) {
    const labels = [...new Set(i1.notes.filter((n, i) => !i0.notes[i] || noteKey(i0.notes[i]) !== noteKey(n)).map((n) => short(n.label, 16)).filter(Boolean))];
    out.push(`일정표 안내 항목 수정${labels.length ? `(${labels.slice(0, 4).join(" · ")}${labels.length > 4 ? " 외" : ""})` : i1.notes.length < i0.notes.length ? "(항목 삭제)" : ""}`);
  }
  for (const [k, label] of ASSIGNEE) if (str(before.assignees[k]) !== str(after.assignees[k])) out.push(`${label} ${shown(before.assignees[k])} → ${shown(after.assignees[k])}`);
  if (str(before.arrange.memo) !== str(after.arrange.memo)) out.push("수배 메모 수정");
  const sheet = BOOKING.filter(([k]) => str(before.booking[k]) !== str(after.booking[k])).map(([, label]) => label);
  if (sheet.length) out.push(`수배서 칸 수정(${sheet.join(" · ")})`);
  return out;
}
/** 이력 한 줄에 담을 문구: 앞에서부터 `max` 건 · `maxLen` 자까지만 적고 나머지는 ‘외 N건’ */
export function changeText(parts: readonly string[], max = 10, maxLen = 560): string {
  const kept: string[] = [];
  let len = 0;
  for (const p of parts) {
    if (kept.length >= max || (kept.length > 0 && len + p.length > maxLen)) break;
    kept.push(p.length > maxLen ? `${p.slice(0, maxLen)}…` : p); len += p.length + 3;
  }
  return `${kept.join(" · ")}${parts.length > kept.length ? ` 외 ${parts.length - kept.length}건` : ""}`;
}

/* ── 이력의 종류 ── */
export const LOG_TYPE_LABEL: Record<FlowLog["type"], string> = { stage: "단계", quote: "견적서", arrange: "수배", payment: "결제", confirm: "확정서", local: "현지 현금", booking: "예약", passport: "여권", edit: "수정" };

/* ── 확정서 · 일정표의 판과 ‘발행 뒤 바뀜’ ── */
const SIG_VER = "c1";
/** 53비트 문자열 해시(cyrb53) — 바뀌었는지만 가리는 지문이다(보안용이 아니다) */
function hash(text: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const ch = text.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const cells = <T extends { id: string }>(spec: RowSpec<T>, rows: readonly T[], skip: (keyof T)[] = []) => rows.map((r) => spec.fields.filter((f) => !skip.includes(f.key)).map((f) => str(r[f.key])));
/**
 * 확정서 · 일정표에 **나가는 내용**의 지문. 담당자가 고치는 칸만 넣는다: 행사코드 · 상품명 · 판매 유형 · 일정 · 인원 · 예약자명 · 판매요금 · 할인 · 항공 · 숙박 · 골프 · 일행 · 포함/불포함 · 일정표.
 * 입금 상태(입금액 · 잔금)는 넣지 않는다 — 입금을 확인해도 ‘발행 뒤 바뀜’으로 치지 않는다. 줄의 id · 줄 안의 칸 순서와 상관없이 같은 내용이면 같은 지문이다.
 */
export function confirmSig(f: Side): string {
  const body = [
    str(f.code), str(f.title), str(f.saleType), str(f.departDate), str(f.returnDate), str(f.people), str(f.bookerName), str(f.discount), str(f.discountNote),
    cells(PRICE, f.priceLines), cells(FLIGHT, f.flights), cells(STAY, f.stays, ["address"]), cells(ROUND, f.rounds), cells(TRAVELER, f.travelers),
    cleanLines(f.includes), cleanLines(f.excludes),
    [str(f.itinerary.head), f.itinerary.days.map(dayKey), f.itinerary.notes.map((n) => [str(n.label), str(n.text)])],
  ];
  return `${SIG_VER}:${hash(JSON.stringify(body))}`;
}
type ConfirmSide = Pick<InquiryFlow, "confirm">;
/** 확정서 · 일정표의 판. 판을 적기 전(2026-12-19)에 발행한 기록은 1판, 한 번도 발행하지 않았으면 0 */
export const confirmVersionOf = (f: ConfirmSide) => f.confirm.version ?? (f.confirm.issuedAt ? 1 : 0);
/** 판별 발행 기록. 기록을 남기기 전에 발행한 건은 그 발행 한 줄로 읽는다 */
export const confirmHistoryOf = (f: ConfirmSide): FlowConfirmIssue[] => f.confirm.history ?? (f.confirm.issuedAt ? [{ version: 1, at: f.confirm.issuedAt, by: f.confirm.issuedBy ?? "", ...(f.confirm.forced ? { forced: true } : {}) }] : []);
/**
 * 확정서 · 일정표를 발행한 뒤 문서에 나가는 내용이 바뀌었는가(= 다시 발행해 기록을 남길 때).
 * 지문이 없는 예전 발행은 가릴 수 없어 false 다(그 뒤 처음 저장할 때 `saveFlow` 가 그때의 내용을 기준으로 적어 둔다).
 */
export const confirmStale = (q: Pick<Inquiry, "status">, f: Side & ConfirmSide) => confirmIssued(q, f) && !!f.confirm.sig?.startsWith(`${SIG_VER}:`) && f.confirm.sig !== confirmSig(f);
