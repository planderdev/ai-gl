/**
 * 캐디스 PHP 관리자(admin/)가 관리하던 컬렉션을 Next.js 에서 그대로 관리하기 위한 스키마.
 * 필드·섹션·옵션은 admin/pages 의 각 form.php 와 admin/data 의 json 구조를 따른다.
 */
import { VIP_ANNOUNCED_BENEFITS } from "@/lib/sgl-vip/config";
import type { Permission } from "@/lib/auth/roles";
import { MEMBER_COLLECTION, MEMBER_GRADES, MEMBER_RETENTION_DEFAULT, MEMBER_STATUS } from "@/lib/members/labels";
import { AIRLINES } from "@/lib/format";
import { ACCOUNTS, ACCOUNTS_SETTING, ACCOUNT_MAX, SETTLEMENT_ACCOUNT_SETTING } from "@/lib/expenses/labels";
import { PRIVACY_DATE_FIELD, PRIVACY_DATE_MAX, PRIVACY_TEXT_FIELD, PRIVACY_TEXT_MAX } from "@/lib/sgl/privacy";
import { SECTION_LAYOUTS, SECTION_LIMIT_DEFAULT, SECTION_LIMIT_MAX, SECTION_PLACES, SECTION_SEEDS, SECTION_SORTS, SECTION_SOURCES, SECTION_SUB_MAX, SECTION_TITLE_MAX } from "@/lib/sgl/section-rules";

export type FieldType = "text" | "textarea" | "html" | "number" | "select" | "boolean" | "date" | "datetime" | "list" | "json" | "password" | "image" | "picks"; // image = 올린 이미지 한 장의 파일 이름(`/api/cms-files`) · picks = 선택지에서 여러 개를 골라 순서대로 둔 값의 배열
/** optionsFrom = 다른 컬렉션에 등록된 이름을 선택지로 쓰는 칸(예: 지역의 국가). 수정 화면이 `withLinkedOptions` 로 채운다 */
/** showIf = [다른 칸 이름, 값]: 그 칸의 값이 같을 때만 이 칸을 보인다(값은 숨겨도 지우지 않는다) */
export interface FieldDef { name: string; label: string; type: FieldType; options?: [string, string][]; optionsFrom?: string; help?: string; full?: boolean; readonly?: boolean; showIf?: [string, string]; rows?: number } // rows = 여러 줄 칸의 높이(줄 수)
export interface SectionDef { title: string; fields: FieldDef[] }
export interface ColumnDef { key: string; label: string; type?: "text" | "status" | "number" | "date" | "boolean" | "money"; width?: string }
export interface CollectionDef {
  id: string;            // URL 및 스토어 이름(cms-<id>)
  label: string;         // 메뉴/제목
  singular: string;      // 새로 만들기 문구
  titleField: string;    // 목록 대표 텍스트
  searchFields: string[];
  statusField?: string;
  statusOptions?: [string, string][];
  columns: ColumnDef[];
  sections: SectionDef[];
  defaults?: Record<string, unknown>;
  sortBy?: { key: string; dir: "asc" | "desc"; or?: string }; // or: key 칸이 빈 항목은 이 칸의 값으로 줄 세운다
  source?: string;       // 시드 원본(저장소 루트 기준)
  sourceGroup?: string;  // taxonomy.json 처럼 dict 안의 그룹
  seedItems?: Record<string, unknown>[]; // 코드로 정의한 기본 항목. 스토어에 없어도 목록에 보이고, 저장하면 스토어 값이 우선한다
  desc?: string;         // 목록 상단 설명
  perRecord?: boolean;   // 공개 폼이 동시에 쓰는 데이터 → 건별 저장(recordCollection)
  exportable?: boolean;  // 목록에 엑셀 다운로드 표시
  legacySingle?: boolean; // perRecord 로 바꾸기 전 단일 파일(Blob)에 남은 항목도 함께 읽는다
  writePerm?: Permission; // 관리자 화면·API 에서 등록·수정·삭제에 필요한 권한(조회는 누구나)
  createOpen?: boolean;  // writePerm 이 있어도 등록(새로 만들기)은 누구나 한다 — 수정·삭제만 권한을 본다(거래처)
  uniqueField?: string;  // 등록할 때 이 칸의 값이 같은 항목이 이미 있으면 거절한다(이름으로 이어지는 거래처)
  noCreate?: boolean;    // 관리자 화면 · API 에서 새로 등록하지 않는다(회원 — 카카오 로그인으로만 생긴다). 수정 · 삭제는 한다
}

const status = (opts: [string, string][]): FieldDef => ({ name: "status", label: "상태", type: "select", options: opts });
const PUBLISH: [string, string][] = [["draft", "임시저장"], ["publish", "공개"], ["hidden", "숨김"]];
export const BOOKING_STATUS: [string, string][] = [["pending", "결제대기"], ["paid", "결제완료"], ["confirmed", "예약확정"], ["cancelled", "취소"]];
const t = (name: string, label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ name, label, type: "text", ...extra });
const ta = (name: string, label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ name, label, type: "textarea", full: true, ...extra });
const n = (name: string, label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ name, label, type: "number", ...extra });
const b = (name: string, label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ name, label, type: "boolean", ...extra });
const sel = (name: string, label: string, options: [string, string][]): FieldDef => ({ name, label, type: "select", options });
const list = (name: string, label: string, help = "한 줄에 하나"): FieldDef => ({ name, label, type: "list", help, full: true });
const js = (name: string, label: string, help = "JSON 그대로 편집"): FieldDef => ({ name, label, type: "json", help, full: true });

