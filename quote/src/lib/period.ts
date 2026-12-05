import { addDays } from "@/lib/pricing/date";

/** 조회 화면 공용: 주소의 from·to·month 값 읽기 */
export type SP = Record<string, string | string[] | undefined>;
export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
export const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);

/** from·to 가 없거나 틀리면 기본 기간. 앞뒤가 바뀌어 있으면 바로잡는다 */
export function periodOf(sp: SP, def: { from: string; to: string }) {
  const from = isDay(sp.from) ? sp.from : def.from, to = isDay(sp.to) ? sp.to : def.to;
  return from <= to ? { from, to } : { from: to, to: from };
}
export const monthStart = (day: string) => `${day.slice(0, 7)}-01`;
export const monthEnd = (day: string) => { const [y, m] = day.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
export const shiftDays = (day: string, n: number) => addDays(day, n);
export const inPeriod = (day: string, p: { from: string; to: string }) => !!day && day >= p.from && day <= p.to;
/** 26.12.05(금) */
export const dayLabel = (iso: string) => (isDay(iso.slice(0, 10)) ? `${iso.slice(2, 4)}.${iso.slice(5, 7)}.${iso.slice(8, 10)}(${"일월화수목금토"[new Date(`${iso.slice(0, 10)}T00:00:00Z`).getUTCDay()]})` : "-");
export const md = (iso: string) => (isDay(iso.slice(0, 10)) ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : "-");
export const monthLabel = (ym: string) => `${ym.slice(2, 4)}년 ${Number(ym.slice(5, 7))}월`;
/** 주소 만들기: 빈 값은 뺀다 */
export const hrefOf = (path: string, q: Record<string, string | undefined>) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v) u.set(k, v); const s = u.toString(); return s ? `${path}?${s}` : path; };
