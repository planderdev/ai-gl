"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Briefing } from "@/lib/agent/briefing";
import type { CleanupState } from "@/lib/agent/cleanup";
import { ACTIVE_URGENCIES, AGENT_DAYS, AREA_ICON, AREA_LABEL, URGENCIES, URGENCY_CHIP, URGENCY_LABEL, type AgentArea, type Urgency } from "@/lib/agent/guide";

/**
 * 오늘의 브리핑: 문의마다 지금 할 일을 긴급 · 오늘 · 대기로 묶어 보여 준다. 줄을 누르면 문의 진행의 그 탭이 열린다.
 * 대기와 ‘정리할 문의’(출발일이 지났거나 오래 멈춘 문의)는 접어 두고, 정리할 문의는 한 번에 `PAGE` 건씩 펼친다(수백 건일 수 있다).
 * 줄은 서버(`buildBriefing`)가 만든 그대로다 — 여기서는 거르고 복사만 한다. 문의 진행 화면으로 가는 링크는 미리 읽지 않는다(수배서 탭의 여권 열람 기록과 얽히지 않게 `prefetch={false}`).
 */
const AREAS: AgentArea[] = ["consult", "quote", "pay", "arrange", "confirm", "depart", "settle"];
const PAGE = 30;
const HINT: Partial<Record<Urgency, string>> = { stale: `출발일이 지났거나 ${AGENT_DAYS.staleAfter}일 넘게 멈춘 문의입니다. 종료로 정리하거나 다시 진행하면 여기서 빠집니다.` };
/**
 * 출발일이 지난 문의를 한꺼번에 종료하고(정리할 문의), 정리 기록으로 되돌린다. 대상은 서버가 다시 고른다 — 여기서는 본 건수만 보낸다.
 * 누르면 바로 바뀌지 않고 한 번 더 묻는다(수백 건이 한 번에 바뀐다).
 */
function CleanupPanel({ cleanup }: { cleanup: CleanupState }) {
  const router = useRouter();
  const [ask, setAsk] = useState(""); // "close" | 되돌릴 기록 id
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [closedAt, setClosedAt] = useState<number | null>(null); // 방금 종료했을 때의 건수 — 새로 읽은 건수가 아직 그대로면(다른 서버가 몇 초 전 자료를 줄 때) 단추를 다시 내놓지 않는다
  const { held } = cleanup.passed;
  const count = cleanup.passed.count === closedAt ? 0 : cleanup.passed.count;
  const send = async (payload: Record<string, unknown>, done: (j: Record<string, number>) => string) => {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/agent/cleanup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      if (!r.ok) setMsg({ ok: false, text: typeof j.error === "string" ? j.error : "처리하지 못했습니다. 잠시 뒤 다시 눌러 주세요." });
      else setMsg({ ok: true, text: done(j as Record<string, number>) });
    } catch { setMsg({ ok: false, text: "서버에 닿지 못했습니다. 잠시 뒤 다시 눌러 주세요." }); }
    setBusy(false); setAsk(""); router.refresh();
  };
  if (!count && !held && !cleanup.records.length && !msg) return null;
  return (
    <section className="rounded-xl border border-[var(--admin-border)] px-3 py-2.5 text-sm" aria-label="정리할 문의 한꺼번에 종료">
      {count > 0 && ask !== "close" && (
        <div className="flex flex-wrap items-center gap-2">
          <span><i className="ri-archive-line" aria-hidden /> 출발일이 지난 문의 <b>{count}건</b>을 한꺼번에 ‘종료’로 바꿀 수 있습니다.</span>
          <button type="button" className="admin-btn admin-btn--light admin-btn--xs ml-auto" disabled={busy} onClick={() => { setMsg(null); setAsk("close"); }}>한꺼번에 종료</button>
        </div>
      )}
      {count > 0 && ask === "close" && (
        <div role="alertdialog" aria-label="한꺼번에 종료 확인" className="space-y-2">
          <p><b>문의 {count}건의 단계를 ‘종료’로 바꿉니다.</b> 출발일이 지났는데 출발 확정이 아닌 문의입니다. 문의 내용은 그대로 남고, 아래 정리 기록에서 되돌릴 수 있습니다.</p>
          <div className="flex gap-1.5">
            <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={busy} onClick={() => send({ action: "close-passed", expect: count }, (j) => { setClosedAt(count); return `${j.closed}건을 종료했습니다.${j.failed ? ` ${j.failed}건은 바꾸지 못했습니다(그 사이 단계가 바뀐 문의).` : ""}`; })}>{busy ? "바꾸는 중…" : `${count}건 종료`}</button>
            <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={() => setAsk("")}>취소</button>
          </div>
        </div>
      )}
      {held > 0 && <p className="mt-1 text-xs text-[var(--admin-text-muted)]">결제 요청 · 입금 기록이 있는 {held}건은 한꺼번에 바꾸지 않습니다. 한 건씩 확인해 주세요.</p>}
      {msg && <p role="status" className={`mt-1.5 ${msg.ok ? "text-[var(--admin-success)]" : "text-[var(--admin-danger)]"}`}><i className={msg.ok ? "ri-checkbox-circle-line" : "ri-error-warning-line"} aria-hidden /> {msg.text}</p>}
      {cleanup.records.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-[var(--admin-border)] pt-2 text-[13px]">
          <li className="text-xs font-bold text-[var(--admin-text-muted)]">정리 기록</li>
          {cleanup.records.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{r.when} · {r.by || "담당자"} · 출발일 지난 문의 <b>{r.count}건</b> 종료{r.undone && <span className="text-[var(--admin-text-muted)]"> · {r.undoneWhen} {r.undoneBy} 되돌림({r.restored}건)</span>}</span>
              {!r.undone && ask !== r.id && <button type="button" className="admin-btn admin-btn--light admin-btn--xs ml-auto" disabled={busy} onClick={() => { setMsg(null); setAsk(r.id); }}>되돌리기</button>}
              {!r.undone && ask === r.id && (
                <span className="ml-auto flex flex-wrap items-center gap-1.5" role="alertdialog" aria-label="되돌리기 확인">
                  <span className="text-xs text-[var(--admin-text-muted)]">지금도 ‘종료’인 문의만 원래 단계로 돌립니다.</span>
                  <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={busy} onClick={() => send({ action: "undo", id: r.id }, (j) => `${j.restored}건을 원래 단계로 되돌렸습니다.${j.skipped ? ` ${j.skipped}건은 그 사이 단계가 바뀌어 그대로 두었습니다.` : ""}`)}>{busy ? "되돌리는 중…" : "되돌리기"}</button>
                  <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={() => setAsk("")}>취소</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function AgentBriefing({ briefing, texts, compact = false, cleanup }: { briefing: Briefing; texts?: { plain: string; named: string }; compact?: boolean; cleanup?: CleanupState }) {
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
      {!compact && cleanup && <CleanupPanel cleanup={cleanup} />}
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
