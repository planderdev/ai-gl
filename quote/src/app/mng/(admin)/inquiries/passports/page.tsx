import type { Metadata } from "next";
import Link from "next/link";
import PageHead from "@/components/PageHead";
import PassportPurgeButton from "@/components/PassportPurgeButton";
import { todayKst } from "@/lib/crawler/airseoul";
import { dayShort, flowHref } from "@/lib/inquiries/flow";
import { daysAfterTrip } from "@/lib/inquiries/passport-labels";
import { listPassportHoldings } from "@/lib/inquiries/passports";
import { vaultReady } from "@/lib/secure/vault";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "여권 정보 보관 현황" };

/**
 * 상담/예약 › 여권 정보 보관 현황: 여권번호 · 여권 사본이 **남아 있는** 문의를 건별로 모아 본다(파기 관리용).
 * 건수만 보여 주고 여권번호 · 사본은 싣지 않는다. 넣고 보는 일은 문의 진행 화면의 수배서 탭에서 한다.
 * 자동으로 지우지 않는다 — 회사 개인정보처리방침에 적힌 기간이 지난 건을 담당자가 여기서 지운다(2026-12-08 사용자 결정).
 * 동의 받은 날짜(고유식별정보 처리 동의)를 함께 보여 준다 — 날짜 없이 남아 있는 건은 동의를 확인해야 한다.
 */
export default async function PassportHoldingsPage() {
  const today = todayKst();
  const rows = await listPassportHoldings();
  const ended = rows.filter((x) => daysAfterTrip(x.returnDate, today) !== null).length;
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="여권 정보 보관 현황"
        desc={<>일행의 <b>여권번호 · 여권 사본이 남아 있는 문의</b>를 모아 봅니다. 번호와 사본은 이 화면에 나오지 않고, 문의 진행 화면의 <b>수배서</b> 탭에서 넣고 봅니다(볼 때마다 이력에 남습니다). 여권번호 · 만료일은 수배서(인쇄 · 엑셀)에도 실립니다. 시스템이 자동으로 지우지 않으니 <b>회사 개인정보처리방침의 보관 기간이 지난 건은 여기서 지워 주세요</b>.</>}
        stats={[
          { label: "보관 중인 문의", value: `${rows.length.toLocaleString()}건` },
          { label: "여권번호", value: `${rows.reduce((a, x) => a + x.numbers, 0).toLocaleString()}명` },
          { label: "여권 사본", value: `${rows.reduce((a, x) => a + x.images, 0).toLocaleString()}장` },
          { label: "여행이 끝난 건", value: `${ended.toLocaleString()}건` },
        ]}
      />
      {!vaultReady() && <p className="rounded-xl bg-[var(--admin-warning-soft)] px-3 py-2 text-sm text-[var(--admin-warning)]"><i className="ri-lock-line" /> 여권 정보 저장이 아직 열려 있지 않습니다. 서버 환경 변수 <b>PASSPORT_KEY</b>(32자 이상)를 넣어야 넣고 볼 수 있습니다. 열쇠를 바꾸거나 잃으면 그 전에 저장한 값은 열 수 없으니, 바꾸기 전에 이 화면에서 모두 지워 주세요.</p>}
      <section className="admin-card">
        <div className="max-h-[70vh] overflow-auto">
          <table className="admin-table min-w-[1020px]">
            <thead className="sticky top-0 z-10"><tr><th>예약자</th><th>상품</th><th>출발일</th><th>귀국일</th><th>상태</th><th>동의 받은 날</th><th className="text-right">여권번호</th><th className="text-right">여권 사본</th><th>처음 저장</th><th></th></tr></thead>
            <tbody>
              {rows.map((x) => {
                const after = daysAfterTrip(x.returnDate, today), gone = x.title === "(지워진 문의)";
                return (
                  <tr key={x.inquiryId}>
                    <td className="whitespace-nowrap font-bold">{gone ? <span className="text-[var(--admin-text-muted)]">-</span> : <Link href={flowHref(x.inquiryId)} className="text-[var(--admin-primary)]">{x.bookerName || "(이름 없음)"}</Link>}</td>
                    <td className="max-w-[260px] truncate" title={x.title}>{x.title || "-"}</td>
                    <td className="whitespace-nowrap tabular-nums">{dayShort(x.departDate) || "-"}</td>
                    <td className="whitespace-nowrap tabular-nums">{dayShort(x.returnDate) || "-"}</td>
                    <td className="whitespace-nowrap">{gone ? <span className="admin-chip admin-chip--danger">문의가 지워짐</span> : after !== null ? <span className="admin-chip admin-chip--warning">여행 종료 {after.toLocaleString()}일 지남</span> : <span className="admin-chip">여행 전 · 여행 중</span>}</td>
                    <td className="whitespace-nowrap tabular-nums">{x.consentDate || <span className="admin-chip admin-chip--danger">없음</span>}</td>
                    <td className="whitespace-nowrap text-right tabular-nums">{x.numbers.toLocaleString()}명</td>
                    <td className="whitespace-nowrap text-right tabular-nums">{x.images.toLocaleString()}장</td>
                    <td className="whitespace-nowrap text-xs tabular-nums text-[var(--admin-text-muted)]">{x.oldest.slice(0, 10)}</td>
                    <td className="whitespace-nowrap text-right"><PassportPurgeButton inquiryId={x.inquiryId} people={x.people} /></td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={10} className="py-10 text-center text-[var(--admin-text-muted)]">보관 중인 여권 정보가 없습니다.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
