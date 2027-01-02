import { handle, json } from "@/lib/api";
import { listFlights } from "@/lib/fares/flights-service";

/** GET /api/flights — 항공편 목록(항공사 코드 · 편명 · 구간 · 시각 · 운임 수집 현황). 저장된 자료가 아니라 수집 노선 · 운임 · 여행상품에서 만든다 */
export const GET = handle(async () => { const items = await listFlights(); return json({ items, count: items.length }); });
