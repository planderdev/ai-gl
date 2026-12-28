/**
 * SGL VIP 가입 신청 랜딩(/sgl-vip — 2026-12-28 전에는 사전신청) 공용 상수·순수 함수. 클라이언트에서도 import 하므로 서버 전용 모듈을 넣지 않는다.
 * 일시는 모두 한국시간(KST, UTC+9) 기준이며 내부 값은 epoch ms.
 */
import type { VipBenefit } from "@/types";

const KST_MS = 9 * 3600_000;
const DAY_MS = 86_400_000;

/** 광고 기준 "12월 26일 오픈". 오픈 시각은 정해지지 않아 D-Day 표시에만 쓴다 */
export const VIP_OPEN_AT = Date.UTC(2026, 11, 26) - KST_MS;
/** 첫 혜택은 11/1 광고로 공개됐으므로 페이지의 다음 공개는 11/8(일)부터 센다 */
const FIRST_NEXT_REVEAL_AT = Date.UTC(2026, 10, 8) - KST_MS;

export const VIP_ANNUAL_FEE = "10만원";
export const VIP_SUPPORT_TEL = "1544-7567";
export const VIP_REGIONS = ["벳부", "다카마쓰", "마쓰야마", "후지", "미야자키", "삿포로"] as const;
/** 동의 문구를 바꾸면 함께 올린다(신청 건에 어떤 문구로 동의했는지 남는다) */
export const VIP_CONSENT_VERSION = "2026-12-28.1"; // 이용 목적: 사전신청 접수 · 오픈 안내 → 가입 신청 접수 · 연회비 안내

/**
 * 인스타그램 릴스로 공개된 혜택(1탄 11/1, 2탄 11/8, 3탄 11/14, 4탄 11/22, 5탄 11/29, 6탄 12/6, 7탄 12/13, 8탄 12/25 오픈 안내 릴스). CMS(vip-benefits)의 기본 항목이라
 * 스토어에 없어도 랜딩·관리자에 보이고, 관리자에서 저장하면 스토어 값이 우선한다. reveal_at 은 릴스 게시 시각.
 */
