import Link from "next/link";
import { notFound } from "next/navigation";
import CmsForm from "@/components/CmsForm";
import MemberLinksPanel from "@/components/MemberLinksPanel";
import MemberVipPanel from "@/components/MemberVipPanel";
import PageHead from "@/components/PageHead";
import VipMemberPanel from "@/components/VipMemberPanel";
import { decodeId } from "@/lib/api";
import { collectionById } from "@/lib/cms/schema";
import { getItem, isSeedItem, withLinkedOptions } from "@/lib/cms/service";
import { docHref, ledgerHref } from "@/lib/trips/labels";
import { currentActor } from "@/lib/auth/access";
import { canActor, whoCan } from "@/lib/auth/roles";
import { MEMBER_COLLECTION } from "@/lib/members/labels";
import { adminLinksOf } from "@/lib/members/links-admin";
import { VIP_APPLICATION_COLLECTION, memberMatchesOf, vipMatchesOf } from "@/lib/members/vip-match";
import { SECTION_COLLECTION } from "@/lib/sgl/sections";
import { SectionPreview, sectionForm } from "./section-form";

export const dynamic = "force-dynamic";
export default async function CmsEditPage({ params, searchParams }: PageProps<"/mng/cms/[collection]/[id]">) {
  const p = await params; const sp = await searchParams;
  const c = collectionById(decodeId(p.collection));
  if (!c) notFound();
  const id = decodeId(p.id);
  if (id === "new" && c.noCreate) notFound(); // 관리자 화면에서 새로 등록하지 않는 자료(회원)
  const item = id === "new" ? null : await getItem(c, id);
  if (id !== "new" && !item) notFound();
  // 기준정보는 관리자만 고친다(조회는 누구나). 거래처처럼 등록이 열려 있으면(createOpen) 새로 만드는 화면은 담당자도 쓴다
  const readOnly = !!c.writePerm && !canActor(await currentActor(), c.writePerm) && !(id === "new" && c.createOpen);
  // 기본 항목은 지워도 코드 값이 다시 보이므로 삭제 대신 상태로 내린다
  const initial = item && isSeedItem(c, id) ? { ...item, __seed: true } : item;
  const defaults = { ...(c.defaults ?? {}), ...(typeof sp.type === "string" ? { type: sp.type, product_type: sp.type } : {}) };
  const isSection = c.id === SECTION_COLLECTION; // 홈 주제 구역: 선택지를 지금 자료로 채우고, 지금 놓이는 상품을 함께 보여 준다
  const title = item ? String(item[c.titleField] ?? id) : `새 ${c.singular}${typeof sp.type === "string" ? ` (${sp.type === "golf_course" ? "골프장" : "패키지"})` : ""}`;
  return (
    <>
      <PageHead crumb={c.label} title={title} desc={readOnly ? whoCan(c.writePerm!) : item ? `${c.singular} #${id} 수정` : `${c.singular} 등록`} actions={<>
        {c.id === "bookings" && item && <Link href={ledgerHref(id)} className="admin-btn admin-btn--light" title="예약 한 건의 화면: 진행 띠 · 예약 정보 · 정산"><i className="ri-flow-chart" /> 진행 · 정산</Link>}
        {c.id === "bookings" && item && item.status !== "cancelled" && <><Link href={docHref(id)} className="admin-btn admin-btn--light" title="고객에게 보낼 예약 확정서(인쇄 · PDF). 저장한 내용 기준"><i className="ri-file-list-3-line" /> 확정서</Link><Link href={docHref(id, "itinerary")} className="admin-btn admin-btn--light" title="고객에게 보낼 여행 일정표(인쇄 · PDF)"><i className="ri-route-line" /> 일정표</Link></>}
        {isSection && <Link href="/" target="_blank" className="admin-btn admin-btn--light" title="고객 사이트 첫 화면을 새 창으로 엽니다"><i className="ri-external-link-line" /> 고객 사이트에서 보기</Link>}
        <Link href={`/mng/cms/${c.id}`} className="admin-btn admin-btn--light"><i className="ri-arrow-left-line" /> 목록</Link>
      </>} />
      {isSection && item && <SectionPreview item={item} />}
      <CmsForm readOnly={readOnly} collection={isSection ? await sectionForm(c) : await withLinkedOptions(c)} item={initial ?? (Object.keys(defaults).length ? { ...defaults, __new: true } : null)} key={id} />
      {/* 회원: 같은 휴대폰 번호의 VIP 사전신청(담당자에게 알려 주기만 한다 — 읽지 못해도 회원 수정 화면은 뜬다) */}
      {c.id === MEMBER_COLLECTION && item && <MemberVipPanel memberName={String(item.name ?? "")} grade={String(item.grade ?? "")} lookup={await vipMatchesOf(item).catch(() => null)} />}
      {/* VIP 사전신청: 같은 휴대폰 번호로 가입한 회원(회원 화면의 칸과 짝 — 알려 주기만 한다, 읽지 못해도 수정 화면은 뜬다) */}
      {c.id === VIP_APPLICATION_COLLECTION && item && <VipMemberPanel applicantName={String(item.name ?? "")} lookup={await memberMatchesOf(item).catch(() => null)} />}
      {/* 회원: 마이페이지에 담긴 예약 · 문의와 예약 담아 주기(읽지 못해도 회원 수정 화면은 뜬다) */}
      {c.id === MEMBER_COLLECTION && item && <MemberLinksPanel memberId={id} links={await adminLinksOf(id).catch(() => ({ bookings: [], inquiries: [] }))} />}
    </>
  );
}
