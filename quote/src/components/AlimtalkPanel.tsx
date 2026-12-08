"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AlimtalkStatus } from "@/lib/notify/alimtalk";
import { KIND_LABEL, noticeTime, resultLabel, templateTexts } from "@/lib/notify/labels";

const SOURCE_LABEL: Record<string, string> = { "own-form": "문의폼", consult: "고객 사이트 상담", hook: "외부 문의폼", "test-staff": "담당자 알림 템플릿", "test-customer": "고객 접수 확인 템플릿" };

/** 한 줄 상태: 준비됨 · 꺼짐 · 켜져 있지만 빠진 것 */
function Readiness({ label, on, ready, missing }: { label: string; on: boolean; ready: boolean; missing: string[] }) {
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="w-32 font-semibold text-[var(--admin-text-strong)]">{label}</span>
      <span className={`admin-chip ${ready ? "admin-chip--success" : on ? "admin-chip--warning" : "admin-chip--gray"}`}>{ready ? "켜짐 · 발송 준비됨" : on ? "켜져 있지만 보내지 못함" : "꺼짐"}</span>
      {on && !ready && <span className="text-[var(--admin-text-muted)]">빠진 것: {missing.join(" · ")}</span>}
    </li>
  );
}

/**
 * 설정 › 알림 설정 아래의 연동 상태 · 시험 발송 · 권장 템플릿 문안 · 최근 발송 기록.
 * 전화번호는 화면에 싣지 않는다(개수만). 시험 발송은 위에 저장된 담당자 번호로만 나간다.
 */
