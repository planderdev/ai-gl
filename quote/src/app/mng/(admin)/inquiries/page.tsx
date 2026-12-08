import InquiryBoard from "@/components/InquiryBoard";
import InquiryFormLinks from "@/components/InquiryFormLinks";
import PageHead from "@/components/PageHead";
import { listInquiries } from "@/lib/inquiries/service";
import { inquiryFormAccess } from "@/lib/sgl/access";
import { INQUIRY_VIEWS, isOpenInquiry, isWon, OPEN_STATUS, PHASES, viewOf } from "@/lib/inquiries/parse";
import { oneOf } from "@/lib/period";
import { todayKst } from "@/lib/crawler/airseoul";

export const dynamic = "force-dynamic";

/** 문의관리: 인스타·카카오 채널·직판·홈페이지로 들어온 문의를 한곳에서 본다. `?status=new`(머리줄 알림) · `?status=open`(확정 전: 신규 + 상담 완료 + 견적서 송부, 첫 화면 ‘오늘의 할 일’)처럼 주소로 상태 조건을 미리 줄 수 있다. `?view=board`(칸반) · `?view=calendar`(달력)는 보기 방식 — 화면에서 보기를 바꾸면 주소에 적힌다 */
export default async function InquiriesPage({ searchParams }: PageProps<"/mng/inquiries">) {
  const sp = await searchParams;
  const status = oneOf(sp.status, ["", OPEN_STATUS, ...PHASES] as const, "");
  const view = oneOf(sp.view, INQUIRY_VIEWS, "list");
  const today = todayKst();
  const items = (await listInquiries()).map((q) => viewOf(q, today));
  const formOpen = !(await inquiryFormAccess()).preview; // 로그인한 화면이라 allowed 는 늘 참 — 미리보기가 아니면 공개 중
  const month = today.slice(0, 7);
  const confirmed = items.filter(isWon).length;
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="문의관리"
        desc="인스타(플러그인)·카카오 채널·직판·홈페이지로 들어온 문의와 상담 경과를 한곳에서 관리합니다. 요약 표의 줄을 누르면 그 조건으로 좁혀지고, 단계(신규 → 상담 완료 → 견적서 송부 → 출발 확정 → 여행 중 → 종료)는 목록에서 바로 바꿀 수 있습니다. 칸반 보기에서는 단계별 칸으로 나눠 보고 카드를 다른 칸으로 끌어다 놓아 단계를 바꿉니다. ‘진행’을 누르면 그 문의의 견적서 · 수배서 · 결제 · 확정서 · 일정표를 만듭니다. 달력 보기에서는 문의일·출발일 기준으로 날짜별 문의를 봅니다."
        stats={[
          { label: "전체 문의", value: items.length.toLocaleString() },
          { label: "이번 달 접수", value: items.filter((q) => q.receivedDate.startsWith(month)).length.toLocaleString() },
          { label: "확정 전 (진행 중)", value: items.filter(isOpenInquiry).length.toLocaleString() },
          { label: "출발 확정", value: confirmed.toLocaleString() },
          { label: "확정률", value: items.length ? `${((confirmed / items.length) * 100).toFixed(1)}%` : "-" },
        ]}
      />
      <InquiryFormLinks open={formOpen} />
      <InquiryBoard key={status} items={items} today={today} initialStatus={status} initialView={view} />
    </>
  );
}