export const COLLECTIONS: CollectionDef[] = [
  {
    id: "products", label: "전체 상품", singular: "상품", titleField: "title", searchFields: ["title", "subtitle", "region", "golf_name", "hotel_name", "sku"],
    statusField: "status", statusOptions: [...PUBLISH, ["soldout", "판매중지"]],
    columns: [{ key: "title", label: "상품정보" }, { key: "type", label: "유형" }, { key: "display_region", label: "지역" }, { key: "status", label: "상태", type: "status" }, { key: "price", label: "가격", type: "money" }, { key: "updated_at", label: "수정일", type: "date" }],
    defaults: { type: "golf_course", product_type: "golf_course", status: "draft", currency: "JPY", holes: "18", sort_order: 1 },
    sortBy: { key: "sort_order", dir: "asc" }, source: "admin/modules/product/data/products.json",
    sections: [
      { title: "기본 정보", fields: [sel("type", "상품 유형", [["golf_course", "골프장"], ["travel_package", "패키지"]]), t("title", "상품명"), t("subtitle", "서브타이틀"), status([...PUBLISH, ["soldout", "판매중지"]]), n("sort_order", "정렬 우선순위"), t("sku", "SKU"), ta("summary", "카드용 요약 설명"), ta("description", "상세 설명"), ta("highlight", "하이라이트")] },
      { title: "분류 / 노출", fields: [t("country", "국가"), t("region", "지역"), t("display_region", "표시 지역"), t("breadcrumb_country", "브레드크럼 국가"), t("breadcrumb_region", "브레드크럼 지역"), t("theme", "테마"), list("badges", "배지"), t("card_label", "카드 라벨"), t("card_price_from", "카드 가격 표시"), t("card_discount_rate", "카드 할인율"), b("is_recommended", "추천"), b("is_best", "베스트"), b("is_new", "신규"), b("is_featured", "메인 노출"), b("expose_country", "국가 페이지 노출"), b("expose_theme", "테마 페이지 노출"), list("related_product_ids", "연관 상품 ID")] },
      { title: "가격 / 예약", fields: [t("booking_type", "예약 유형"), t("price_type", "가격 유형"), sel("currency", "통화", [["KRW", "KRW"], ["JPY", "JPY"], ["USD", "USD"]]), t("price_label", "가격 라벨"), n("price", "표시 가격"), n("base_price", "정가"), n("sale_price", "판매가"), n("deposit_price", "예약금"), n("remaining_price", "잔금"), n("adult_price", "성인"), n("child_price", "소아"), n("infant_price", "유아"), n("default_price", "기본 단가"), n("default_stock", "기본 재고"), b("default_closed", "기본 마감"), n("min_people", "최소 인원"), n("max_people", "최대 인원"), t("tee_time_text", "티타임 안내"), b("consult_only", "상담 전용"), b("hide_price", "가격 숨김"), ta("price_policy_note", "가격 정책 메모"), js("tee_time_slots", "티타임 슬롯")] },
      { title: "이미지", fields: [t("thumbnail", "대표 이미지 URL", { full: true }), list("gallery", "갤러리 이미지 URL"), list("hotel_gallery", "호텔 갤러리"), list("golf_gallery", "골프장 갤러리"), js("theme_visuals", "테마 비주얼")] },
      { title: "위치 / 교통", fields: [t("location_name", "장소명"), t("address", "주소"), t("latitude", "위도"), t("longitude", "경도"), t("google_map_url", "구글 지도 URL"), t("naver_map_url", "네이버 지도 URL"), ta("map_embed", "지도 임베드"), t("airport", "공항"), t("airport_name", "공항명"), t("airport_distance", "공항 거리"), t("airport_time", "공항 소요시간"), t("transport_type", "이동 수단")] },
      { title: "호텔", fields: [t("hotel_name", "호텔명"), t("hotel_checkin_out", "체크인/아웃"), t("hotel_phone", "전화"), t("hotel_website", "웹사이트"), t("hotel_address", "주소"), ta("hotel_description", "호텔 소개")] },
      { title: "골프장", fields: [t("golf_name", "골프장명"), t("golf_phone", "전화"), t("golf_address", "주소"), t("course_type", "코스 유형"), t("holes", "홀"), t("par", "파"), t("yard", "야드"), t("course_summary", "코스 요약"), ta("golf_intro", "골프장 소개"), js("facilities", "부대시설", '[{"label":"클럽하우스"}] 형식')] },
      { title: "일정 / 포함 / 유의사항", fields: [ta("itinerary", "일정 요약"), js("itinerary_days", "일차별 일정"), js("itinerary_items", "일정 항목"), ta("included", "포함 내역"), ta("excluded", "불포함 내역"), ta("notice", "유의사항"), list("round_notice_items", "라운드 안내"), list("weather_notice_items", "기상 안내"), list("important_notice_items", "중요 안내"), list("cancel_refund_items", "취소/환불 안내")] },
      { title: "예약 가능 설정", fields: [t("availability_mode", "예약 가능 모드"), { name: "booking_open_start", label: "예약 오픈 시작", type: "date" }, { name: "booking_open_end", label: "예약 오픈 종료", type: "date" }, list("available_weekdays", "예약 가능 요일", "mon,tue,… 한 줄에 하나"), b("auto_soldout", "자동 매진"), js("availability_calendar", "가용 캘린더")] },
      { title: "취소 / 결제", fields: [sel("cancel_policy_type", "취소 정책", [["flexible", "유연"], ["standard", "일반"], ["strict", "엄격"], ["non_refundable", "환불불가"]]), n("cancel_free_days", "무료 취소 일수"), n("cancel_fee_percent", "취소 수수료율(%)"), ta("cancel_notes", "취소 안내"), t("payment_timing", "결제 시점"), list("payment_methods", "결제 수단", "card / bank / onsite"), t("bank_name", "은행"), t("bank_account", "계좌번호"), t("bank_holder", "예금주"), ta("payment_notes", "결제 안내")] },
    ],
  },
  {
    id: "hotels", label: "호텔 관리", singular: "호텔", titleField: "name", searchFields: ["name", "tag", "address", "phone"], statusField: "status", statusOptions: PUBLISH,
    columns: [{ key: "name", label: "호텔정보" }, { key: "phone", label: "연락처" }, { key: "address", label: "주소" }, { key: "status", label: "상태", type: "status" }, { key: "sort_order", label: "정렬", type: "number" }, { key: "updated_at", label: "수정일", type: "date" }],
    defaults: { status: "draft", brand_label: "HOTEL INFO", sort_order: 1, gallery: [] }, sortBy: { key: "sort_order", dir: "asc" }, source: "admin/data/hotels.json",
    sections: [
      { title: "호텔 정보", fields: [t("name", "호텔명"), status(PUBLISH), n("sort_order", "정렬순서"), t("tag", "상단 태그"), t("brand_label", "정보 배지명"), t("checkin_out", "체크인 / 체크아웃"), t("website", "웹사이트"), t("phone", "전화번호"), t("address", "주소", { full: true })] },
      { title: "소개", fields: [ta("description", "소개 문단 1"), ta("description_2", "소개 문단 2"), ta("description_3", "소개 문단 3")] },
      { title: "호텔 갤러리", fields: [js("gallery", "갤러리", '[{"url":"...","alt":"...","is_cover":true}] 형식')] },
    ],
  },
  {
    id: "events", label: "이벤트 목록", singular: "이벤트", titleField: "title", searchFields: ["title", "summary", "region"], statusField: "status", statusOptions: PUBLISH,
    columns: [{ key: "title", label: "이벤트명" }, { key: "event_type", label: "유형" }, { key: "region", label: "지역" }, { key: "start_date", label: "시작", type: "date" }, { key: "end_date", label: "종료", type: "date" }, { key: "status", label: "상태", type: "status" }],
    defaults: { status: "draft", event_type: "promotion", related_product_ids: [] }, sortBy: { key: "start_date", dir: "desc" }, source: "admin/data/events.json",
    sections: [
      { title: "기본 정보", fields: [t("title", "이벤트명"), status(PUBLISH), sel("event_type", "이벤트 유형", [["promotion", "프로모션"], ["special", "특가"], ["exhibition", "기획전"]]), t("region", "지역"), { name: "start_date", label: "시작일", type: "date" }, { name: "end_date", label: "종료일", type: "date" }, t("status_label", "상태 라벨"), t("badge_text", "보조 배지 텍스트"), t("target_text", "대상 텍스트"), t("booking_method", "예약 방식"), ta("summary", "요약 설명")] },
      { title: "대표 배너 / CTA", fields: [t("banner_image", "대표 배너 이미지", { full: true }), t("cta_primary_text", "1차 CTA 텍스트"), t("cta_primary_url", "1차 CTA URL"), t("cta_secondary_text", "2차 CTA 텍스트"), t("cta_secondary_url", "2차 CTA URL")] },
      { title: "본문", fields: [{ name: "content", label: "상세 내용", type: "html", full: true }, ta("benefit", "혜택 안내")] },
      { title: "연결 상품", fields: [list("related_product_ids", "연결 상품 ID"), t("featured_product_id", "대표 상품 ID"), t("featured_label", "대표 라벨"), t("featured_discount_rate", "할인율 텍스트"), t("featured_price_text", "가격 텍스트"), js("venue_sections", "장소 소개 블록")] },
    ],
  },
  {
    id: "bookings", label: "예약 목록", singular: "예약", titleField: "customer_name", searchFields: ["id", "customer_name", "customer_phone", "product_title"], statusField: "status", statusOptions: BOOKING_STATUS,
    desc: "고객 사이트(/sgl)에서 접수된 예약과 관리자가 직접 등록한 예약입니다. 무통장 입금을 확인하면 결제 상태를 '결제완료'로, 골프장·숙소 예약(항공 포함 상품은 항공까지)이 끝나면 상태를 '예약확정'으로 바꾸세요. 고객의 예약 조회 화면에 바로 반영됩니다. '예약확정'으로 저장하면 예약자가 고객 목록에 자동으로 들어갑니다(연락처가 있는 예약만, 같은 연락처의 고객이 있으면 예약 수·누적 결제·최근 예약만 맞춥니다).",
    columns: [{ key: "id", label: "예약번호", width: "150px" }, { key: "customer_name", label: "고객" }, { key: "product_title", label: "상품" }, { key: "date", label: "출발일", type: "date" }, { key: "people", label: "인원", type: "number" }, { key: "total_price", label: "금액", type: "money" }, { key: "payment_method", label: "결제 수단" }, { key: "payment_status", label: "결제", type: "status" }, { key: "status", label: "상태", type: "status" }, { key: "created_at", label: "접수", type: "date" }],
    defaults: { status: "pending", payment_method: "card", payment_status: "pending", people: 1, refund_status: "none", status_logs: [] }, sortBy: { key: "created_at", dir: "desc" }, source: "admin/data/bookings.json",
    perRecord: true, legacySingle: true, exportable: true,
    sections: [
      { title: "예약 정보", fields: [t("product_id", "상품(여행상품) ID"), t("product_title", "상품명"), { name: "date", label: "출발일", type: "date" }, { name: "return_date", label: "귀국일", type: "date" }, n("people", "인원"), n("unit_price", "1인 요금"), n("total_price", "총 금액"), status(BOOKING_STATUS)] },
      { title: "고객 정보", fields: [t("customer_name", "고객명"), t("customer_phone", "연락처"), t("customer_email", "이메일"), ta("companions", "동행자"), ta("request_note", "요청 사항")] },
      { title: "결제 정보", fields: [sel("payment_method", "결제 수단", [["card", "카드결제"], ["bank", "무통장입금"], ["onsite", "현장결제"], ["partial", "부분결제"]]), sel("payment_plan", "결제 구분", [["full", "전액"], ["deposit", "예약금"]]), sel("payment_status", "결제 상태", [["pending", "결제대기"], ["paid", "결제완료"], ["refunded", "환불완료"]]), n("payment_due", "결제 요청 금액"), n("payment_amount", "결제된 금액"), { name: "payment_date", label: "결제 일시", type: "datetime" }, n("deposit_amount", "예약금"), n("balance_amount", "잔금"), t("depositor_name", "입금자명"), t("bank_deadline", "입금 기한", { readonly: true }), t("pg_order_id", "PG 주문번호", { readonly: true }), t("pg_payment_key", "PG 결제키", { readonly: true }), t("pg_receipt_url", "영수증 URL", { readonly: true, full: true })] },
      { title: "취소 / 환불", fields: [ta("cancel_reason", "취소 사유"), { name: "cancel_date", label: "취소일", type: "date" }, sel("refund_status", "환불 상태", [["none", "없음"], ["requested", "요청"], ["done", "완료"]]), n("refund_amount", "환불 금액"), { name: "refund_date", label: "환불일", type: "date" }, ta("refund_memo", "환불 메모")] },
      { title: "내부 메모", fields: [ta("admin_memo", "운영 메모"), js("status_logs", "상태 변경 이력")] },
      { title: "접수 경로 / 동의", fields: [t("source", "접수 경로", { readonly: true }), t("poster_id", "포스터 상품 ID(포스터 상품으로 접수된 예약)", { readonly: true }), t("created_at", "접수 일시", { readonly: true }), t("privacy_consent_at", "개인정보 동의 일시", { readonly: true }), t("terms_consent_at", "규정 확인 일시", { readonly: true }), t("consent_version", "동의 문구 버전", { readonly: true }), t("utm_source", "utm_source", { readonly: true }), t("utm_medium", "utm_medium", { readonly: true }), t("utm_campaign", "utm_campaign", { readonly: true }), t("referrer", "유입 페이지", { readonly: true, full: true })] },
    ],
  },
  {
    id: "inquiries", label: "상담 문의", singular: "상담 문의", titleField: "name", searchFields: ["name", "phone", "product_title", "message"],
    desc: "고객 사이트(/sgl)에서 접수된 상담 신청입니다. 문의관리(/mng/inquiries)에서 다른 채널의 문의와 함께 볼 수 있습니다.",
    statusField: "status", statusOptions: [["new", "신규"], ["in_progress", "상담중"], ["confirmed", "출발 확정"], ["closed", "종료"], ["done", "상담완료(이전 값)"]],
    columns: [{ key: "name", label: "이름" }, { key: "phone", label: "휴대폰" }, { key: "contact_method", label: "연락 방법" }, { key: "region", label: "지역" }, { key: "product_title", label: "관심 상품" }, { key: "depart_date", label: "희망 출발일", type: "date" }, { key: "people", label: "인원", type: "number" }, { key: "status", label: "상태", type: "status" }, { key: "created_at", label: "접수", type: "date" }],
    defaults: { status: "new", contact_method: "phone" }, sortBy: { key: "created_at", dir: "desc" }, perRecord: true, exportable: true,
    sections: [
      { title: "문의자", fields: [t("name", "이름"), t("phone", "휴대폰"), sel("contact_method", "연락 방법", [["phone", "전화"], ["kakao", "카카오톡"]]), sel("status", "상태", [["new", "신규"], ["in_progress", "상담중"], ["confirmed", "출발 확정"], ["closed", "종료"], ["done", "상담완료(이전 값)"]])] },
      { title: "문의 내용", fields: [t("region", "지역"), t("product_title", "관심 상품"), t("product_id", "상품(여행상품) ID"), { name: "depart_date", label: "희망 출발일", type: "date" }, t("depart_text", "출발날짜(글)"), n("people", "인원"), ta("message", "문의 내용"), t("confirm_text", "출발 확정 내용"), b("revisit", "재방문 고객"), ta("admin_memo", "상담 메모")] },
      { title: "동의 / 유입 경로", fields: [t("created_at", "접수 일시", { readonly: true }), t("privacy_consent_at", "개인정보 동의 일시", { readonly: true }), b("marketing_consent", "마케팅 수신 동의"), t("consent_version", "동의 문구 버전", { readonly: true }), t("consent_retention", "동의한 보유 기간 문구", { readonly: true, full: true }), t("utm_source", "utm_source", { readonly: true }), t("utm_medium", "utm_medium", { readonly: true }), t("utm_campaign", "utm_campaign", { readonly: true }), t("referrer", "유입 페이지", { readonly: true, full: true })] },
    ],
  },
  {
    id: "customers", label: "고객 목록", singular: "고객", titleField: "name", searchFields: ["name", "phone", "email", "region"], statusField: "status", statusOptions: [["active", "활성"], ["inactive", "휴면"], ["lead", "리드"]],
    desc: "고객의 연락처·등급·수신 동의·메모를 관리합니다. 예약을 '예약확정'으로 저장하면 그 예약자가 자동으로 들어오고(연락처 기준), 이미 있는 고객은 예약 수·누적 결제·최근 예약만 맞춥니다. 지난 예약을 한꺼번에 넣으려면 고객 분석의 '예약에서 고객 불러오기'를 누르세요. 플러그로 들어온 문의 고객은 고객 분석의 '플러그 문의 고객 가져오기'로 넣습니다(상태 '리드', 수신 동의는 미동의).",
    columns: [{ key: "name", label: "고객" }, { key: "grade", label: "등급" }, { key: "segment", label: "세그먼트" }, { key: "region", label: "지역" }, { key: "inquiry_count", label: "문의 수", type: "number" }, { key: "last_inquiry_date", label: "최근 문의", type: "date" }, { key: "booking_count", label: "예약 수", type: "number" }, { key: "total_amount", label: "누적 결제", type: "money" }, { key: "last_booking_date", label: "최근 예약", type: "date" }, { key: "marketing", label: "마케팅", type: "boolean" }, { key: "status", label: "상태", type: "status" }],
    defaults: { status: "active", grade: "normal", segment: "new", marketing: false, booking_count: 0, cancel_count: 0, total_amount: 0, avg_amount: 0, tags: [], preferred_destinations: [], recent_bookings: [] }, sortBy: { key: "last_booking_date", dir: "desc" }, source: "admin/data/customers.json",
    sections: [
      { title: "기본 정보", fields: [t("name", "고객명"), t("name_en", "영문명", { help: "여권과 같은 철자" }), t("phone", "연락처"), t("email", "이메일"), { name: "birth_date", label: "생년월일", type: "date" }, sel("gender", "성별", [["M", "남"], ["F", "여"]]), t("region", "지역"), t("company", "소속(회사·모임)"), { name: "joined_at", label: "가입일", type: "date" }] },
      { title: "CRM 정보", fields: [sel("grade", "등급", [["vip", "VIP"], ["gold", "골드"], ["silver", "실버"], ["normal", "일반"]]), sel("status", "고객 상태", [["active", "활성"], ["inactive", "휴면"], ["lead", "리드"]]), sel("segment", "세그먼트", [["high_value", "고가치"], ["loyal", "충성 고객"], ["new", "신규"], ["risk", "이탈 위험"]]), b("marketing", "마케팅 수신 동의"), b("sms_consent", "문자 수신 동의"), list("tags", "태그"), list("preferred_destinations", "선호 목적지")] },
      { title: "실적", fields: [n("booking_count", "예약 수"), n("cancel_count", "취소 수"), n("total_amount", "누적 결제액"), n("avg_amount", "평균 결제액"), { name: "last_booking_date", label: "최근 예약일", type: "date" }, t("last_product", "최근 예약 상품"), js("recent_bookings", "최근 예약 내역")] },
      { title: "문의 이력", fields: [n("inquiry_count", "문의 수", { help: "플러그 문의 고객 가져오기가 맞춥니다" }), { name: "first_inquiry_date", label: "첫 문의일", type: "date" }, { name: "last_inquiry_date", label: "최근 문의일", type: "date" }, t("last_inquiry", "최근 문의 내용"), t("lead_source", "유입 경로")] },
      { title: "메모", fields: [ta("memo", "운영 메모")] },
    ],
  },
  {
    id: MEMBER_COLLECTION, label: "회원 목록", singular: "회원", titleField: "name", searchFields: ["name", "phone", "nickname"], statusField: "grade", statusOptions: MEMBER_GRADES,
    desc: "고객 사이트에 카카오 로그인으로 가입한 회원입니다. 회원은 고객이 직접 가입해야 생기고 여기서 새로 등록하지 않습니다. 연회비 입금을 확인한 회원은 등급을 VIP 로 바꾸세요(회원의 마이페이지에 VIP 회원으로 보입니다). 회원 한 명의 화면에는 같은 휴대폰 번호로 접수된 VIP 가입 신청이 함께 보입니다(등급은 저절로 바뀌지 않습니다). 회원 한 명의 화면 아래에서 그 회원이 마이페이지에 담은 예약 · 문의를 보고 예약을 담아 줄 수 있습니다. 회원을 지우면 마이페이지에 담은 목록도 함께 지워지고(예약 · 문의 기록은 남습니다) 그 회원은 다음 로그인 때 다시 가입 화면을 거칩니다(카카오 계정과의 연결은 회원이 직접 탈퇴해야 끊어집니다). 고객 목록과는 따로 관리됩니다.",
    columns: [{ key: "name", label: "이름" }, { key: "phone", label: "휴대폰" }, { key: "grade", label: "등급" }, { key: "status", label: "상태", type: "status" }, { key: "nickname", label: "카카오 닉네임" }, { key: "created_at", label: "가입일", type: "date" }, { key: "last_login_at", label: "마지막 로그인", type: "date" }],
    defaults: { status: "active", grade: "normal" }, sortBy: { key: "created_at", dir: "desc" }, perRecord: true, exportable: true, noCreate: true,
    sections: [
      { title: "회원", fields: [t("name", "이름"), t("phone", "휴대폰", { help: "회원이 직접 적은 번호입니다(본인 인증 없음)" }), sel("grade", "등급", MEMBER_GRADES), { name: "vip_since", label: "VIP 시작일", type: "date", help: "비워 두고 등급을 VIP 로 저장하면 오늘 날짜가 들어갑니다" }, sel("status", "상태", MEMBER_STATUS), ta("admin_memo", "운영 메모", { help: "회원에게 보이지 않습니다" })] },
      { title: "카카오 로그인 / 동의", fields: [t("kakao_id", "카카오 회원번호", { readonly: true }), t("nickname", "카카오 닉네임", { readonly: true }), t("created_at", "가입일시", { readonly: true }), t("last_login_at", "마지막 로그인", { readonly: true }), t("consent_at", "개인정보 동의 일시", { readonly: true }), t("consent_version", "동의 문구 버전", { readonly: true }), t("consent_retention", "동의한 보유 기간 문장", { readonly: true, full: true })] },
    ],
  },
  {
    id: "notices", label: "공지사항", singular: "공지", titleField: "title", searchFields: ["title", "summary", "author"], statusField: "status", statusOptions: [["draft", "임시저장"], ["published", "게시중"], ["scheduled", "예약발행"], ["hidden", "비노출"]],
    columns: [{ key: "title", label: "공지 정보" }, { key: "category", label: "카테고리" }, { key: "status", label: "상태", type: "status" }, { key: "author", label: "작성자" }, { key: "publish_at", label: "게시일", type: "date" }, { key: "is_pinned", label: "고정", type: "boolean" }],
    defaults: { status: "draft", category: "general", author: "관리자", is_pinned: false }, sortBy: { key: "publish_at", dir: "desc" }, source: "admin/data/notices.json",
    sections: [
      { title: "기본 정보", fields: [t("title", "제목", { full: true }), sel("category", "카테고리", [["general", "일반공지"], ["booking", "예약 안내"], ["event", "이벤트"], ["service", "서비스 안내"], ["system", "시스템"]]), t("author", "작성자"), ta("summary", "요약"), { name: "content", label: "내용", type: "html", full: true }, t("attachment_name", "첨부파일명")] },
      { title: "게시 설정", fields: [sel("status", "상태", [["draft", "임시저장"], ["published", "게시중"], ["scheduled", "예약발행"], ["hidden", "비노출"]]), b("is_pinned", "상단 고정"), { name: "publish_at", label: "게시일시", type: "datetime" }] },
    ],
  },
  {
    id: "faqs", label: "FAQ", singular: "FAQ", titleField: "question", searchFields: ["question", "answer", "category"], statusField: "visibility", statusOptions: [["visible", "노출"], ["hidden", "비노출"]],
    columns: [{ key: "question", label: "질문" }, { key: "category", label: "카테고리" }, { key: "visibility", label: "노출", type: "status" }, { key: "is_popular", label: "인기", type: "boolean" }, { key: "sort_order", label: "정렬", type: "number" }, { key: "updated_at", label: "수정일", type: "date" }],
    defaults: { visibility: "visible", category: "booking", is_popular: false, sort_order: 1, author: "관리자" }, sortBy: { key: "sort_order", dir: "asc" }, source: "admin/data/faqs.json",
    sections: [
      { title: "FAQ 정보", fields: [t("question", "질문", { full: true }), { name: "answer", label: "답변", type: "html", full: true }, sel("category", "카테고리", [["booking", "예약/결제"], ["cancel", "취소/환불"], ["product", "상품/일정"], ["service", "서비스 이용"], ["account", "회원/계정"], ["etc", "기타"]]), t("author", "작성자")] },
      { title: "노출 설정", fields: [sel("visibility", "노출 상태", [["visible", "노출"], ["hidden", "비노출"]]), b("is_popular", "인기 질문"), n("sort_order", "정렬 순서")] },
    ],
  },
  {
    id: "banners", label: "배너관리", singular: "배너", titleField: "name", searchFields: ["name", "title", "position"], statusField: "status", statusOptions: [["active", "노출중"], ["scheduled", "예약 노출"], ["inactive", "비활성"]],
    columns: [{ key: "name", label: "배너 정보" }, { key: "position", label: "노출 위치" }, { key: "status", label: "상태", type: "status" }, { key: "start_at", label: "시작", type: "date" }, { key: "end_at", label: "종료", type: "date" }, { key: "sort_order", label: "정렬", type: "number" }],
    defaults: { status: "inactive", position: "main_hero", open_in_new_tab: false, sort_order: 1, author: "관리자" }, sortBy: { key: "sort_order", dir: "asc" }, source: "admin/data/banners.json",
    sections: [
      { title: "배너 정보", fields: [t("name", "배너명"), sel("position", "노출 위치", [["main_hero", "메인 히어로"], ["main_middle", "메인 중간 배너"], ["sub_top", "서브 상단 배너"], ["promo", "프로모션 배너"]]), t("title", "타이틀", { full: true }), ta("description", "설명"), t("button_text", "버튼 텍스트"), t("link_url", "링크 URL"), b("open_in_new_tab", "새 창에서 열기"), t("pc_image", "PC 이미지 URL", { full: true }), t("mobile_image", "모바일 이미지 URL", { full: true })] },
      { title: "배너 상태", fields: [sel("status", "상태", [["active", "노출중"], ["scheduled", "예약 노출"], ["inactive", "비활성"]]), { name: "start_at", label: "노출 시작", type: "datetime" }, { name: "end_at", label: "노출 종료", type: "datetime" }, n("sort_order", "정렬"), t("author", "작성자")] },
    ],
  },
  // 국가 · 지역은 상품 코드의 기초데이터다(국가 → 지역 → 호텔 → 골프장 → 이동 순서로 등록 — 2026-12-08 회의). 지역의 슬러그가 지역 코드로 쓰인다(`products/codes.ts` 의 `regionCode`)
  ...(["countries", "regions", "themes", "badges"] as const).map((g): CollectionDef => ({
    id: `taxonomy-${g}`, label: { countries: "국가 관리", regions: "지역 관리", themes: "테마 관리", badges: "배지 관리" }[g], singular: { countries: "국가", regions: "지역", themes: "테마", badges: "배지" }[g], titleField: "name", searchFields: ["name", "slug"],
    statusField: "is_active", statusOptions: [["1", "사용"], ["0", "미사용"]],
    ...(g === "countries" ? { desc: "상품을 파는 국가입니다. 기초데이터는 국가 → 지역 → 호텔 → 골프장 → 이동(차량) 순서로 등록합니다. 지역은 여기 등록한 국가 아래에 둡니다." } : g === "regions" ? { desc: "국가 아래의 지역입니다. 슬러그 칸에 적은 지역 코드(공항 코드처럼 영문 3자, 예: 다카마쓰 TAK)가 상품 코드의 첫 자리에 들어갑니다. 호텔 · 골프장 · 차량은 지역을 고른 뒤 등록합니다. 상품/행사 › 기초데이터 · 상품 코드 화면에서 한꺼번에 보고 고칠 수 있습니다." } : {}),
    columns: [{ key: "name", label: "이름" }, { key: "slug", label: g === "regions" ? "지역 코드(슬러그)" : "슬러그" }, ...(g === "regions" ? [{ key: "country", label: "국가" }] : []), { key: "sort_order", label: "정렬", type: "number" as const }, { key: "is_active", label: "사용", type: "boolean" as const }],
    defaults: { sort_order: 1, is_active: 1 }, sortBy: { key: "sort_order", dir: "asc" }, source: "admin/data/taxonomy.json", sourceGroup: g,
    sections: [{ title: "정보", fields: [
      t("name", "이름", g === "regions" ? { help: "원가표 · 여행상품의 지역 이름과 글자가 같아야 이어집니다. 쓰고 있는 지역의 이름을 바꾸면 그 지역의 상품 코드가 비게 됩니다." } : {}),
      t("slug", g === "regions" ? "지역 코드(슬러그)" : "슬러그", g === "regions" ? { help: "상품 코드의 첫 자리에 들어갑니다. 공항 코드처럼 영문 3자로 적으세요(예: 다카마쓰 TAK). 영문 3자가 아닌 값(예: jeju · hokkaido)은 코드로 쓰지 않습니다. 다른 지역과 겹치지 않게 적으세요." } : {}),
      ...(g === "regions" ? [{ name: "country", label: "국가", type: "select" as const, options: [] as [string, string][], optionsFrom: "taxonomy-countries", help: "국가 관리에 등록한 국가에서 고릅니다." }] : []),
      n("sort_order", "정렬 순서"), sel("is_active", "사용 여부", [["1", "사용"], ["0", "미사용"]])] }],
  })),
];

