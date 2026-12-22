import type { FlowQuoteKind, Inquiry, InquiryFlow } from "@/types";
import { getSiteSettings } from "@/lib/cms/service";
import { toConfig } from "@/lib/sgl/catalog";
import { cancelPolicy } from "@/lib/sgl/config";
import { confirmIssued, hasPaid, itineraryDays, paySummary, quoteAltTotals, quoteKindOf, quoteSubtotal, quoteTotal, type AltTotal, type ItineraryDay, type PaySummary } from "./flow";
import { confirmStale, confirmVersionOf } from "./flow-changes";
import { loadFlow } from "./flow-service";
import type { ArrangePassports } from "./passport-labels";
import { getInquiry } from "./service";

/**
 * 문의 진행 문서(견적서 · 수배서 · 확정서 · 일정표)의 내용 — 인쇄 화면과 엑셀이 같은 값을 쓴다(읽기만).
 * - 견적서 · 확정서 · 일정표는 **고객에게 나가는 문서**다. 수배 메모 · 수배서 참고사항 · 담당자 배정 · 이력 · 결제 메모 · 결제 링크는 싣지 않는다.
 * - 수배서(= 예약서 = 컨펌 요청서)는 현지 수배용 **내부 문서**다. 판매요금은 1인 상품가만 싣는다.
 *   수배서에만 일행의 여권번호 · 만료일이 실린다(`passports` — 여기서 읽지 않고, 인쇄 화면 · 엑셀 라우트가 로그인한 세션을 확인한 뒤 `arrangePassports` 로 채운다).
 * - 현지 현금 수취 기록(`localCash`, 예전 `localCare`)은 어느 문서에도 싣지 않는다(여기서 아예 떼어 낸다).
 * - 확정서 · 일정표의 판별 발행 기록(`confirm.history` — 발행자 · 다시 발행한 이유)과 지문도 여기서 떼어 낸다. 문서에는 판 숫자(`confirmVersion`)만 나간다.
 * - 견적서의 취소 안내는 설정에 **취소 수수료 표를 넣었을 때만** 싣는다(표가 없을 때의 기본 문장은 실제 약관과 다를 수 있어 견적서에 싣지 않는다).
 * - 회사 · 연락처 · 계좌는 설정에서만 가져오고, 계좌는 ‘예약 문서에 계좌 표시’를 켰을 때만 싣는다(예약 문서와 같은 규칙).
 */
export interface FlowDocData {
  inquiry: Pick<Inquiry, "id" | "status">;
  flow: Omit<InquiryFlow, "localCare" | "localCash" | "logs">;
  subtotal: number;
  total: number;
  /** 선택안별 총합계(선택안이 없으면 한 줄) */
  alts: AltTotal[];
  /** 발행된 견적서의 종류(확인용 · 결제용). 발행 전이면 null */
  quoteKind: FlowQuoteKind | null;
  /** 입금이 확인된 결제가 있는가 — 없으면 수배서에 ‘결제 확인 전’ 표시가 붙는다 */
  paidOk: boolean;
  /** 견적서에 항공 요금 변동 안내를 싣는가(현지착은 항공이 없어 싣지 않는다) */
  airNotice: boolean;
  /** 견적서의 취소 · 환불 안내(취소 수수료 표를 넣었을 때만) */
  cancelLines: string[];
  pay: PaySummary;
  days: ItineraryDay[];
  /** 확정서 · 일정표가 정식 문서인가(출발 확정 + 발행 기록). 아니면 미리 보기로만 나간다 */
  issued: boolean;
  /** 견적서를 발행한 뒤 총액이 바뀌었는가 */
  quoteStale: boolean;
  /** 확정서 · 일정표의 판(정식 문서일 때만 뜻이 있다 — 2판부터 문서 머리에 적는다) */
  confirmVersion: number;
  /** 확정서 · 일정표를 발행한 뒤 문서에 나가는 내용이 바뀌었는가(화면 안내용 — 문서에는 찍지 않는다) */
  confirmStale: boolean;
  issuer: { brand: string; company: string; ceo: string; bizNo: string; license: string; address: string; tel: string; hours: string };
  bank: { name: string; holder: string; account: string } | null;
  today: string;
  /** 수배서에만: 일행의 여권번호 · 만료일. 부르는 쪽이 채운다(없으면 여권 칸은 빈칸 — 읽지 못했거나 수배서가 아닌 문서) */
  passports?: ArrangePassports;
}
const on = (v: unknown) => v === true || v === 1 || v === "1" || v === "true";

export async function flowDocData(id: string, today: string): Promise<FlowDocData | null> {
  const q = await getInquiry(id);
  if (!q) return null;
  const [{ flow: full }, settings] = await Promise.all([loadFlow(q, today), getSiteSettings()]);
  const cfg = toConfig(settings);
  const flow: FlowDocData["flow"] = { ...full };
  delete (flow as Partial<InquiryFlow>).localCare; delete (flow as Partial<InquiryFlow>).localCash; delete (flow as Partial<InquiryFlow>).logs;
  const c = full.confirm;
  flow.confirm = { ...(c.issuedAt ? { issuedAt: c.issuedAt } : {}), ...(c.issuedBy ? { issuedBy: c.issuedBy } : {}), ...(c.forced ? { forced: true } : {}) };
  const total = quoteTotal(full);
  return {
    inquiry: { id: q.id, status: q.status }, flow, subtotal: quoteSubtotal(full), total, pay: paySummary(full), days: itineraryDays(full),
    alts: quoteAltTotals(full), quoteKind: quoteKindOf(full), paidOk: hasPaid(full), airNotice: full.saleType !== "land", cancelLines: cfg.cancel.tiers.length ? cancelPolicy(cfg) : [],
    issued: confirmIssued(q, full), quoteStale: !!full.quote.issuedAt && full.quote.total !== total, confirmVersion: confirmVersionOf(full), confirmStale: confirmStale(q, full),
    issuer: { brand: cfg.brand, company: cfg.company, ceo: cfg.ceo, bizNo: cfg.bizNo, license: cfg.license, address: cfg.address, tel: cfg.tel, hours: cfg.hours },
    bank: on(settings.doc_bank_enabled) && cfg.bank.account ? cfg.bank : null, today,
  };
}
/** 파일 이름 · 문서 머리의 행사 이름: 행사코드, 없으면 예약자 이름 */
export const docSubject = (d: FlowDocData) => d.flow.code || d.flow.bookerName || "문의";
