import type { Permission } from "@/lib/auth/roles";

/**
 * 기능소개서(`/features`)에 싣는 기능 목록. 화면·기능을 더하거나 없애면 여기도 함께 고친다(README 의 설명과 같은 내용이어야 한다).
 * 아직 없는 기능은 `FEATURE_MODULES` 에 적지 않고 `PLANNED` 에 둔다 — 소개서는 지금 되는 것만 말한다.
 */
export type FeatureTag = "excel" | "print" | "auto" | "public";
export const TAG_LABEL: Record<FeatureTag, string> = { excel: "엑셀", print: "인쇄 · PDF", auto: "자동", public: "고객 화면" };

export interface Feature {
  name: string;
  desc: string;
  href?: string;      // 그 기능을 쓰는 화면
  newTab?: boolean;   // 관리자 밖의 화면(고객 사이트 등)은 새 창
  tags?: FeatureTag[];
  perm?: Permission;  // 관리자만 하는 일
  gated?: boolean;    // perm 이 없으면 화면 자체가 열리지 않는다(링크를 잠근다)
}
export interface FeatureModule { id: string; label: string; icon: string; summary: string; features: Feature[] }

export const FEATURES_AS_OF = "2026-12-06";

/** 문의부터 분석까지 일이 흘러가는 순서(각 단계는 모듈로 이어진다) */
export const FLOW: { label: string; module: string }[] = [
  { label: "문의 접수", module: "inquiry" }, { label: "원가표 · 견적", module: "product" }, { label: "예약", module: "booking" }, { label: "수배(라운딩 · 숙박)", module: "booking" },
  { label: "입금", module: "accounting" }, { label: "정산", module: "settlement" }, { label: "결의 · 지급", module: "accounting" }, { label: "실적 · 고객 분석", module: "customer" },
];

