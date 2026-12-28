import type { CollectionKind, Sql } from "./pg-collection";
import { historyRulesSql, isSchemaName, schemaSql } from "./pg-schema";

/**
 * Blob(JSON 파일) ↔ Postgres 복사 · 대조 · 되돌리기. 여기에는 저장소를 직접 만지는 코드가 없다:
 * Blob 은 `JsonFiles`, Postgres 는 `Sql` 로 받으므로 시험은 메모리 구현 + 내장 Postgres 로 돈다(`scripts/test-store.ts`).
 * 실제 Blob · Supabase 에 잇는 일은 `scripts/store-pg.ts` 가 한다.
 *
 * 화면에 찍는 것은 컬렉션 이름과 건수뿐이다 — 건의 내용 · id 는 찍지 않는다(id 가 사람을 가리킬 수 있다).
 */
export interface JsonFiles {
  /** `prefix` 아래의 모든 경로 */
  list(prefix: string): Promise<{ pathname: string; uploadedAt?: string }[]>;
  /** 없으면 null */
  read(pathname: string): Promise<string | null>;
  write(pathname: string, text: string): Promise<void>;
  remove(pathname: string): Promise<void>;
}

export interface SnapshotCollection { kind: CollectionKind; items: { id: string; text: string }[] }
export interface Snapshot {
  collections: Map<string, SnapshotCollection>;
  singletons: Map<string, string>;
  /** 옮기지 않은 것(파일 · 모르는 모양)과 그 까닭 — 경로가 아니라 묶음 이름으로 센다 */
  skipped: Map<string, number>;
}
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Blob 의 JSON 을 읽어 한 덩어리로 만든다.
 * - `<prefix>/<이름>.json` : 배열이면 통째 파일 컬렉션, 객체면 단일 문서.
 * - `<prefix>/<이름>/<id>.json` : 건별 파일 컬렉션.
 * - 같은 이름이 두 모양으로 다 있으면(건별 저장으로 바꾸기 전의 파일이 남은 경우) 건별이 기준이다. 예전 파일의 건은
 *   `legacyMerge` 에 든 이름일 때만 합친다 — 앱이 그 이름에서만 예전 파일을 함께 읽기 때문이다(`cms/service.ts` 의 `legacySingle`).
 * - 그 밖(`files/` · `secure/` 의 파일, 더 깊은 경로)은 옮기지 않는다 — 파일은 Blob 에 그대로 둔다.
 */
