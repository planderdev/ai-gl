import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { airlineName } from "@/lib/format";
import type { Surcharge } from "./labels";

/**
 * 유류할증료 · 교통편 기준 자료 읽기(부가정보 › 유류할증료 · 교통편, 저장은 CMS 컬렉션 `fuel-surcharges` · `carriers`).
 * 여기서는 읽기만 한다 — 등록 · 수정 · 삭제는 `/api/cms/<컬렉션>` 이 한다.
 */
const s = (v: unknown) => (v == null ? "" : String(v).trim());
const code = (v: unknown) => s(v).toUpperCase();
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(s(v)) ? s(v).slice(0, 10) : "");
const won = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n) : 0; };

export async function listSurcharges(): Promise<Surcharge[]> {
  const c = collectionById("fuel-surcharges");
  const items = c ? await listItems(c) : [];
  return items.map((x) => ({
    id: x.id, airline: code(x.airline), region: s(x.region), origin: code(x.origin), arrive: code(x.arrive), leave: code(x.leave),
    start: day(x.start_date), end: day(x.end_date), basis: s(x.basis) === "oneway" ? "oneway" as const : "round" as const,
    fuelKrw: won(x.fuel_krw), taxKrw: won(x.tax_krw), memo: s(x.memo), active: s(x.status) !== "inactive", updatedAt: s(x.updated_at),
  }));
}

/** 항공사 코드 → 이름. 교통편에 적은 이름이 먼저고, 없으면 원가표가 쓰는 이름표, 그것도 없으면 코드 그대로 */
export async function carrierNames(): Promise<(code: string) => string> {
  const c = collectionById("carriers");
  const items = c ? await listItems(c).catch(() => []) : [];
  const m = new Map(items.filter((x) => code(x.code) && s(x.name)).map((x) => [code(x.code), s(x.name)]));
  return (k: string) => m.get(k.toUpperCase()) ?? airlineName(k);
}
