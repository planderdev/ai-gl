import Link from "next/link";
import { notFound } from "next/navigation";
import PageHead from "@/components/PageHead";
import CmsRowActions from "@/components/CmsRowActions";
import VipBulkContact, { VipPickAll, VipPickBox } from "@/components/VipBulkContact";
import { ledgerHref } from "@/lib/trips/labels";
import { decodeId } from "@/lib/api";
import { collectionById, optionsOf, searchHint, type ColumnDef } from "@/lib/cms/schema";
import { isSeedItem, listItems } from "@/lib/cms/service";
import { currentActor } from "@/lib/auth/access";
import { canActor, whoCan } from "@/lib/auth/roles";
import { VIP_APPLICATION_COLLECTION } from "@/lib/members/vip-match";

export const dynamic = "force-dynamic";

/** options: 그 칸의 선택지. 있으면 저장 코드(bank · pending …) 대신 라벨을 보여 준다 */
function Cell({ col, v, options }: { col: ColumnDef; v: unknown; options?: [string, string][] }) {
  if (v == null || v === "") return <span className="text-[var(--admin-text-soft)]">-</span>;
  const lab = options?.find(([k]) => k === String(v))?.[1] ?? String(v);
  switch (col.type) {
    case "status": { const s = String(v); const cls = /publish|active|confirmed|published|visible|paid|joined|^1$/.test(s) ? "admin-chip--success" : /draft|pending|scheduled|lead|^new$/.test(s) ? "admin-chip--warning" : /hidden|cancel|inactive|soldout|^0$/.test(s) ? "admin-chip--danger" : "admin-chip--gray"; return <span className={`admin-chip ${cls}`}>{lab}</span>; }
    case "money": return <span className="num">{Number(v).toLocaleString("ko-KR")}</span>;
    case "number": return <span className="num">{String(v)}</span>;
    case "boolean": return v === true || v === 1 || v === "1" ? <i className="ri-checkbox-circle-fill text-[var(--admin-success)]" /> : <i className="ri-checkbox-blank-circle-line text-[var(--admin-text-soft)]" />;
    case "date": return <span className="text-[var(--admin-text-muted)]">{String(v).slice(0, 16)}</span>;
    default: return <span>{lab.slice(0, 80)}</span>;
  }
}

/** 한 쪽에 보이는 줄 수. 넘으면 아래에 이전 · 다음이 생긴다 */
const PAGE_SIZE = 100;