export const FEATURE_MODULES: FeatureModule[] = [
  {
    id: "dashboard", label: "대시보드", icon: "ri-dashboard-line", summary: "월별 출발, 예약 인원, 공지, 오늘 챙길 일, 새 문의와 예약을 첫 화면에서 봅니다.",
    features: [
      { name: "머리줄 알림", desc: "어느 화면에서나 맨 위에 새 문의 · 결제를 기다리는 예약 · 결재를 기다리는 지출결의서 건수가 보입니다. 누르면 그 건만 걸러진 목록이 열립니다(결재는 결재할 수 있는 계정에만 보입니다).", href: "/" },
      { name: "오늘의 할 일", desc: "확정 전 문의(상담 · 견적), 결제를 기다리는 예약, 곧 출발하는 예약, 출발이 가까운데 미수가 남은 정산, 환불할 취소 예약, 지급요청, 결재·지급을 기다리는 결의서, 정산과 연결할 은행 입금을 건수로 보여 줍니다. 누르면 그 건수와 같은 목록이 열립니다.", href: "/" },
      { name: "월별 출발 현황", desc: "그 해 1~12월에 출발하는 예약의 판매금액과 인원을 그래프로 봅니다(취소 제외). 달을 누르면 그 달의 예약 현황으로 갑니다.", href: "/" },
      { name: "예약 현황", desc: "오늘 · 이번 달 · 올해에 예약한 인원과 건수, 오늘 출발 · 오늘 귀국 · 여행 중인 예약을 봅니다.", href: "/" },
      { name: "최근 문의 · 최근 예약", desc: "새로 들어온 문의(모든 채널)와 예약(관리자 등록 · 고객 사이트)을 첫 화면에서 봅니다.", href: "/" },
      { name: "상품 · 운임 수집 현황", desc: "등록된 원가표와 항공 운임 수집 요청의 진행 상태를 봅니다.", href: "/" },
      { name: "사내 공지", desc: "부가정보에 올린 ‘게시’ 상태의 사내 공지가 첫 화면에 나옵니다.", href: "/cms/staff-notices" },
    ],
  },
  {
    id: "product", label: "상품 · 원가표", icon: "ri-golf-ball-line", summary: "호텔·골프·차량·항공 원가와 마진을 날짜별로 계산해 원가표와 판매가를 만듭니다.",
    features: [
      { name: "상품 구조", desc: "국가 › 지역 › 상품군 › 원가표를 트리로 봅니다. 상품군은 원가표 엑셀 파일 하나, 원가표는 시트 한 장입니다.", href: "/products" },
      { name: "원가표 자동 계산", desc: "출발일마다 호텔(요일·시즌·일자별 요금), 골프(평일·주말·일본 공휴일), 차량, 기타 원가, 항공 운임을 더해 원가합과 마진별 판매가를 계산합니다.", href: "/products", tags: ["auto"] },
      { name: "항공 포함 · 현지착 두 양식", desc: "항공 포함은 인디비·그룹 두 가지 원가를, 현지착은 항공을 뺀 원가를 계산하고 운임은 참고로만 보여 줍니다.", href: "/products" },
      { name: "셀 수동조정", desc: "표의 어떤 칸이든 직접 값을 넣으면 그 값이 우선하고, 비우면 자동 계산으로 돌아갑니다.", href: "/products" },
      { name: "새 원가표 만들기", desc: "엑셀 없이 화면에서 항공편·숙박·골프·차량을 골라 원가표를 만듭니다.", href: "/products/new" },
      { name: "원가표 엑셀 가져오기", desc: "입력표(채워서 올리는 양식)나 기존에 쓰던 원가표 파일을 올려 상품군·원가표·단가를 한 번에 만듭니다.", href: "/products/new#import", tags: ["excel"] },
      { name: "원가표 엑셀 내려받기", desc: "원가표 한 장, 상품군 묶음, 전체를 기존 원가표와 같은 열 배치·수식의 엑셀로 받습니다.", href: "/products", tags: ["excel"] },
      { name: "단가 관리", desc: "지역별 호텔 1박 단가, 골프장 그린피, 차량비와 환율·마진·일본 공휴일을 고칩니다. 단가를 고치면 그 단가를 쓰는 원가표가 모두 다시 계산됩니다.", href: "/masters" },
    ],
  },
  {
    id: "fare", label: "항공 운임 · 차량 요금", icon: "ri-plane-line", summary: "원가표에 들어가는 항공 운임과 공항 송영 요금을 수집하고 관리합니다.",
    features: [
      { name: "항공 운임 조회 · 직접 입력", desc: "편명·날짜별 운임을 보고 직접 넣습니다. 운항없음·마감·미정도 함께 표시합니다.", href: "/fares" },
      { name: "항공 운임 수집", desc: "에어서울·제주항공·진에어 홈페이지의 운임을 수집 프로그램이 모아 서버에 올립니다. 수집 프로그램은 사무실 PC 에서 실행합니다.", href: "/fares", tags: ["auto"] },
      { name: "수집 요청", desc: "운임이 비어 있는 구간을 원가표에서 골라 수집을 요청하고 진행 상태를 봅니다.", href: "/fares" },
      { name: "차량 요금표(MK택시)", desc: "MK택시 공항 송영 정액 요금표를 도시별로 수집해 봅니다.", href: "/vehicles", tags: ["auto"] },
    ],
  },
  {
    id: "inquiry", label: "문의관리", icon: "ri-customer-service-2-line", summary: "인스타·카카오 채널·직판·홈페이지로 들어온 문의와 상담 경과를 한곳에서 봅니다.",
    features: [
      { name: "문의 목록 · 단계", desc: "최근 접수순으로 보고, 단계(신규 · 상담 완료(견적 중 · 보류) · 견적서 송부 · 출발 확정 · 종료)를 목록에서 바로 바꿉니다. 출발 확정된 문의는 출발일이 되면 ‘여행 중’, 다녀오면 ‘종료’로 저절로 바뀌어 보입니다.", href: "/inquiries", tags: ["auto"] },
      { name: "문의 진행", desc: "문의 한 건을 견적서 → 수배서(현지 컨펌) → 결제 → 확정서 · 일정표 순서로 한 화면에서 진행합니다. 단계마다 남은 일을 알려 주고, 구두로 확인한 건은 이유를 적고 ‘강제로 넘기기’를 합니다. 단계 변경 · 발행 · 수배 체크 · 결제 기록은 그 문의의 이력에 쌓입니다.", href: "/inquiries" },
      { name: "견적서", desc: "원가표를 골라 출발일의 일정과 판매가를 불러오고, 판매요금 줄과 총금액 할인을 화면에서 고쳐 발행 · 재발행합니다.", href: "/inquiries", tags: ["print", "excel"] },
      { name: "수배서(예약서 · 컨펌 요청서)", desc: "현지 수배용 내부 문서입니다. 항공 · 호텔 · 골프장마다 수배 체크(미수배 · 수배 요청 · 수배 확정)를 적습니다. 고객 문서와 색으로 구분됩니다.", href: "/inquiries", tags: ["print", "excel"] },
      { name: "결제 요청", desc: "총 금액 가운데 요청할 금액을 적어 예약금 · 잔금을 나눠 요청하고(합계가 총액을 넘지 못합니다) ‘남은 금액 요청하기’로 잔여 금액을 요청합니다. 카드 결제 링크 주소를 붙여 기록하고 입금 확인을 적습니다.", href: "/inquiries" },
      { name: "확정서 · 일정표", desc: "예약금 입금과 수배 확정이 끝나면 ‘확정서로 변환하기’로 확정서와 일정표를 함께 만듭니다. 일정표는 저장해 둔 일정 양식을 불러와 날짜 · 항공편만 확인합니다.", href: "/inquiries", tags: ["print", "excel"] },
      { name: "현지 케어비 기록", desc: "매출에 넣지 않는 현지 수금 금액을 문의마다 적습니다. 관리자에게만 보이고 문서에는 나가지 않습니다.", href: "/inquiries", perm: "localfee.view" },
      { name: "문의 등록", desc: "출발날짜와 지역을 평소 적던 대로(12월4일, 1월 하순, 인천-가고시마) 적으면 날짜·출발지·목적지를 읽어 냅니다.", href: "/inquiries" },
      { name: "요약", desc: "접수 채널·목적지·출발 달별 문의 수와 출발 확정 수(확정률)를 봅니다. 줄을 누르면 그 조건으로 목록이 좁혀집니다.", href: "/inquiries" },
      { name: "달력", desc: "문의일이나 출발일 기준으로 날짜별 문의 수와 출발 확정 수를 달력에서 봅니다.", href: "/inquiries" },
      { name: "엑셀 가져오기 · 내려받기", desc: "쓰던 ‘문의관리현황 목록’ 엑셀을 그대로 올리고 같은 열 배치로 받습니다. 같은 파일을 다시 올려도 두 번 들어가지 않습니다.", href: "/inquiries", tags: ["excel"] },
      { name: "자체 문의폼", desc: "고객이 직접 적는 문의폼(/sgl-inquiry)입니다. 접수되면 문의관리에 ‘문의폼’ 표시로 바로 들어오고, 인스타그램 · 카카오 채널용 주소를 따로 써서 어디서 들어온 문의인지 구분합니다. 설정에서 공개를 켜야 고객에게 열립니다.", href: "/sgl-inquiry", newTab: true, tags: ["public", "auto"] },
      { name: "홈페이지 상담 자동 접수", desc: "고객 사이트의 상담 폼과 외부 자동화(API)로 들어온 문의가 같은 목록에 들어옵니다.", href: "/inquiries", tags: ["auto"] },
    ],
  },
  {
    id: "booking", label: "예약", icon: "ri-calendar-check-line", summary: "예약을 등록하고, 기간별 현황과 골프장·호텔 수배, 고객에게 보낼 문서를 다룹니다.",
    features: [
      { name: "예약 목록 · 등록", desc: "예약을 한 건씩 등록하고 예약 상태·결제 상태를 고칩니다. 고객 사이트에서 들어온 예약도 여기에 쌓입니다.", href: "/cms/bookings" },
      { name: "예약 캘린더", desc: "날짜별 예약을 달력에서 보고, 예약을 누르면 상세로 갑니다.", href: "/cms/bookings/calendar" },
      { name: "예약 현황", desc: "출발일이나 예약일 기간으로 예약을 모아 인원·판매금액·입금·미수 합계를 봅니다.", href: "/bookings/status" },
      { name: "예약 한 건 상세 탭", desc: "예약 현황에서 줄을 누르면 표 아래에 그 예약의 판매요금 · 예약 일행 · 입금/환불 · 지급 항목 · 라운딩/숙박 · 변경 이력이 탭으로 열립니다. 화면을 옮기지 않고 한 건의 돈과 일정을 함께 봅니다.", href: "/bookings/status" },
      { name: "라운딩 · 숙박 현황", desc: "원가표의 일정으로 날짜별 골프장 라운딩과 호텔 숙박을 뽑고, 티오프 시간과 메모를 적어 둡니다. 줄마다 수배 상태(미수배 · 수배 요청 · 수배 확정)를 고르면 바로 저장되고, 상태별 건수를 보고 걸러 봅니다.", href: "/bookings/rounds", tags: ["auto"] },
      { name: "실적 현황", desc: "예약일·출발일·취소일 기준으로 월별·지역별·접수 경로별·상품별 건수와 금액을 봅니다.", href: "/bookings/performance" },
      { name: "예약 확정서 · 여행 일정표", desc: "예약 한 건을 고객에게 보낼 문서로 열어 인쇄하거나 PDF 로 저장합니다. 원가·마진·거래처 지급 금액은 싣지 않습니다. 예약번호나 정산번호로 엽니다.", href: "/bookings/status", tags: ["print"] },
    ],
  },
  {
    id: "settlement", label: "정산", icon: "ri-calculator-line", summary: "예약 한 건마다 받은 돈과 거래처에 줄 돈을 맞춰 수익을 봅니다.",
    features: [
      { name: "정산 현황 · 등록", desc: "예약 한 건이 정산 한 건입니다. 조건으로 찾고, 원가표·출발일·인원을 넣어 정산을 등록합니다. 건별 총경비와 수익은 관리자에게만 보입니다.", href: "/settlements" },
      { name: "원가 가져오기", desc: "그 출발일의 원가를 원가표에서 가져와 호텔별·라운드별·차량·식비·항공 지급 항목으로 채웁니다. 다시 가져와도 같은 줄의 지급 상태와 결의서 묶음은 그대로입니다. 결의서에 올린 줄의 금액이 바뀌게 되면 가져오지 않습니다. 지급완료된 줄이 빠지거나 그 줄의 금액이 바뀌게 되는 가져오기는 관리자가 합니다.", href: "/settlements", tags: ["auto"] },
      { name: "지급 항목 · 입금 내역", desc: "거래처·단가·인원·환율을 실제 금액으로 고치고, 계약금·잔금을 받은 대로 적습니다. 지출거래처는 등록된 거래처에서 고르고, 없는 거래처는 그 자리에서 등록합니다. 미수금이 바로 계산되고, 총경비·수익·수익률은 관리자에게 보입니다.", href: "/settlements" },
      { name: "정산확정 · 정산마감", desc: "확정하면 금액·거래처가 잠기고, 마감하면 전부 잠깁니다. 확정·마감과 그 취소는 관리자가 합니다.", href: "/settlements", perm: "settlement.stage" },
      { name: "지급 내역", desc: "여러 예약의 지급 항목을 거래처별로 모아 지급요청·지급완료를 한꺼번에 처리합니다. 지급완료로 바꾸거나 되돌리는 일, 지급완료된 줄의 금액·거래처를 고치거나 그 줄과 그 줄이 있는 정산을 지우는 일은 관리자가 합니다. 지출결의서에 올린 줄은 잠기고 결의서의 지급처리를 따라갑니다. 그 줄과 정산은 결의서를 지우기 전에는 지울 수 없고, 지급완료가 되기 전에는 그 줄의 금액·거래처도 고칠 수 없습니다.", href: "/settlements/payables" },
      { name: "입금 · 미수 · 환불 현황", desc: "기간별 입금 내역, 미수·완납·과납(담당자·지역·출발 월로 묶기), 취소 예약의 환불 요청·완료를 봅니다. 판매금액이 없는 정산은 완납으로 세지 않고 ‘판매금액 없음’으로 따로 봅니다.", href: "/settlements/receipts" },
      { name: "환불액 계산 · 확정", desc: "취소 수수료 표로 취소 예약의 취소 수수료와 환불 예정액을 계산해 근거와 함께 보여 주고, ‘이 금액으로 확정’을 누르면 그 금액을 환불액으로 적습니다. 취소일·출발일·판매금액을 모르면 계산하지 않고 이유를 보여 줍니다.", href: "/settlements/refunds" },
      { name: "수지계산서", desc: "정산 한 건을 한 줄로 놓고 항공·호텔·골프·차량·식비·보험·기타 경비를 칸으로 펼쳐 봅니다.", href: "/settlements/statement", perm: "profit.view", gated: true },
      { name: "수익 현황", desc: "출발 월·지역·상품별 판매·경비·수익과 수익률을 봅니다.", href: "/settlements/report", perm: "profit.view", gated: true },
      { name: "정산서 · 정산 현황 엑셀", desc: "한 건의 정산서와 정산 현황·지급 내역 엑셀을 받습니다(총경비·수익 칸과 월별 수익 시트는 관리자만).", href: "/settlements", tags: ["excel"] },
      { name: "결제된 예약 자동 연동", desc: "고객 사이트에서 결제가 끝난 예약은 정산이 자동으로 만들어지고 결제 금액이 입금 내역에 들어갑니다.", href: "/settlements", tags: ["auto"] },
    ],
  },
  {
    id: "accounting", label: "회계", icon: "ri-bank-line", summary: "거래처에 보낼 돈(결의 → 결재 → 지급)과 통장에 들어온 돈을 정산과 이어서 처리합니다.",
    features: [
      { name: "지출결의서", desc: "작성 → 결재상신 → 결재완료 → 지급완료 순서로 넘깁니다. 금액·거래처는 작성 단계에서만 고칩니다. 사용계정은 설정 › 회계 설정에 적은 회사 계정과목 목록에서 고릅니다.", href: "/expenses" },
      { name: "결재완료 · 지급처리", desc: "결재완료·결재취소와 지급처리·지급취소는 관리자가 합니다. 본인이 결재상신한 결의서는 관리자라도 결재완료할 수 없습니다. 지급처리하면 묶인 정산 줄도 그 날짜로 지급완료가 됩니다. 잘못 넘겼으면 지급취소 → 결재취소 → 반려 순서로 되돌립니다. 마감된 정산에 묶인 결의서는 정산 마감을 취소한 뒤에 처리합니다.", href: "/expenses", perm: "voucher.approve" },
      { name: "지급 내역에서 결의서 만들기", desc: "보낼 정산 줄을 고르면 거래처·화폐별로 결의서가 한 장씩 만들어지고, 거래처에 적어 둔 지급 계좌가 따라옵니다.", href: "/settlements/payables", tags: ["auto"] },
      { name: "은행 입금", desc: "통장에 들어온 돈을 한 건씩 적거나, 인터넷뱅킹 화면·엑셀에서 여러 줄을 복사해 한 번에 올립니다. 입금일·입금자·금액이 같은 입금이 있으면 경고하고 등록 여부를 고릅니다(붙여넣기는 중복 줄을 기본으로 빼고 줄마다 포함을 고릅니다). 등록한 입금은 고칠 수 있습니다.", href: "/deposits" },
      { name: "입금 · 정산 연결", desc: "입금을 미수가 있는 정산에 연결하면 그 정산의 입금 내역에 들어갑니다. 한 입금을 여러 정산에 나눌 수 있습니다.", href: "/deposits" },
      { name: "거래처별 지급 현황 · 지급 명세서", desc: "거래처마다 줄 돈·준 돈을 보고 지급 명세서를 거래처 전달용과 내부 확인용 두 가지 엑셀로 받습니다. 전달용은 거래처 청구서와 맞춰 보도록 그 줄의 화폐 금액만 싣고 환율·원화 환산·내부 메모는 뺍니다.", href: "/partners/ledger", tags: ["excel"] },
    ],
  },
  {
    id: "customer", label: "고객", icon: "ri-user-3-line", summary: "고객 목록을 관리하고 예약·정산을 고객별로 묶어 분석합니다.",
    features: [
      { name: "고객 목록 · 등록", desc: "고객의 연락처·등급·수신 동의·선호 목적지·운영 메모를 관리합니다.", href: "/cms/customers" },
      { name: "예약 확정 시 고객 자동 등록", desc: "예약을 예약확정으로 저장하면 예약자가 고객 목록에 자동으로 들어가고 예약 수·최근 예약이 맞춰집니다(연락처 기준, 손으로 고친 이름·등급·메모는 그대로).", href: "/cms/customers", tags: ["auto"] },
      { name: "예약에서 고객 불러오기", desc: "버튼 한 번으로 모든 예약자를 고객 목록에 넣고 예약 수·누적 결제·최근 예약을 맞춥니다.", href: "/customers/analysis", tags: ["auto"] },
      { name: "고객 분석", desc: "여행 횟수별·지역 상품별·연령대별 고객 수와 판매금액, 고객별 여행 기록을 봅니다.", href: "/customers/analysis" },
    ],
  },
  {
    id: "sgl", label: "고객 사이트(SGL)", icon: "ri-global-line", summary: "관리자에서 만든 상품과 판매가를 고객이 보고 상담·예약·결제하는 공개 사이트입니다.",
    features: [
      { name: "상품 목록 · 검색", desc: "공개한 상품군이 출발일별 판매가와 함께 나옵니다. 원가·마진·운임 내역은 고객에게 내려가지 않습니다.", href: "/sgl", newTab: true, tags: ["public"] },
      { name: "상품 상세 · 가격 달력", desc: "일정과 인원을 고르고 날짜별 판매가를 달력에서 봅니다.", href: "/sgl", newTab: true, tags: ["public"] },
      { name: "온라인 예약", desc: "예약할 때 서버가 그 날짜의 판매가를 다시 계산합니다. 예약은 예약 목록에 쌓입니다.", href: "/sgl", newTab: true, tags: ["public"] },
      { name: "예약 조회 · 결제", desc: "예약번호와 휴대폰 번호로 예약을 찾고, 무통장입금·현장 결제를 신청합니다. 입금은 관리자가 확인해 결제완료로 바꿉니다.", href: "/sgl/lookup", newTab: true, tags: ["public"] },
      { name: "상담 신청", desc: "상담 폼으로 들어온 문의는 문의관리에 자동으로 들어옵니다.", href: "/sgl/consult", newTab: true, tags: ["public"] },
      { name: "공개 스위치 · 노출 설정", desc: "설정에서 사이트 공개를 켜고, 상품군마다 공개 여부·고객용 이름·사진·소개를 정합니다. 공개 전에는 로그인한 관리자만 미리 봅니다.", href: "/cms/settings/sgl" },
    ],
  },
  {
    id: "event", label: "이벤트 · VIP", icon: "ri-megaphone-line", summary: "이벤트와 SGL VIP 사전신청·혜택 공개를 관리합니다.",
    features: [
      { name: "이벤트 관리", desc: "이벤트를 등록하고 목록으로 관리합니다.", href: "/cms/events" },
      { name: "VIP 사전신청 랜딩", desc: "광고에서 들어온 고객이 로그인 없이 사전신청하는 공개 페이지입니다. 유입 경로(광고 링크)가 신청과 함께 남습니다.", href: "/sgl-vip", newTab: true, tags: ["public"] },
      { name: "VIP 사전신청 접수", desc: "신청 내역을 보고 엑셀로 받습니다. 휴대폰 번호당 한 건만 접수됩니다.", href: "/cms/vip-applications", tags: ["excel"] },
      { name: "VIP 혜택 공개", desc: "혜택을 미리 등록해 두면 공개 일시가 지난 것만 랜딩에 나옵니다.", href: "/cms/vip-benefits", tags: ["auto"] },
    ],
  },
  {
    id: "site", label: "사이트 상품 · 콘텐츠", icon: "ri-store-2-line", summary: "웹사이트에 올리는 상품·분류와 공지·FAQ·배너를 관리합니다.",
    features: [
      { name: "사이트 상품", desc: "골프장·패키지 상품을 등록하고 관리합니다.", href: "/cms/products" },
      { name: "호텔 · 분류", desc: "호텔과 국가·지역·테마·배지 분류를 관리합니다.", href: "/cms/hotels" },
      { name: "공지사항 · FAQ · 배너", desc: "고객에게 보이는 공지·자주 묻는 질문·배너를 관리합니다. FAQ 는 고객 사이트에 나옵니다.", href: "/cms/notices" },
    ],
  },
  {
    id: "base", label: "인사 · 부가정보", icon: "ri-database-2-line", summary: "정산·결의서·대시보드가 읽어 쓰는 기준 자료(직원 · 부서 · 거래처 · 공지 · 안내 문구 · 교통편 · 유류할증료)입니다.",
    features: [
      { name: "거래처", desc: "호텔·골프장·랜드사·차량·항공 등 돈을 주고받는 곳과 지급 계좌·결제 조건을 적어 둡니다. 정산의 지출거래처, 결의서의 지급 계좌로 이어집니다.", href: "/cms/partners" },
      { name: "부서 · 직원", desc: "정산 담당자로 고를 직원과 부서를 적어 둡니다. 주민등록번호·집 주소·급여는 받지 않습니다.", href: "/cms/staff" },
      { name: "거래처 · 부서 · 직원 등록 · 수정", desc: "거래처·부서·직원은 누구나 봅니다. 거래처 등록은 담당자도 하고(같은 이름은 다시 등록되지 않습니다), 거래처 수정·삭제와 부서·직원 등록·수정·삭제는 관리자가 합니다.", href: "/cms/partners", perm: "masters.write" },
      { name: "사내 공지", desc: "직원에게 알릴 공지를 올리면 대시보드 첫 화면에 나옵니다.", href: "/cms/staff-notices" },
      { name: "안내 문구 템플릿", desc: "예약·입금·출발 안내처럼 자주 보내는 문구를 모아 두고 복사해 씁니다.", href: "/cms/message-templates" },
      { name: "교통편", desc: "항공사·열차·버스·선박 같은 운송편을 코드와 함께 적어 둡니다. 원가표가 쓰는 항공사는 처음부터 들어 있습니다.", href: "/cms/carriers", tags: ["excel"] },
      { name: "유류할증료", desc: "항공사 · 노선 · 적용 기간별 유류할증료와 택스를 적어 두고, 기준일에 적용되는 금액과 앞으로 바뀔 금액을 노선별로 봅니다.", href: "/cms/fuel-surcharges", tags: ["excel"] },
      { name: "원가표 유택 맞춰 보기 · 반영", desc: "항공 포함 원가표의 월별 유택을 유류할증료 기준 자료의 왕복 합계와 견줘, 금액이 다른 달과 아직 미정인 달을 찾습니다. ‘원가표에 반영’을 누른 달만 유택이 기준 금액으로 바뀝니다(한 달씩, 또는 한 번에).", href: "/cms/fuel-surcharges" },
    ],
  },
  {
    id: "setting", label: "설정", icon: "ri-settings-3-line", summary: "사이트 운영, 결제, 취소·환불, 고객 사이트 설정을 한곳에서 바꿉니다.",
    features: [
      { name: "기본 설정", desc: "사이트명·운영 연락처·회사 정보와 사이트 상태(운영 · 점검 · 비공개), 예약 안내 문구, 로그인 이력 보관 일수를 정합니다.", href: "/cms/settings/general" },
      { name: "결제 설정", desc: "쓸 결제 수단(무통장입금 · 현장결제 · 부분결제), 입금 계좌, 예약금 정책, 잔금 기한, 결제 안내 문구를 정합니다. 예약 문서에 계좌를 실을지도 여기서 켭니다.", href: "/cms/settings/payment" },
      { name: "취소/환불 설정", desc: "무료 취소 가능 일수, 취소 수수료율, 노쇼·우천 규정을 정합니다. 회사 약관의 취소 수수료 표(출발 며칠 전까지 몇 %)를 넣으면 환불 계산과 고객 사이트·예약 문서의 취소 안내가 그 표를 따릅니다.", href: "/cms/settings/cancellation" },
      { name: "회계 설정", desc: "지출결의서의 사용계정으로 고를 회사 계정과목 목록과, 정산 지급 결의서에 넣을 계정을 정합니다.", href: "/cms/settings/accounting" },
      { name: "고객 사이트 설정", desc: "사이트 공개, 브랜드·상담 채널·사업자 정보, 판매가 기준(마진 · 올림 단위), 온라인 예약 인원 범위와 마감일을 정합니다.", href: "/cms/settings/sgl" },
    ],
  },
  {
    id: "security", label: "계정 · 보안", icon: "ri-shield-keyhole-line", summary: "허용한 계정만 로그인하고, 돈과 관련된 처리는 관리자만 하도록 나눕니다.",
    features: [
      { name: "로그인", desc: "허용한 계정만 비밀번호로 로그인합니다. 계정마다 개별 비밀번호를 둘 수 있습니다." },
      { name: "관리자 · 담당자 역할", desc: "결재완료·결재취소·지급처리, 정산 줄의 지급완료 처리와 지급완료된 줄의 수정·삭제, 정산확정·마감, 수익 화면과 정산 건별 총경비·수익, 로그인 이력, 거래처 수정·삭제와 부서·직원 수정은 관리자만 합니다. 본인이 올린 결의서는 관리자라도 결재할 수 없습니다. 화면에서 숨기는 것과 별개로 서버에서 막습니다." },
      { name: "단계 잠금", desc: "확정·마감된 정산과 결재가 올라간 결의서는 금액·거래처를 고칠 수 없습니다." },
      { name: "로그인 이력", desc: "누가 언제 어디서 로그인했는지와 실패한 시도를 봅니다. 비밀번호는 남기지 않습니다. 설정한 보관 일수(기본 365일) 동안 보관하고 그보다 오래된 기록은 지웁니다.", href: "/logs/logins", perm: "logs.view", gated: true },
      { name: "고객 정보 보호", desc: "고객 화면과 고객 문서에는 원가·마진·내부 메모를 싣지 않고, 예약 화면은 예약번호와 휴대폰 번호가 맞아야 열립니다." },
    ],
  },
];

