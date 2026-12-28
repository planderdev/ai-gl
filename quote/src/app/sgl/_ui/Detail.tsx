"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { addDaysIso, airportName, cancelPolicy, careFeeText, dateKo, depositOf, playText, won, type PublicPackage, type PublicSheet, type SglConfig } from "@/lib/sgl/config";
import Calendar from "./Calendar";
import { Gallery } from "./Chrome";
import { Emblem, regionEmblem, type EmblemName } from "./emblems";
import { Icon, type IconName } from "./icons";
import { rememberViewed, useWish } from "./wish";

type Cfg = Pick<SglConfig, "minPax" | "maxPax" | "tel" | "deposit" | "partial" | "balanceDueDays" | "cancel" | "notice">;

/** 포함 사항 문구에 맞는 아이콘 */
const includeIcon = (text: string): IconName => (/항공/.test(text) ? "flight" : /숙박/.test(text) ? "bed" : /그린피/.test(text) ? "flag" : /차량|셔틀|송영/.test(text) ? "car" : /온천|입욕/.test(text) ? "hot" : /식/.test(text) ? "meal" : "check");

/** 여행상품의 일자별 홀수·숙박·항공편을 일차별 일정으로 푼다 */
function itinerary(sheet: PublicSheet) {
  const nightsAt = sheet.stays.flatMap((s) => Array<string>(s.nights).fill(s.hotel));
  const air = sheet.saleType === "air";
  return Array.from({ length: sheet.nights + 1 }, (_, i) => {
    const lines: { icon: IconName; text: string }[] = [];
    const leg = i === 0 ? sheet.outbound : i === sheet.nights ? sheet.inbound : null;
    const flight = leg?.flightNo ? `${airportName(leg.origin)} ${leg.dep} 출발 → ${airportName(leg.destination)}${leg.arr ? ` ${leg.arr} 도착` : ""} · ${leg.flightNo}` : "";
    if (i === 0) lines.push(air ? { icon: "flight", text: flight } : { icon: "pin", text: `현지 합류 · ${flight ? `참고 항공편 ${flight}` : airportName(sheet.outbound.destination)}` });
    for (const r of sheet.rounds.filter((x) => x.day === i + 1)) lines.push({ icon: "flag", text: `${r.course} ${r.holes}홀 라운드${r.style ? ` · ${r.style}` : ""}` });
    if (i === sheet.nights) lines.push(air ? { icon: "flight", text: flight } : { icon: "pin", text: `현지 해산 · ${flight ? `참고 항공편 ${flight}` : airportName(sheet.inbound.origin)}` });
    else lines.push({ icon: "bed", text: `숙박 · ${nightsAt[i] ?? "호텔"}` });
    return lines;
  });
}

