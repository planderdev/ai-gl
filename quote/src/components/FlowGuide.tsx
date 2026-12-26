"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AREA_ICON, CHECK_DOC_LABEL, URGENCY_CHIP, URGENCY_LABEL, type CheckDoc, type FlowTab, type Guide } from "@/lib/agent/guide";
import { leftTokens, STEP_CATEGORY, type MessageTpl } from "@/lib/agent/messages";

/**
 * 문의 진행 화면 맨 위의 안내: 어디까지 했나 · 지금 할 일 · 문서 검수 · 보낼 안내 문구.
 * 계산은 `agent/guide.ts`(브리핑 · AI 채팅과 같은 함수)가 하고, 여기서는 보여 주고 그 탭으로 옮기기만 한다. 안내 문구는 복사만 한다(보내지 않는다).
 */
const DOCS: CheckDoc[] = ["quote", "booking", "confirm"];
/** `ledgerHref` = 이 문의에서 만들어진 예약의 화면(예약 정보 + 정산). 입금이 확인되기 전에는 없다 */
export default function FlowGuide({ guide, messages, fill, onTab, dirty, ledgerHref }: { guide: Guide; messages: MessageTpl[]; fill: (body: string) => string; onTab: (t: FlowTab) => void; dirty: boolean; ledgerHref?: string }) {
  const now = guide.steps.find((s) => s.state === "now");
  const first = useMemo(() => messages.find((m) => now && m.category === STEP_CATEGORY[now.key])?.id ?? "", [messages, now]);
  const [pick, setPick] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const tplId = pick ?? first, tpl = messages.find((m) => m.id === tplId);
  const text = tpl ? fill(tpl.body) : "", left = leftTokens(text);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setCopied(false); } };
  return (
    <section className="admin-card" aria-label="업무 에이전트 안내">
      <div className="admin-card__head flex-wrap gap-2"><h2 className="flex items-center gap-2"><i className="ri-compass-3-line" /> 다음 할 일</h2><span className="admin-card__desc">업무 에이전트가 이 문의의 진행 상태로 계산했습니다{dirty ? " · 저장하지 않은 수정은 저장한 뒤 반영됩니다" : ""}</span></div>
      <div className="admin-card__body space-y-3">
        <ol className="flex flex-wrap items-center gap-1 text-xs">
          {guide.steps.map((s) => (
            <li key={s.key} className="flex items-center gap-1">
              <button type="button" onClick={() => onTab(s.tab)} className={`${s.state === "now" ? "admin-chip admin-chip--strong" : s.state === "done" ? "admin-chip admin-chip--success" : "admin-chip admin-chip--gray opacity-70"}`} aria-current={s.state === "now" ? "step" : undefined}>{s.state === "done" && <i className="ri-check-line" />}{s.label}</button>
              <i className="ri-arrow-right-s-line text-[var(--admin-text-soft)]" />
            </li>
          ))}
          {/* 마지막 걸음: 정산. 입금이 확인되면 예약 · 정산이 생기고, 그 화면으로 이어진다 */}
          <li>{ledgerHref ? <Link href={ledgerHref} className="admin-chip" title="이 문의에서 만들어진 예약의 화면: 예약 정보 · 정산(지급 항목 · 입금 내역)"><i className="ri-calculator-line" />예약 · 정산 열기</Link> : <span className="admin-chip admin-chip--gray opacity-70" title="입금이 확인되면 예약과 정산이 자동으로 만들어집니다">정산 (입금 확인 뒤)</span>}</li>
        </ol>
        {guide.tasks.length ? (
          <ul className="divide-y divide-[var(--admin-border)] rounded-xl border border-[var(--admin-border)]">
            {guide.tasks.map((t) => (
              <li key={t.key} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className={URGENCY_CHIP[t.urgency]}>{URGENCY_LABEL[t.urgency]}</span>
                <i className={`${AREA_ICON[t.area]} text-[var(--admin-text-muted)]`} aria-hidden />
                <b className="font-semibold">{t.title}</b>
                {t.why && <span className="text-[var(--admin-text-muted)]">{t.why}</span>}
                <button type="button" onClick={() => onTab(t.tab)} className="admin-btn admin-btn--light admin-btn--xs ml-auto"><i className="ri-arrow-right-line" /> 그 화면으로</button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-[var(--admin-text-muted)]"><i className="ri-checkbox-circle-line" /> 지금 챙길 일이 없습니다.</p>}
        {guide.checks.length > 0 && (
          <div className="grid gap-2 md:grid-cols-3">
            {DOCS.map((doc) => {
              const list = guide.checks.filter((c) => c.doc === doc), miss = list.filter((c) => !c.ok);
              return (
                <div key={doc} className="rounded-xl bg-[var(--admin-surface-muted)] p-3 text-sm">
                  <div className="mb-1 flex items-center gap-2"><b>{CHECK_DOC_LABEL[doc]} 검수</b><span className={miss.length ? "admin-chip admin-chip--warning" : "admin-chip admin-chip--success"}>{list.length - miss.length}/{list.length}</span></div>
                  {miss.length ? <div className="flex flex-wrap gap-1">{miss.map((c) => <button key={c.label} type="button" onClick={() => onTab(c.tab)} className="admin-chip admin-chip--gray" title="눌러서 그 칸이 있는 탭으로">{c.label}</button>)}</div> : <span className="text-xs text-[var(--admin-text-muted)]">빠진 곳이 없습니다.</span>}
                </div>
              );
            })}
          </div>
        )}
        {messages.length > 0 && (
          <details className="rounded-xl border border-[var(--admin-border)] p-3 text-sm">
            <summary className="cursor-pointer font-semibold"><i className="ri-chat-quote-line" /> 고객에게 보낼 안내 문구 (복사해서 직접 보냅니다)</summary>
            <div className="mt-2 space-y-2">
              <select value={tplId} onChange={(e) => setPick(e.target.value)} className="w-full max-w-md" aria-label="안내 문구 템플릿"><option value="">템플릿 고르기</option>{messages.map((m) => <option key={m.id} value={m.id}>[{m.category}] {m.title}</option>)}</select>
              {tpl && <>
                <textarea readOnly value={text} rows={Math.min(12, Math.max(4, text.split("\n").length + 1))} className="w-full text-[13px]" aria-label="채운 안내 문구" />
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={copy} className="admin-btn admin-btn--primary admin-btn--xs"><i className="ri-file-copy-line" /> {copied ? "복사했습니다" : "복사"}</button>
                  {left.length > 0 && <span className="text-xs text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> 채우지 못한 자리: {left.join(" ")} — 보내기 전에 고치세요.</span>}
                </div>
              </>}
            </div>
          </details>
        )}
      </div>
    </section>
  );
}