COLLECTIONS.push(
  {
    id: "vip-applications", label: "VIP 가입 신청", singular: "신청", titleField: "name", searchFields: ["name", "phone", "instagram"],
    desc: "SGL VIP 랜딩페이지(/sgl-vip)로 접수된 가입 신청입니다. 가입 신청으로 바꾸기 전(2026-12-28 까지)에 들어온 사전신청도 함께 있습니다 — ‘가입 신청일시’가 비어 있으면 사전신청만 한 분(또는 담당자가 직접 등록한 신청)입니다. 같은 휴대폰 번호는 한 건만 남습니다 — 사전신청한 번호로 가입 신청이 들어오면 그 줄에 날짜가 적히고 상태가 ‘신규’로 돌아와 맨 위로 올라옵니다(가입완료는 그대로). 신청자가 고객 사이트에 회원으로 가입하면 고객 › 회원 목록의 그 회원 화면에 같은 번호의 신청이 보이고, 신청 한 건의 화면에도 같은 번호로 가입한 회원이 보입니다(등급 · 상태는 저절로 바뀌지 않습니다).",
    statusField: "status", statusOptions: [["new", "신규"], ["contacted", "안내완료"], ["joined", "가입완료"], ["cancelled", "취소"]],
    columns: [{ key: "name", label: "이름" }, { key: "phone", label: "휴대폰" }, { key: "instagram", label: "인스타그램" }, { key: "regions", label: "관심 여행지" }, { key: "used_sgl_before", label: "SGL 이용", type: "boolean" }, { key: "marketing_consent", label: "마케팅 동의", type: "boolean" }, { key: "status", label: "상태", type: "status" }, { key: "utm_source", label: "유입" }, { key: "join_applied_at", label: "가입 신청일시", type: "date" }, { key: "created_at", label: "첫 신청일시", type: "date" }],
    defaults: { status: "new", regions: [], used_sgl_before: false, marketing_consent: false }, sortBy: { key: "join_applied_at", dir: "desc", or: "created_at" }, perRecord: true, exportable: true,
    sections: [
      { title: "신청자", fields: [t("name", "이름"), t("phone", "휴대폰"), t("instagram", "인스타그램 ID"), list("regions", "관심 여행지"), b("used_sgl_before", "SGL 1번 이상 이용"), sel("status", "상태", [["new", "신규"], ["contacted", "안내완료"], ["joined", "가입완료"], ["cancelled", "취소"]]), ta("admin_memo", "운영 메모")] },
      { title: "동의 / 유입 경로", fields: [t("created_at", "첫 신청일시", { readonly: true }), t("join_applied_at", "가입 신청 · 동의 일시", { readonly: true }), t("join_consent_version", "가입 신청 동의 문구 버전", { readonly: true }), t("privacy_consent_at", "개인정보 동의 일시", { readonly: true }), t("marketing_consent_at", "마케팅 동의 일시", { readonly: true }), t("consent_version", "동의 문구 버전", { readonly: true }), t("utm_source", "utm_source", { readonly: true }), t("utm_medium", "utm_medium", { readonly: true }), t("utm_campaign", "utm_campaign", { readonly: true }), t("utm_content", "utm_content", { readonly: true }), t("referrer", "유입 페이지", { readonly: true, full: true })] },
    ],
  },
  {
    id: "vip-benefits", label: "VIP 혜택 공개", singular: "혜택", titleField: "title", searchFields: ["title", "highlight"],
    desc: "상태가 '공개'이고 공개 일시가 지난 혜택만 랜딩페이지에 나타납니다(최대 1분 지연). 공개 전 내용은 고객 화면으로 전달되지 않습니다. 릴스로 공개된 1~8탄은 기본으로 들어 있어 삭제할 수 없고, 내리려면 상태를 '숨김'으로 바꾸세요. 다음 혜택을 공개 일시와 함께 미리 등록하면 랜딩 카운트다운이 그 시각을 가리키고, 없으면 다음 일요일을 가리킵니다.",
    statusField: "status", statusOptions: PUBLISH,
    columns: [{ key: "title", label: "혜택" }, { key: "highlight", label: "핵심 문구" }, { key: "reveal_at", label: "공개 일시", type: "date" }, { key: "status", label: "상태", type: "status" }, { key: "sort_order", label: "순서", type: "number" }],
    defaults: { status: "draft", sort_order: VIP_ANNOUNCED_BENEFITS.length + 1 }, sortBy: { key: "sort_order", dir: "asc" }, seedItems: VIP_ANNOUNCED_BENEFITS as unknown as Record<string, unknown>[],
    sections: [
      { title: "공개 설정", fields: [status(PUBLISH), { name: "reveal_at", label: "공개 일시(한국시간)", type: "datetime" }, n("sort_order", "순서")] },
      { title: "내용", fields: [t("title", "혜택명", { full: true }), t("highlight", "핵심 문구", { full: true }), list("items", "혜택 항목", "한 줄에 하나 · 카드에 체크 목록으로 표시"), t("before_text", "기존 조건", { help: "비우면 비교표를 표시하지 않습니다" }), t("after_text", "VIP 조건"), ta("note", "보조 설명"), t("image", "이미지 URL", { help: "/sgl-vip/… 또는 https://…" }), t("image_alt", "이미지 설명(대체 텍스트)")] },
    ],
  },
);

