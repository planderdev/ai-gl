"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SectionDef } from "@/lib/cms/schema";
import { FieldGrid } from "./CmsForm";

/**
 * lockNote: 이 계정이 저장할 수 없는 탭이면 그 이유(저장 버튼을 잠근다 — 실제로 막는 곳은 서버).
 * lockedFields: 이 계정이 고칠 수 없는 칸(이름 → 이유). 그 칸은 읽기 전용으로 보이고 저장할 때 보내지 않는다 — 나머지 칸은 그대로 저장된다(실제로 막는 곳은 서버).
 */
export default function SettingsForm({ sections: given, value: initial, lockNote = "", lockedFields }: { sections: SectionDef[]; value: Record<string, unknown>; lockNote?: string; lockedFields?: Record<string, string> }) {
  const locked = lockedFields ?? {};
  const sections = given.map((s) => (s.fields.some((f) => f.name in locked) ? { ...s, fields: s.fields.map((f) => (f.name in locked ? { ...f, readonly: true, help: `읽기 전용 — ${locked[f.name]}` } : f)) } : s));
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [msg, setMsg] = useState("");
  async function save() {
    const patch: Record<string, unknown> = {};
    for (const s of sections) for (const f of s.fields) if (!(f.name in locked)) patch[f.name] = f.type === "number" ? (value[f.name] === "" || value[f.name] == null ? "" : Number(value[f.name])) : f.type === "boolean" ? (value[f.name] === true || value[f.name] === 1 || value[f.name] === "1" ? 1 : 0) : value[f.name] ?? "";
    const res = await fetch("/api/cms/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    // 형식이 틀려 거절된 저장(400)은 서버가 알려 준 이유를 그대로 보여 준다
    const why = res.ok ? "" : String(((await res.json().catch(() => null)) as { error?: unknown } | null)?.error ?? res.status);
    setMsg(res.ok ? "저장됨" : `저장 실패: ${why}`); router.refresh();
  }
  return (
    <div className="space-y-4">
      <FieldGrid sections={sections} value={value} onChange={(k, v) => setValue((s) => ({ ...s, [k]: v }))} />
      <div className="flex items-center gap-2"><button className="admin-btn admin-btn--primary" onClick={save} disabled={!!lockNote} title={lockNote || undefined}><i className="ri-save-3-line" /> 저장</button><span className="text-sm text-[var(--admin-text-muted)]">{msg || lockNote}</span></div>
    </div>
  );
}
