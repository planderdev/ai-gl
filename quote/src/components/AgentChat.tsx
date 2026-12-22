"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { ACTION_LABEL, REF_PATTERN, type AgentStatus, type ChatEvent, type Proposal, type RefInfo } from "@/lib/agent/labels";
import { flowHref } from "@/lib/inquiries/flow";

/**
 * 업무 에이전트의 채팅. 대화는 이 화면에만 있다(서버에 저장하지 않는다 — 화면을 떠나면 사라진다).
 * AI 는 문의를 번호(Q…)로만 안다. 화면이 받은 표(`refs`)로 번호를 고객 이름 링크로 바꿔 보여 주고, 초안의 {고객명} 도 여기서 채운다.
 * 승인 카드는 눌러야 실행된다(`/api/agent/act` — 서버가 처음부터 다시 검사한다).
 */
interface Msg { role: "user" | "assistant"; text: string; proposals?: Proposal[]; refs?: Record<string, RefInfo>; note?: string; error?: boolean }
type CardState = { state: "idle" | "running" | "done" | "failed" | "dismissed"; message?: string; href?: string };
const SUGGEST = ["오늘 뭐부터 하면 돼?", "결제 기한이 지났거나 임박한 건 알려 줘", "출발이 가까운데 준비가 덜 된 건은?", "수배가 안 끝난 건 정리해 줘"];

