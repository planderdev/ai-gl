"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GolfCourse, Hotel, Settings, VehicleRule, WeekdayRates } from "@/types";
import { WEEKDAYS } from "@/lib/format";
import { useAutoCode, type SaveResult } from "@/components/useAutoCode";
import { ITEM_LEN, cleanCode, codeProblem, type MasterKind } from "@/lib/products/codes";

const emptyRates = (v = 0): WeekdayRates => ({ 0: v, 1: v, 2: v, 3: v, 4: v, 5: v, 6: v });

async function post(url: string, body: unknown, method = "POST") {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error === "validation_error" ? j.issues?.map((i: { path: string[]; message: string }) => `${i.path.join(".")}: ${i.message}`).join(", ") : j.error ?? res.statusText); }
  return res.json();
}
function useSave() {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const run = async (fn: () => Promise<unknown>) => { try { await fn(); setMsg("저장됨"); router.refresh(); } catch (e) { setMsg(`오류: ${(e as Error).message}`); } };
  return { run, msg };
}

/** 요일별 단가 칸 위에는 요일 글자 한 줄(leading-4)이 있다. 같은 줄의 이름 · 코드 · 지역 · 단추를 그만큼 내려 입력 칸끼리 높이를 맞춘다(칸이 옆으로 놓이는 넓은 화면에서만) */
const ROW_TOP = "md:mt-4";

/**
 * 요일별 단가 일곱 칸. 요일은 칸 위에 적고, 자리가 넓으면 한 줄(7칸) · 좁으면 4칸 · 2칸으로 접힌다(화면 폭이 아니라 이 칸이 놓인 자리의 폭을 본다).
 * 여섯 자리 금액(차량 원 단가)까지 잘리지 않게 안쪽 여백을 줄이고 숫자 증감 단추를 감춘다 — 위아래 화살표 키는 그대로 된다.
 * 칸 폭에 위 한도(76px · 96px)를 둔 것은 자리 폭이 다른 줄(항목 줄과 ‘새 항목’ 줄)끼리 요일 칸이 어긋나지 않게 하려는 것이다.
 */
function RatesRow({ rates, onChange, unit }: { rates: WeekdayRates; onChange: (r: WeekdayRates) => void; unit: string }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-[repeat(2,minmax(0,96px))] gap-x-1 gap-y-1.5 @[17rem]:grid-cols-[repeat(4,minmax(0,96px))] @[29rem]:grid-cols-[repeat(7,minmax(0,76px))]">
        {WEEKDAYS.map((w, i) => (
          <label key={w} className={`min-w-0 text-xs ${i === 0 ? "text-red-500" : i === 6 ? "text-blue-600" : ""}`}>
            <span className="block text-center leading-4">{w}</span>
            <input type="number" value={rates[i as 0]} onChange={(e) => onChange({ ...rates, [i]: Number(e.target.value) })} className="w-full min-w-0 !px-1.5 text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" title={unit} />
          </label>
        ))}
      </div>
    </div>
  );
}

const toLines = (r?: Record<string, number>) => Object.entries(r ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([d, v]) => `${d} ${v}`).join("\n");
const fromLines = (text: string) => Object.fromEntries(text.split("\n").map((l) => l.trim().match(/^(\d{4}-\d{2}-\d{2})[\s=:,]+([\d,]+)/)).filter((m): m is RegExpMatchArray => !!m).map((m) => [m[1], Number(m[2].replace(/,/g, ""))]));

/** 상품 코드에 들어가는 코드 칸(영문 대문자 · 숫자 2자). 형식은 서버가 다시 본다. 예전 규칙으로 저장된 더 긴 값은 그대로 보여 주고 고칠 때부터 길이를 맞춘다 */
const CodeBox = ({ value, onChange, title }: { value: string; onChange: (v: string) => void; title: string }) => (
  <input value={value} onChange={(e) => onChange(cleanCode(e.target.value).slice(0, ITEM_LEN))} placeholder="코드" title={title} aria-label={title} spellCheck={false} className="w-full text-center font-mono font-bold uppercase" />
);
/** 코드만 고치는 저장(단가 · 이름은 건드리지 않는다) — 기초데이터 화면과 같은 주소 */
const saveCode = (kind: MasterKind, id: string, code: string): Promise<SaveResult> =>
  post("/api/product-codes", { action: "code", kind, id, code }).then((): SaveResult => ({ ok: true }), (e: Error): SaveResult => ({ ok: false, error: e.message }));
