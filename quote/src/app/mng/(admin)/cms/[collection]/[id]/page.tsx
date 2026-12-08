import Link from "next/link";
import { notFound } from "next/navigation";
import CmsForm from "@/components/CmsForm";
import PageHead from "@/components/PageHead";
import { decodeId } from "@/lib/api";
import { collectionById } from "@/lib/cms/schema";
import { getItem, isSeedItem, withLinkedOptions } from "@/lib/cms/service";
import { docHref } from "@/lib/trips/labels";
import { currentActor } from "@/lib/auth/access";
import { can, whoCan } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";
export default async function CmsEditPage({ params, searchParams }: PageProps<"/mng/cms/[collection]/[id]">) {
  const p = await params; const sp = await searchParams;
  const c = collectionById(decodeId(p.collection));
  if (!c) notFound();
  const id = decodeId(p.id);
  const item = id === "new" ? null : await getItem(c, id);
  if (id !== "new" && !item) notFound();
  // 기준정보는 관리자만 고친다(조회는 누구나). 거래처처럼 등록이 열려 있으면(createOpen) 새로 만드는 화면은 담당자도 쓴다
  const readOnly = !!c.writePerm && !can((await currentActor())?.role, c.writePerm) && !(id === "new" && c.createOpen);
  // 기본 항목은 지워도 코드 값이 다시 보이므로 삭제 대신 상태로 내린다
  const initial = item && isSeedItem(c, id) ? { ...item, __seed: true } : item;
  const defaults = { ...(c.defaults ?? {}), ...(typeof sp.type === "string" ? { type: sp.type, product_type: sp.type } : {}) };
  const title = item ? String(item[c.titleField] ?? id) : `새 ${c.singular}${typeof sp.type === "string" ? ` (${sp.type === "golf_course" ? "골프장" : "패키지"})` : ""}`;
  return (
    <>
      <PageHead crumb={c.label} title={title} desc={readOnly ? whoCan(c.writePerm!) : item ? `${c.singular} #${id} 수정` : `${c.singular} 등록`} actions={<>
        {c.id === "bookings" && item && item.status !== "cancelled" && <><Link href={docHref(id)} className="admin-btn admin-btn--light" title="고객에게 보낼 예약 확정서(인쇄 · PDF). 저장한 내용 기준"><i className="ri-file-list-3-line" /> 확정서</Link><Link href={docHref(id, "itinerary")} className="admin-btn admin-btn--light" title="고객에게 보낼 여행 일정표(인쇄 · PDF)"><i className="ri-route-line" /> 일정표</Link></>}
        <Link href={`/mng/cms/${c.id}`} className="admin-btn admin-btn--light"><i className="ri-arrow-left-line" /> 목록</Link>
      </>} />
      <CmsForm readOnly={readOnly} collection={await withLinkedOptions(c)} item={initial ?? (Object.keys(defaults).length ? { ...defaults, __new: true } : null)} key={id} />
    </>
  );
}