/** 포스터 상품: 일정표 · 요금표 없이 이미지 한 장 + 상담 문의로 고객 사이트(/sgl)에 올리는 상품. 고객 화면은 `src/lib/sgl/posters.ts` 가 만든 값만 쓴다 */
COLLECTIONS.push({
  id: "sgl-posters", label: "포스터 상품", singular: "포스터 상품", titleField: "title", searchFields: ["title", "region", "period", "summary"],
  desc: "일정표 · 요금표를 넣지 않고 포스터 이미지 한 장으로 올리는 상품입니다. 상태가 ‘공개’이고 이미지가 있는 것만 고객 사이트(/sgl) 첫 화면의 ‘포스터 상품’에 순서대로 보입니다. 고객 사이트 공개 스위치가 꺼져 있는 동안에는 고객에게 보이지 않고, 로그인한 계정만 미리 볼 수 있습니다. 기본은 ‘상담 문의’ 버튼만 보이고, ‘예약 받기’를 켜고 1인 요금과 출발일을 적으면 그 포스터로 예약까지 받습니다(금액 = 1인 요금 × 인원, 결제 방법은 설정 › 결제 설정을 따릅니다).",
  statusField: "status", statusOptions: PUBLISH,
  columns: [{ key: "title", label: "상품명" }, { key: "region", label: "지역" }, { key: "period", label: "기간 안내" }, { key: "booking_on", label: "예약 받기", type: "boolean" }, { key: "price", label: "1인 요금", type: "money" }, { key: "status", label: "상태", type: "status" }, { key: "sort_order", label: "순서", type: "number" }, { key: "updated_at", label: "수정일", type: "date" }],
  defaults: { status: "draft", sort_order: 1, booking_on: false }, sortBy: { key: "sort_order", dir: "asc" },
  sections: [
    { title: "공개 설정", fields: [status(PUBLISH), n("sort_order", "순서", { help: "작은 숫자가 앞에 보입니다" })] },
    { title: "내용", fields: [
      t("title", "상품명", { full: true }), t("region", "지역", { help: "예: 마쓰야마" }), t("period", "기간 · 출발일 안내", { help: "예: 2월 출발 · 3박 4일" }),
      ta("summary", "소개 문구", { help: "포스터 옆에 보이는 짧은 설명. 비워도 됩니다" }),
      { name: "image", label: "포스터 이미지", type: "image", full: true, help: "PNG · JPG · WEBP 한 장, 4MB 이하. 올린 뒤 ‘저장’을 눌러야 반영됩니다" },
      t("image_alt", "이미지 설명(대체 텍스트)", { full: true, help: "화면을 읽어 주는 프로그램이 읽는 문장. 비우면 ‘상품명 포스터’로 읽습니다" }),
    ] },
    // 읽는 곳은 `sgl/posters.ts` 의 `posterBookingOf`. 셋 중 하나라도 빠지면 그 포스터는 상담 문의만 받는다
    { title: "예약 받기(선택 — 비워 두면 상담 문의만)", fields: [
      b("booking_on", "이 포스터로 예약 받기", { full: true, help: "켜고 아래 1인 요금과 출발일을 적으면 포스터 화면에 ‘예약하기’가 생깁니다. 금액은 여행상품이 아니라 여기 적은 1인 요금 × 인원으로 계산되니, 포스터 그림의 금액과 같은지 확인한 뒤 켜세요. 인원 범위 · 온라인 예약 마감 일수 · 예약금 · 결제 수단 · 취소 규정은 고객 사이트 예약과 같은 설정을 씁니다." }),
      n("price", "1인 요금(원)", { help: "예: 1290000. 비우거나 0이면 예약을 받지 않습니다" }), n("nights", "숙박 일수(박)", { help: "예: 3. 귀국일(출발일 + 박 수) 계산에 씁니다. 비우면 귀국일을 적지 않습니다" }),
      list("departures", "출발일", "한 줄에 하나씩 2027-02-14 처럼 적습니다(60개까지). 지난 날짜와 온라인 예약 마감(출발 며칠 전 — 설정 › 고객 사이트)에 걸린 날짜는 고객 화면에서 빠집니다. 남은 출발일이 없으면 상담 문의만 받습니다."),
    ] },
  ],
});

