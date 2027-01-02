"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { costHref, type CostKind } from "@/components/CostTabs";
import ProductCodeChip from "@/components/ProductCodeChip";
import { useAutoCode, type AutoStatus } from "@/components/useAutoCode";
import { ITEM_LEN, REGION_LEN, cleanCode, cleanRegionCode, codeProblem, KIND_LABEL, regionProblem, validCode, type BoardItem, type BoardRegion, type CodeBoardData, type MasterKind } from "@/lib/products/codes";

/**
 * 기초데이터 · 상품 코드 화면의 편집 부분. 국가 → 지역 → 호텔 → 골프장 → 이동 순서로 코드를 적는다(2026-12-08 회의).
 * 형식 · 겹침 검사는 서버(`/api/product-codes`)가 하고, 여기서는 미리 알리기만 한다. 원가표(금액)는 이 화면에서 고치지 않는다.
 * 이미 등록된 줄의 코드 칸은 글자 수를 다 채우면 저절로 저장된다(`useAutoCode` — 2026-12-28 사용자 요청). 코드를 지울 때 · 국가만 바꿀 때 · 지역을 새로 등록할 때는 저장 단추를 누른다.
 */
type Result = { ok: boolean; error?: string };
async function send(body: unknown): Promise<Result> {
  try {
    const res = await fetch("/api/product-codes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return { ok: true };
    const j = (await res.json().catch(() => null)) as { error?: unknown } | null;
    return { ok: false, error: j?.error === "validation_error" ? "입력한 값을 확인해 주세요" : String(j?.error ?? res.status) };
  } catch { return { ok: false, error: "저장하지 못했습니다. 잠시 뒤 다시 해 주세요." }; }
}
/**
 * 코드 칸. region = 지역 코드(영문 3자), 아니면 호텔 · 골프장 · 이동 코드(영문 · 숫자 2자).
 * 예전 규칙으로 저장된 더 긴 값은 그대로 보여 주고(잘라서 다른 코드로 보이지 않게) 고칠 때부터 길이를 맞춘다.
 * onEnter — 코드 칸에서 Enter 를 누르면 그 줄을 저장한다(빈 칸으로 코드를 지울 때처럼 저절로 저장되지 않는 값도 단추 없이 저장할 수 있게).
 */
const CodeInput = ({ value, onChange, label, placeholder = "코드", onEnter, region = false }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; onEnter?: () => void; region?: boolean }) => (
  <input value={value} onChange={(e) => onChange((region ? cleanRegionCode(e.target.value) : cleanCode(e.target.value)).slice(0, region ? REGION_LEN : ITEM_LEN))} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter?.(); } }} aria-label={label} placeholder={placeholder} spellCheck={false} autoComplete="off" className="w-20 text-center font-mono font-bold uppercase tracking-wide" />
);
const Msg = ({ r, wait = false }: { r: Result | null; wait?: boolean }) => (wait ? <span role="status" className="text-xs text-[var(--admin-text-muted)]">저장 중…</span> : r ? <span role="status" className={`text-xs ${r.ok ? "text-[var(--admin-success)]" : "text-[var(--admin-danger)]"}`}>{r.ok ? "저장됨" : r.error}</span> : null);
/** 그 줄에 보일 말: 형식이 틀리면 그 이유, 아니면 자동 저장의 결과, 그것도 없으면 저장 단추의 결과 */
const shownOf = (problem: string | null, auto: AutoStatus, res: Result | null): Result | null =>
  problem ? { ok: false, error: problem } : auto.kind === "saved" ? { ok: true } : auto.kind === "error" ? { ok: false, error: auto.error } : res;