export const VIP_ANNOUNCED_BENEFITS: VipBenefit[] = [
  {
    id: "benefit-1",
    sort_order: 1,
    status: "publish",
    reveal_at: "2026-11-01T00:00",
    title: "벳부골프클럽 2인 단독 라운딩",
    highlight: "1년 내내 추가요금 면제",
    items: [
      "벳부골프클럽 내 호텔 온천골프, 매일 9홀 추가 특전",
      "18홀·27홀 모두 적용",
    ],
    before_text: "2인 라운딩 시 18홀·27홀 1인 2만원 추가요금",
    after_text: "추가요금 0원",
    note: "1년 동안 10박을 이용하면 1인 20만원을 아낄 수 있어요. 연회비 10만원의 두 배예요.",
    image: "/sgl-vip/two-round.jpg",
    image_alt: "두 사람이 탄 카트가 페어웨이를 달리는 모습",
  },
  {
    id: "benefit-2",
    sort_order: 2,
    status: "publish",
    reveal_at: "2026-11-08T18:57",
    title: "다카마쓰 골프여행 갈 때마다",
    highlight: "석식과 사누키 우동 무료",
    items: [
      "‘이쇼노쇼’ 석식 1회 무료 · 해물 가마솥밥과 사시미 세트",
      "원조 사누키 우동 1회 무료",
      "명문 사카이데CC, 세토내해를 바라보는 다카마쓰CC 지정 포함",
      "라운딩 후 가와라마치(시내) 하차까지",
    ],
    image: "/sgl-vip/takamatsu-dinner.jpg",
    image_alt: "가마솥밥, 사시미, 튀김이 차려진 석식 상차림",
  },
  {
    id: "benefit-3",
    sort_order: 3,
    status: "publish",
    reveal_at: "2026-11-14T19:58",
    title: "항공 포함 패키지 선택 시",
    highlight: "10만원 즉시 할인",
    items: [
      "일본 모든 지역 항공 포함 패키지에 1회 적용",
      "가입하는 즉시 할인과 무료 혜택 이용",
      "벳부·마쓰야마·다카마쓰·미야자키·삿포로 등 지역별 무료 혜택도 함께",
    ],
    note: "연회비 페이백 혜택이에요. 항공 포함 패키지를 한 번만 이용해도 연회비 10만원만큼 돌려받아요.",
    image: "/sgl-vip/kagoshima-view.jpg",
    image_alt: "가고시마 골프장에서 바라본 사쿠라지마",
  },
  {
    id: "benefit-4",
    sort_order: 4,
    status: "publish",
    reveal_at: "2026-11-22T05:00",
    title: "제주 라헨느 골프 & 리조트 1박 2일",
    highlight: "주중 1인 4만원 할인",
    items: [
      "37평형 4인실 리조트 1박 · 트윈룸 2개, 욕실 2개, 거실, 키친",
      "36홀 그린피, 조식, 커피 포함",
      "렌터카 36시간과 보험까지",
    ],
    before_text: "홈페이지 공지가 주중 1인 28.9만원",
    after_text: "주중 1인 24.9만원",
    note: "1년 내내 VIP 회원 전용 특가로 운영해요(연휴 기간 제외). 적힌 금액은 12월 요금이고, SGL 카카오톡 채널 고객 특가(26.9만원)보다도 2만원 더 저렴해요.",
    image: "/sgl-vip/jeju-laheune.jpg",
    image_alt: "제주 라헨느 골프장의 그린과 오름이 보이는 풍경",
  },
  {
    id: "benefit-5",
    sort_order: 5,
    status: "publish",
    reveal_at: "2026-11-29T05:00",
    title: "후지산 설산뷰 당일치기 골프",
    highlight: "1인 5만원 할인",
    items: [
      "도쿄 시내 원하는 곳에서 전용 차량으로 왕복 송영",
      "눈 덮인 후지산을 바라보며 18홀",
      "설산뷰는 10월 말부터 6월 말까지 · 4·5월은 골프 최고 시즌",
    ],
    before_text: "1인 31.9만원",
    after_text: "1인 26.9만원부터",
    note: "1년 내내 VIP 회원 전용 특가로 운영해요(연휴 기간 제외). 4인이 함께 가면 20만원이 할인돼요. SGL 카카오톡 채널 고객가는 29.9만원부터예요.",
    image: "/sgl-vip/fuji-snow.jpg",
    image_alt: "단풍 든 숲 너머로 보이는 눈 덮인 후지산",
  },
  {
    id: "benefit-6",
    sort_order: 6,
    status: "publish",
    reveal_at: "2026-12-06T05:00",
    title: "삿포로 3박 54홀 항공 포함 패키지",
    highlight: "1인 5만원 추가 할인",
    items: [
      "스스키노 시내 한복판에서 3박",
      "3색 54홀 라운딩과 미식 여행",
      "5~9월, 시원한 여름 골프의 성지",
    ],
    note: "첫 항공 포함 패키지 10만원 할인(세 번째 혜택)과 함께 받으면 1인 최대 15만원까지 할인돼요. 삿포로 시내 골프 상품은 1월 말에 오픈해요.",
    image: "/sgl-vip/sapporo-course.jpg",
    image_alt: "벙커와 그린이 펼쳐진 삿포로 골프장",
  },
  {
    id: "benefit-7",
    sort_order: 7,
    status: "publish",
    reveal_at: "2026-12-13T07:27",
    title: "벳부 온천 골프 7박 항공 포함 패키지",
    highlight: "10만원 할인에 2인 추가금 면제",
    items: [
      "인천–기타큐슈 왕복 항공 · 전 일정 송영",
      "벳부골프클럽 내 호텔 5박 · 조식 포함",
      "126홀 또는 135홀, 카트 페어웨이 진입",
      "숙박객 전용 노천온천 무제한 이용",
      "벳부 시내 카메노이 호텔 2박 · 조식 포함",
    ],
    before_text: "2인 단독 라운딩 시 10만원 추가",
    after_text: "둘이서도 119.9만원부터",
    note: "10만원 할인은 세 번째 혜택이에요. 첫 항공 포함 패키지를 이용할 때 연회비만큼 할인돼요.",
    image: "/sgl-vip/beppu-course.jpg",
    image_alt: "울창한 숲으로 둘러싸인 벳부골프클럽의 그린과 벙커",
  },
  {
    id: "benefit-8",
    sort_order: 8,
    status: "publish",
    reveal_at: "2026-12-25T19:00",
    title: "도쿄 5성급, 친잔소 도쿄 호텔",
    highlight: "얼리버드 10% 할인",
    items: [
      "도쿄돔보다 넓은 정원을 품은 5성급 호텔",
      "91일 전에 미리 예약하면 10% 할인",
    ],
    image: "/sgl-vip/chinzanso-tokyo.jpg",
    image_alt: "정원과 연못에 둘러싸인 친잔소 도쿄 호텔",
  },
];