export default async function CmsListPage({ params, searchParams }: PageProps<"/mng/cms/[collection]">) {
  const c = collectionById(decodeId((await params).collection));
  if (!c) notFound();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : ""; const status = typeof sp.status === "string" ? sp.status : "";
  const items = await listItems(c, { search: q, status });
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE)), page = Math.min(pages, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const rows = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageHref = (p: number) => { const u = new URLSearchParams(); if (q) u.set("q", q); if (status) u.set("status", status); if (p > 1) u.set("page", String(p)); const t = u.toString(); return `/mng/cms/${c.id}${t ? `?${t}` : ""}`; };
  const readOnly = !!c.writePerm && !canActor(await currentActor(), c.writePerm); // 기준정보는 관리자만 고친다(조회는 누구나)
  const canCreate = !c.noCreate && (!readOnly || !!c.createOpen); // 거래처 등록은 담당자도 한다. 회원은 카카오 로그인으로만 생긴다
  const all = status || q ? await listItems(c) : items;
  const stats = c.statusOptions ? c.statusOptions.map(([k, lab]) => ({ label: lab, value: all.filter((it) => String(it[c.statusField!]) === k).length })) : [];
  const vip = c.id === VIP_APPLICATION_COLLECTION; // 신규 신청을 골라 한꺼번에 ‘안내완료’로 바꾼다
  const table = (
    <div className="admin-card__body admin-card__body--flush overflow-x-auto">
      <table className="admin-table">
        <thead><tr>{vip && <th className="w-10"><VipPickAll /></th>}{c.columns.map((col) => <th key={col.key} className={col.type === "number" || col.type === "money" ? "num" : ""} style={col.width ? { width: col.width } : undefined}>{col.label}</th>)}<th className="num">관리</th></tr></thead>
        <tbody>
          {rows.map((it) => (
            <tr key={it.id}>
              {vip && <td><VipPickBox id={it.id} name={String(it.name ?? "")} /></td>}
              {c.columns.map((col, i) => (
                <td key={col.key} className={col.type === "number" || col.type === "money" ? "num" : vip && (i < 2 || col.type === "status") ? "whitespace-nowrap" : ""}>
                  {i === 0 ? <Link href={`/mng/cms/${c.id}/${encodeURIComponent(it.id)}`} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{String(it[col.key] ?? it[c.titleField] ?? it.id)}</Link> : <Cell col={col} v={it[col.key]} options={optionsOf(c, col.key)} />}
                </td>
              ))}
              <td className="num"><span className="inline-flex items-center gap-1">{c.id === "bookings" && <Link href={ledgerHref(it.id)} className="admin-btn admin-btn--light admin-btn--xs" title="예약 한 건의 화면: 진행 띠 · 예약 정보 · 정산">진행 · 정산</Link>}<CmsRowActions collectionId={c.id} id={it.id} singular={c.singular} deletable={!isSeedItem(c, it.id)} readOnly={readOnly} /></span></td>
            </tr>
          ))}
          {!items.length && <tr><td colSpan={c.columns.length + (vip ? 2 : 1)} className="py-8 text-center text-[var(--admin-text-muted)]">데이터가 없습니다.</td></tr>}
        </tbody>
      </table>
    </div>
  );
  return (
    <>
      <PageHead crumb={c.label} title={c.label} desc={c.desc ?? `${c.singular} ${all.length}건. 캐디스 관리자(PHP)에서 관리하던 데이터를 같은 구조로 관리합니다.`} stats={[{ label: "전체", value: all.length }, ...stats]}
        actions={<>{c.exportable && <a href={`/api/cms/${c.id}/export`} className="admin-btn admin-btn--light"><i className="ri-file-excel-2-line" /> 엑셀 다운로드</a>}{canCreate && <Link href={`/mng/cms/${c.id}/new${typeof sp.type === "string" ? `?type=${sp.type}` : ""}`} className="admin-btn admin-btn--primary"><i className="ri-add-line" /> {c.singular} 등록</Link>}</>} />
      {readOnly && <p className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-sm text-[var(--admin-text-muted)]"><i className="ri-lock-line" /> {whoCan(c.writePerm!)} {c.createOpen ? `지금 계정은 ${c.singular}를 새로 등록할 수 있고, 등록한 뒤 고치거나 지우는 일은 관리자나 관리자가 열어 준 계정이 합니다.` : "지금 계정은 볼 수만 있습니다."}</p>}
      <section className="admin-card">
        <div className="admin-card__head">
          <form className="flex flex-wrap items-center gap-2 text-sm">
            <input name="q" defaultValue={q} placeholder={searchHint(c)} aria-label="검색" className="w-56" />
            {c.statusOptions && <select name="status" defaultValue={status}><option value="">상태 전체</option>{c.statusOptions.map(([k, lab]) => <option key={k} value={k}>{lab}</option>)}</select>}
            <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
            {(q || status) && <Link href={`/mng/cms/${c.id}`} className="text-xs text-[var(--admin-text-muted)] underline">초기화</Link>}
          </form>
          <span className="text-xs text-[var(--admin-text-muted)] tabular-nums">{pages > 1 ? `${(page - 1) * PAGE_SIZE + 1}–${(page - 1) * PAGE_SIZE + rows.length} / ` : ""}{items.length.toLocaleString("ko-KR")}건</span>
        </div>
        {vip ? <VipBulkContact newIds={rows.filter((it) => it.status === "new").map((it) => it.id)}>{table}</VipBulkContact> : table}
        {pages > 1 && (
          <nav aria-label="쪽 넘기기" className="flex items-center justify-center gap-3 border-t border-[var(--admin-border)] px-4 py-3 text-sm">
            {page > 1 ? <Link href={pageHref(page - 1)} className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-arrow-left-s-line" /> 이전</Link> : <span className="admin-btn admin-btn--light admin-btn--xs opacity-40" aria-disabled="true"><i className="ri-arrow-left-s-line" /> 이전</span>}
            <span className="tabular-nums text-[var(--admin-text-muted)]">{page} / {pages}쪽</span>
            {page < pages ? <Link href={pageHref(page + 1)} className="admin-btn admin-btn--light admin-btn--xs">다음 <i className="ri-arrow-right-s-line" /></Link> : <span className="admin-btn admin-btn--light admin-btn--xs opacity-40" aria-disabled="true">다음 <i className="ri-arrow-right-s-line" /></span>}
          </nav>
        )}
      </section>
    </>
  );
}
