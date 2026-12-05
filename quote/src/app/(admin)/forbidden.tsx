import Link from "next/link";
import PageHead from "@/components/PageHead";
import { currentActor } from "@/lib/auth/access";
import { ROLE_LABEL, whoCan } from "@/lib/auth/roles";

/** 역할이 모자라 볼 수 없는 화면(403). 페이지에서 `requirePage()` 가 넘긴다 */
export default async function Forbidden() {
  const actor = await currentActor();
  return (
    <>
      <PageHead crumb="권한" title="이 화면을 볼 권한이 없습니다" desc={actor ? `지금 계정(${actor.name})은 ${ROLE_LABEL[actor.role]}입니다.` : "로그인한 계정으로 다시 시도하세요."} />
      <section className="admin-card">
        <div className="admin-card__body space-y-2 text-sm text-[var(--admin-text-muted)]">
          <p><i className="ri-lock-line" /> {whoCan("profit.view").replace("할 수 있습니다", "볼 수 있습니다")}</p>
          <p><i className="ri-lock-line" /> {whoCan("logs.view").replace("할 수 있습니다", "볼 수 있습니다")}</p>
          {actor?.note && <p className="text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> {actor.note}</p>}
          <p>역할이 필요하면 관리자에게 요청하세요. <Link href="/" className="font-bold text-[var(--admin-primary)]">대시보드로 돌아가기</Link></p>
        </div>
      </section>
    </>
  );
}
