"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

/** 가로로 넘기는 줄의 공통 동작: 앞뒤로 더 있는지 재고, 한 화면씩 넘긴다(상품 · 포스터 · 티켓 목록과 테마 줄이 함께 쓴다) */
export function useRail() {
  const track = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ prev: false, next: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const prev = el.scrollLeft > 4, next = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setMore((m) => (m.prev === prev && m.next === next ? m : { prev, next }));
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener("scroll", measure); };
  }, [measure]);

  const to = useCallback((left: number) => track.current?.scrollTo({ left, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), []);
  const move = (dir: 1 | -1) => { const el = track.current; if (el) to(el.scrollLeft + dir * el.clientWidth * 0.82); };
  return { track, more, move, to };
}

/**
 * 가로로 넘기는 목록(상품 · 포스터 · 출발 티켓). 손가락 · 트랙패드로 밀거나 오른쪽/왼쪽 단추로 한 화면씩 넘긴다.
 * 목록이 통째로 바뀌는 곳(테마를 고르는 상품 목록)은 부르는 쪽에서 key 를 바꿔 처음 자리로 돌린다.
 * 단추는 더 넘길 것이 있는 쪽에만 보인다(마우스를 쓰는 넓은 화면에서만 — 좁은 화면은 다음 카드가 잘려 보이는 것으로 알린다).
 */
export default function Rail({ label, children }: { label: string; children: ReactNode }) {
  const { track, more, move } = useRail();
  return (
    <div className="sgl-rail" role="group" aria-label={label}>
      <div ref={track} className="sgl-rail__track">{children}</div>
      {more.prev && <button type="button" className="sgl-rail__btn is-prev" aria-label={`${label} 이전`} onClick={() => move(-1)}><Icon name="prev" size={20} stroke={1.8} /></button>}
      {more.next && <button type="button" className="sgl-rail__btn is-next" aria-label={`${label} 다음`} onClick={() => move(1)}><Icon name="next" size={20} stroke={1.8} /></button>}
    </div>
  );
}
