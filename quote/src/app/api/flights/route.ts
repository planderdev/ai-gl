import { fail, handle, json } from "@/lib/api";
import { FlightInputError, listFlights, removeFlightNote, saveFlightNote } from "@/lib/fares/flights-service";

/** GET /api/flights — 항공편 목록(항공사 코드 · 편명 · 구간 · 시각 · 운임 수집 현황). 수집 노선 · 운임 · 여행상품과 담당자가 적은 시각에서 만든다 */
export const GET = handle(async () => { const items = await listFlights(); return json({ items, count: items.length }); });

/** PUT /api/flights { flightNo, dep, arr, origin?, destination?, pair? } — 편의 시각을 적는다(목록에 없는 편은 구간과 함께 더한다). 시각을 비우면 적은 값을 지운다 */
export const PUT = handle(async (req: Request) => {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("invalid_json", 400);
  try { return json({ ok: true, ...(await saveFlightNote(body)) }); }
  catch (e) { if (e instanceof FlightInputError) return fail(e.message, 400); throw e; }
});

/** DELETE /api/flights?flightNo=LJ385 — 직접 적은 값(시각 · 직접 더한 편)을 지운다. 운임 · 여행상품은 건드리지 않는다 */
export const DELETE = handle(async (req: Request) => { await removeFlightNote(new URL(req.url).searchParams.get("flightNo") ?? ""); return json({ ok: true }); });
