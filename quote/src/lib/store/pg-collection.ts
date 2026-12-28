import type { RecordCollection } from "./collection";
import { isSchemaName } from "./pg-schema";

/** 저장 계층이 쓰는 최소한의 SQL 통로. 운영은 pg 풀(`pg.ts`), 시험은 내장 Postgres(PGlite)가 같은 모양으로 넣어 준다 */
export interface Sql {
  query<R = Record<string, unknown>>(text: string, params?: unknown[]): Promise<R[]>;
  /** 매개변수 없는 여러 문장(테이블 정의 등) */
  exec(text: string): Promise<void>;
  tx<T>(fn: (query: Sql["query"]) => Promise<T>): Promise<T>;
}
export type SqlSource = () => Promise<Sql>;
/** Blob 에서의 모양: 통째 파일(`collection()`) · 건별 파일(`recordCollection()`) */
export type CollectionKind = "file" | "record";

const TTL_MS = 5_000;
const parse = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
/** 교착 · 직렬화 실패 — 그 문장(묶음) 전체가 취소된 것이라 다시 해도 된다. Blob 은 이런 때 오류 없이 마지막 저장이 이겼다 */
const RETRY_CODES = new Set(["40P01", "40001"]);
async function retrying<R>(fn: () => Promise<R>): Promise<R> {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= 2 || !RETRY_CODES.has(String((e as { code?: unknown } | null)?.code))) throw e;
      await new Promise((r) => setTimeout(r, 30 * (i + 1) + Math.random() * 40));
    }
  }
}
/** id 로 쓸 수 없는 글자: NUL(텍스트 열에 담지 못한다) · 짝 잃은 서러게이트(UTF-8 로 적지 못한다) */
export const isStorableId = (id: unknown): id is string =>
  typeof id === "string" && id.length > 0 && !id.includes("\u0000") && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(id);

/**
 * Postgres 기반 컬렉션 — JSON 한 건이 한 행이다. Blob 구현과 **같은 동작**을 내도록 맞춘다
 * (시험 `npm run test:store` 는 로컬 파일 구현과 이 구현을 같은 시험에 돌린다 — Blob 구현은 리허설의 `store:pg adapters` 가 읽기만 견준다):
 * - 목록 순서: 통째 파일은 넣은 순서(`seq`), 건별 파일은 id 순.
 * - 읽기 캐시 5초: 통째 파일은 목록 · 단건 모두, 건별 파일은 목록만(단건은 매번 읽는다).
 * - 달라진 점은 쓰기뿐이다: 파일 전체가 아니라 그 행만 바꾸므로 다른 사람이 같은 컬렉션의 다른 건을 저장해도 서로 지우지 않는다.
 * - SQL 은 문서 안을 들여다보지 않는다(id 는 따로 넘긴다). `->>` 로 id 를 꺼내면 그 건의 모든 문자열이 풀려,
 *   Blob 은 받던 글자(`\u0000`, 이모지 중간에서 잘린 글자)가 든 건의 저장이 실패한다.
 */
export class PgCollection<T extends { id: string }> implements RecordCollection<T> {
  private items: T[] | null = null;
  private byId: Map<string, T> | null = null;
  private loadedAt = 0;
  /** 쓰기 · 비우기마다 오른다 — 그보다 먼저 시작한 읽기의 결과는 캐시에 넣지 않는다(방금 저장한 값이 예전 값으로 읽히지 않게) */
  private gen = 0;
  private kindSaved: Promise<void> | null = null;
  private readonly t: string;
  constructor(private sql: SqlSource, schema: string, private name: string, private kind: CollectionKind) {
    if (!isSchemaName(schema)) throw new Error("invalid schema name");
    this.t = `"${schema}"`;
  }
  private drop() { this.items = null; this.byId = null; this.gen++; }
  private async load() {
    if (this.items && this.byId && Date.now() - this.loadedAt < TTL_MS) return { items: this.items, byId: this.byId };
    const order = this.kind === "record" ? `id collate "C"` : `seq, id collate "C"`;
    const gen = this.gen;
    const rows = await (await this.sql()).query<{ data: unknown }>(`select data from ${this.t}.docs where collection = $1 order by ${order}`, [this.name]);
    const items = rows.map((r) => parse<T>(r.data));
    const byId = new Map(items.map((x) => [x.id, x]));
    if (gen === this.gen) { this.items = items; this.byId = byId; this.loadedAt = Date.now(); }
    return { items, byId };
  }
  /** 이 컬렉션의 모양을 적어 둔다(쓰기 전에 한 번). 실패하면 다음 쓰기 때 다시 한다 */
  private saveKind(q: Sql) {
    return (this.kindSaved ??= q.query(
      `insert into ${this.t}.collections as c (name, kind) values ($1, $2) on conflict (name) do update set kind = excluded.kind where c.kind <> excluded.kind`,
      [this.name, this.kind],
    ).then(() => undefined, (e) => { this.kindSaved = null; throw e; }));
  }
  /** 같은 id 가 여러 번 오면 Map 과 같게: 자리는 처음 것, 값은 마지막 것. 문서들과 id 들을 같은 순서의 JSON 배열 둘로 낸다 */
  private payload(items: T[]) {
    const m = new Map<string, T>();
    for (const it of items) {
      if (typeof it?.id !== "string" || !it.id) throw new Error(`[store] ${this.name}: id 가 없는 항목은 저장할 수 없습니다`);
      if (!isStorableId(it.id)) throw new Error(`[store] ${this.name}: id 에 저장할 수 없는 글자가 있습니다`);
      m.set(it.id, it);
    }
    return { json: JSON.stringify([...m.values()]), ids: JSON.stringify([...m.keys()]), empty: m.size === 0 };
  }
  /** 새 건은 맨 뒤에 붙이고, 있던 건은 자리를 그대로 둔 채 내용만 바꾼다. 내용이 같으면 건드리지 않는다 */
  private putSql(reorder: boolean) {
    return `insert into ${this.t}.docs as d (collection, id, data, seq)
      select $1::text, i.id, e.elem, b.base + e.ord
        from json_array_elements($2::json) with ordinality as e(elem, ord)
        join json_array_elements_text($3::json) with ordinality as i(id, ord) using (ord)
       cross join (select coalesce(max(seq), 0) as base from ${this.t}.docs where collection = $1::text) b
      on conflict (collection, id) do update set data = excluded.data, ${reorder
        ? `seq = excluded.seq, updated_at = case when d.data::text is distinct from excluded.data::text then now() else d.updated_at end`
        : `updated_at = now() where d.data::text is distinct from excluded.data::text`}`;
  }

