"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from "react";
import { addDaysIso, dateShort, diffDays, regionInfo, sized, type HeroSlide, type PublicPackage } from "@/lib/sgl/config";
import Calendar from "./Calendar";
import { Icon } from "./icons";
import PackageCard, { type CardPick } from "./PackageCard";
import Rail from "./Rail";

const FADE_MS = 800; // sgl.css 의 .sgl-hero__photo.is-cur 전환 시간과 같다
const AUTO_MS = 6000;
const two = (n: number) => String(n).padStart(2, "0");

/* ---------- 히어로: 사진 3장이 겹쳐 떠오르며 바뀐다 ---------- */
function Hero({ slides }: { slides: HeroSlide[] }) {
  const [cur, setCur] = useState(0);
  const [prev, setPrev] = useState(-1);
  const [paused, setPaused] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const hold = useRef(false); // 마우스를 올렸거나 안쪽에 초점이 있으면 저절로 넘기지 않는다
  const touchX = useRef<number | null>(null);
  const n = slides.length;

  /** 새 사진을 다 받아 풀어 둔 뒤에만 넘긴다 — 덜 받은 사진이 조각나 보이거나 빈 화면으로 넘어가지 않게. 전환 중에 누른 것은 무시한다 */
  const go = useCallback((i: number) => {
    const img = frame.current?.querySelectorAll<HTMLImageElement>(".sgl-hero__photo")[i];
    if (!img || busy.current || i === cur) return;
    busy.current = true;
    img.decode().then(() => {
      setPrev(cur);
      setCur(i);
      window.setTimeout(() => { busy.current = false; setPrev(-1); }, FADE_MS);
    }, () => { busy.current = false; });
  }, [cur]);

  useEffect(() => {
    const el = frame.current;
    if (!el || paused || n < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(el);
    const timer = window.setInterval(() => { if (visible && !hold.current && !document.hidden) go((cur + 1) % n); }, AUTO_MS);
    return () => { io.disconnect(); window.clearInterval(timer); };
  }, [cur, paused, n, go]);

  const onTouchEnd = (e: TouchEvent) => {
    const dx = touchX.current == null ? 0 : e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 44) go((cur + (dx < 0 ? 1 : n - 1)) % n);
  };

  return (
    <section className="sgl-hero" aria-roledescription="carousel" aria-label="SGL 일본 골프여행">
      <div ref={frame} className="sgl-hero__frame" onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }} onTouchEnd={onTouchEnd}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") hold.current = true; }} onPointerLeave={() => { hold.current = false; }} onFocus={() => { hold.current = true; }} onBlur={() => { hold.current = false; }}>
        {slides.map((s, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- 크기를 주소로 정하는 외부 사진이라 이미지 최적화를 거치지 않는다
          <img key={s.photo} className={`sgl-hero__photo ${i === cur ? "is-cur" : i === prev ? "is-prev" : ""}`} src={sized(s.photo, 2000)} alt="" style={{ objectPosition: s.position }} fetchPriority={i === 0 ? "high" : "low"} />
        ))}
        <div className="sgl-hero__shade" />
        {/* 제목은 사진과 다른 층이다 — 나가는 제목이 사라진 뒤에 새 제목이 나온다(sgl.css 의 .sgl-hero__text) */}
        {slides.map((s, i) => {
          const Title = i === 0 ? "h1" : "p";
          return (
            <div key={s.photo} className={`sgl-hero__text ${i === cur ? "is-cur" : ""}`}>
              <Title className="sgl-hero__title">{s.title.map((line) => <span key={line}>{line} </span>)}</Title>
              <p>{s.desc}</p>
            </div>
          );
        })}
        {n > 1 && (
          <>
            <button type="button" className="sgl-hero__arrow is-prev" aria-label="이전 사진" onClick={() => go((cur + n - 1) % n)}><Icon name="prev" size={36} stroke={1} /></button>
            <button type="button" className="sgl-hero__arrow is-next" aria-label="다음 사진" onClick={() => go((cur + 1) % n)}><Icon name="next" size={36} stroke={1} /></button>
            <div className="sgl-hero__bar">
              <span className="sgl-hero__track" aria-hidden><i style={{ "--p": (cur + 1) / n } as React.CSSProperties} /></span>
              <span>{two(cur + 1)} / {two(n)}</span>
              <button type="button" className="sgl-hero__pause" aria-label={paused ? "사진 자동 넘김 켜기" : "사진 자동 넘김 멈추기"} onClick={() => setPaused(!paused)}><Icon name={paused ? "play" : "pause"} size={18} stroke={1.8} /></button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/* ---------- 검색바 + 상품 목록 ---------- */
type Pop = "region" | "dates" | "pax" | null;
interface Filter { region: string; from: string; to: string; pax: number }
const EMPTY: Filter = { region: "", from: "", to: "", pax: 0 };

/** 조건에 맞는 출발(상품별로 가장 싼 원가표 하나) */
function match(pkg: PublicPackage, f: Filter): CardPick | null {
  if (f.region && pkg.region !== f.region) return null;
  if (!f.from) return { pax: f.pax || undefined };
  const nights = f.to ? diffDays(f.from, f.to) : 0;
  const hits = pkg.sheets
    .filter((s) => !nights || s.nights === nights)
    .map((s) => ({ s, d: s.departures.find((d) => d.d === f.from && d.s !== "c") }))
    .filter((x): x is { s: PublicPackage["sheets"][number]; d: NonNullable<typeof x.d> } => !!x.d)
    .sort((a, b) => (a.d.p ?? Infinity) - (b.d.p ?? Infinity));
  return hits.length ? { sheetId: hits[0].s.id, date: f.from, price: hits[0].d.p, pax: f.pax || undefined } : null;
}

export default function Landing({ packages, slides, today, minPax, maxPax }: { packages: PublicPackage[]; slides: HeroSlide[]; today: string; minPax: number; maxPax: number }) {
  const [draft, setDraft] = useState<Filter>(EMPTY);
  const [applied, setApplied] = useState<Filter>(EMPTY);
  const [pop, setPop] = useState<Pop>(null);
  const bar = useRef<HTMLDivElement>(null);

  const regions = useMemo(() => [...new Set(packages.map((p) => p.region))], [packages]);
  /** 달력에 점으로 표시할 출발일(고른 지역 기준) */
  const marks = useMemo(() => new Set(packages.filter((p) => !draft.region || p.region === draft.region).flatMap((p) => p.sheets.flatMap((s) => s.departures.filter((d) => d.s !== "c").map((d) => d.d)))), [packages, draft.region]);
  const lastDate = useMemo(() => [...marks].sort().at(-1), [marks]);

  useEffect(() => {
    if (!pop) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !bar.current?.contains(e.target as Node)) setPop(null); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [pop]);

  function pickDate(d: string) {
    if (!draft.from || draft.to || d <= draft.from) setDraft({ ...draft, from: d, to: "" }); // 첫 번째 누름 = 출발일
    else { setDraft({ ...draft, to: d }); setPop("pax"); } // 두 번째 누름 = 귀국일 → 인원으로 넘어간다
  }
  function search() {
    setPop(null);
    setApplied(draft);
    document.getElementById("stays")?.scrollIntoView({ block: "start" });
  }
  /** 지역 단추는 검색 칸의 지역과 같은 값을 쓴다(날짜 · 인원 조건은 그대로) */
  const pickRegion = (region: string) => { setDraft({ ...draft, region }); setApplied({ ...applied, region }); };
  const reset = () => { setDraft(EMPTY); setApplied(EMPTY); };

  const results = packages.map((pkg) => ({ pkg, pick: match(pkg, applied) })).filter((x): x is { pkg: PublicPackage; pick: CardPick } => !!x.pick);
  const sameRegion = packages.filter((p) => !applied.region || p.region === applied.region);
  const shown = results.length ? results : (sameRegion.length ? sameRegion : packages).map((pkg) => ({ pkg, pick: { pax: applied.pax || undefined } as CardPick }));
  const title = applied.from ? "조건에 맞는 골프여행" : applied.region ? `${applied.region} 골프여행` : "추천 골프여행";

  return (
    <>
      <Hero slides={slides} />
      <div ref={bar} className="sgl-search" role="search" aria-label="골프여행 검색">
        <div className="sgl-search__cell">
          <button type="button" className="sgl-field" aria-expanded={pop === "region"} onClick={() => setPop(pop === "region" ? null : "region")}>
            <span className="sgl-field__label">여행지</span>
            <span className={`sgl-field__value ${draft.region ? "is-set" : ""}`}>{draft.region || "어디로 떠날까요?"}</span>
          </button>
          {pop === "region" && (
            <div className="sgl-pop">
              <button type="button" className={`sgl-opt ${!draft.region ? "is-on" : ""}`} onClick={() => { setDraft({ ...draft, region: "" }); setPop("dates"); }}>전체 지역 <small>상품 {packages.length}개</small></button>
              {regions.map((r) => <button key={r} type="button" className={`sgl-opt ${draft.region === r ? "is-on" : ""}`} onClick={() => { setDraft({ ...draft, region: r }); setPop("dates"); }}>{r} <small>상품 {packages.filter((p) => p.region === r).length}개</small></button>)}
            </div>
          )}
        </div>
        <div className="sgl-search__cell">
          <button type="button" className="sgl-field" aria-expanded={pop === "dates"} onClick={() => setPop(pop === "dates" ? null : "dates")}>
            <span className="sgl-field__label">일정</span>
            <span className={`sgl-field__value ${draft.from ? "is-set" : ""}`}>{draft.from ? (draft.to ? `${dateShort(draft.from)} – ${dateShort(draft.to)}, ${diffDays(draft.from, draft.to)}박` : `${dateShort(draft.from)} 출발`) : "가는 날, 오는 날"}</span>
          </button>
          {pop === "dates" && (
            <div className="sgl-pop">
              <Calendar start={draft.from || [...marks].sort()[0] || today} min={addDaysIso(today, 1)} max={lastDate ? addDaysIso(lastDate, 14) : undefined} from={draft.from} to={draft.to} onPick={pickDate}
                day={(d) => ({ mark: marks.has(d) })} foot={draft.from && !draft.to ? "오는 날을 골라 주세요" : "점이 있는 날에 출발 상품이 있어요"} />
            </div>
          )}
        </div>
        <div className="sgl-search__cell">
          <button type="button" className="sgl-field" aria-expanded={pop === "pax"} onClick={() => setPop(pop === "pax" ? null : "pax")}>
            <span className="sgl-field__label">인원</span>
            <span className={`sgl-field__value ${draft.pax ? "is-set" : ""}`}>{draft.pax ? `${draft.pax}명` : "몇 명인가요?"}</span>
          </button>
          {pop === "pax" && (
            <div className="sgl-pop sgl-pop--right">
              <div className="sgl-stepper">
                <div><b>여행 인원</b><small>{minPax}명부터 예약할 수 있어요</small></div>
                <div className="sgl-stepper__ctl">
                  <button type="button" aria-label="인원 줄이기" disabled={draft.pax <= minPax} onClick={() => setDraft({ ...draft, pax: Math.max(minPax, draft.pax - 1) })}>−</button>
                  <span>{draft.pax || 0}</span>
                  <button type="button" aria-label="인원 늘리기" disabled={draft.pax >= maxPax} onClick={() => setDraft({ ...draft, pax: draft.pax ? Math.min(maxPax, draft.pax + 1) : minPax })}>+</button>
                </div>
              </div>
              <p className="sgl-help">{maxPax + 1}명 이상 단체는 상담으로 문의해 주세요.</p>
            </div>
          )}
        </div>
        <button type="button" className="sgl-send" onClick={search}><Icon name="search" size={18} stroke={2} />상품 찾기</button>
      </div>

      <section className="sgl-sec" id="stays">
        <div className="sgl-sec__head">
          <div>
            <h2 className="sgl-h2">{title}</h2>
            <p className="sgl-sub">{(applied.region && regionInfo(applied.region).blurb) || "출발일별 요금을 확인하고 바로 예약하세요"}</p>
          </div>
          <Link className="sgl-more" href="/sgl/consult">맞춤 상담 <Icon name="next" size={16} stroke={2} /></Link>
        </div>
        {regions.length > 1 && (
          <div className="sgl-chips" role="group" aria-label="지역으로 보기">
            {["", ...regions].map((r) => <button key={r} type="button" className="sgl-chip" aria-pressed={applied.region === r} onClick={() => pickRegion(r)}>{r || "전체"}</button>)}
          </div>
        )}
        {(applied.from || applied.pax > 0) && (
          <p className="sgl-filter" aria-live="polite">
            {applied.from && <span>{dateShort(applied.from)}{applied.to ? ` – ${dateShort(applied.to)}, ${diffDays(applied.from, applied.to)}박` : " 출발"}</span>}
            {applied.pax > 0 && <span>{applied.pax}명</span>}
            <span><b>{results.length}</b>개 상품</span>
            <button type="button" className="sgl-linkbtn" onClick={reset}>조건 지우기</button>
          </p>
        )}
        {!packages.length && <div className="sgl-empty"><b>지금 예약할 수 있는 상품을 준비하고 있어요</b>원하시는 일정이 있다면 상담으로 먼저 알려 주세요.</div>}
        {packages.length > 0 && !results.length && <div className="sgl-empty"><b>고르신 날짜에 출발하는 상품이 없어요</b>아래 상품에서 다른 출발일을 확인하거나, 원하시는 일정을 상담으로 알려 주세요.</div>}
        {/* key: 조건이 바뀌면 목록을 처음 자리부터 다시 보여 준다 */}
        {shown.length > 0 && <Rail key={`${applied.region}|${applied.from}|${applied.to}`} label={title}>{shown.map(({ pkg, pick }) => <PackageCard key={pkg.id} pkg={pkg} pick={pick} />)}</Rail>}
      </section>
    </>
  );
}
