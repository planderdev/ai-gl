/**
 * 취소 수수료 표 — 읽기 · 안내 문장 · 환불 계산. 순수 함수만 둔다(고객 화면 · 관리자 화면 · 서버가 함께 쓴다).
 * - 표의 숫자는 설정 › 취소/환불 설정의 ‘취소 수수료 표’에 사용자가 넣는다. 약관의 숫자를 코드에 적어 두지 않는다.
 * - 표가 비어 있으면 기존 두 설정(무료 취소 가능 일수 · 기본 취소 수수료율)을 그대로 쓴다. 이때 고객 안내 문장은 표를 넣기 전과 한 글자도 다르지 않아야 한다
 *   (예약 폼의 동의 문구에 실리므로 달라지면 `SGL_CONSENT_VERSION` 규칙이 걸린다).
 * - 계산은 환불 현황 화면과 ‘이 금액으로 확정’(서버)이 같은 함수를 쓴다. 화면에서 금액을 따로 계산하지 않는다.
 */

/** 표 한 줄: 출발 `days`일 전까지(출발까지 남은 날 ≥ days) 취소하면 수수료 `percent`% */
export interface CancelTier { days: number; percent: number }
export interface CancelRule {
  /** 무료 취소 가능 일수(표가 비어 있을 때 쓴다) */
  freeDays: number;
  /** 기본 취소 수수료율 %(표가 비어 있을 때 쓴다) */
  feePercent: number;
  /** 설정에 넣은 표. 출발일에서 먼 구간부터. 비어 있으면 위 두 값을 쓴다 */
  tiers: CancelTier[];
}

const MAX_LINES = 20;
/** `30:0` · `30일 : 0%` · `30=0` 모두 읽는다 */
const LINE = /^(\d{1,3})\s*일?\s*[:：=]\s*(\d{1,3}(?:\.\d{1,2})?)\s*%?$/;

/**
 * 설정에 적은 글(한 줄에 `출발 며칠 전까지:수수료율`, 예 `30:0`) → 표. 틀린 줄은 `errors` 에 이유를 적는다.
 * 저장할 때(400)와 읽을 때 같은 함수를 쓴다. 틀린 줄이 하나라도 있으면 표를 쓰지 않는다(`tiers` 는 빈 배열).
 */
export function parseCancelTable(text: unknown): { tiers: CancelTier[]; errors: string[] } {
  if (text == null || text === "") return { tiers: [], errors: [] };
  if (typeof text !== "string") return { tiers: [], errors: ["취소 수수료 표는 한 줄에 하나씩 글로 적습니다."] };
  const lines = text.split(/\r?\n/).map((x) => x.trim());
  const tiers: CancelTier[] = [], errors: string[] = [];
  lines.forEach((line, i) => {
    if (!line) return;
    const m = line.match(LINE);
    const where = `${i + 1}번째 줄 “${line.slice(0, 30)}”`;
    if (!m) { errors.push(`${where}: ‘출발 며칠 전까지:수수료율’ 형식으로 적습니다(예: 30:0).`); return; }
    const days = Number(m[1]), percent = Number(m[2]);
    if (days > 365) { errors.push(`${where}: 일수는 0~365 사이로 적습니다.`); return; }
    if (percent > 100) { errors.push(`${where}: 수수료율은 0~100 사이로 적습니다.`); return; }
    if (tiers.some((t) => t.days === days)) { errors.push(`${where}: 출발 ${days}일 전 줄이 두 번 있습니다.`); return; }
    tiers.push({ days, percent });
  });
  if (tiers.length > MAX_LINES) errors.push(`표는 ${MAX_LINES}줄까지 적습니다.`);
  tiers.sort((a, b) => b.days - a.days);
  // 출발일에 가까워지는데 수수료율이 내려가면 숫자를 바꿔 적은 것이다
  for (let i = 1; i < tiers.length && !errors.length; i++) if (tiers[i].percent < tiers[i - 1].percent) errors.push(`출발 ${tiers[i].days}일 전 줄(${tiers[i].percent}%)이 출발 ${tiers[i - 1].days}일 전 줄(${tiers[i - 1].percent}%)보다 수수료율이 낮습니다. 출발일에 가까울수록 같거나 높아야 합니다.`);
  return errors.length ? { tiers: [], errors } : { tiers, errors };
}
/** 저장 전 검사: 문제가 없으면 null, 있으면 화면에 보여 줄 이유 문구 */
export function cancelTableProblem(text: unknown): string | null {
  const { errors } = parseCancelTable(text);
  return errors.length ? `취소 수수료 표를 저장하지 못했습니다. ${errors.slice(0, 3).join(" ")}${errors.length > 3 ? ` 외 ${errors.length - 3}건` : ""}` : null;
}

