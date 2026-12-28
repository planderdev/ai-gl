import { regionInfo, type PublicDeparture, type PublicPackage, type PublicSheet } from "@/lib/sgl/config";
import { regionEmblem, type EmblemName } from "./emblems";

/**
 * 홈의 테마 줄과 출발 티켓이 쓰는 계산(순수 함수). 고객에게 내려온 상품 정보(Public*)에서만 만든다 —
 * 평점 · 추천처럼 데이터에 없는 말을 테마로 지어내지 않는다.
 */
export interface Theme {
  key: string;
  label: string;
  emblem: EmblemName;
  title: string;
  sub: string;
  /** 지역 테마만: 검색 칸의 여행지와 같은 값 */
  region?: string;
  /** 여행상품(일정) 하나가 이 테마에 드는지. price 는 견줄 1인 요금(날짜를 골랐으면 그 날의 요금) */
  test: (s: PublicSheet, price: number | null) => boolean;
}

const BUDGET = 1_000_000, BUDGET_LOW = 500_000;
/** 골프장이 정해지지 않은 일정은 ‘○○ 지역 골프장’으로 내려온다(lib/sgl/catalog.ts 의 publicOutline) */
const named = (s: PublicSheet) => s.rounds.map((r) => r.course).filter((c) => !c.endsWith("지역 골프장"));

/** 지역이 아닌 테마(조건). 홈 주제 구역(사이트관리 › 홈 주제 구역)의 ‘조건’도 이 목록의 key 로 고른다 — key 를 바꾸거나 빼면 그 조건을 쓰던 구역이 홈에서 빠진다 */
export const THEME_CONDITIONS: Theme[] = [
  { key: "air", label: "항공 포함", emblem: "plane", title: "항공까지 포함한 골프여행", sub: "왕복 항공권이 1인 요금에 들어 있어요", test: (s) => s.saleType === "air" },
  { key: "land", label: "현지 합류", emblem: "bag", title: "현지에서 합류하는 여행", sub: "항공권은 직접 준비하고 현지에서 일정을 시작해요", test: (s) => s.saleType === "land" },
  { key: "budget-50", label: "50만원 이하", emblem: "coins", title: "50만원 이하 여행", sub: "1인 요금이 50만원을 넘지 않는 출발일이 있어요. 현지 케어비가 따로 있는 상품은 요금 옆에 적어 두었어요", test: (_, price) => price != null && price <= BUDGET_LOW },
  { key: "budget", label: "100만원 이하", emblem: "won", title: "100만원 이하 여행", sub: "1인 요금이 100만원을 넘지 않는 출발일이 있어요", test: (_, price) => price != null && price <= BUDGET },
  { key: "free", label: "자유여행", emblem: "camera", title: "골프 없이 떠나는 자유여행", sub: "라운드 없이 숙소와 이동만 준비해 드려요", test: (s) => s.holes === 0 },
  { key: "first-day", label: "첫날부터 라운드", emblem: "sunrise", title: "첫날부터 라운드하는 골프여행", sub: "도착한 날 바로 첫 라운드를 시작해요", test: (s) => s.rounds.some((r) => r.day === 1) },
  { key: "last-day", label: "마지막 날도 라운드", emblem: "sunset", title: "마지막 날도 라운드하는 골프여행", sub: "돌아오는 날에도 라운드가 들어 있어요", test: (s) => s.rounds.some((r) => r.day === s.nights + 1) },
  { key: "courses", label: "매번 다른 코스", emblem: "courses", title: "매번 다른 코스를 도는 골프여행", sub: "라운드마다 골프장이 달라요", test: (s) => s.rounds.length > 1 && new Set(named(s)).size === s.rounds.length },
  { key: "72h", label: "72홀 이상", emblem: "score", title: "72홀 이상 골프여행", sub: "라운드를 넉넉하게 넣은 일정이에요", test: (s) => s.holes >= 72 },
  { key: "spa", label: "온천 · 스파 숙소", emblem: "inn", title: "온천 · 스파 숙소에 묵는 여행", sub: "온천이나 스파가 있는 숙소에 묵어요", test: (s) => s.stays.some((x) => /온천|스파|료칸/.test(x.hotel)) },
];

/** 이 테마에 드는 상품인지(날짜를 고르기 전 기준) */
const fits = (t: Theme, p: PublicPackage) => p.sheets.some((s) => t.test(s, s.minPrice));

/** 지금 상품으로 고를 수 있는 테마. 고르면 목록이 달라지는 것만 남긴다(모두 들거나 하나도 들지 않는 테마는 뺀다) */
export function themesOf(packages: PublicPackage[]): Theme[] {
  const regions = [...new Set(packages.map((p) => p.region))];
  return [
    ...(regions.length > 1 ? regions.map((r): Theme => ({ key: `region:${r}`, label: r, emblem: regionEmblem(r), title: `${r} 골프여행`, sub: regionInfo(r).blurb, region: r, test: () => true })) : []),
    ...THEME_CONDITIONS.filter((t) => { const n = packages.filter((p) => fits(t, p)).length; return n > 0 && n < packages.length; }),
  ];
}

export interface TicketPick { pkg: PublicPackage; sheet: PublicSheet; dep: PublicDeparture & { p: number } }
/**
 * 상품마다 · 달마다 1인 요금이 가장 낮은 출발일 하나(온라인으로 예약할 수 있는 날만, 요금이 같으면 이른 날)를 고르고,
 * 한 달에 요금이 낮은 상품 `perMonth` 개까지만 남긴다 — 상품이 많아도 가까운 달만으로 줄이 차지 않게.
 * 자유여행(라운드 없음)은 한 달에 하나까지만 — 요금이 낮아 골프 상품을 밀어낸다. 날짜순
 */
export function monthlyLows(packages: PublicPackage[], perMonth = 3, limit = 12): TicketPick[] {
  const best = new Map<string, TicketPick>();
  for (const pkg of packages) for (const sheet of pkg.sheets) for (const d of sheet.departures) {
    if (d.s !== "o" || d.p == null) continue;
    const key = `${d.d.slice(0, 7)}|${pkg.id}`, cur = best.get(key);
    if (!cur || d.p < cur.dep.p || (d.p === cur.dep.p && d.d < cur.dep.d)) best.set(key, { pkg, sheet, dep: { ...d, p: d.p } });
  }
  const months = new Map<string, TicketPick[]>();
  for (const t of [...best.values()].sort((a, b) => a.dep.p - b.dep.p || a.dep.d.localeCompare(b.dep.d))) {
    const m = t.dep.d.slice(0, 7), list = months.get(m) ?? [];
    if (list.length < perMonth && (t.sheet.holes > 0 || !list.some((x) => x.sheet.holes === 0))) months.set(m, [...list, t]);
  }
  return [...months.values()].flat().sort((a, b) => a.dep.d.localeCompare(b.dep.d) || a.dep.p - b.dep.p).slice(0, limit);
}