function RegionRow({ r, countries, same }: { r: BoardRegion; countries: string[]; same: string[] }) {
  const router = useRouter();
  const [country, setCountry] = useState(r.country);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const body = (code: string) => ({ action: "region", ...(r.id ? { id: r.id } : { name: r.name }), country, code });
  // 등록된 지역만 저절로 저장한다(그 줄의 국가와 함께 — Enter · 저장 단추와 같은 저장). 미등록 지역은 ‘지역 등록’을 눌러야 등록된다
  const auto = useAutoCode(r.code, {
    complete: (v) => r.registered && !!r.id && !!country && v.length === REGION_LEN && !regionProblem(v),
    save: (code) => send(body(code)),
    onSaved: () => router.refresh(),
  });
  const { code } = auto;
  const dirty = !r.registered || country !== r.country || code !== auto.saved;
  const problem = regionProblem(code);
  async function save() {
    setBusy(true);
    const out = await send(body(code));
    setBusy(false); setRes(out);
    if (out.ok) { auto.mark(code); router.refresh(); }
  }
  const blocked = busy || auto.busy || !dirty || !!problem || !country;
  async function link() {
    if (!r.near) return;
    setBusy(true);
    const out = await send({ action: "link", id: r.near.id, name: r.name });
    setBusy(false); setRes(out);
    if (out.ok) router.refresh();
  }
  const done = r.items ? `${r.coded}/${r.items}` : "-";
  return (
    <tr>
      <td>
        <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label={`${r.name} 국가`} className="w-28">
          {!countries.includes(country) && <option value={country}>{country ? `${country} (미등록 국가)` : "국가 선택"}</option>}
          {countries.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </td>
      <td>
        <span className="font-bold text-[var(--admin-text-strong)]">{r.name}</span>
        {!r.registered && <span className="admin-chip admin-chip--warning ml-2" title="원가표 · 여행상품에서 쓰고 있지만 지역 관리에 등록되지 않은 이름입니다. 등록해야 지역 코드가 붙습니다">미등록</span>}
        {r.registered && !r.active && <span className="admin-chip admin-chip--gray ml-2">미사용</span>}
        {r.near && (
          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--admin-text-muted)]">
            지역 관리에 ‘{r.near.name}’{r.near.code ? `(${r.near.code})` : ""}가 등록돼 있습니다. 같은 지역이면
            <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={busy} onClick={link} title={`지역 관리의 ‘${r.near.name}’ 이름을 원가표 · 여행상품이 쓰는 ‘${r.name}’로 맞춥니다. 국가 · 코드는 그대로 둡니다`}>‘{r.name}’로 잇기</button>
          </span>
        )}
        {same.length > 0 && <span className="ml-2 text-xs text-[var(--admin-danger)]" title="지역 코드가 같으면 두 지역의 상품 코드가 구분되지 않습니다. 한쪽을 바꿔 주세요">같은 코드: {same.join(", ")}</span>}
        {r.registered && !r.code && r.slug && <span className="ml-2 text-xs text-[var(--admin-text-soft)]" title="지금 슬러그는 지역 코드 형식(영문 3자)이 아니라 코드로 쓰지 않습니다. 코드 칸에 영문 3자를 적어 저장하면 바뀝니다">슬러그 {r.slug}</span>}
      </td>
      <td><CodeInput region value={code} onChange={(v) => { setRes(null); auto.type(v); }} label={`${r.name} 지역 코드`} onEnter={() => { if (!blocked) void save(); }} /></td>
      <td className="num">{r.hotels}</td><td className="num">{r.courses}</td><td className="num">{r.vehicles}</td>
      <td className="num" title="이 지역의 호텔 · 골프장 · 이동 가운데 코드를 적은 수">{done}</td>
      <td className="num">{r.products}</td>
      <td className="whitespace-nowrap">
        <span className="inline-flex items-center gap-2">
          <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={blocked} onClick={save} title={problem ?? (!country ? "국가를 먼저 고르세요" : undefined)}>{r.registered ? "저장" : "지역 등록"}</button>
          <Link href={`/mng/products/codes?region=${encodeURIComponent(r.name)}#items`} className="text-xs font-semibold text-[var(--admin-primary)] hover:underline">호텔 · 골프장 코드</Link>
          <Msg r={shownOf(problem, auto.status, res)} wait={auto.busy} />
        </span>
      </td>
    </tr>
  );
}

