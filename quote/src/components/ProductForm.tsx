"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GolfCourse, Hotel, Product, ProductGroup, VehicleRule } from "@/types";
import ProductCodeChip from "@/components/ProductCodeChip";
import { productCode, type CodeBase } from "@/lib/products/codes";
import { airlineOf, airlinesOf, flightLabel, type FlightInfo } from "@/lib/fares/flights";

const Field = ({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) => (<label className="block text-sm"><span className="admin-label mb-1 block">{label}</span>{children}{hint && <span className="mt-0.5 block text-[11px] text-neutral-400">{hint}</span>}</label>);
const Section = ({ icon, title, hint, children }: { icon: string; title: string; hint?: string; children: React.ReactNode }) => (
  <fieldset className="space-y-3 rounded-2xl border border-[var(--admin-border)] p-4">
    <legend className="px-1.5 text-sm font-bold text-[var(--admin-text-strong)]"><i className={`${icon} mr-1 text-[var(--admin-primary)]`} />{title}{hint && <span className="ml-2 text-[11px] font-normal text-neutral-400">{hint}</span>}</legend>
    {children}
  </fieldset>
);

/** codeBase = 상품 코드를 만드는 기초 코드(지역 · 호텔 · 골프장 · 이동 · 빈 자리 표기), regions = 고를 수 있는 지역(지역 관리에 등록된 지역 + 원가표에서 쓰는 지역) */
type Props = { product?: Product; groups: ProductGroup[]; hotels: Hotel[]; courses: GolfCourse[]; vehicles: VehicleRule[]; defaults: { exchangeRate: number; margins: number[] }; codeBase: CodeBase; regions: string[]; /** 항공 원가표의 항공편 목록 — 항공사 코드 · 항공편을 여기서 고른다 */ flights?: FlightInfo[] };
type Stay = { hotelId: string; nights: number };
type Round = { courseId: string; style: string };
type Extra = { label: string; krw: string; jpy: string };

/** 저장하지 않고 본 일자별 원가표(`POST /api/products/preview`) */
type Cost = number | "미정" | "마감";
interface DailyPreview { rows: { date: string; weekday: string; returnDate: string; hotelJpy: number; golfJpy: number; vehicleKrw: number; extrasKrw: number; air: Cost; cost: Cost; sales: Cost[]; hotel: number[]; golf: { course: string; holes: number; jpy: number; dayType: string; style: string }[] }[]; land: boolean; margins: number[]; exchangeRate: number; missing: string[] }
const won = (v: Cost) => (typeof v === "number" ? Math.round(v).toLocaleString("ko-KR") : v);
const DAY_TYPE: Record<string, string> = { weekday: "평일", weekend: "주말", holiday: "공휴일" };

const textLines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
const wonOf = (s: string) => Number(s.replace(/[^\d]/g, ""));
const parsePlan = (s: string) => s.split(",").map((x) => parseInt(x.trim()) || 0);
/** 골프장이 가진 플레이 스타일(요금 구간에 적힌 것) */
const stylesOf = (c?: GolfCourse) => [...new Set((c?.periods ?? []).map((p) => p.style).filter((s): s is string => !!s))];

const NO_LEG = { flightNo: "", origin: "", destination: "", dep: "", arr: "" };

export default function ProductForm({ product, groups, hotels, courses, vehicles, defaults, codeBase, regions, flights = [] }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pv, setPv] = useState<DailyPreview | null>(null);
  const [pvBusy, setPvBusy] = useState(false);
  const [f, setF] = useState(() => ({
    name: product?.name ?? "", groupId: product?.groupId ?? "", saleType: product?.saleType ?? "air", paxBasis: product?.paxBasis ? String(product.paxBasis) : "",
    region: product?.region ?? hotels[0]?.region ?? "다카마쓰", airline: product?.airline ?? "RS",
    outFlight: product?.outbound.flightNo ?? "RS741", outDep: product?.outbound.dep ?? "08:45", outArr: product?.outbound.arr ?? "10:30", origin: product?.outbound.origin ?? "ICN", destination: product?.outbound.destination ?? "TAK",
    inFlight: product?.inbound.flightNo ?? "RS742", inDep: product?.inbound.dep ?? "11:35", inArr: product?.inbound.arr ?? "13:20",
    nights: product?.nights ?? 3, golfPlan: (product?.golfPlan ?? [18, 18, 0, 0]).join(","),
    hotelLabel: product?.hotelLabel ?? "", golfLabel: product?.golfLabel ?? "", note: product?.note ?? "", vehicleRuleId: product?.vehicleRuleId ?? vehicles[0]?.id ?? "",
    exchangeRate: product?.exchangeRate ?? defaults.exchangeRate, margins: (product?.margins ?? defaults.margins).map((m) => Math.round(m * 100)).join(","),
    dateFrom: product?.dateFrom ?? "", dateTo: product?.dateTo ?? "", legend: product?.legend ?? (product ? "" : "**노란색날짜 : 스팟특가**"),
    publicCourse: product?.publicCourse ?? "", publicIncludes: (product?.publicIncludes ?? []).join("\n"), publicNotes: (product?.publicNotes ?? []).join("\n"),
    careFee: product?.careFee ? String(product.careFee.krw) : "", careFeePay: product?.careFee?.pay ?? "prepaid",
    groupTax: Object.entries(product?.groupTaxByMonth ?? {}).map(([k, v]) => `${k}=${v}`).join("\n"),
  }));
  const [stays, setStays] = useState<Stay[]>(() => (product?.stays?.length ? product.stays : [{ hotelId: product?.hotelId ?? hotels[0]?.id ?? "", nights: product?.nights ?? 3 }]));
  const [rounds, setRounds] = useState<Round[]>(() => {
    const ids = product?.golfCourseIds ?? (courses[0] ? [courses[0].id] : []);
    const n = (product?.golfPlan ?? [18, 18, 0, 0]).filter(Boolean).length;
    return Array.from({ length: n }, (_, i) => ({ courseId: ids[i % (ids.length || 1)] ?? "", style: product?.golfStyles?.[i % (ids.length || 1)] ?? "" }));
  });
  const [extras, setExtras] = useState<Extra[]>(() => (product?.extras ?? []).map((e) => ({ label: e.label, krw: e.krw ? String(e.krw) : "", jpy: e.jpy ? String(e.jpy) : "" })));
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const plan = parsePlan(f.golfPlan);
  const playDays = plan.map((h, i) => ({ h, day: i + 1 })).filter((x) => x.h > 0);
  // 일자별 홀수가 바뀌면 라운드 수에 맞춰 늘리거나 줄인다(늘릴 때는 앞에서부터 되풀이)
  const shownRounds = playDays.map((_, i) => rounds[i] ?? rounds[i % (rounds.length || 1)] ?? { courseId: courses[0]?.id ?? "", style: "" });
  const setRound = (i: number, patch: Partial<Round>) => setRounds(shownRounds.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const stayNights = stays.reduce((a, s) => a + (Number(s.nights) || 0), 0);
  const nights = Number(f.nights) || 0;
  const regionHotels = (id: string) => hotels.filter((h) => h.region === f.region || h.id === id);
  const regionCourses = (id: string) => courses.filter((c) => c.region === f.region || c.id === id);
  const land = f.saleType === "land";
  // 항공사 · 항공편은 항공 원가표의 목록에서 고른다(2027-01-02 사용자 지시). 목록에 없는 편은 ‘직접 입력’으로 적는다
  const [manualAir, setManualAir] = useState(() => !flights.length);
  const airlines = airlinesOf(flights);
  const byNo = new Map(flights.map((x) => [x.flightNo, x]));
  const airFlights = flights.filter((x) => x.airline === f.airline.toUpperCase());
  const backFlights = airFlights.filter((x) => !f.destination || !x.origin || x.origin === f.destination.toUpperCase());
  const legOf = (no: string) => { const x = byNo.get(no); return x ? { dep: x.dep, arr: x.arr } : null; };
  /** 출발편을 고르면 구간 · 시각과 짝편(귀국편)까지 채운다. 시각을 모르는 편은 적혀 있던 값을 지우고 빈칸으로 둔다(다른 편의 시각이 남지 않게) */
  const pickOut = (no: string, base = f) => {
    const x = byNo.get(no); if (!x) return setF({ ...base, outFlight: no });
    const back = x.pair ? byNo.get(x.pair) : undefined;
    setF({ ...base, airline: x.airline, outFlight: x.flightNo, origin: x.origin || base.origin, destination: x.destination || base.destination, outDep: x.dep, outArr: x.arr,
      // 짝편을 모르면 다른 항공사의 귀국편이 남지 않게 비운다(같은 항공사의 편이면 그대로 둔다)
      ...(back ? { inFlight: back.flightNo, inDep: back.dep, inArr: back.arr } : byNo.get(base.inFlight)?.airline === x.airline ? {} : { inFlight: "", inDep: "", inArr: "" }) });
  };
  const pickIn = (no: string) => { const t = legOf(no); setF({ ...f, inFlight: no, ...(t ? { inDep: t.dep, inArr: t.arr } : {}) }); };
  const pickAirline = (code: string) => { const first = flights.find((x) => x.airline === code && x.pair && x.origin === "ICN") ?? flights.find((x) => x.airline === code); if (first) pickOut(first.flightNo, { ...f, airline: code }); else setF({ ...f, airline: code }); };
  // 지금 고른 구성으로 만든 상품 코드(저장하면 이 코드가 붙는다). 계산은 서버 · 목록과 같은 함수
  const code = productCode({ region: f.region, airline: f.airline, saleType: f.saleType as "air" | "land", nights, hotelId: stays[0]?.hotelId ?? "", stays: stays.filter((x) => x.hotelId).map((x) => ({ hotelId: x.hotelId, nights: Number(x.nights) || 0 })), golfCourseIds: shownRounds.map((r) => r.courseId).filter(Boolean), vehicleRuleId: f.vehicleRuleId }, codeBase);
  const regionOptions = [...new Set([...regions, f.region].filter(Boolean))];

  function buildBody() {
    const groupTaxByMonth: Record<string, number | "미정"> = {};
    for (const line of f.groupTax.split("\n")) { const [k, v] = line.split("="); if (k?.trim()) groupTaxByMonth[k.trim()] = v?.trim() === "미정" || !v ? "미정" : Number(v.replace(/[^\d]/g, "")); }
    const cleanStays = stays.filter((s) => s.hotelId && s.nights > 0).map((s) => ({ hotelId: s.hotelId, nights: Number(s.nights) }));
    return {
      name: f.name, groupId: f.groupId, saleType: f.saleType, paxBasis: f.paxBasis ? Number(f.paxBasis) : undefined, region: f.region, airline: land ? "NN" : f.airline,
      // 현지착은 항공편이 없는 상품이다(2027-01-02 사용자 지시 “항공편이 없으면 현지착”) — 편명 · 시각을 저장하지 않는다
      outbound: land ? NO_LEG : { flightNo: f.outFlight, origin: f.origin, destination: f.destination, dep: f.outDep, arr: f.outArr },
      inbound: land ? NO_LEG : { flightNo: f.inFlight, origin: f.destination, destination: f.origin, dep: f.inDep, arr: f.inArr },
      nights, golfPlan: plan, hotelId: cleanStays[0]?.hotelId ?? "", stays: cleanStays.length > 1 ? cleanStays : [], hotelLabel: f.hotelLabel,
      golfCourseIds: shownRounds.map((r) => r.courseId).filter(Boolean), golfStyles: shownRounds.some((r) => r.style) ? shownRounds.map((r) => r.style) : [], golfLabel: f.golfLabel,
      vehicleRuleId: f.vehicleRuleId, extras: extras.filter((x) => x.label.trim() && (x.krw || x.jpy)).map((x) => ({ label: x.label.trim(), krw: x.krw ? Number(x.krw.replace(/[^\d.-]/g, "")) : undefined, jpy: x.jpy ? Number(x.jpy.replace(/[^\d.-]/g, "")) : undefined })), note: f.note,
      publicCourse: f.publicCourse.trim(), publicIncludes: textLines(f.publicIncludes), publicNotes: textLines(f.publicNotes), careFee: wonOf(f.careFee) > 0 ? { krw: wonOf(f.careFee), pay: f.careFeePay } : null,
      exchangeRate: Number(f.exchangeRate), margins: f.margins.split(",").map((m) => Number(m) / 100).filter((m) => m > 0),
      dateFrom: f.dateFrom, dateTo: f.dateTo, legend: f.legend, groupTaxByMonth,
    };
  }
  const issueText = (j: { error?: string; issues?: { path: string[]; message: string }[] }, fallback: string) => (j.error === "validation_error" ? JSON.stringify(j.issues?.map((i) => `${i.path.join(".")}: ${i.message}`)) : j.error ?? fallback);

  /** 저장하지 않고 지금 고른 구성의 일자별 원가표를 본다(서버가 저장 뒤와 같은 함수로 계산한다) */
  async function preview() {
    setErr(null);
    if (!f.dateFrom || !f.dateTo) { setErr("출발일의 시작과 끝을 넣으면 일자별 원가표를 볼 수 있습니다."); return; }
    if (stayNights !== nights) { setErr(`숙박 구성의 박수 합(${stayNights}박)이 전체 박수(${nights}박)와 다릅니다.`); return; }
    setPvBusy(true);
    // 이미 저장된 여행상품이면 날짜별 수동 조정도 그대로 반영해 본다
    const res = await fetch("/api/products/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...buildBody(), name: f.name || "미리 보기", ...(product ? { overrides: product.overrides, groupFares: product.groupFares } : {}) }) }).catch(() => null);
    setPvBusy(false);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) { setErr(issueText(j, "일자별 원가표를 계산하지 못했습니다.")); return; }
    setPv(j as DailyPreview);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    if (stayNights !== nights) { setErr(`숙박 구성의 박수 합(${stayNights}박)이 전체 박수(${nights}박)와 다릅니다.`); return; }
    setBusy(true);
    const body = buildBody();
    const res = await fetch(product ? `/api/products/${product.id}` : "/api/products", { method: product ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (!res.ok) { const j = await res.json().catch(() => ({})); setErr(issueText(j, res.statusText)); return; }
    const p = await res.json();
    router.push(`/mng/products/${p.id}`); router.refresh();
  }

  return (
    <form onSubmit={submit} className="card space-y-4">
      <Section icon="ri-node-tree" title="위치" hint="국가 › 지역 › 상품군 › 여행상품">
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="상품군(상위 상품)" hint="여행상품 엑셀 파일 단위 묶음">
            <select value={f.groupId} onChange={(e) => { const g = groups.find((x) => x.id === e.target.value); setF({ ...f, groupId: e.target.value, region: g?.region ?? f.region, airline: g?.airline ?? f.airline }); }} className="w-full">
              <option value="">미분류</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.region} › {g.name}</option>)}
            </select>
          </Field>
          <Field label="여행상품 이름(시트명)"><input required value={f.name} onChange={set("name")} className="w-full" placeholder="다카마쓰 사카이데 그랜드호텔 3박 36홀" /></Field>
          <Field label="지역" hint="지역 관리에 등록한 지역에서 고릅니다"><select value={f.region} onChange={set("region")} className="w-full">{regionOptions.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="판매 유형"><select value={f.saleType} onChange={set("saleType")} className="w-full"><option value="air">항공 포함</option><option value="land">현지착</option></select></Field>
            <Field label="기준 인원"><input type="number" min={1} value={f.paxBasis} onChange={set("paxBasis")} className="w-full" placeholder="4" /></Field>
          </div>
        </div>
      </Section>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-4 py-3 text-sm" aria-live="polite">
        <span className="font-bold text-[var(--admin-text-strong)]"><i className="ri-barcode-line mr-1 text-[var(--admin-primary)]" />상품 코드(자동)</span>
        <ProductCodeChip code={code} />
        <span className="text-xs text-[var(--admin-text-muted)]">{code.complete ? "항공(현지착) · 지역 · 호텔과 박수 · 골프장 · 이동을 고르면 저절로 바뀝니다. 손으로 적지 않습니다." : <>코드가 아직 없는 기초데이터: {code.missing.join(" · ")} — <a href={`/mng/products/codes?region=${encodeURIComponent(f.region)}`} target="_blank" className="font-semibold text-[var(--admin-primary)] underline">기초데이터 · 상품 코드</a>에서 적으면 채워집니다.</>}</span>
      </div>

      <Section icon="ri-flight-takeoff-line" title={land ? "일정" : "항공 · 일정"} hint={land ? "현지착: 항공편이 없는 상품입니다(항공권은 고객이 직접 준비). 항공편을 넣으려면 판매 유형을 ‘항공 포함’으로 바꾸세요" : "인디비 운임은 크롤러, 그룹가는 표에서 날짜별 입력"}>
        <div className="grid gap-3 md:grid-cols-7">
          {!land && <>
          {manualAir ? <>
          <Field label="항공사 코드"><input value={f.airline} onChange={set("airline")} className="w-full" /></Field>
          <Field label="출발편"><input value={f.outFlight} onChange={(e) => setF({ ...f, outFlight: e.target.value, airline: airlineOf(e.target.value) || f.airline })} className="w-full" /></Field>
          <Field label="출발 → 도착"><div className="flex gap-1"><input value={f.origin} onChange={set("origin")} className="w-full" /><input value={f.destination} onChange={set("destination")} className="w-full" /></div></Field>
          </> : <>
          <Field label="항공사 코드"><select value={f.airline} onChange={(e) => pickAirline(e.target.value)} className="w-full">
            {!airlines.some((a) => a.code === f.airline) && <option value={f.airline}>{f.airline || "고르기"} (목록에 없음)</option>}
            {airlines.map((a) => <option key={a.code} value={a.code}>{a.code}{a.name !== a.code ? ` · ${a.name}` : ""}</option>)}
          </select></Field>
          <Field label="출발편"><select value={f.outFlight} onChange={(e) => pickOut(e.target.value)} className="w-full">
            {!airFlights.some((x) => x.flightNo === f.outFlight) && <option value={f.outFlight}>{f.outFlight || "고르기"} (목록에 없음)</option>}
            {airFlights.map((x) => <option key={x.flightNo} value={x.flightNo}>{flightLabel(x)}</option>)}
          </select></Field>
          <Field label="출발 → 도착"><div className="flex h-[38px] items-center gap-1 rounded-lg border border-[var(--admin-border)] bg-neutral-50 px-2 text-sm text-[var(--admin-text-muted)]">{f.origin || "—"} → {f.destination || "—"}</div></Field>
          </>}
          <Field label="출발편 시간"><div className="flex gap-1"><input value={f.outDep} onChange={set("outDep")} className="w-full" /><input value={f.outArr} onChange={set("outArr")} className="w-full" /></div></Field>
          <Field label="귀국편">{manualAir ? <input value={f.inFlight} onChange={set("inFlight")} className="w-full" /> : <select value={f.inFlight} onChange={(e) => pickIn(e.target.value)} className="w-full">
            {!backFlights.some((x) => x.flightNo === f.inFlight) && <option value={f.inFlight}>{f.inFlight || "고르기"} (목록에 없음)</option>}
            {backFlights.map((x) => <option key={x.flightNo} value={x.flightNo}>{flightLabel(x)}</option>)}
          </select>}</Field>
          <Field label="귀국편 시간"><div className="flex gap-1"><input value={f.inDep} onChange={set("inDep")} className="w-full" /><input value={f.inArr} onChange={set("inArr")} className="w-full" /></div></Field>
          </>}
          <Field label="박수"><input type="number" min={1} max={14} value={f.nights} onChange={(e) => { setF({ ...f, nights: Number(e.target.value) }); if (stays.length === 1) setStays([{ ...stays[0], nights: Number(e.target.value) }]); }} className="w-full" /></Field>
        </div>
        {!land && <p className="text-[11px] text-[var(--admin-text-muted)]">
          {manualAir ? "항공사 코드 · 편명 · 구간을 직접 적습니다." : <>항공사 코드와 항공편은 <a href="/mng/fares#flights" target="_blank" className="font-semibold text-[var(--admin-primary)] underline">항공 원가표</a>의 항공편 목록에서 고릅니다. 출발편을 고르면 구간 · 시각 · 귀국편이 채워지고, 시각은 고칠 수 있습니다(목록에 시각이 없는 편은 빈칸 — 직접 적습니다).</>}
          {flights.length > 0 && <button type="button" onClick={() => setManualAir(!manualAir)} className="ml-2 font-semibold text-[var(--admin-primary)] underline">{manualAir ? "목록에서 고르기" : "목록에 없는 편 직접 입력"}</button>}
        </p>}
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="출발일 시작"><input type="date" required value={f.dateFrom} onChange={set("dateFrom")} className="w-full" /></Field>
          <Field label="출발일 끝"><input type="date" required value={f.dateTo} onChange={set("dateTo")} className="w-full" /></Field>
          {!land && <div className="md:col-span-2"><Field label="월별 그룹 유류할증+택스(유택)" hint="한 줄에 하나: 2026-09=172000 / 2026-11=미정 · 부가정보 › 유류할증료에 적어 둔 금액과 맞춰 볼 수 있습니다"><textarea rows={2} value={f.groupTax} onChange={set("groupTax")} className="w-full font-mono text-xs" /></Field></div>}
        </div>
      </Section>

      <Section icon="ri-hotel-bed-line" title="숙박" hint={`순서대로 묵습니다 · 박수 합 ${stayNights}/${nights}박`}>
        {stays.map((s, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-16 text-xs font-bold text-[var(--admin-text-muted)]">{stays.slice(0, i).reduce((a, x) => a + x.nights, 0) + 1}박째부터</span>
            <select value={s.hotelId} onChange={(e) => setStays(stays.map((x, j) => (j === i ? { ...x, hotelId: e.target.value } : x)))} className="min-w-64">{regionHotels(s.hotelId).map((h) => <option key={h.id} value={h.id}>{h.name}{h.dateRates && Object.keys(h.dateRates).length ? " · 일자별 요금" : ""}</option>)}</select>
            <input type="number" min={1} max={14} value={s.nights} onChange={(e) => setStays(stays.map((x, j) => (j === i ? { ...x, nights: Number(e.target.value) } : x)))} className="w-20" /> 박
            {stays.length > 1 && <button type="button" className="text-neutral-400 hover:text-red-600" onClick={() => setStays(stays.filter((_, j) => j !== i))}>✕</button>}
          </div>
        ))}
        <div className="flex flex-wrap items-end gap-3">
          <button type="button" className="btn-ghost" onClick={() => setStays([...stays, { hotelId: regionHotels("")[0]?.id ?? hotels[0]?.id ?? "", nights: 1 }])}>+ 호텔 나눠 묵기</button>
          <div className="min-w-72 flex-1"><Field label="엑셀 머리글 호텔 문구(선택)" hint="줄바꿈 그대로 머리글에 들어갑니다 · 비우면 호텔명 + N박"><textarea rows={2} value={f.hotelLabel} onChange={set("hotelLabel")} className="w-full" placeholder={"사카이데그랜드호텔 3박\n우다츠 그랜드호텔 3박"} /></Field></div>
        </div>
      </Section>

      <Section icon="ri-golf-ball-line" title="골프" hint="라운드마다 골프장과 플레이 스타일을 지정합니다">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label={`일자별 홀수 (${nights + 1}일, 콤마 구분)`} hint="예: 0,18,18,0 → 2·3일차 18홀 / 조조 항공편은 18,18,18,0"><input value={f.golfPlan} onChange={set("golfPlan")} className="w-full" /></Field>
          <Field label="엑셀 머리글 골프 문구(선택)" hint="비우면 골프 N회 + 홀수"><textarea rows={2} value={f.golfLabel} onChange={set("golfLabel")} className="w-full" /></Field>
        </div>
        {playDays.map((d, i) => { const r = shownRounds[i]; const styles = stylesOf(courses.find((c) => c.id === r.courseId)); return (
          <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-28 text-xs font-bold text-[var(--admin-text-muted)]">{i + 1}R · {d.day}일차 {d.h}H</span>
            <select value={r.courseId} onChange={(e) => setRound(i, { courseId: e.target.value, style: stylesOf(courses.find((c) => c.id === e.target.value)).includes(r.style) ? r.style : "" })} className="min-w-64">{regionCourses(r.courseId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select value={r.style} onChange={(e) => setRound(i, { style: e.target.value })} className="w-40" title="골프장 요금표에 스타일별 요금이 있을 때 고릅니다">
              <option value="">기본 요금</option>
              {styles.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>); })}
      </Section>

      <Section icon="ri-taxi-line" title="차량 · 기타 원가" hint="1인 기준 금액">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="차량+지원비 규칙"><select value={f.vehicleRuleId} onChange={set("vehicleRuleId")} className="w-full"><option value="">없음</option>{vehicles.filter((v) => v.region === f.region).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}{vehicles.some((v) => v.region !== f.region) && <optgroup label="다른 지역에 등록된 차량(도착 공항 기준 송영 등)">{vehicles.filter((v) => v.region !== f.region).map((v) => <option key={v.id} value={v.id}>{v.region} · {v.name}</option>)}</optgroup>}</select></Field>
          <div className="space-y-1.5">
            <span className="admin-label block text-sm">기타 원가(석식·가이드비 등)</span>
            {extras.map((x, i) => (
              <div key={i} className="flex items-center gap-1.5 text-sm">
                <input value={x.label} placeholder="항목 이름" onChange={(e) => setExtras(extras.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} className="min-w-0 flex-1" />
                <input value={x.krw} placeholder="원" onChange={(e) => setExtras(extras.map((y, j) => (j === i ? { ...y, krw: e.target.value } : y)))} className="w-28 text-right" />
                <input value={x.jpy} placeholder="엔" onChange={(e) => setExtras(extras.map((y, j) => (j === i ? { ...y, jpy: e.target.value } : y)))} className="w-24 text-right" />
                <button type="button" className="text-neutral-400 hover:text-red-600" onClick={() => setExtras(extras.filter((_, j) => j !== i))}>✕</button>
              </div>
            ))}
            <button type="button" className="btn-ghost" onClick={() => setExtras([...extras, { label: "", krw: "", jpy: "" }])}>+ 기타 원가</button>
          </div>
        </div>
      </Section>

      <Section icon="ri-percent-line" title="환율 · 마진 · 표기">
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="환율 (원/엔)"><input type="number" step="0.01" value={f.exchangeRate} onChange={set("exchangeRate")} className="w-full" /></Field>
          <Field label="마진 % (콤마 구분)" hint="판매가 = 원가 ÷ (1 − 마진)"><input value={f.margins} onChange={set("margins")} className="w-full" /></Field>
          <Field label="범례 문구"><input value={f.legend} onChange={set("legend")} className="w-full" /></Field>
          <Field label="비고(추천 조합 등)"><input value={f.note} onChange={set("note")} className="w-full" /></Field>
        </div>
      </Section>

      <Section icon="ri-window-line" title="고객 사이트 문구" hint="고객 화면에만 쓰고 원가 계산 · 엑셀에는 들어가지 않습니다">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="md:col-span-2"><Field label="골프장 문구" hint="골프장을 정해 두지 않은 일정에만 보입니다"><input value={f.publicCourse} onChange={set("publicCourse")} maxLength={120} className="w-full" placeholder="사카이데 · 고토히라 중 한 곳" /></Field></div>
          <Field label="현지 케어비(1인 · 원)" hint="판매가와 따로 받는 금액"><input value={f.careFee} onChange={set("careFee")} inputMode="numeric" className="w-full text-right" placeholder="없으면 비움" /></Field>
          <Field label="케어비 내는 때"><select value={f.careFeePay} onChange={set("careFeePay")} className="w-full"><option value="prepaid">출발 전</option><option value="onsite">현지에서</option></select></Field>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="더 적을 포함 사항" hint="한 줄에 하나. 숙박 · 그린피 · 차량 · 기타 원가는 저절로 들어갑니다"><textarea rows={3} value={f.publicIncludes} onChange={set("publicIncludes")} className="w-full" /></Field>
          <Field label="알아 두실 점" hint="한 줄에 하나"><textarea rows={3} value={f.publicNotes} onChange={set("publicNotes")} className="w-full" /></Field>
        </div>
      </Section>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn" disabled={busy}>{product ? "저장" : "여행상품 만들기"}</button>
        <button type="button" className="btn-ghost" disabled={pvBusy} onClick={preview}><i className="ri-calendar-2-line" /> {pvBusy ? "계산하는 중…" : "일자별 원가표 미리 보기"}</button>
        {product && <span className="self-center text-xs text-neutral-500">날짜별 그룹가·판매가·수동조정은 아래 표에서 셀을 직접 편집하세요.</span>}
      </div>
      {pv && (
        <section className="space-y-2 rounded-2xl border border-[var(--admin-border)] p-3" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <b className="text-[var(--admin-text-strong)]"><i className="ri-calendar-2-line mr-1 text-[var(--admin-primary)]" />일자별 원가표(미리 보기 · 저장 전)</b>
            <ProductCodeChip code={code} />
            <span className="text-xs text-[var(--admin-text-muted)]">출발일 {pv.rows.length}일 · 환율 {pv.exchangeRate} · 1인 기준{pv.land ? " · 현지착(항공 제외)" : ""}</span>
            <button type="button" className="ml-auto text-xs text-[var(--admin-text-muted)] underline" onClick={() => setPv(null)}>닫기</button>
          </div>
          {!!pv.missing.length && <p className="text-xs text-[var(--admin-warning-hover)]">고른 {pv.missing.join(" · ")}을(를) 찾지 못해 그 원가는 0으로 계산됐습니다.</p>}
          <div className="max-h-[28rem] overflow-auto rounded-xl border border-[var(--admin-border)]">
            <table className="w-full min-w-[720px] text-right text-xs tabular-nums">
              <thead className="sticky top-0 bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"><tr>
                <th className="px-2 py-1.5 text-left">출발일</th><th className="px-2 py-1.5">호텔(엔)</th><th className="px-2 py-1.5">골프(엔)</th><th className="px-2 py-1.5">차량(원)</th><th className="px-2 py-1.5">기타(원)</th>{!pv.land && <th className="px-2 py-1.5">항공(원)</th>}<th className="px-2 py-1.5">원가(원)</th>{pv.margins.map((m) => <th key={m} className="px-2 py-1.5">판매가 {Math.round(m * 100)}%</th>)}
              </tr></thead>
              <tbody>{pv.rows.map((r) => (
                <tr key={r.date} className="border-t border-[var(--admin-border)]">
                  <td className="whitespace-nowrap px-2 py-1 text-left">{r.date.slice(5)} ({r.weekday})</td>
                  <td className="px-2 py-1" title={r.hotel.map((x, i) => `${i + 1}박 ${x.toLocaleString("ko-KR")}`).join(" + ")}>{r.hotelJpy.toLocaleString("ko-KR")}</td>
                  <td className="px-2 py-1" title={r.golf.map((g) => `${g.course} ${g.holes}H ${DAY_TYPE[g.dayType] ?? g.dayType}${g.style ? ` · ${g.style}` : ""} ${g.jpy.toLocaleString("ko-KR")}`).join(" + ")}>{r.golfJpy.toLocaleString("ko-KR")}</td>
                  <td className="px-2 py-1">{r.vehicleKrw.toLocaleString("ko-KR")}</td><td className="px-2 py-1">{r.extrasKrw.toLocaleString("ko-KR")}</td>{!pv.land && <td className="px-2 py-1">{won(r.air)}</td>}
                  <td className="px-2 py-1 font-bold text-[var(--admin-text-strong)]">{won(r.cost)}</td>{r.sales.map((x, i) => <td key={i} className="px-2 py-1">{won(x)}</td>)}
                </tr>))}</tbody>
            </table>
          </div>
          <p className="text-[11px] text-[var(--admin-text-muted)]">호텔 · 골프 칸에 올리면 박별 · 라운드별 금액이 보입니다. 저장 뒤의 표와 같은 계산입니다 — 원가표(호텔 · 골프장 · 차량)를 고치면 함께 바뀝니다.</p>
        </section>
      )}
    </form>
  );
}
