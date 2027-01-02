import { createHash } from "node:crypto";
import { isStorableId, type CollectionKind, type Sql } from "./pg-collection";
import { historyRulesSql, isSchemaName, schemaSql } from "./pg-schema";

/**
 * Blob(JSON 파일) ↔ Postgres 복사 · 대조 · 되돌리기. 여기에는 저장소를 직접 만지는 코드가 없다:
 * Blob 은 `JsonFiles`, Postgres 는 `Sql` 로 받으므로 시험은 메모리 구현 + 내장 Postgres 로 돈다(`scripts/test-store.ts`).
 * 실제 Blob · Supabase 에 잇는 일은 `scripts/store-pg.ts` 가 한다.
 *
 * 화면에 찍는 것은 컬렉션 이름과 건수뿐이다 — 건의 내용 · id 는 찍지 않는다(id 가 사람을 가리킬 수 있다).
 */
export interface JsonFiles {
  /** `prefix` 아래의 모든 경로. `etag` 는 그 파일의 지금 판 — 지울 때 넘기면 그 판일 때만 지운다 */
  list(prefix: string): Promise<{ pathname: string; uploadedAt?: string; etag?: string }[]>;
  /** 없으면 null */
  read(pathname: string): Promise<string | null>;
  write(pathname: string, text: string): Promise<void>;
  /** `etag` 를 넘기면 그 판일 때만 지운다(그 사이에 다시 쓰였으면 지우지 않고 `"changed"`) */
  remove(pathname: string, etag?: string): Promise<void | "changed">;
}

