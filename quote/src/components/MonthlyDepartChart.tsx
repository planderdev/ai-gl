"use client";
import Link from "next/link";
import { useState } from "react";
import { niceMax, type MonthPoint } from "@/lib/trips/dashboard";

/**
 * 대시보드 › 월별 출발 현황: 1~12월 출발 예약의 판매금액과 인원.
 * 단위가 다른 두 값을 한 축에 겹치지 않고 위아래 두 그래프로 나눠 그린다(월 칸은 같이 쓴다).
 * 달 위에 올리면 위쪽 요약이 그 달 값으로 바뀌고, 누르면 그 달의 예약 현황으로 간다.
 */
const man = (won: number) => Math.round(won / 10000);
const num = (n: number) => n.toLocaleString("ko-KR");

function Panel({ title, unit, values, hover, cur, onHover, hrefs, labels }: { title: string; unit: string; values: number[]; hover: number | null; cur: number; onHover: (i: number | null) => void; hrefs: string[]; labels: string[] }) {
  const max = niceMax(Math.max(0, ...values));
  const ticks = Number.isInteger(max / 2) ? [max, max / 2, 0] : [max, 0];
  const peak = values.indexOf(Math.max(...values));
  const empty = values.every((v) => v === 0);
  return (
    <figure className="m-0">
      <figcaption className="mb-1.5 flex items-baseline gap-1.5 text-[13px] font-bold text-[var(--admin-text-strong)]">{title}<span className="text-xs font-medium text-[var(--admin-text-soft)]">{unit}</span></figcaption>
      <div className="grid grid-cols-[auto_1fr] gap-x-2">
        <div className="relative h-32 w-10 text-right text-[11px] tabular-nums text-[var(--admin-text-soft)]" aria-hidden>
          {ticks.map((t) => <span key={t} className="absolute right-0 -translate-y-1/2 leading-none" style={{ top: `${(1 - t / max) * 100}%` }}>{num(t)}</span>)}
        </div>
        <div className="relative h-32">
          {ticks.map((t) => <span key={t} className="absolute inset-x-0 h-px bg-[var(--admin-border)]" style={{ top: `${(1 - t / max) * 100}%` }} aria-hidden />)}
          <div className="relative grid h-full grid-cols-12">
            {values.map((v, i) => {
              const on = hover === i;
              const showValue = v > 0 && (on || (hover == null && (i === peak || i === cur)));
              return (
                <Link key={i} href={hrefs[i]} aria-label={labels[i]} onMouseEnter={() => onHover(i)} onMouseLeave={() => onHover(null)} onFocus={() => onHover(i)} onBlur={() => onHover(null)}
                  className={`relative flex h-full items-end justify-center rounded-t-md outline-none ${on ? "bg-[var(--admin-surface-muted)]" : ""}`}>
                  <span className="relative block w-[60%] max-w-6 rounded-t-[4px] bg-[var(--admin-primary)]" style={{ height: `${(v / max) * 100}%`, minHeight: v > 0 ? 2 : 0, opacity: hover == null || on ? 1 : 0.45 }}>
                    {showValue && <span className="absolute bottom-full left-1/2 mb-0.5 -translate-x-1/2 whitespace-nowrap text-[11px] font-bold tabular-nums text-[var(--admin-text-strong)]">{num(v)}</span>}
                  </span>
                </Link>
              );
            })}
          </div>
          {empty && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-[var(--admin-text-soft)]">이 해에 출발하는 예약이 없습니다</p>}
        </div>
      </div>
    </figure>
  );
}

export default function MonthlyDepartChart({ points, thisMonth, hrefs }: { points: MonthPoint[]; thisMonth: string; hrefs: string[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const cur = points.findIndex((p) => p.ym === thisMonth);
  const total = points.reduce((a, p) => ({ count: a.count + p.count, people: a.people + p.people, sale: a.sale + p.sale, receivable: a.receivable + p.receivable }), { count: 0, people: 0, sale: 0, receivable: 0 });
  const shown = hover == null ? total : points[hover];
  const labels = points.map((p) => `${p.month}월 출발 ${p.count}건, ${p.people}명, 판매 ${num(man(p.sale))}만원`);
  return (
    <div className="space-y-4">
      <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-[var(--admin-text-muted)]" aria-live="polite">
        <b className="text-[var(--admin-text-strong)]">{hover == null ? "연간 합계" : `${points[hover].month}월`}</b>
        <span>출발 <b className="tabular-nums text-[var(--admin-text-strong)]">{num(shown.count)}</b>건</span>
        <span>인원 <b className="tabular-nums text-[var(--admin-text-strong)]">{num(shown.people)}</b>명</span>
        <span>판매 <b className="tabular-nums text-[var(--admin-text-strong)]">{num(man(shown.sale))}</b>만원</span>
        {shown.receivable > 0 && <span>미수 <b className="tabular-nums text-[var(--admin-danger)]">{num(man(shown.receivable))}</b>만원</span>}
      </p>
      <Panel title="판매금액" unit="만원" values={points.map((p) => man(p.sale))} hover={hover} cur={cur} onHover={setHover} hrefs={hrefs} labels={labels} />
      <Panel title="출발 인원" unit="명" values={points.map((p) => p.people)} hover={hover} cur={cur} onHover={setHover} hrefs={hrefs} labels={labels} />
      <div className="grid grid-cols-[auto_1fr] gap-x-2" aria-hidden>
        <span className="w-10" />
        <div className="grid grid-cols-12 text-center text-xs tabular-nums">
          {points.map((p, i) => <span key={p.ym} className={i === cur ? "font-bold text-[var(--admin-primary)]" : hover === i ? "font-bold text-[var(--admin-text-strong)]" : "text-[var(--admin-text-muted)]"}>{p.month}월</span>)}
        </div>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-[var(--admin-text-muted)]">표로 보기</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="admin-table">
            <thead><tr><th>출발 월</th><th className="num">건수</th><th className="num">인원</th><th className="num">판매금액</th><th className="num">미수</th></tr></thead>
            <tbody>
              {points.map((p, i) => <tr key={p.ym}><td><Link href={hrefs[i]} className="font-semibold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{p.month}월</Link></td><td className="num">{num(p.count)}</td><td className="num">{num(p.people)}</td><td className="num">{num(p.sale)}</td><td className="num">{num(p.receivable)}</td></tr>)}
              <tr className="bg-[var(--admin-surface-muted)] font-bold"><td>합계</td><td className="num">{num(total.count)}</td><td className="num">{num(total.people)}</td><td className="num">{num(total.sale)}</td><td className="num">{num(total.receivable)}</td></tr>
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