/** 화면에 보이는 구역에 밑줄이 따라오는 안쪽 차례 */
function Tabs({ items }: { items: { id: string; label: string }[] }) {
  const [on, setOn] = useState(items[0].id);
  const ids = items.map((x) => x.id).join(",");
  useEffect(() => {
    const onScroll = () => {
      const list = ids.split(",");
      const line = window.innerHeight * 0.32;
      const passed = list.filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= line);
      // 맨 아래까지 내려오면 짧은 마지막 구역도 켜지게 한다
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      setOn(end ? list[list.length - 1] : passed.at(-1) ?? list[0]);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [ids]);
  return <nav className="sgl-tabs" aria-label="상품 안내 차례">{items.map((x) => <a key={x.id} href={`#${x.id}`} aria-current={on === x.id ? "true" : undefined}>{x.label}</a>)}</nav>;
}

export default function Detail({ pkg, config, initial }: { pkg: PublicPackage; config: Cfg; initial: { sheet?: string; date?: string; pax?: number } }) {
  const [sheetId, setSheetId] = useState(() => pkg.sheets.find((s) => s.id === initial.sheet)?.id ?? pkg.sheets[0].id);
  const sheet = pkg.sheets.find((s) => s.id === sheetId) ?? pkg.sheets[0];
  const byDate = useMemo(() => new Map(sheet.departures.map((d) => [d.d, d])), [sheet]);
  const [date, setDate] = useState(() => (initial.date && pkg.sheets.find((s) => s.id === sheetId)?.departures.some((d) => d.d === initial.date && d.s !== "c") ? initial.date : ""));
  const [pax, setPax] = useState(() => Math.min(config.maxPax, Math.max(config.minPax, initial.pax || sheet.paxBasis || config.minPax)));
  const [calOpen, setCalOpen] = useState(false);
  const [liked, toggleLike] = useWish(pkg.id);
  // 최근 본 상품(이 브라우저에만 적는다 — 마이페이지의 ‘찜 · 최근 본 상품’이 읽는다)
  useEffect(() => { rememberViewed(pkg.id); }, [pkg.id]);
  const photos = [...new Set([pkg.image, ...pkg.gallery])];
  const dates = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!calOpen) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !dates.current?.contains(e.target as Node)) setCalOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [calOpen]);

  function chooseSheet(id: string) {
    setSheetId(id);
    const next = pkg.sheets.find((s) => s.id === id);
    if (date && !next?.departures.some((d) => d.d === date && d.s !== "c")) setDate(""); // 그 일정에 없는 출발일이면 다시 고르게 한다
  }

  const dep = date ? byDate.get(date) : undefined;
  const open = sheet.departures.filter((d) => d.s === "o" && d.p != null);
  const lowest = sheet.minPrice != null ? open.filter((d) => d.p === sheet.minPrice).map((d) => d.d) : [];
  const bookable = dep?.s === "o" && dep.p != null;
  const total = bookable ? (dep.p as number) * pax : null;
  const deposit = total != null ? depositOf(total, pax, config) : null;
  const first = sheet.departures.find((d) => d.s !== "c")?.d ?? "";
  const last = sheet.departures.at(-1)?.d;
  const consultHref = `/sgl/consult?package=${encodeURIComponent(pkg.id)}&sheet=${encodeURIComponent(sheet.id)}${date ? `&date=${date}` : ""}&pax=${pax}`;
  const days = itinerary(sheet);
  const policy = cancelPolicy(config);

  const kinds = [...new Set(pkg.sheets.map((s) => `${s.nights}박 ${playText(s.holes)}`))];
  const air = sheet.saleType === "air";
  /** 고른 일정의 한눈 요약. 일정을 바꾸면 함께 바뀐다 */
  const facts: { emblem: EmblemName; title: string; text: string }[] = [
    { emblem: regionEmblem(pkg.region), title: pkg.region, text: pkg.area },
    { emblem: "night", title: `${sheet.nights}박 ${sheet.nights + 1}일`, text: [...new Set(sheet.stays.map((s) => s.hotel))].join(", ") },
    sheet.holes > 0 ? { emblem: "score", title: `${sheet.holes}홀`, text: `라운드 ${sheet.rounds.length}회` } : { emblem: "camera", title: "자유여행", text: "골프 라운드 없음" },
    air ? { emblem: "plane", title: "항공 포함", text: pkg.airline ? `${pkg.airline} 왕복` : "왕복 항공권" } : { emblem: "bag", title: "현지 합류", text: "항공 별도" },
  ];
  const rows: [string, string][] = [
    ...(sheet.rounds.length ? [["골프장", [...new Set(sheet.rounds.map((r) => r.course))].join(", ")] as [string, string]] : []),
    ["출발", open.length ? `${open.length}일 출발 가능${lowest[0] ? ` · 최저가 ${dateKo(lowest[0])}` : ""}` : "출발일과 요금은 상담으로 안내해 드려요"],
    ["운영", "SGL 골프여행팀"],
  ];

  return (
    <>
      <Gallery photos={photos} title={pkg.title} />
      <div className="sgl-wrap">
        <nav className="sgl-crumb" aria-label="현재 위치">
          <Link href="/">홈</Link><span aria-hidden>›</span>
          <Link href="/#stays">골프여행 상품</Link><span aria-hidden>›</span>
          <span>{pkg.title}</span>
        </nav>
        <div className="sgl-detail">
          <header className="sgl-detail__head">
            <div className="sgl-detail__title">
              <div><h1 className="sgl-h1">{pkg.title}</h1><p>{pkg.country}, {pkg.region}</p></div>
              <button type="button" className={`sgl-heart ${liked ? "is-on" : ""}`} aria-pressed={liked} aria-label={liked ? "찜 해제" : "찜하기"} onClick={toggleLike}><Icon name="heart" size={26} stroke={1.5} /></button>
            </div>
            <ul className="sgl-facts">{facts.map((f) => <li key={f.emblem}><Emblem name={f.emblem} size={40} /><b>{f.title}</b><span>{f.text}</span></li>)}</ul>
            <dl className="sgl-rows">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </header>

          <aside className="sgl-detail__book sgl-panel" aria-label="예약">
            <p className="sgl-book__price">
              {dep?.p != null ? <><small>{dateKo(dep.d)} 출발, 1인</small>{won(dep.p)}</> : sheet.minPrice != null ? <><small>1인 최저가</small>{won(sheet.minPrice)}~</> : <><small>상담으로 안내해 드려요</small>가격 문의</>}
            </p>
            {sheet.careFee && <p className="sgl-book__fee">{careFeeText(sheet.careFee)}</p>}
            {pkg.sheets.length > 1 && (
              <div className="sgl-seg" role="group" aria-label="일정 선택">
                {pkg.sheets.map((s) => <button key={s.id} type="button" aria-pressed={s.id === sheet.id} className={s.id === sheet.id ? "is-on" : ""} onClick={() => chooseSheet(s.id)}>{s.label}<small>{s.minPrice != null ? `${won(s.minPrice)}~` : "가격 문의"}</small></button>)}
              </div>
            )}
            <div className="sgl-pick">
              <div className="sgl-dates" ref={dates}>
                <button type="button" aria-expanded={calOpen} onClick={() => setCalOpen(!calOpen)}><small>가는 날</small><b>{date ? dateKo(date) : "출발일 선택"}</b></button>
                <div><small>오는 날</small><b>{date ? dateKo(addDaysIso(date, sheet.nights)) : `${sheet.nights}박 ${sheet.nights + 1}일`}</b></div>
                {calOpen && first && (
                  <div className="sgl-pop">
                    <Calendar key={sheet.id} priced start={date || open[0]?.d || first} min={first} max={last} from={date || undefined} onPick={(d) => { setDate(d); setCalOpen(false); }}
                      day={(d) => { const x = byDate.get(d); return x && x.s !== "c" ? { price: x.s === "o" ? x.p : null, mark: true, low: x.s === "o" && x.p === sheet.minPrice } : { disabled: true }; }}
                      foot="1인 요금(만원) · '문의'는 상담으로 요금을 안내해 드리는 날입니다" />
                  </div>
                )}
              </div>
              <div className="sgl-row">
                <div><b>인원</b> <span className="sgl-small">{sheet.paxBasis ? `${sheet.paxBasis}인 기준 요금` : `${config.minPax}~${config.maxPax}명`}</span></div>
                <div className="sgl-stepper__ctl">
                  <button type="button" aria-label="인원 줄이기" disabled={pax <= config.minPax} onClick={() => setPax(pax - 1)}>−</button>
                  <span>{pax}</span>
                  <button type="button" aria-label="인원 늘리기" disabled={pax >= config.maxPax} onClick={() => setPax(pax + 1)}>+</button>
                </div>
              </div>
            </div>
            {total != null && (
              <div className="sgl-total">
                <span>총 결제 금액 <span className="sgl-small">{won(dep!.p as number)} × {pax}명</span></span>
                <b>{won(total)}</b>
              </div>
            )}
            {deposit != null && <p className="sgl-small" style={{ margin: "6px 0 0" }}>예약금 {won(deposit)}만 먼저 결제하고, 잔금은 출발 {config.balanceDueDays}일 전까지 내실 수 있어요.</p>}
            <div className="sgl-book__acts">
              {bookable
                ? <Link className="sgl-btn sgl-btn--full" href={`/sgl/book?sheet=${encodeURIComponent(sheet.id)}&date=${date}&pax=${pax}`}>예약하기</Link>
                : date
                  ? <Link className="sgl-btn sgl-btn--full" href={consultHref}>이 날짜로 상담 신청</Link>
                  : <button type="button" className="sgl-btn sgl-btn--full" onClick={() => setCalOpen(true)}>출발일 선택하기</button>}
              {(bookable || !date) && <Link className="sgl-btn sgl-btn--line sgl-btn--full" href={consultHref}>상담 문의</Link>}
            </div>
            {sheet.paxBasis && pax !== sheet.paxBasis && <p className="sgl-note">{sheet.paxBasis}인 기준 요금입니다. 인원이 다르면 {sheet.holes > 0 ? "골프장·차량" : "객실·차량"} 조건에 따라 요금이 달라질 수 있으며, 예약 후 담당자가 확정 금액을 안내해 드립니다.</p>}
            {sheet.note && <p className="sgl-note">{sheet.note}</p>}
          </aside>

          <div className="sgl-detail__body">
            <Tabs items={[{ id: "intro", label: "상품 소개" }, { id: "plan", label: "일정" }, { id: "include", label: "포함 사항" }, ...(policy.length ? [{ id: "policy", label: "취소 · 환불" }] : [])]} />
            <section className="sgl-part" id="intro">
              <h2 className="sgl-h3">상품 소개</h2>
              <p>{pkg.description || `${pkg.area}의 ${pkg.region}에서 즐기는 ${kinds.join(" · ")} ${pkg.sheets.some((s) => s.holes > 0) ? "골프여행" : "일정"}입니다. ${pkg.summary}`}</p>
              {pkg.highlights.length > 0 && <ul className="sgl-list" style={{ marginTop: 16 }}>{pkg.highlights.map((h) => <li key={h}><Icon name="check" size={18} stroke={1.8} />{h}</li>)}</ul>}
            </section>
            <section className="sgl-part" id="plan">
              <h2 className="sgl-h3">일정 · {sheet.label}</h2>
              <ol className="sgl-days">{days.map((lines, i) => <li key={i}><b>{i + 1}일차</b><div>{lines.map((l) => <p key={l.text}><Icon name={l.icon} size={20} stroke={1.4} />{l.text}</p>)}</div></li>)}</ol>
              <p className="sgl-small">항공 스케줄과 골프장 배정은 현지 사정에 따라 바뀔 수 있으며, 변경 시 미리 안내해 드립니다.</p>
            </section>
            <section className="sgl-part" id="include">
              <h2 className="sgl-h3">포함 사항</h2>
              <ul className="sgl-list sgl-list--two">{sheet.includes.map((t) => <li key={t}><Icon name={includeIcon(t)} size={22} stroke={1.4} />{t}</li>)}</ul>
              <h3>불포함 사항</h3>
              <ul className="sgl-list sgl-list--two">{[...sheet.excludes, ...(sheet.careFee ? [careFeeText(sheet.careFee)] : [])].map((t) => <li key={t}><Icon name="x" size={20} stroke={1.4} />{t}</li>)}</ul>
              {sheet.notes.length > 0 && <><h3>알아 두실 점</h3><ul className="sgl-dots">{sheet.notes.map((t) => <li key={t}>{t}</li>)}</ul></>}
            </section>
            {policy.length > 0 && <section className="sgl-part" id="policy"><h2 className="sgl-h3">취소 · 환불 규정</h2>{policy.map((t) => <p key={t}>{t}</p>)}</section>}
          </div>
        </div>
      </div>
    </>
  );
}