/**
 * 홈 주제 구역: 고객 사이트 첫 화면에 주제(제목 · 설명 · 그림)와 상품 카드를 묶어 놓는 구역. 읽는 곳은 `sgl/sections.ts` · `sgl/section-rules.ts`.
 * 지역 · 조건 · 그림 · 상품의 선택지는 수정 화면이 지금 자료로 채운다(`cms/[collection]/[id]/section-form.tsx`).
 */
const AUTO: [string, string] = ["source", "auto"], MANUAL: [string, string] = ["source", "manual"];
COLLECTIONS.push({
  id: "sgl-sections", label: "홈 주제 구역", singular: "주제 구역", titleField: "title", searchFields: ["title", "subtitle"],
  desc: "고객 사이트 첫 화면에 주제별 상품 구역을 놓습니다. 구역 하나는 주제(제목 · 설명 · 그림)와 그 아래의 상품 카드로 이루어집니다. 상태가 ‘공개’인 구역이 순서대로 보이고, 놓을 상품이 하나도 없는 구역은 고객 화면에서 저절로 빠집니다. 상품은 조건(지역 · 테마)으로 저절로 고르거나 직접 고릅니다 — 조건으로 고른 구역은 상품 · 요금이 바뀌면 함께 바뀝니다. 처음부터 들어 있는 기본 구역은 지울 수 없고 상태를 ‘숨김’으로 내립니다. 고친 내용은 저장하면 바로 고객 화면에 보입니다.",
  statusField: "status", statusOptions: PUBLISH,
  columns: [{ key: "title", label: "주제" }, { key: "source", label: "상품 고르기" }, { key: "layout", label: "모양" }, { key: "place", label: "자리" }, { key: "status", label: "상태", type: "status" }, { key: "sort_order", label: "순서", type: "number" }, { key: "updated_at", label: "수정일", type: "date" }],
  defaults: { status: "draft", sort_order: 40, layout: "rail", place: "below", source: "auto", region: "", condition: "", sort: "default", limit: SECTION_LIMIT_DEFAULT, emblem: "", picks: [] },
  sortBy: { key: "sort_order", dir: "asc" }, seedItems: SECTION_SEEDS,
  sections: [
    { title: "공개 설정", fields: [status(PUBLISH), n("sort_order", "순서", { help: "작은 숫자가 위에 보입니다(같은 자리 안에서)" }), sel("place", "자리", SECTION_PLACES)] },
    { title: "주제", fields: [
      t("title", "주제 제목", { full: true, help: `구역의 큰 제목. ${SECTION_TITLE_MAX}자까지. 예: 50만원 이하로 떠나는 여행` }),
      t("subtitle", "설명", { full: true, help: `제목 아래의 한두 문장. ${SECTION_SUB_MAX}자까지. 비워도 됩니다` }),
      { ...sel("emblem", "그림", [["", "자동(조건 · 지역에 맞는 그림)"]]), help: "제목 옆의 그림 아이콘" },
      { ...sel("layout", "모양", SECTION_LAYOUTS), help: "‘소개 칸 + 카드’는 남색 소개 칸 옆에 카드를 놓습니다. ‘격자’는 한 줄에 4개(휴대폰은 2개)씩 놓으니 카드 수를 4 · 8로 맞추면 가지런합니다" },
    ] },
    { title: "상품 카드", fields: [
      { ...sel("source", "상품 고르는 방법", SECTION_SOURCES), help: "‘조건으로 자동’은 상품이 늘거나 요금이 바뀌면 저절로 따라갑니다" },
      n("limit", "카드 수(최대)", { help: `1~${SECTION_LIMIT_MAX}. 비우면 ${SECTION_LIMIT_DEFAULT}개` }),
      { ...sel("region", "지역", [["", "전체 지역"]]), showIf: AUTO },
      { ...sel("condition", "조건", [["", "조건 없음(지역만)"]]), showIf: AUTO, help: "홈의 테마 줄과 같은 기준입니다. 요금 조건은 그 조건에 맞는 출발일이 있는 상품을 고릅니다" },
      { ...sel("sort", "정렬", SECTION_SORTS), showIf: AUTO, help: "‘상품 순서대로’는 상품군의 정렬 순서를 따릅니다" },
      { name: "picks", label: "직접 고른 상품", type: "picks", full: true, showIf: MANUAL, help: `고른 순서대로 놓입니다(${SECTION_LIMIT_MAX}개까지). 비공개이거나 남은 출발일이 없는 상품은 고객 화면에서 건너뜁니다` },
    ] },
  ],
});

/** 기준정보: 거래처·부서·직원·사내 공지·안내 문구. 정산·지출결의서·대시보드가 읽어 쓴다 */
export const PARTNER_KINDS: [string, string][] = [["hotel", "호텔"], ["golf", "골프장"], ["land", "랜드사"], ["airline", "항공"], ["vehicle", "차량"], ["restaurant", "식당"], ["insurance", "보험"], ["agency", "여행사·판매처"], ["etc", "기타"]];
const USE: [string, string][] = [["active", "사용"], ["inactive", "미사용"]];
COLLECTIONS.push(
  {
    id: "partners", writePerm: "masters.write", createOpen: true, uniqueField: "name", label: "거래처", singular: "거래처", titleField: "name", searchFields: ["name", "code", "biz_no", "manager", "phone", "region"], statusField: "status", statusOptions: [["active", "거래중"], ["inactive", "거래중지"]],
    desc: "돈을 주고받는 곳(호텔·골프장·랜드사·차량·항공 등)을 적어 둡니다. 거래처명을 정산의 지출거래처와 같게 적으면 거래처별 지급 현황에 연락처·지급 계좌가 함께 나오고, 지출결의서를 만들 때 지급 계좌가 자동으로 들어갑니다.",
    exportable: true,
    columns: [{ key: "name", label: "거래처명" }, { key: "kind", label: "유형" }, { key: "region", label: "지역" }, { key: "manager", label: "담당자" }, { key: "phone", label: "전화" }, { key: "pay_terms", label: "결제 조건" }, { key: "status", label: "상태", type: "status" }, { key: "updated_at", label: "수정일", type: "date" }],
    defaults: { status: "active", kind: "hotel", currency: "JPY" }, sortBy: { key: "name", dir: "asc" },
    sections: [
      { title: "기본 정보", fields: [t("name", "거래처명", { help: "정산의 지출거래처와 같은 이름으로" }), t("code", "거래처 코드"), sel("kind", "유형", PARTNER_KINDS), status([["active", "거래중"], ["inactive", "거래중지"]]), t("region", "지역"), t("biz_no", "사업자번호"), t("ceo", "대표자명"), t("address", "주소", { full: true })] },
      { title: "담당자 · 연락처", fields: [t("manager", "담당자"), t("phone", "전화"), t("fax", "팩스"), t("email", "이메일"), t("manager_note", "담당자 메모", { full: true, help: "직함·연락 가능 시간 등" })] },
      { title: "지급 · 수수료", fields: [sel("currency", "결제 화폐", [["JPY", "엔화(JPY)"], ["KRW", "원화(KRW)"]]), sel("pay_terms", "결제 조건", [["deferred", "후불"], ["prepaid", "선급"], ["direct", "직불(현지 결제)"]]), t("pay_day", "지급일", { help: "예: 매월 말일, 이용 후 7일" }), n("commission_rate", "수수료율(%)"), t("bank_name", "은행"), t("bank_account", "계좌번호"), t("bank_holder", "예금주")] },
      { title: "메모", fields: [ta("memo", "메모")] },
    ],
  },
  {
    id: "departments", writePerm: "masters.write", label: "부서", singular: "부서", titleField: "name", searchFields: ["name", "code", "leader"], statusField: "status", statusOptions: USE,
    desc: "부서 이름과 부서장을 적어 둡니다. 직원 정보에서 부서를 고를 때 이 목록을 씁니다.",
    columns: [{ key: "name", label: "부서명" }, { key: "code", label: "코드" }, { key: "parent", label: "상위 부서" }, { key: "leader", label: "부서장" }, { key: "sort_order", label: "정렬", type: "number" }, { key: "status", label: "상태", type: "status" }],
    defaults: { status: "active", sort_order: 1 }, sortBy: { key: "sort_order", dir: "asc" },
    sections: [{ title: "부서 정보", fields: [t("name", "부서명"), t("code", "부서 코드"), t("parent", "상위 부서"), t("leader", "부서장"), n("sort_order", "정렬 순서"), status(USE), ta("memo", "메모")] }],
  },
  {
    id: "staff", writePerm: "masters.write", label: "직원", singular: "직원", titleField: "name", searchFields: ["name", "emp_no", "department", "position", "phone", "email"], statusField: "status", statusOptions: [["active", "재직"], ["leave", "휴직"], ["retired", "퇴사"]],
    desc: "담당자로 고를 직원을 적어 둡니다. 이름을 정산의 담당자와 같게 적으면 담당자별 수익 현황과 맞습니다. 주민등록번호·집 주소·급여는 여기에 적지 않습니다.",
    columns: [{ key: "name", label: "이름" }, { key: "emp_no", label: "사번" }, { key: "department", label: "부서" }, { key: "position", label: "직위" }, { key: "phone", label: "연락처" }, { key: "joined_at", label: "입사일", type: "date" }, { key: "status", label: "상태", type: "status" }],
    defaults: { status: "active" }, sortBy: { key: "emp_no", dir: "asc" },
    sections: [
      { title: "기본 정보", fields: [t("name", "이름"), t("emp_no", "사번"), t("department", "부서"), t("position", "직위"), t("duty", "담당 업무", { full: true }), status([["active", "재직"], ["leave", "휴직"], ["retired", "퇴사"]])] },
      { title: "연락처", fields: [t("phone", "업무 연락처"), t("email", "업무 이메일"), t("login_id", "로그인 아이디", { help: "이 시스템에 로그인하는 아이디(있을 때만)" })] },
      { title: "근무", fields: [{ name: "joined_at", label: "입사일", type: "date" }, { name: "left_at", label: "퇴사일", type: "date" }, ta("memo", "메모")] },
    ],
  },
  {
    id: "staff-notices", label: "사내 공지", singular: "사내 공지", titleField: "title", searchFields: ["title", "body", "author"], statusField: "status", statusOptions: [["published", "게시"], ["draft", "임시저장"], ["hidden", "내림"]],
    desc: "직원끼리 보는 공지입니다. ‘게시’ 상태인 공지는 대시보드 첫 화면에 나옵니다. 고객 사이트에 보이는 공지는 사이트관리 › 공지사항에서 관리합니다.",
    columns: [{ key: "title", label: "제목" }, { key: "category", label: "분류" }, { key: "author", label: "작성자" }, { key: "pinned", label: "상단 고정", type: "boolean" }, { key: "status", label: "상태", type: "status" }, { key: "updated_at", label: "수정일", type: "date" }],
    defaults: { status: "published", category: "일반", pinned: false }, sortBy: { key: "updated_at", dir: "desc" },
    sections: [{ title: "공지", fields: [t("title", "제목", { full: true }), sel("category", "분류", [["일반", "일반"], ["업무", "업무"], ["상품", "상품"], ["정산", "정산"], ["긴급", "긴급"]]), t("author", "작성자"), status([["published", "게시"], ["draft", "임시저장"], ["hidden", "내림"]]), b("pinned", "상단 고정"), { name: "until", label: "게시 종료일", type: "date", help: "비우면 계속 게시" }, ta("body", "내용")] }],
  },
  {
    id: "message-templates", label: "안내 문구 템플릿", singular: "안내 문구", titleField: "title", searchFields: ["title", "body", "category"], statusField: "status", statusOptions: USE,
    desc: "고객에게 보내는 문자·카카오톡 안내 문구를 모아 둡니다. 문구를 복사해 쓰는 용도이고, 이 화면에서 문자를 보내지는 않습니다. {고객명}·{출발일}·{상품명}·{잔금}·{입금계좌} 처럼 바꿔 넣을 자리를 표시해 두세요.",
    columns: [{ key: "title", label: "제목" }, { key: "category", label: "분류" }, { key: "channel", label: "보내는 곳" }, { key: "body", label: "문구" }, { key: "status", label: "상태", type: "status" }, { key: "updated_at", label: "수정일", type: "date" }],
    defaults: { status: "active", category: "예약", channel: "sms" }, sortBy: { key: "category", dir: "asc" },
    sections: [{ title: "문구", fields: [t("title", "제목", { full: true }), sel("category", "분류", [["상담", "상담"], ["예약", "예약"], ["입금", "입금"], ["출발", "출발 안내"], ["취소", "취소·환불"], ["사후", "여행 후"], ["기타", "기타"]]), sel("channel", "보내는 곳", [["sms", "문자"], ["kakao", "카카오톡"], ["email", "이메일"]]), status(USE), ta("body", "문구", { help: "{고객명} {출발일} {상품명} {인원} {잔금} {입금계좌} 를 바꿔 넣을 자리로 씁니다" }), ta("memo", "쓰는 때 · 메모")] }],
  },
);