const pct = (n: number) => `${n}%`;
/** 표 한 줄이 덮는 구간: 출발 `from`일 전부터 `to`일 전까지. from 이 null 이면 그보다 앞 전부(표의 첫 줄) */
interface TierRange { from: number | null; to: number; percent: number }
const rangesOf = (tiers: CancelTier[]): TierRange[] => tiers.map((t, i) => ({ from: i === 0 ? null : tiers[i - 1].days - 1, to: t.days, percent: t.percent }));
const dayWord = (d: number) => (d > 0 ? `${d}일 전` : "당일");
/** 고객 안내용 구간: “출발 30일 전까지” · “출발 29일 전부터 15일 전까지” · “출발 6일 전부터 당일까지” · “출발 당일” */
const rangeLong = (r: TierRange) => (r.from == null ? `출발 ${dayWord(r.to)}까지` : r.from === r.to ? `출발 ${dayWord(r.to)}` : `출발 ${r.from}일 전부터 ${dayWord(r.to)}까지`);
/** 관리자 화면용 구간: “출발 30일 전까지” · “출발 29~15일 전” · “출발 6일 전~당일” */
const rangeShort = (r: TierRange) => (r.from == null ? `출발 ${dayWord(r.to)}까지` : r.from === r.to ? `출발 ${dayWord(r.to)}` : r.to > 0 ? `출발 ${r.from}~${r.to}일 전` : `출발 ${r.from}일 전~당일`);

/**
 * 고객에게 보이는 취소 수수료 안내 문장.
 * 표가 비어 있으면 기존 두 문장 그대로(글자 하나도 바꾸지 않는다), 표가 있으면 표를 구간마다 한 문장으로 싣는다.
 */
export function cancelFeeLines(rule: CancelRule): string[] {
  if (!rule.tiers.length) return [
    rule.freeDays > 0 ? `출발 ${rule.freeDays}일 전까지는 수수료 없이 취소할 수 있습니다.` : "",
    rule.feePercent > 0 ? `그 이후 취소는 결제 금액의 ${rule.feePercent}%가 수수료로 부과됩니다.` : "",
  ];
  return rangesOf(rule.tiers).map((r) => (r.percent > 0 ? `${rangeLong(r)} 취소하면 여행 요금의 ${pct(r.percent)}가 수수료로 부과됩니다.` : `${rangeLong(r)} 취소하면 수수료가 없습니다.`));
}

/** 관리자 화면용 표 요약: “출발 30일 전까지 0% · 출발 29~20일 전 10% …”. 쓸 표가 없으면 빈 문자열 */
export function cancelRuleSummary(rule: CancelRule): string {
  if (rule.tiers.length) return rangesOf(rule.tiers).map((r) => `${rangeShort(r)} ${pct(r.percent)}`).join(" · ");
  return [rule.freeDays > 0 ? `출발 ${rule.freeDays}일 전까지 0%` : "", rule.feePercent > 0 ? `그 이후 ${pct(rule.feePercent)}` : ""].filter(Boolean).join(" · ");
}
/** 계산에 쓸 값이 하나라도 있는가(표 · 무료 취소 일수 · 수수료율이 모두 비었으면 계산하지 않는다) */
export const hasCancelRule = (rule: CancelRule) => rule.tiers.length > 0 || rule.freeDays > 0 || rule.feePercent > 0;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const utc = (s: string) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };

