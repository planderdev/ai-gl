"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { KIND_LABEL, type ApplyChoice, type Candidate, type ItemPlan, type RateDoc, type RateKind } from "@/lib/convert/rate-doc";

/**
 * 요금표 변환기 화면(2027-01-02 사용자 요청). 올리기 → 변환표 미리 보기(무엇이 얼마나 바뀌는지) → 넣을 기록을 고르고 반영.
 * 미리 보기는 저장하지 않는다. 반영은 고른 기록에 받은 값만 넣는다(이름 · 지역 · 코드 · 다른 날의 요금은 그대로).
 */
interface Preview { doc: RateDoc; plans: ItemPlan[]; candidates: Record<RateKind, Candidate[]>; regions: string[]; warnings: string[]; via: string }
interface Pick { on: boolean; kind: RateKind; targets: string[]; create: boolean; region: string }
const VIA: Record<string, string> = { excel: "일자별 요금표(규칙 변환)", json: "변환표(JSON)", ai: "AI 변환" };
const won = (n: number) => n.toLocaleString("ko-KR");

export default function RateConverter({ ai, region }: { ai: { ready: boolean; note: string }; region?: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [needsAi, setNeedsAi] = useState(false);
  const [pv, setPv] = useState<Preview | null>(null);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [text, setText] = useState("");
  const [done, setDone] = useState<string[] | null>(null);

  const show = (p: Preview) => {
    setPv(p); setDone(null);
    setPicks(p.plans.map((pl) => ({ on: !!pl.match, kind: pl.kind, targets: pl.match ? [pl.match.id] : [], create: false, region: pl.region || region || "" })));
  };
  async function send(body: FormData | string) {
    setErr(null); setNeedsAi(false); setDone(null); setBusy("변환하는 중…");
    const res = await fetch("/api/convert", typeof body === "string" ? { method: "POST", headers: { "Content-Type": "application/json" }, body } : { method: "POST", body }).catch(() => null);
    setBusy("");
    if (!res) { setErr("서버에 닿지 못했습니다. 다시 시도해 주세요."); return; }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error === "validation_error" ? "변환표의 형식이 맞지 않습니다" : j.error ?? res.statusText); setNeedsAi(!!j.needsAi); if (j.issues) setErr(`${j.error} — ${(j.issues as { path: (string | number)[]; message: string }[]).slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join(" / ")}`); return; }
    show(j as Preview);
  }
  const upload = (useAi: boolean) => {
    const f = fileRef.current?.files?.[0];
    if (!f) { setErr("파일을 골라 주세요."); return; }
    const fd = new FormData(); fd.set("file", f); if (useAi) fd.set("ai", "1");
    void send(fd);
  };
  const pasteJson = () => { try { JSON.parse(text); } catch { setErr("붙여 넣은 글이 JSON 이 아닙니다."); return; } void send(text); };
  const setPick = (i: number, patch: Partial<Pick>) => setPicks(picks.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  async function apply() {
    if (!pv) return;
    const choices: ApplyChoice[] = picks.flatMap((p, i) => (p.on ? [{ index: i, kind: p.kind, targets: p.create ? [] : p.targets, ...(p.create ? { create: true, region: p.region } : {}) }] : []));
    if (!choices.length) { setErr("반영할 줄을 하나 이상 골라 주세요."); return; }
    const lack = choices.find((c) => !c.create && !c.targets.length);
    if (lack) { setErr(`‘${pv.plans[lack.index].name}’을 넣을 기록을 고르거나 ‘새로 만들기’를 골라 주세요.`); return; }
    if (!window.confirm(`${choices.length}줄을 원가표에 반영합니다. 이 원가표를 쓰는 여행상품의 원가가 바로 바뀝니다. 계속할까요?`)) return;
    setErr(null); setBusy("반영하는 중…");
    const res = await fetch("/api/convert/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doc: pv.doc, choices }) }).catch(() => null);
    setBusy("");
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) { setErr(j.error ?? "반영하지 못했습니다."); return; }
    setDone((j.applied as { kind: RateKind; name: string; created: boolean }[]).map((a) => `${KIND_LABEL[a.kind]} · ${a.name}${a.created ? " (새로 만듦)" : ""}`));
    setPv(null); router.refresh();
  }

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <h2 className="text-base font-bold text-[var(--admin-text-strong)]"><i className="ri-upload-2-line mr-1 text-[var(--admin-primary)]" />1. 받은 요금표 올리기</h2>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept=".xlsx,.xlsm,.json,.jpg,.jpeg,.png,.webp,.pdf" className="max-w-full text-sm" />
          <button type="button" className="btn" disabled={!!busy} onClick={() => upload(false)}>변환해서 미리 보기</button>
          {needsAi && ai.ready && <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => upload(true)}>AI 로 변환</button>}
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--admin-text-muted)]">
          <li><b>일자별 요금표 엑셀</b>(시트마다 날짜 · 요일 · 요금이 하루 한 줄) — 규칙으로 바로 바꿉니다. 연도는 적힌 요일과 맞는 해로 읽고, 값은 고치지 않습니다.</li>
          <li><b>이미지 · PDF · 다른 양식의 엑셀</b> — AI 가 변환표로 옮깁니다. {ai.ready ? "지금 쓸 수 있습니다. 올린 파일은 AI 사업자에게 전달되고 이 시스템에는 저장하지 않습니다." : ai.note}</li>
          <li><b>변환표(JSON)</b> — 파일로 올리거나 아래에 붙여 넣습니다. 숙박 + 골프가 한 값으로 묶인 패키지 요금은 호텔 몫과 골프장 몫으로 나눈 변환표로 넣습니다.</li>
        </ul>
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-[var(--admin-primary)]">변환표(JSON) 붙여 넣기</summary>
          <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} className="mt-2 w-full font-mono text-xs" placeholder={'{"version":1,"items":[{"kind":"golf","name":"…","periods":[{"from":"2027-01-01","to":"2027-03-31","weekday":0,"weekend":0,"holiday":0}]}]}'} />
          <button type="button" className="btn-ghost mt-2" disabled={!!busy || !text.trim()} onClick={pasteJson}>이 변환표로 미리 보기</button>
        </details>
        {busy && <p className="text-sm text-[var(--admin-text-muted)]" aria-live="polite"><i className="ri-loader-4-line animate-spin" /> {busy}</p>}
        {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
        {done && <div className="rounded-xl bg-[var(--admin-success-soft,#ecfdf5)] p-3 text-sm"><b>원가표에 반영했습니다.</b><ul className="mt-1 list-disc pl-5">{done.map((d, i) => <li key={i}>{d}</li>)}</ul></div>}
      </section>

      {pv && (
        <section className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--admin-text-strong)]"><i className="ri-table-line mr-1 text-[var(--admin-primary)]" />2. 넣을 곳 확인 <span className="ml-1 text-xs font-normal text-[var(--admin-text-muted)]">{VIA[pv.via] ?? pv.via}{pv.doc.source ? ` · ${pv.doc.source}` : ""} · {pv.plans.length}줄</span></h2>
            <button type="button" className="btn" disabled={!!busy} onClick={apply}>고른 줄 원가표에 반영</button>
          </div>
          {!!pv.warnings.length && <ul className="list-disc space-y-0.5 rounded-xl bg-[var(--admin-warning-soft)] p-3 pl-7 text-sm text-[var(--admin-warning-hover)]">{pv.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
          {!!pv.doc.notes?.length && <details className="rounded-xl bg-[var(--admin-surface-muted)] p-3 text-sm" open><summary className="cursor-pointer font-semibold">요금 칸에 넣지 못한 내용 {pv.doc.notes.length}건(사람이 확인)</summary><ul className="mt-1 list-disc space-y-0.5 pl-5">{pv.doc.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></details>}
          <ul className="space-y-3">
            {pv.plans.map((pl, i) => { const p = picks[i]; if (!p) return null; const list = pv.candidates[p.kind]; return (
              <li key={i} className={`rounded-2xl border p-3 text-sm ${p.on ? "border-[var(--admin-primary)]" : "border-[var(--admin-border)] opacity-70"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 font-bold text-[var(--admin-text-strong)]"><input type="checkbox" checked={p.on} onChange={(e) => setPick(i, { on: e.target.checked })} /> {pl.name}</label>
                  <select value={p.kind} onChange={(e) => setPick(i, { kind: e.target.value as RateKind, targets: [], create: false })} aria-label="종류" className="w-24">{(Object.keys(KIND_LABEL) as RateKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
                  <span className="text-[var(--admin-text-muted)]">→</span>
                  <select value={p.create ? "__new" : p.targets[0] ?? ""} onChange={(e) => (e.target.value === "__new" ? setPick(i, { create: true, targets: [] }) : setPick(i, { create: false, targets: e.target.value ? [e.target.value, ...p.targets.slice(1).filter((x) => x !== e.target.value)] : [] }))} aria-label="넣을 기록" className="min-w-56 max-w-full">
                    <option value="">넣을 기록 고르기</option>
                    {list.map((c) => <option key={c.id} value={c.id}>{c.region} · {c.name}{c.code ? ` (${c.code})` : ""}</option>)}
                    <option value="__new">＋ 새로 만들기</option>
                  </select>
                  {p.create && <select value={p.region} onChange={(e) => setPick(i, { region: e.target.value })} aria-label="새 기록의 지역" className="w-36"><option value="">지역 고르기</option>{pv.regions.map((r) => <option key={r} value={r}>{r}</option>)}</select>}
                  {!p.create && !!p.targets.length && (
                    <select value="" onChange={(e) => e.target.value && setPick(i, { targets: [...p.targets, e.target.value] })} aria-label="같은 표를 넣을 기록 더하기" className="w-44"><option value="">＋ 다른 기록에도 넣기</option>{list.filter((c) => !p.targets.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.region} · {c.name}</option>)}</select>
                  )}
                </div>
                {p.targets.length > 1 && <p className="mt-1 text-xs text-[var(--admin-text-muted)]">함께 넣는 기록: {p.targets.slice(1).map((id) => { const c = list.find((x) => x.id === id); return <button key={id} type="button" className="mr-1 rounded-lg border border-[var(--admin-border)] px-1.5 py-0.5" onClick={() => setPick(i, { targets: p.targets.filter((x) => x !== id) })}>{c?.name ?? id} ✕</button>; })}</p>}
                {!pl.match && !p.create && !p.targets.length && <p className="mt-1 text-xs text-[var(--admin-warning-hover)]">이름으로 맞는 기록을 찾지 못했습니다 — 넣을 기록을 고르거나 새로 만들기를 고르세요.</p>}
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-[var(--admin-text)]">
                  {pl.dates && <span><b>일자별 요금</b> {pl.dates.from} ~ {pl.dates.to} · {pl.dates.total}일 (새로 {pl.dates.added} · 바뀜 {pl.dates.changed} · 같음 {pl.dates.same})</span>}
                  {pl.periods && <span><b>기간 요금</b> {pl.periods.total}줄 (새로 {pl.periods.added} · 바꿈 {pl.periods.replaced}){pl.periods.styles.length ? ` · 스타일: ${pl.periods.styles.join(", ")}` : ""}</span>}
                  {!!pl.seasons && <span><b>시즌 요금</b> {pl.seasons}줄</span>}
                  {pl.weekday && <span><b>요일 단가</b> {pl.weekday.text}{pl.weekday.changed ? "" : " (지금과 같음)"}</span>}
                </div>
                {!!pl.sample.length && <p className="mt-1 font-mono text-xs text-[var(--admin-text-muted)]">{pl.sample.map((s) => `${s.date.slice(5)}(${s.weekday}) ${s.before == null ? "" : `${won(s.before)}→`}${won(s.value)}`).join("  ")}{pl.dates && pl.dates.added + pl.dates.changed > pl.sample.length ? "  …" : ""}</p>}
                {pl.memo && <p className="mt-1 whitespace-pre-line text-xs text-[var(--admin-text-muted)]"><b>메모에 덧붙임:</b> {pl.memo}</p>}
                {!!pl.warnings.length && <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-[var(--admin-warning-hover)]">{pl.warnings.map((w, k) => <li key={k}>{w}</li>)}</ul>}
              </li>); })}
          </ul>
          <p className="text-xs text-[var(--admin-text-muted)]">반영하면 고른 기록에 <b>받은 값만</b> 들어갑니다. 이름 · 지역 · 코드, 이 표에 없는 날의 일자별 요금과 다른 기간 요금은 그대로입니다. 틀려 보이는 날도 고치지 않고 받은 값 그대로 넣습니다.</p>
        </section>
      )}
    </div>
  );
}
