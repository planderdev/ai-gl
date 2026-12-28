import type { InquiryFlow } from "@/types";
import { confirmStale } from "@/lib/inquiries/flow-changes";
import { ARRANGE_ITEM_LABEL, altsOf, arrangeDone, arrangeLeft, confirmIssued, dayShort, hasPaid, isIsoDay, itineraryDays, nightsOf, paySummary, quoteKindOf, won, type ArrangeKey } from "@/lib/inquiries/flow";
import type { InquiryView } from "@/lib/inquiries/parse";

/**
 * 업무 에이전트의 뼈대 — 문의 한 건의 **다음 할 일 · 진행 순서 · 문서 검수**를 만드는 순수 함수(화면 · 서버 · AI 채팅이 함께 쓴다).
 * 저장소를 읽지 않고, 단계 조건 · 금액은 `flow.ts` 의 함수만 쓴다(여기서 다시 계산하지 않는다).
 * 할 일 문구에는 **고객 이름 · 연락처 · 문의 내용을 싣지 않는다** — 날짜 · 금액 · 항목 이름만 적는다(브리핑 · AI 채팅으로 그대로 나간다).
 * 날짜 기준(며칠 지나면 긴급인가)은 `AGENT_DAYS` 한 곳에 둔다 — 회사 기준을 받으면 여기만 고친다.
 */
/** 긴급 · 오늘 · 대기는 챙길 일이고, `stale`(정리할 문의)은 출발일이 지났거나 오래 멈춘 문의다 — 오늘 할 일에 섞이지 않게 따로 묶는다 */
export type Urgency = "urgent" | "today" | "wait" | "stale";
export const URGENCIES: Urgency[] = ["urgent", "today", "wait", "stale"];
/** 브리핑이 펼쳐 보이는 묶음(나머지는 접어 둔다) */
export const ACTIVE_URGENCIES: Urgency[] = ["urgent", "today"];
export const URGENCY_LABEL: Record<Urgency, string> = { urgent: "긴급", today: "오늘 할 일", wait: "대기 · 예정", stale: "정리할 문의" };
export const URGENCY_CHIP: Record<Urgency, string> = { urgent: "admin-chip admin-chip--danger", today: "admin-chip admin-chip--strong", wait: "admin-chip admin-chip--gray", stale: "admin-chip admin-chip--warning" };
export type AgentArea = "consult" | "quote" | "pay" | "arrange" | "confirm" | "depart" | "settle";
export const AREA_LABEL: Record<AgentArea, string> = { consult: "상담", quote: "견적", pay: "결제", arrange: "수배", confirm: "확정서", depart: "출발", settle: "정산" };
export const AREA_ICON: Record<AgentArea, string> = { consult: "ri-customer-service-2-line", quote: "ri-file-text-line", pay: "ri-bank-card-line", arrange: "ri-send-plane-line", confirm: "ri-file-list-3-line", depart: "ri-flight-takeoff-line", settle: "ri-calculator-line" };
/** 문의 진행 화면의 탭(주소의 `?tab=` 로 바로 연다) */
export const FLOW_TABS = ["quote", "trip", "pay", "arrange", "confirm", "log"] as const;
export type FlowTab = (typeof FLOW_TABS)[number];
export const isFlowTab = (v: unknown): v is FlowTab => FLOW_TABS.includes(v as FlowTab);

/** 날짜 기준(일). 구현하면서 정한 값이다 — 회사 기준이 정해지면 여기만 고친다 */
export const AGENT_DAYS = {
  newStale: 2,        // 신규 문의가 이만큼 지나도록 상담 전이면 긴급
  quoteStartBy: 14,   // 접수한 지 이만큼 지나도록 견적을 시작하지 않은 문의는 오늘 할 일에서 대기로 내린다
  staleAfter: 30,     // 이만큼 변동이 없는(진행 기록이 없으면 접수한 지 이만큼 지난) 문의는 ‘정리할 문의’로 묶는다
  quoteWait: 3,       // 견적서를 보낸 지 이만큼 지나면 회신 확인
  holdRecheck: 7,     // 보류한 문의를 다시 연락할 때
  payDueSoon: 2,      // 결제 기한이 이만큼 남으면 오늘 할 일
  payNoDue: 3,        // 기한 없이 요청한 결제가 이만큼 지나면 확인
  arrangeUrgent: 14,  // 출발이 이만큼 남았는데 수배가 안 끝났으면 긴급
  balanceAsk: 14,     // 잔금을 요청할 때(출발 며칠 전)
  balanceUrgent: 7,   // 잔금이 이때까지 안 들어오면 긴급
  namesBy: 21,        // 일행 명단을 받을 때(출발 며칠 전)
  departNotice: 3,    // 출발 전 안내를 보낼 때
  docCheck: 7,        // 확정서 빠진 곳을 챙길 때
  afterTrip: 14,      // 귀국 뒤 정산을 챙기는 기간
} as const;