export async function readBlobSnapshot(files: JsonFiles, prefix: string, legacyMerge: ReadonlySet<string>, concurrency = 16): Promise<Snapshot> {
  const root = `${prefix.replace(/\/+$/, "")}/`;
  const paths = (await files.list(root)).map((b) => b.pathname).filter((p) => p.startsWith(root)).sort();
  const whole = new Map<string, string>(), records = new Map<string, string[]>(), skipped = new Map<string, number>();
  for (const p of paths) {
    const parts = p.slice(root.length).split("/");
    if (!p.endsWith(".json")) bump(skipped, `${parts[0]}/ (JSON 아님)`);
    else if (parts.length === 1) whole.set(parts[0].slice(0, -5), p);
    else if (parts.length === 2 && parts[0] !== "files" && parts[0] !== "secure") records.set(parts[0], [...(records.get(parts[0]) ?? []), p]);
    else bump(skipped, `${parts[0]}/ (파일 · 옮기지 않음)`);
  }
  const texts = new Map<string, string>();
  const all = [...whole.values(), ...[...records.values()].flat()];
  for (let i = 0; i < all.length; i += concurrency) {
    await Promise.all(all.slice(i, i + concurrency).map(async (p) => {
      const t = await files.read(p);
      if (t === null) throw new Error(`[migrate] 읽는 사이에 사라진 파일이 있습니다(${p.slice(root.length).split("/")[0]})`);
      texts.set(p, t);
    }));
  }
  const snap: Snapshot = { collections: new Map(), singletons: new Map(), skipped };
  const item = (v: unknown, where: string) => {
    const id = (v as { id?: unknown } | null)?.id;
    if (typeof id !== "string" || !id) throw new Error(`[migrate] ${where}: id 가 없는 건이 있습니다`);
    return { id, text: JSON.stringify(v) };
  };
  const dedupe = (items: { id: string; text: string }[]) => { const m = new Map<string, { id: string; text: string }>(); for (const it of items) m.set(it.id, it); return [...m.values()]; };

  for (const [name, ps] of records) {
    const items = dedupe(ps.map((p) => item(JSON.parse(texts.get(p)!), name)));
    snap.collections.set(name, { kind: "record", items });
  }
  for (const [name, p] of whole) {
    const v: unknown = JSON.parse(texts.get(p)!);
    const rec = snap.collections.get(name);
    if (Array.isArray(v)) {
      const items = dedupe(v.map((x) => item(x, name)));
      if (!rec) snap.collections.set(name, { kind: "file", items });
      else if (legacyMerge.has(name)) { const have = new Set(rec.items.map((x) => x.id)); rec.items.push(...items.filter((x) => !have.has(x.id))); }
      else if (items.length) bump(skipped, `${name}.json (건별 저장으로 바뀌기 전의 파일 · 앱이 읽지 않음)`);
    } else if (v && typeof v === "object") {
      if (rec) bump(skipped, `${name}.json (같은 이름의 건별 컬렉션이 있는 단일 문서)`);
      else snap.singletons.set(name, JSON.stringify(v));
    } else bump(skipped, `${name}.json (배열 · 객체가 아님)`);
  }
  for (const c of snap.collections.values()) if (c.kind === "record") c.items.sort(byId); // 건별 컬렉션의 순서는 id 순
  return snap;
}

const T = (schema: string) => { if (!isSchemaName(schema)) throw new Error("invalid schema name"); return `"${schema}"`; };

/** 테이블과 보관 규칙의 기본 줄을 만든다(이미 있으면 그대로) */
export async function initSchema(sql: Sql, schema: string) {
  await sql.exec(schemaSql(schema));
  await sql.exec(historyRulesSql(schema));
}

export async function readMeta<V = unknown>(sql: Sql, schema: string, key: string): Promise<V | null> {
  const rows = await sql.query<{ value: unknown }>(`select value from ${T(schema)}.meta where key = $1`, [key]);
  if (!rows.length) return null;
  const v = rows[0].value;
  return (typeof v === "string" ? JSON.parse(v) : v) as V;
}
export async function writeMeta(sql: Sql, schema: string, key: string, value: unknown, query: Sql["query"] = sql.query) {
  await query(`insert into ${T(schema)}.meta (key, value) values ($1, $2::json) on conflict (key) do update set value = excluded.value, updated_at = now()`, [key, JSON.stringify(value)]);
}
/** 운영이 이 스키마를 쓰고 있다는 표시. 켜져 있으면 `loadSnapshot` 이 덮어쓰지 않는다 */
export const isLive = async (sql: Sql, schema: string) => (await readMeta<{ on?: boolean }>(sql, schema, "live"))?.on === true;

export interface Counts { collections: number; docs: number; singletons: number }
export const countsOf = (s: Snapshot): Counts => ({ collections: s.collections.size, docs: [...s.collections.values()].reduce((n, c) => n + c.items.length, 0), singletons: s.singletons.size });

/**
 * 덩어리를 Postgres 에 넣는다(한 묶음 — 중간에 실패하면 아무것도 바뀌지 않는다).
 * 비어 있지 않은 스키마에는 `replace` 가 있어야 넣고, 그때는 먼저 모두 비운다. 운영이 쓰는 중(`live`)이면 거절한다.
 */
