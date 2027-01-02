import Link from "next/link";
import type { ReactNode } from "react";
import PageHead from "@/components/PageHead";
import { productGroups, products } from "@/lib/products/service";

export const dynamic = "force-dynamic";

/** 사용 가이드(여행상품부터 정산·회계까지). 내용은 고정 문서이고, 숫자와 예시 링크만 현재 데이터에서 가져온다 */
const SECTIONS = [
  ["structure", "구조 한눈에 보기"], ["menu", "메뉴 안내"], ["dashboard", "첫 화면(대시보드)"], ["flow", "운영 흐름"], ["agent", "업무 에이전트"], ["types", "여행상품 유형 두 가지"], ["input", "입력표로 만들기"], ["import", "기존 여행상품 가져오기"], ["sheet", "여행상품 보기·고치기"], ["settings", "여행상품 설정"],
  ["rates", "원가표 고치기"], ["codes", "기초데이터 · 상품 코드"], ["export", "엑셀 받기"], ["groups", "상품군 관리"], ["fares", "항공 원가표(운임)"], ["rules", "계산 규칙"], ["inquiries", "문의관리"], ["bookings", "예약 현황·라운딩·실적"], ["settlements", "정산"], ["accounting", "회계"], ["customers", "고객 분석"], ["base", "인사 · 부가정보"], ["faq", "자주 묻는 질문"],
] as const;

function Section({ id, icon, title, children }: { id: string; icon: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="admin-card scroll-mt-24">
      <div className="admin-card__head"><h2><i className={`${icon} mr-2 text-[var(--admin-primary)]`} />{title}</h2><a href="#top" className="text-xs text-[var(--admin-text-soft)] hover:text-[var(--admin-primary)]">맨 위로</a></div>
      <div className="admin-card__body space-y-3 text-sm leading-relaxed text-[var(--admin-text)]">{children}</div>
    </section>
  );
}
function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-2">
      {items.map((x, i) => (
        <li key={i} className="flex gap-3">
          <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--admin-primary-soft)] text-xs font-extrabold text-[var(--admin-primary)]">{i + 1}</span>
          <span className="min-w-0">{x}</span>
        </li>
      ))}
    </ol>
  );
}
const Tip = ({ children }: { children: ReactNode }) => <p className="rounded-xl bg-[var(--admin-surface-muted)] px-4 py-3 text-[13px] text-[var(--admin-text-muted)]"><i className="ri-lightbulb-line mr-1.5 text-[var(--admin-warning)]" />{children}</p>;
const Go = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="font-bold text-[var(--admin-primary)] hover:underline">{children}</Link>;
const Level = ({ icon, name, desc, example }: { icon: string; name: string; desc: string; example: string }) => (
  <div className="min-w-40 flex-1 rounded-2xl border border-[var(--admin-border)] bg-white p-4">
    <div className="flex items-center gap-1.5 text-[15px] font-extrabold text-[var(--admin-text-strong)]"><i className={`${icon} text-lg text-[var(--admin-primary)]`} />{name}</div>
    <p className="mt-1 text-xs text-[var(--admin-text-muted)]">{desc}</p>
    <p className="mt-2 text-xs font-semibold text-[var(--admin-text-soft)]">예: {example}</p>
  </div>
);
const Arrow = () => <i className="ri-arrow-right-s-line hidden self-center text-2xl text-[var(--admin-text-soft)] md:block" aria-hidden />;
/** 지금 등록된 여행상품 중 하나를 예시로 건다(없으면 아무것도 그리지 않는다) */
const Example = ({ p }: { p?: { id: string; name: string } }) => (p ? <>예시: <Go href={`/mng/products/${p.id}`}>{p.name}</Go></> : null);