/**
 * 이미 등록된 항목의 코드 칸 — 두 글자를 다 적으면 **코드만** 바로 저장한다(2026-12-28 사용자 요청. 이름 · 지역 · 단가는 그 줄의 저장 단추로).
 * 적은 값은 그 줄의 초안에도 넣어(onChange) 저장 단추가 같은 코드를 보낸다. 코드를 지울 때는 칸을 비우고 그 줄의 저장을 누른다.
 * 아래 한 줄은 저장 결과를 알리는 자리다. 줄 높이가 흔들리지 않게 늘 자리를 잡아 둔다.
 */
function AutoCodeBox({ kind, id, saved, value, title, onChange }: { kind: MasterKind; id: string; saved: string; value: string; title: string; onChange: (v: string) => void }) {
  const router = useRouter();
  const auto = useAutoCode(saved, { initial: value, follow: false, complete: (v) => v.length === ITEM_LEN && !codeProblem(v), save: (code) => saveCode(kind, id, code), onSaved: () => router.refresh() });
  const st = auto.status;
  const half = auto.code.length > 0 && auto.code.length < ITEM_LEN;
  const note = st.kind === "saving" ? { text: "저장 중…", tone: "text-neutral-500", tip: "" }
    : st.kind === "saved" ? { text: "코드 저장됨", tone: "text-[var(--admin-success)]", tip: "코드만 저장했습니다. 이름 · 지역 · 요금을 고쳤으면 이 줄의 저장을 누르세요" }
    : st.kind === "error" ? { text: "저장 안 됨", tone: "text-[var(--admin-danger)]", tip: st.error }
    : half ? { text: `${ITEM_LEN}자`, tone: "text-neutral-400", tip: `영문 · 숫자 ${ITEM_LEN}자를 다 적으면 저장됩니다` } : null;
  return (
    <>
      <CodeBox value={auto.code} title={title} onChange={(v) => { auto.type(v); onChange(v); }} />
      <span role="status" title={note?.tip || undefined} className={`mt-0.5 block h-4 whitespace-nowrap text-center text-[11px] leading-4 ${note?.tone ?? ""}`}>{note?.text}</span>
    </>
  );
}
/** 지역은 적지 않고 고른다(국가 → 지역을 먼저 등록한 뒤 호텔 · 골프장 · 차량을 등록 — 2026-12-08 회의). 이미 저장된 값이 목록에 없으면 그 값도 함께 보여 준다 */
const RegionSelect = ({ value, onChange, regions }: { value: string; onChange: (v: string) => void; regions: string[] }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="지역" className="w-full">
    {!regions.includes(value) && <option value={value}>{value || "지역 선택"}</option>}
    {regions.map((r) => <option key={r} value={r}>{r}</option>)}
  </select>
);

