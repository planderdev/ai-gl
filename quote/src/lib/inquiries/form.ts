import type { Inquiry, InquiryChannel } from "@/types";
import { parsePeople } from "./parse";

/**
 * 문의폼 자동 접수(POST /api/hooks/inquiries)가 받은 값 → 문의 한 건의 칸. 순수 함수(저장소를 읽지 않는다).
 * 문의폼 서비스는 날짜·인원을 글로 보낼 수 있으므로 문의관리가 원래 쓰는 방식 그대로 옮긴다:
 * 날짜로 읽히면 출발일(`departDate`), 아니면 원문 그대로 출발날짜(`departText`)에 두고 읽을 때 해석한다.
 */
export interface FormInquiry {
  name: string;
  phone?: string | null;
  channel?: InquiryChannel;
  departure?: string | null;
  destination?: string | null;
  departDate?: string | null;
  people?: number | string | null;
  product?: string | null;
  message?: string | null;
  externalId?: string | null;
}
export type FormInquiryFields = Pick<Inquiry, "name" | "channel" | "receivedDate" | "departText" | "productText" | "route" | "status" | "memo" | "source"> & Pick<Partial<Inquiry>, "phone" | "departDate" | "people" | "message" | "externalId">;

const pad = (n: number) => String(n).padStart(2, "0");
/** 2027-01-15 · 2027.1.15 · 2027/01/15 → 2027-01-15. 날짜가 아니면 "" */
export function isoDay(text: string): string {
  const m = text.trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/);
  if (!m) return "";
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? `${y}-${pad(mo)}-${pad(d)}` : "";
}
/** 4 · "4" · "4명" · "성인 4" → 4. 읽지 못하면 null */
export function peopleOf(v: number | string | null | undefined): number | null {
  if (typeof v === "number") return Number.isInteger(v) && v >= 1 && v <= 999 ? v : null;
  if (!v) return null;
  const n = parsePeople(v) ?? Number(v.match(/\d{1,3}/)?.[0] ?? NaN);
  return Number.isInteger(n) && n >= 1 && n <= 999 ? n : null;
}

/** today: 접수일로 적을 날(KST 오늘) */
export function formInquiryFields(d: FormInquiry, today: string): FormInquiryFields {
  const when = (d.departDate ?? "").trim(), day = isoDay(when);
  return {
    name: d.name, channel: d.channel ?? "web", receivedDate: today,
    departText: day ? "" : when, departDate: day || undefined,
    productText: (d.product ?? "").trim(),
    route: [d.departure, d.destination].map((x) => (x ?? "").trim()).filter(Boolean).join("-"), // 문의관리의 표기(인천-가고시마)
    people: peopleOf(d.people) ?? undefined,
    phone: (d.phone ?? "").trim() || undefined,
    message: (d.message ?? "").trim() || undefined,
    externalId: (d.externalId ?? "").trim() || undefined,
    status: "new", memo: "", source: "form",
  };
}