/** 접두어 아래의 자료 JSON 만(이미지 · 여권 사본 같은 파일 `files/` · `secure/` 는 뺀다) */
export function dataJson<F extends { pathname: string }>(list: F[], prefix: string): F[] {
  const root = `${prefix.replace(/\/+$/, "")}/`;
  return list.filter((f) => f.pathname.startsWith(root) && f.pathname.endsWith(".json") && !/^(files|secure)\//.test(f.pathname.slice(root.length)));
}
/** 목록에서 가장 늦게 쓰인 때(Blob 서버 시계). 쓴 때를 모르면 null */
export function newestAt(list: { uploadedAt?: string }[]): string | null {
  let max = 0;
  for (const f of list) { const t = f.uploadedAt ? new Date(f.uploadedAt).getTime() : NaN; if (t > max) max = t; }
  return max ? new Date(max).toISOString() : null;
}

/**
 * Blob 파일 한 판(경로 + 쓰인 때)의 표식. 복사가 본 파일을 적어 둘 때 쓴다 — 경로에는 건의 id 가 들어 있어 그대로 적지 않고 줄인 값만 남긴다.
 * 같은 경로라도 다시 쓰이면 쓰인 때가 달라져 다른 표식이 된다.
 */
export const blobMark = (pathname: string, uploadedAt?: string) => createHash("sha256").update(`${pathname}\n${uploadedAt ?? ""}`).digest("hex").slice(0, 16);
export const blobMarks = (list: { pathname: string; uploadedAt?: string }[]) => list.map((f) => blobMark(f.pathname, f.uploadedAt));
/** 경로를 컬렉션 이름으로 묶어 센다(`이름/` = 건별 폴더, `이름.json` = 통째 파일 · 단일 문서) — 이름 · 건수만 찍으려고 */
export function groupCounts(list: { pathname: string }[], prefix: string): Map<string, number> {
  const root = `${prefix.replace(/\/+$/, "")}/`, by = new Map<string, number>();
  for (const f of list) { const parts = f.pathname.slice(root.length).split("/"), k = parts.length > 1 ? `${parts[0]}/` : parts[0]; by.set(k, (by.get(k) ?? 0) + 1); }
  return by;
}

export interface SnapshotCollection { kind: CollectionKind; items: { id: string; text: string }[] }
export interface Snapshot {
  collections: Map<string, SnapshotCollection>;
  singletons: Map<string, string>;
  /** 옮기지 않은 것(파일 · 앱이 읽지 않는 예전 파일)과 그 까닭 — 경로가 아니라 묶음 이름으로 센다 */
  skipped: Map<string, number>;
  /** 사람이 봐야 하는 것: 앱이 읽는 모양과 어긋나 그대로 옮기면 전환 뒤 읽히는 내용이 달라질 파일(이름 · 건수만). 하나라도 있으면 넣지 않는다 */
  problems: Map<string, number>;
  /**
   * Blob 에서 읽었을 때: 그때 Blob 에 있던 자료 JSON 가운데 가장 늦게 쓰인 때(Blob 서버 시계).
   * 이보다 늦게 쓰인 JSON 은 이 덩어리에 없을 수 있다 — PC 시계와 견주지 않으려고 Blob 의 시각을 그대로 적어 둔다.
   */
  blobMaxAt?: string | null;
  /** Blob 에서 읽었을 때: 목록에서 본 자료 JSON 하나하나의 표식(`blobMark`) — 나중에 ‘복사가 본 것과 다른 파일’을 가려낸다 */
  blobSeen?: string[];
}
/**
 * 컬렉션의 모양은 **코드가 읽는 방식**으로 정한다(Blob 에 놓인 모양이 아니라):
 * `record` = `recordCollection()` 으로 읽는 이름, `legacyMerge` = 그 가운데 예전 통째 파일을 함께 읽는 이름(`cms/service.ts` 의 `legacySingle`).
 */
export interface StoreShape { record: ReadonlySet<string>; legacyMerge: ReadonlySet<string> }
const bump = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Blob 의 JSON 을 앱의 Blob 구현이 읽는 규칙 그대로 읽어 한 덩어리로 만든다.
 * - 건별 이름(`shape.record`): `<prefix>/<이름>/<encodeURIComponent(id)>.json` 한 건씩. 예전 통째 파일 `<이름>.json` 의 건은
 *   `shape.legacyMerge` 일 때만 합친다(건별이 이긴다) — 아니면 앱이 읽지 않는 파일이라 옮기지 않는다.
 * - 그 밖의 이름: `<prefix>/<이름>.json` 이 배열이면 통째 파일 컬렉션, 객체면 단일 문서.
 * - `files/` · `secure/` 는 파일이라 옮기지 않는다(Blob 에 그대로 둔다).
 * - 이 규칙에 맞지 않는 것(건별이 아닌 이름의 폴더, 파일 이름과 다른 id, 같은 id 의 두 파일, 더 깊은 경로 등)은 `problems` 에 센다.
 * 오류 문구 · 집계에는 컬렉션 이름과 건수만 싣는다(건의 내용 · id · 경로는 싣지 않는다).
 */
export async function readBlobSnapshot(files: JsonFiles, prefix: string, shape: StoreShape, concurrency = 16): Promise<Snapshot> {
  const root = `${prefix.replace(/\/+$/, "")}/`;
  const listed = await files.list(root);
  const seen = dataJson(listed, prefix), blobMaxAt = newestAt(seen), blobSeen = blobMarks(seen);
  const paths = listed.map((b) => b.pathname).filter((p) => p.startsWith(root)).sort();
  const whole = new Map<string, string>(), records = new Map<string, string[]>();
  const skipped = new Map<string, number>(), problems = new Map<string, number>();
  for (const p of paths) {
    const parts = p.slice(root.length).split("/"), top = parts[0];
    if (parts.length > 1 && (top === "files" || top === "secure")) bump(skipped, `${top}/ (파일 · 옮기지 않음)`);
    else if (parts.length === 1) { if (p.endsWith(".json")) whole.set(top.slice(0, -5), p); else bump(skipped, `${top} (JSON 이 아닌 파일 · 앱이 읽지 않음)`); }
    else if (!shape.record.has(top)) bump(problems, `${top}/ (코드가 건별로 읽지 않는 이름인데 폴더에 파일이 있음)`);
    else if (parts.length > 2 || !p.endsWith(".json")) bump(problems, `${top}/ (건별 파일이 아닌 것이 폴더에 있음 — 앱은 읽으려 한다)`);
    else records.set(top, [...(records.get(top) ?? []), p]);
  }
  const texts = new Map<string, string>();
  const all = [...whole.values(), ...[...records.values()].flat()];
  for (let i = 0; i < all.length; i += concurrency) {
    await Promise.all(all.slice(i, i + concurrency).map(async (p) => {
      const t = await files.read(p);
      if (t === null) throw new Error(`[migrate] 읽는 사이에 사라진 파일이 있습니다(${p.slice(root.length).split("/")[0].replace(/\.json$/, "")})`);
      texts.set(p, t);
    }));
  }
  const snap: Snapshot = { collections: new Map(), singletons: new Map(), skipped, problems, blobMaxAt, blobSeen };
  // JSON.parse 의 오류 문구에는 원문 조각이 섞인다 — 이름만 남기고 다시 던진다
  const parseAt = (p: string, name: string): unknown => { try { return JSON.parse(texts.get(p)!); } catch { throw new Error(`[migrate] ${name}: JSON 으로 읽지 못한 파일이 있습니다`); } };
  const item = (v: unknown, name: string) => {
    const id = (v as { id?: unknown } | null)?.id;
    if (typeof id !== "string" || !id) throw new Error(`[migrate] ${name}: id 가 없는 건이 있습니다`);
    return { id, text: JSON.stringify(v) };
  };
  /** 통째 파일 안의 같은 id 는 앱(Map)과 같게: 자리는 처음 것, 값은 마지막 것 */
  const dedupe = (items: { id: string; text: string }[]) => { const m = new Map<string, { id: string; text: string }>(); for (const it of items) m.set(it.id, it); return [...m.values()]; };
  const storable = (name: string, items: { id: string; text: string }[]) => items.filter((x) => isStorableId(x.id) || (bump(problems, `${name} (id 에 저장할 수 없는 글자)`), false));

  for (const [name, ps] of records) {
    const seen = new Map<string, { id: string; text: string }>();
    for (const p of ps) {
      const it = item(parseAt(p, name), name);
      if (p !== `${root}${name}/${encodeURIComponent(it.id)}.json`) bump(problems, `${name}/ (파일 이름과 안의 id 가 다름)`);
      if (seen.has(it.id)) bump(problems, `${name}/ (같은 id 가 두 파일에 있음)`);
      seen.set(it.id, it);
    }
    snap.collections.set(name, { kind: "record", items: storable(name, [...seen.values()]) });
  }
  for (const [name, p] of whole) {
    const v = parseAt(p, name);
    if (shape.record.has(name)) {
      if (!Array.isArray(v)) { bump(problems, `${name}.json (건별 이름인데 배열이 아닌 파일)`); continue; }
      const items = storable(name, dedupe(v.map((x) => item(x, name))));
      if (!shape.legacyMerge.has(name)) { if (items.length) bump(skipped, `${name}.json (건별 저장으로 바뀌기 전의 파일 · 앱이 읽지 않음)`, items.length); continue; }
      const rec = snap.collections.get(name) ?? { kind: "record" as const, items: [] };
      const have = new Set(rec.items.map((x) => x.id));
      rec.items.push(...items.filter((x) => !have.has(x.id)));
      if (rec.items.length) snap.collections.set(name, rec);
    } else if (Array.isArray(v)) snap.collections.set(name, { kind: "file", items: storable(name, dedupe(v.map((x) => item(x, name)))) });
    else if (v && typeof v === "object") snap.singletons.set(name, JSON.stringify(v));
    else bump(problems, `${name}.json (배열 · 객체가 아님)`);
  }
  for (const c of snap.collections.values()) if (c.kind === "record") c.items.sort(byId); // 건별 컬렉션은 id 순으로 견준다(목록 순서에 뜻이 없다)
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
/**
 * 덩어리를 스키마에 넣는다(한 묶음 — 실패하면 아무것도 남지 않는다).
 * 차 있는 스키마는 `replace` 가 있어야 비우고 다시 넣는다. 그때도 **마지막 복사 뒤에 누가 쓴 흔적**(새로 생기거나 고쳐진 건 · 달라진 건수)이 있으면
 * 앱이 쓰고 있을 수 있으므로 거절한다(`force` 가 있어야 한다) — ‘운영이 쓰는 중’ 표시를 깜빡했더라도 전환 뒤의 저장을 지우지 않게.
 */
export async function loadSnapshot(sql: Sql, schema: string, snap: Snapshot, opts: { replace?: boolean; force?: boolean; source?: string; startedAt?: string } = {}): Promise<Counts> {
  const t = T(schema);
  if (snap.problems.size) throw new Error(`[migrate] 앱이 읽는 모양과 어긋난 파일이 있어 넣지 않습니다 — ${formatCounts(snap.problems)}`);
  if (await isLive(sql, schema)) throw new Error(`[migrate] ${schema} 는 운영이 쓰고 있는 스키마입니다 — 덮어쓰지 않습니다`);
  const [{ n }] = await sql.query<{ n: number }>(`select ((select count(*) from ${t}.docs) + (select count(*) from ${t}.singletons))::int as n`);
  if (n > 0 && !opts.replace) throw new Error(`[migrate] ${schema} 에 이미 ${n}건이 있습니다 — 다시 넣으려면 --replace`);
  if (n > 0 && !opts.force) {
    const touched = await writesSinceLoad(sql, schema);
    if (touched !== 0) throw new Error(`[migrate] ${schema}: ${touched < 0 ? "이 도구로 복사한 기록이 없는데 자료가 있습니다" : `마지막 복사 뒤에 쓰인 흔적이 ${touched}건 있습니다`} — 앱이 이 스키마를 쓰고 있을 수 있어 덮어쓰지 않습니다(그래도 하려면 --force)`);
  }
  await sql.tx(async (query) => {
    if (n > 0) await query(`truncate ${t}.docs, ${t}.singletons, ${t}.collections, ${t}.docs_history`);
    for (const [name, c] of snap.collections) {
      await query(`insert into ${t}.collections (name, kind) values ($1, $2) on conflict (name) do update set kind = excluded.kind`, [name, c.kind]);
      for (let i = 0; i < c.items.length; i += 500) {
        const part = c.items.slice(i, i + 500);
        await query(
          // id 는 문서에서 꺼내지 않고 따로 넘긴다 — `->>` 는 그 건의 모든 문자열을 풀어 읽어, Blob 은 받던 글자(\u0000 · 잘린 이모지)에서 멈춘다
          `insert into ${t}.docs (collection, id, data, seq)
           select $1::text, i.id, e.elem, $4::bigint + e.ord
             from json_array_elements($2::json) with ordinality as e(elem, ord)
             join json_array_elements_text($3::json) with ordinality as i(id, ord) using (ord)`,
          [name, `[${part.map((x) => x.text).join(",")}]`, JSON.stringify(part.map((x) => x.id)), i],
        ).catch((e) => { throw Object.assign(new Error(`[migrate] ${name}: 넣지 못했습니다(${(e as { code?: string }).code ?? (e as Error).name})`), { code: (e as { code?: string }).code }); });
      }
    }
    for (const [name, text] of snap.singletons) await query(`insert into ${t}.singletons (name, data) values ($1, $2::json)`, [name, text]);
    // dbAt = 이 묶음이 시작된 때(서버 시계) — 이 복사로 들어간 줄의 created_at 과 같고, 그 뒤의 저장은 이보다 늦다
    const [{ at }] = await query<{ at: string }>(`select to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at`);
    await writeMeta(sql, schema, "loaded", { at: new Date().toISOString(), dbAt: at, startedAt: opts.startedAt ?? null, blobMaxAt: snap.blobMaxAt ?? null, blobSeen: snap.blobSeen ?? null, source: opts.source ?? "blob", ...countsOf(snap) }, query);
    // 지난 되돌리기(copy-out)의 기록은 새로 넣은 자료와 상관이 없다 — 남겨 두면 다른 접두어에서 넣은 자료를 그 접두어의 것으로 여긴다
    await query(`delete from ${t}.meta where key like 'copied\\_out:%'`);
  });
  return countsOf(snap);
}

/**
 * 복사가 본 것과 다른 Blob JSON — Postgres 에 없을 수 있는 것(복사 뒤에 Blob 에 쓰인 것).
 * ‘본 것’ = 이 접두어에서 한 마지막 copy-in 이 목록에서 본 파일들과, 끝까지 간 지난 copy-out 이 쓴 파일들(파일 한 판 = 경로 + 쓰인 때).
 * 시각을 견주지 않고 파일을 하나씩 견준다 — 시계가 어긋나도, 같은 순간에 쓰였어도, 목록을 읽는 도중에 생겼어도 놓치지 않는다.
 * 이 접두어의 기록이 없으면(`known` 이 false) 그곳의 JSON 을 모두 돌려준다. 복사 뒤에 Blob 에서 지워진 파일은 보이지 않는다(`verify` 가 본다).
 */
export async function lateBlobJson<F extends { pathname: string; uploadedAt?: string }>(sql: Sql, schema: string, prefix: string, listing: F[]): Promise<{ late: F[]; known: boolean; total: number }> {
  const loaded = await readMeta<{ source?: string; blobSeen?: string[] | null }>(sql, schema, "loaded");
  const out = await readMeta<{ blobSeen?: string[] | null }>(sql, schema, `copied_out:${prefix}`);
  const marks = [loaded?.source === `blob:${prefix}` ? loaded.blobSeen : null, out?.blobSeen].filter((m): m is string[] => Array.isArray(m));
  const seen = new Set(marks.flat()), json = dataJson(listing, prefix);
  return { late: json.filter((f) => !f.uploadedAt || !seen.has(blobMark(f.pathname, f.uploadedAt))), known: marks.length > 0, total: json.length };
}

/** 데이터베이스 서버의 지금 시각(ISO · UTC)에서 `backSeconds` 를 뺀 값 — PC 시계와 서버 시계가 어긋나도 `created_at` · `updated_at` 과 견줄 수 있다 */
export async function dbTime(sql: Sql, backSeconds = 0): Promise<string> {
  const [{ at }] = await sql.query<{ at: string }>(`select to_char((now() - make_interval(secs => $1::int)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at`, [backSeconds]);
  return at;
}

/** 정의 지문의 묶음 이름 — status 가 묶음별 값을 함께 찍어 어디가 다른지 보이게 한다 */
export const FINGERPRINT_PARTS: Record<string, string> = { col: "열", con: "제약", idx: "인덱스", trg: "트리거", fn: "함수", rls: "RLS · 정책", acl: "소유 · 권한", rule: "이력 규칙" };
/**
 * 스키마 정의의 지문. 같은 코드로(같은 역할이) 만든 스키마는 이름이 달라도 값이 같다 — 먼저 만들어 둔 운영 스키마가 지금 코드의 정의와 같은지,
 * 방금 만든 연습용 스키마와 견줘 본다(`create table if not exists` 는 다른 정의를 고치지 않는다).
 * 이 도구가 만드는 것(테이블 · 인덱스 · 제약 · 트리거 · 함수 · RLS · 권한 · 이력 규칙)이 달라졌는지 보려는 것이고, **같은 값이 스키마의 모든 것이 같다는 뜻은 아니다**.
 * 보는 것: 테이블(파티션 테이블 포함)의 열(형식 · null · identity · 생성 열 · 기본값 · 정렬 규칙) · 제약 · 인덱스 · 트리거(켜짐 + 정의 전체 — 때 · 열 · 조건 · 부르는 함수 · 인자) ·
 * 함수(인자와 인자 기본값 · 본문(글자로 적은 것과 SQL 표준 본문) · 설정 · security definer · 반환 형식(SETOF · TABLE 의 열 포함) · 성질 · 종류 · COST · 언어 · 소유 · 실행 권한) ·
 * RLS(켜짐 · 강제 · 정책) · 테이블 · 시퀀스 · 뷰의 종류 · replica identity 의 종류 · 소유 · 권한 · 이력 규칙. 시스템 카탈로그만 읽는다(권한에 따라 줄이 달라지는 information_schema 는 쓰지 않는다).
 * 보지 않는 것(전부는 아니다): 열의 순서, 시퀀스의 옵션, 뷰 · 구체화 뷰 · 외부 테이블의 열과 본문, 규칙(rewrite rule), 형식 · 도메인의 정의(enum 값 · 도메인의 CHECK — 열에는 형식 이름만 실린다),
 * replica identity 로 고른 인덱스, 상속, 확장 통계, 열 단위 권한, 기본 권한(default privileges), 주석, 저장 옵션.
 * 서버 · 세션이 달라도(Postgres 판 · 정렬 규칙 · search_path) 같은 정의면 같은 값이 나오게: 줄은 "C" 순서로 잇고, search_path 를 비운 묶음 안에서 읽어
 * 그 스키마의 이름이 늘 `스키마.` 로 붙게 한 뒤 **`스키마.` 꼴만** § 로 가리고(점이 붙지 않은 같은 글자 — 다른 이름의 일부 — 는 건드리지 않는다.
 * 정의 안의 글자 · 본문에 `스키마.` 꼴이 들어 있으면 그것도 가려지므로, 그런 정의는 이름이 다른 스키마끼리 값이 달라진다 — 지금 정의에는 없다),
 * NOT NULL 은 열 줄에서만 본다(Postgres 18 부터는 NOT NULL 이 제약 목록에도 실린다 — 그 줄은 세지 않는다).
 */
export async function schemaFingerprint(sql: Sql, schema: string): Promise<{ all: string; parts: Record<string, string> }> {
  if (!isSchemaName(schema)) throw new Error("invalid schema name");
  const ns = `(select oid from pg_namespace where nspname = $1::text)`;
  // `스키마.` · `"스키마".` 꼴만 가린다(앞 글자가 이름 글자 · 큰따옴표가 아닌 자리 — 점이 붙지 않은 이름은 건드리지 않는다). 글자 안에 든 `스키마.` 도 가려진다.
  // 글자 종류([[:alnum:]])가 서버의 로캘을 따르지 않게 "C" 로 고정한다. 스키마 이름은 영문 소문자 · 숫자 · 밑줄뿐이라 정규식에 그대로 넣어도 된다
  const x = (e: string) => `regexp_replace((${e}) collate "C", '(^|[^[:alnum:]_$"])"?' || $1::text || '"?\\.', '\\1§.', 'g')`;
  const text =
    `select split_part(line, ' ', 1) as grp, md5(string_agg(line, E'\n' order by line collate "C")) as fp from (
       select 'col ' || c.relname || '.' || a.attname || ' ' || ${x("format_type(a.atttypid, a.atttypmod)")} || ' ' || a.attnotnull::text || ' [' || a.attidentity::text || a.attgenerated::text || '] ' || coalesce(${x("pg_get_expr(d.adbin, d.adrelid)")}, '') || ' {' || coalesce((select collname from pg_collation where oid = a.attcollation), '') || '}' as line
         from pg_attribute a join pg_class c on c.oid = a.attrelid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where c.relnamespace = ${ns} and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped
       union all select 'con ' || c.relname || ' ' || o.conname || ' ' || ${x("pg_get_constraintdef(o.oid)")} from pg_constraint o join pg_class c on c.oid = o.conrelid where c.relnamespace = ${ns} and o.contype <> 'n'
       union all select 'idx ' || ${x("indexdef")} from pg_indexes where schemaname = $1::text
       union all select 'trg ' || c.relname || ' ' || t.tgname || ' ' || t.tgenabled::text || ' ' || ${x("pg_get_triggerdef(t.oid)")}
         from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = ${ns} and not t.tgisinternal
       union all select 'fn ' || p.proname || '(' || ${x("pg_get_function_arguments(p.oid)")} || ') ' || md5(${x("p.prosrc")} || '|' || coalesce(${x("pg_get_function_sqlbody(p.oid)")}, '')) || ' ' || p.prosecdef::text || ' ' || coalesce(p.proconfig::text, '')
           || ' ' || coalesce(${x("pg_get_function_result(p.oid)")}, '') || ' ' || p.prokind::text || p.provolatile::text || p.proparallel::text || ' ' || p.proisstrict::text || ' ' || p.proleakproof::text || ' ' || p.procost::text
           || ' ' || (select lanname from pg_language where oid = p.prolang) || ' ' || pg_get_userbyid(p.proowner) || ' ' || coalesce(p.proacl::text, '')
         from pg_proc p where p.pronamespace = ${ns}
       union all select 'rls ' || c.relname || ' ' || c.relrowsecurity::text || ' ' || c.relforcerowsecurity::text from pg_class c where c.relnamespace = ${ns} and c.relkind in ('r', 'p')
       union all select 'rls policy ' || tablename || ' ' || policyname || ' ' || permissive || ' ' || cmd || ' ' || roles::text || ' ' || coalesce(${x("qual")}, '') || ' ' || coalesce(${x("with_check")}, '') from pg_policies where schemaname = $1::text
       union all select 'acl schema ' || pg_get_userbyid(nspowner) || ' ' || coalesce(nspacl::text, '') from pg_namespace where nspname = $1::text
       union all select 'acl ' || c.relname || ' ' || c.relkind::text || c.relpersistence::text || c.relreplident::text || ' ' || pg_get_userbyid(c.relowner) || ' ' || coalesce(c.relacl::text, '') from pg_class c where c.relnamespace = ${ns} and c.relkind not in ('i', 'I', 'c', 't')
       union all select 'rule ' || collection || ' ' || keep_days::text || ' ' || keep_deleted::text from ${T(schema)}.history_rules
     ) x group by 1 order by 1`;
  // 이 묶음 안에서만 search_path 를 비운다 — 그래야 정의를 글자로 푸는 함수들이 세션의 search_path 와 상관없이 늘 스키마 이름을 붙이고, 그 한정자를 § 로 가릴 수 있다
  const rows = await sql.tx(async (query) => {
    await query(`select set_config('search_path', '', true)`);
    return query<{ grp: string; fp: string }>(text, [schema]);
  });
  const parts: Record<string, string> = {};
  for (const k of Object.keys(FINGERPRINT_PARTS)) parts[k] = (rows.find((r) => r.grp === k)?.fp ?? "-").slice(0, 6);
  const [{ all }] = await sql.query<{ all: string }>(`select md5($1::text) as all`, [Object.entries(parts).map(([k, v]) => `${k}:${v}`).join(" ")]);
  return { all: all.slice(0, 12), parts };
}

/** 마지막 복사 뒤에 스키마에 쓰인 흔적의 수(새로 생기거나 고쳐진 건 + 달라진 건수). 복사 기록이 없으면 -1 */
export async function writesSinceLoad(sql: Sql, schema: string): Promise<number> {
  const t = T(schema), loaded = await readMeta<{ dbAt?: string; docs?: number; singletons?: number }>(sql, schema, "loaded");
  if (!loaded?.dbAt) return -1;
  const [r] = await sql.query<{ touched: number; docs: number; singles: number }>(
    `select ((select count(*) from ${t}.docs where created_at > $1::timestamptz or updated_at > $1::timestamptz)
           + (select count(*) from ${t}.singletons where updated_at > $1::timestamptz))::int as touched,
            (select count(*) from ${t}.docs)::int as docs, (select count(*) from ${t}.singletons)::int as singles`, [loaded.dbAt]);
  return r.touched + Math.abs(r.docs - (loaded.docs ?? 0)) + Math.abs(r.singles - (loaded.singletons ?? 0));
}

/** Postgres 에 있는 것을 같은 모양의 덩어리로 읽는다. 내용은 저장된 원문 그대로다 */
export async function readPgSnapshot(sql: Sql, schema: string): Promise<Snapshot> {
  const t = T(schema);
  const snap: Snapshot = { collections: new Map(), singletons: new Map(), skipped: new Map(), problems: new Map() };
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
 * 통째 파일은 배열 한 파일, 건별은 건마다 한 파일. Blob 에만 남은 건별 파일(`<이름>/<파일>.json` 한 단계)은 지운다.
 * 예전 통째 파일은 앱이 함께 읽는 이름(`legacyMerge`)일 때만 비운다 — 비우지 않으면 Postgres 에서 지운 건이 예전 파일에서 되살아난다.
 * 앱이 읽지 않는 예전 파일 · `files/` · `secure/` 는 건드리지 않는다. `dryRun` 이면 세기만 한다.
 */
export async function writeSnapshotToBlob(
  files: JsonFiles, prefix: string, snap: Snapshot,
  opts: { legacyMerge?: ReadonlySet<string>; dryRun?: boolean; concurrency?: number; existing?: Iterable<string>; keep?: ReadonlySet<string>; existingAt?: ReadonlyMap<string, string | undefined> } = {},
): Promise<{ written: number; removed: number; kept: number; files: Map<string, string>; resaved: string[] }> {
  const root = `${prefix.replace(/\/+$/, "")}/`, concurrency = opts.concurrency ?? 16;
  // `existing` = 부르는 쪽이 이미 살펴본 목록. 그 목록에 없던 파일(살핀 뒤에 생긴 것)은 지우지 않는다
  const existing = new Set(opts.existing ?? (await files.list(root)).map((b) => b.pathname));
  const writes: [string, string][] = [], removes: string[] = [];
  let kept = 0;
  for (const [name, c] of snap.collections) {
    if (c.kind === "file") { writes.push([`${root}${name}.json`, `[${c.items.map((x) => x.text).join(",")}]`]); continue; }
    const dir = `${root}${name}/`, own = new Set<string>();
    for (const it of c.items) { const p = `${dir}${encodeURIComponent(it.id)}.json`; own.add(p); writes.push([p, it.text]); }
    for (const p of existing) {
      if (!p.startsWith(dir) || !p.endsWith(".json") || p.slice(dir.length).includes("/") || own.has(p)) continue;
      if (opts.keep?.has(p)) kept++; else removes.push(p); // `keep` = Postgres 가 본 적 없는 파일(복사 뒤에 Blob 에 생긴 건) — 지우지 않는다
    }
    if (opts.legacyMerge?.has(name) && existing.has(`${root}${name}.json`)) writes.push([`${root}${name}.json`, "[]"]);
  }
  for (const [name, text] of snap.singletons) writes.push([`${root}${name}.json`, text]);
  // `existingAt` = 처음 살핀 목록의 ‘쓰인 때’. 지우기 직전에 목록을 한 번 더 읽어, 그 사이에 다시 저장된 파일(쓰인 때가 달라진 것)은 지우지 않고 돌려준다
  const resaved: string[] = [];
  let doomed = removes;
  if (!opts.dryRun) {
    for (let i = 0; i < writes.length; i += concurrency) await Promise.all(writes.slice(i, i + concurrency).map(([p, t]) => files.write(p, t)));
    if (opts.existingAt && removes.length) {
      const now = new Map((await files.list(root)).map((b) => [b.pathname, b.uploadedAt]));
      doomed = [];
      for (const p of removes) { if (!now.has(p)) continue; if (now.get(p) === opts.existingAt.get(p)) doomed.push(p); else resaved.push(p); }
    }
    for (let i = 0; i < doomed.length; i += concurrency) await Promise.all(doomed.slice(i, i + concurrency).map((p) => files.remove(p)));
  }
  return { written: writes.length, removed: doomed.length, kept, files: new Map(writes), resaved };
}

/**
 * 전환 뒤 Blob 에 남은 옛 JSON 사본 가운데 지울 것을 고른다(고르기만 한다 — 지우는 일은 `purgeBlobFiles`).
 * 지울 것 = 복사가 본 그대로이고, 복사가 Postgres 로 옮긴 모양(통째 · 건별 · 함께 읽는 예전 파일 · 단일 문서)이며, 그 이름이 Postgres 에 있는 파일.
 * 그 밖의 것은 까닭과 함께 `left` 로 센다 — 모르는 것은 지우지 않는 쪽이다(Blob 이 마지막 사본일 수 있다).
 */
export function planBlobPurge<F extends { pathname: string; uploadedAt?: string; etag?: string }>(
  listing: F[], prefix: string, shape: StoreShape, late: Iterable<{ pathname: string }>, pgNames: ReadonlySet<string>,
): { targets: F[]; left: Map<string, number> } {
  const root = `${prefix.replace(/\/+$/, "")}/`, lateSet = new Set([...late].map((f) => f.pathname));
  const targets: F[] = [], left = new Map<string, number>();
  for (const f of listing) {
    if (!f.pathname.startsWith(root)) continue;
    const parts = f.pathname.slice(root.length).split("/"), folder = parts.length > 1, name = folder ? parts[0] : parts[0].replace(/\.json$/, "");
    const label = folder ? `${name}/` : parts[0];
    const why =
      folder && (name === "files" || name === "secure") ? "앱이 지금도 Blob 에 쓰는 파일"
      : !f.pathname.endsWith(".json") || parts.length > 2 || (folder && !shape.record.has(name)) ? "이 도구가 옮기는 모양이 아닌 파일"
      : lateSet.has(f.pathname) ? "복사 뒤에 쓰인 것 — Postgres 에 없을 수 있음"
      : !folder && shape.record.has(name) && !shape.legacyMerge.has(name) ? "복사 때 옮기지 않은 예전 파일"
      : !pgNames.has(name) ? "Postgres 에 없는 이름"
      : !f.etag ? "판(ETag)을 알 수 없는 파일" : null;
    if (why) bump(left, `${label} (${why})`); else targets.push(f);
  }
  return { targets, left };
}
/** 고른 파일을 지운다. 고른 뒤에 다시 쓰인 파일은 지우지 않는다. 하나가 실패해도 나머지는 이어 간다(다시 돌리면 남은 것만 본다) */
export async function purgeBlobFiles<F extends { pathname: string; etag?: string }>(files: JsonFiles, targets: F[], concurrency = 16): Promise<{ removed: F[]; changed: F[]; failed: F[] }> {
  const removed: F[] = [], changed: F[] = [], failed: F[] = [];
  for (let i = 0; i < targets.length; i += concurrency) await Promise.all(targets.slice(i, i + concurrency).map(async (f) => {
    try { ((await files.remove(f.pathname, f.etag)) === "changed" ? changed : removed).push(f); } catch { failed.push(f); }
  }));
  return { removed, changed, failed };
}

/** `이름 N개` 를 한 줄로(이름 · 건수만) */
export const formatCounts = (m: ReadonlyMap<string, number>) => [...m].sort().map(([k, n]) => `${k} ${n}개`).join(" · ");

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