/** lockNote: 시험 발송을 할 수 없는 계정이면 그 이유(버튼을 잠근다 — 실제로 막는 곳은 서버의 `notify.manage`) */
export default function AlimtalkPanel({ status, brand, lockNote = "" }: { status: AlimtalkStatus; brand: string; lockNote?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState("");
  const s = status.settings, texts = templateTexts(brand);
  const base = [!status.keys && "솔라피 키(환경 변수)", !s.pfId && "발신프로필 ID"].filter((x): x is string => !!x);
  const staffMissing = [...base, !s.tplStaff && "담당자 알림 템플릿 ID", !s.staffCount && "알림 받을 번호"].filter((x): x is string => !!x);
  const customerMissing = [...base, !s.tplCustomer && "고객 접수 확인 템플릿 ID"].filter((x): x is string => !!x);

  async function test(which: "staff" | "customer") {
    if (busy) return;
    if (!window.confirm(`저장된 담당자 번호 ${s.staffCount}개로 ${which === "staff" ? "담당자 알림" : "고객 접수 확인"} 템플릿을 시험 발송합니다. 알림톡 발송 요금이 듭니다. 보낼까요?`)) return;
    setBusy(which); setMsg("");
    const res = await fetch("/api/notify/alimtalk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ which }) });
    const j = (await res.json().catch(() => null)) as { sent?: number; failed?: number; code?: string; error?: string } | null;
    setBusy("");
    if (!res.ok || !j) setMsg(`시험 발송을 하지 못했습니다: ${j?.error ?? res.status}`);
    else if (!j.sent && !j.failed) setMsg(resultLabel({ ok: false, code: j.code ?? "" }));
    else setMsg(`솔라피 접수 ${j.sent ?? 0}건${j.failed ? ` · 실패 ${j.failed}건(${resultLabel({ ok: false, code: j.code ?? "" })})` : ""}. 카카오톡 도착 여부는 휴대폰과 솔라피 콘솔에서 확인하세요.`);
    router.refresh();
  }
  async function copy(key: "staff" | "customer") {
    try { await navigator.clipboard.writeText(texts[key]); setCopied(key); window.setTimeout(() => setCopied((c) => (c === key ? "" : c)), 1800); } catch { setCopied(""); }
  }

  return (
    <div className="mt-4 space-y-4">
      <section className="admin-card">
        <div className="admin-card__head"><h3>연동 상태</h3><span className="text-sm text-[var(--admin-text-muted)]">오늘 보낸 알림톡 {status.today}건 / 한도 {s.dailyMax}건</span></div>
        <div className="admin-card__body space-y-3 text-sm">
          <ul className="space-y-2">
            <Readiness label="담당자 알림" on={s.staffOn} ready={status.staffReady} missing={staffMissing} />
            <Readiness label="고객 접수 확인" on={s.customerOn} ready={status.customerReady} missing={customerMissing} />
          </ul>
          <dl className="grid gap-x-6 gap-y-1 text-[var(--admin-text-muted)] md:grid-cols-2">
            <div><dt className="inline">솔라피 키(환경 변수): </dt><dd className="inline font-semibold text-[var(--admin-text-strong)]">{status.keys ? "서버에 있음" : "없음 — Vercel 환경 변수 SOLAPI_API_KEY · SOLAPI_API_SECRET 을 넣고 다시 배포"}</dd></div>
            <div><dt className="inline">알림 받을 번호: </dt><dd className="inline font-semibold text-[var(--admin-text-strong)]">{s.staffCount}개{s.staffLines > s.staffCount && ` (적은 ${s.staffLines}줄 중 휴대폰 번호가 아니거나 겹치거나 10개를 넘는 줄은 빠짐)`}</dd></div>
          </dl>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={!!busy || !!lockNote} title={lockNote || undefined} onClick={() => test("staff")}><i className="ri-send-plane-line" /> {busy === "staff" ? "보내는 중…" : "담당자 알림 시험 발송"}</button>
            <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={!!busy || !!lockNote} title={lockNote || undefined} onClick={() => test("customer")}><i className="ri-send-plane-line" /> {busy === "customer" ? "보내는 중…" : "고객 접수 확인 시험 발송"}</button>
            <span className="text-[var(--admin-text-muted)]">두 시험 모두 위에 <b>저장된</b> 담당자 번호로만 나갑니다(스위치가 꺼져 있어도 보냅니다).</span>
          </div>
          {lockNote && <p className="admin-help"><i className="ri-lock-line" /> {lockNote}</p>}
          {msg && <p className="admin-help" role="status">{msg}</p>}
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-card__head"><h3>솔라피에 등록할 템플릿 문안(권장)</h3></div>
        <div className="admin-card__body space-y-3 text-sm">
          <p className="text-[var(--admin-text-muted)]">솔라피 콘솔 › 카카오 › 알림톡 템플릿에서 아래 두 문안을 그대로 등록해 검수를 받은 뒤, 승인된 템플릿 ID를 위 칸에 적습니다. <b>#{"{"}…{"}"} 변수 이름은 한 글자도 바꾸지 마세요</b> — 이름이 다르면 발송이 실패합니다. 문안을 바꾸려면 변수는 그대로 두고 나머지 글만 고치세요. 버튼 · 강조 표기는 넣지 않은 기본형 기준입니다.</p>
          <div className="grid gap-4 md:grid-cols-2">
            {(["staff", "customer"] as const).map((k) => (
              <div key={k}>
                <div className="mb-1 flex items-center justify-between"><span className="admin-label">{k === "staff" ? "담당자 알림" : "고객 접수 확인"}</span><button type="button" className="admin-btn admin-btn--light admin-btn--xs" onClick={() => copy(k)}><i className={copied === k ? "ri-check-line" : "ri-file-copy-line"} /> {copied === k ? "복사했습니다" : "문안 복사"}</button></div>
                <pre className="whitespace-pre-wrap rounded border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] p-3 text-[13px] leading-relaxed text-[var(--admin-text)]">{texts[k]}</pre>
              </div>
            ))}
          </div>
          <ol className="list-decimal space-y-1 pl-5 text-[var(--admin-text-muted)]">
            <li>솔라피에 가입하고 카카오톡 채널을 발신프로필로 연결합니다(채널이 비즈니스 인증을 받은 상태여야 합니다).</li>
            <li>위 두 문안을 알림톡 템플릿으로 등록해 검수를 받습니다(영업일 기준 며칠 걸릴 수 있습니다).</li>
            <li>솔라피에서 API Key · API Secret 을 만들어 Vercel 환경 변수 <span className="font-mono">SOLAPI_API_KEY</span> · <span className="font-mono">SOLAPI_API_SECRET</span> 에 넣고 다시 배포합니다(이 화면에는 키를 적지 않습니다).</li>
            <li>발신프로필 ID · 템플릿 ID · 알림 받을 번호를 위에 저장하고, 시험 발송으로 확인한 뒤 스위치를 켭니다.</li>
          </ol>
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-card__head"><h3>최근 발송 기록</h3><span className="text-sm text-[var(--admin-text-muted)]">최근 30건 · 30일 보관 · 전화번호는 기록하지 않습니다</span></div>
        <div className="admin-card__body overflow-x-auto">
          <table className="admin-table w-full text-sm">
            <thead><tr><th>일시</th><th>종류</th><th>접수 경로</th><th>결과</th></tr></thead>
            <tbody>
              {status.logs.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap">{noticeTime(Date.parse(l.at))}</td>
                  <td>{KIND_LABEL[l.kind]}</td>
                  <td>{SOURCE_LABEL[l.source] ?? l.source}</td>
                  <td><span className={`admin-chip ${l.ok ? "admin-chip--success" : "admin-chip--warning"}`}>{resultLabel(l)}</span></td>
                </tr>
              ))}
              {!status.logs.length && <tr><td colSpan={4} className="py-8 text-center text-[var(--admin-text-muted)]">아직 발송 기록이 없습니다.</td></tr>}
            </tbody>
          </table>
          <p className="admin-help mt-2">‘접수됨’은 솔라피가 발송 요청을 받았다는 뜻입니다. 카카오톡에 실제로 도착했는지는 솔라피 콘솔의 발송 내역에서 확인하세요. 같은 이유로 보내지 못한 기록은 한 시간에 한 번만 남깁니다.</p>
        </div>
      </section>
    </div>
  );
}