  async list() { const c = await this.load(); return [...c.items]; }
  async get(id: string) {
    if (!isStorableId(id)) return null; // 저장될 수 없는 id 는 있을 수 없다(그대로 보내면 NUL 은 오류, 짝 잃은 글자는 U+FFFD 로 바뀌어 다른 건을 가리킨다)
    if (this.kind === "file") return (await this.load()).byId.get(id) ?? null;
    const rows = await (await this.sql()).query<{ data: unknown }>(`select data from ${this.t}.docs where collection = $1 and id = $2`, [this.name, id]);
    return rows.length ? parse<T>(rows[0].data) : null;
  }
  async upsert(item: T) { await this.upsertMany([item]); return item; }
  async upsertMany(items: T[]) {
    if (!items.length) return 0;
    const p = this.payload(items), q = await this.sql();
    await this.saveKind(q);
    this.drop();
    await retrying(() => q.query(this.putSql(false), [this.name, p.json, p.ids]));
    this.drop();
    return items.length;
  }
  async remove(id: string) {
    if (!isStorableId(id)) return;
    const q = await this.sql();
    this.drop();
    await retrying(() => q.query(`delete from ${this.t}.docs where collection = $1 and id = $2`, [this.name, id]));
    this.drop();
  }
  /** 주어진 목록으로 통째로 바꾼다(한 묶음): 목록에 없는 건은 지우고, 순서는 주어진 순서가 된다 */
  async replaceAll(items: T[]) {
    const p = this.payload(items), q = await this.sql();
    await this.saveKind(q);
    this.drop();
    await retrying(() => q.tx(async (query) => {
      await query(`delete from ${this.t}.docs where collection = $1 and id not in (select i.id from json_array_elements_text($2::json) as i(id))`, [this.name, p.ids]);
      if (!p.empty) await query(this.putSql(true), [this.name, p.json, p.ids]);
    }));
    this.drop();
  }
  async createIfAbsent(item: T) {
    this.payload([item]); // id 검사
    const q = await this.sql();
    await this.saveKind(q);
    this.drop();
    const rows = await retrying(() => q.query(
      `insert into ${this.t}.docs (collection, id, data, seq)
       values ($1::text, $2::text, $3::json, coalesce((select max(seq) from ${this.t}.docs where collection = $1::text), 0) + 1)
       on conflict (collection, id) do nothing returning id`,
      [this.name, item.id, JSON.stringify(item)],
    ));
    this.drop();
    return rows.length === 1;
  }
}

/** 단일 문서(설정 등). 없으면 null */
export async function pgReadDoc<T>(sql: SqlSource, schema: string, name: string): Promise<T | null> {
  if (!isSchemaName(schema)) throw new Error("invalid schema name");
  const rows = await (await sql()).query<{ data: unknown }>(`select data from "${schema}".singletons where name = $1`, [name]);
  return rows.length ? parse<T>(rows[0].data) : null;
}
export async function pgWriteDoc(sql: SqlSource, schema: string, name: string, doc: unknown): Promise<void> {
  if (!isSchemaName(schema)) throw new Error("invalid schema name");
  await (await sql()).query(
    `insert into "${schema}".singletons as s (name, data) values ($1, $2::json)
     on conflict (name) do update set data = excluded.data, updated_at = now() where s.data::text is distinct from excluded.data::text`,
    [name, JSON.stringify(doc)],
  );
}
