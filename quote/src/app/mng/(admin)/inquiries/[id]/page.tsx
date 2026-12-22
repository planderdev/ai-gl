import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import InquiryFlowEditor from "@/components/InquiryFlowEditor";
import { isFlowTab } from "@/lib/agent/guide";
import type { MessageTpl } from "@/lib/agent/messages";
import PageHead from "@/components/PageHead";
import { decodeId } from "@/lib/api";
import { currentActor } from "@/lib/auth/access";
import { canActor } from "@/lib/auth/roles";
import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { todayKst } from "@/lib/crawler/airseoul";
import { forRole, listTemplates, loadFlow, productOptions } from "@/lib/inquiries/flow-service";
import { EMPTY_PASSPORTS } from "@/lib/inquiries/passport-labels";
import { passportState } from "@/lib/inquiries/passports";
import { CHANNEL_LABEL, mdLabel, viewOf } from "@/lib/inquiries/parse";
import { getInquiry } from "@/lib/inquiries/service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "문의 진행" };

/**
 * 상담/예약 › 문의관리 › 문의 진행: 문의 한 건을 견적서(확인용 → 결제용) → 결제 → 수배서 → 확정서 · 일정표 순서로 진행한다.
 * 입금이 확인되면 예약 · 정산이 자동으로 만들어진다(`flow-booking.ts`). 현지 현금 수취 기록은 `localfee.view` 가 있는 사람에게만 내려보낸다(화면에서 숨기는 것이 아니라 서버에서 뺀다 — 관리자 지정 전에는 아무에게도 내려보내지 않는다).
 */
export default async function InquiryFlowPage({ params, searchParams }: PageProps<"/mng/inquiries/[id]">) {
  const tab = (await searchParams).tab; // 업무 에이전트의 ‘그 화면으로’가 탭을 주소에 실어 보낸다
  const id = decodeId((await params).id);
  const q = await getInquiry(id);
  if (!q) notFound();
  const today = todayKst();
  const staffDef = collectionById("staff"), msgDef = collectionById("message-templates");
  const [actor, { flow, saved }, products, templates, passports, staff, messages] = await Promise.all([
    currentActor(), loadFlow(q, today), productOptions().catch(() => []), listTemplates().catch(() => []), passportState(id).catch(() => EMPTY_PASSPORTS),
    staffDef ? listItems(staffDef).then((xs) => xs.filter((x) => x.status !== "retired").map((x) => String(x.name ?? "")).filter(Boolean)).catch(() => [] as string[]) : ([] as string[]),
    // 안내 문구 템플릿(사용 중인 것만) — 다음 할 일 카드에서 이 문의의 값으로 채워 복사한다
    msgDef ? listItems(msgDef).then((xs) => xs.filter((x) => x.status !== "inactive").map((x): MessageTpl => ({ id: x.id, title: String(x.title ?? ""), category: String(x.category ?? ""), body: String(x.body ?? "") })).filter((x) => x.body)).catch(() => [] as MessageTpl[]) : ([] as MessageTpl[]),
  ]);
  const v = viewOf(q, today);
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title={<>문의 진행 <span className="text-[var(--admin-text-muted)]">· {q.name || "(이름 없음)"}</span></>}
        desc={<><Link href="/mng/inquiries" className="font-bold text-[var(--admin-primary)]"><i className="ri-arrow-left-line" /> 문의관리</Link> · {q.receivedDate ? `${mdLabel(q.receivedDate)} 접수` : "접수일 없음"} · {CHANNEL_LABEL[q.channel]}{q.productText ? ` · ${q.productText}` : ""}{q.route ? ` · ${q.route}` : ""}. 견적서(확인용) → 고객 확인 → 견적서(결제용) → 결제 → 수배서(현지 컨펌) → 확정서 · 일정표 순서로 진행합니다. 입금이 확인되면 예약이 자동으로 만들어집니다.</>}
        stats={[
          { label: "출발일", value: v.confirmDate || v.departIso || q.departText || "미정" },
          { label: "인원", value: v.confirmPeople ?? v.peopleCount ?? "-" },
          { label: "연락처", value: q.phone || "-" },
        ]}
      />
      {(q.message || q.memo) && (
        <section className="admin-card"><div className="admin-card__body grid gap-3 text-sm md:grid-cols-2">
          {q.message && <div><span className="admin-label mb-1 block">고객이 적은 문의 내용</span><p className="whitespace-pre-line">{q.message}</p></div>}
          {q.memo && <div><span className="admin-label mb-1 block">비고 (상담 경과)</span><p className="whitespace-pre-line text-[var(--admin-text-muted)]">{q.memo}</p></div>}
        </div></section>
      )}
      <InquiryFlowEditor inquiry={q} flow={forRole(flow, actor)} saved={saved} products={products} templates={templates} staff={[...new Set(staff)]} today={today} canLocal={canActor(actor, "localfee.view")} passports={passports} messages={messages} initialTab={isFlowTab(tab) ? tab : undefined} />
    </>
  );
}
