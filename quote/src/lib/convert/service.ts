import type { GolfCourse, Hotel, VehicleRule } from "@/types";
import { matchByName } from "@/lib/excel/import-util";
import { getSettings, golfCourses, hotels, vehicleRules } from "@/lib/masters/service";
import { newId, nowIso } from "@/lib/store/collection";
import { mergeCourse, mergeHotel, mergeVehicle, planItem, type ApplyChoice, type Candidate, type ItemPlan, type RateDoc, type RateKind } from "./rate-doc";

/**
 * 변환표를 원가표에 견주고(미리 보기) 넣는(반영) 서버 모듈. 규칙은 `rate-doc.ts` 의 순수 함수에 있다.
 * 반영은 **고른 기록에 받은 값만** 넣는다 — 이름 · 지역 · 코드 · 받지 않은 날과 기간은 지금 기록 그대로다.
 */
export class ConvertInputError extends Error {}
type Stores = { hotel: Hotel[]; golf: GolfCourse[]; vehicle: VehicleRule[] };
const loadAll = async (): Promise<Stores> => { const [hotel, golf, vehicle] = await Promise.all([hotels().list(), golfCourses().list(), vehicleRules().list()]); return { hotel, golf, vehicle }; };
const slim = (x: { id: string; name: string; region: string; code?: string }): Candidate => ({ id: x.id, name: x.name, region: x.region, ...(x.code ? { code: x.code } : {}) });

/** 이름으로 넣을 기록을 찾는다: 적힌 id → 같은 지역의 이름 맞춤 → 지역을 모르면 모든 지역에서 하나만 맞을 때 */
function findMatch(list: (Hotel | GolfCourse | VehicleRule)[], it: RateDoc["items"][number]) {
  if (it.targetId) { const hit = list.find((x) => x.id === it.targetId); if (hit) return hit; }
  if (it.region) return matchByName(it.name, list, it.region);
  const hits = [...new Set(list.map((x) => x.region))].map((r) => matchByName(it.name, list, r)).filter((x): x is NonNullable<typeof x> => !!x);
  return hits.length === 1 ? hits[0] : null;
}

export interface ConvertPreview { doc: RateDoc; plans: ItemPlan[]; candidates: Record<RateKind, Candidate[]>; regions: string[] }
export async function previewDoc(doc: RateDoc): Promise<ConvertPreview> {
  const [all, settings] = await Promise.all([loadAll(), getSettings()]);
  const holidays = new Set(settings.holidays);
  const plans = doc.items.map((it, i) => { const m = findMatch(all[it.kind], it); return planItem(it, i, m, m ? slim(m) : null, holidays); });
  const sort = (a: Candidate, b: Candidate) => a.region.localeCompare(b.region, "ko") || a.name.localeCompare(b.name, "ko");
  return { doc, plans, candidates: { hotel: all.hotel.map(slim).sort(sort), golf: all.golf.map(slim).sort(sort), vehicle: all.vehicle.map(slim).sort(sort) }, regions: [...new Set([...all.hotel, ...all.golf, ...all.vehicle].map((x) => x.region))].sort((a, b) => a.localeCompare(b, "ko")) };
}

export interface ApplyResult { applied: { kind: RateKind; id: string; name: string; created: boolean }[] }
/** 고른 대상에 반영한다. 하나라도 대상을 찾지 못하면 아무것도 저장하지 않는다 */
export async function applyDoc(doc: RateDoc, choices: ApplyChoice[]): Promise<ApplyResult> {
  const all = await loadAll(), now = nowIso();
  const out = { hotel: new Map<string, Hotel>(), golf: new Map<string, GolfCourse>(), vehicle: new Map<string, VehicleRule>() };
  const applied: ApplyResult["applied"] = [];
  for (const ch of choices) {
    const it = doc.items[ch.index];
    if (!it) throw new ConvertInputError(`변환표에 ${ch.index + 1}번째 줄이 없습니다`);
    const kind = ch.kind;
    const item = { ...it, kind };
    if (ch.create) {
      const region = (ch.region ?? it.region ?? "").trim();
      if (!region) throw new ConvertInputError(`‘${it.name}’을 새로 만들 지역을 골라 주세요`);
      if (kind === "hotel") { const id = newId("hotel"); out.hotel.set(id, { ...mergeHotel(null, item, region), id, updatedAt: now }); applied.push({ kind, id, name: it.name, created: true }); }
      else if (kind === "golf") { const id = newId("golf"); out.golf.set(id, { ...mergeCourse(null, item, region), id, updatedAt: now }); applied.push({ kind, id, name: it.name, created: true }); }
      else { const id = newId("veh"); out.vehicle.set(id, { ...mergeVehicle(null, item, region), id, updatedAt: now }); applied.push({ kind, id, name: it.name, created: true }); }
      continue;
    }
    if (!ch.targets.length) throw new ConvertInputError(`‘${it.name}’을 넣을 기록을 골라 주세요`);
    for (const id of ch.targets) {
      // 같은 기록에 여러 줄을 넣으면 앞 줄의 결과 위에 이어 넣는다
      if (kind === "hotel") { const cur = out.hotel.get(id) ?? all.hotel.find((x) => x.id === id); if (!cur) throw new ConvertInputError(`‘${it.name}’을 넣을 호텔을 찾지 못했습니다`); out.hotel.set(id, { ...mergeHotel(cur, item, cur.region), id, updatedAt: now }); applied.push({ kind, id, name: cur.name, created: false }); }
      else if (kind === "golf") { const cur = out.golf.get(id) ?? all.golf.find((x) => x.id === id); if (!cur) throw new ConvertInputError(`‘${it.name}’을 넣을 골프장을 찾지 못했습니다`); out.golf.set(id, { ...mergeCourse(cur, item, cur.region), id, updatedAt: now }); applied.push({ kind, id, name: cur.name, created: false }); }
      else { const cur = out.vehicle.get(id) ?? all.vehicle.find((x) => x.id === id); if (!cur) throw new ConvertInputError(`‘${it.name}’을 넣을 차량 규칙을 찾지 못했습니다`); out.vehicle.set(id, { ...mergeVehicle(cur, item, cur.region), id, updatedAt: now }); applied.push({ kind, id, name: cur.name, created: false }); }
    }
  }
  if (out.hotel.size) await hotels().upsertMany([...out.hotel.values()]);
  if (out.golf.size) await golfCourses().upsertMany([...out.golf.values()]);
  if (out.vehicle.size) await vehicleRules().upsertMany([...out.vehicle.values()]);
  return { applied };
}
