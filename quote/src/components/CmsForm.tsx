"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CollectionDef, FieldDef, SectionDef } from "@/lib/cms/schema";

type Rec = Record<string, unknown>;
const toInput = (f: FieldDef, v: unknown): string => {
  if (v == null) return "";
  if (f.type === "list") return Array.isArray(v) ? v.join("\n") : String(v);
  if (f.type === "json") return typeof v === "string" ? v : JSON.stringify(v, null, 2);
  if (f.type === "datetime") return String(v).replace(" ", "T").slice(0, 16);
  if (f.type === "date") return String(v).slice(0, 10);
  return String(v);
};

/**
 * 선택 칸: 저장 코드(pending · bank …) 대신 라벨을 보여 주고, 고르면 코드를 저장한다(목록 화면과 같은 라벨).
 * 선택지에 없는 값이 이미 들어 있으면(예전 데이터 등) 지우지 않고 그 값을 선택지로 함께 보여 준다.
 */
function SelectField({ f, value, onChange }: { f: FieldDef; value: string; onChange: (v: string) => void }) {
  const options = f.options ?? [];
  const known = options.some(([val]) => val === value);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full">
      {!options.some(([val]) => val === "") && <option value="">선택 안 함</option>}
      {value !== "" && !known && <option value={value}>{value} (목록에 없는 값)</option>}
      {options.map(([val, lab]) => <option key={val} value={val}>{lab}</option>)}
    </select>
  );
}

/**
 * 이미지 칸: 고른 파일을 바로 올리고(`/api/cms-files`) 돌려받은 파일 이름을 값으로 둔다. 문서에 반영되는 것은 ‘저장’을 누른 뒤다.
 * 크기 · 종류는 서버가 다시 본다(여기 검사는 미리 알리는 용도).
 */
const IMAGE_MAX = 4 * 1024 * 1024;
function ImageField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > IMAGE_MAX) { setErr("이미지는 4MB 이하만 올릴 수 있습니다"); return; }
    setBusy(true); setErr("");
    try {
      const res = await fetch("/api/cms-files", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || typeof j.name !== "string") { setErr(j.error ?? "이미지를 올리지 못했습니다"); return; }
      onChange(j.name);
    } catch { setErr("이미지를 올리지 못했습니다. 잠시 뒤 다시 해 주세요."); }
    finally { setBusy(false); }
  }
  return (
    <div className="flex flex-wrap items-start gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- 비공개 저장소의 이미지를 로그인 세션으로 읽는다(이미지 최적화 경로를 거치지 않는다) */}
      {value ? <img src={`/api/cms-files/${encodeURIComponent(value)}`} alt="올린 이미지 미리 보기" className="max-h-72 max-w-[240px] rounded-xl border border-[var(--admin-border)] object-contain" />
        : <div className="grid h-40 w-32 place-items-center rounded-xl border border-dashed border-[var(--admin-border)] text-xs text-[var(--admin-text-soft)]">이미지 없음</div>}
      <div className="flex flex-col gap-2">
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} disabled={busy} aria-label="이미지 파일 고르기" />
        {busy && <span className="text-xs text-[var(--admin-text-muted)]">올리는 중…</span>}
        {value && !busy && <button type="button" className="admin-btn admin-btn--light admin-btn--xs w-fit" onClick={() => onChange("")}><i className="ri-close-line" /> 이미지 빼기</button>}
        {err && <span className="text-xs text-[var(--admin-danger)]" role="alert">{err}</span>}
      </div>
    </div>
  );
}

/**
 * 여러 개를 골라 순서대로 두는 칸(picks): 고른 것은 위에서부터 순서대로 놓이고, 위 · 아래 단추로 순서를 바꾼다.
 * 선택지에 없는 값(지워진 항목)이 들어 있으면 지우지 않고 ‘목록에 없는 항목’으로 보여 준다 — 담당자가 보고 뺀다.
 */