export const normalizePhone = (v: string) => v.replace(/\D/g, "");
export const isValidPhone = (digits: string) => /^01[016789]\d{7,8}$/.test(digits);
export function formatPhone(v: string) {
  const d = normalizePhone(v).slice(0, 11);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  const mid = d.length === 11 ? 7 : 6;
  return `${d.slice(0, 3)}-${d.slice(3, mid)}-${d.slice(mid)}`;
}
/** "@id", "instagram.com/id/" 처럼 입력해도 아이디만 남긴다 */
export const normalizeInstagram = (v: string) => v.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?].*$/, "").replace(/^@/, "");
export const isValidInstagram = (id: string) => /^[A-Za-z0-9._]{0,30}$/.test(id);

/**
 * 다음 공개일(매주 일요일, 그날 0시 KST). 시각은 정하지 않고 일요일 중 릴스와 함께 공개하므로, 오늘이 일요일이면
 * 새 혜택이 올라오기 전까지 오늘을 가리킨다. 마지막 혜택이 그 일요일 전에 당겨 공개됐으면(3탄은 토요일 밤) 그 주 몫으로 보고
 * 다음 주로 넘긴다. 오픈 이후로 넘어가면 null
 */
export function nextRevealAt(now: number, lastRevealAt = -Infinity): number | null {
  const midnight = Math.floor((now + KST_MS) / DAY_MS) * DAY_MS;
  const sunday = midnight + ((7 - new Date(midnight).getUTCDay()) % 7) * DAY_MS;
  let at = Math.max(sunday - KST_MS, FIRST_NEXT_REVEAL_AT);
  if (at - lastRevealAt < 3.5 * DAY_MS) at += 7 * DAY_MS;
  return at < VIP_OPEN_AT ? at : null;
}

export const dDayOf = (now: number) => Math.round((VIP_OPEN_AT + KST_MS) / DAY_MS) - Math.floor((now + KST_MS) / DAY_MS);
export const dDayLabel = (d: number) => (d > 0 ? `D-${d}` : d === 0 ? "D-DAY" : "OPEN");

/** CMS 의 "2026-11-08T19:00" 값을 KST 로 해석. 값이 없거나 잘못되면 NaN */
export const parseKst = (s: unknown) => (typeof s === "string" && s ? new Date(`${s.trim().replace(" ", "T").slice(0, 16)}:00+09:00`).getTime() : NaN);

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
/** "12월 6일 (일)" */
export function formatKstDate(ms: number) {
  const d = new Date(ms + KST_MS);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WEEKDAYS[d.getUTCDay()]})`;
}

const ORDINALS = ["첫", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"];
export const ordinalLabel = (n: number) => `${ORDINALS[n - 1] ?? n} 번째`;
