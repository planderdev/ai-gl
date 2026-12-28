/**
 * 기존 운영 사이트(sgl72.kr)의 상품을 상품군 + 여행상품(현지착 — 예전 이름 ‘원가표’)으로 옮긴다. 자료는 `scripts/data/sgl72-budget.json`(사람이 정리한 파일)에서 읽는다.
 *
 *   npx tsx scripts/import-sgl72.ts --to http://localhost:3000                 # 미리 보기(아무것도 저장하지 않는다)
 *   npx tsx scripts/import-sgl72.ts --to https://ai-gl.vercel.app --apply      # 저장. 이미 있는 상품은 건너뛴다
 *   … --apply --update                                                        # 이미 있는 상품도 자료 파일의 값으로 다시 쓴다(관리자에서 고친 값이 사라진다)
 *
 * 열쇠는 환경 변수 CRAWLER_API_KEY, 없으면 `.data/.crawler-api-key` 파일에서 읽고 화면에 찍지 않는다.
 * - 날짜별 요금은 ‘실제 판매가’로 넣고, 요금이 없는 날은 표에서 뺀다(hidden) → 고객에게 자료에 있는 출발일만 보인다.
 * - 골프장을 정해 두지 않는다(여행상품의 골프장 칸은 비우고 고객용 문구만 적는다). 골프 · 차량 원가가 비어 있으므로 관리자에 보이는 마진은 실제가 아니다 — 비고에 적어 둔다.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { CareFee, Hotel, Product, ProductGroup, RowOverride } from "../src/types";
import { addDays, eachDate } from "../src/lib/pricing/date";

type Leg = [flightNo: string, origin: string, destination: string, dep: string, arr: string];
interface Item {
  code: number; title: string; region: string; nights: number; plan: number[]; stays: [hotelId: string, nights: number][];
  flight: { airline: string; out: Leg; in: Leg }; pax: number | null; care: [krw: number, pay: CareFee["pay"]]; course: string;
  summary: string; desc: string; high: string[]; inc: string[]; notes: string[]; photos: string[]; dates: Record<string, number>;
}

/** 단가 화면에 아직 없는 호텔. 단가를 모르므로 0 으로 넣고 메모에 적는다 */
const NEW_HOTELS = [{ id: "hotel-넘버원-다카마쓰", name: "넘버원 다카마쓰", region: "다카마쓰", nightlyRates: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }, memo: "단가 미입력 — 기존 사이트 상품을 옮기며 이름만 등록" }];

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const apply = args.includes("--apply"), update = args.includes("--update");
const base = opt("--to")?.replace(/\/$/, "");
const key = process.env.CRAWLER_API_KEY?.trim() || readFileSync(path.join(process.cwd(), ".data/.crawler-api-key"), "utf8").trim();

async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`${base}${url}`, { method, headers: { "x-api-key": key, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json() as Promise<T>;
}
const leg = ([flightNo, origin, destination, dep, arr]: Leg) => ({ flightNo, origin, destination, dep, arr });
const photo = (name: string) => `/sgl-photos/${name}.webp`;

function build(x: Item, i: number, rate: number, margins: number[]) {
  const days = Object.keys(x.dates).sort(), from = days[0], to = days[days.length - 1];
  const overrides: Record<string, RowOverride> = {};
  for (const d of eachDate(from, to)) overrides[d] = x.dates[d] ? { directSalePrice: x.dates[d].toLocaleString("en-US") } : { hidden: true };
  const group: Partial<ProductGroup> & { id: string } = {
    id: `grp-sgl72-${x.code}`, name: `${x.title} (기존 사이트 ${x.code})`, country: "일본", region: x.region, summary: x.summary, sortOrder: 20 + i,
    publicStatus: "publish", publicTitle: x.title, publicImage: photo(x.photos[0]), publicGallery: x.photos.slice(1).map(photo), publicDescription: x.desc, publicHighlights: x.high,
  };
  const product: Omit<Product, "createdAt" | "updatedAt"> = {
    id: `prd-sgl72-${x.code}`, name: `${x.title} ${x.nights}박${x.nights + 1}일`, groupId: group.id, saleType: "land", ...(x.pax ? { paxBasis: x.pax } : {}), region: x.region, airline: x.flight.airline,
    outbound: leg(x.flight.out), inbound: leg(x.flight.in), nights: x.nights, golfPlan: x.plan,
    hotelId: x.stays[0][0], ...(x.stays.length > 1 ? { stays: x.stays.map(([hotelId, nights]) => ({ hotelId, nights })) } : {}),
    golfCourseIds: [], vehicleRuleId: "", note: `기존 사이트(sgl72.kr) ${x.code} 상품을 옮김 — 골프 · 차량 원가 미입력이라 표의 마진은 실제가 아님`,
    ...(x.course ? { publicCourse: x.course } : {}), publicIncludes: x.inc, ...(x.notes.length ? { publicNotes: x.notes } : {}), careFee: { krw: x.care[0], pay: x.care[1] },
    exchangeRate: rate, margins, dateFrom: from, dateTo: to, groupFares: {}, groupTaxByMonth: {}, overrides,
  };
  return { group, product };
}

async function main() {
  if (!base) throw new Error("--to 주소가 필요합니다(예: --to http://localhost:3000)");
  const { items } = JSON.parse(readFileSync(path.join(process.cwd(), "scripts/data/sgl72-budget.json"), "utf8")) as { items: Item[] };
  const [settings, hotels, groups, products] = await Promise.all([
    api<{ exchangeRate: number; margins: number[] }>("GET", "/api/settings"), api<{ items: Hotel[] }>("GET", "/api/hotels"),
    api<{ items: ProductGroup[] }>("GET", "/api/product-groups"), api<{ items: Product[] }>("GET", "/api/products"),
  ]);
  const known = new Set(hotels.items.map((h) => h.id)), adding = NEW_HOTELS.filter((h) => !known.has(h.id));
  const missing = [...new Set(items.flatMap((x) => x.stays.map(([id]) => id)))].filter((id) => !known.has(id) && !adding.some((h) => h.id === id));
  if (missing.length) throw new Error(`등록되지 않은 호텔: ${missing.join(", ")}`);
  console.log(`${apply ? "저장" : "미리 보기"} → ${base}`);
  for (const h of adding) { console.log(`+ 호텔 ${h.name}`); if (apply) await api("POST", "/api/hotels", h); }
  const tomorrow = addDays(new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10), 1);
  for (const [i, x] of items.entries()) {
    const { group, product } = build(x, i, settings.exchangeRate, settings.margins);
    const hasGroup = groups.items.some((g) => g.id === group.id), hasProduct = products.items.some((p) => p.id === product.id);
    const ahead = Object.entries(x.dates).filter(([d]) => d >= tomorrow), low = Math.min(...ahead.map(([, p]) => p));
    const act = hasProduct ? (update ? "고침" : "건너뜀") : "추가";
    console.log(`${act} ${x.code} ${x.title} · ${x.region} · ${x.nights}박 ${x.plan.reduce((a, b) => a + b, 0)}홀 · 출발 ${ahead.length}일 · ${ahead.length ? `${low.toLocaleString("ko-KR")}원~` : "남은 날 없음"}`);
    if (!apply) continue;
    if (!hasGroup || update) await api("POST", "/api/product-groups", group);
    if (!hasProduct) await api("POST", "/api/products", product);
    else if (update) await api("PATCH", `/api/products/${encodeURIComponent(product.id)}`, { publicCourse: "", publicNotes: [], stays: [], paxBasis: null, ...product, id: undefined });
  }
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
