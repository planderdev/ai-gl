"use client";
import Link from "next/link";
import { useState } from "react";
import type { Briefing } from "@/lib/agent/briefing";
import { ACTIVE_URGENCIES, AGENT_DAYS, AREA_ICON, AREA_LABEL, URGENCIES, URGENCY_CHIP, URGENCY_LABEL, type AgentArea, type Urgency } from "@/lib/agent/guide";

/**
 * 오늘의 브리핑: 문의마다 지금 할 일을 긴급 · 오늘 · 대기로 묶어 보여 준다. 줄을 누르면 문의 진행의 그 탭이 열린다.
 * 대기와 ‘정리할 문의’(출발일이 지났거나 오래 멈춘 문의)는 접어 두고, 정리할 문의는 한 번에 `PAGE` 건씩 펼친다(수백 건일 수 있다).
 * 줄은 서버(`buildBriefing`)가 만든 그대로다 — 여기서는 거르고 복사만 한다. 문의 진행 화면으로 가는 링크는 미리 읽지 않는다(수배서 탭의 여권 열람 기록과 얽히지 않게 `prefetch={false}`).
 */
const AREAS: AgentArea[] = ["consult", "quote", "pay", "arrange", "confirm", "depart", "settle"];
const PAGE = 30;
const HINT: Partial<Record<Urgency, string>> = { stale: `출발일이 지났거나 ${AGENT_DAYS.staleAfter}일 넘게 멈춘 문의입니다. 종료로 정리하거나 다시 진행하면 여기서 빠집니다.` };
export default function AgentBriefing({ briefing, texts, compact = false }: { briefing: Briefing; texts?: { plain: string; named: string }; compact?: boolean }) {
  const [area, setArea] = useState<AgentArea | "all">("all");
  const [opened, setOpened] = useState<Partial<Record<Urgency, number>>>({}); // 접어 둔 묶음을 몇 건까지 펼쳤나
  const [copied, setCopied] = useState("");
  const items = briefing.items.filter((i) => area === "all" || i.area === area);
  const copy = async (key: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(""), 1500); } catch { setCopied(""); } };
  const foldable = (u: Urgency) => !ACTIVE_URGENCIES.includes(u);
  const shown = (u: Urgency) => { const xs = items.filter((i) => i.urgency === u); return compact ? xs.slice(0, 4) : foldable(u) ? xs.slice(0, opened[u] ?? 0) : xs; };
  return (
    <div className="space-y-3">
      {briefing.failed.length > 0 && <p role="status" className="rounded-xl bg-[var(--admin-warning-soft)] px-3 py-2 text-sm text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> 읽지 못한 자료가 있습니다: {briefing.failed.join(" · ")}. 그 부분의 할 일은 빠져 있습니다.</p>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {URGENCIES.map((u) => <span key={u} className={URGENCY_CHIP[u]}>{URGENCY_LABEL[u]} {briefing.counts[u]}</span>)}
        {!compact && <>
          <select value={area} onChange={(e) => setArea(e.target.value as AgentArea | "all")} className="ml-2 !h-8" aria-label="업무 영역"><option value="all">모든 영역</option>{AREAS.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}</select>
          {texts && <span className="ml-auto flex gap-1.5">
            <button type="button" className="admin-btn admin-btn--light admin-btn--xs" onClick={() => copy("named", texts.named)} title="고객 이름이 들어갑니다 — 사내에서만 쓰세요"><i className="ri-file-copy-line" /> {copied === "named" ? "복사했습니다" : "브리핑 복사"}</button>
            <button type="button" className="admin-btn admin-btn--light admin-btn--xs" onClick={() => copy("plain", texts.plain)} title="고객 이름을 뺀 글"><i className="ri-file-copy-line" /> {copied === "plain" ? "복사했습니다" : "이름 빼고 복사"}</button>
          </span>}
        </>}
      </div>
      {URGENCIES.map((u) => {
        const all = items.filter((i) => i.urgency === u), list = shown(u);
        if (!all.length || (compact && foldable(u))) return null;
        const folded = !compact && foldable(u) && !opened[u];
        return (
          <section key={u}>
            <h3 className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-bold"><span className="whitespace-nowrap">{URGENCY_LABEL[u]}</span> <span className="whitespace-nowrap text-[var(--admin-text-muted)]">{all.length}건</span>{!compact && foldable(u) && <button type="button" className="admin-btn admin-btn--light admin-btn--xs" onClick={() => setOpened({ ...opened, [u]: opened[u] ? 0 : PAGE })}>{opened[u] ? "접기" : "펼치기"}</button>}{!compact && HINT[u] && <span className="w-full text-xs font-normal text-[var(--admin-text-muted)]">{HINT[u]}</span>}</h3>
            {!folded && (
              <ul className="divide-y divide-[var(--admin-border)] rounded-xl border border-[var(--admin-border)]">
                {list.map((i) => (
                  <li key={`${i.inquiryId}:${i.key}`}>
                    <Link href={i.href} prefetch={false} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2 text-sm hover:bg-[var(--admin-surface-muted)]">
                      <i className={`${AREA_ICON[i.area]} text-[var(--admin-text-muted)]`} title={AREA_LABEL[i.area]} aria-hidden />
                      <b className="font-semibold">{i.title}</b>
                      <span className="text-[var(--admin-text-muted)]">{i.why}</span>
                      <span className="ml-auto text-right text-[13px]"><span className="font-semibold">{i.name || "(이름 없음)"}</span> <span className="text-[var(--admin-text-muted)]">· {i.summary}</span></span>
                    </Link>
                  </li>
                ))}
                {compact && briefing.counts[u] > list.length && <li className="px-3 py-1.5 text-xs text-[var(--admin-text-muted)]">외 {briefing.counts[u] - list.length}건</li>}
                {!compact && foldable(u) && all.length > list.length && <li className="px-3 py-1.5"><button type="button" className="admin-btn admin-btn--light admin-btn--xs" onClick={() => setOpened({ ...opened, [u]: (opened[u] ?? 0) + PAGE })}>더 보기 ({all.length - list.length}건 남음)</button></li>}
              </ul>
            )}
          </section>
        );
      })}
      {!items.length && <p className="text-sm text-[var(--admin-text-muted)]"><i className="ri-checkbox-circle-line" /> {area === "all" ? "지금 챙길 문의가 없습니다." : "이 영역에는 챙길 일이 없습니다."}</p>}
      {compact && !!items.length && !items.some((i) => ACTIVE_URGENCIES.includes(i.urgency)) && <p className="text-sm text-[var(--admin-text-muted)]"><i className="ri-checkbox-circle-line" /> 긴급하거나 오늘 할 일이 없습니다.</p>}
      {!compact && briefing.accounting.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-bold">정산 · 회계 <span className="font-normal text-[var(--admin-text-muted)]">첫 화면 ‘오늘의 할 일’과 같은 건수입니다</span></h3>
          <div className="flex flex-wrap gap-1.5">{briefing.accounting.map((t) => <Link key={t.key} href={t.href} className="admin-btn admin-btn--light admin-btn--xs"><i className={t.icon} /> {t.label} <b>{t.n}{t.unit}</b></Link>)}</div>
        </section>
      )}
    </div>
  );
}
