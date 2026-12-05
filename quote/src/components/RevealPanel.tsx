"use client";
import { useEffect, useRef, type ReactNode } from "react";

/** 표 아래 상세 칸. 고른 줄(watch)이 바뀌면 그 줄과 이 칸이 화면 안에 들어오게 한다 */
export default function RevealPanel({ watch, className, children }: { watch: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    document.querySelector('tr[data-selected="true"]')?.scrollIntoView({ block: "nearest" });
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [watch]);
  return <section ref={ref} className={className} aria-label="고른 예약 상세">{children}</section>;
}
