import { PROVIDERS } from "@/lib/crawler/providers";
import { products } from "@/lib/products/service";
import { fares } from "./service";
import { buildFlights, type FlightInfo } from "./flights";

/** 항공편 목록 — 수집 노선 · 운임 · 여행상품에서 만든다(저장하지 않는다) */
export async function listFlights(): Promise<FlightInfo[]> {
  const [fs, ps] = await Promise.all([fares().list(), products().list()]);
  return buildFlights(fs, ps, PROVIDERS.flatMap((p) => p.routes.map((r) => ({ ...r, label: p.label }))));
}