/** 아직 제공하지 않는 기능(만들면 위 목록으로 옮긴다) */
export const PLANNED: { name: string; desc: string }[] = [
  { name: "카드결제", desc: "고객 사이트의 카드결제 화면은 만들어져 있고, 결제대행사(토스페이먼츠) 가맹 후 키를 넣으면 열립니다." },
  { name: "외부 문의폼 자동 접수", desc: "바깥 문의폼 서비스가 접수 때 부르면 문의관리에 한 건이 생기는 수신 주소는 만들어져 있습니다(같은 접수는 두 번 들어가지 않습니다). 지금은 자체 문의폼을 쓰므로 닫아 두었고, 다른 서비스를 붙일 때 접수용 열쇠를 넣으면 열립니다." },
  { name: "문자 · 알림톡 발송", desc: "발송 업체가 정해지지 않아 안내 문구 템플릿만 제공합니다." },
  { name: "결재선 지정(전자결재)", desc: "지출결의서는 단계만 넘기며, 결재자를 건별로 지정하지는 않습니다." },
  { name: "급여 관리", desc: "제공하지 않습니다." },
  { name: "여권 · 비자 정보", desc: "민감한 개인정보라 저장 위치와 처리방침이 정해진 뒤에 만듭니다. 문의 진행의 예약 일행은 이름 · 성별 · 연락처만 받고, 수배서 엑셀의 여권 칸은 빈칸으로 나갑니다." },
  { name: "결제 링크 만들기 · 발송", desc: "문의 진행의 결제 요청은 결제 시스템에서 만든 링크 주소를 붙여 기록합니다. 링크를 만들거나 고객에게 보내는 일은 결제대행사 · 발송 업체가 정해진 뒤에 만듭니다." },
  { name: "확정 문의 → 예약 · 정산 자동 연결", desc: "출발 확정된 문의를 예약 목록과 정산으로 넘기는 연결은 아직 없습니다(예약 등록은 따로 합니다)." },
  { name: "현금영수증 · 결제대행 내역 관리", desc: "결제대행사 가맹 후에 만듭니다." },
];

export const featureCount = () => FEATURE_MODULES.reduce((n, m) => n + m.features.length, 0);
export const tagCount = (tag: FeatureTag) => FEATURE_MODULES.reduce((n, m) => n + m.features.filter((f) => f.tags?.includes(tag)).length, 0);
