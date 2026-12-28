"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type SaveResult = { ok: boolean; error?: string };
export type AutoStatus = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "error"; error: string };
const IDLE: AutoStatus = { kind: "idle" };
const FAIL = "저장하지 못했습니다. 잠시 뒤 다시 해 주세요.";
/** 내가 저장한 값이 서버 값으로 돌아오기를 기다리는 시간. 지나면 잊는다(그 뒤에 같은 값이 오면 다른 데서 바뀐 것으로 본다) */
const ECHO_MS = 15_000;

/**
 * 코드 칸의 자동 저장(2026-12-28 사용자 요청 “코드를 입력하면 자동 저장”).
 * - 글자 수가 정해진 코드(호텔 · 골프장 · 이동 2자, 지역 3자)를 **다 적은 순간** 저장한다(`complete`). 덜 적었거나 비운 값은 저장하지 않는다 — 코드를 지우는 일은 저장 단추로 한다.
 * - **담당자가 친 글자에만** 반응한다: 저장은 `type()`(입력 이벤트)에서만 시작한다. 화면에 남은 값과 서버 값이 다르다는 이유로 저절로 저장하지 않는다
 *   (오래 열어 둔 화면이 다른 사람이 고친 코드를 되돌려 쓰지 않게).
 * - 저장은 한 번에 하나씩 보낸다(앞선 요청이 끝난 뒤 마지막으로 적은 값만) — 응답 순서가 뒤바뀌어 옛 값이 남지 않게.
 * - 서버가 내려 준 값(prop)이 바뀌었을 때: 내가 방금 저장한 값이 돌아온 것이면 적고 있던 글자를 건드리지 않고, 다른 데서 바뀐 값이면 칸을 그 값으로 맞춘다(`follow`).
 *   칸의 값을 바깥(그 줄의 초안)에서도 들고 있는 화면은 `follow: false` 로 둔다 — 칸과 초안이 어긋나지 않게.
 */
export function useAutoCode(prop: string, opts: { complete: (value: string) => boolean; save: (code: string) => Promise<SaveResult>; onSaved?: () => void; initial?: string; follow?: boolean }) {
  const follow = opts.follow ?? true;
  const [code, setCode] = useState(opts.initial ?? prop);
  const [saved, setSaved] = useState(prop); // 서버에 저장된 것으로 아는 값
  const [seen, setSeen] = useState(prop);
  const [mine, setMine] = useState<string[]>([]); // 내가 저장했고 아직 서버 값으로 돌아오지 않은 값
  const [status, setStatus] = useState<AutoStatus>(IDLE);
  if (prop !== seen) {
    setSeen(prop);
    const i = mine.indexOf(prop);
    if (i >= 0) setMine(mine.slice(i + 1));
    else {
      setMine([]);
      if (prop !== saved) { setSaved(prop); setStatus(IDLE); if (follow) setCode(prop); }
    }
  }

  const fn = useRef(opts);
  useEffect(() => { fn.current = opts; });
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const q = useRef<{ busy: boolean; next: string | null; flying: string | null; ok: string }>({ busy: false, next: null, flying: null, ok: prop });
  useEffect(() => { if (!q.current.busy) q.current.ok = saved; }, [saved]);
  useEffect(() => {
    if (!mine.length) return;
    const t = setTimeout(() => setMine([]), ECHO_MS);
    return () => clearTimeout(t);
  }, [mine]);

  /** 다 적은 값을 저장 줄에 세운다. 이미 그 값으로 저장했거나 보내는 중이면 아무것도 하지 않는다 */
  const offer = useCallback((value: string) => {
    const s = q.current;
    if (value === (s.next ?? s.flying ?? s.ok)) return false;
    s.next = value;
    if (s.busy) return true;
    s.busy = true;
    void (async () => {
      while (s.next !== null) {
        const c = s.next;
        s.next = null; s.flying = c;
        if (alive.current) setStatus({ kind: "saving" });
        const out = await fn.current.save(c).catch((): SaveResult => ({ ok: false, error: FAIL }));
        s.flying = null;
        if (out.ok) {
          s.ok = c;
          if (alive.current) { setSaved(c); setMine((m) => [...m, c]); fn.current.onSaved?.(); }
        }
        if (alive.current && s.next === null) setStatus(out.ok ? { kind: "saved" } : { kind: "error", error: out.error || FAIL });
      }
      s.busy = false;
    })();
    return true;
  }, []);

  /** 칸에 글자를 적었을 때 부른다(입력 이벤트에서만) */
  const type = useCallback((value: string) => {
    setCode(value);
    if (fn.current.complete(value)) { if (!offer(value) && !q.current.busy) setStatus((s) => (s.kind === "error" ? IDLE : s)); }
    else if (!q.current.busy) setStatus(IDLE);
  }, [offer]);

  /** 저장 단추처럼 다른 길로 저장한 값을 알려 준다 */
  const mark = useCallback((value: string) => {
    q.current.ok = value;
    setSaved(value); setMine((m) => [...m, value]); setStatus(IDLE);
  }, []);

  return { code, saved, status, busy: status.kind === "saving", type, mark };
}