export interface AgentTask {
  key: string;          // 규칙 이름(한 문의 안에서 겹치지 않는다)
  urgency: Urgency;
  area: AgentArea;
  title: string;        // 할 일 한 줄
  why: string;          // 근거(날짜 · 금액)
  tab: FlowTab;         // 문의 진행에서 열 탭
}
export type StepState = "done" | "now" | "todo";
export interface GuideStep { key: string; label: string; state: StepState; tab: FlowTab }
export type CheckDoc = "quote" | "booking" | "confirm";
export const CHECK_DOC_LABEL: Record<CheckDoc, string> = { quote: "견적서", booking: "수배서", confirm: "확정서 · 일정표" };
export interface GuideCheck { doc: CheckDoc; ok: boolean; label: string; tab: FlowTab }
export interface Guide { steps: GuideStep[]; tasks: AgentTask[]; checks: GuideCheck[]; depart: string; dday: number | null }

const dayNo = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000);
/** a → b 까지 며칠(b 가 뒤면 양수). 날짜가 아니면 null */
export const daysBetween = (a: string, b: string): number | null => (isIsoDay(a.slice(0, 10)) && isIsoDay(b.slice(0, 10)) ? dayNo(b) - dayNo(a) : null);
const kstDay = (iso?: string) => (iso ? new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10) : "");
const names = (keys: ArrangeKey[]) => keys.map((k) => ARRANGE_ITEM_LABEL[k]).join(" · ");
const dLabel = (d: number) => (d === 0 ? "오늘 출발" : d > 0 ? `출발 ${d}일 전` : `출발 ${-d}일 지남`);

/** 일행 명단이 얼마나 찼는가 */
export function travelerGaps(f: Pick<InquiryFlow, "travelers" | "people">) {
  const listed = f.travelers.filter((t) => t.nameKo.trim() || t.surname.trim() || t.given.trim());
  return { need: f.people, have: listed.length, noEnglish: listed.filter((t) => !(t.surname.trim() && t.given.trim())).length, noGender: listed.filter((t) => !t.gender).length };
}

