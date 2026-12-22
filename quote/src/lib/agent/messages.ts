import type { Inquiry, InquiryFlow } from "@/types";
import { dayText, isIsoDay, paySummary, won } from "@/lib/inquiries/flow";

/**
 * 안내 문구 템플릿(부가정보 › 안내 문구 템플릿)의 자리표를 문의 한 건의 값으로 채운다 — 순수 함수, 화면에서만 쓴다.
 * 채운 글은 담당자가 복사해 직접 보낸다(이 시스템은 보내지 않는다). 값이 없는 자리표와 모르는 자리표({입금계좌} 등)는 **그대로 둔다** — 빈칸으로 지우면 빠진 줄 모르고 보내게 된다.
 */
export interface MessageTpl { id: string; title: string; category: string; body: string }
export const MESSAGE_TOKENS = ["{고객명}", "{상품명}", "{출발일}", "{귀국일}", "{인원}", "{총액}", "{입금액}", "{잔금}", "{요청금액}", "{결제기한}"] as const;
export function fillMessage(body: string, q: Pick<Inquiry, "name">, f: InquiryFlow | null): string {
  const s = f ? paySummary(f) : null;
  const open = f?.payments.filter((p) => p.status === "requested").sort((a, b) => (a.dueDate || "9").localeCompare(b.dueDate || "9"))[0];
  const map: Record<string, string> = {
    "{고객명}": (f?.bookerName || q.name || "").trim(),
    "{상품명}": f?.title.trim() ?? "",
    "{출발일}": f && isIsoDay(f.departDate) ? dayText(f.departDate) : "",
    "{귀국일}": f && isIsoDay(f.returnDate) ? dayText(f.returnDate) : "",
    "{인원}": f && f.people > 0 ? `${f.people}명` : "",
    "{총액}": s && s.total > 0 ? won(s.total) : "",
    "{입금액}": s && s.paid > 0 ? won(s.paid) : "",
    "{잔금}": s && s.total > 0 ? won(s.unpaid) : "",
    "{요청금액}": open ? won(open.amount) : "",
    "{결제기한}": open && isIsoDay(open.dueDate) ? dayText(open.dueDate) : "",
  };
  return Object.entries(map).reduce((t, [k, v]) => (v ? t.replaceAll(k, v) : t), body);
}
/** 채우지 못하고 남은 자리표(복사하기 전에 알려 준다) */
export const leftTokens = (text: string) => [...new Set(text.match(/\{[^{}\n]{1,12}\}/g) ?? [])];
/** 진행 순서의 단계 → 먼저 보여 줄 템플릿 분류 */
export const STEP_CATEGORY: Record<string, string> = { consult: "상담", quote: "상담", quotePay: "예약", payReq: "입금", paid: "입금", arrange: "예약", confirm: "예약", balance: "입금", depart: "출발" };