function NewRegionRow({ countries }: { countries: string[] }) {
  const router = useRouter();
  const [f, setF] = useState({ country: countries.length === 1 ? countries[0] : "", name: "", code: "" });
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const problem = regionProblem(f.code);
  async function add() {
    setBusy(true);
    const out = await send({ action: "region", name: f.name.trim(), country: f.country, code: f.code });
    setBusy(false); setRes(out);
    if (out.ok) { setF({ ...f, name: "", code: "" }); router.refresh(); }
  }
  const blocked = busy || !f.country || !f.name.trim() || !!problem;
  return (
    <tr className="bg-[var(--admin-surface-muted)]">
      <td><select value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} aria-label="새 지역의 국가" className="w-28"><option value="">국가 선택</option>{countries.map((c) => <option key={c} value={c}>{c}</option>)}</select></td>
      <td><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="새 지역 이름" placeholder="새 지역 이름" maxLength={40} className="w-44" /></td>
      <td><CodeInput region value={f.code} onChange={(v) => setF({ ...f, code: v })} label="새 지역 코드" onEnter={() => { if (!blocked) void add(); }} /></td>
      <td colSpan={5} className="text-xs text-[var(--admin-text-soft)]">국가를 고르고 지역 이름과 코드(영문 3자)를 적습니다. 코드는 나중에 적어도 됩니다.</td>
      <td className="whitespace-nowrap"><span className="inline-flex items-center gap-2"><button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={blocked} onClick={add}><i className="ri-add-line" /> 지역 추가</button><Msg r={problem ? { ok: false, error: problem } : res} /></span></td>
    </tr>
  );
}