export default async function GuidePage() {
  const [list, groups] = await Promise.all([products().list(), productGroups().list()]);
  const regions = new Set([...groups.map((g) => g.region), ...list.map((p) => p.region)]);
  const land = list.find((p) => p.saleType === "land"), air = list.find((p) => p.saleType !== "land");
  return (
    <>
      <div id="top" />
      <PageHead
        crumb="도움말"
        title="사용 가이드"
        desc="여행상품 엑셀을 가져와 상품으로 관리하고, 원가표를 고치고, 다시 엑셀로 내려받는 방법을 정리했습니다. 처음이라면 위에서부터 차례로, 익숙하다면 필요한 항목만 골라 보세요."
        stats={[{ label: "지역", value: regions.size }, { label: "상품군", value: groups.length }, { label: "여행상품", value: list.length }]}
        actions={<Link href="/mng/products" className="admin-btn admin-btn--primary"><i className="ri-node-tree" /> 상품 구조 열기</Link>}
      />
      <nav className="flex flex-wrap gap-1.5 text-sm" aria-label="가이드 목차">
        {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`} className="rounded-xl border border-[var(--admin-border)] bg-white px-3 py-1.5 font-semibold text-[var(--admin-text-muted)] hover:border-[var(--admin-primary)] hover:text-[var(--admin-primary)]">{label}</a>)}
      </nav>

      <Section id="structure" icon="ri-node-tree" title="구조 한눈에 보기">
        <p>상품은 네 단계로 묶여 있습니다. 위 단계가 아래 단계를 담습니다.</p>
        <div className="flex flex-col gap-2 md:flex-row">
          <Level icon="ri-map-pin-2-fill" name="지역" desc="국가 아래의 여행 지역" example="일본 › 마쓰야마" />
          <Arrow />
          <Level icon="ri-folder-3-fill" name="상품군" desc="여행상품 엑셀 파일 1개. 같은 항공·호텔 조합의 묶음" example="마쓰야마 3대 명문골프 (제주항공 조조)" />
          <Arrow />
          <Level icon="ri-file-list-3-line" name="여행상품" desc="시트 1장. 박수·홀수·구성이 정해진 상품" example="3박 54홀 현지착 (4인)" />
          <Arrow />
          <Level icon="ri-calendar-2-line" name="출발일별 행" desc="날짜마다 계산된 원가와 판매가" example="12/1 화 · 원가 739,932원" />
        </div>
        <p><b>원가표</b>는 여행상품에 들어가는 개별 원가입니다 — <b>호텔 · 골프장 · 차량 · 항공</b> 네 가지로 나뉘고 화면도 따로 있습니다. 호텔 · 골프장 · 차량 원가표는 여행상품이 아니라 <b>지역</b>에 속하고, 항공 원가표(운임)는 편명 · 날짜별로 둡니다. 여러 여행상품이 같은 원가표를 함께 쓰므로, 원가표를 한 번 고치면 그 원가표를 쓰는 여행상품이 모두 다시 계산됩니다.</p>
      </Section>

      <Section id="menu" icon="ri-menu-line" title="메뉴 안내">
        <p>왼쪽 사이드바는 여행사 업무가 흘러가는 순서로 묶여 있습니다. 묶음을 누르면 펼쳐지고, 한 화면은 한 묶음에만 있습니다. 맨 위의 <Go href="/mng/flow">운영 흐름</Go>은 그 순서를 거래별로 한 화면에 놓은 것입니다.</p>
        <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
          <table className="admin-table">
            <thead><tr><th>묶음</th><th>들어 있는 화면</th></tr></thead>
            <tbody>
              <tr><td className="whitespace-nowrap"><b>상품/행사</b></td><td>상품 구조 · 여행상품, 새 여행상품, 엑셀 가져오기, 원가표(호텔 · 골프장 · 차량 · 항공), 차량 요금표, <b>기초데이터</b>(기초데이터 · 상품 코드 · 국가 관리 · 지역 관리)</td></tr>
              <tr><td className="whitespace-nowrap"><b>상담/예약</b></td><td>문의관리 · 현지 현금 수취(관리자와 열어 준 계정) · 예약 목록 · 예약 등록 · 예약 현황 · 예약 캘린더 · 라운딩·숙박 현황 · 여권 정보 보관 현황 · <b>정산</b>(정산 현황 · 수지계산서 · 수익 현황) · 입금 현황 · 환불 현황 · 미수 현황 · 실적 현황. 정산은 따로 묶지 않고 여기에 있습니다 — 예약 한 건 안에서 그 정산을 엽니다.</td></tr>
              <tr><td className="whitespace-nowrap"><b>고객</b></td><td>고객 목록 · 고객 등록 · 고객 분석(여행 횟수 · 지역 상품 · 연령대 · 여행 기록) · 회원 목록(카카오 로그인으로 가입한 회원)</td></tr>
              <tr><td className="whitespace-nowrap"><b>회계</b></td><td>지출결의서 · 은행 입금 · 지급 내역(정산 항목별) · 거래처별 지급 현황</td></tr>
              <tr><td className="whitespace-nowrap"><b>인사</b></td><td>직원 · 부서</td></tr>
              <tr><td className="whitespace-nowrap"><b>부가정보</b></td><td>사내 공지 · 안내 문구 템플릿 · 거래처 · 교통편 · 유류할증료 · 로그인 이력</td></tr>
              <tr><td className="whitespace-nowrap"><b>사이트관리</b></td><td>고객 사이트 · 홈 주제 구역 · 포스터 상품 · 사이트 상품 · 이벤트 · VIP · 공지사항 · FAQ · 배너</td></tr>
              <tr><td className="whitespace-nowrap"><b>설정 · 도움말</b></td><td>기본 · 결제 · 취소/환불 · 회계 · 상품 코드 · 알림 · 에이전트 · API 설정, <b>계정 권한</b>(관리자만 — 담당자 계정마다 맡은 일에 맞춰 결재 · 지급 · 정산 확정 · 수익 보기 같은 기능을 하나씩 열어 줍니다), 사용 가이드 · 기능소개서</td></tr>
            </tbody>
          </table>
        </div>
        <p><b>상품/행사</b>에는 여행상품 관련 메뉴가 모여 있습니다.</p>
        <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
          <table className="admin-table">
            <thead><tr><th>메뉴</th><th>하는 일</th></tr></thead>
            <tbody>
              <tr><td className="whitespace-nowrap"><Go href="/mng/products">상품 구조 · 여행상품</Go></td><td>지역 › 상품군 › 여행상품을 트리로 봅니다. 여행상품 이름을 누르면 날짜별 표가 열립니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/products/new">새 여행상품 만들기</Go></td><td>엑셀 없이 화면에서 항공편·숙박·골프·차량을 골라 여행상품을 만듭니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/products/new#import">여행상품 엑셀 가져오기</Go></td><td>입력표(채워서 올리는 양식)나 기존에 쓰던 여행상품 엑셀 파일(예전 이름 ‘원가표’ 파일)을 올려 상품군·여행상품·원가표를 한 번에 만듭니다.</td></tr>
              <tr><td className="whitespace-nowrap"><a href="/api/input-template" className="font-bold text-[var(--admin-primary)] hover:underline">입력표 빈 양식 받기</a></td><td>여행상품을 만드는 데 필요한 값을 적는 엑셀 양식을 내려받습니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/masters/hotels">호텔 원가표</Go></td><td>지역별 호텔의 1인 1박 요금(요일 단가 · 일자별 요금)을 고칩니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/masters/golf">골프장 원가표</Go></td><td>지역별 골프장의 그린피(기간 · 스타일별 평일/주말/연휴 요금 · 일자별 요금)를 고칩니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/masters/vehicles">차량 원가표</Go></td><td>지역별 차량 + 지원비의 출발 요일별 1인 금액을 고칩니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/masters/convert">요금표 변환기</Go></td><td>거래처에서 받은 일자별 요금표 엑셀 · 변환표를 올려 호텔 · 골프장 · 차량 원가표에 넣습니다. 바뀌는 내용을 먼저 보고 ‘반영’을 눌러야 저장됩니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/fares">항공 원가표</Go></td><td>항공사에서 수집한 편명 · 날짜별 운임을 보고, 직접 입력하거나 수집을 요청합니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/masters/settings">환율 · 마진 · 공휴일</Go></td><td>새 여행상품의 기본 환율 · 마진과 일본 공휴일(골프 연휴 요금 판정)을 고칩니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/products/codes">기초데이터 · 상품 코드</Go></td><td>국가 → 지역 → 호텔 → 골프장 → 이동(차량) 순서로 코드를 적어 두는 화면입니다. 여행상품마다 자동으로 만들어진 상품 코드도 여기서 봅니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/vehicles">차량 요금표(MK택시)</Go></td><td>MK택시 공항 송영 요금표를 도시별로 봅니다.</td></tr>
              <tr><td className="whitespace-nowrap">전체 여행상품 다운로드</td><td>모든 여행상품을 시트로 담은 엑셀 파일 하나를 받습니다.</td></tr>
            </tbody>
          </table>
        </div>
        <p className="text-[var(--admin-text-muted)]"><b>사이트관리 › 사이트 상품</b>은 캐디스 웹사이트에 노출하는 상품·호텔·분류를 관리하는 곳으로, 여행상품과는 별개입니다.</p>
      </Section>

      <Section id="dashboard" icon="ri-dashboard-line" title="첫 화면(대시보드)">
        <p>로그인하면 나오는 <Go href="/mng">종합 예약 현황</Go>입니다. 숫자와 줄을 누르면 그 조건으로 걸러진 화면이 열립니다.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>운영 흐름</b> — 상품 등록 → 예약 문의 → 견적서 발송 → 결제 확인 → 수배 → 확정서 · 일정표 → 정산서. 단계마다 진행 중인 거래 수와 지금 챙길 일 수가 나오고, 단계를 누르면 <Go href="/mng/flow">운영 흐름</Go> 화면의 그 단계가 열립니다.</li>
          <li><b>월별 출발 현황</b> — 그 해 1~12월에 출발하는 예약의 판매금액(만원)과 인원입니다(취소 제외). 달 위에 올리면 그 달 값이 위에 나오고, 누르면 그 달의 예약 현황으로 갑니다. 화살표로 해를 바꿉니다.</li>
          <li><b>예약 현황</b> — 오늘 · 이번 달 · 올해에 <b>예약한</b> 인원과 건수(예약일 기준)와, 오늘 출발 · 오늘 귀국 · 여행 중인 예약입니다.</li>
          <li><b>공지사항</b> — 부가정보 › 사내 공지에서 ‘게시’한 글입니다.</li>
          <li><b>오늘의 할 일</b> — 확정 전 문의(상담 · 견적), 결제를 기다리는 예약, 곧 출발하는 예약, 출발이 가까운데 미수가 남은 정산, 환불할 취소 예약, 지급요청한 지급 항목, 결재·지급을 기다리는 결의서, 연결할 은행 입금을 건수로 보여 줍니다. 줄을 누르면 그 건수를 센 조건 그대로 목록이 열립니다.</li>
          <li><b>최근 문의 · 최근 예약</b> — 새로 들어온 문의(모든 채널)와 예약(관리자 등록 · 고객 사이트)을 여섯 건씩 보여 줍니다.</li>
        </ul>
        <p className="mt-3"><b>머리줄 알림</b> — 어느 화면에서나 맨 위 오른쪽에 처리할 일이 건수로 보입니다. 건수가 있으면 빨갛게 바뀌고, 누르면 그 건만 걸러진 목록이 열립니다.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>새 문의</b> — 아직 상담을 시작하지 않은 ‘신규’ 문의입니다. 상담을 시작해 상태를 바꾸면 줄어듭니다.</li>
          <li><b>VIP 신청</b> — 아직 안내하지 않은 ‘신규’ VIP 가입 신청입니다. 예전 사전신청도 함께 셉니다 — 목록의 ‘가입 신청일시’가 비어 있으면 사전신청만 한 분입니다(사전신청한 번호로 가입 신청하면 다시 ‘신규’가 되어 맨 위로 올라옵니다). 안내한 뒤 그 신청의 상태를 ‘안내완료’로 바꾸면 줄어듭니다. 여러 명이면 <Go href="/mng/cms/vip-applications?status=new">VIP 가입 신청</Go> 목록에서 골라 한꺼번에 바꿀 수 있습니다(신청자에게 메시지가 가지는 않습니다).</li>
          <li><b>예약 대기</b> — 최근 1년 안에 들어와 결제(입금 확인)를 기다리는 예약입니다.</li>
          <li><b>결재</b> — 결재상신된 지출결의서입니다. 결재완료를 할 수 있는 계정(관리자)에만 보입니다.</li>
        </ul>
        <p className="text-[13px] text-[var(--admin-text-muted)]">건수는 화면을 옮기거나 창으로 돌아올 때, 그리고 3분마다 다시 읽습니다. 방금 처리한 건은 1분쯤 뒤에 반영될 수 있습니다. 화면이 좁으면 이름은 숨고 아이콘과 숫자만 남습니다.</p>
      </Section>

      <Section id="flow" icon="ri-flow-chart" title="운영 흐름">
        <p><Go href="/mng/flow">운영 흐름</Go>은 일이 흘러가는 순서를 한 줄로 놓은 화면입니다. 거래(문의 한 건 · 예약 한 건)마다 <b>지금 어느 단계인지</b>와 <b>다음에 할 일</b>이 보이고, 줄을 누르면 그 일을 하는 화면이 열립니다. 첫 화면 맨 위에도 같은 띠가 건수로 나옵니다.</p>
        <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
          <table className="admin-table">
            <thead><tr><th>단계</th><th>여기서 하는 일</th><th>일하는 화면</th></tr></thead>
            <tbody>
              <tr><td className="whitespace-nowrap"><b>① 상품 등록</b></td><td>여행상품(상품)를 만들고 판매가 · 출발 기간을 맞춥니다. 출발 기간이 30일 안에 끝나는 여행상품을 알려 줍니다.</td><td><Go href="/mng/products">상품 구조 · 여행상품</Go></td></tr>
              <tr><td className="whitespace-nowrap"><b>② 예약 문의</b></td><td>새로 들어온 문의의 첫 상담.</td><td><Go href="/mng/inquiries">문의관리</Go></td></tr>
              <tr><td className="whitespace-nowrap"><b>③ 견적서 발송</b></td><td>견적서(확인용)를 보내 회신을 받고, 견적서(결제용 · 최종)를 발행합니다.</td><td>문의 진행 › 견적서</td></tr>
              <tr><td className="whitespace-nowrap"><b>④ 결제 확인</b></td><td>결제를 요청하고 입금을 확인합니다. 확인되면 예약 · 정산이 자동으로 생깁니다. 고객 사이트 · 관리자 등록 예약의 결제대기도 여기에 모입니다.</td><td>문의 진행 › 결제 · 예약 수정</td></tr>
              <tr><td className="whitespace-nowrap"><b>⑤ 수배</b></td><td>항공 · 호텔 · 골프장 수배(입금 확인 뒤).</td><td>문의 진행 › 수배서</td></tr>
              <tr><td className="whitespace-nowrap"><b>⑥ 확정서 · 일정표</b></td><td>확정서 · 일정표를 발행하고 출발 전까지 잔금 · 일행 명단 · 출발 안내를 챙깁니다.</td><td>문의 진행 › 확정서 · 예약 문서</td></tr>
              <tr><td className="whitespace-nowrap"><b>⑦ 정산서</b></td><td>출발한 행사의 지급 항목 · 입금을 맞춰 정산을 마무리합니다. 정산확정 · 마감이 되면 흐름에서 빠집니다.</td><td>예약 한 건의 화면 › 정산</td></tr>
            </tbody>
          </table>
        </div>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>자리는 저절로 정해집니다</b> — 문의에서 시작한 거래는 ‘아직 안 된 첫 걸음’의 단계에, 문의 없이 생긴 예약(고객 사이트 · 관리자 등록)은 예약 상태 · 출발일 · 정산 단계로 놓입니다. 할 일 문구는 업무 에이전트의 브리핑과 같은 계산입니다.</li>
          <li><b>한 단계만 보기</b> — 위쪽 띠의 단계를 누르면 그 단계의 거래만 모두 보입니다. 전체 보기에서는 단계마다 급한 것부터 다섯 줄씩 나옵니다.</li>
          <li><b>거래의 진행 띠</b> — 예약 한 건의 화면과 정산 상세 맨 위에 <b>문의 · 견적서 → 결제 → 수배 → 확정서 → 일정표 → 정산서</b> 띠가 있습니다. 걸음을 누르면 그 일을 하는 화면(문의 진행의 그 탭 · 문서 · 정산)이 열립니다. 문의 진행 화면의 ‘다음 할 일’ 카드 끝에는 <b>예약 · 정산 열기</b>가 붙습니다(입금 확인 뒤).</li>
          <li><b>흐름에 넣지 않는 거래</b> — 출발일이 지났거나 오래 멈춘 문의, 출발일이 지난 결제대기 예약은 단계에 넣지 않고 화면 아래에 건수로 알립니다. 종료한 문의 · 취소한 예약 · 정산이 끝난 행사는 빠집니다.</li>
        </ul>
        <Tip>운영 흐름은 읽기만 하는 화면입니다. 단계를 넘기는 일(견적서 발행 · 입금 확인 · 수배 체크 · 출발 확정 · 정산확정)은 지금처럼 문의 진행 · 예약 · 정산 화면에서 합니다. 오늘 급한 일만 모아 보려면 <Go href="/mng/agent">업무 에이전트</Go>의 브리핑이 빠릅니다.</Tip>
      </Section>

      <Section id="agent" icon="ri-compass-3-line" title="업무 에이전트">
        <p><Go href="/mng/agent">업무 에이전트</Go>는 문의 → 견적 → 결제 → 수배 → 확정서 → 출발 → 정산까지 <b>지금 챙길 일</b>을 급한 것부터 알려 줍니다. 담당자는 판단하고 승인하고, 챙기는 일은 에이전트가 합니다.</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>오늘의 브리핑</b> — 문의 진행 기록을 읽어 문의마다 할 일을 <b>긴급 · 오늘 할 일 · 대기</b>로 묶습니다. 출발일이 지났거나 30일 넘게 멈춘 문의는 <b>정리할 문의</b>로 따로 접어 둡니다 — 종료로 정리하거나 다시 진행하면 거기서 빠집니다. 출발일이 지난 문의는 브리핑 아래의 <b>한꺼번에 종료</b>로 한 번에 ‘종료’로 바꿀 수 있습니다(결제 요청 · 입금 기록이 있는 문의는 빼고 바꿉니다). 누르면 한 번 더 묻고, 바꾼 뒤에는 <b>정리 기록</b>의 ‘되돌리기’로 원래 단계로 돌릴 수 있습니다. 문의 내용은 지워지지 않습니다. 예: 접수한 지 이틀이 지난 신규 문의, 보낸 지 사흘 된 견적의 회신 확인, 결제 기한이 지났거나 임박한 요청, 입금은 됐는데 수배 요청 전인 항목, 수배가 끝나 확정서로 바꿀 건, 출발 14일 전의 잔금, 일행 영문명, 출발 3일 전 안내, 귀국 뒤 정산. 줄을 누르면 문의 진행의 그 탭이 열립니다. 첫 화면에도 앞줄이 나옵니다.</li>
          <li><b>문의별 다음 할 일</b> — 문의 진행 화면 맨 위 카드에 어디까지 했는지와 지금 할 일이 나옵니다. <b>검수</b> 칸은 견적서 · 수배서 · 확정서에 빠진 곳(예약자명, 판매요금, 일행 영문명, 호텔 예약번호, 일정표 날 수 …)을 짚어 줍니다. 누르면 그 칸이 있는 탭으로 갑니다.</li>
          <li><b>안내 문구</b> — 같은 카드의 ‘고객에게 보낼 안내 문구’에서 <Go href="/mng/cms/message-templates">안내 문구 템플릿</Go>을 고르면 {"{고객명}"} · {"{출발일}"} · {"{총액}"} · {"{잔금}"} · {"{결제기한}"} 자리가 그 문의의 값으로 채워집니다. 복사해서 직접 보냅니다. 채우지 못한 자리는 그대로 남고 경고가 뜹니다.</li>
          <li><b>AI 채팅</b> — “오늘 뭐부터 해?”, “다카마쓰 2월 7일 건 예약금 30만원 요청 걸어 줘”, “입금 안내 문구 써 줘”처럼 말로 묻고 시킵니다. 바꾸는 일(단계 넘기기 · 여행상품으로 견적 채우기 · 견적서 발행 · 결제 요청 · 입금 확인 · 수배 체크 · 메모 · 새 문의 등록)은 <b>승인 카드</b>로 나오고, <b>승인하고 실행</b>을 눌러야 실행됩니다. 실행은 화면에서 직접 할 때와 같은 규칙을 따르고(결제용 견적서 뒤에만 결제 요청, 입금 확인 뒤에만 수배 …) 이력에 ‘이름 · 에이전트’로 남습니다.</li>
          <li><b>AI 로 나가는 것</b> — 채팅에 적은 글, 문의의 지역 · 날짜 · 인원 · 금액 · 진행 상태입니다. <b>저장된 고객 이름 · 연락처 · 일행 이름 · 여권 정보 · 원가 · 현지 현금 수취는 시스템이 보내지 않습니다</b>(AI 는 문의를 번호로만 알고, 화면이 이름으로 바꿔 보여 줍니다). 다만 채팅에 직접 적은 글은 그대로 나가므로(전화번호 · 이메일 모양만 가립니다) 이름으로 찾으면 그 이름은 전달됩니다 — 지역 · 날짜로 말하면 이름 없이 찾습니다. 문의 내용 · 비고는 <Go href="/mng/cms/settings/agent">에이전트 설정</Go>에서 켰을 때만 보냅니다. 채팅에 연락처 · 여권번호 · 계좌번호를 적지 마세요.</li>
        </ul>
        <Tip>브리핑 · 다음 할 일 · 검수 · 안내 문구는 AI 없이 규칙으로 계산해 늘 켜져 있습니다. AI 채팅만 열쇠(환경 변수)와 설정의 스위치가 있어야 열립니다. 에이전트는 메시지를 보내지 않고, 강제로 넘기기 · 결제 취소 · 삭제 · 정산의 지급 처리는 하지 않습니다 — 그 화면에서 직접 합니다.</Tip>
      </Section>

      <Section id="types" icon="ri-flight-takeoff-line" title="여행상품 유형 두 가지">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border border-[var(--admin-border)] p-4">
            <p className="mb-1"><span className="admin-chip">항공 포함</span></p>
            <p>항공료까지 넣은 원가입니다. 원가가 <b>인디비</b>(개별 운임)와 <b>그룹</b>(그룹가 + 유택) 두 가지로 나옵니다.</p>
            <p className="mt-2 text-[13px] text-[var(--admin-text-muted)]">원가합 = 항공 + 호텔 + 골프 + 차량 + 기타 원가 + 항공추가금</p>
            <p className="mt-2 text-xs text-[var(--admin-text-soft)]"><Example p={air} /></p>
          </div>
          <div className="rounded-2xl border border-[var(--admin-border)] p-4">
            <p className="mb-1"><span className="admin-chip admin-chip--success">현지착</span></p>
            <p>항공료를 뺀 현지 비용만의 원가입니다. 표에 보이는 항공 운임은 <b>참고용</b>이고 원가에 들어가지 않습니다.</p>
            <p className="mt-2 text-[13px] text-[var(--admin-text-muted)]">원가합 = 호텔 + 골프 + 차량 + 기타 원가</p>
            <p className="mt-2 text-xs text-[var(--admin-text-soft)]"><Example p={land} /></p>
          </div>
        </div>
        <p>두 유형 모두 판매가는 <b>원가합 ÷ (1 − 마진)</b> 으로 계산합니다. 마진이 15%면 원가를 0.85로 나눈 값입니다.</p>
      </Section>

      <Section id="input" icon="ri-edit-box-line" title="입력표로 만들기">
        <p><b>여행상품 입력표</b>는 여행상품을 만드는 데 필요한 값을 한 파일에 적는 엑셀 양식입니다. 채워서 올리면 상품군·여행상품과 호텔·골프장·차량 원가표가 한 번에 만들어집니다.</p>
        <Steps items={[
          <><a href="/api/input-template" className="font-bold text-[var(--admin-primary)] hover:underline">입력표 빈 양식</a>을 받습니다. 이미 있는 상품군을 고치거나 비슷한 상품을 만들 때는 <Go href="/mng/products">상품 구조</Go>의 상품군 줄에서 <b>입력표</b>를 누르면 지금 값이 채워진 파일을 받습니다.</>,
          <><b>1 여행상품</b> 시트에 상품군 이름·지역과 여행상품을 적습니다. 열 하나가 여행상품 하나이고, 항목 설명과 예시는 B열에 있습니다.</>,
          <>새 호텔·골프장·차량이거나 요금이 바뀌었으면 <b>2 호텔 · 3 호텔 일자별 요금 · 4 골프장 요금 · 5 차량</b> 시트에 적습니다. 등록된 원가표를 그대로 쓸 거면 비워 둡니다(등록된 이름은 <b>참고</b> 시트에 있습니다).</>,
          <>날짜마다 다른 값(판매가, 그룹가·유택, 직접 넣을 금액, 출발 없는 날)이 있으면 <b>6 날짜별 입력</b> 시트에 적습니다.</>,
          <><Go href="/mng/products/new#import">여행상품 엑셀 가져오기</Go>에서 올립니다. 결과에 여행상품별 구성과 첫 출발일 원가가 나오니 맞는지 확인합니다.</>,
        ]} />
        <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
          <table className="admin-table">
            <thead><tr><th>시트</th><th>적는 내용</th><th>꼭 필요한가</th></tr></thead>
            <tbody>
              <tr><td className="whitespace-nowrap font-bold">1 여행상품</td><td>상품군 이름·지역, 여행상품별 판매 유형·항공편·박수·일자별 홀수·출발일·환율·마진·숙박 구성·골프 구성·차량 규칙·기타 원가</td><td>필수</td></tr>
              <tr><td className="whitespace-nowrap font-bold">2 호텔</td><td>호텔의 요일별 1인 1박 요금(엔)</td><td>새 호텔이거나 요금이 바뀔 때</td></tr>
              <tr><td className="whitespace-nowrap font-bold">3 호텔 일자별 요금</td><td>날짜마다 요금이 다른 호텔의 숙박일별 요금(엔)</td><td>해당 호텔만</td></tr>
              <tr><td className="whitespace-nowrap font-bold">4 골프장 요금</td><td>기간·스타일별 주중/주말/연휴 그린피(엔)</td><td>새 골프장이거나 요금이 바뀔 때</td></tr>
              <tr><td className="whitespace-nowrap font-bold">5 차량</td><td>출발 요일별 1인 차량+지원비(원)</td><td>새 규칙이거나 금액이 바뀔 때</td></tr>
              <tr><td className="whitespace-nowrap font-bold">6 날짜별 입력</td><td>출발일별 판매가, 그룹가·유택, 직접 넣을 운임·금액, 강조·마감·숨김</td><td>있을 때만</td></tr>
            </tbody>
          </table>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-[var(--admin-text-muted)]">
          <li>노란색 머리글(* 표시)은 꼭 채웁니다. 빠지거나 이름이 맞지 않으면 <b>아무것도 저장하지 않고</b> 고칠 곳을 줄 단위로 알려 줍니다.</li>
          <li>숙박 구성은 <code className="rounded bg-[var(--admin-surface-muted)] px-1">쥬라쿠 스파&amp;리조트 1박 + 넘버원 2박</code>, 골프 구성은 <code className="rounded bg-[var(--admin-surface-muted)] px-1">썬셋힐즈컨트리클럽(셀프플레이) + 오쿠도고골프클럽(셀프플레이)</code>, 기타 원가는 <code className="rounded bg-[var(--admin-surface-muted)] px-1">철판구이 석식 40000원 + 가이드비 3000엔</code> 처럼 + 로 이어 적습니다.</li>
          <li>여행상품·상품군 이름이 이미 있는 것과 같으면 그것을 고치고, 다르면 새로 만듭니다.</li>
          <li>4 골프장 요금에 적은 골프장은 요금 구간 전체가 표 내용으로 바뀝니다. 6 날짜별 입력에 줄이 있는 여행상품은 날짜별 값이 표 내용으로 통째로 바뀌고, 줄이 없으면 기존 값을 그대로 둡니다.</li>
        </ul>
        <Tip>원가표를 바꾸면 같은 호텔·골프장·차량을 쓰는 다른 여행상품도 함께 바뀝니다. 한 여행상품의 특정 날짜만 다르게 하려면 6 날짜별 입력의 “(직접)” 칸을 쓰세요.</Tip>
      </Section>

      <Section id="import" icon="ri-upload-2-line" title="기존 여행상품 가져오기">
        <p className="text-[var(--admin-text-muted)]">입력표가 아니라 지금까지 쓰던 여행상품 엑셀 파일(예전 이름 ‘원가표’ 파일)을 그대로 올리는 방법입니다.</p>
        <Steps items={[
          <><Go href="/mng/products/new#import">여행상품 엑셀 가져오기</Go>에서 파일(.xlsx)을 고릅니다. 지역 칸은 비워 두면 시트 이름에서 알아서 찾습니다.</>,
          <><b>가져오기</b>를 누릅니다. 파일은 상품군 1개, 날짜 표가 있는 시트는 각각 여행상품 1개가 됩니다.</>,
          <>아래에 나오는 결과를 확인합니다. <b>원가합이 원본과 다른 행</b>이 0이면 원본과 똑같이 계산된 것입니다.</>,
        ]} />
        <ul className="list-disc space-y-1 pl-5 text-[var(--admin-text-muted)]">
          <li>항공 포함 양식과 현지착 양식은 머리글을 보고 자동으로 구분합니다.</li>
          <li>파일 안에 <b>호텔 요금표</b> 시트가 있으면 호텔의 날짜별 요금으로, <b>골프장 요금표</b> 시트가 있으면 골프장 그린피로 들어갑니다.</li>
          <li>이미 등록된 호텔·골프장과 이름이 같거나 비슷하면 새로 만들지 않고 그 원가표를 갱신합니다. 결과에 어떤 것과 맞췄는지 나옵니다.</li>
          <li><b>수동값으로 남긴 행</b>은 규칙으로 계산한 값과 원본이 달라 원본 값을 그대로 보존한 행입니다. 표에서 주황색으로 보입니다.</li>
        </ul>
        <Tip>같은 파일을 다시 올려도 중복으로 생기지 않고 같은 상품군·여행상품이 갱신됩니다. 단, 화면에서 고친 날짜별 값은 파일 내용으로 다시 덮입니다.</Tip>
      </Section>

      <Section id="sheet" icon="ri-table-line" title="여행상품 보기·고치기">
        <p><Go href="/mng/products">상품 구조 · 여행상품</Go>에서 여행상품 이름을 누르면 열립니다.</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>원가 구조</b> — 항공·숙박·골프·차량·기타 원가가 어떤 단가로 합쳐지는지 보여 줍니다.</li>
          <li><b>같은 상품군의 다른 여행상품</b> — 제목 아래 탭을 눌러 바로 넘어갑니다(엑셀의 시트 탭과 같습니다).</li>
          <li><b>날짜별 표</b> — 셀을 눌러 값을 직접 넣을 수 있습니다. 넣은 값은 그 날짜에만 적용되고 <span className="rounded bg-orange-50 px-1 font-medium text-orange-900">주황색</span>으로 표시됩니다. 셀을 비우면 자동 계산으로 돌아갑니다.</li>
          <li><b>계산 내역</b> — 날짜를 누르면 그날 숙박·골프가 어떤 요금으로 계산됐는지 나옵니다.</li>
          <li><b>판매가</b> — 만원 단위로 넣습니다. <code className="rounded bg-[var(--admin-surface-muted)] px-1">84,9</code> 는 849,000원입니다. 넣으면 옆 칸에 실제 수익률(1 − 원가 ÷ 판매가)이 나옵니다.</li>
          <li><b>플래그</b> — 날짜 강조(노란색), 마감 표시, 그 날짜 숨김을 켜고 끕니다. 숨긴 날짜는 표 위의 “숨긴 날짜 표시”에서 되돌립니다.</li>
        </ul>
      </Section>

      <Section id="settings" icon="ri-settings-3-line" title="여행상품 설정">
        <p>여행상품 화면 오른쪽 위 <b>여행상품 설정</b>을 누르면 구성을 바꿀 수 있습니다. 저장해도 날짜별로 넣어 둔 값은 그대로 남습니다.</p>
        <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
          <table className="admin-table">
            <thead><tr><th>항목</th><th>설명</th></tr></thead>
            <tbody>
              <tr><td className="whitespace-nowrap font-bold">위치</td><td>어느 상품군에 둘지, 판매 유형(항공 포함/현지착), 기준 인원을 정합니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">항공 · 일정</td><td>항공편과 시간, 박수, 출발일 범위. 항공 포함이면 월별 유택도 여기서 넣습니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">숙박</td><td>호텔과 박수. <b>호텔 나눠 묵기</b>를 누르면 “쥬라쿠 1박 + 넘버원 2박”처럼 순서대로 나눌 수 있습니다. 박수 합이 전체 박수와 같아야 저장됩니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">골프</td><td>일자별 홀수(예: <code className="rounded bg-[var(--admin-surface-muted)] px-1">0,18,18,0</code>)를 넣으면 라운드 칸이 생기고, 라운드마다 골프장과 스타일(셀프플레이/캐디포함)을 고릅니다. 도착일에 치는 조조 항공편은 <code className="rounded bg-[var(--admin-surface-muted)] px-1">18,18,18,0</code> 처럼 첫날부터 넣습니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">차량 · 기타 원가</td><td>차량 규칙을 고르고, 석식·가이드비 같은 1인 고정 비용을 원 또는 엔으로 추가합니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">고객 사이트 문구</td><td>골프장을 정해 두지 않은 일정의 골프장 문구, 더 적을 포함 사항, 알아 두실 점, 판매가와 따로 받는 현지 케어비를 적습니다. 원가 계산에는 들어가지 않습니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">환율 · 마진</td><td>이 여행상품에만 적용되는 환율과 마진(콤마로 여러 개)입니다.</td></tr>
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="rates" icon="ri-price-tag-3-line" title="원가표 고치기">
        <p>원가표는 종류별 화면으로 나뉩니다: <Go href="/mng/masters/hotels">호텔</Go> · <Go href="/mng/masters/golf">골프장</Go> · <Go href="/mng/masters/vehicles">차량</Go> · <Go href="/mng/fares">항공</Go>. 화면 위의 탭으로 종류를 옮기고, 호텔 · 골프장 · 차량은 지역 버튼을 누르면 그 지역 것만 보입니다(탭을 옮겨도 고른 지역이 따라갑니다). 상품 구조 화면의 지역 제목 옆 <b>원가표</b> 단추(호텔 · 골프장 · 차량)로도 바로 갑니다.</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>호텔</b> — 요일별 1인 1박 단가(엔)를 넣습니다. 날짜마다 요금이 다른 호텔은 <b>일자별 요금</b>을 열어 한 줄에 하나씩 <code className="rounded bg-[var(--admin-surface-muted)] px-1">2026-12-01 11500</code> 형식으로 넣습니다. 적힌 날은 요일 단가 대신 이 금액을 씁니다.</li>
          <li><b>골프장</b> — 이름을 눌러 펼치면 기간별 주중/주말/연휴 요금을 고칩니다. <b>스타일</b> 칸에 셀프플레이·캐디포함을 적으면 여행상품에서 그 스타일을 고른 라운드에만 적용됩니다. 연말연시처럼 특별요금인 기간은 <b>+ 기간</b>으로 한 줄 추가한 뒤 ▲ 로 위로 올립니다. 날짜가 겹치면 위에 있는 줄이 먼저 적용됩니다. 토요일과 일요일 요금이 다르거나 날마다 요금이 다른 골프장은 기간 표 아래 <b>일자별 요금</b>을 열어 호텔처럼 한 줄에 하나씩 <code className="rounded bg-[var(--admin-surface-muted)] px-1">2027-04-03 13430</code> 형식으로 넣습니다. 적힌 날은 기간 요금 대신 이 금액을 씁니다(스타일을 고른 라운드는 그 스타일의 기간 요금).</li>
          <li><b>차량</b>(차량 + 지원비) — 출발 요일별 1인 금액(원)입니다.</li>
          <li><b>항공</b> — 편명 · 날짜별 운임입니다. 수집하거나 직접 넣는 방법은 아래 <a href="#fares" className="font-bold text-[var(--admin-primary)] hover:underline">항공 원가표(운임)</a> 항목을 보세요.</li>
          <li><b>환율 · 마진 · 공휴일</b> — 새 여행상품의 기본 환율·마진과 일본 공휴일 목록입니다(원가표 탭의 맨 끝). 공휴일은 골프 연휴 요금 판정에 쓰입니다.</li>
        </ul>
        <Tip>원가표를 저장하면 그 원가표를 쓰는 모든 여행상품이 바로 다시 계산됩니다. 특정 날짜만 다르게 하고 싶으면 원가표가 아니라 여행상품의 그 날짜 셀에 직접 넣으세요.</Tip>
      </Section>

      <Section id="codes" icon="ri-barcode-line" title="기초데이터 · 상품 코드">
        <p>여행상품마다 <b>상품 코드</b>가 저절로 붙습니다. 코드는 손으로 적지 않고, 여행상품에서 고른 <b>항공(현지착) → 지역 → 호텔 → 골프장 → 이동(차량)</b>의 코드를 그 순서로 이어 붙여 만듭니다. 자리별 글자 수는 지역 3 · 항공 2 · 호텔 4 · 골프장 2 · 이동 2, 모두 13자입니다. 예: 다카마쓰(TAK) · 에어서울(RS) · 사카이데 호텔 3박(SK03) · 골프장(SG) · 차량(MV) → <code className="rounded bg-[var(--admin-surface-muted)] px-1 font-mono">TAKRSSK03SGMV</code>.</p>
        <p>그래서 코드가 붙으려면 기초데이터에 코드를 먼저 적어 두어야 합니다. <Go href="/mng/products/codes">기초데이터 · 상품 코드</Go> 화면에서 위에서부터 차례로 등록합니다.</p>
        <Steps items={[
          <><b>국가</b> — <Go href="/mng/cms/taxonomy-countries">국가 관리</Go>에 나라를 등록합니다(한국 · 일본 · 태국 · 베트남 …).</>,
          <><b>지역</b> — 국가를 고르고 지역 이름과 <b>지역 코드</b>를 적습니다. 공항 코드처럼 <b>영문 3자</b>로 적습니다(예: 다카마쓰 TAK — 3자가 아니면 저장되지 않습니다). 지역 관리의 슬러그 칸이 바로 이 코드입니다. 등록된 지역은 세 글자를 다 적으면 <b>저절로 저장</b>됩니다. 원가표 · 여행상품에서 이미 쓰고 있는 지역은 ‘미등록’으로 보이니 국가와 코드를 적고 <b>지역 등록</b>을 누릅니다(미등록 지역은 저절로 등록되지 않습니다). 지역 관리에 표기만 다른 이름(예: 다카마츠 ↔ 다카마쓰)으로 이미 등록해 두었다면 그 줄에 뜨는 <b>잇기</b>를 누르면 됩니다 — 이름이 같아야 코드가 이어집니다.</>,
          <><b>호텔 · 골프장 · 이동</b> — 지역 버튼을 누른 뒤 항목마다 <b>영문 · 숫자 2자</b> 코드를 적습니다(예: 호텔 SK · 골프장 SG · 차량 MV). 나눠 묵는 호텔과 여러 곳을 도는 골프장은 앞글자만 들어가므로, 같은 지역에서는 앞글자가 겹치지 않게 적는 편이 좋습니다(겹쳐도 저장은 되고, 그 줄에 <b>앞글자 겹침</b>으로 어느 항목과 겹치는지 표시됩니다). <b>두 글자를 다 적으면 저절로 저장</b>되고 그 줄에 ‘저장됨’이 뜹니다(Tab 으로 다음 줄로 넘어가 이어서 적으면 됩니다). 코드를 지울 때는 칸을 비우고 <b>저장</b>(또는 Enter)을 누릅니다 — 비운 칸은 저절로 저장되지 않습니다. 원가표 화면(<Go href="/mng/masters/hotels">호텔</Go> · <Go href="/mng/masters/golf">골프장</Go> · <Go href="/mng/masters/vehicles">차량</Go>)의 이름 옆 코드 칸에 적어도 같습니다: 등록된 항목은 두 글자를 다 적으면 <b>코드만</b> 바로 저장되고, 같은 줄에서 고친 이름 · 지역 · 단가는 그 줄의 저장을 눌러야 저장됩니다.</>,
          <>아래 <b>상품 코드</b> 표와 <Go href="/mng/products">상품 구조 · 여행상품</Go>의 여행상품 이름 아래에서 만들어진 코드를 확인합니다. 코드가 아직 없는 자리는 <code className="rounded bg-[var(--admin-surface-muted)] px-1 font-mono">?</code> 로 보이고 ‘미완성’으로 표시됩니다.</>,
        ]} />
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>현지착</b>(항공 미포함) 여행상품은 항공 자리에 <b>NN</b> 이 들어갑니다. 호텔 · 골프장 · 차량이 없는 구성은 그 자리에 <b>00</b> 이 들어갑니다. 이 표기는 <Go href="/mng/cms/settings/product-code">설정 › 상품 코드 설정</Go>에서 바꿉니다.</li>
          <li><b>호텔 자리</b>는 호텔 코드 2자 + 박수 2자리입니다(사카이데 3박 → SK03). 호텔을 나눠 묵으면 호텔마다 <b>코드 앞글자 + 그 호텔 박수</b>를 숙박 순서대로 잇습니다(SK 2박 + JQ 1박 → S2J1).</li>
          <li><b>골프장 자리</b>는 골프장이 한 곳이면 그 코드 2자, 여러 곳이면 골프장마다 <b>코드 앞글자</b>를 라운드 순서대로 잇습니다(SH · EH · MG → SEM). 같은 골프장을 여러 번 쳐도 한 번만 들어갑니다.</li>
          <li>박수는 호텔 자리에 들어가고, 그 밖의 <b>옵션</b>(홀수 · 기타 원가)은 코드에 넣지 않습니다. 구성과 박수가 같은 여행상품은 코드가 같습니다.</li>
          <li>호텔을 세 곳 이상 나눠 묵거나 골프장이 세 곳 이상이면 13자를 넘고, 그때는 코드 옆에 글자 수가 표시됩니다(막지는 않습니다).</li>
          <li>기초 코드를 고치면 그 코드를 쓰는 상품 코드도 함께 바뀝니다(코드를 따로 저장해 두지 않습니다).</li>
          <li>지역 코드는 서로 겹치면 안 됩니다. 호텔 · 골프장 · 이동 코드는 같은 지역 안에서 겹쳐도 저장되지만 ‘같은 코드’로 표시됩니다.</li>
        </ul>
        <Tip>호텔 · 골프장 · 차량을 새로 등록할 때는 지역을 먼저 고릅니다. 고를 지역이 없으면 이 화면에서 국가 → 지역부터 등록하세요.</Tip>
      </Section>

      <Section id="export" icon="ri-file-excel-2-line" title="엑셀 받기">
        <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
          <table className="admin-table">
            <thead><tr><th>버튼</th><th>위치</th><th>받는 파일</th></tr></thead>
            <tbody>
              <tr><td className="whitespace-nowrap font-bold">여행상품 .xlsx</td><td>여행상품 화면, 상품 구조의 각 줄</td><td>그 여행상품 시트 1장 + 골프장 요금표. 날짜별 요금을 쓰는 호텔이 있으면 호텔 요금표도 붙습니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">묶음 .xlsx</td><td>상품 구조의 상품군 줄, 여행상품 화면의 탭 오른쪽</td><td>상품군의 여행상품 전부를 시트로 묶은 파일. 원래 쓰시던 파일과 같은 형태입니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">전체 여행상품</td><td>사이드바, 화면 맨 위</td><td>모든 여행상품을 한 파일로.</td></tr>
            </tbody>
          </table>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-[var(--admin-text-muted)]">
          <li>열 배치와 수식은 지금까지 쓰던 엑셀과 같습니다. 엑셀에서 환율 칸이나 엔화 금액을 고치면 원가와 판매가가 다시 계산됩니다.</li>
          <li>현지착 양식은 항공(E열)이 비어 있습니다. 엑셀에서 항공료를 넣으면 원가합에 더해집니다.</li>
          <li>연한 주황 셀은 화면에서 직접 넣은 값입니다.</li>
        </ul>
      </Section>

      <Section id="groups" icon="ri-folder-3-line" title="상품군 관리">
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>상품군 추가</b> — <Go href="/mng/products">상품 구조</Go> 화면 오른쪽 위 버튼. 이름·지역·항공사·정렬 순서를 넣습니다.</li>
          <li><b>상품군 수정</b> — 각 상품군 줄 오른쪽 버튼. 이름을 바꾸거나 순서를 조정합니다.</li>
          <li><b>여행상품을 다른 상품군으로 옮기기</b> — 여행상품 설정의 <b>상품군</b> 칸에서 바꿉니다.</li>
          <li><b>상품군 삭제</b> — 상품군만 지워지고 안에 있던 여행상품은 지워지지 않고 <b>미분류</b>로 남습니다.</li>
          <li><b>미분류 자동 묶기</b> — 미분류 여행상품이 있으면 버튼이 나타납니다. 지역·호텔·항공편이 같은 것끼리 상품군을 만들어 묶어 줍니다.</li>
        </ul>
      </Section>

      <Section id="fares" icon="ri-flight-land-line" title="항공 원가표(운임)">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>항공 포함 여행상품의 인디비 운임은 <Go href="/mng/fares">항공 원가표</Go>에 수집된 값을 씁니다. 출발편은 출발일, 귀국편은 귀국일 운임입니다.</li>
          <li>아직 수집되지 않은 날짜는 <b>미정</b>으로 나오고 원가도 미정이 됩니다. 여행상품 화면의 <b>운임 크롤링 요청</b>으로 수집을 요청하거나, 표의 운임 칸에 직접 넣을 수 있습니다.</li>
          <li><b>마감</b>은 그 인원이 함께 탈 좌석이 없다는 뜻이고, <b>운항없음</b>은 그날 편이 없다는 뜻입니다.</li>
          <li>그룹 운임은 수집하지 않습니다. 표의 <b>그룹가</b> 칸에 날짜별로 넣고, 유택(유류할증 + 택스)은 여행상품 설정에서 월별로 넣습니다.</li>
          <li>현지착 여행상품의 운임은 참고용이라 비어 있어도 원가 계산에는 영향이 없습니다.</li>
        </ul>
      </Section>

      <Section id="rules" icon="ri-calculator-line" title="계산 규칙">
        <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
          <table className="admin-table">
            <thead><tr><th>항목</th><th>계산 방법</th></tr></thead>
            <tbody>
              <tr><td className="whitespace-nowrap font-bold">호텔 ¥</td><td>체크인일부터 숙박 구성 순서대로 1박씩, 그날 단가를 더합니다. 단가는 일자별 요금 → 시즌 구간 → 요일 단가 순으로 찾습니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">골프 ¥</td><td>라운드가 있는 날마다 그 골프장 요금표에서 평일/주말/연휴 요금을 골라 더합니다. 일본 공휴일은 연휴 요금입니다. 그날의 일자별 요금이 적혀 있으면 그 금액을 씁니다. 9홀이면 절반입니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">차량 ₩</td><td>출발 요일에 해당하는 금액.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">기타 원가 ₩</td><td>석식 등 고정 항목의 합. 엔으로 넣은 항목은 환율을 곱합니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">항공 ₩</td><td>인디비 = 출발편 + 귀국편 운임. 그룹 = 그룹가 + 그 달의 유택. 현지착은 원가에 넣지 않습니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">원가합 ₩</td><td>위 항목의 합. 엔화(호텔·골프)는 여행상품의 환율을 곱해 원으로 바꿉니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">판매가 ₩</td><td>원가합 ÷ (1 − 마진). 마진 15%·20% 두 가지가 기본입니다.</td></tr>
              <tr><td className="whitespace-nowrap font-bold">판매 수익률</td><td>실제 판매가를 넣었을 때 1 − 원가합 ÷ 판매가.</td></tr>
            </tbody>
          </table>
        </div>
        <p className="text-[var(--admin-text-muted)]">모든 금액은 1인 기준입니다.</p>
      </Section>

      <Section id="inquiries" icon="ri-customer-service-2-line" title="문의관리">
        <p><Go href="/mng/inquiries">문의관리</Go>는 인스타(플러그인)·카카오 채널·직판·홈페이지로 들어온 문의와 상담 경과를 한곳에서 보는 화면입니다. 쓰시던 ‘문의관리현황 목록’ 엑셀과 같은 칸으로 되어 있습니다.</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>요약</b> — 접수 채널·목적지·출발 달별 문의 수와 출발 확정 수(확정률)입니다. 줄을 누르면 그 조건으로 목록이 좁혀지고, 다시 누르면 풀립니다. 출발 달은 출발이 확정된 문의는 확정된 출발일, 나머지는 고객이 말한 희망 출발일로 셉니다.</li>
          <li><b>달력</b> — 오른쪽 위에서 <b>달력</b>을 누르면 한 달이 펼쳐집니다. <b>문의일 기준</b>은 문의가 들어온 날, <b>출발일 기준</b>은 출발하는 날에 문의 수와 출발 확정 수가 놓입니다. 날짜를 누르면 아래 목록이 그날 문의로 좁혀지고, 채널·상태 같은 조건은 달력에도 그대로 적용됩니다. 출발날짜가 “1월 하순”처럼 달만 적힌 문의는 달력 아래에 따로 묶여 있습니다.</li>
          <li><b>목록</b> — 최근 접수순입니다. 단계(신규(상담 대기) · 상담 완료(견적 중 · 보류) · 견적서 송부 · 출발 확정 · 종료)는 목록에서 바로 바꾸고, 이름이나 <b>수정</b>을 누르면 나머지 칸을 고칩니다. 출발 확정된 문의는 출발일이 되면 <b>여행 중</b>, 다녀오면 <b>종료</b>로 저절로 바뀌어 보입니다(확정 건수 · 확정률은 그대로입니다).</li>
          <li><b>칸반</b> — 오른쪽 위에서 <b>칸반</b>을 누르면 문의가 단계별 칸(신규 → 상담 완료 → 견적서 송부 → 출발 확정 → 여행 중 → 종료)으로 나뉘어 카드로 보입니다. 카드를 다른 칸으로 <b>끌어다 놓으면</b> 단계가 바뀝니다(목록의 상태 칸과 같은 규칙 — 견적서 발행 · 수배 · 입금처럼 남은 일이 있으면 알려 주고 강제로 넘길지 묻습니다). 휴대폰처럼 끌어다 놓기가 안 되는 화면에서는 카드의 <b>단계</b> 단추로 바꿉니다. <b>여행 중</b> 칸과 ‘여행 마침’ 카드는 출발일 · 귀국일로 저절로 정해져 옮길 수 없습니다. 검색 · 채널 · 목적지 · 달 조건은 칸반에도 그대로 적용되고(상태 조건만 쓰지 않습니다), 한 칸에는 30건씩 보이며 <b>더 보기</b>로 이어 봅니다. 출발 확정 · 여행 중 칸은 출발일이 이른 순, 나머지는 최근 접수순입니다. 고른 보기는 주소에 남아 진행 화면에 다녀와도 그대로 열립니다.</li>
          <li><b>진행</b> — 목록이나 칸반 카드의 <b>진행</b>을 누르면 그 문의의 진행 화면이 열립니다. 문서는 <b>견적서(확인용) → 고객 확인 → 견적서(결제용) → 결제 → 수배서(현지 컨펌) → 확정서 · 일정표</b> 순서로 만듭니다. 수배는 결제(선금 또는 전액)가 확인된 건만 시작합니다.
            <ul className="mt-1.5 list-disc space-y-1.5 pl-5">
              <li><b>예약 정보</b> — 여행상품을 고르고 <b>출발일 기준으로 불러오기</b>를 누르면 그날의 항공편 · 숙박 · 골프 일정과 판매가(1인)가 채워집니다. 채워진 값은 화면에서 고칠 수 있습니다.</li>
              <li><b>견적서</b> — 판매요금 줄과 총금액 할인을 고친 뒤 발행합니다. <b>확인용</b>은 고객이 보고 고르는 견적입니다: 줄마다 <b>선택안</b>(A안 · B안)을 적으면 선택안별 총합계가 따로 나옵니다(선택안을 적지 않은 줄은 모든 안에 공통). 고객이 고르면 그 안만 남기고 <b>결제용(최종)</b> 견적서를 발행합니다 — 결제 요청은 결제용을 발행한 뒤에만 할 수 있습니다. 견적서에 유효기간은 두지 않고, 항공 포함 견적에는 ‘항공 요금은 발행 뒤 달라질 수 있다’는 안내가 실립니다. 금액을 다시 고쳤으면 <b>다시 발행</b>합니다.</li>
              <li><b>일정</b> — 항공 · 숙박 · 골프와 일정표(날짜별 일정)를 적는 탭입니다. 견적서의 상세 일정, 수배서, 확정서, 일정표가 이 값을 함께 씁니다.</li>
              <li><b>수배서</b>(예약서 · 컨펌 요청서) — 현지에 보내는 내부 문서입니다. <b>입금이 확인된 뒤에</b> 항공 · 호텔 · 골프장마다 수배 체크를 수배 요청 · <b>수배 확정</b>으로 바꿉니다(입금 확인 전에는 잠겨 있고, 수배서를 미리 열면 ‘결제 확인 전’ 표시가 붙습니다). 예약 일행은 고객 목록에서 찾아 넣을 수 있습니다.</li>
              <li><b>여권 정보</b> — 수배서 탭의 ‘여권 정보’ 카드에서 <b>저장된 일행</b>마다 여권번호 · 만료일 · 여권 사본(사진 한 장)을 넣습니다. 먼저 카드 맨 위에 <b>고유식별정보 처리 동의를 받은 날짜</b>를 적어야 넣을 수 있습니다(일행 모두에게 받은 날 — 동의서는 따로 보관). 잠가서 따로 저장하고, 화면에는 ‘등록됨’만 보입니다 — <b>번호 보기 · 사본 보기를 누를 때마다 누가 봤는지 이력에 남습니다</b>. 여권번호 · 만료일은 <b>수배서(인쇄 · 엑셀)에만</b> 실리고(열거나 받을 때마다 이력에 남습니다) 견적서 · 확정서 · 일정표에는 실리지 않습니다. 수배서는 현지 수배처에 보내는 용도로만 쓰세요. 일행 줄을 지우고 저장하거나 문의를 지우면 그 여권 정보도 함께 지워집니다. 회사 개인정보처리방침의 보관 기간이 지난 건은 <Go href="/mng/inquiries/passports">상담/예약 › 여권 정보 보관 현황</Go>에서 지워 주세요(자동으로 지우지 않습니다). 생년월일 · 주민등록번호는 받지 않습니다. 서버에 열쇠(환경 변수 PASSPORT_KEY)를 넣기 전에는 닫혀 있습니다.</li>
              <li><b>결제</b> — 판매요금 줄을 체크하면 그 합계가 요청 금액으로 채워집니다(직접 적어도 됩니다). <b>결제 요청 기록</b>을 누르면 요청이 남고, 요청 금액의 합은 총액을 넘을 수 없습니다. 체크하지 않은 나머지는 미수금으로 남아 <b>남은 금액 요청하기</b>로 다시 요청합니다(잔금은 확정서를 보낼 때 요청합니다). 카드 결제 링크는 결제 시스템에서 만든 주소를 붙여 넣어 기록합니다(이 화면이 링크를 만들거나 결제를 받지는 않습니다). 입금을 확인하면 <b>입금 확인</b>을 누릅니다.</li>
              <li><b>예약 자동 생성</b> — 입금이 처음 확인되면 <Go href="/mng/cms/bookings">예약 목록</Go>에 예약이 자동으로 생기고(따로 등록하지 않습니다) 그 예약의 정산과 입금 내역도 함께 만들어집니다. 결제 탭 위에 예약번호가 보이고, 누르면 그 예약의 화면(예약 정보 + 정산)이 열립니다. 문의에서 확인한 입금은 정산에 자동으로 들어가므로 <b>은행 입금에서 같은 입금을 다시 연결하지 마세요</b>(두 번 잡힙니다).</li>
              <li><b>확정서 · 일정표</b> — 예약금 입금이 확인되고 수배 체크가 모두 확정이면 <b>확정서로 변환하기</b>가 열립니다. 확정서와 일정표는 함께 만들어지고, <b>확정서 + 일정표</b>로 한 번에 인쇄하거나 엑셀 한 파일로 받습니다. 일정표는 <b>일정 양식</b>을 저장해 두었다가 다른 문의에서 불러와 날짜 · 항공편만 확인합니다.</li>
              <li><b>확정서 다시 발행</b> — 출발 확정 뒤에 일정 · 인원 · 금액을 고치면 확정서 탭에 <b>발행 뒤 내용이 바뀌었습니다</b>가 뜹니다. 문서에는 고친 내용이 바로 나가므로, 고친 문서를 고객에게 다시 보낼 때 이유를 적고 <b>확정서 · 일정표 다시 발행</b>을 누릅니다. 판(2판 · 3판 …)이 오르고 <b>발행 기록</b>에 판 · 발행 일시 · 발행자 · 이유가 남으며, 2판부터 문서 머리의 발행일 옆에 판이 찍힙니다. 누른다고 문서가 고객에게 보내지지는 않습니다(인쇄 · PDF · 엑셀로 받아 직접 보냅니다). 확정을 되돌렸다가 다시 확정하면 다음 판이 됩니다.</li>
              <li><b>강제로 넘기기</b> — 조건이 남았지만 구두로 확인한 건은 이유를 적고 강제로 넘깁니다. 이력에 ‘강제’로 남습니다.</li>
              <li><b>문서 색</b> — 고객에게 보내는 문서(견적서 · 확정서 · 일정표)는 남색, 내부 문서(수배서)는 주황색 머리와 ‘내부용’ 표시가 붙습니다.</li>
              <li><b>현지 현금 수취</b> — 골프장 점심비처럼 현지에서 현금으로 받은 금액(공식 결제금액 + 알파)을 결제 탭 아래에서 건별로 적습니다(수취일 · 내역 · 엔/원 · 금액). 견적 · 매출 · 정산 · 문서에는 들어가지 않습니다. 모아 보는 화면은 <b>상담/예약 › 현지 현금 수취</b>이고, 기록 · 메뉴 · 화면 모두 관리자에게만 보입니다(<b>관리자 계정을 지정하기 전에는 아무에게도 보이지 않습니다</b> — 그동안 기록은 지워지지 않고 그대로 남아 있습니다). 현지 케어비처럼 잔금과 함께 받는 금액은 여기가 아니라 판매요금 줄로 넣습니다.</li>
              <li><b>이력</b> — 단계 변경 · 견적서 · 확정서 발행 · 수배 체크 · 결제 기록과 <b>저장할 때 고친 내용</b>이 그 문의 한 곳에 쌓입니다. 금액 · 날짜 · 인원 · 항공편 · 호텔 · 골프장은 <b>전 → 후</b>가 적히고, 고객 이름 · 연락처와 긴 글(일정 문구 · 참고사항 · 메모)은 ‘수정’ 사실만 적힙니다. 위의 <b>내용 수정</b> · <b>발행 · 결제 · 단계</b>로 걸러 볼 수 있습니다. 이전 내용 전체를 보관하지는 않으므로 지난 판의 문서를 다시 뽑을 수는 없습니다 — 필요하면 보낼 때 PDF 로 저장해 두세요.</li>
            </ul>
          </li>
          <li><b>문의 등록</b> — 새 문의를 직접 넣습니다. 출발날짜와 지역은 엑셀에 적던 그대로(12월4일, 1월 하순, 인천-가고시마) 적으면 날짜·출발지·목적지를 알아서 읽습니다.</li>
          <li><b>엑셀 가져오기</b> — ‘문의관리현황 목록’ 파일을 그대로 올립니다. 이름·채널·접수일이 같은 문의는 건너뛰므로 같은 파일을 다시 올려도 두 번 들어가지 않습니다. 엑셀에서 고친 비고·확정 내용까지 반영하려면 “이미 있는 문의도 고치기”를 켭니다.</li>
          <li><b>엑셀 내려받기</b> — 같은 열 배치(직판문의 … 비고)로 받습니다. 뒤에 홈페이지 문의·연락처·상태 칸이 붙습니다.</li>
          <li>고객 사이트의 상담 폼으로 들어온 문의는 채널이 <b>홈페이지</b>로 표시되어 같은 목록에 자동으로 들어옵니다.</li>
          <li><b>홈 주제 구역</b> — 고객 사이트 첫 화면에 ‘50만원 이하로 떠나는 여행’처럼 주제를 붙인 상품 구역을 놓습니다. <Go href="/mng/cms/sgl-sections">사이트관리 › 홈 주제 구역</Go>에서 주제 제목 · 설명 · 그림과 모양(가로로 넘기기 · 소개 칸 + 카드 · 격자), 자리(추천 상품 목록 바로 아래 · 출발 티켓 아래), 순서를 정합니다. 상품은 <b>조건으로 자동</b>(지역 · 테마 — 상품이 늘거나 요금이 바뀌면 저절로 따라갑니다)이나 <b>직접 고르기</b>(고른 순서대로) 가운데 하나로 고릅니다. 상태가 <b>공개</b>인 구역만 보이고, 놓을 상품이 하나도 없는 구역은 고객 화면에서 저절로 빠집니다 — 수정 화면 위의 ‘지금 홈에 놓이는 상품’에서 저장된 내용대로 어떤 카드가 놓이는지 확인하세요. 처음부터 들어 있는 기본 구역 세 개는 지울 수 없고 상태를 <b>숨김</b>으로 내립니다.</li>
          <li><b>포스터 상품</b> — 일정표 · 요금표 없이 포스터 이미지 한 장으로 올리는 상품입니다. <Go href="/mng/cms/sgl-posters">사이트관리 › 포스터 상품</Go>에서 상품명과 이미지(PNG · JPG · WEBP, 4MB 이하)를 넣고 상태를 <b>공개</b>로 두면 고객 사이트 첫 화면의 ‘포스터 상품’에 보입니다. 고객이 <b>상담 문의하기</b>로 남긴 문의에는 그 상품 이름이 적혀 들어옵니다. <b>예약까지 받으려면</b> 같은 화면의 ‘예약 받기’를 켜고 1인 요금 · 박수 · 출발일(한 줄에 하나)을 적습니다 — 고객 화면에 출발일 · 인원을 고르는 예약 버튼이 생기고, 예약은 예약 목록에 쌓입니다. 금액은 적어 둔 1인 요금 × 인원으로 계산되니(여행상품과 이어지지 않습니다) 포스터에 적힌 요금과 같은지 확인하고 켜세요. 예약 마감일이 지난 출발일은 저절로 빠집니다. 고객 사이트 공개 스위치가 꺼져 있는 동안에는 로그인한 계정만 미리 볼 수 있습니다.</li>
          <li><b>개인정보처리방침</b> — <Go href="/mng/cms/settings/sgl">설정 › 고객 사이트</Go>의 ‘개인정보처리방침’ 칸에 회사 처리방침 전문을 붙여 넣으면 고객 사이트에 처리방침 화면(<code>/sgl/privacy</code>)이 열리고 고객 사이트 · 문의폼의 화면 아래와 예약 · 상담 · 가입 · 문의 폼의 개인정보 동의 아래(‘개인정보처리방침 보기’ — 새 창)에 링크가 생깁니다. 비워 두면 화면과 링크가 닫힙니다. 이 글과 시행일은 <b>관리자와 관리자가 열어 준 계정만</b> 고칩니다(<Go href="/mng/accounts">설정 › 계정 권한</Go>의 ‘개인정보처리방침’ — 다른 계정에는 읽기 전용으로 보이고 같은 화면의 나머지 칸은 그대로 저장됩니다). 줄 맨 앞의 ‘# ’ · ‘## ’ 는 제목, ‘- ’ 는 목록, 빈 줄은 문단 나눔으로 보이고 HTML 은 글자 그대로 보입니다.</li>
          <li><b>문의폼</b> — 고객이 직접 적는 문의폼(<code>/sgl-inquiry</code>)입니다. 문의관리 화면 위 ‘문의폼’ 패널에서 채널별 주소(홈페이지 · 인스타그램 · 카카오 채널 · 직접 안내)를 복사해 프로필이나 메시지에 넣으세요. 접수되면 목록의 접수 칸에 <b>문의폼</b> 표시가 붙고, 주소에 따라 채널이 정해집니다. 고객에게 열려면 <Go href="/mng/cms/settings/sgl">설정 › 고객 사이트</Go>의 ‘문의폼 공개’를 켭니다(꺼 두면 로그인한 관리자만 미리 볼 수 있습니다).</li>
          <li><b>문의 접수 알림톡</b> — 문의폼으로 문의가 들어오면 담당자 휴대폰으로 카카오 알림톡이 오고, 문의를 남긴 고객에게는 ‘문의가 접수되었습니다’ 알림톡이 갑니다. <Go href="/mng/cms/settings/notify">설정 › 알림 설정</Go>에서 알림 받을 번호와 솔라피 발신 정보를 저장하고 시험 발송으로 확인한 뒤 켭니다(솔라피 가입 · 카카오 채널 연결 · 템플릿 검수 · 키 입력이 끝나야 보냅니다 — 순서는 그 화면에 있습니다). 알림 설정을 바꾸는 저장과 시험 발송은 <b>관리자만</b> 합니다(관리자 계정을 지정하기 전에는 모든 계정이 합니다). 담당자 알림에는 접수 경로 · 희망 지역 · 출발 시기 · 인원만 실리고 고객 이름 · 연락처 · 문의 내용은 실리지 않으니, 알림을 받으면 문의관리에서 내용을 확인하세요. 고객 접수 확인은 같은 번호에 10분에 한 번 · 하루 3번까지만 나가고, 카카오톡을 쓰지 않는 번호에는 가지 않습니다(문자로 대신 보내지 않습니다).</li>
          <li>바깥 문의폼 서비스를 연결해 두면 접수될 때마다 문의가 자동으로 등록되고, 목록의 접수 칸에 <b>문의폼</b> 표시가 붙습니다. 같은 접수가 두 번 넘어와도 한 건만 생깁니다. 연결은 문의폼 열쇠를 정한 뒤에 열립니다(정하기 전에는 닫혀 있습니다).</li>
        </ul>
      </Section>

      <Section id="bookings" icon="ri-calendar-check-line" title="예약 현황·라운딩·실적">
        <p><b>상담/예약</b>에는 예약을 한 건씩 고치는 <Go href="/mng/cms/bookings">예약 목록</Go> 외에, 예약과 정산을 한 줄로 합쳐 보는 조회 화면이 세 개 있습니다. 조회 화면에서는 고치지 않고, <b>예약번호를 누르면 그 예약의 화면(진행 띠 + 예약 정보 + 그 예약의 정산)</b>이 열립니다. 예약 목록의 <b>진행 · 정산</b> 단추도 같은 화면을 엽니다.</p>
        <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
          <table className="admin-table">
            <thead><tr><th>화면</th><th>보는 것</th></tr></thead>
            <tbody>
              <tr><td className="whitespace-nowrap"><Go href="/mng/bookings/status">예약 현황</Go></td><td>출발일이나 예약일 기간으로 예약을 모아 인원·판매금액·입금·미수를 봅니다. 출발이 가까운 순으로 나오고, 맨 아래에 합계가 붙습니다. <b>지역</b>을 골라 한 지역만 보거나 <b>지역순</b>으로 바꾸면 지역마다 소계 줄이 붙습니다. <b>진행</b> 칸은 문의에서 만든 예약의 선금 · 항공 · 현지 수배 · 확정서 · 잔금 체크입니다(초록 = 끝남, 노랑 = 요청 중). <b>줄을 누르면</b> 표 아래에 그 예약의 상세가 탭으로 열립니다: 판매요금 · 예약 일행 · 입금/환불 · 지급 항목 · 라운딩/숙박 · 변경 이력. <b>예약번호 · 정산번호를 누르면</b> 예약 정보와 정산을 함께 고치는 화면이 열립니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/bookings/rounds">라운딩 · 숙박 현황</Go></td><td>여행상품의 일정으로 날짜별 골프장(홀 수·플레이 방식)과 호텔(체크인~체크아웃)을 뽑습니다. 줄마다 <b>수배 상태</b>(미수배 → 수배 요청 → 수배 확정)를 고르면 바로 저장되고 바꾼 날이 함께 남습니다. 위쪽의 상태별 건수를 누르면 그 상태의 줄만 봅니다. 티오프 시간과 메모(숙박은 호텔 예약번호·객실 타입 등)는 칸에 바로 적으면 저장됩니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/bookings/performance">실적 현황</Go></td><td>예약일·출발일·취소일 기준으로 월별·지역별·접수 경로별·상품별 건수와 금액을 봅니다.</td></tr>
            </tbody>
          </table>
        </div>
        <Tip>라운딩·숙박은 예약이 <b>여행상품에 연결된 상품</b>일 때만 뽑힙니다. 여행상품 없이 직접 등록한 예약은 화면 위에 ‘일정을 알 수 없는 예약’으로 따로 알려 줍니다.</Tip>
      </Section>

      <Section id="settlements" icon="ri-calculator-line" title="정산">
        <p><Go href="/mng/settlements">정산</Go>은 예약 한 건마다 <b>고객에게 받은 돈</b>(판매·입금)과 <b>호텔·골프장·차량·식비·항공으로 나갈 돈</b>(지급 항목)을 맞춰 수익을 보는 곳입니다. 예약 한 건이 정산 한 건입니다. 정산은 <b>예약 안에서</b> 엽니다 — <Go href="/mng/bookings/status">예약 현황</Go>에서 예약번호를 누르면 예약 정보 아래에 그 예약의 정산이 있고, 정산이 아직 없으면 <b>정산 시작</b>을 누릅니다. 정산만 모아 보는 목록은 상담/예약 메뉴의 <b>정산 › 정산 현황</b>입니다.</p>
        <Steps items={[
          <><b>정산 등록</b> — <Go href="/mng/settlements">정산 현황</Go>에서 <b>정산 등록</b>을 누르고 여행상품·출발일·인원·예약자를 넣습니다. 그 출발일의 원가(호텔은 호텔별, 골프는 라운드별, 차량·식비·항공)가 지급 항목으로 들어옵니다. 판매금액을 비우면 여행상품의 1인 판매가 × 인원으로 들어갑니다. 고객 사이트에서 <b>결제된 예약은 자동으로</b> 정산이 만들어집니다.</>,
          <><b>지급 항목 고치기</b> — 정산번호를 누르면 상세가 열립니다. 탭(정산 · 판매·입금 · 항공비 · 호텔비 · 골프비 · 차량·이동비 · 식비 · 보험료 · 기타경비 · 기타수익)으로 나눠 보고, 거래처·단가·인원·환율을 실제 금액으로 고칩니다. 원화합계는 단가 × 수량 × 환율이고, 실제 송금액이 다르면 원화합계 칸에 직접 적습니다(주황색). 여행상품이 바뀌었으면 <b>원가 가져오기</b>로 다시 불러옵니다 — 직접 넣은 줄과 지급 상태는 남습니다. 지출결의서에 올린 줄(자물쇠와 결의번호가 보입니다)은 지급 상태를 여기서 바꾸거나 지울 수 없고, 그 줄이 있는 정산도 지울 수 없습니다. 지급완료가 되기 전에는 그 줄의 금액·거래처도 고칠 수 없습니다(결의서에 적힌 금액과 달라지기 때문입니다 — 비고·직후불은 고칩니다). 고치거나 지우려면 먼저 결의서를 작성 단계로 되돌려 지우세요.</>,
          <><b>입금 넣기</b> — <b>판매 · 입금</b> 탭에서 계약금·잔금을 받은 날짜와 금액으로 한 줄씩 넣습니다. 판매금액에서 입금 합계를 뺀 값이 미수금입니다.</>,
          <><b>지급 처리</b> — 줄마다 지급상태(미지급 → 지급요청 → 지급완료)와 날짜를 넣습니다. 여러 예약의 줄을 한꺼번에 처리하려면 <Go href="/mng/settlements/payables">지급 내역</Go>에서 거래처를 누르고 줄을 골라 <b>지급요청</b>·<b>지급완료</b>를 누릅니다. 지급완료로 바꾸거나 지급완료를 되돌리는 일은 관리자가 합니다(담당자는 지급요청까지). 지급완료된 줄의 금액·거래처를 고치거나 그 줄을 지우는 일, 그 줄이 있는 정산을 지우는 일, 그 줄이 빠지거나 금액이 바뀌게 되는 원가 가져오기도 관리자가 합니다(담당자는 지급완료된 줄의 비고·직후불만 고칩니다).</>,
          <><b>정산확정 → 정산마감</b> — 금액이 맞으면 <b>정산확정</b>을 누릅니다. 확정 뒤에는 금액·거래처를 고칠 수 없고 입금과 지급 처리만 됩니다. 입금과 지급이 끝나면 <b>정산마감</b>으로 잠급니다. 잘못 눌렀으면 확정취소·마감취소로 되돌립니다.</>,
        ]} />
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>수익</b> = 판매금액 + 기타수익 − 총경비. 수익률은 수익 ÷ 판매금액입니다.</li>
          <li><b>직/후불</b> — 직불(현지에서 바로 냄) · 후불(다녀온 뒤 정산) · 선급(미리 보냄)을 줄마다 적어 둡니다.</li>
          <li><Go href="/mng/settlements/report">수익 현황</Go>은 출발 월·지역·상품별 수지입니다. 확정된 숫자만 보려면 범위에서 ‘확정 이상’이나 ‘마감만’을 고릅니다.</li>
          <li><Go href="/mng/settlements/receipts">입금 현황</Go>은 입금일(또는 출발일) 기간의 입금 내역을, <Go href="/mng/settlements/receivables">미수 현황</Go>은 출발일별 미수·완납·과납을 담당자·지역·출발 월로 묶어 봅니다(판매금액을 아직 적지 않은 정산은 완납으로 세지 않고 ‘판매금액 없음’으로 따로 봅니다). <Go href="/mng/settlements/refunds">환불 현황</Go>은 취소된 예약의 환불 요청·완료를 보고, 설정 › 취소/환불 설정의 <b>취소 수수료 표</b>로 계산한 취소 수수료와 환불 예정액을 함께 보여 줍니다. 금액을 확인한 뒤 ‘이 금액으로 확정’을 누르면 예약의 환불 금액 칸에 적히고, 환불 상태와 환불일은 예약 상세에서 바꿉니다. 취소일을 모르는 예약은 계산하지 않으니 예약 상세에 취소일을 적어 주세요.</li>
          <li><Go href="/mng/settlements/statement">수지계산서</Go>는 정산 한 건을 한 줄로 놓고 항공·호텔·골프·차량·식비·보험·기타 경비를 칸으로 펼친 표입니다.</li>
          <li><b>엑셀</b> — 정산 상세의 <b>정산서</b>는 한 건을, 정산 현황의 <b>엑셀 내려받기</b>는 정산 현황 · 지급 내역 · 월별 수익 세 시트를 받습니다.</li>
          <li>항공 운임이 아직 없는 날짜는 항공비가 0원으로 들어오고 비고에 표시됩니다. 발권한 금액을 넣어 주세요.</li>
        </ul>
      </Section>

      <Section id="accounting" icon="ri-bank-line" title="회계">
        <p><b>회계</b>는 거래처에 <b>보낼 돈</b>(지출결의서)과 통장에 <b>들어온 돈</b>(은행 입금)을 다룹니다. 둘 다 정산과 이어져 있어, 여기서 처리하면 정산의 지급 상태와 입금 내역이 함께 바뀝니다.</p>
        <Steps items={[
          <><b>결의서 만들기</b> — <Go href="/mng/settlements/payables">지급 내역</Go>에서 보낼 줄을 고르고 <b>결의서 만들기</b>를 누르면 거래처·화폐별로 한 장씩 만들어지고 그 줄은 ‘지급요청’이 됩니다. 임차료처럼 행사와 무관한 지출은 <Go href="/mng/expenses">지출결의서</Go>에서 <b>결의서 작성</b>으로 직접 적습니다.</>,
          <><b>결재 → 지급</b> — 결의서를 골라 <b>결재상신 → 결재완료 → 지급처리</b> 순서로 넘깁니다. 지급처리하면 묶인 정산 줄도 그 날짜로 ‘지급완료’가 됩니다. 잘못 넘겼으면 <b>지급취소 → 결재취소 → 반려</b> 순서로 한 단계씩 되돌립니다(지급취소·결재취소는 관리자). 작성 단계까지 되돌린 결의서는 지울 수 있고, 지우면 묶인 줄은 ‘미지급’으로 돌아갑니다.</>,
          <><b>입금 적기</b> — <Go href="/mng/deposits">은행 입금</Go>에서 통장에 들어온 돈을 한 건씩 적거나, 인터넷뱅킹 화면·엑셀에서 여러 줄을 복사해 <b>여러 건 붙여넣기</b>로 올립니다. 입금일 · 입금자 · 금액이 같은 입금이 이미 있으면 <b>중복</b>이라고 알려 줍니다 — 한 건 등록은 ‘그래도 등록할까요?’를 묻고, 붙여넣기는 그 줄을 빼 두니 따로 들어온 돈이 맞으면 ‘포함’을 고릅니다. 잘못 적은 입금은 줄의 <b>수정</b>으로 고칩니다(정산과 연결된 입금은 입금자 · 은행 · 메모만).</>,
          <><b>정산 연결</b> — 입금 줄의 <b>정산 연결</b>을 누르면 미수가 있는 정산이 나옵니다(입금자와 예약자 이름이 같으면 맨 위). 금액을 적고 연결하면 그 정산의 입금 내역에 한 줄이 생깁니다. 한 입금을 여러 정산에 나눌 수 있습니다.</>,
        ]} />
        <ul className="list-disc space-y-1.5 pl-5">
          <li>결의서의 금액·거래처는 <b>작성</b> 단계에서만 고칩니다. 정산 줄로 만든 결의서는 금액이 정산에서 정해지므로, 금액을 고치려면 결의서를 지우고 정산에서 고친 뒤 다시 만듭니다(결의서가 있는 동안에는 정산에서 그 줄의 금액·거래처를 고칠 수 없습니다).</li>
          <li>마감된 정산에는 입금을 넣거나 뺄 수 없고, 그 줄은 지급 처리에서도 건너뜁니다. 먼저 마감을 취소하세요.</li>
          <li>결의서의 <b>사용계정</b>은 <Go href="/mng/cms/settings/accounting">설정 › 회계 설정</Go>의 계정과목 목록에서 고릅니다. 회사가 쓰는 계정과목 표를 한 줄에 하나씩 넣어 두세요(비워 두면 기본 목록).</li>
          <li><Go href="/mng/partners/ledger">거래처별 지급 현황</Go>에서 거래처마다 줄 돈·준 돈을 보고 <b>지급 명세서</b>(엑셀)를 받습니다. <b>거래처 전달용</b>은 거래처에 보내 거래처 청구서와 맞춰 보는 명세서라 환율 · 원화 환산 · 비고 같은 내부 정보가 빠지고, <b>내부 확인용</b>은 송금 전에 우리 쪽에서 맞춰 보는 명세서입니다.</li>
        </ul>
        <Tip>이자·환급처럼 예약과 무관한 입금은 <b>기타 입금</b>으로 표시해 두면 ‘연결할 입금’에서 빠집니다.</Tip>
      </Section>

      <Section id="customers" icon="ri-user-3-line" title="고객 분석">
        <p><Go href="/mng/customers/analysis">고객 분석</Go>은 예약과 정산을 고객별로 묶어 <b>여행 횟수별 · 지역 상품별 · 연령대별</b> 고객 수와 판매금액을 보고, 고객별 <b>여행 기록</b>을 찾는 화면입니다.</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>같은 고객은 <b>연락처</b>로 구분합니다. 연락처가 없는 예약자는 이름으로 묶습니다.</li>
          <li>취소한 예약은 여행 횟수와 금액에서 빼고 취소 횟수로만 셉니다.</li>
          <li>연령대·성별은 <Go href="/mng/cms/customers">고객 목록</Go>에 생년월일·성별을 적은 고객만 나뉘고, 나머지는 ‘미입력’으로 모입니다.</li>
          <li>예약을 <b>예약확정</b>으로 저장하면 그 예약자가 고객 목록에 자동으로 들어갑니다(연락처가 있는 예약만). 같은 연락처의 고객이 이미 있으면 예약 수·누적 결제·최근 예약만 맞춥니다.</li>
          <li><b>예약에서 고객 불러오기</b>를 누르면 지난 예약까지 모든 예약자를 고객 목록에 넣고 예약 수·누적 결제·최근 예약을 맞춥니다. 이미 있는 고객의 이름·등급·메모는 바꾸지 않습니다.</li>
          <li><b>플러그 문의 고객 가져오기</b>는 플러그로 들어온 문의 고객을 고객 목록에 넣습니다. ‘미리 보기’로 건수를 본 뒤 ‘가져오기’를 누르세요. 같은 사람은 연락처로 묶어 한 줄로 넣고(상태 ‘리드’ · 수신 동의는 미동의), 이미 있는 고객은 이름 · 등급 · 메모를 그대로 두고 문의 수 · 최근 문의만 맞춥니다. <b>보유 기간이 지난 문의는 빼고 가져옵니다</b> — 플러그 문의폼의 동의 문구에 적힌 기간을 <Go href="/mng/cms/settings/general">설정 › 기본 설정</Go>의 ‘플러그 문의 보유 기간(개월)’에 먼저 적으세요(적기 전에는 가져오기가 잠겨 있고 미리 보기만 됩니다). 이미 넣은 고객은 저절로 지워지지 않으니, 미리 보기가 ‘보유 기간을 지난 고객 N명’을 알려 주면 고객 목록에서 확인해 직접 지웁니다. 가져오기는 한 번만 하고 새 문의는 자체 문의폼으로 받습니다 — 링크를 바꾸기 전에 플러그로 들어온 문의가 남아 있을 때만 다시 누르세요. 열쇠(환경 변수)가 없으면 닫혀 있습니다.</li>
          <li><b>회원 목록</b> — 고객 사이트에 <b>카카오 로그인</b>으로 가입한 회원이 <Go href="/mng/cms/members">고객 › 회원 목록</Go>에 쌓입니다. 회원은 고객이 직접 가입해야 생기고(여기서 새로 등록하지 않습니다), 이름 · 휴대폰 번호는 회원이 직접 적은 값입니다. 연회비 입금을 확인한 회원은 <b>등급을 VIP</b> 로 바꾸세요 — 회원의 마이페이지에 VIP 회원으로 보입니다. 회원 한 명의 화면에 있는 <b>VIP 가입 신청</b> 칸은 그 회원의 휴대폰 번호와 같은 번호로 접수된 신청을 찾아 보여 줍니다(가입 신청일시에 ‘사전신청만’으로 뜨면 아직 가입 신청은 하지 않은 분입니다). 번호는 회원이 직접 적은 값이라 ‘회원 이름과 다름’으로 뜨면 통화로 확인하세요. 이 칸은 알려 주기만 하고 등급은 저절로 바뀌지 않으며, 신청의 상태(‘가입완료’)는 ‘신청 열기’로 가서 직접 바꿉니다. 반대로 VIP 가입 신청 한 건의 화면에는 <b>가입한 회원</b> 칸이 있어 그 번호로 가입한 회원과 등급을 보여 줍니다(‘회원 열기’로 넘어가 등급을 바꿉니다). 상태를 ‘이용 정지’로 바꾸면 그 회원은 로그인되지 않습니다. 회원은 <b>마이페이지</b>에서 자기 예약 · 문의를 봅니다: 로그인한 채 접수한 예약 · 문의가 저절로 담기고, 휴대폰 번호가 같다고 이어지지는 않습니다. 전화 · 상담으로 진행해 만든 예약은 회원이 예약번호로 직접 가져오거나, 회원 한 명의 화면 아래 <b>마이페이지에 담긴 예약 · 문의</b> 칸에서 예약번호로 담아 주세요 — 담는 순간부터 그 회원이 예약 내용을 보므로 본인(또는 일행)인지 확인한 뒤에 담습니다. 문의 내역에는 고객이 접수할 때 적은 내용과 진행 상태만 보이고, 문의관리에서 고친 상품내용 · 비고는 보이지 않습니다. 회원 로그인은 <Go href="/mng/cms/settings/sgl">설정 › 고객 사이트 › 회원 로그인</Go>을 켜야 고객에게 열리고, 고객 목록과는 따로 관리됩니다.</li>
        </ul>
      </Section>

      <Section id="base" icon="ri-database-2-line" title="인사 · 부가정보">
        <p><b>인사</b>(직원 · 부서)와 <b>부가정보</b>(거래처 · 사내 공지 · 안내 문구)는 다른 화면이 읽어 쓰는 자료입니다. 한 번 적어 두면 정산·결의서·대시보드에서 따라옵니다.</p>
        <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
          <table className="admin-table">
            <thead><tr><th>메뉴</th><th>쓰이는 곳</th></tr></thead>
            <tbody>
              <tr><td className="whitespace-nowrap"><Go href="/mng/cms/partners">거래처</Go></td><td>정산의 지출거래처 자동완성, 지출결의서의 지급 계좌, 거래처별 지급 현황의 연락처·결제 조건. <b>거래처명을 정산에 적은 이름과 같게</b> 적어야 이어집니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/cms/departments">부서</Go> · <Go href="/mng/cms/staff">직원</Go></td><td>정산 담당자 자동완성. 직원 이름을 정산의 담당자와 같게 적으면 담당자별 수익 현황과 맞습니다. 주민등록번호·집 주소·급여는 적지 않습니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/cms/staff-notices">사내 공지</Go></td><td>‘게시’ 상태인 공지가 대시보드 첫 화면에 나옵니다. 고객에게 보이는 공지(사이트관리 › 공지사항)와는 별개입니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/cms/message-templates">안내 문구 템플릿</Go></td><td>예약·입금·출발 안내처럼 자주 보내는 문구를 모아 두고 복사해 씁니다. 이 화면에서 문자를 보내지는 않습니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/cms/carriers">교통편</Go></td><td>항공사·열차·버스·선박 같은 운송편과 그 코드입니다. 항공사 코드를 여행상품의 항공사 코드(예: 7C)와 같게 적으면 유류할증료 화면에 이름으로 나옵니다. 처음부터 들어 있는 항공사는 지울 수 없으니 쓰지 않으면 ‘미사용’으로 바꿉니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/cms/fuel-surcharges">유류할증료</Go></td><td>항공사가 알려 준 유류할증료와 택스를 노선 · 적용 기간별로 적어 둡니다(1인 기준, 편도로 적으면 두 배로 왕복 합계를 냅니다). 기준일을 바꿔 그날 적용되는 금액을 보고, 아래 <b>여행상품의 유택과 맞춰 보기</b>에서 금액이 다른 달을 찾습니다. 그 줄의 <b>여행상품에 반영</b>을 누르면 그 달 유택이 기준 금액으로 바뀌고(여러 달은 ‘모두 반영’), 그룹 원가와 판매가도 함께 바뀝니다. 누르지 않은 달은 그대로이고, 되돌리려면 여행상품 설정의 월별 유택에서 직접 고칩니다. 여행상품에 그 달 유택 칸이 없거나 ‘운항없음’처럼 적혀 있으면 바꾸지 않습니다.</td></tr>
              <tr><td className="whitespace-nowrap"><Go href="/mng/logs/logins">로그인 이력</Go></td><td>누가 언제 어디서 로그인했는지, 실패한 시도는 무엇인지 봅니다. 설정 › 기본 설정의 ‘로그인 이력 보관 일수’(기본 365일) 동안 보관하고 그보다 오래된 기록은 지웁니다.</td></tr>
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="faq" icon="ri-question-line" title="자주 묻는 질문">
        <dl className="space-y-3">
          {([
            ["표의 주황색 셀은 무엇인가요?", "자동 계산 대신 사람이 직접 넣은 값입니다. 셀을 비우고 다른 곳을 누르면 자동 계산으로 돌아갑니다."],
            ["노란색 날짜는 무엇인가요?", "강조 표시입니다. 항공 포함 여행상품에서는 스팟특가, 현지착 여행상품에서는 연휴·성수기 표시로 씁니다. 플래그 칸의 버튼으로 켜고 끕니다."],
            ["원가표를 고쳤는데 어떤 날짜는 안 바뀝니다.", "그 날짜에 직접 넣은 값(주황색)이 있으면 원가표보다 그 값이 우선합니다. 셀을 비우면 새 단가로 계산됩니다."],
            ["골프장에 셀프와 캐디 요금이 둘 다 있습니다.", "원가표 화면에서 골프장 요금 줄마다 스타일을 적어 두고, 여행상품 설정의 골프 라운드에서 스타일을 고르면 해당 요금이 적용됩니다."],
            ["환율이 바뀌었습니다.", "여행상품마다 환율을 따로 가집니다. 여행상품 설정에서 환율을 고치면 그 여행상품 전체가 다시 계산됩니다. 원가표 화면의 기본 환율은 새로 만드는 여행상품에만 쓰입니다."],
            ["출발이 없는 날짜를 빼고 싶습니다.", "그 날짜의 플래그 칸에서 숨김을 누릅니다. 엑셀에도 나오지 않습니다. 표 위의 “숨긴 날짜 표시”에서 되돌릴 수 있습니다."],
            ["여행상품을 지우고 싶습니다.", "화면에는 아직 삭제 버튼이 없습니다. 필요하면 관리자에게 요청하세요. 당장 안 쓰는 여행상품은 상품군을 따로 만들어 옮겨 두면 됩니다."],
          ] as const).map(([q, a]) => (
            <div key={q}><dt className="font-bold text-[var(--admin-text-strong)]"><i className="ri-question-fill mr-1.5 text-[var(--admin-primary)]" />{q}</dt><dd className="mt-0.5 pl-6 text-[var(--admin-text-muted)]">{a}</dd></div>
          ))}
        </dl>
      </Section>
    </>
  );
}
