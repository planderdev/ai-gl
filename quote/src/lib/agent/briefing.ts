import type { InquiryFlow } from "@/types";
import { todayKst } from "@/lib/crawler/airseoul";
import { listDeposits } from "@/lib/deposits/service";
import { listVouchers } from "@/lib/expenses/service";
import { flowHref, paySummary } from "@/lib/inquiries/flow";
import { listFlows } from "@/lib/inquiries/flow-service";
import { mdLabel, phaseText, viewOf, type InquiryView } from "@/lib/inquiries/parse";
import { listInquiries } from "@/lib/inquiries/service";
import { listSettlements } from "@/lib/settlements/service";
import { todoList, type Todo } from "@/lib/trips/dashboard";
import { listTrips } from "@/lib/trips/service";
import { ACTIVE_URGENCIES, AGENT_DAYS, guideOf, URGENCIES, type AgentTask, type Urgency } from "./guide";

/**
 * 업무 에이전트의 브리핑(서버 전용): 모든 문의의 ‘지금 할 일’을 긴급 · 오늘 · 대기로 모으고, 정산 · 회계의 할 일(첫 화면 ‘오늘의 할 일’과 같은 건수 · 같은 주소)을 붙인다.
 * 읽기만 한다. 한 건의 할 일은 `guide.ts` 의 `guideOf` 가 만든다 — 브리핑의 줄과 문의 진행 화면의 안내가 같은 함수에서 나온다(센 조건 = 열리는 화면의 조건).
 * 현지 현금 수취 · 원가 · 수익은 읽지 않는다. 읽지 못한 자료는 `failed` 에 이름을 적고 그 줄을 뺀다(0건으로 보이지 않게).
 */
export interface BriefItem extends AgentTask {
  inquiryId: string;
  name: string;       // 고객 이름 — 화면에만 쓴다(AI 채팅으로는 `chat-tools.ts` 가 빼고 보낸다)
  summary: string;    // 지역 · 출발일 · 인원(이름 없음)
  stage: string;      // 화면에 보이는 단계
  href: string;       // 문의 진행의 그 탭
}
export interface Briefing { today: string; items: BriefItem[]; counts: Record<Urgency, number>; accounting: Todo[]; failed: string[] }

/** 문의 한 줄 요약(이름 · 연락처 없음): 다카마쓰 · 2월 7일 출발 · 4명 */
export function summaryOf(v: InquiryView, f: InquiryFlow | null): string {
  const depart = f?.departDate || v.confirmDate || v.departIso;
  const people = f?.people || v.confirmPeople || v.peopleCount;
  return [v.destinations.join(" · ") || v.route || v.productText || "지역 미정", depart ? `${mdLabel(depart)} 출발` : v.departText || "출발일 미정", people ? `${people}명` : ""].filter(Boolean).join(" · ");
}
export const taskHref = (id: string, tab: string) => `${flowHref(id)}?tab=${tab}`;

/** 문의 + 진행 기록 + 안내. 브리핑에는 종료하지 않은 문의만 싣는다(`withClosed` 는 AI 채팅의 문의 찾기용) */
export async function loadCases(today: string, withClosed = false) {
  const [inquiries, flows] = await Promise.all([listInquiries(), listFlows()]);
  const byId = new Map(flows.map((f) => [f.id, f]));
  return inquiries.filter((q) => withClosed || q.status !== "closed").map((q) => { const view = viewOf(q, today), flow = byId.get(q.id) ?? null; return { view, flow, guide: guideOf(view, flow, today) }; });
}

/** `activeOnly`: 줄은 긴급 · 오늘 할 일만 싣는다(건수는 전부 — 첫 화면의 카드용. 정리할 문의가 수백 건일 수 있다) */
export async function buildBriefing(today = todayKst(), activeOnly = false): Promise<Briefing> {
  const failed: string[] = [];
  const safe = <T,>(label: string, p: Promise<T>) => p.catch((e) => { console.error(`[agent] ${label}을(를) 읽지 못했습니다`, e instanceof Error ? e.message : e); failed.push(label); return null; });
  const [cases, trips, settlements, vouchers, deposits] = await Promise.all([safe("문의 · 진행 기록", loadCases(today)), safe("예약", listTrips()), safe("정산", listSettlements()), safe("지출결의서", listVouchers()), safe("은행 입금", listDeposits())]);
  const items: BriefItem[] = (cases ?? []).flatMap(({ view, flow, guide }) => guide.tasks.map((t) => ({ ...t, inquiryId: view.id, name: view.name, summary: summaryOf(view, flow), stage: phaseText(view), href: taskHref(view.id, t.tab) })));
  const rank = (u: Urgency) => URGENCIES.indexOf(u);
  items.sort((a, b) => rank(a.urgency) - rank(b.urgency) || a.area.localeCompare(b.area) || a.summary.localeCompare(b.summary, "ko"));
  // 정산 · 회계: 첫 화면 ‘오늘의 할 일’의 줄을 그대로 쓴다(문의 줄은 위에서 건별로 풀었으니 뺀다). 읽지 못한 줄(n = null)과 0건은 뺀다
  const accounting = todoList({ today, trips, inquiries: null, settlements, vouchers, deposits }).filter((t) => t.key !== "inquiries" && !!t.n);
  const count = (u: Urgency) => items.filter((i) => i.urgency === u).length;
  return { today, items: activeOnly ? items.filter((i) => ACTIVE_URGENCIES.includes(i.urgency)) : items, counts: { urgent: count("urgent"), today: count("today"), wait: count("wait"), stale: count("stale") }, accounting, failed };
}

/** 브리핑을 글로(인수인계 · 메신저에 붙여 넣기). `withNames` 가 아니면 고객 이름을 싣지 않는다 */
export function briefingText(b: Briefing, withNames: boolean): string {
  const line = (i: BriefItem) => `- ${withNames && i.name ? `${i.name} · ` : ""}${i.summary} — ${i.title}${i.why ? ` (${i.why})` : ""}`;
  const part = (u: Urgency, label: string) => { const xs = b.items.filter((i) => i.urgency === u); return xs.length ? [`[${label}] ${xs.length}건`, ...xs.map(line), ""] : []; };
  return [`${b.today} 업무 브리핑`, "", ...part("urgent", "긴급"), ...part("today", "오늘 할 일"), ...part("wait", "대기 · 예정"), ...(b.counts.stale ? [`[정리할 문의] ${b.counts.stale}건 — 출발일이 지났거나 ${AGENT_DAYS.staleAfter}일 넘게 멈춘 문의(종료하거나 다시 연락)`, ""] : []), ...(b.accounting.length ? ["[정산 · 회계]", ...b.accounting.map((t) => `- ${t.label} ${t.n}${t.unit}`)] : [])].join("\n").trim();
}
/** 결제 요약 한 줄(AI 채팅 · 화면 공용) */
export const payLine = (f: InquiryFlow) => { const s = paySummary(f); return { total: s.total, requested: s.requested, paid: s.paid, waiting: s.waiting, remain: s.remain, unpaid: s.unpaid }; };
