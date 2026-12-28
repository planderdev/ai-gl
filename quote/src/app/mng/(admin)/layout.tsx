import Link from "next/link";
import AdminNav from "@/components/AdminNav";
import HeaderAlerts from "@/components/HeaderAlerts";
import { currentActor, roleSetup } from "@/lib/auth/access";
import { allowedPerms, canActor, permInfo, ROLE_LABEL } from "@/lib/auth/roles";

/** 관리자 셸(헤더 + 사이드바). 로그인 페이지는 이 그룹 밖에 있다. */
export default async function AdminLayout({ children }: LayoutProps<"/mng">) {
  const actor = await currentActor();
  const role = actor?.role ?? "staff", grants = actor?.grants ?? [];
  const setup = roleSetup(); // 관리자 지정 전이면 모든 계정이 관리자로 동작한다 → 화면에 알린다
  return (
    <>
      <header className="admin-header" id="adminHeader">
        <div className="admin-header__left">
          <Link href="/mng" className="admin-header__brand"><span className="admin-header__brand-mark">A</span><span className="admin-header__brand-text">AIGL 대시보드</span></Link>
        </div>
        <div className="admin-header__right">
          <div className="admin-header__page-title">AI GOLF 관리자</div>
          <HeaderAlerts canApprove={canActor(actor, "voucher.approve")} />
          <a href="/api/export" className="admin-btn admin-btn--light admin-header__export" title="전체 여행상품 엑셀 받기"><i className="ri-file-excel-2-line" /> <span className="admin-header__wide">전체 여행상품 .xlsx</span></a>
          <div className="admin-user-chip" title={setup.notice ?? actor?.note}><span className="admin-user-chip__avatar">{(actor?.name ?? "관").slice(0, 1).toUpperCase()}</span><span title={actor?.id} className="admin-header__wide">{actor?.name ?? "관리자"}</span><span className="admin-header__wide text-xs text-[var(--admin-text-muted)]" title={grants.length ? `관리자가 열어 준 기능: ${grants.map((p) => permInfo(p).label).join(" · ")}` : undefined}>{setup.pending ? "관리자 지정 전" : `${ROLE_LABEL[role]}${grants.length ? ` · 열린 기능 ${grants.length}` : ""}`}</span></div>
          <a href="/api/auth/logout" className="admin-btn admin-btn--light admin-btn--xs" title="로그아웃" aria-label="로그아웃"><i className="ri-logout-box-r-line" /> <span className="admin-header__wide">로그아웃</span></a>
        </div>
      </header>
      <div className="admin-layout">
        <aside className="admin-sidebar" id="adminSidebar" aria-label="관리자 사이드바"><div className="admin-sidebar__inner"><AdminNav allowed={allowedPerms(actor)} /></div></aside>
        <main className="admin-main"><div className="admin-content">
          {setup.pending && <p role="status" className="doc-noprint rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-sm text-[var(--admin-text-muted)]"><i className="ri-information-line" /> {setup.notice}</p>}
          {children}
        </div></main>
      </div>
    </>
  );
}
