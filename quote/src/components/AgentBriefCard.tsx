"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Briefing } from "@/lib/agent/briefing";
import AgentBriefing from "./AgentBriefing";

/** 첫 화면의 브리핑 카드. 화면이 뜬 뒤에 따로 읽는다(문의 진행 기록을 모두 읽는 일이라 첫 화면 렌더링을 늦추지 않게) */
export default function AgentBriefCard() {
  const [b, setB] = useState<Briefing | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "fail">("loading");
  useEffect(() => {
    let live = true;
    fetch("/api/agent/briefing?scope=active", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((j: Briefing) => { if (live) { setB(j); setState("ok"); } }).catch(() => { if (live) setState("fail"); });
    return () => { live = false; };
  }, []);
  return (
    <section className="admin-card">
      <div className="admin-card__head"><div><h2><i className="ri-compass-3-line" /> 업무 에이전트 브리핑</h2><p className="admin-card__desc">문의마다 지금 할 일 · 긴급한 것부터</p></div><Link href="/mng/agent" className="admin-btn admin-btn--light admin-btn--xs">전체 보기 · 에이전트에게 시키기</Link></div>
      <div className="admin-card__body">
        {state === "loading" && <p className="text-sm text-[var(--admin-text-muted)]">브리핑을 만드는 중입니다…</p>}
        {state === "fail" && <p className="text-sm text-[var(--admin-text-muted)]">브리핑을 읽지 못했습니다. <Link href="/mng/agent" className="font-bold text-[var(--admin-primary)]">업무 에이전트</Link>에서 다시 열어 보세요.</p>}
        {state === "ok" && b && <AgentBriefing briefing={b} compact />}
      </div>
    </section>
  );
}