/** 요일별 단가형 마스터(호텔·차량) 공용 편집기. calendar 를 켜면 일자별 요금(호텔)도 편집한다 */
function WeekdayMasterEditor<T extends { id: string; name: string; region: string; memo?: string; code?: string; dateRates?: Record<string, number>; roomBasis?: string }>({ items, api, kind, ratesKey, unit, title, hint, calendar, region, regions }: { items: T[]; api: string; kind: MasterKind; ratesKey: "nightlyRates" | "feesByWeekday"; unit: string; title: string; hint: string; calendar?: boolean; region?: string; regions: string[] }) {
  const { run, msg } = useSave();
  const [drafts, setDrafts] = useState<Record<string, T>>(() => Object.fromEntries(items.map((i) => [i.id, i])));
  const [neu, setNeu] = useState<{ name: string; region: string; code: string; rates: WeekdayRates }>({ name: "", region: region ?? items[0]?.region ?? regions[0] ?? "", code: "", rates: emptyRates() });
  const [cal, setCal] = useState<Record<string, string>>({}); // 열어 둔 호텔의 일자별 요금 텍스트
  const rates = (i: T) => (i as unknown as Record<string, WeekdayRates>)[ratesKey];
  return (
    <section className="card space-y-3">
      <div className="flex items-baseline gap-3"><h2 className="font-bold">{title}</h2><span className="text-xs text-neutral-500">{hint}</span><span className="ml-auto text-xs text-neutral-500">{msg}</span></div>
      {items.map((it) => { const d = drafts[it.id] ?? it; return (
        <div key={it.id} className="grid gap-2 rounded border border-neutral-100 p-2 md:grid-cols-[180px_64px_110px_1fr_minmax(112px,auto)]">
          <input value={d.name} onChange={(e) => setDrafts({ ...drafts, [it.id]: { ...d, name: e.target.value } })} className={ROW_TOP} />
          <div className={ROW_TOP}><AutoCodeBox kind={kind} id={it.id} saved={it.code ?? ""} value={d.code ?? ""} title={`${d.name} 코드 — 상품 코드에 들어갑니다(영문 · 숫자 2자). 다 적으면 코드만 바로 저장됩니다`} onChange={(v) => setDrafts({ ...drafts, [it.id]: { ...d, code: v } })} /></div>
          <div className={ROW_TOP}><RegionSelect value={d.region} regions={regions} onChange={(v) => setDrafts({ ...drafts, [it.id]: { ...d, region: v } })} /></div>
          <div>
            <RatesRow rates={rates(d)} unit={unit} onChange={(r) => setDrafts({ ...drafts, [it.id]: { ...d, [ratesKey]: r } })} />
            <input value={d.memo ?? ""} placeholder="메모" onChange={(e) => setDrafts({ ...drafts, [it.id]: { ...d, memo: e.target.value } })} className="mt-1 w-full text-xs" />
            {calendar && (
              <div className="mt-1 text-xs">
                <button type="button" className="text-[var(--admin-primary)] hover:underline" onClick={() => setCal((c) => { const n = { ...c }; if (it.id in n) delete n[it.id]; else n[it.id] = toLines(d.dateRates); return n; })}>
                  <i className="ri-calendar-2-line" /> 일자별 요금 {calendarText(d.dateRates) || "없음"} {it.id in cal ? "▲" : "▼"}
                </button>
                {it.id in cal && (
                  <div className="mt-1 grid gap-2 md:grid-cols-[1fr_180px]">
                    <textarea rows={8} value={cal[it.id]} onChange={(e) => { setCal({ ...cal, [it.id]: e.target.value }); setDrafts({ ...drafts, [it.id]: { ...d, dateRates: fromLines(e.target.value) } }); }} className="w-full font-mono" placeholder={"2026-12-01 11500\n2026-12-05 14500"} />
                    <div className="space-y-1 text-neutral-500">
                      <p>한 줄에 <b>숙박일 금액</b>(1인 1박 엔). 여기 적힌 날은 요일 단가 대신 이 금액을 씁니다.</p>
                      <input value={d.roomBasis ?? ""} placeholder="객실 기준 (예: 트윈룸 기준)" onChange={(e) => setDrafts({ ...drafts, [it.id]: { ...d, roomBasis: e.target.value } })} className="w-full" />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className={`flex gap-1 ${ROW_TOP}`}><button className="btn" onClick={() => run(() => post(api, d))}>저장</button><button className="btn-ghost" onClick={() => confirm(`${d.name} 삭제?`) && run(() => post(`${api}/${it.id}`, undefined, "DELETE"))}>삭제</button></div>
        </div>); })}
      <div className="grid gap-2 rounded border border-dashed border-neutral-300 p-2 md:grid-cols-[180px_64px_110px_1fr_minmax(112px,auto)]">
        <input placeholder="새 항목 이름" value={neu.name} onChange={(e) => setNeu({ ...neu, name: e.target.value })} className={ROW_TOP} />
        <div className={ROW_TOP}><CodeBox value={neu.code} title="새 항목의 코드 — 상품 코드에 들어갑니다(영문 · 숫자 2자, 나중에 적어도 됩니다)" onChange={(v) => setNeu({ ...neu, code: v })} /></div>
        <div className={ROW_TOP}><RegionSelect value={neu.region} regions={regions} onChange={(v) => setNeu({ ...neu, region: v })} /></div>
        <RatesRow rates={neu.rates} unit={unit} onChange={(r) => setNeu({ ...neu, rates: r })} />
        <button className={`btn md:justify-self-start ${ROW_TOP}`} disabled={!neu.name || !neu.region} title={!neu.region ? "지역을 먼저 고르세요" : undefined} onClick={() => run(() => post(api, { name: neu.name, region: neu.region, ...(neu.code ? { code: neu.code } : {}), [ratesKey]: neu.rates })).then(() => setNeu({ ...neu, name: "", code: "" }))}>추가</button>
      </div>
    </section>
  );
}
export const HotelEditor = ({ items, region, regions }: { items: Hotel[]; region?: string; regions: string[] }) => <WeekdayMasterEditor items={items} region={region} regions={regions} calendar api="/api/hotels" kind="hotel" ratesKey="nightlyRates" unit="엔/1인 1박" title="호텔 (1인 1박 단가, 엔)" hint="숙박일마다 일자별 요금 → 없으면 요일 단가를 더해 호텔 ¥" />;
export const VehicleEditor = ({ items, region, regions }: { items: VehicleRule[]; region?: string; regions: string[] }) => <WeekdayMasterEditor items={items} region={region} regions={regions} api="/api/vehicle-rules" kind="vehicle" ratesKey="feesByWeekday" unit="원/1인" title="차량+지원비 (출발 요일별, 원)" hint="출발일 요일 기준 1인 금액" />;

/** 좁은 자리에서만 보이는 칸 이름(넓은 자리에서는 표의 머리글이 대신한다) */
const NarrowLabel = ({ children }: { children: React.ReactNode }) => <span className="mb-0.5 block text-[11px] leading-4 text-neutral-500 @3xl:hidden">{children}</span>;
const yen = (n?: number | null) => n?.toLocaleString() ?? "-";
const PRICE_LABEL = { weekday: "주중", weekend: "주말", holiday: "연휴" } as const;
/** 목록에 보이는 기간 한 줄(첫 기간 — 위에 있는 기간이 먼저 적용된다) */
const periodText = (c: GolfCourse) => { const p0 = c.periods[0]; return p0 ? `${p0.style ? `[${p0.style}] ` : ""}${p0.from}~${p0.to}${c.periods.length > 1 ? ` 외 ${c.periods.length - 1}` : ""}` : "-"; };
/** 일자별 요금이 있으면 "193일 (2027-03-22 ~ 2027-09-30)" — 호텔 · 골프장 공용 */
const calendarText = (r?: Record<string, number>) => { const days = Object.keys(r ?? {}).sort(); return days.length ? `${days.length}일 (${days[0]} ~ ${days.at(-1)})` : ""; };

/**
 * 골프장 요금표. 표가 놓인 자리의 폭(컨테이너 쿼리 — 화면 폭이 아니라 사이드바를 뺀 실제 자리)에 따라 모양이 바뀐다(2026-12-28 사용자 지시 “휴대폰 폭 골프장 표 가로 넘침”):
 * - 목록: 42rem 이상이면 9칸 표, 그보다 좁으면 이름 아래에 지역 · 기간 · 요금을 줄로 적는다(칸을 숨길 뿐 표는 그대로다).
 * - 편집: 48rem 이상이면 기간 표(한 줄에 한 기간), 그보다 좁으면 기간마다 카드(칸 이름 + 입력)로 쌓는다. 같은 입력을 CSS 로만 다시 놓는다(입력을 두 벌 만들지 않는다).
 * 입력 칸의 고유 폭(약 170px)이 표 · 격자를 밀어 화면보다 넓어지지 않게, 좁은 모양에서는 칸을 w-full · minmax(0, …) 로 둔다.
 * 일자별 요금(dateRates — 2026-12-28 벳부 요금표를 받으며 더함): 토요일과 일요일 요금이 다르거나 날마다 다른 골프장은 기간 표 아래에 호텔과 같은 방식(한 줄에 날짜 금액)으로 적는다.
 */
export function GolfEditor({ items, region, regions }: { items: GolfCourse[]; region?: string; regions: string[] }) {
  const { run, msg } = useSave();
  const [drafts, setDrafts] = useState<Record<string, GolfCourse>>(() => Object.fromEntries(items.map((i) => [i.id, i])));
  const [open, setOpen] = useState<string | null>(null);
  const [cal, setCal] = useState<string | null>(null); // 열어 둔 골프장의 일자별 요금 글상자(null = 접힘)
  /** 편집 칸을 열고 닫는다. 일자별 요금 글상자는 접는다 — 다시 열 때 예전에 적던 글자가 아니라 지금 값에서 시작하게 */
  const show = (key: string | null) => { setOpen(key); setCal(null); };
  const upd = (id: string, patch: Partial<GolfCourse>) => setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? items.find((i) => i.id === id)!), ...patch } }));
  const blank: GolfCourse = { id: "", name: "", region: region ?? items[0]?.region ?? regions[0] ?? "", holes: 18, playStyle: "셀프플레이", periods: [{ from: "2026-01-01", to: "2026-12-31", weekday: 0, weekend: 0, holiday: 0 }], updatedAt: "" };
  const list = [...items.map((i) => drafts[i.id] ?? i), ...(drafts["__new"] ? [drafts["__new"]] : [])];
  return (
    <section className="card space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 md:flex-nowrap"><h2 className="font-bold">골프장 요금표 (1인 그린피, 엔)</h2><span className="order-last basis-full text-xs text-neutral-500 md:order-none md:basis-auto">플레이 날짜가 속한 기간의 평일/주말/연휴(일본 공휴일) 단가 × 홀수/18 · 일자별 요금을 적은 날은 그 금액 · 스타일을 적은 행은 여행상품 라운드가 그 스타일을 골랐을 때만 적용</span><span className="ml-auto text-xs text-neutral-500">{msg}</span><button className="btn-ghost shrink-0" onClick={() => { setDrafts({ ...drafts, __new: blank }); show("__new"); }}>+ 골프장</button></div>
      <datalist id="golf-styles"><option value="셀프플레이" /><option value="캐디포함" /></datalist>
      <div className="@container">
      <table className="w-full text-sm">
        <thead className="hidden @2xl:table-header-group"><tr className="text-left text-xs text-neutral-500"><th>골프장</th><th>지역</th><th>TEL</th><th>홀</th><th>기간</th><th className="text-right">주중</th><th className="text-right">주말</th><th className="text-right">연휴</th><th></th></tr></thead>
        <tbody>
          {list.map((c) => { const key = c.id || "__new"; const p0 = c.periods[0]; const isOpen = open === key; return (
            <tr key={key} className="border-t border-neutral-100 align-top">
              <td colSpan={isOpen ? 9 : 1} className="py-1.5">
                {!isOpen ? <><button className="text-left font-medium hover:underline" onClick={() => show(key)}>{c.name}</button>{c.code ? <span className="ml-1.5 rounded border border-neutral-200 px-1 font-mono text-[11px] font-bold text-neutral-600" title="상품 코드에 들어가는 골프장 코드">{c.code}</span> : null}
                  <div className="mt-1 space-y-0.5 text-xs text-neutral-500 @2xl:hidden">
                    <div>{[c.region, c.tel, `${c.holes}홀`].filter(Boolean).join(" · ")}</div>
                    <div>{periodText(c)}{c.dateRates && calendarText(c.dateRates) ? ` · 일자별 ${calendarText(c.dateRates)}` : ""}</div>
                    <div className="tabular-nums text-neutral-800">주중 {yen(p0?.weekday)} · 주말 {yen(p0?.weekend)} · 연휴 {yen(p0?.holiday)}</div>
                  </div></> : (
                  <div className="space-y-2 rounded bg-neutral-50 p-2">
                    <div className="grid grid-cols-2 gap-2 @3xl:grid-cols-[minmax(0,1.4fr)_64px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.6fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
                      <input value={c.name} placeholder="골프장명" aria-label="골프장명" onChange={(e) => upd(key, { name: e.target.value })} className="col-span-2 min-w-0 @3xl:col-span-1" />
                      <div className="min-w-0">{c.id
                        ? <AutoCodeBox kind="golf" id={c.id} saved={items.find((i) => i.id === c.id)?.code ?? ""} value={c.code ?? ""} title="골프장 코드 — 상품 코드에 들어갑니다(영문 · 숫자 2자). 다 적으면 코드만 바로 저장됩니다" onChange={(v) => upd(key, { code: v })} />
                        : <CodeBox value={c.code ?? ""} title="골프장 코드 — 상품 코드에 들어갑니다(영문 · 숫자 2자)" onChange={(v) => upd(key, { code: v })} />}</div>
                      <div className="min-w-0"><RegionSelect value={c.region} regions={regions} onChange={(v) => upd(key, { region: v })} /></div>
                      <input value={c.tel ?? ""} placeholder="TEL" aria-label="TEL" onChange={(e) => upd(key, { tel: e.target.value })} className="min-w-0" />
                      <input type="number" value={c.holes} aria-label="홀 수" title="홀 수" onChange={(e) => upd(key, { holes: Number(e.target.value) })} className="min-w-0" />
                      <input value={c.playStyle} aria-label="플레이 방식" title="플레이 방식" onChange={(e) => upd(key, { playStyle: e.target.value })} className="min-w-0" />
                      <input value={c.notes ?? ""} placeholder="기타사항" aria-label="기타사항" onChange={(e) => upd(key, { notes: e.target.value })} className="min-w-0" />
                    </div>
                    <table className="block w-full text-xs @3xl:table"><thead className="hidden @3xl:table-header-group"><tr className="text-neutral-500"><th>라벨</th><th>스타일</th><th>부터</th><th>까지</th><th>주중</th><th>주말</th><th>연휴</th><th></th></tr></thead><tbody className="flex flex-col gap-2 @3xl:table-row-group">
                      {c.periods.map((p, i) => (
                        <tr key={i} className="grid grid-cols-6 gap-x-1.5 gap-y-1 rounded border border-neutral-200 bg-white p-2 @3xl:table-row @3xl:rounded-none @3xl:border-0 @3xl:bg-transparent">
                          <td className="col-span-3"><NarrowLabel>라벨</NarrowLabel><input value={p.label ?? ""} aria-label="라벨" onChange={(e) => upd(key, { periods: c.periods.map((x, j) => j === i ? { ...x, label: e.target.value } : x) })} className="w-full" /></td>
                          <td className="col-span-3"><NarrowLabel>스타일</NarrowLabel><input value={p.style ?? ""} placeholder="기본" aria-label="스타일" list="golf-styles" onChange={(e) => upd(key, { periods: c.periods.map((x, j) => j === i ? { ...x, style: e.target.value || undefined } : x) })} className="w-full @3xl:w-24" /></td>
                          <td className="col-span-6 @sm:col-span-3"><NarrowLabel>부터</NarrowLabel><input type="date" value={p.from} aria-label="부터" onChange={(e) => upd(key, { periods: c.periods.map((x, j) => j === i ? { ...x, from: e.target.value } : x) })} className="w-full @3xl:w-auto" /></td>
                          <td className="col-span-6 @sm:col-span-3"><NarrowLabel>까지</NarrowLabel><input type="date" value={p.to} aria-label="까지" onChange={(e) => upd(key, { periods: c.periods.map((x, j) => j === i ? { ...x, to: e.target.value } : x) })} className="w-full @3xl:w-auto" /></td>
                          {(["weekday", "weekend", "holiday"] as const).map((k) => <td key={k} className="col-span-2"><NarrowLabel>{PRICE_LABEL[k]}</NarrowLabel><input type="number" value={p[k] ?? ""} aria-label={PRICE_LABEL[k]} onChange={(e) => upd(key, { periods: c.periods.map((x, j) => j === i ? { ...x, [k]: e.target.value === "" ? null : Number(e.target.value) } : x) })} className="w-full @3xl:w-24" /></td>)}
                          <td className="order-first col-span-6 flex items-center justify-between whitespace-nowrap @3xl:table-cell">
                            <span className="text-[11px] font-semibold text-neutral-500 @3xl:hidden">기간 {i + 1}</span>
                            <span>
                              {i > 0 && <button title="위로 — 위에 있는 기간이 먼저 적용됩니다" aria-label="위로" className="mr-1 px-2 py-1 text-sm text-neutral-400 hover:text-[var(--admin-primary)] @3xl:p-0 @3xl:text-xs" onClick={() => upd(key, { periods: c.periods.map((x, j) => (j === i - 1 ? p : j === i ? c.periods[i - 1] : x)) })}>▲</button>}
                              <button title="삭제" aria-label="기간 삭제" className="px-2 py-1 text-sm text-neutral-400 hover:text-red-600 @3xl:p-0 @3xl:text-xs" onClick={() => upd(key, { periods: c.periods.filter((_, j) => j !== i) })}>✕</button>
                            </span>
                          </td>
                        </tr>))}
                    </tbody></table>
                    <div className="text-xs">
                      <button type="button" className="text-left text-[var(--admin-primary)] hover:underline" onClick={() => setCal((t) => (t == null ? toLines(c.dateRates) : null))}>
                        <i className="ri-calendar-2-line" /> 일자별 요금 {calendarText(c.dateRates) || "없음"} {cal != null ? "▲" : "▼"}
                      </button>
                      {cal != null && (
                        <div className="mt-1 grid gap-2 @3xl:grid-cols-[minmax(0,1fr)_240px]">
                          <textarea rows={8} value={cal} aria-label="일자별 요금" onChange={(e) => { setCal(e.target.value); upd(key, { dateRates: fromLines(e.target.value) }); }} className="w-full min-w-0 font-mono" placeholder={"2027-04-03 13430\n2027-04-04 12430"} />
                          <p className="text-neutral-500">한 줄에 <b>플레이 날짜 금액</b>(1인 그린피, 엔). 여기 적힌 날은 위의 기간 요금 대신 이 금액을 씁니다. 토요일과 일요일 요금이 다르거나 날마다 요금이 다른 골프장에 씁니다. 스타일을 고른 라운드에는 그 스타일의 기간 요금이 그대로 적용됩니다.</p>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button className="btn-ghost" onClick={() => upd(key, { periods: [...c.periods, { from: p0?.to ?? "", to: p0?.to ?? "", weekday: p0?.weekday ?? 0, weekend: p0?.weekend ?? 0, holiday: p0?.holiday ?? 0 }] })}>+ 기간</button>
                      <button className="btn" onClick={() => run(() => post("/api/golf-courses", { ...c, id: c.id || undefined })).then(() => { show(null); if (key === "__new") setDrafts((d) => { const n = { ...d }; delete n.__new; return n; }); })}>저장</button>
                      {c.id && <button className="btn-ghost" onClick={() => confirm(`${c.name} 삭제?`) && run(() => post(`/api/golf-courses/${c.id}`, undefined, "DELETE"))}>삭제</button>}
                      <button className="btn-ghost" onClick={() => show(null)}>닫기</button>
                    </div>
                  </div>)}
              </td>
              {!isOpen && <><td className="hidden @2xl:table-cell">{c.region}</td><td className="hidden text-xs @2xl:table-cell">{c.tel}</td><td className="hidden @2xl:table-cell">{c.holes}</td><td className="hidden text-xs @2xl:table-cell">{periodText(c)}{c.dateRates && calendarText(c.dateRates) ? <span className="block text-[var(--admin-primary)]">일자별 {calendarText(c.dateRates)}</span> : null}</td><td className="hidden pl-2 text-right tabular-nums @2xl:table-cell">{yen(p0?.weekday)}</td><td className="hidden pl-2 text-right tabular-nums @2xl:table-cell">{yen(p0?.weekend)}</td><td className="hidden pl-2 text-right tabular-nums @2xl:table-cell">{yen(p0?.holiday)}</td><td className="whitespace-nowrap py-1.5 pl-2 text-right @2xl:py-0"><button className="text-xs text-neutral-500 hover:underline" onClick={() => show(key)}>편집</button></td></>}
            </tr>); })}
        </tbody>
      </table>
      </div>
    </section>
  );
}

export function SettingsEditor({ settings }: { settings: Settings }) {
  const { run, msg } = useSave();
  const [s, setS] = useState({ exchangeRate: String(settings.exchangeRate), margins: settings.margins.map((m) => Math.round(m * 100)).join(","), holidays: settings.holidays.join("\n") });
  return (
    <section className="card space-y-2">
      <div className="flex items-baseline gap-3"><h2 className="font-bold">기본 설정</h2><span className="ml-auto text-xs text-neutral-500">{msg}</span></div>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-sm"><span className="block text-xs text-neutral-500">기본 환율 (원/엔) — 새 상품 기본값</span><input type="number" step="0.01" value={s.exchangeRate} onChange={(e) => setS({ ...s, exchangeRate: e.target.value })} className="w-full" /></label>
        <label className="text-sm"><span className="block text-xs text-neutral-500">기본 마진 % (콤마)</span><input value={s.margins} onChange={(e) => setS({ ...s, margins: e.target.value })} className="w-full" /></label>
        <label className="text-sm md:row-span-2"><span className="block text-xs text-neutral-500">일본 공휴일 (한 줄에 하나, 골프 연휴요금)</span><textarea rows={8} value={s.holidays} onChange={(e) => setS({ ...s, holidays: e.target.value })} className="w-full font-mono text-xs" /></label>
      </div>
      <button className="btn" onClick={() => run(() => post("/api/settings", { exchangeRate: Number(s.exchangeRate), margins: s.margins.split(",").map((m) => Number(m) / 100).filter(Boolean), holidays: s.holidays.split(/\s+/).filter(Boolean) }, "PUT"))}>저장</button>
    </section>
  );
}