/** 문서를 내보내기 전에 볼 것(검수). 진행 기록이 없으면 빈 목록 */
export function checksOf(f: InquiryFlow | null): GuideCheck[] {
  if (!f) return [];
  const air = f.saleType === "air", nights = nightsOf(f), s = paySummary(f), g = travelerGaps(f);
  const flight = (label: "out" | "in") => { const x = f.flights.find((v) => v.label === label); return !!x && !!x.flightNo.trim() && !!x.dep.trim(); };
  const stayNights = f.stays.reduce((a, x) => a + (x.nights || 0), 0);
  const days = itineraryDays(f);
  const out: GuideCheck[] = [
    { doc: "quote", ok: !!f.title.trim(), label: "상품명", tab: "quote" },
    { doc: "quote", ok: !!f.saleType, label: "판매 유형(항공 포함 · 현지착)", tab: "quote" },
    { doc: "quote", ok: isIsoDay(f.departDate) && isIsoDay(f.returnDate) && f.returnDate >= f.departDate, label: "출발일 · 귀국일", tab: "quote" },
    { doc: "quote", ok: f.people > 0, label: "인원", tab: "quote" },
    { doc: "quote", ok: !!f.bookerName.trim(), label: "예약자명", tab: "quote" },
    { doc: "quote", ok: f.priceLines.length > 0 && s.total > 0, label: "판매요금 · 총액", tab: "quote" },
    { doc: "quote", ok: f.includes.length > 0 && f.excludes.length > 0, label: "포함 · 불포함 사항", tab: "quote" },
    ...(air ? [{ doc: "quote" as const, ok: flight("out") && flight("in"), label: "항공편(편명 · 출발 시각)", tab: "trip" as const }] : []),
    { doc: "booking", ok: f.people > 0 && g.have >= f.people, label: `일행 명단 ${g.have}/${f.people || "?"}명`, tab: "arrange" },
    { doc: "booking", ok: g.have > 0 && g.noEnglish === 0, label: g.noEnglish ? `영문명 빠진 일행 ${g.noEnglish}명` : "일행 영문명", tab: "arrange" },
    { doc: "booking", ok: g.have > 0 && g.noGender === 0, label: g.noGender ? `성별 빠진 일행 ${g.noGender}명` : "일행 성별", tab: "arrange" },
    ...(f.arrange.hotel !== "na" ? [{ doc: "booking" as const, ok: f.stays.length > 0 && f.stays.every((x) => x.hotel.trim() && isIsoDay(x.checkIn) && x.nights > 0) && (!nights || stayNights === nights), label: nights && f.stays.length && stayNights !== nights ? `숙박 ${stayNights}박 ≠ 일정 ${nights}박` : "숙박(호텔 · 체크인 · 박수)", tab: "trip" as const }] : []),
    ...(f.arrange.golf !== "na" ? [{ doc: "booking" as const, ok: f.rounds.length > 0 && f.rounds.every((x) => x.course.trim() && isIsoDay(x.date)), label: "라운딩(골프장 · 날짜)", tab: "trip" as const }] : []),
    { doc: "booking", ok: !!f.manager.trim(), label: "담당(연락처)", tab: "quote" },
    ...(f.arrange.golf !== "na" && f.rounds.length ? [{ doc: "confirm" as const, ok: f.rounds.every((x) => x.teeOff.trim()), label: "티업 시각", tab: "trip" as const }] : []),
    ...(f.arrange.hotel !== "na" && f.stays.length ? [{ doc: "confirm" as const, ok: f.stays.every((x) => x.reservationNo.trim()), label: "호텔 예약번호", tab: "trip" as const }] : []),
    { doc: "confirm", ok: !nights || days.length === nights + 1, label: nights && days.length !== nights + 1 ? `일정표 ${days.length}일 ≠ 여행 ${nights + 1}일` : "일정표 날 수", tab: "confirm" },
    { doc: "confirm", ok: days.length > 0 && days.every((d) => d.lines.length > 0), label: "일정표에 빈 날 없음", tab: "confirm" },
  ];
  return out;
}

/**
 * 문의 한 건의 안내: 진행 순서(어디까지 했나) · 지금 할 일 · 검수.
 * 종료한 문의는 할 일이 없다. 출발 확정된 문의는 출발일 · 귀국일에 따라 잔금 · 명단 · 출발 안내 · 정산을 챙긴다.
 */