function PicksField({ f, value, onChange }: { f: FieldDef; value: string[]; onChange: (v: string[]) => void }) {
  const options = f.options ?? [];
  const label = (id: string) => options.find(([k]) => k === id)?.[1] ?? `${id} (목록에 없는 항목)`;
  const rest = options.filter(([k]) => !value.includes(k));
  const move = (i: number, d: 1 | -1) => { const next = [...value]; [next[i], next[i + d]] = [next[i + d], next[i]]; onChange(next); };
  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ol className="divide-y divide-[var(--admin-border)] rounded-xl border border-[var(--admin-border)]">
          {value.map((id, i) => (
            <li key={id} className="flex items-center gap-2 px-3 py-2">
              <span className="num w-6 text-[var(--admin-text-soft)]">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{label(id)}</span>
              <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={i === 0} aria-label={`${label(id)} 위로`} onClick={() => move(i, -1)}><i className="ri-arrow-up-line" /></button>
              <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={i === value.length - 1} aria-label={`${label(id)} 아래로`} onClick={() => move(i, 1)}><i className="ri-arrow-down-line" /></button>
              <button type="button" className="admin-btn admin-btn--light admin-btn--xs" aria-label={`${label(id)} 빼기`} onClick={() => onChange(value.filter((x) => x !== id))}><i className="ri-close-line" /> 빼기</button>
            </li>
          ))}
        </ol>
      )}
      <select value="" aria-label={`${f.label} 더하기`} disabled={!rest.length} onChange={(e) => { if (e.target.value) onChange([...value, e.target.value]); }} className="w-full md:w-96">
        <option value="">{rest.length ? "더할 항목 고르기" : options.length ? "모두 골랐습니다" : "고를 항목이 없습니다"}</option>
        {rest.map(([val, lab]) => <option key={val} value={val}>{lab}</option>)}
      </select>
    </div>
  );
}

