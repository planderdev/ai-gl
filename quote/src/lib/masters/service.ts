import type { GolfCourse, Hotel, Settings, VehicleRule } from "@/types";
import { collection, nowIso, readDoc, readDocForSave, writeDoc } from "@/lib/store/collection";
import { JP_HOLIDAYS_DEFAULT } from "./holidays";

export const hotels = () => collection<Hotel>("hotels");
export const golfCourses = () => collection<GolfCourse>("golf-courses");
export const vehicleRules = () => collection<VehicleRule>("vehicle-rules");

const DEFAULT_SETTINGS: Settings = { exchangeRate: 9.2, margins: [0.15, 0.2], holidays: JP_HOLIDAYS_DEFAULT, updatedAt: "" };
export const getSettings = () => readDoc<Settings>("settings", DEFAULT_SETTINGS);
/** 편집 · 저장의 바탕으로 쓸 설정. 읽지 못하면 던진다(기본 환율 · 마진 · 공휴일이 저장돼 있던 값을 덮지 않게) */
export const getSettingsForSave = () => readDocForSave<Settings>("settings", DEFAULT_SETTINGS);
export const saveSettings = async (patch: Partial<Settings>) => writeDoc("settings", { ...(await getSettingsForSave()), ...patch, updatedAt: nowIso() });