export async function loadSnapshot(sql: Sql, schema: string, snap: Snapshot, opts: { replace?: boolean; source?: string } = {}): Promise<Counts> {
  const t = T(schema);
  if (await isLive(sql, schema)) throw new Error(`[migrate] ${schema} 는 운영이 쓰고 있는 스키마입니다 — 덮어쓰지 않습니다`);
  const [{ n }] = await sql.query<{ n: number }>(`select ((select count(*) from ${t}.docs) + (select count(*) from ${t}.singletons))::int as n`);
  if (n > 0 && !opts.replace) throw new Error(`[migrate] ${schema} 에 이미 ${n}건이 있습니다 — 다시 넣으려면 --replace`);
  await sql.tx(async (query) => {
    if (n > 0) await query(`truncate ${t}.docs, ${t}.singletons, ${t}.collections, ${t}.docs_history`);
    for (const [name, c] of snap.collections) {
      await query(`insert into ${t}.collections (name, kind) values ($1, $2) on conflict (name) do update set kind = excluded.kind`, [name, c.kind]);
      for (let i = 0; i < c.items.length; i += 500) {
        const part = c.items.slice(i, i + 500);
        await query(
          `insert into ${t}.docs (collection, id, data, seq)
           select $1::text, e.elem->>'id', e.elem, $3::bigint + e.ord from json_array_elements($2::json) with ordinality as e(elem, ord)`,
          [name, `[${part.map((x) => x.text).join(",")}]`, i],
        );
      }
    }
    for (const [name, text] of snap.singletons) await query(`insert into ${t}.singletons (name, data) values ($1, $2::json)`, [name, text]);
    await writeMeta(sql, schema, "loaded", { at: new Date().toISOString(), source: opts.source ?? "blob", ...countsOf(snap) }, query);
  });
  return countsOf(snap);
}

/** Postgres 에 있는 것을 같은 모양의 덩어리로 읽는다. 내용은 저장된 원문 그대로다 */
export async function readPgSnapshot(sql: Sql, schema: string): Promise<Snapshot> {
  const t = T(schema);
  const snap: Snapshot = { collections: new Map(), singletons: new Map(), skipped: new Map() };
  for (const r of await sql.query<{ name: string; kind: CollectionKind }>(`select name, kind from ${t}.collections order by name`)) snap.collections.set(r.name, { kind: r.kind, items: [] });
  for (const r of await sql.query<{ collection: string; id: string; text: string }>(`select collection, id, data::text as text from ${t}.docs order by collection, seq, id collate "C"`)) {
    let c = snap.collections.get(r.collection);
    if (!c) { c = { kind: "file", items: [] }; snap.collections.set(r.collection, c); }
    c.items.push({ id: r.id, text: r.text });
  }
  for (const c of snap.collections.values()) if (c.kind === "record") c.items.sort(byId);
  for (const r of await sql.query<{ name: string; text: string }>(`select name, data::text as text from ${t}.singletons order by name`)) snap.singletons.set(r.name, r.text);
  return snap;
}

export interface DiffLine { name: string; kind: CollectionKind | "doc"; a: number; b: number; missing: number; extra: number; changed: number; order: boolean; kindSame: boolean }
export interface Diff { same: boolean; lines: DiffLine[] }
/**
 * 두 덩어리를 견준다(a 가 기준). 건의 내용은 원문이 글자까지 같아야 같은 것으로 친다 — 키 순서가 달라도 다른 것이다.
 * 빈 컬렉션은 없는 것과 같게 본다. 통째 파일 컬렉션은 순서도 본다.
 */
