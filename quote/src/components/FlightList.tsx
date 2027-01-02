"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FlightInfo } from "@/lib/fares/flights";

/** 항공 원가표의 ‘항공사 · 항공편’ 표 — 편마다 시각을 적어 저장하고, 목록에 없는 편을 더한다(2027-01-02 사용자 지시) */
export default function FlightList({ flights }: { flights: FlightInfo[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Record<string, { dep: string; arr: string }>>({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ id: string; text: string; bad?: boolean } | null>(null);
  const [add, setAdd] = useState({ flightNo: "", origin: "ICN", destination: "", dep: "", arr: "", pair: "" });
  const val = (x: FlightInfo) => draft[x.flightNo] ?? { dep: x.dep, arr: x.arr };
  const dirty = (x: FlightInfo) => { const v = val(x); return v.dep !== x.dep || v.arr !== x.arr; };

  async function call(id: string, method: "PUT" | "DELETE", body?: unknown) {
    setBusy(id); setMsg(null);
    try {
      const res = await fetch(method === "DELETE" ? `/api/flights?flightNo=${encodeURIComponent(id)}` : "/api/flights", { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) { setMsg({ id, text: j.error ?? `실패 ${res.status}`, bad: true }); return false; }
      setDraft((d) => { const n = { ...d }; delete n[id]; return n; });
      setMsg({ id, text: method === "DELETE" ? "지웠습니다" : "저장됨" }); router.refresh(); return true;
    } finally { setBusy(""); }
  }
  const setT = (x: FlightInfo, k: "dep" | "arr", v: string) => setDraft({ ...draft, [x.flightNo]: { ...val(x), [k]: v } });
  async function addFlight(e: React.FormEvent) {
    e.preventDefault();
    if (await call("new", "PUT", add)) setAdd({ flightNo: "", origin: "ICN", destination: "", dep: "", arr: "", pair: "" });
  }
  const setA = (k: keyof typeof add) => (e: React.ChangeEvent<HTMLInputElement>) => setAdd({ ...add, [k]: k === "dep" || k === "arr" ? e.target.value : e.target.value.toUpperCase() });

  return (
    <>
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-sm">
          <thead><tr><th className="th whitespace-nowrap">코드</th><th className="th">항공사</th><th className="th">편명</th><th className="th">구간</th><th className="th">출발 · 도착 시각</th><th className="th">짝편</th><th className="th">운임</th><th className="th whitespace-nowrap">여행상품</th><th className="th">출처</th></tr></thead>
          <tbody>
            {flights.map((x) => { const v = val(x); return (
              <tr key={x.flightNo} className="hover:bg-neutral-50">
                <td className="td text-center font-mono font-semibold">{x.airline}</td><td className="td">{x.airlineName === x.airline ? "—" : x.airlineName}</td>
                <td className="td text-center"><a className="font-semibold text-[var(--admin-primary)] hover:underline" href={`/mng/fares?flightNo=${encodeURIComponent(x.flightNo)}`}>{x.flightNo}</a></td>
                <td className="td text-center">{x.origin && x.destination ? `${x.origin} → ${x.destination}` : "—"}</td>
                <td className="td">
                  <div className="flex items-center justify-center gap-1">
                    <input type="time" aria-label={`${x.flightNo} 출발 시각`} value={v.dep} onChange={(e) => setT(x, "dep", e.target.value)} className="w-[104px] !px-1.5 !py-1 text-sm" />
                    <span className="text-neutral-400">–</span>
                    <input type="time" aria-label={`${x.flightNo} 도착 시각`} value={v.arr} onChange={(e) => setT(x, "arr", e.target.value)} className="w-[104px] !px-1.5 !py-1 text-sm" />
                    <button type="button" disabled={!dirty(x) || busy === x.flightNo} onClick={() => call(x.flightNo, "PUT", { flightNo: x.flightNo, ...v })} className="btn-ghost !px-2 !py-1 text-xs disabled:opacity-40">{busy === x.flightNo ? "저장 중…" : "저장"}</button>
                  </div>
                  {msg?.id === x.flightNo && <p className={`mt-0.5 text-center text-[11px] ${msg.bad ? "text-red-600" : "text-emerald-600"}`}>{msg.text}</p>}
                </td>
                <td className="td text-center">{x.pair || "—"}</td>
                <td className="td text-center">{x.fareDays ? `${x.okDays}/${x.fareDays}일` : <span className="text-neutral-400">없음</span>}</td>
                <td className="td text-center">{x.products || "—"}</td>
                <td className="td text-center text-[11px] text-neutral-500">
                  {x.handOnly ? "직접 추가" : x.crawl ? `크롤러(${x.crawl})` : "운임 · 여행상품"}{x.timeByHand && !x.handOnly ? " · 시각 직접" : ""}
                  {x.handOnly && <button type="button" onClick={() => call(x.flightNo, "DELETE")} className="ml-1 text-red-600 underline">지우기</button>}
                </td>
              </tr>
            ); })}
            {!flights.length && <tr><td colSpan={9} className="py-6 text-center text-neutral-500">항공편이 없습니다.</td></tr>}
          </tbody>
        </table>
      </div>
      <form onSubmit={addFlight} className="flex flex-wrap items-end gap-2 border-t border-[var(--admin-border)] px-4 py-3 text-sm">
        <span className="font-semibold">편 추가</span>
        <label>편명<input required value={add.flightNo} onChange={setA("flightNo")} className="ml-1 w-24" placeholder="LJ385" /></label>
        <label>출발<input required value={add.origin} onChange={setA("origin")} className="ml-1 w-16" placeholder="ICN" maxLength={3} /></label>
        <label>도착<input required value={add.destination} onChange={setA("destination")} className="ml-1 w-16" placeholder="KKJ" maxLength={3} /></label>
        <label>시각<input type="time" value={add.dep} onChange={setA("dep")} className="ml-1 w-[110px]" /></label>
        <label>–<input type="time" value={add.arr} onChange={setA("arr")} className="ml-1 w-[110px]" /></label>
        <label>짝편<input value={add.pair} onChange={setA("pair")} className="ml-1 w-24" placeholder="LJ386" /></label>
        <button className="btn" disabled={busy === "new"}>추가</button>
        {msg?.id === "new" && <span className={`text-xs ${msg.bad ? "text-red-600" : "text-emerald-600"}`}>{msg.text}</span>}
      </form>
    </>
  );
}