/** 문의 번호를 이름 링크로, **굵게** 를 굵은 글씨로 */
function Inline({ text, refs }: { text: string; refs: Record<string, RefInfo> }) {
  const parts: React.ReactNode[] = [];
  let last = 0, k = 0;
  for (const m of text.matchAll(new RegExp(`${REF_PATTERN.source}|\\*\\*([^*]+)\\*\\*`, "g"))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const r = m[1] ? refs[m[1]] : undefined;
    if (m[2]) parts.push(<b key={k++}>{m[2]}</b>);
    else if (r) parts.push(<Link key={k++} href={flowHref(r.id)} prefetch={false} target="_blank" className="font-semibold text-[var(--admin-primary)] underline-offset-2 hover:underline" title={r.summary}>{r.name || "(이름 없음)"}</Link>);
    else parts.push(m[0]);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
function Draft({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setCopied(false); } };
  return (
    <div className="my-2 rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-2">
      <pre className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed">{text}</pre>
      <div className="mt-1 flex items-center gap-2"><button type="button" onClick={copy} className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-file-copy-line" /> {copied ? "복사했습니다" : "복사"}</button><span className="text-xs text-[var(--admin-text-soft)]">복사해서 직접 보냅니다 · 보내기 전에 내용을 확인하세요</span></div>
    </div>
  );
}
/** 답 글: ``` 로 감싼 부분은 복사 상자(초안), 나머지는 줄 단위(- 목록 · 제목) */
function Answer({ text, refs }: { text: string; refs: Record<string, RefInfo> }) {
  const only = Object.values(refs).length === 1 ? Object.values(refs)[0].name : "";
  return (
    <>
      {text.split(/```[a-zA-Z가-힣]*\n?/).map((chunk, i) => i % 2 === 1
        ? <Draft key={i} text={(only ? chunk.replaceAll("{고객명}", only) : chunk).trim()} />
        : <div key={i} className="space-y-1">{chunk.split("\n").map((line, j) => {
            const t = line.trim();
            if (!t) return null;
            if (/^#{1,4}\s/.test(t)) return <p key={j} className="pt-1 font-bold"><Inline text={t.replace(/^#{1,4}\s+/, "")} refs={refs} /></p>;
            if (/^([-•*]|\d+[.)])\s/.test(t)) return <p key={j} className="pl-3 -indent-3"><span className="text-[var(--admin-text-soft)]">· </span><Inline text={t.replace(/^([-•*]|\d+[.)])\s+/, "")} refs={refs} /></p>;
            return <p key={j}><Inline text={t} refs={refs} /></p>;
          })}</div>)}
    </>
  );
}

export default function AgentChat({ status, focus }: { status: AgentStatus; focus?: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [cards, setCards] = useState<Record<string, CardState>>({});
  const box = useRef<HTMLDivElement>(null);
  const scroll = () => requestAnimationFrame(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; });

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    const next: Msg[] = [...msgs, { role: "user", text: q }];
    setMsgs(next); setInput(""); setBusy(true); setStep("생각하는 중"); scroll();
    const fail = (message: string) => setMsgs((m) => [...m, { role: "assistant", text: message, error: true }]);
    try {
      const res = await fetch("/api/agent/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ turns: next.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text })), ...(focus ? { focus } : {}) }) });
      if (!res.ok || !res.body) { const j = await res.json().catch(() => ({})); fail(j.error || "AI 채팅을 쓸 수 없습니다."); return; }
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = "", got = false;
      const take = (line: string) => {
        if (!line.trim()) return;
        const e = JSON.parse(line) as ChatEvent;
        if (e.type === "step") setStep(e.label);
        else if (e.type === "error") { got = true; fail(e.message); }
        else { got = true; setMsgs((m) => [...m, { role: "assistant", text: e.text, proposals: e.proposals, refs: e.refs, note: e.note }]); }
        scroll();
      };
      for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); const lines = buf.split("\n"); buf = lines.pop() ?? ""; lines.forEach(take); }
      take(buf);
      if (!got) fail("답을 받지 못했습니다. 다시 시도해 주세요.");
    } catch { fail("연결이 끊겼습니다. 다시 시도해 주세요."); }
    finally { setBusy(false); setStep(""); scroll(); }
  }
  async function approve(p: Proposal) {
    setCards((c) => ({ ...c, [p.id]: { state: "running" } }));
    const res = await fetch("/api/agent/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: p.action }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setCards((c) => ({ ...c, [p.id]: res?.ok ? { state: "done", message: j.message, href: j.href } : { state: "failed", message: j.error || "실행하지 못했습니다." } }));
  }

  if (!status.ready && !msgs.length) {
    return (
      <div className="space-y-2 text-sm">
        <p className="rounded-xl bg-[var(--admin-surface-muted)] p-3"><i className="ri-lock-2-line" /> {status.note || "AI 채팅이 닫혀 있습니다."}</p>
        <p className="text-[var(--admin-text-muted)]">AI 채팅이 열리면 “오늘 뭐부터 하면 돼?”, “이 건 결제 요청 걸어 줘”처럼 말로 묻고 시킬 수 있습니다. 왼쪽 브리핑과 문의 진행 화면의 ‘다음 할 일 · 검수 · 안내 문구’는 AI 없이 지금도 그대로 씁니다.</p>
        <ul className="list-disc pl-5 text-[var(--admin-text-muted)]"><li>열쇠: 환경 변수 <code>ANTHROPIC_API_KEY</code> {status.keyed ? "— 있음" : "— 없음"}</li><li>스위치: 설정 › 에이전트 설정 › AI 채팅 켜기 {status.on ? "— 켜짐" : "— 꺼짐"}</li></ul>
      </div>
    );
  }
  return (
    <div className="flex h-[min(70vh,720px)] flex-col">
      <div ref={box} className="flex-1 space-y-3 overflow-y-auto pr-1 text-sm" aria-live="polite">
        {!msgs.length && <div className="space-y-2"><p className="text-[var(--admin-text-muted)]">무엇을 도와드릴까요? 문의는 지역 · 날짜나 고객 이름으로 말하면 찾습니다.</p><div className="flex flex-wrap gap-1.5">{SUGGEST.map((s) => <button key={s} type="button" className="admin-btn admin-btn--light admin-btn--xs" onClick={() => send(s)}>{s}</button>)}</div></div>}
        {msgs.map((m, i) => m.role === "user"
          ? <div key={i} className="ml-8 rounded-2xl bg-[var(--admin-primary)] px-3 py-2 text-white"><p className="whitespace-pre-wrap">{m.text}</p></div>
          : <div key={i} className={`mr-4 rounded-2xl px-3 py-2 ${m.error ? "bg-[var(--admin-warning-soft)] text-[var(--admin-warning)]" : "bg-[var(--admin-surface-muted)]"}`}>
              <Answer text={m.text} refs={m.refs ?? {}} />
              {m.note && <p className="mt-1 text-xs text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> {m.note}</p>}
              {m.proposals?.map((p) => {
                const c = cards[p.id] ?? { state: "idle" }, r = p.ref ? m.refs?.[p.ref] : undefined;
                return (
                  <div key={p.id} className="mt-2 rounded-xl border border-[var(--admin-primary)] bg-[var(--admin-surface)] p-3" role="group" aria-label={`승인 카드: ${p.title}`}>
                    <div className="flex flex-wrap items-center gap-2"><span className="admin-chip admin-chip--strong">{ACTION_LABEL[p.kind]}</span><b>{p.title}</b></div>
                    {r && <p className="mt-1 text-[13px]"><Link href={flowHref(r.id)} prefetch={false} target="_blank" className="font-semibold text-[var(--admin-primary)]">{r.name || "(이름 없음)"}</Link> <span className="text-[var(--admin-text-muted)]">· {r.summary}</span></p>}
                    <ul className="mt-1 list-disc pl-5 text-[13px]">{p.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                    {p.warn && <p className="mt-1 text-xs text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> {p.warn}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {c.state === "idle" && <><button type="button" className="admin-btn admin-btn--primary admin-btn--xs" onClick={() => approve(p)}><i className="ri-check-line" /> 승인하고 실행</button><button type="button" className="admin-btn admin-btn--light admin-btn--xs" onClick={() => setCards((x) => ({ ...x, [p.id]: { state: "dismissed" } }))}>안 함</button></>}
                      {c.state === "running" && <span className="text-xs text-[var(--admin-text-muted)]">실행하는 중…</span>}
                      {c.state === "done" && <span className="text-[13px] text-[var(--admin-success)]"><i className="ri-checkbox-circle-line" /> {c.message} {c.href && <Link href={c.href} prefetch={false} target="_blank" className="font-semibold underline">열어 보기</Link>}</span>}
                      {c.state === "failed" && <span className="text-[13px] text-[var(--admin-warning)]"><i className="ri-close-circle-line" /> {c.message} <button type="button" className="underline" onClick={() => setCards((x) => ({ ...x, [p.id]: { state: "idle" } }))}>다시</button></span>}
                      {c.state === "dismissed" && <span className="text-xs text-[var(--admin-text-muted)]">실행하지 않았습니다.</span>}
                    </div>
                  </div>
                );
              })}
            </div>)}
        {busy && <p className="text-xs text-[var(--admin-text-muted)]"><i className="ri-loader-4-line animate-spin" /> {step}…</p>}
      </div>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
        <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(input); } }} rows={2} maxLength={4000} placeholder="예: 다카마쓰 2월 7일 건 예약금 30만원 요청 걸어 줘" className="min-h-[3rem] flex-1 resize-none" aria-label="에이전트에게 보낼 말" disabled={busy || !status.ready} />
        <button type="submit" className="admin-btn admin-btn--primary self-end" disabled={busy || !input.trim() || !status.ready}><i className="ri-send-plane-2-line" /> 보내기</button>
      </form>
      <p className="mt-1 text-xs text-[var(--admin-text-soft)]">여기 적은 글은 AI 사업자에게 그대로 전달됩니다(전화번호 · 이메일 모양만 가려집니다) — 고객 이름을 적으면 그 이름도 전달됩니다. 연락처 · 여권번호 · 계좌번호는 적지 마세요. 대화는 이 시스템에 저장되지 않고 화면을 닫으면 사라집니다.</p>
    </div>
  );
}