export function diffSnapshots(a: Snapshot, b: Snapshot): Diff {
  const lines: DiffLine[] = [];
  const empty: SnapshotCollection = { kind: "file", items: [] };
  for (const name of [...new Set([...a.collections.keys(), ...b.collections.keys()])].sort()) {
    const ca = a.collections.get(name) ?? empty, cb = b.collections.get(name) ?? empty;
    if (!ca.items.length && !cb.items.length) continue;
    const ma = new Map(ca.items.map((x) => [x.id, x.text])), mb = new Map(cb.items.map((x) => [x.id, x.text]));
    let missing = 0, changed = 0, extra = 0;
    for (const [id, text] of ma) { if (!mb.has(id)) missing++; else if (mb.get(id) !== text) changed++; }
    for (const id of mb.keys()) if (!ma.has(id)) extra++;
    const kind = (a.collections.get(name) ?? cb).kind;
    const order = kind === "record" || missing + extra > 0 || ca.items.every((x, i) => cb.items[i]?.id === x.id);
    const kindSame = !a.collections.has(name) || !b.collections.has(name) || ca.kind === cb.kind;
    lines.push({ name, kind, a: ca.items.length, b: cb.items.length, missing, extra, changed, order, kindSame });
  }
  for (const name of [...new Set([...a.singletons.keys(), ...b.singletons.keys()])].sort()) {
    const ta = a.singletons.get(name), tb = b.singletons.get(name);
    lines.push({ name, kind: "doc", a: ta === undefined ? 0 : 1, b: tb === undefined ? 0 : 1, missing: ta !== undefined && tb === undefined ? 1 : 0, extra: ta === undefined && tb !== undefined ? 1 : 0, changed: ta !== undefined && tb !== undefined && ta !== tb ? 1 : 0, order: true, kindSame: true });
  }
  return { same: lines.every((l) => !l.missing && !l.extra && !l.changed && l.order && l.kindSame), lines };
}

/**
 * 덩어리를 Blob 의 JSON 파일로 쓴다(Postgres → Blob, 되돌릴 때). 앱의 Blob 구현이 읽는 모양 그대로 쓴다:
 * 통째 파일은 배열 한 파일, 건별은 건마다 한 파일. Blob 에만 남은 건별 파일은 지우고, 건별 컬렉션에 예전 통째 파일이 남아 있으면 비운다
 * (비우지 않으면 Postgres 에서 지운 건이 예전 파일에서 되살아난다). `files/` · `secure/` 는 건드리지 않는다.
 */
export async function writeSnapshotToBlob(files: JsonFiles, prefix: string, snap: Snapshot, concurrency = 16): Promise<{ written: number; removed: number }> {
  const root = `${prefix.replace(/\/+$/, "")}/`;
  const existing = new Set((await files.list(root)).map((b) => b.pathname));
  const writes: [string, string][] = [], removes: string[] = [];
  for (const [name, c] of snap.collections) {
    if (c.kind === "file") { writes.push([`${root}${name}.json`, `[${c.items.map((x) => x.text).join(",")}]`]); continue; }
    const keep = new Set<string>();
    for (const it of c.items) { const p = `${root}${name}/${encodeURIComponent(it.id)}.json`; keep.add(p); writes.push([p, it.text]); }
    for (const p of existing) if (p.startsWith(`${root}${name}/`) && p.endsWith(".json") && !keep.has(p)) removes.push(p);
    if (existing.has(`${root}${name}.json`)) writes.push([`${root}${name}.json`, "[]"]);
  }
  for (const [name, text] of snap.singletons) writes.push([`${root}${name}.json`, text]);
  for (let i = 0; i < writes.length; i += concurrency) await Promise.all(writes.slice(i, i + concurrency).map(([p, t]) => files.write(p, t)));
  for (let i = 0; i < removes.length; i += concurrency) await Promise.all(removes.slice(i, i + concurrency).map((p) => files.remove(p)));
  return { written: writes.length, removed: removes.length };
}

/** 표로 찍을 줄(이름 · 건수만) */
export function formatDiff(d: Diff, labelA: string, labelB: string): string {
  const w = Math.max(12, ...d.lines.map((l) => l.name.length));
  const head = `${"이름".padEnd(w)}  모양     ${labelA.padStart(8)} ${labelB.padStart(8)}  결과`;
  const rows = d.lines.map((l) => {
    const bad = [l.missing && `없음 ${l.missing}`, l.extra && `남음 ${l.extra}`, l.changed && `다름 ${l.changed}`, !l.order && "순서 다름", !l.kindSame && "모양(통째 · 건별) 다름"].filter(Boolean).join(" · ");
    return `${l.name.padEnd(w)}  ${(l.kind === "doc" ? "단일" : l.kind === "record" ? "건별" : "통째").padEnd(6)} ${String(l.a).padStart(8)} ${String(l.b).padStart(8)}  ${bad || "같음"}`;
  });
  return [head, ...rows].join("\n");
}
