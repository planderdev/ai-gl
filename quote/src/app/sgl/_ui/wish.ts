"use client";
import { useSyncExternalStore } from "react";

/**
 * 찜 목록 · 최근 본 상품(브라우저에만 저장 — 서버 · 회원 기록에 올리지 않는다). 카드와 상세의 하트, 마이페이지의 목록이 같은 값을 본다.
 * 저장소를 쓸 수 없는 환경(사생활 보호 모드)에서는 화면에서만 유지한다.
 */
const WISH = "sgl-wish", RECENT = "sgl-recent", RECENT_MAX = 12;
const listeners = new Set<() => void>();
const memory: Record<string, string | undefined> = {};
const read = (key: string) => { if (memory[key] != null) return memory[key]!; try { return window.localStorage.getItem(key) ?? "[]"; } catch { return "[]"; } };
const write = (key: string, next: string) => { try { window.localStorage.setItem(key, next); memory[key] = undefined; } catch { memory[key] = next; } listeners.forEach((fn) => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); window.addEventListener("storage", fn); return () => { listeners.delete(fn); window.removeEventListener("storage", fn); }; };
const parse = (raw: string): string[] => { try { const v: unknown = JSON.parse(raw); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; } };
/** 서버 렌더 · 첫 그림에서는 빈 목록(브라우저 값은 그 뒤에 읽는다 — 서버와 어긋나지 않게) */
const useIds = (key: string) => parse(useSyncExternalStore(subscribe, () => read(key), () => "[]"));

export function useWish(id: string): [boolean, () => void] {
  const ids = useIds(WISH);
  const liked = ids.includes(id);
  return [liked, () => write(WISH, JSON.stringify(liked ? ids.filter((x) => x !== id) : [...ids, id]))];
}
/** 찜한 상품의 id(찜한 순서) */
export const useWishIds = () => useIds(WISH);
/** 최근 본 상품의 id(가장 최근이 앞, 12개까지) */
export const useRecentIds = () => useIds(RECENT);
/** 상세 화면이 열릴 때 부른다. 같은 상품을 다시 보면 맨 앞으로 옮긴다 */
export function rememberViewed(id: string) {
  const cur = parse(read(RECENT));
  if (cur[0] === id) return;
  write(RECENT, JSON.stringify([id, ...cur.filter((x) => x !== id)].slice(0, RECENT_MAX)));
}
export const clearRecent = () => write(RECENT, "[]");
