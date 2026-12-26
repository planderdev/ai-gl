"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { isAuthScreen, MEMBER_RETURN_COOKIE, MEMBER_RETURN_MAX_AGE } from "@/lib/members/labels";
import { CARD_PHOTO_W, sized, type SglConfig } from "@/lib/sgl/config";
import { Icon } from "./icons";
import { LogoMark } from "./Logo";

/* ---------- 공유 요소 비행: 카드 사진이 상세의 큰 사진 자리로 날아간다 ---------- */
type Rect = { left: number; top: number; width: number; height: number };
interface Flight { start: (el: Element, src: string, href: string) => void; land: (src: string, target: HTMLElement) => boolean }
const FlightContext = createContext<Flight>({ start: () => {}, land: () => false });
export const useFlight = () => useContext(FlightContext);
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const FLIGHT_MS = 650;
/**
 * 날아가는 중인 사진. 홈(`/`)과 상세(`/sgl/p/…`)는 서로 다른 layout 이 그려서 넘어갈 때 이 틀이 통째로 새로 그려진다
 * → ref 가 아니라 모듈에 두어야 새 틀이 이어받는다.
 */
let pending: { src: string; from: Rect; timer: number } | null = null;
const place = (node: HTMLElement, r: Rect, radius: number) => Object.assign(node.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: `${radius}px` });

function FlightProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const layer = useRef<HTMLDivElement>(null);

  const clear = useCallback(() => {
    if (pending) window.clearTimeout(pending.timer);
    pending = null;
    if (layer.current) layer.current.style.display = "none";
  }, []);

  const start = useCallback((el: Element, src: string, href: string) => {
    const node = layer.current;
    if (node && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const { left, top, width, height } = el.getBoundingClientRect();
      const from = { left, top, width, height };
      clear();
      place(node, from, 12);
      node.style.backgroundImage = `url("${sized(src, CARD_PHOTO_W)}")`;
      node.style.display = "block";
      pending = { src, from, timer: window.setTimeout(clear, 6000) }; // 상세가 끝내 뜨지 않으면 치운다
    }
    router.push(href);
  }, [clear, router]);

  const land = useCallback((src: string, target: HTMLElement) => {
    const p = pending, node = layer.current;
    if (!p || !node) return false; // 날아오는 사진이 없거나 이미 내려앉는 중(개발 모드는 효과를 두 번 실행한다)
    if (p.src !== src) { clear(); return false; }
    window.clearTimeout(p.timer);
    pending = null;
    // 틀이 새로 그려졌으면 이 층도 새것이다 → 떠난 자리에 같은 사진을 다시 놓는다
    place(node, p.from, 12);
    node.style.backgroundImage = `url("${sized(src, CARD_PHOTO_W)}")`;
    node.style.display = "block";
    target.classList.add("is-flying");
    const begin = () => {
      const to = target.getBoundingClientRect();
      const t0 = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, now - t0) / FLIGHT_MS), e = easeInOutCubic(t);
        const lerp = (a: number, b: number) => a + (b - a) * e;
        place(node, { left: lerp(p.from.left, to.left), top: lerp(p.from.top, to.top), width: lerp(p.from.width, to.width), height: lerp(p.from.height, to.height) }, lerp(12, 0));
        if (t < 1) requestAnimationFrame(step);
        else {
          // 큰 사진을 다 받기 전이면 날아온 사진이 그 자리에 남아 보이게 밑에 깔아 둔다
          target.style.backgroundImage = node.style.backgroundImage;
          target.classList.remove("is-flying");
          node.style.display = "none";
        }
      };
      requestAnimationFrame(step);
    };
    // 새 화면이 맨 위로 스크롤된 뒤의 위치를 재려고 두 프레임 기다린다
    requestAnimationFrame(() => requestAnimationFrame(begin));
    return true;
  }, [clear]);

  return (
    <FlightContext.Provider value={{ start, land }}>
      {/* 화면(children)보다 앞에 둔다 — 상세의 사진 띠가 land 를 부를 때 이 층의 ref 가 이미 붙어 있어야 한다 */}
      <div ref={layer} className="sgl-flight" style={{ display: "none" }} aria-hidden />
      {children}
    </FlightContext.Provider>
  );
}

/* ---------- 머리줄 ---------- */
const LINKS = [
  { href: "/#stays", label: "골프여행 상품" },
  { href: "/#how", label: "이용 방법" },
  { href: "/sgl/consult", label: "상담 문의" },
  { href: "/sgl/lookup", label: "예약 조회" },
];
/** 회원 로그인 링크: "in" 로그인한 회원(마이페이지) · "out" 로그인 전(로그인) · null 회원 로그인이 닫혀 있어 링크를 보이지 않는다 */
export type MemberLink = "in" | "out" | null;
/**
 * ‘로그인’을 누를 때 지금 보고 있는 화면의 주소(경로 + 쿼리)를 쿠키에 적어 둔다 → 로그인(처음이면 가입까지)을 마치면 그 화면으로 돌아온다.
 * 로그인 · 가입 화면에서 누른 것은 적지 않는다(먼저 적어 둔 화면을 지키려고). 서버는 이 값을 고객 화면 주소인지 거른 뒤에만 쓴다.
 */
