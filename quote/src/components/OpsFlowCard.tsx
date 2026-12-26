"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { OpsCounts } from "@/lib/ops/flow";
import OpsFlowStrip from "./OpsFlowStrip";

/** 첫 화면 맨 위의 운영 흐름 띠. 화면이 뜬 뒤에 건수만 따로 읽는다(문의 진행 기록을 모두 읽는 일이라 첫 화면 렌더링을 늦추지 않게) */
export default function OpsFlowCard() {
  const [c, setC] = useState<OpsCounts | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "fail">("loading");
  useEffect(() => {
    let live = true;
    fetch("/api/ops/flow", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((j: OpsCounts) => { if (live) { setC(j); setState("ok"); } }).catch(() => { if (live) setState("fail"); });
    return () => { live = false; };
  }, []);
  return (
    <section className="admin-card">
      <div className="admin-card__head"><div><h2><i className="ri-flow-chart" /> 운영 흐름</h2><p className="admin-card__desc">상품 등록부터 정산서까지 — 단계마다 진행 중인 거래와 지금 챙길 일</p></div><Link href="/mng/flow" className="admin-btn admin-btn--light admin-btn--xs">거래별로 보기</Link></div>
      <div className="admin-card__body">
        {state === "loading" && <p className="text-sm text-[var(--admin-text-muted)]">단계별 건수를 세는 중입니다…</p>}
        {state === "fail" && <p className="text-sm text-[var(--admin-text-muted)]">운영 흐름을 읽지 못했습니다. <Link href="/mng/flow" className="font-bold text-[var(--admin-primary)]">운영 흐름</Link> 화면에서 다시 열어 보세요.</p>}
        {state === "ok" && c && <>
          {c.failed.length > 0 && <p role="status" className="mb-2 text-xs text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> 읽지 못한 자료: {c.failed.join(" · ")} — 그 부분의 건수는 빠져 있습니다.</p>}
          <OpsFlowStrip counts={c} />
        </>}
      </div>
    </section>
  );
}
