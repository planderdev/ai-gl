import type { Inquiry, InquiryFlow } from "@/types";
import { getSiteSettings } from "@/lib/cms/service";
import { toConfig } from "@/lib/sgl/catalog";
import { confirmIssued, itineraryDays, paySummary, quoteSubtotal, quoteTotal, type ItineraryDay, type PaySummary } from "./flow";
import { loadFlow } from "./flow-service";
import { getInquiry } from "./service";

/**
 * 문의 진행 문서(견적서 · 수배서 · 확정서 · 일정표)의 내용 — 인쇄 화면과 엑셀이 같은 값을 쓴다(읽기만).
 * - 견적서 · 확정서 · 일정표는 **고객에게 나가는 문서**다. 수배 메모 · 수배서 참고사항 · 담당자 배정 · 이력 · 결제 메모 · 결제 링크는 싣지 않는다.
 * - 수배서(= 예약서 = 컨펌 요청서)는 현지 수배용 **내부 문서**다. 판매요금은 1인 상품가만 싣는다.
 * - 현지 케어비 기록(`localCare`)은 어느 문서에도 싣지 않는다(여기서 아예 떼어 낸다).
 * - 회사 · 연락처 · 계좌는 설정에서만 가져오고, 계좌는 ‘예약 문서에 계좌 표시’를 켰을 때만 싣는다(예약 문서와 같은 규칙).
 */
export interface FlowDocData {
  inquiry: Pick<Inquiry, "id" | "status">;
  flow: Omit<InquiryFlow, "localCare" | "logs">;
  subtotal: number;
  total: number;
  pay: PaySummary;
  days: ItineraryDay[];
  /** 확정서 · 일정표가 정식 문서인가(출발 확정 + 발행 기록). 아니면 미리 보기로만 나간다 */
  issued: boolean;
  /** 견적서를 발행한 뒤 총액이 바뀌었는가 */
  quoteStale: boolean;
  issuer: { brand: string; company: string; ceo: string; bizNo: string; license: string; address: string; tel: string; hours: string };
  bank: { name: string; holder: string; account: string } | null;
  today: string;
}
const on = (v: unknown) => v === true || v === 1 || v === "1" || v === "true";

export async function flowDocData(id: string, today: string): Promise<FlowDocData | null> {
  const q = await getInquiry(id);
  if (!q) return null;
  const [{ flow: full }, settings] = await Promise.all([loadFlow(q, today), getSiteSettings()]);
  const cfg = toConfig(settings);
  const flow: FlowDocData["flow"] = { ...full };
  delete (flow as Partial<InquiryFlow>).localCare; delete (flow as Partial<InquiryFlow>).logs;
  const total = quoteTotal(full);
  return {
    inquiry: { id: q.id, status: q.status }, flow, subtotal: quoteSubtotal(full), total, pay: paySummary(full), days: itineraryDays(full),
    issued: confirmIssued(q, full), quoteStale: !!full.quote.issuedAt && full.quote.total !== total,
    issuer: { brand: cfg.brand, company: cfg.company, ceo: cfg.ceo, bizNo: cfg.bizNo, license: cfg.license, address: cfg.address, tel: cfg.tel, hours: cfg.hours },
    bank: on(settings.doc_bank_enabled) && cfg.bank.account ? cfg.bank : null, today,
  };
}
/** 파일 이름 · 문서 머리의 행사 이름: 행사코드, 없으면 예약자 이름 */
export const docSubject = (d: FlowDocData) => d.flow.code || d.flow.bookerName || "문의";
