import Link from "next/link";
import PageHead from "@/components/PageHead";
import { currentActor } from "@/lib/auth/access";
import { ROLE_LABEL } from "@/lib/auth/roles";

/** 이 계정에 열려 있지 않아 볼 수 없는 화면(403). 페이지에서 `requirePage()` 가 넘긴다 — 어느 화면에서 왔는지는 모르므로 문구는 공통이다 */
export default async function Forbidden() {
  const actor = await currentActor();
  return (
    <>
      <PageHead crumb="권한" title="이 화면을 볼 권한이 없습니다" desc={actor ? `지금 계정(${actor.name})은 ${ROLE_LABEL[actor.role]}입니다.` : "로그인한 계정으로 다시 시도하세요."} />
      <section className="admin-card">
        <div className="admin-card__body space-y-2 text-sm text-[var(--admin-text-muted)]">
          <p><i className="ri-lock-line" /> 이 화면은 관리자와 관리자가 열어 준 계정만 봅니다(수익 현황 · 수지계산서 · 로그인 이력 · 현지 현금 수취). 계정 권한 화면은 관리자만 봅니다.</p>
          {actor?.note && <p className="text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> {actor.note}</p>}
          <p>맡은 일에 필요한 화면이면 관리자에게 요청하세요. 관리자가 <b>설정 › 계정 권한</b>에서 이 계정에 열어 줄 수 있습니다. <Link href="/mng" className="font-bold text-[var(--admin-primary)]">대시보드로 돌아가기</Link></p>
        </div>
      </section>
    </>
  );
}
