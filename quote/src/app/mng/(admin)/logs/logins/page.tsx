import Link from "next/link";
import PageHead from "@/components/PageHead";
import { browserOf, listLoginLogs, LOG_HARD_CAP, loginLogKeepDays } from "@/lib/logs/service";
import { displayName } from "@/lib/auth/session";
import { requirePage } from "@/lib/auth/access";
import { todayKst } from "@/lib/crawler/airseoul";
import { hrefOf, isDay, oneOf, shiftDays, str } from "@/lib/period";

export const dynamic = "force-dynamic";
/** 처음 열 때 보여 주는 기간(일)과 한 번에 그리는 줄 수 */
const DEFAULT_DAYS = 30, MAX_ROWS = 500;

/** UTC ISO → 한국시간 "26-12-05 14:03:22" */
const kst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(2, 19).replace("T", " ");
const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/** 기준정보 › 로그인 이력: 누가 언제 어디서 로그인했는지, 실패한 시도는 무엇인지 */
export default async function LoginLogsPage({ searchParams }: PageProps<"/mng/logs/logins">) {
  await requirePage("logs.view"); // 관리자만
  const sp = await searchParams;
  const today = todayKst();
  const from = isDay(sp.from) ? sp.from : shiftDays(today, -DEFAULT_DAYS), to = isDay(sp.to) ? sp.to : today;
  const result = oneOf(sp.result, ["", "ok", "fail"] as const, ""), q = str(sp.q).toLowerCase();
  const [all, keepDays] = await Promise.all([listLoginLogs(), loginLogKeepDays()]);
  const rows = all.filter((l) => { const d = kstDay(l.at); return d >= from && d <= to && (!result || (result === "ok" ? l.ok : !l.ok)) && (!q || [l.name, l.ip ?? "", l.reason ?? ""].some((x) => x.toLowerCase().includes(q))); });
  const week = shiftDays(today, -6);
  const recent = all.filter((l) => kstDay(l.at) >= week);
  return (
    <>
      <PageHead
        crumb="부가정보"
        title="로그인 이력"
        desc={<>이 관리자 화면에 로그인한 기록입니다. 성공과 실패를 모두 남기고, 비밀번호는 적지 않습니다. 기록은 <b>{keepDays.toLocaleString()}일 동안 보관합니다</b>(<Link href="/mng/cms/settings/general" className="underline">설정 › 기본 설정</Link>의 ‘로그인 이력 보관 일수’). 이보다 오래된 기록은 다음 로그인 때 지워지고, 기록이 {LOG_HARD_CAP.toLocaleString()}건을 넘으면 오래된 것부터 지웁니다. 처음에는 최근 {DEFAULT_DAYS}일을 보여 주니, 더 앞의 기록은 기간을 바꿔 조회하세요. 모르는 접속 주소나 반복되는 실패가 보이면 비밀번호를 바꾸세요.</>}
        stats={[
          { label: "오늘 로그인", value: `${all.filter((l) => l.ok && kstDay(l.at) === today).length}회` },
          { label: "최근 7일 로그인", value: `${recent.filter((l) => l.ok).length}회` },
          { label: "최근 7일 실패", value: `${recent.filter((l) => !l.ok).length}회` },
          { label: "최근 7일 로그인한 계정", value: `${new Set(recent.filter((l) => l.ok).map((l) => l.name.toLowerCase())).size}개` },
          { label: "보관 중", value: `${all.length}건` },
        ]}
      />
      <section className="admin-card">
        <form className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] p-3 text-sm">
          <label className="flex items-center gap-1.5 text-xs text-[var(--admin-text-muted)]">기간 <input type="date" name="from" defaultValue={from} /> ~ <input type="date" name="to" defaultValue={to} /></label>
          <select name="result" defaultValue={result} aria-label="결과"><option value="">결과 전체</option><option value="ok">성공</option><option value="fail">실패</option></select>
          <input name="q" defaultValue={str(sp.q)} placeholder="아이디 · 접속 주소" className="w-48" aria-label="검색" />
          <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
          <Link href={hrefOf("/mng/logs/logins", { result: "fail" })} className="btn-ghost">실패만</Link>
          {(sp.from || sp.to || result || q) && <Link href="/mng/logs/logins" className="text-xs text-[var(--admin-text-muted)] underline">초기화</Link>}
          <span className="ml-auto text-[var(--admin-text-muted)]"><b className="text-[var(--admin-text-strong)]">{rows.length.toLocaleString()}</b>건</span>
        </form>
        {rows.length > MAX_ROWS && <p className="border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-3 py-2 text-sm text-[var(--admin-text-muted)]">조건에 맞는 {rows.length.toLocaleString()}건 가운데 최근 {MAX_ROWS}건만 보여 줍니다. 나머지는 기간을 좁히거나 아이디 · 접속 주소로 검색해 보세요.</p>}
        <div className="max-h-[70vh] overflow-auto">
          <table className="admin-table">
            <thead className="sticky top-0 z-10"><tr><th>일시(한국시간)</th><th>아이디</th><th>결과</th><th>사유</th><th>접속 주소(IP)</th><th>브라우저</th></tr></thead>
            <tbody>
              {rows.slice(0, MAX_ROWS).map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap tabular-nums">{kst(l.at)}</td>
                  <td className="font-bold text-[var(--admin-text-strong)]">{displayName(l.name)}{displayName(l.name) !== l.name && <span className="ml-1.5 text-xs font-normal text-[var(--admin-text-soft)]">{l.name}</span>}</td>
                  <td>{l.ok ? <span className="admin-chip admin-chip--success">성공</span> : <span className="admin-chip admin-chip--danger">실패</span>}</td>
                  <td className="text-[var(--admin-text-muted)]">{l.reason ?? "-"}</td>
                  <td className="tabular-nums text-[var(--admin-text-muted)]">{l.ip ?? "-"}</td>
                  <td className="text-[var(--admin-text-muted)]" title={l.ua}>{browserOf(l.ua) || "-"}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={6} className="py-10 text-center text-[var(--admin-text-muted)]">{all.length ? "조건에 맞는 기록이 없습니다." : "아직 기록이 없습니다. 이 기능을 넣은 뒤의 로그인부터 쌓입니다."}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