function ItemRow({ kind, it, showRegion }: { kind: MasterKind; it: BoardItem; showRegion: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const body = (code: string) => ({ action: "code", kind, id: it.id, code });
  const auto = useAutoCode(it.code ?? "", {
    complete: (v) => v.length === ITEM_LEN && !codeProblem(v),
    save: (code) => send(body(code)),
    onSaved: () => router.refresh(),
  });
  const { code } = auto;
  const problem = codeProblem(code);
  /** 저장 단추 · Enter — 칸을 비워 코드를 지울 때와 자동 저장이 되지 않았을 때 쓴다 */
  async function save() {
    setBusy(true);
    const out = await send(body(code));
    setBusy(false); setRes(out);
    if (out.ok) { auto.mark(code); router.refresh(); }
  }
  const blocked = busy || auto.busy || code === auto.saved || !!problem;
  return (
    <tr>
      <td><span className="font-semibold text-[var(--admin-text-strong)]">{it.name}</span>{it.shared.length > 0 && <span className="ml-2 text-xs text-[var(--admin-warning)]" title="같은 지역에서 같은 코드를 쓰는 항목입니다. 일부러 같은 코드를 쓰는 것이 아니면 바꿔 주세요">같은 코드: {it.shared.join(", ")}</span>}{it.clash.length > 0 && <span className="ml-2 text-xs text-[var(--admin-warning)]" title="나눠 묵는 호텔 · 여러 곳을 도는 골프장은 코드 앞글자만 상품 코드에 들어갑니다. 같은 지역에서 앞글자가 같으면 그 자리에서 서로 구분되지 않습니다. 저장은 되지만, 구분하려면 한쪽의 앞글자를 바꿔 주세요">앞글자 겹침: {it.clash.join(", ")}</span>}</td>
      {showRegion && <td className="text-[var(--admin-text-muted)]">{it.region}</td>}
      <td><CodeInput value={code} onChange={(v) => { setRes(null); auto.type(v); }} label={`${it.name} 코드`} onEnter={() => { if (!blocked) void save(); }} /></td>
      <td className="num" title="이 항목을 쓰는 여행상품 수 — 쓰는 여행상품마다 이 코드(여러 곳이면 앞글자)가 상품 코드에 들어갑니다">{it.used}{it.used > 0 && !validCode(it.code) ? <span className="admin-chip admin-chip--warning ml-2">코드 필요</span> : null}</td>
      <td className="whitespace-nowrap"><span className="inline-flex items-center gap-2"><button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={blocked} onClick={save}>저장</button><Msg r={shownOf(problem, auto.status, res)} wait={auto.busy} /></span></td>
    </tr>
  );
}

function ItemTable({ step, kind, items, region, hint }: { step: number; kind: MasterKind; items: BoardItem[]; region: string; hint: string }) {
  const tab: CostKind = kind === "hotel" ? "hotels" : kind === "golf" ? "golf" : "vehicles";
  return (
    <section className="admin-card">
      <div className="admin-card__head">
        <div><h2>{step}. {KIND_LABEL[kind]} 코드{region ? <span className="ml-2 text-sm font-semibold text-[var(--admin-text-muted)]">{region}</span> : null}</h2><p className="admin-card__desc">{hint}</p></div>
        <Link href={costHref(tab, region || undefined)} className="admin-btn admin-btn--light admin-btn--xs" title="새로 등록하거나 요금을 고치는 화면"><i className="ri-add-line" /> {KIND_LABEL[kind].replace(/\(.*\)/, "")} 등록 · 원가표</Link>
      </div>
      <div className="admin-card__body admin-card__body--flush overflow-x-auto">
        <table className="admin-table">
          <thead><tr><th>이름</th>{!region && <th>지역</th>}<th>코드</th><th className="num">쓰는 여행상품</th><th></th></tr></thead>
          <tbody>
            {items.map((it) => <ItemRow key={it.id} kind={kind} it={it} showRegion={!region} />)}
            {!items.length && <tr><td colSpan={region ? 4 : 5} className="py-6 text-center text-sm text-[var(--admin-text-muted)]">{region ? `${region}에 등록된 ${KIND_LABEL[kind].replace(/\(.*\)/, "")}이(가) 없습니다.` : "등록된 항목이 없습니다."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function CodeBoard({ data, region }: { data: CodeBoardData; region: string }) {
  const countries = data.countries.filter((c) => c.active).map((c) => c.name);
  const regionNames = data.regions.map((r) => r.name);
  const inRegion = <T extends { region: string }>(list: T[]) => (region ? list.filter((x) => x.region === region) : list);
  const products = inRegion(data.products);
  const tab = (r: string) => `rounded-xl border px-3 py-1.5 font-semibold ${r === region ? "border-[var(--admin-primary)] bg-[var(--admin-primary-soft)] text-[var(--admin-primary)]" : "border-[var(--admin-border)] bg-white text-[var(--admin-text-muted)] hover:border-[var(--admin-border-strong)]"}`;
  return (
    <>
      <section className="admin-card">
        <div className="admin-card__head">
          <div><h2>1 · 2. 국가 › 지역</h2><p className="admin-card__desc">지역은 국가 아래에 등록합니다. 지역 코드는 공항 코드처럼 <b>영문 3자</b>로 적습니다(예: 다카마쓰 TAK) — 상품 코드의 첫 자리입니다. 등록된 지역은 세 글자를 다 적으면 <b>저절로 저장</b>됩니다.</p></div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-[var(--admin-text-muted)]">등록된 국가: {countries.length ? countries.join(" · ") : "없음"}</span>
            <Link href="/mng/cms/taxonomy-countries" className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-earth-line" /> 국가 관리</Link>
            <Link href="/mng/cms/taxonomy-regions" className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-map-pin-line" /> 지역 관리</Link>
          </div>
        </div>
        <div className="admin-card__body admin-card__body--flush overflow-x-auto">
          <table className="admin-table">
            <thead><tr><th>국가</th><th>지역</th><th>지역 코드</th><th className="num">호텔</th><th className="num">골프장</th><th className="num">이동</th><th className="num">코드 등록</th><th className="num">여행상품</th><th></th></tr></thead>
            <tbody>
              {data.regions.map((r) => <RegionRow key={`${r.id ?? r.name}:${r.country}`} r={r} countries={countries} same={r.code ? data.regions.filter((o) => o !== r && o.code === r.code).map((o) => o.name) : []} />)}
              {!data.regions.length && <tr><td colSpan={9} className="py-6 text-center text-sm text-[var(--admin-text-muted)]">등록된 지역이 없습니다. 아래에서 지역을 추가하세요.</td></tr>}
              <NewRegionRow countries={countries} />
            </tbody>
          </table>
        </div>
      </section>

      <nav id="items" className="flex scroll-mt-4 flex-wrap items-center gap-1.5 text-sm" aria-label="지역 선택">
        <span className="mr-1 font-bold text-[var(--admin-text-muted)]"><i className="ri-map-pin-2-fill text-[var(--admin-primary)]" /> 지역을 고른 뒤 호텔 · 골프장 · 이동 코드를 적습니다 — 두 글자를 다 적으면 저절로 저장됩니다(지울 때는 칸을 비우고 저장)</span>
        {["", ...regionNames].map((r) => <Link key={r || "all"} href={r ? `/mng/products/codes?region=${encodeURIComponent(r)}#items` : "/mng/products/codes#items"} className={tab(r)}>{r || "전체"}</Link>)}
      </nav>
      <ItemTable step={3} kind="hotel" items={inRegion(data.hotels)} region={region} hint="호텔마다 영문 · 숫자 2자(예: SK). 상품 코드에는 코드 + 박수로 들어갑니다(3박 → SK03). 나눠 묵는 여행상품은 호텔마다 앞글자 + 박수(S2J1)라 같은 지역 호텔의 앞글자가 겹치지 않게 적으세요(겹치면 그 줄에 ‘앞글자 겹침’으로 표시됩니다)." />
      <ItemTable step={4} kind="golf" items={inRegion(data.courses)} region={region} hint="골프장마다 영문 · 숫자 2자(예: SG). 골프장이 여러 곳인 여행상품은 골프장마다 앞글자를 이어 붙이므로(SH · EH · MG → SEM) 같은 지역 골프장의 앞글자가 겹치지 않게 적으세요(겹치면 그 줄에 ‘앞글자 겹침’으로 표시됩니다)." />
      <ItemTable step={5} kind="vehicle" items={inRegion(data.vehicles)} region={region} hint="차량 규칙(전용 차량 · 셔틀 · 렌터카)마다 영문 · 숫자 2자(예: MV). 박수만 다른 같은 차량은 같은 코드를 적어도 됩니다." />

      <section className="admin-card">
        <div className="admin-card__head">
          <div><h2>상품 코드{region ? <span className="ml-2 text-sm font-semibold text-[var(--admin-text-muted)]">{region}</span> : null}</h2><p className="admin-card__desc">여행상품의 구성(항공(현지착) · 지역 · 호텔과 박수 · 골프장 · 이동)으로 자동으로 만든 코드입니다. 손으로 적지 않습니다. 칸에 마우스를 올리면 어느 기초데이터에서 온 코드인지 보입니다.</p></div>
          <span className="text-xs text-[var(--admin-text-muted)]">완성 {products.filter((p) => p.code.complete).length} / {products.length}</span>
        </div>
        <div className="admin-card__body admin-card__body--flush overflow-x-auto">
          <table className="admin-table">
            <thead><tr><th>지역</th><th>상품군 › 여행상품</th><th>유형</th><th>상품 코드</th><th>빠진 코드</th></tr></thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{p.region}</td>
                  <td><span className="block text-xs text-[var(--admin-text-soft)]">{p.group}</span><Link href={`/mng/products/${encodeURIComponent(p.id)}`} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{p.name}</Link></td>
                  <td className="whitespace-nowrap"><span className={`admin-chip ${p.land ? "admin-chip--success" : ""}`}>{p.land ? "현지착" : "항공 포함"}</span></td>
                  <td className="whitespace-nowrap"><ProductCodeChip code={p.code} /></td>
                  <td className="text-xs text-[var(--admin-text-muted)]">{p.code.missing.length ? p.code.missing.join(" · ") : "-"}</td>
                </tr>
              ))}
              {!products.length && <tr><td colSpan={5} className="py-6 text-center text-sm text-[var(--admin-text-muted)]">{region ? `${region}에 여행상품이 없습니다.` : "여행상품이 없습니다."}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
