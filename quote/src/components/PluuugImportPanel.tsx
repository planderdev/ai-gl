"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PluuugPlan, PluuugState } from "@/lib/customers/pluuug";

const num = (n: number) => n.toLocaleString("ko-KR");

/**
 * 플러그(Pluuug)의 문의 고객을 고객 목록으로 가져오는 칸: 미리 보기(건수만) → 한 번 더 묻기 → 가져오기.
 * 화면에는 건수와 폴더 이름만 온다(이름 · 연락처 없음). 열쇠가 없으면 안내만 보인다.
 * 보유 기간이 지난 문의는 빼고 가져온다(2026-12-26 사용자 결정) — 기간이 설정에 없으면 세어 보기만 되고 가져오기는 잠긴다.
 * 가져오기는 한 번만 하기로 했다(같은 결정): 이미 가져온 뒤에는 그 안내를 보여 주고, 남은 문의가 있을 때만 다시 가져오게 한다(막지는 않는다).
 */
export default function PluuugImportPanel({ state }: { state: PluuugState }) {
  const router = useRouter();
  const [plan, setPlan] = useState<PluuugPlan | null>(null);
  const [busy, setBusy] = useState<"" | "preview" | "import">("");
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function call(action: "preview" | "import") {
    setBusy(action); setMsg(null); setAsk(false);
    let res: Response | null = null, j: { plan?: PluuugPlan; error?: string } = {};
    try {
      res = await fetch("/api/customers/pluuug", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      j = await res.json().catch(() => ({}));
    } catch { /* 아래에서 실패로 알린다 */ }
    setBusy("");
    if (!res?.ok || !j.plan) { setMsg({ ok: false, text: j.error ?? "요청을 보내지 못했습니다. 잠시 뒤 다시 눌러 주세요." }); return; }
    if (action === "preview") { setPlan(j.plan); return; }
    setPlan(null);
    const out = j.plan.expired + j.plan.noDate;
    setMsg({ ok: true, text: `새 고객 ${num(j.plan.create)}명을 넣고, 이미 있던 ${num(j.plan.update)}명의 문의 이력을 맞췄습니다.${out > 0 ? ` 보유 기간이 지났거나 문의일을 알 수 없는 문의 ${num(out)}건은 뺐습니다.` : ""}` });
    router.refresh();
  }

  const todo = plan ? plan.create + plan.update : 0;
  // 미리 보기 결과가 있으면 그때 읽은 기간을, 없으면 화면을 열 때 읽은 기간을 쓴다
  const months = plan ? plan.retentionMonths : state.retentionMonths;
  const setting = <Link href="/mng/cms/settings/general" className="font-semibold text-[var(--admin-primary)] hover:underline">설정 › 기본 설정</Link>;
  return (
    <section className="admin-card" aria-label="플러그 문의 고객 가져오기">
      <div className="admin-card__head">
        <div>
          <h2><i className="ri-download-cloud-2-line" /> 플러그 문의 고객 가져오기</h2>
          <p className="admin-card__desc">플러그에 쌓인 문의 고객을 고객 목록에 넣습니다. 같은 사람은 연락처로 묶고, 수신 동의는 ‘미동의’로 넣습니다. 보유 기간이 지난 문의는 빼고 가져옵니다.</p>
        </div>
        {state.ready && <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={!!busy} onClick={() => call("preview")}><i className="ri-search-eye-line" /> {busy === "preview" ? "세는 중…" : plan ? "다시 세기" : state.imported ? "남은 문의 확인" : "미리 보기"}</button>}
      </div>
      <div className="admin-card__body space-y-3 text-sm">
        {!state.ready && <p className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-[var(--admin-text-muted)]"><i className="ri-lock-line" /> 플러그 API 열쇠(환경 변수 <code>PLUUUG_API_KEY</code>)가 없어 닫혀 있습니다. 넣고 다시 배포하면 열립니다.</p>}
        {state.ready && (months
          ? <p className="text-[var(--admin-text-muted)]"><i className="ri-time-line" /> 보유 기간 <b className="text-[var(--admin-text-strong)]">{months}개월</b> — 문의일이 이보다 오래된 문의는 가져오지 않습니다. 기간은 {setting}에서 바꿉니다.</p>
          : <p className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-[var(--admin-text-muted)]"><i className="ri-lock-line" /> 플러그 문의의 <b className="text-[var(--admin-text-strong)]">보유 기간이 설정에 없어 가져오기가 잠겨 있습니다.</b> 플러그 문의폼의 동의 문구에 적힌 기간을 {setting}의 ‘플러그 문의 보유 기간(개월)’에 적어 주세요. 미리 보기(건수 세기)는 지금도 됩니다.</p>)}
        {state.ready && state.imported && <p className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-[var(--admin-text-muted)]"><i className="ri-information-line" /> 이미 가져왔습니다(아래 기록). 플러그 가져오기는 한 번만 하고 새 문의는 자체 문의폼(/sgl-inquiry)으로 받기로 했습니다. 링크를 바꾸기 전에 플러그로 들어온 문의가 남아 있을 때만 다시 가져오세요.</p>}
        {plan && (
          <div className="space-y-2 rounded-xl border border-[var(--admin-border)] px-3 py-3">
            <p className="text-[var(--admin-text-strong)]">
              플러그 폴더 <b>{plan.folder || "(이름 없음)"}</b>의 문의 <b>{num(plan.inquiries)}</b>건{plan.retentionMonths ? <> 가운데 보유 기간 안의 <b>{num(plan.kept)}</b>건</> : null} → 고객 <b>{num(plan.people)}</b>명
            </p>
            <ul className="grid gap-1 text-[var(--admin-text-muted)] sm:grid-cols-2">
              <li>새로 등록 <b className="text-[var(--admin-text-strong)]">{num(plan.create)}</b>명</li>
              <li>이미 있는 고객(문의 이력만 맞춤) <b className="text-[var(--admin-text-strong)]">{num(plan.update)}</b>명</li>
              <li>바뀔 것이 없는 고객 {num(plan.same)}명</li>
              <li>연락처가 없어 건너뛰는 문의 {num(plan.noPhone)}건</li>
              {plan.hidden > 0 && <li>플러그에서 숨긴 문의 {num(plan.hidden)}건도 들어 있습니다</li>}
              {plan.retentionMonths && <li>보유 기간({plan.retentionMonths}개월)이 지나 빼는 문의(문의일이 {plan.cutoff} 보다 앞) <b className="text-[var(--admin-text-strong)]">{num(plan.expired)}</b>건</li>}
              {plan.noDate > 0 && <li>문의일을 알 수 없어 빼는 문의 {num(plan.noDate)}건</li>}
            </ul>
            {plan.stale > 0 && <p className="text-[var(--admin-warning)]"><i className="ri-alert-line" /> 고객 목록에 이미 있는 ‘플러그 문의’ 고객 가운데 최근 문의일이 보유 기간을 지난 고객이 <b>{num(plan.stale)}</b>명 있습니다. 저절로 지워지지 않습니다 — 고객 목록에서 확인해 직접 지워 주세요.</p>}
            {!plan.retentionMonths && <p className="text-[var(--admin-text-muted)]">보유 기간이 설정에 없어 전체를 세었습니다. 기간을 적은 뒤 다시 세면 기간이 지난 문의를 뺀 건수가 나오고 가져올 수 있습니다.</p>}
            {plan.retentionMonths && todo > 0 && !ask && <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={!!busy} onClick={() => setAsk(true)}><i className="ri-user-add-line" /> {num(todo)}명 가져오기</button>}
            {plan.retentionMonths && todo === 0 && <p className="text-[var(--admin-text-muted)]">가져올 것이 없습니다. 고객 목록이 플러그의 지금 문의(보유 기간 안)와 같습니다.</p>}
            {ask && (
              <div role="alertdialog" aria-label="가져오기 확인" className="space-y-2 rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2">
                <p>고객 목록에 <b>{num(plan.create)}</b>명을 새로 넣고 <b>{num(plan.update)}</b>명의 문의 이력을 맞춥니다. 이미 있는 고객의 이름 · 등급 · 메모 · 수신 동의는 바꾸지 않습니다. 넣은 고객을 한꺼번에 되돌리는 단추는 없습니다.</p>
                <p className="flex flex-wrap gap-2">
                  <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={!!busy} onClick={() => call("import")}>{busy === "import" ? "가져오는 중…" : "가져오기"}</button>
                  <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={!!busy} onClick={() => setAsk(false)}>취소</button>
                </p>
              </div>
            )}
          </div>
        )}
        {busy === "import" && !ask && <p className="text-[var(--admin-text-muted)]">가져오는 중입니다. 문의가 많으면 1분쯤 걸립니다.</p>}
        {msg && <p role="status" className={msg.ok ? "text-[var(--admin-success)]" : "text-[var(--admin-danger)]"}><i className={msg.ok ? "ri-checkbox-circle-line" : "ri-error-warning-line"} /> {msg.text}</p>}
        {state.records.length > 0 && (
          <div>
            <h3 className="text-xs font-bold text-[var(--admin-text-muted)]">가져온 기록</h3>
            <ul className="mt-1 space-y-0.5 text-[var(--admin-text-muted)]">
              {state.records.map((r, i) => <li key={i} className="tabular-nums">{r.when} · {r.by} · 문의 {num(r.inquiries)}건 → 새 고객 {num(r.created)}명 · 갱신 {num(r.updated)}명{r.expired != null ? ` · 뺀 문의 ${num(r.expired)}건(보유 기간 지남 · 문의일 모름)` : ""}</li>)}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
