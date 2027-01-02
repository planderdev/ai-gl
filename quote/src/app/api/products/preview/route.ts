import { fail, handle, json, parseBody } from "@/lib/api";
import { computeQuote } from "@/lib/pricing/engine";
import { parseDate } from "@/lib/pricing/date";
import { buildContext } from "@/lib/products/service";
import { productSchema } from "@/lib/schemas";
import type { Product } from "@/types";

const MAX_DAYS = 400;
/**
 * POST — 저장하지 않고, 보낸 구성(현지착/항공 · 지역 · 호텔 · 골프장 · 이동 · 기간)의 **일자별 원가표**를 계산해 돌려준다(2027-01-02 사용자 요청).
 * 계산은 저장된 여행상품과 같은 함수(`computeQuote`)다 — 여기서 본 값이 저장 뒤의 표와 같다.
 */
export const POST = handle(async (req: Request) => {
  const r = await parseBody(req, productSchema);
  if ("error" in r) return r.error;
  const d = r.data;
  if (d.dateFrom > d.dateTo) return fail("출발일의 시작이 끝보다 늦습니다", 400);
  if ((parseDate(d.dateTo).getTime() - parseDate(d.dateFrom).getTime()) / 86400000 > MAX_DAYS) return fail(`미리 보기는 출발일 ${MAX_DAYS}일까지 됩니다. 기간을 줄여 주세요.`, 400);
  const p = { ...d, id: "preview", createdAt: "", updatedAt: "" } as unknown as Product;
  const ctx = await buildContext(p);
  const rows = computeQuote(p, ctx).map((x) => ({
    date: x.date, weekday: x.weekdayLabel, returnDate: x.returnDate,
    hotelJpy: x.hotelJpy, golfJpy: x.golfJpy, vehicleKrw: x.vehicleKrw, extrasKrw: x.extrasKrw, air: x.airIndiv,
    cost: x.costIndiv, sales: x.salesIndiv,
    hotel: x.breakdown.hotelNights.map((n) => n.jpy), golf: x.breakdown.golfRounds.map((g) => ({ course: g.courseName, holes: g.holes, jpy: g.jpy, dayType: g.dayType, style: g.style ?? "" })),
  }));
  const missing = [...(d.hotelId && !ctx.hotel ? ["호텔"] : []), ...(d.golfCourseIds.length !== ctx.courses.length ? ["골프장"] : []), ...(d.vehicleRuleId && !ctx.vehicle ? ["차량 규칙"] : [])];
  return json({ rows, land: d.saleType === "land", margins: d.margins, exchangeRate: d.exchangeRate, missing });
});
