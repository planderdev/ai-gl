import type { Metadata } from "next";
import Link from "next/link";
import AgentBriefing from "@/components/AgentBriefing";
import AgentChat from "@/components/AgentChat";
import PageHead from "@/components/PageHead";
import { briefingText, buildBriefing } from "@/lib/agent/briefing";
import { cleanupState } from "@/lib/agent/cleanup";
import { agentStatus } from "@/lib/agent/llm";
import { todayKst } from "@/lib/crawler/airseoul";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "업무 에이전트" };

/**
 * 업무 에이전트: 오늘의 브리핑(문의마다 지금 할 일 — 긴급 · 오늘 · 대기)과 AI 채팅(말로 묻고 시키기).
 * 브리핑은 열쇠 없이 늘 동작한다(규칙으로 계산 — `agent/guide.ts`). AI 채팅은 설정 › 에이전트 설정의 스위치와 환경 변수의 열쇠가 있어야 열린다.
 * 바꾸는 일은 에이전트가 제안하고 담당자가 승인 카드를 눌러야 실행된다.
 */
export default async function AgentPage() {
  const today = todayKst();
  const [briefing, status] = await Promise.all([buildBriefing(today), agentStatus()]);
  // 브리핑을 읽은 뒤에 읽는다(같은 문의 · 진행 기록을 방금 읽은 것으로 다시 쓴다). 읽지 못해도 브리핑은 뜬다 — 그때는 한꺼번에 종료 칸만 빠진다
  const cleanup = await cleanupState(today).catch((e) => { console.error("[agent] 정리할 문의를 읽지 못했습니다", e instanceof Error ? e.message : e); return undefined; });
  return (
    <>
      <PageHead
        crumb="업무 에이전트"
        title="업무 에이전트"
        desc={<>문의 → 견적 → 결제 → 수배 → 확정서 → 출발 → 정산까지, 지금 챙길 일을 급한 것부터 알려 줍니다. 줄을 누르면 문의 진행의 그 화면이 열립니다. 바꾸는 일은 에이전트가 <b>제안</b>하고 담당자가 <b>승인</b>해야 실행됩니다. <Link href="/mng/guide#agent" className="font-bold text-[var(--admin-primary)]">쓰는 법</Link></>}
        stats={[{ label: "긴급", value: briefing.counts.urgent }, { label: "오늘 할 일", value: briefing.counts.today }, { label: "대기 · 예정", value: briefing.counts.wait }, { label: "정리할 문의", value: briefing.counts.stale }]}
      />
      <div className="grid gap-4 xl:grid-cols-5">
        <section className="admin-card xl:col-span-3">
          <div className="admin-card__head"><div><h2><i className="ri-compass-3-line" /> 오늘의 브리핑</h2><p className="admin-card__desc">{briefing.today} 기준 · 문의 진행 기록으로 계산</p></div></div>
          <div className="admin-card__body"><AgentBriefing briefing={briefing} texts={{ plain: briefingText(briefing, false), named: briefingText(briefing, true) }} cleanup={cleanup} /></div>
        </section>
        <section className="admin-card xl:col-span-2">
          <div className="admin-card__head"><div><h2><i className="ri-chat-smile-3-line" /> 에이전트에게 말하기</h2><p className="admin-card__desc">{status.ready ? `AI 채팅 · 오늘 ${status.usedToday}/${status.dailyMax}번` : "AI 채팅은 지금 닫혀 있습니다"}</p></div><Link href="/mng/cms/settings/agent" className="admin-btn admin-btn--light admin-btn--xs">설정</Link></div>
          <div className="admin-card__body"><AgentChat status={status} /></div>
        </section>
      </div>
    </>
  );
}