/** 출발까지 남은 날에 맞는 구간. label 은 근거 문구용. 표에 없는 구간이면 null */
function tierFor(daysLeft: number, rule: CancelRule): { percent: number; label: string } | null {
  if (rule.tiers.length) {
    const r = rangesOf(rule.tiers).find((x) => daysLeft >= x.to); // 먼 구간부터 → 처음 맞는 줄
    return r ? { percent: r.percent, label: rangeShort(r) } : null;
  }
  if (rule.freeDays > 0 && daysLeft >= rule.freeDays) return { percent: 0, label: `출발 ${rule.freeDays}일 전까지` };
  // ‘그 이후’ 문장이 있을 때만 그 이후 구간이 있다(수수료율이 비어 있으면 표에 없는 구간이다)
  return rule.feePercent > 0 ? { percent: rule.feePercent, label: rule.freeDays > 0 ? `출발 ${rule.freeDays}일 전 이후` : "기본 수수료율" } : null;
}

export type RefundSkip = "no_cancel_date" | "no_depart_date" | "no_sale" | "no_rule" | "not_covered";
export const REFUND_SKIP_LABEL: Record<RefundSkip, string> = { no_cancel_date: "취소일 없음", no_depart_date: "출발일 없음", no_sale: "판매금액 없음", no_rule: "수수료 표 없음", not_covered: "표에 없는 구간" };
export type RefundEstimate =
  | { ok: true; daysLeft: number; percent: number; fee: number; refund: number; /** 수수료가 받은 돈보다 많은 금액(없으면 0) */ short: number; basis: string }
  | { ok: false; skip: RefundSkip; reason: string };

const skip = (code: RefundSkip, detail = ""): RefundEstimate => ({ ok: false, skip: code, reason: detail ? `${REFUND_SKIP_LABEL[code]} — ${detail}` : REFUND_SKIP_LABEL[code] });
const leftLabel = (daysLeft: number) => (daysLeft > 0 ? `출발 ${daysLeft}일 전 취소` : daysLeft === 0 ? "출발 당일 취소" : `출발 ${-daysLeft}일 뒤 취소`);

/**
 * 취소 예약의 환불 예정액.
 * - 취소 수수료 = 판매금액 × 수수료율(원 단위 반올림), 환불 예정액 = 받은 돈 − 수수료(0 미만이면 0).
 * - 취소일 · 출발일 · 판매금액을 모르거나 표에 없는 구간이면 계산하지 않고 이유를 돌려준다(숫자를 지어내지 않는다).
 */
export function estimateRefund(i: { saleAmount: number; paidAmount: number; departDate: string; cancelDate: string }, rule: CancelRule): RefundEstimate {
  if (!hasCancelRule(rule)) return skip("no_rule");
  if (!DAY.test(i.cancelDate)) return skip("no_cancel_date");
  if (!DAY.test(i.departDate)) return skip("no_depart_date");
  if (!(i.saleAmount > 0)) return skip("no_sale");
  const daysLeft = Math.round((utc(i.departDate) - utc(i.cancelDate)) / 86_400_000);
  const tier = tierFor(daysLeft, rule);
  if (!tier) return skip("not_covered", leftLabel(daysLeft));
  const fee = Math.round((i.saleAmount * tier.percent) / 100);
  const paid = Math.max(0, i.paidAmount || 0);
  return { ok: true, daysLeft, percent: tier.percent, fee, refund: Math.max(0, paid - fee), short: Math.max(0, fee - paid), basis: `${leftLabel(daysLeft)} · ${tier.label} ${pct(tier.percent)}` };
}