export function guideOf(v: InquiryView, f: InquiryFlow | null, today: string): Guide {
  const depart = (f && isIsoDay(f.departDate) ? f.departDate : "") || v.confirmDate || v.departIso;
  const dday = depart ? daysBetween(today, depart) : null;
  const kind = f ? quoteKindOf(f) : null, s = f ? paySummary(f) : null;
  const paid = !!f && hasPaid(f), arranged = !!f && arrangeDone(f), confirmed = v.status === "confirmed";
  const checks = checksOf(f);
  const tasks: AgentTask[] = [];
  const add = (key: string, urgency: Urgency, area: AgentArea, title: string, why: string, tab: FlowTab) => tasks.push({ key, urgency, area, title, why, tab });
  const within = (n: number) => dday != null && dday <= n;

  /** 결제 대기 중인 요청을 기한으로 챙긴다(예약금 · 잔금 공용) */
  const waitingPay = (what: string) => {
    if (!f) return;
    const open = f.payments.filter((p) => p.status === "requested");
    if (!open.length) return;
    const dues = open.map((p) => p.dueDate).filter(isIsoDay).sort();
    const sum = (list: typeof open) => list.reduce((a, p) => a + p.amount, 0);
    const left = dues.length ? daysBetween(today, dues[0]) : null;
    // 금액은 그 기한에 걸린 요청만 적는다(요청이 여럿이면 합계를 따로 덧붙인다 — 기한 지난 금액과 요청 중 합계가 섞이지 않게)
    const dueSum = (limit: number) => sum(open.filter((p) => isIsoDay(p.dueDate) && (daysBetween(today, p.dueDate) ?? 0) <= limit));
    const total = sum(open), withTotal = (n: number) => `${won(n)}${n !== total ? ` · 요청 중 합계 ${won(total)}` : ""}`;
    const amount = won(total);
    const asked = daysBetween(kstDay(open.map((p) => p.requestedAt).sort()[0]), today) ?? 0;
    if (left != null && left < 0) add("pay-overdue", "urgent", "pay", `${what} 결제 기한이 지났습니다 — 입금 확인 또는 다시 안내`, `기한 ${dayShort(dues[0])} · ${withTotal(dueSum(-1))}`, "pay");
    else if (left != null && left <= AGENT_DAYS.payDueSoon) add("pay-due", "today", "pay", `${what} 입금 확인하기`, `기한 ${dayShort(dues[0])}${left === 0 ? "(오늘)" : ""} · ${withTotal(dueSum(AGENT_DAYS.payDueSoon))}`, "pay");
    else if (left == null && asked >= AGENT_DAYS.payNoDue) add("pay-check", "today", "pay", `${what} 입금 확인하기`, `요청한 지 ${asked}일 · 기한 없음 · ${amount}`, "pay");
    else add("pay-wait", "wait", "pay", `${what} 입금 기다리는 중`, `${left != null ? `기한 ${dayShort(dues[0])}` : "기한 없음"} · ${amount}`, "pay");
  };
  const arrangeTasks = (soonIsUrgent: boolean) => {
    if (!f) return;
    const none = arrangeLeft(f).filter((k) => f.arrange[k] === "none"), asked = arrangeLeft(f).filter((k) => f.arrange[k] === "requested");
    const near = within(AGENT_DAYS.arrangeUrgent);
    if (none.length) add("arrange-ask", near && soonIsUrgent ? "urgent" : "today", "arrange", `수배 요청하기: ${names(none)}`, dday != null ? dLabel(dday) : "입금 확인됨", "arrange");
    if (asked.length) add("arrange-wait", near ? (soonIsUrgent && dday != null && dday <= 7 ? "urgent" : "today") : "wait", "arrange", `수배 확정 ${near ? "확인하기" : "기다리는 중"}: ${names(asked)}`, dday != null ? dLabel(dday) : "수배 요청함", "arrange");
  };

  const open = v.status === "new" || v.status === "in_progress" || v.status === "quoted";
  // 마지막 변동: 진행 기록이 있으면 그 기록을 저장한 날, 없으면 문의를 고친 날(만든 날과 같으면 — 엑셀에서 옮긴 그대로면 — 접수일)
  const made = kstDay(v.createdAt), edited = kstDay(v.updatedAt);
  const touchDay = f ? kstDay(f.updatedAt) : edited && made && edited > made ? edited : v.receivedDate || made;
  const idle = touchDay ? daysBetween(touchDay, today) : null;
  const sinceReceived = v.receivedDate ? daysBetween(v.receivedDate, today) : null;
  if (open && depart && depart < today) {
    add("depart-passed", "stale", "consult", "출발일이 지난 문의 — 종료하거나 출발일을 고치기", `출발일 ${dayShort(depart)}`, "quote");
  } else if (open && !paid && idle != null && idle > AGENT_DAYS.staleAfter) {
    add("idle", "stale", "consult", "오래 멈춘 문의 — 다시 연락하거나 종료로 정리하기", f ? `마지막 저장 ${idle}일 전` : `접수 ${idle}일째 · 견적 · 결제 기록 없음`, "quote");
  } else if (v.status === "new") {
    const age = sinceReceived;
    add("first-contact", age != null && age >= AGENT_DAYS.newStale ? "urgent" : "today", "consult", "첫 상담하기", age == null ? "접수일 없음" : age === 0 ? "오늘 접수" : `접수 ${age}일째`, "quote");
  } else if (v.status === "in_progress") {
    const held = daysBetween(kstDay(v.updatedAt), today) ?? 0;
    // 견적을 시작했거나(‘견적 중’ · 견적 내용을 적기 시작함) 접수한 지 얼마 안 된 문의만 오늘 할 일로 올린다. 그 밖(예전 문의를 옮겨 온 경우 등)은 대기로 둔다.
    // 진행 기록이 있다는 것만으로는 시작으로 치지 않는다(목록에서 단계만 바꿔도 기록이 생긴다)
    const started = v.consult === "quoting" || (!!f && (f.priceLines.length > 0 || !!f.title.trim()));
    const fresh = sinceReceived != null && sinceReceived <= AGENT_DAYS.quoteStartBy;
    const gaps = checks.filter((c) => c.doc === "quote" && !c.ok).length;
    if (v.consult === "hold") add("hold", held >= AGENT_DAYS.holdRecheck ? "today" : "wait", "consult", held >= AGENT_DAYS.holdRecheck ? "보류한 문의 다시 연락하기" : "보류 중", `마지막 수정 ${held}일 전`, "quote");
    else if (!kind && (started || fresh)) add("quote-make", "today", "quote", "견적서(확인용) 만들어 보내기", gaps ? `견적서에 빠진 곳 ${gaps}개` : f ? "내용은 채워졌습니다 — 발행하면 됩니다" : "여행상품을 불러와 시작하세요", "quote");
    else if (!kind) add("quote-pending", "wait", "quote", "견적 시작 전 — 견적서를 만들거나 보류 · 종료로 정리하기", sinceReceived != null ? `접수 ${sinceReceived}일째 · 견적 기록 없음` : "견적 기록 없음", "quote");
    else add("quote-sent", "today", "quote", "견적서를 보냈으면 ‘견적서 송부’ 단계로 넘기기", `견적서(${kind === "pay" ? "결제용" : "확인용"}) 발행됨`, "quote");
  } else if (v.status === "quoted") {
    if (!f || !kind) add("quote-missing", "today", "quote", "견적서 발행 기록이 없습니다 — 견적서 발행하기", "단계만 ‘견적서 송부’입니다", "quote");
    else if (kind === "check") {
      const sent = daysBetween(kstDay(f.quote.issuedAt), today) ?? 0, alts = altsOf(f).length;
      add("quote-reply", sent >= AGENT_DAYS.quoteWait ? "today" : "wait", "quote", sent >= AGENT_DAYS.quoteWait ? "견적 회신 확인하기 → 결제용 견적서 발행" : "고객 회신 기다리는 중(확인용 견적서)", `보낸 지 ${sent}일${alts > 1 ? ` · 선택안 ${alts}개` : ""}`, "quote");
    } else if (s && s.requested === 0) add("pay-request", "today", "pay", "결제 요청하기(예약금 또는 전액)", `결제용 견적 ${won(s.total)}`, "pay");
    else {
      waitingPay(paid ? "잔금" : "예약금");
      if (paid) {
        arrangeTasks(true);
        if (arranged) add("confirm-issue", "today", "confirm", "확정서로 변환하기(출발 확정)", "입금 확인 · 수배 확정 완료", "confirm");
        else if (!arrangeLeft(f).length) add("arrange-none", "today", "arrange", "수배 체크에 확정된 항목이 없습니다 — 수배 체크 확인하기", "모두 ‘해당 없음’입니다", "arrange");
      }
    }
  } else if (confirmed && f && v.phase === "confirmed") {
    if (confirmStale(v, f)) add("confirm-stale", "today", "confirm", "확정서 · 일정표가 발행 뒤 바뀌었습니다 — 다시 발행하기", "고객이 가진 문서와 내용이 다릅니다", "confirm");
    if (!arranged) arrangeTasks(true);
    if (s && s.unpaid > 0) {
      if (s.waiting > 0) waitingPay("잔금");
      if (s.remain > 0) add("balance-ask", within(AGENT_DAYS.balanceUrgent) ? "urgent" : within(AGENT_DAYS.balanceAsk) ? "today" : "wait", "pay", within(AGENT_DAYS.balanceAsk) ? "잔금 요청하기" : "잔금 요청 예정", `남은 금액 ${won(s.remain)}${dday != null ? ` · ${dLabel(dday)}` : ""}`, "pay");
    }
    const g = travelerGaps(f);
    if (g.have < g.need || g.noEnglish) add("names", within(7) ? "urgent" : within(AGENT_DAYS.namesBy) ? "today" : "wait", "arrange", "일행 명단(영문명) 받기", `${g.have}/${g.need || "?"}명${g.noEnglish ? ` · 영문명 ${g.noEnglish}명 빠짐` : ""}`, "arrange");
    const gaps = checks.filter((c) => c.doc === "confirm" && !c.ok);
    if (gaps.length && within(AGENT_DAYS.docCheck)) add("confirm-gaps", "today", "confirm", `확정서 · 일정표 빠진 곳 ${gaps.length}개 채우기`, gaps.map((c) => c.label).join(" · "), gaps[0].tab);
    if (dday != null && dday >= 0 && dday <= AGENT_DAYS.departNotice) add("depart-notice", "today", "depart", dday === 0 ? "오늘 출발 — 미팅 · 현지 연락처 확인" : "출발 전 안내 보내기", dLabel(dday), "confirm");
  } else if (confirmed && !f && v.phase === "confirmed") {
    if (dday != null && dday >= 0 && dday <= AGENT_DAYS.departNotice) add("depart-notice", "today", "depart", dday === 0 ? "오늘 출발 — 미팅 · 현지 연락처 확인" : "출발 전 안내 보내기", `${dLabel(dday)} · 진행 기록 없는 확정 문의`, "quote");
  } else if (v.phase === "traveling") {
    if (s && s.unpaid > 0) add("unpaid-traveling", "urgent", "pay", "여행 중인데 미수가 남았습니다", `받지 못한 금액 ${won(s.unpaid)}`, "pay");
    else add("traveling", "wait", "depart", "여행 중", v.tripEnd ? `귀국 ${dayShort(v.tripEnd)}` : "", "confirm");
  } else if (v.phase === "closed" && v.won && f) {
    const after = v.tripEnd ? daysBetween(v.tripEnd, today) : null;
    if (after != null && after <= AGENT_DAYS.afterTrip) {
      if (s && s.unpaid > 0) add("unpaid-after", "urgent", "settle", "귀국했는데 미수가 남았습니다", `받지 못한 금액 ${won(s.unpaid)}`, "pay");
      else add("after-trip", "wait", "settle", "귀국 — 정산(지급 항목 · 입금) 마무리", `귀국 ${after}일 지남`, "pay");
    }
  }

  const done = {
    consult: v.status !== "new", quote: !!kind, quotePay: kind === "pay", payReq: !!s && s.requested > 0, paid, arrange: arranged,
    confirm: !!f && confirmIssued(v, f), balance: !!s && s.total > 0 && s.unpaid === 0, depart: v.phase === "traveling" || (v.phase === "closed" && v.won),
  };
  const order: [keyof typeof done, string, FlowTab][] = [["consult", "상담", "quote"], ["quote", "견적서(확인용)", "quote"], ["quotePay", "견적서(결제용)", "quote"], ["payReq", "결제 요청", "pay"], ["paid", "입금 확인", "pay"], ["arrange", "수배", "arrange"], ["confirm", "확정서 · 일정표", "confirm"], ["balance", "잔금", "pay"], ["depart", "출발", "confirm"]];
  // 아직 안 된 첫 단계가 ‘지금’이다. 수배 · 잔금은 뒤 단계(확정 · 출발)가 먼저 끝나도 남을 수 있다 — 그때도 ‘지금’으로 보인다
  const firstOpen = v.status === "closed" ? -1 : order.findIndex(([k]) => !done[k]);
  const steps: GuideStep[] = order.map(([k, label, tab], i) => ({ key: k, label, tab, state: done[k] ? "done" : i === firstOpen ? "now" : "todo" }));
  const rank: Record<Urgency, number> = { urgent: 0, today: 1, wait: 2, stale: 3 };
  return { steps, tasks: tasks.sort((a, b) => rank[a.urgency] - rank[b.urgency]), checks, depart, dday };
}
