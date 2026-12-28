import Link from "next/link";
import PageHead from "@/components/PageHead";
import PrintButton from "@/components/PrintButton";
import { currentActor } from "@/lib/auth/access";
import { can, canActor, isGrantable, whoCan } from "@/lib/auth/roles";
import { FEATURE_MODULES, FEATURES_AS_OF, FLOW, PLANNED, TAG_LABEL, featureCount, tagCount, type Feature } from "@/lib/features/catalog";

export const dynamic = "force-dynamic";

/** 인쇄 용지. 이 화면에서만 넣는다(다른 화면의 인쇄에 영향을 주지 않게) */
const PAGE_CSS = "@page { size: A4; margin: 12mm; }";

/**
 * 기능소개서: 지금 제공하는 기능을 업무 영역별로 정리한 문서(목록은 `src/lib/features/catalog.ts`).
 * 인쇄하면 사이드바·버튼을 빼고 본문만 나간다. 그 계정에 열려 있지 않은 화면은 링크 대신 잠금 표시를 보여 준다(관리자가 계정 권한에서 열어 주면 링크가 된다).
 */
export default async function FeaturesPage() {
  const actor = await currentActor(), role = actor?.role;
  const labelOf = (id: string) => FEATURE_MODULES.find((m) => m.id === id)?.label ?? "";
  const open = (f: Feature) => {
    if (!f.href) return <span className="text-[var(--admin-text-soft)]">—</span>;
    if (f.gated && f.perm && !canActor(actor, f.perm)) return <span className="text-xs text-[var(--admin-text-soft)]" title={whoCan(f.perm)}><i className="ri-lock-line" /> {actor?.pending && can(role, f.perm) ? "관리자 지정 뒤에 열림" : isGrantable(f.perm) ? "이 계정에 열려 있지 않음" : "관리자 전용"}</span>;
    const cls = "feat-link whitespace-nowrap text-[13px] font-bold hover:underline";
    return f.newTab
      ? <a href={f.href} target="_blank" rel="noreferrer" className={cls}>새 창으로 열기 <i className="ri-external-link-line" /></a>
      : <Link href={f.href} className={cls}>화면 열기 <i className="ri-arrow-right-s-line" /></Link>;
  };
  return (
    <div className="feat-doc">
      <style>{PAGE_CSS}</style>
      <div id="top" />
      <PageHead
        crumb="도움말"
        title="AIGL 기능소개서"
        desc="골프투어 여행사의 일 — 여행상품·견적, 문의·예약, 수배, 정산·회계, 고객 사이트 — 을 한곳에서 처리하는 AIGL 관리 시스템이 지금 제공하는 기능을 업무 영역별로 정리했습니다."
        stats={[{ label: "업무 영역", value: FEATURE_MODULES.length }, { label: "기능", value: featureCount() }, { label: "엑셀 · 문서 출력", value: tagCount("excel") + tagCount("print") }, { label: "자동 처리", value: tagCount("auto") }]}
        actions={<div className="doc-noprint flex flex-wrap gap-2"><PrintButton /><Link href="/mng/guide" className="admin-btn admin-btn--light"><i className="ri-book-open-line" /> 사용 가이드</Link></div>}
      />

      <section className="admin-card">
        <div className="admin-card__head"><div><h2><i className="ri-route-line mr-2 text-[var(--admin-primary)]" />업무 흐름</h2><p className="admin-card__desc mt-1">문의가 들어와 정산이 끝나기까지 한 시스템 안에서 이어집니다.</p></div></div>
        <div className="admin-card__body">
          <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-sm">
            {FLOW.map((x, i) => (
              <li key={x.label} className="flex items-center gap-1.5">
                {i > 0 && <i className="ri-arrow-right-s-line text-lg text-[var(--admin-text-soft)]" aria-hidden />}
                <a href={`#${x.module}`} title={labelOf(x.module)} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--admin-border)] bg-white px-3 py-1.5 font-bold text-[var(--admin-text-strong)] hover:border-[var(--admin-primary)]">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--admin-primary-soft)] text-[11px] font-extrabold text-[var(--admin-primary)]">{i + 1}</span>{x.label}
                </a>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-card__head"><div><h2><i className="ri-layout-grid-line mr-2 text-[var(--admin-primary)]" />한눈에 보기</h2><p className="admin-card__desc mt-1">업무 영역을 누르면 아래 기능 표로 갑니다.</p></div></div>
        <div className="admin-card__body grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {FEATURE_MODULES.map((m) => (
            <a key={m.id} href={`#${m.id}`} className="feat-tile rounded-2xl border border-[var(--admin-border)] bg-white p-4 hover:border-[var(--admin-primary)]">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[15px] font-extrabold text-[var(--admin-text-strong)]"><i className={`${m.icon} text-lg text-[var(--admin-primary)]`} />{m.label}</span>
                <span className="shrink-0 text-xs font-semibold text-[var(--admin-text-soft)]">기능 {m.features.length}개</span>
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--admin-text-muted)]">{m.summary}</p>
            </a>
          ))}
        </div>
      </section>

      {FEATURE_MODULES.map((m, i) => (
        <section key={m.id} id={m.id} className="admin-card scroll-mt-24">
          <div className="admin-card__head">
            <div><h2><i className={`${m.icon} mr-2 text-[var(--admin-primary)]`} />{i + 1}. {m.label}</h2><p className="admin-card__desc mt-1">{m.summary}</p></div>
            <a href="#top" className="doc-noprint shrink-0 text-xs text-[var(--admin-text-soft)] hover:text-[var(--admin-primary)]">맨 위로</a>
          </div>
          <div className="admin-card__body admin-card__body--flush overflow-x-auto">
            <table className="admin-table feat-table">
              <thead><tr><th className="w-[27%]">기능</th><th>설명</th><th className="doc-noprint w-[130px]">화면</th></tr></thead>
              <tbody>
                {m.features.map((f) => (
                  <tr key={f.name}>
                    <td>
                      <div className="font-bold text-[var(--admin-text-strong)]">{f.name}</div>
                      {(f.perm || f.tags?.length) && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {f.perm && <span className="admin-chip admin-chip--warning feat-chip" title={whoCan(f.perm)}>관리자</span>}
                          {f.tags?.map((t) => <span key={t} className="admin-chip admin-chip--gray feat-chip">{TAG_LABEL[t]}</span>)}
                        </div>
                      )}
                    </td>
                    <td className="leading-relaxed text-[var(--admin-text)]">{f.desc}</td>
                    <td className="doc-noprint">{open(f)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <section id="planned" className="admin-card scroll-mt-24">
        <div className="admin-card__head">
          <div><h2><i className="ri-time-line mr-2 text-[var(--admin-warning)]" />준비 중인 기능</h2><p className="admin-card__desc mt-1">아직 제공하지 않는 기능입니다. 위 표에는 지금 되는 것만 적었습니다.</p></div>
          <a href="#top" className="doc-noprint shrink-0 text-xs text-[var(--admin-text-soft)] hover:text-[var(--admin-primary)]">맨 위로</a>
        </div>
        <div className="admin-card__body admin-card__body--flush overflow-x-auto">
          <table className="admin-table feat-table">
            <thead><tr><th className="w-[27%]">기능</th><th>지금 상태</th></tr></thead>
            <tbody>{PLANNED.map((x) => (<tr key={x.name}><td className="font-bold text-[var(--admin-text-strong)]">{x.name}</td><td className="leading-relaxed">{x.desc}</td></tr>))}</tbody>
          </table>
        </div>
      </section>

      <p className="px-1 text-xs text-[var(--admin-text-soft)]">{FEATURES_AS_OF} 기준 · 표시: <span className="font-semibold">관리자</span> = 관리자 계정이 하는 일(설정 › 계정 권한에서 담당자 계정에 열어 줄 수 있습니다), <span className="font-semibold">자동</span> = 따로 입력하지 않아도 이어지는 처리, <span className="font-semibold">고객 화면</span> = 로그인 없이 고객이 보는 화면</p>
    </div>
  );
}