function rememberPage() {
  const here = window.location.pathname + window.location.search;
  if (isAuthScreen(here)) return;
  document.cookie = `${MEMBER_RETURN_COOKIE}=${encodeURIComponent(here)}; Max-Age=${MEMBER_RETURN_MAX_AGE}; Path=/; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
}
/** 머리줄 · 푸터에 놓는 회원 링크. 로그인 · 마이페이지는 쿠키를 읽는 화면이라 미리 받아 두지 않는다 */
export function MemberNavLink({ member, icon = false }: { member: MemberLink; icon?: boolean }) {
  const path = usePathname();
  if (!member) return null;
  const mark = icon ? <Icon name="user" size={18} /> : null;
  if (member === "in") return <Link href="/sgl/me" prefetch={false} aria-current={path === "/sgl/me" || path.startsWith("/sgl/me/") ? "page" : undefined}>{mark} 마이페이지</Link>;
  return <Link href="/sgl/login" prefetch={false} onClick={rememberPage} aria-current={path === "/sgl/login" ? "page" : undefined}>{mark} 로그인</Link>;
}
function Nav({ config, member }: { config: ChromeConfig; member: MemberLink }) {
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !menu.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const links = LINKS.map((l) => <Link key={l.href} href={l.href} aria-current={path === l.href ? "page" : undefined}>{l.label}</Link>);
  const account = <MemberNavLink member={member} icon />;
  return (
    <header className={`sgl-nav ${scrolled || open ? "is-scrolled" : ""}`}>
      <Link href="/" className="sgl-logo" aria-label={`${config.brand} 홈`}><LogoMark brand={config.brand} /></Link>
      <nav className="sgl-nav__links" aria-label="주요 메뉴">
        {links}
        <span className="sgl-nav__divider" aria-hidden />
        {config.kakaoUrl && <a href={config.kakaoUrl} target="_blank" rel="noreferrer">카카오톡 상담</a>}
        <a href={`tel:${config.tel}`} className="sgl-nav__tel" aria-label={`고객센터 ${config.tel}`}><Icon name="phone" size={18} /> {config.tel}</a>
        {account}
      </nav>
      <div className="sgl-nav__menu" ref={menu}>
        {/* 좁은 화면: 메뉴를 열지 않아도 로그인(로그인한 회원은 마이페이지)이 머리줄에 바로 보인다(2026-12-26 사용자 지시) */}
        {member && <span className="sgl-nav__quick" onClick={() => setOpen(false)}><MemberNavLink member={member} /></span>}
        <button type="button" className="sgl-nav__btn" aria-expanded={open} aria-label={open ? "메뉴 닫기" : "메뉴 열기"} onClick={() => setOpen(!open)}><Icon name={open ? "x" : "menu"} size={24} /></button>
        {open && (
          <nav className="sgl-menu" aria-label="주요 메뉴" onClick={() => setOpen(false)}>
            {links}
            {account}
            {config.kakaoUrl && <a href={config.kakaoUrl} target="_blank" rel="noreferrer">카카오톡 상담</a>}
            <a href={`tel:${config.tel}`}><Icon name="phone" size={18} /> {config.tel}</a>
          </nav>
        )}
      </div>
    </header>
  );
}

/**
 * 화면 틀(머리줄 · 메뉴)이 쓰는 설정. 클라이언트 컴포넌트의 props 는 페이지 데이터로 그대로 내려가므로
 * 설정 전체(입금 계좌 · 안내문 · 예약금 규칙)를 넘기지 않고 쓰는 칸만 받는다.
 */
export type ChromeConfig = Pick<SglConfig, "brand" | "tel" | "kakaoUrl">;

export default function Chrome({ config, member = null, children }: { config: ChromeConfig; member?: MemberLink; children: ReactNode }) {
  return (
    <FlightProvider>
      <Nav config={config} member={member} />
      {children}
    </FlightProvider>
  );
}

/**
 * 상세 맨 위의 사진 띠. 손가락으로 밀거나 양쪽 단추로 넘기고, 오른쪽 아래에 몇 번째 사진인지 적는다.
 * 카드를 누르고 들어오면 그 카드의 사진이 날아와 첫 사진 자리에 내려앉는다(그동안 띠는 가려 둔다).
 */
export function Gallery({ photos, title }: { photos: string[]; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const { land } = useFlight();
  const first = photos[0];
  useLayoutEffect(() => { if (box.current) land(first, box.current); }, [land, first]);

  const move = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const next = (at + dir + photos.length) % photos.length;
    // 끝에서 처음으로 돌아갈 때는 지나온 사진을 되감지 않고 바로 바꾼다
    el.scrollTo({ left: next * el.clientWidth, behavior: Math.abs(next - at) > 1 || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <div ref={box} className="sgl-gallery" role="group" aria-label={`${title} 사진`}>
      <div ref={track} className="sgl-gallery__track" onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
        {photos.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- 크기를 주소로 정하는 외부 사진이라 이미지 최적화를 거치지 않는다
          <img key={src} src={sized(src, 2000)} alt={`${title} 사진 ${i + 1}`} loading={i === 0 ? "eager" : "lazy"} />
        ))}
      </div>
      {photos.length > 1 && (
        <>
          <button type="button" className="sgl-gallery__arrow is-prev" aria-label="이전 사진" onClick={() => move(-1)}><Icon name="prev" size={20} stroke={1.8} /></button>
          <button type="button" className="sgl-gallery__arrow is-next" aria-label="다음 사진" onClick={() => move(1)}><Icon name="next" size={20} stroke={1.8} /></button>
          <span className="sgl-gallery__count" aria-live="polite">{at + 1} / {photos.length}</span>
        </>
      )}
    </div>
  );
}
