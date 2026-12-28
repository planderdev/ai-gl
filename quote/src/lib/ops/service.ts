import { loadCases, summaryOf, taskHref } from "@/lib/agent/briefing";
import { todayKst } from "@/lib/crawler/airseoul";
import { flowHref } from "@/lib/inquiries/flow";
import { mdLabel, phaseText } from "@/lib/inquiries/parse";
import { shiftDays } from "@/lib/period";
import { productGroups, products } from "@/lib/products/service";
import { stageOf, STAGE_LABEL, type SettlementStage } from "@/lib/settlements/calc";
import { listSettlements } from "@/lib/settlements/service";
import { ledgerHref } from "@/lib/trips/labels";
import { listTrips, TRIP_STATUS_LABEL, type Trip } from "@/lib/trips/service";
import { byUrgency, DEAL_STAGES, inquiryStage, isNow, tripStage, tripTask, type DealStage, type OpsFlow, type OpsItem } from "./flow";

/**
 * 운영 흐름(서버 전용): 문의 · 진행 기록 · 예약 · 정산 · 여행상품을 **읽기만** 해서 거래마다 지금 있는 단계에 놓는다.
 * 자리와 할 일은 `flow.ts`(순수 함수)와 업무 에이전트의 `guideOf` 가 정한다 — 여기서는 모으기만 한다.
 * 읽지 못한 자료는 `failed` 에 이름을 적고 그 부분을 비운다(0건으로 보이지 않게 화면이 알린다).
 * 현지 현금 수취 · 원가 · 수익 · 여권 정보는 읽지 않는다. 로그에는 이름 · 연락처를 적지 않는다.
 */
const ENDING_DAYS = 30; // 출발 기간이 이만큼 안에 끝나는 여행상품을 ‘곧 끝남’으로 올린다(구현하면서 정한 값)

const tripSummary = (t: Trip) => [t.region || t.productName || "상품 미정", t.departDate ? `${mdLabel(t.departDate)} 출발` : "출발일 미정", t.people ? `${t.people}명` : ""].filter(Boolean).join(" · ");

export async function buildOpsFlow(today = todayKst()): Promise<OpsFlow> {
  const failed: string[] = [];
  const safe = <T,>(label: string, p: Promise<T>) => p.catch((e) => { console.error(`[ops] ${label}을(를) 읽지 못했습니다`, e instanceof Error ? e.message : e); failed.push(label); return null; });
  const [cases, trips, settlements, sheets, groups] = await Promise.all([
    safe("문의 · 진행 기록", loadCases(today)), safe("예약", listTrips()), safe("정산", listSettlements()), safe("여행상품", products().list()), safe("상품군", productGroups().list()),
  ]);
  const stageById = new Map<string, SettlementStage>((settlements ?? []).map((s) => [s.id, stageOf(s)]));
  const settlementOf = (t: Trip): SettlementStage | null => (t.settlementId ? stageById.get(t.settlementId) ?? null : null);
  const tripByInquiry = new Map((trips ?? []).filter((t) => t.inquiryId).map((t) => [t.inquiryId!, t]));
  const buckets = Object.fromEntries(DEAL_STAGES.map((s) => [s, [] as OpsItem[]])) as Record<DealStage, OpsItem[]>;
  let staleInquiries = 0, staleBookings = 0;
  const handled = new Set<string>(); // 문의로 본 거래 — 그 문의의 예약을 한 번 더 세지 않는다

  for (const { view, flow, guide } of cases ?? []) {
    handled.add(view.id);
    const trip = tripByInquiry.get(view.id);
    const linked = trip ? settlementOf(trip) : undefined;
    const stage = inquiryStage(view, guide, linked);
    if (!stage) continue;
    if (stage === "stale") { staleInquiries++; continue; }
    const task = guide.tasks[0], next = guide.steps.find((s) => s.state !== "done");
    // 다녀온 확정 문의는 화면의 단계가 ‘종료’로 읽힌다 — 정산이 남은 거래라 여기서는 ‘귀국’으로 적는다
    const chips = [view.won && view.phase === "closed" ? "귀국" : phaseText(view), ...(trip ? [`예약 ${trip.code}`] : [])];
    const base = { key: `iq:${view.id}`, source: "inquiry" as const, name: view.name, summary: summaryOf(view, flow), depart: guide.depart };
    if (stage === "settle") {
      // 미수처럼 급한 일이 문의 쪽에 있으면 그 일을, 아니면 예약의 정산 상태로 할 일을 정한다
      if (task && task.urgency === "urgent") buckets.settle.push({ ...base, action: task.title, why: task.why, urgency: task.urgency, href: taskHref(view.id, task.tab), chips });
      else if (trip) { const t = tripTask(trip, linked ?? null, today); buckets.settle.push({ ...base, ...t, href: `${ledgerHref(trip.key)}#settlement`, chips: [...chips, linked ? STAGE_LABEL[linked] : "정산 없음"] }); }
      else buckets.settle.push({ ...base, action: task?.title ?? "여행 중", why: task?.why ?? "", urgency: task?.urgency ?? "wait", href: flowHref(view.id), chips });
      continue;
    }
    buckets[stage].push({ ...base, action: task?.title ?? (next ? `다음: ${next.label}` : "진행 중"), why: task?.why ?? "", urgency: task?.urgency ?? "wait", href: taskHref(view.id, task?.tab ?? next?.tab ?? "quote"), chips });
  }

  for (const t of trips ?? []) {
    if (t.inquiryId && handled.has(t.inquiryId)) continue;
    const st = settlementOf(t), stage = tripStage(t, st, today);
    if (!stage) continue;
    if (stage === "stale") { staleBookings++; continue; }
    buckets[stage].push({
      key: `bk:${t.key}`, source: "booking", name: t.customerName, summary: tripSummary(t), ...tripTask(t, st, today), depart: t.departDate,
      // 결제대기는 결제 상태를 바꾸는 예약 수정으로, 그 밖에는 예약 한 건의 화면(예약 정보 + 정산)으로 보낸다
      href: stage === "pay" ? t.href : stage === "settle" ? `${t.ledgerHref}#settlement` : t.ledgerHref,
      chips: [`${t.bookingId ? "예약" : "행사"} ${t.code}`, TRIP_STATUS_LABEL[t.status], t.channel, ...(stage === "settle" ? [st ? STAGE_LABEL[st] : "정산 없음"] : [])].filter(Boolean),
    });
  }

  const soon = shiftDays(today, ENDING_DAYS);
  return {
    today, failed, staleInquiries, staleBookings,
    product: sheets ? {
      sheets: sheets.length, groups: groups?.length ?? 0, selling: sheets.filter((p) => p.dateTo >= today).length, ended: sheets.filter((p) => p.dateTo < today).length,
      ending: sheets.filter((p) => p.dateTo >= today && p.dateTo <= soon).sort((a, b) => a.dateTo.localeCompare(b.dateTo)).map((p) => ({ id: p.id, name: p.name, region: p.region, dateTo: p.dateTo })),
    } : null,
    stages: DEAL_STAGES.map((stage) => { const items = buckets[stage].sort(byUrgency); return { stage, count: items.length, now: items.filter((i) => isNow(i.urgency)).length, items }; }),
  };
}