/** 섹션·필드 정의로 폼을 그리는 공용 에디터 (컬렉션 문서 / 설정 탭 공용) */
export function FieldGrid({ sections, value, onChange }: { sections: SectionDef[]; value: Rec; onChange: (k: string, v: unknown) => void }) {
  const [showPw, setShowPw] = useState(false);
  return (
    <>
      {sections.map((s) => (
        <section key={s.title} className="admin-card">
          <div className="admin-card__head"><h3>{s.title}</h3>{s.fields.some((f) => f.type === "password") && <button type="button" className="admin-btn admin-btn--light admin-btn--xs" onClick={() => setShowPw(!showPw)}>{showPw ? "값 숨기기" : "값 보기"}</button>}</div>
          <div className="admin-card__body grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {s.fields.map((f) => {
              if (f.showIf && String(value[f.showIf[0]] ?? "") !== f.showIf[1]) return null; // 다른 칸의 값에 따라 보이는 칸(값은 그대로 둔다)
              const v = value[f.name];
              const cls = f.full || ["textarea", "html", "list", "json"].includes(f.type) ? "md:col-span-2 xl:col-span-3" : "";
              // 고르는 칸도 label 로 감싸지 않는다(줄마다 단추가 있다)
              if (f.type === "picks") return (
                <div key={f.name} className={`block text-sm ${cls}`}>
                  <span className="admin-label mb-1 block">{f.label}</span>
                  <PicksField f={f} value={Array.isArray(v) ? v.map(String) : []} onChange={(x) => onChange(f.name, x)} />
                  {f.help && <span className="admin-help mt-1 block">{f.help}</span>}
                </div>
              );
              // 이미지 칸은 label 로 감싸지 않는다(미리 보기 그림을 눌렀을 때 파일 고르기가 열리지 않게)
              if (f.type === "image") return (
                <div key={f.name} className={`block text-sm ${cls}`}>
                  <span className="admin-label mb-1 block">{f.label}</span>
                  <ImageField value={toInput(f, v)} onChange={(x) => onChange(f.name, x)} />
                  {f.help && <span className="admin-help mt-1 block">{f.help}</span>}
                </div>
              );
              return (
                <label key={f.name} className={`block text-sm ${cls}`}>
                  <span className="admin-label mb-1 block">{f.label}</span>
                  {f.type === "boolean" ? (
                    <span className="inline-flex items-center gap-2"><input type="checkbox" checked={v === true || v === 1 || v === "1"} onChange={(e) => onChange(f.name, e.target.checked)} /> <span className="text-[var(--admin-text-muted)]">{v === true || v === 1 || v === "1" ? "사용" : "미사용"}</span></span>
                  ) : f.type === "select" ? (
                    <SelectField f={f} value={toInput(f, v)} onChange={(x) => onChange(f.name, x)} />
                  ) : ["textarea", "html", "list", "json"].includes(f.type) ? (
                    <textarea rows={f.rows ?? (f.type === "json" ? 6 : f.type === "html" ? 8 : 4)} value={toInput(f, v)} onChange={(e) => onChange(f.name, e.target.value)} className={`w-full ${f.type === "json" ? "font-mono text-xs" : ""}`} readOnly={f.readonly} />
                  ) : (
                    <input type={f.type === "password" && !showPw ? "password" : f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "datetime" ? "datetime-local" : "text"} value={toInput(f, v)} onChange={(e) => onChange(f.name, e.target.value)} className="w-full" readOnly={f.readonly} />
                  )}
                  {f.help && <span className="admin-help mt-0.5 block">{f.help}</span>}
                </label>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}

/** readOnly: 이 계정의 역할로는 고칠 수 없는 컬렉션(기준정보) → 칸을 잠그고 저장·삭제 버튼을 뺀다(서버도 403 으로 막는다) */
export default function CmsForm({ collection, item, readOnly = false }: { collection: CollectionDef; item: Rec | null; readOnly?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState<Rec>(() => { const v = { ...(item ?? collection.defaults ?? {}) }; delete v.__new; delete v.__seed; return v; });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const isNew = !item || !!item.__new; // 새 문서 화면은 기본값을 __new 표시와 함께 받는다
  async function save() {
    setBusy(true); setMsg(null);
    const res = await fetch(isNew ? `/api/cms/${collection.id}` : `/api/cms/${collection.id}/${encodeURIComponent(String(item!.id))}`, { method: isNew ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg(`저장 실패: ${j.error ?? res.statusText}`); return; }
    setMsg("저장됨");
    if (isNew) router.push(`/mng/cms/${collection.id}/${encodeURIComponent(String(j.id))}`);
    router.refresh();
  }
  async function remove() {
    if (!item || !confirm(`${collection.singular}을(를) 삭제할까요?`)) return;
    await fetch(`/api/cms/${collection.id}/${encodeURIComponent(String(item.id))}`, { method: "DELETE" });
    router.push(`/mng/cms/${collection.id}`); router.refresh();
  }
  return (
    <div className="space-y-4">
      <fieldset disabled={readOnly} className="contents"><FieldGrid sections={collection.sections} value={value} onChange={(k, v) => setValue((s) => ({ ...s, [k]: v }))} /></fieldset>
      {!readOnly && <div className="sticky bottom-0 flex items-center gap-2 rounded-2xl border border-[var(--admin-border)] bg-white/90 p-3 backdrop-blur">
        <button className="admin-btn admin-btn--primary" disabled={busy} onClick={save}><i className="ri-save-3-line" /> {isNew ? `${collection.singular} 등록` : "저장"}</button>
        {!isNew && !item!.__seed && <button className="admin-btn admin-btn--danger" disabled={busy} onClick={remove}><i className="ri-delete-bin-6-line" /> 삭제</button>}
        {msg && <span className="text-sm text-[var(--admin-text-muted)]">{msg}</span>}
        {!isNew && <span className="ml-auto text-xs text-[var(--admin-text-soft)]">ID {String(item!.id)} · 수정 {String(item!.updated_at ?? "-")}</span>}
      </div>}
    </div>
  );
}