/**
 * 공통 기준 자료: 교통편(항공사 등 운송편 코드) · 유류할증료(항공사·노선·기간별 금액).
 * 여행상품 계산이 읽지는 않는다 — 여행상품의 월별 유택을 사람이 맞춰 볼 때 참고하는 자료다(`src/lib/surcharges/`).
 */
export const CARRIER_KINDS = ["항공", "열차", "버스", "선박", "크루즈"];
const CARRIER_EN: Record<string, string> = { RS: "Air Seoul", "7C": "Jeju Air", LJ: "Jin Air", TW: "T'way Air", KE: "Korean Air", OZ: "Asiana Airlines", BX: "Air Busan", ZE: "Eastar Jet" };
const SURCHARGE_USE: [string, string][] = [["active", "사용"], ["inactive", "중지"]];
COLLECTIONS.push(
  {
    id: "carriers", label: "교통편", singular: "교통편", titleField: "name", searchFields: ["name", "code", "name_en", "kind", "partner"], statusField: "status", statusOptions: USE,
    desc: "항공사·열차·버스·선박처럼 고객을 실어 나르는 운송편을 코드와 함께 적어 둡니다. 항공사는 여행상품에 쓰는 두 자리 코드(예: 7C)와 같게 적으면 유류할증료 화면에 이름으로 나옵니다. 처음부터 들어 있는 항공사는 지울 수 없으니, 쓰지 않으면 상태를 ‘미사용’으로 바꾸세요.",
    exportable: true,
    columns: [{ key: "name", label: "교통편명" }, { key: "code", label: "코드" }, { key: "kind", label: "구분" }, { key: "name_en", label: "영문명" }, { key: "route", label: "노선" }, { key: "partner", label: "거래처" }, { key: "status", label: "상태", type: "status" }, { key: "updated_at", label: "수정일", type: "date" }],
    defaults: { status: "active", kind: "항공", route: "국외" }, sortBy: { key: "code", dir: "asc" },
    seedItems: Object.entries(AIRLINES).map(([code, name]) => ({ id: `air-${code.toLowerCase()}`, code, name, kind: "항공", name_en: CARRIER_EN[code] ?? "", route: "국외", status: "active" })),
    sections: [
      { title: "교통편", fields: [t("name", "교통편명"), t("code", "코드", { help: "항공사는 두 자리 코드(예: 7C). 여행상품의 항공사 코드와 같게" }), sel("kind", "구분", CARRIER_KINDS.map((k) => [k, k])), sel("route", "노선", [["국외", "국외"], ["국내", "국내"]]), t("name_en", "영문명"), t("bsp_code", "BSP 코드", { help: "항공권 정산에 쓰는 세 자리 번호(있을 때만)" }), t("partner", "거래처", { help: "부가정보 › 거래처에 적은 이름과 같게" }), status(USE)] },
      { title: "메모", fields: [ta("memo", "메모")] },
    ],
  },
  {
    id: "fuel-surcharges", label: "유류할증료", singular: "유류할증료", titleField: "airline", searchFields: ["airline", "region", "origin", "arrive", "leave", "memo"], statusField: "status", statusOptions: SURCHARGE_USE,
    desc: "항공사가 알려 준 유류할증료와 택스를 노선·적용 기간별로 적어 둡니다.",
    exportable: true,
    columns: [{ key: "airline", label: "항공사" }, { key: "region", label: "지역" }, { key: "origin", label: "출발 공항" }, { key: "arrive", label: "도착 공항(인)" }, { key: "leave", label: "귀국 출발 공항(아웃)" }, { key: "start_date", label: "적용 시작일", type: "date" }, { key: "end_date", label: "적용 종료일", type: "date" }, { key: "basis", label: "금액 기준" }, { key: "fuel_krw", label: "유류할증료(원)", type: "money" }, { key: "tax_krw", label: "택스(원)", type: "money" }, { key: "status", label: "상태", type: "status" }, { key: "memo", label: "비고" }],
    defaults: { status: "active", basis: "round", origin: "ICN" }, sortBy: { key: "start_date", dir: "desc" },
    sections: [
      { title: "항공사 · 노선", fields: [t("airline", "항공사 코드", { help: "교통편의 코드(예: 7C). 여행상품의 항공사 코드와 같게" }), t("region", "지역", { help: "예: 일본 · 다카마쓰" }), t("origin", "출발 공항", { help: "예: ICN. 비우면 그 항공사의 모든 출발지" }), t("arrive", "도착 공항(인)", { help: "예: TAK. 비우면 그 항공사의 모든 노선" }), t("leave", "귀국 출발 공항(아웃)", { help: "도착 공항과 같으면 비워 둡니다" })] },
      { title: "적용 기간 · 금액", fields: [{ name: "start_date", label: "적용 시작일", type: "date" }, { name: "end_date", label: "적용 종료일", type: "date", help: "비우면 종료일 없이 계속 적용" }, sel("basis", "금액 기준", [["round", "왕복"], ["oneway", "편도"]]), n("fuel_krw", "유류할증료(원)", { help: "1인 기준. 편도로 고르면 화면에서 두 배로 왕복 합계를 냅니다" }), n("tax_krw", "공항세 · 기타 택스(원)", { help: "1인 기준. 없으면 비워 둡니다" }), status(SURCHARGE_USE)] },
      { title: "메모", fields: [ta("memo", "비고", { help: "출처(항공사 공지 · 그룹 견적 날짜) 등" })] },
    ],
  },
);

export const collectionById = (id: string) => COLLECTIONS.find((c) => c.id === id);
export const allFields = (c: CollectionDef) => c.sections.flatMap((s) => s.fields);
/**
 * 저장 코드(bank · pending …) 대신 보여 줄 선택지. 상태 칸은 statusOptions, 그 밖에는 수정 화면의 그 칸 선택지를 쓴다.
 * 목록 · 엑셀 · 수정 화면이 같은 라벨을 쓰게 한 곳에서 찾는다.
 */
export const optionsOf = (c: CollectionDef, key: string): [string, string][] | undefined => (key === c.statusField && c.statusOptions) || allFields(c).find((f) => f.name === key)?.options;
/** 값의 한글 라벨. 선택지에 없는 값(예전 데이터 등)은 그대로 돌려준다 */
export const optionLabel = (c: CollectionDef, key: string, v: unknown) => optionsOf(c, key)?.find(([k]) => k === String(v))?.[1] ?? String(v ?? "");
/** 목록 검색 칸 안내: 찾는 칸의 이름을 필드 이름 대신 화면 라벨로(예: 예약번호 · 고객명 · 연락처 검색) */
export function searchHint(c: CollectionDef) {
  const labels = c.searchFields.map((k) => allFields(c).find((f) => f.name === k)?.label ?? c.columns.find((col) => col.key === k)?.label).filter((x): x is string => !!x);
  return labels.length ? `${[...new Set(labels)].slice(0, 3).join(" · ")} 검색` : "검색";
}

/** 설정 탭(admin/pages/setting/*.php) — settings.json 의 평면 키 */
export const SETTINGS_TABS: { id: string; label: string; sections: SectionDef[] }[] = [
  { id: "general", label: "기본 설정", sections: [
    { title: "사이트 기본 정보", fields: [t("site_name", "사이트명"), sel("default_currency", "기본 통화", [["KRW", "KRW"], ["JPY", "JPY"], ["USD", "USD"]]), ta("site_description", "사이트 설명")] },
    { title: "운영 연락처", fields: [t("admin_email", "관리자 이메일"), t("contact_phone", "대표 연락처"), t("contact_kakao", "카카오 채널"), ta("booking_notice", "예약 안내 문구")] },
    { title: "푸터 정보", fields: [t("footer_company", "회사명"), t("footer_ceo", "대표자명"), t("footer_business_number", "사업자번호"), t("footer_address", "주소", { full: true })] },
    { title: "기본 SEO", fields: [t("seo_title", "기본 SEO 제목", { full: true }), ta("seo_description", "기본 SEO 설명"), t("seo_keywords", "기본 SEO 키워드", { full: true })] },
    { title: "운영 상태", fields: [sel("site_status", "사이트 상태", [["open", "정상 운영"], ["maintenance", "점검중"], ["private", "비공개"]]), n("login_log_keep_days", "로그인 이력 보관 일수", { help: "비우면 365일입니다. 30~1825일(5년) 사이로 적고, 범위를 벗어난 값은 365일로 봅니다. 이보다 오래된 로그인 이력은 다음 로그인 때 지워집니다." })] },
    { title: "플러그 문의 고객 가져오기", fields: [n("pluuug_retention_months", "플러그 문의 보유 기간(개월)", { help: "플러그 문의폼의 개인정보 동의 문구에 적힌 보유 기간을 개월 수로 적으세요(1년이면 12, 1~120). 고객 › 고객 분석의 ‘플러그 문의 고객 가져오기’가 문의일이 이 기간을 지난 문의를 빼고 가져옵니다. 비워 두면 가져오기가 잠깁니다(어느 문의가 기간을 지났는지 알 수 없습니다). 이미 고객 목록에 넣은 고객은 저절로 지워지지 않으니 기간이 지난 고객은 고객 목록에서 직접 지우세요." })] },
  ] },
  { id: "payment", label: "결제 설정", sections: [
    { title: "결제 수단 사용 여부", fields: [b("payment_card_enabled", "카드결제"), b("payment_bank_enabled", "무통장입금"), b("payment_onsite_enabled", "현장결제"), b("payment_partial_enabled", "부분결제")] },
    { title: "무통장입금 계좌 정보", fields: [t("bank_name", "은행명"), t("bank_holder", "예금주"), t("bank_account", "계좌번호"), b("doc_bank_enabled", "예약 문서에 계좌 표시", { help: "켜면 예약 확정서의 ‘입금 계좌’ 칸에 위 계좌가 인쇄됩니다. 실제 입금 계좌인지 확인한 뒤 켜세요. 꺼 두면 빈칸으로 나옵니다." })] },
    { title: "예약금 정책", fields: [sel("deposit_policy_type", "예약금 정책", [["fixed", "고정 금액"], ["percent", "비율"], ["none", "사용 안함"]]), n("deposit_amount", "예약금 금액"), n("deposit_percent", "예약금 비율(%)"), sel("deposit_unit", "고정 예약금 기준", [["per_person", "1인당"], ["per_booking", "예약 1건당"]]), n("sgl_balance_due_days", "잔금 기한(출발 며칠 전)", { help: "비우면 30일" }), n("sgl_bank_deadline_hours", "무통장 입금 기한(시간)", { help: "비우면 24시간" }), ta("payment_notice", "결제 안내 문구", { help: "고객 사이트(/sgl)는 '부분결제'를 켜야 예약금만 먼저 결제할 수 있습니다. 끄면 전액 결제만 받습니다. 카드결제는 서버에 토스페이먼츠 키(TOSS_CLIENT_KEY, TOSS_SECRET_KEY)가 있어야 열립니다." })] },
  ] },
  { id: "cancellation", label: "취소/환불 설정", sections: [
    { title: "기본 취소 정책", fields: [sel("cancel_policy_type", "취소 정책 유형", [["flexible", "유연"], ["standard", "일반"], ["strict", "엄격"], ["non_refundable", "환불불가"]]), n("cancel_free_days", "무료 취소 가능 일수"), n("cancel_fee_percent", "기본 취소 수수료율(%)"), ta("cancel_fee_table", "취소 수수료 표", { help: "회사 약관의 취소 수수료 표를 한 줄에 하나씩 ‘출발 며칠 전까지:수수료율(%)’ 로 옮겨 적습니다. 예) 첫 줄 30:0, 다음 줄 15:10 이면 출발 30일 전까지 취소는 수수료 0%, 그 뒤부터 15일 전까지는 10% 입니다. 출발 당일까지는 0 으로 적습니다(0:수수료율). 숫자는 약관에 있는 그대로 넣어 주세요. 수수료 = 판매금액 × 수수료율이고, 표에 없는 구간(마지막 줄보다 늦은 취소, 출발 뒤 취소)은 계산하지 않습니다. 표를 넣으면 환불 현황의 계산과 고객 사이트 · 예약 문서의 취소 안내가 이 표를 따릅니다. 비워 두면 위의 ‘무료 취소 가능 일수’와 ‘기본 취소 수수료율’을 그대로 씁니다." }), ta("refund_notice", "환불 기본 안내 문구")] },
    { title: "예외 규정", fields: [ta("noshow_policy", "노쇼 규정"), ta("weather_policy", "우천 / 기상 규정"), ta("cancellation_extra_notice", "추가 안내 문구")] },
  ] },
  // 회계 › 지출결의서의 사용계정. 읽는 곳은 `expenses/service.ts` 의 `loadAccounts`(목록 정리는 `expenses/labels.ts` 의 `accountList` · `settlementAccount`)
  { id: "accounting", label: "회계 설정", sections: [
    { title: "지출결의서 사용계정", fields: [
      list(ACCOUNTS_SETTING, "계정과목 목록", `회사가 쓰는 계정과목 표를 한 줄에 하나씩 적습니다(한 줄 ${ACCOUNT_MAX}자까지). 코드를 함께 쓰면 ‘코드 이름’처럼 한 줄에 적으세요 — 그 한 줄이 그대로 계정과목 하나입니다. 지출결의서의 사용계정은 이 목록에서만 고릅니다. 비워 두면 기본 ${ACCOUNTS.length}개(${ACCOUNTS.join(" · ")})를 씁니다. 목록에서 뺀 계정으로 이미 저장된 결의서는 그대로 남습니다.`),
      t(SETTLEMENT_ACCOUNT_SETTING, "정산 지급 결의서의 계정", { full: true, help: "지급 내역에서 ‘결의서 만들기’로 만드는 결의서에 넣을 계정입니다. 위 목록에 있는 줄을 그대로 적으세요. 비우거나 목록에 없는 값이면 목록의 ‘행사경비’, 그것도 없으면 목록의 첫 줄을 씁니다." }),
    ] },
  ] },
  // 상품 코드(항공(현지착) → 지역 → 호텔 → 골프장 → 이동)의 빈 자리 표기. 읽는 곳은 `products/codes.ts` 의 `codeRule`. 칸 이름은 `pcode_` 로 시작하게 둔다(저장 API 가 형식을 본다)
  { id: "product-code", label: "상품 코드 설정", sections: [
    { title: "빈 자리 표기 — 구성에 없는 자리를 무엇으로 채울지", fields: [
      t("pcode_no_air", "항공 미포함(현지착)", { help: "현지착 여행상품의 항공 자리에 들어가는 글자입니다. 비우면 NN. 항공사 코드와 같은 영문 · 숫자 2자로 적습니다(2자가 아니면 NN 으로 읽습니다)." }),
      t("pcode_no_hotel", "호텔 없음", { help: "호텔이 없는 구성의 호텔 자리. 비우면 00. 영문 · 숫자 1~4자." }),
      t("pcode_no_golf", "골프장 없음", { help: "골프 라운드가 없는 구성의 골프장 자리. 비우면 00. 영문 · 숫자 1~4자." }),
      t("pcode_no_vehicle", "이동(차량) 없음", { help: "차량 규칙이 없는 구성의 이동 자리. 비우면 00. 영문 · 숫자 1~4자." }),
    ] },
  ] },
  { id: "sgl", label: "고객 사이트", sections: [
    { title: "공개 상태", fields: [b("sgl_site_open", "고객 사이트(/sgl) 공개", { full: true, help: "꺼 두면 고객에게는 열리지 않고(404), 로그인한 관리자만 미리 볼 수 있습니다. 결제 설정의 입금 계좌와 상품·사진을 확인한 뒤 켜세요." })] },
    { title: "문의폼(고객 사이트와 따로 공개)", fields: [b("inquiry_form_open", "문의폼(/sgl-inquiry) 공개", { full: true, help: "켜면 /sgl-inquiry 주소의 문의폼이 누구에게나 열리고, 접수된 문의는 문의관리에 ‘문의폼’ 표시로 쌓입니다. 꺼 두면 고객에게는 열리지 않고(404), 로그인한 관리자만 미리 볼 수 있습니다. 고객 사이트(/sgl)가 닫혀 있어도 따로 켤 수 있습니다. 화면의 브랜드·고객센터 전화·사업자 정보는 아래 값을 씁니다. 채널별 주소는 문의관리 화면에서 복사합니다." }),
      t("inquiry_retention_text", "상담 문의 보유 기간(동의 문구)", { full: true, help: "문의폼(/sgl-inquiry)과 고객 사이트 상담 폼의 개인정보 동의 문구 가운데 ‘보유 기간’ 줄에 그대로 보이는 문장입니다. 회사 개인정보처리방침에 적힌 상담 문의 보유 기간을 그대로 적으세요(80자까지). 비워 두면 ‘상담 접수일로부터 1년 또는 삭제 요청 시까지’로 보입니다. 접수할 때 고객이 본 문장이 그 문의에 함께 남습니다. 보유 기간이 지난 문의는 자동으로 지워지지 않으니 문의관리에서 직접 지우세요." })] },
    { title: "회원 로그인(카카오)", fields: [b("member_login_open", "회원 로그인 공개", { full: true, help: "켜면 고객 사이트 머리줄에 ‘로그인’이 생기고 카카오 로그인으로 가입 · 로그인하고 마이페이지(/sgl/me — 예약 내역 · 문의 내역 · 내 정보)를 쓸 수 있습니다(/sgl/login). 꺼 두면 고객에게는 열리지 않고(404), 로그인한 관리자만 미리 볼 수 있습니다. 카카오 로그인 열쇠(환경 변수 KAKAO_REST_API_KEY)가 없으면 켜도 열리지 않습니다. 가입 화면의 문구와 개인정보 동의 문구를 확인한 뒤 켜세요. 가입한 회원은 고객 › 회원 목록에 쌓입니다." }),
      t("member_retention_text", "회원 정보 보유 기간(동의 문구)", { full: true, help: `가입 화면의 개인정보 동의 문구 가운데 ‘보유 기간’ 줄에 그대로 보이는 문장입니다. 회사 개인정보처리방침에 적힌 회원 정보 보유 기간을 그대로 적으세요(80자까지). 비워 두면 ‘${MEMBER_RETENTION_DEFAULT}’로 보입니다. 가입할 때 회원이 본 문장이 그 회원 기록에 남습니다.` })] },
    // 고객 사이트의 개인정보처리방침 화면(/sgl/privacy). 읽는 곳은 `sgl/privacy.ts`. 글은 회사가 정하는 문서라 코드에 기본 문장이 없다 — 비워 두면 화면과 링크가 닫힌다. 이 두 칸을 바꾸는 저장은 `privacy.manage`(관리자와 관리자가 열어 준 계정 — `/api/cms/settings`)
    { title: "개인정보처리방침", fields: [
      ta(PRIVACY_TEXT_FIELD, "개인정보처리방침 전문", { rows: 16, help: `회사 개인정보처리방침 전문을 그대로 붙여 넣으세요(${PRIVACY_TEXT_MAX.toLocaleString("ko-KR")}자까지). 넣으면 고객 사이트에 처리방침 화면(/sgl/privacy)이 열리고 고객 사이트 · 문의폼의 화면 아래에 ‘개인정보처리방침’ 링크가, 예약 · 상담 · 가입 · 문의 폼의 개인정보 동의 아래에 ‘개인정보처리방침 보기’ 링크가 생깁니다. 비워 두면 화면과 링크가 닫힙니다. 이 글과 시행일은 관리자와 관리자가 열어 준 계정(설정 › 계정 권한의 ‘개인정보처리방침’)만 고칩니다. 줄 맨 앞의 ‘# ’ 는 큰 제목, ‘## ’ 는 작은 제목, ‘- ’ 는 목록으로 보이고 빈 줄은 문단을 나눕니다. HTML 은 쓰지 않습니다(적으면 글자 그대로 보입니다).` }),
      t(PRIVACY_DATE_FIELD, "시행일", { help: `처리방침 제목 아래에 ‘시행일 …’로 그대로 보이는 한 줄입니다(예: 2027-01-05, ${PRIVACY_DATE_MAX}자까지). 비우면 보이지 않습니다.` }),
    ] },
    { title: "브랜드 · 상담 채널", fields: [t("sgl_brand_name", "브랜드명", { help: "비우면 SGL" }), t("sgl_tel", "고객센터 전화", { help: "비우면 1544-7567" }), t("sgl_hours", "상담 시간", { help: "비우면 평일 09:00~18:00" }), t("sgl_kakao_url", "카카오톡 채널 주소", { help: "https://pf.kakao.com/… 넣으면 상담 버튼이 생깁니다" }), t("sgl_instagram_url", "인스타그램 주소")] },
    { title: "가격 노출", fields: [sel("sgl_price_mode", "판매가 기준", [["direct_first", "여행상품의 실제 판매가 우선, 없으면 마진 판매가"], ["direct_only", "실제 판매가를 적은 날짜만 가격 공개"]]), n("sgl_price_margin", "마진 판매가에 쓸 마진(%)", { help: "비우면 여행상품 마진 중 가장 높은 값" }), sel("sgl_price_round", "올림 단위(원)", [["1000", "1,000원"], ["10000", "10,000원"], ["100", "100원"]])] },
    { title: "예약 조건", fields: [n("sgl_min_people", "최소 인원", { help: "비우면 2명" }), n("sgl_max_people", "온라인 예약 최대 인원", { help: "비우면 8명 · 넘으면 상담으로 안내" }), n("sgl_booking_lead_days", "온라인 예약 마감(출발 며칠 전)", { help: "비우면 7일 · 그보다 임박한 출발일은 상담으로 안내" })] },
    { title: "사업자 정보(화면 아래)", fields: [t("sgl_company", "상호", { help: "비우면 주식회사 에스지엘" }), t("sgl_ceo", "대표자"), t("sgl_biz_no", "사업자등록번호"), t("sgl_tour_license", "관광사업 등록번호"), t("sgl_address", "주소", { full: true })] },
  ] },
  // 업무 에이전트의 AI 채팅. 읽는 곳은 `agent/labels.ts` 의 `agentSettings`. AI 열쇠는 여기 두지 않는다(환경 변수 `ANTHROPIC_API_KEY`). 이 칸(`agent_*`)을 바꾸는 저장은 관리자만(`agent.manage`)
  { id: "agent", label: "에이전트 설정", sections: [
    { title: "AI 채팅", fields: [
      b("agent_chat_on", "AI 채팅 켜기", { full: true, help: "켜면 업무 에이전트 화면에서 AI 에게 말로 물어보고 시킬 수 있습니다. 담당자가 채팅에 적은 글(이름을 적으면 그 이름도)과 문의의 지역 · 날짜 · 금액 · 진행 상태가 AI 사업자(Anthropic)에게 전달됩니다 — 저장된 고객 이름 · 연락처 · 일행 이름 · 여권 정보는 시스템이 보내지 않습니다. 회사 개인정보처리방침(처리 위탁 · 국외 이전)에 맞는지 확인한 뒤 켜세요. 꺼 두어도 브리핑 · 다음 할 일 · 검수는 그대로 씁니다." }),
      b("agent_send_text", "문의 내용 · 비고도 AI 에 보내기", { full: true, help: "켜면 고객이 문의폼에 적은 글과 비고(상담 경과)도 AI 에 보냅니다(전화번호 · 이메일 모양은 가립니다). 답장 초안이 그 문의에 맞게 나오지만, 글 안에 적힌 이름 · 사정이 함께 나갈 수 있습니다. 꺼 두면 AI 는 지역 · 날짜 · 인원 · 금액만 봅니다." }),
      n("agent_daily_max", "하루 한도(번)", { help: "비우면 300번. 1~5000 사이로 적습니다. 모든 계정이 AI 에게 말한 횟수를 합쳐 이 수를 넘으면 그날은 닫힙니다(요금이 쌓이는 것을 막습니다)." }),
      b("agent_convert_on", "요금표 AI 변환 켜기", { full: true, help: "켜면 원가표 › 요금표 변환기에서 이미지 · PDF · 모르는 양식의 엑셀을 AI 가 변환표로 옮깁니다. 올린 파일이 그대로 AI 사업자(국외)에게 전달됩니다 — 요금 확인서에 적힌 거래처 담당자 이름 · 연락처도 함께 나갑니다. 파일은 이 시스템에 저장하지 않고, 옮긴 값은 사람이 확인해 ‘반영’을 눌러야 원가표에 들어갑니다. AI 열쇠가 없으면 켜도 열리지 않습니다. 하루 한도는 AI 채팅과 함께 셉니다." }),
    ] },
  ] },
  // 문의 접수 알림톡. 읽는 곳은 `notify/labels.ts` 의 `alimtalkSettings`. 솔라피 키는 여기 두지 않는다(환경 변수 `SOLAPI_API_KEY` · `SOLAPI_API_SECRET`)
  { id: "notify", label: "알림 설정", sections: [
    { title: "담당자 알림 — 새 문의가 접수되면 담당자에게", fields: [
      b("alimtalk_staff_on", "담당자 알림 보내기", { full: true, help: "켜면 문의폼(/sgl-inquiry) · 고객 사이트 상담 신청 · 외부 문의폼 수신 주소로 문의가 들어올 때마다 아래 번호로 카카오 알림톡을 보냅니다. 고객 이름 · 연락처 · 문의 내용은 메시지에 싣지 않습니다(문의관리에서 확인)." }),
      list("alimtalk_staff_phones", "알림 받을 휴대폰 번호", "한 줄에 하나씩, 10개까지 적습니다(예: 010-1234-5678). 휴대폰 번호가 아닌 줄은 건너뜁니다. 카카오톡을 쓰는 번호여야 알림톡이 도착합니다."),
    ] },
    { title: "고객 접수 확인 — 문의를 남긴 고객에게", fields: [
      b("alimtalk_customer_on", "고객 접수 확인 보내기", { full: true, help: "켜면 문의폼(/sgl-inquiry)으로 문의를 남긴 고객의 휴대폰 번호로 ‘문의가 접수되었습니다’ 알림톡을 보냅니다. 켜져 있고 보낼 준비가 된 동안 문의폼의 개인정보 동의 문구에 알림톡 안내와 발송 대행(솔라피) 위탁 줄이 함께 표시됩니다 — 회사 개인정보처리방침의 위탁 항목에도 적혀 있는지 확인한 뒤 켜세요. 같은 번호에는 10분에 한 번 · 하루 3번까지만 보냅니다." }),
    ] },
    { title: "솔라피 발신 정보", fields: [
      t("alimtalk_pf_id", "발신프로필 ID(pfId)", { help: "솔라피 콘솔 › 카카오 › 채널(발신프로필)에 나오는 값입니다. 비밀값이 아닙니다." }),
      t("alimtalk_sender", "발신번호(선택)", { help: "솔라피에 등록한 발신번호. 문자로 대신 보내지 않으므로 비워 둬도 됩니다. 시험 발송이 발신번호 오류로 실패할 때만 적으세요." }),
      n("alimtalk_daily_max", "하루 발송 한도(건)", { help: "비우면 200건. 1~1000 사이로 적습니다. 담당자 알림 · 고객 접수 확인 · 시험 발송을 합쳐 이 건수를 넘으면 그날은 더 보내지 않습니다." }),
      t("alimtalk_tpl_staff", "담당자 알림 템플릿 ID", { help: "검수가 끝난(승인) 템플릿의 ID. 문안과 변수 이름은 아래 ‘솔라피에 등록할 템플릿 문안’과 같아야 합니다." }),
      t("alimtalk_tpl_customer", "고객 접수 확인 템플릿 ID", { help: "검수가 끝난(승인) 템플릿의 ID." }),
    ] },
  ] },
  { id: "api", label: "API 설정", sections: [
    { title: "운영 모드", fields: [sel("api_mode", "API 모드", [["test", "테스트"], ["live", "운영"]])] },
    { title: "지도 API", fields: [{ name: "google_maps_api_key", label: "Google Maps API Key", type: "password" }, t("naver_map_client_id", "Naver Map Client ID"), { name: "naver_map_client_secret", label: "Naver Map Client Secret", type: "password" }] },
    { title: "카카오 API", fields: [{ name: "kakao_javascript_key", label: "Kakao JavaScript Key", type: "password" }, { name: "kakao_rest_api_key", label: "Kakao REST API Key", type: "password" }] },
    { title: "메일 발송 설정", fields: [t("smtp_host", "SMTP Host"), t("smtp_port", "SMTP Port"), t("smtp_username", "SMTP Username"), { name: "smtp_password", label: "SMTP Password", type: "password" }] },
    // 아래 문자 칸(sms_*)은 캐디스 관리자(PHP)와 맞춘 자리일 뿐 견적 시스템은 읽지 않는다. 알림톡은 ‘알림 설정’ 탭 + 환경 변수로 동작한다
    { title: "문자 / 외부 연동 (견적 시스템에서는 쓰지 않음 — 알림톡은 ‘알림 설정’)", fields: [sel("sms_provider", "SMS Provider", [["none", "사용 안함"], ["solapi", "Solapi"], ["alimtalk", "알림톡"]]), { name: "sms_api_key", label: "SMS API Key", type: "password" }, { name: "sms_api_secret", label: "SMS API Secret", type: "password" }, { name: "external_booking_token", label: "외부 예약 연동 토큰", type: "password" }] },
  ] },
];
export const settingsTabById = (id: string) => SETTINGS_TABS.find((x) => x.id === id);
