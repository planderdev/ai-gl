import { promises as fs } from "node:fs";
import path from "node:path";
import { resolveDataDir } from "./data-dir";
import { BlobCollection, BlobRecordCollection, blobReadJson, blobWriteJson } from "./blob-collection";
import { PgCollection, pgReadDoc, pgWriteDoc, type CollectionKind } from "./pg-collection";
import { pgSchemaName } from "./pg-schema";
import { pgSql } from "./pg";

/** Vercel Blob 토큰이 있는가 — 이미지 · 여권 사본 같은 **파일**이 Blob 에 놓이는지를 정한다(`files.ts`). JSON 데이터의 위치는 `storeDriver()` 가 정한다 */
export const isBlobEnabled = () => !!process.env.BLOB_READ_WRITE_TOKEN;

/**
 * JSON 데이터(컬렉션 · 단일 문서)를 어디에 두는가.
 * - `STORE_DRIVER` 가 없으면 지금까지와 같다: Blob 토큰이 있으면 Blob, 없으면 로컬 JSON 파일.
 * - `STORE_DRIVER=postgres` 면 Postgres(Supabase). 파일(`files.ts`)은 그대로 Blob 에 둔다.
 * - 모르는 값은 조용히 넘기지 않고 멈춘다 — 설정 실수로 자료가 두 곳으로 갈리는 일을 막는다.
 */
export type StoreDriver = "file" | "blob" | "postgres";
export function storeDriver(): StoreDriver {
  const v = (process.env.STORE_DRIVER ?? "").trim().toLowerCase();
  if (!v) return isBlobEnabled() ? "blob" : "file";
  if (v === "postgres") return "postgres";
  if (v === "file") return "file";
  if (v === "blob") { if (!isBlobEnabled()) throw new Error("[store] STORE_DRIVER=blob 인데 BLOB_READ_WRITE_TOKEN 이 없습니다"); return "blob"; }
  throw new Error("[store] STORE_DRIVER 는 postgres · blob · file 가운데 하나입니다");
}

/** 컬렉션(id 키). 구현은 로컬 파일 · Vercel Blob · Postgres(`pg-collection.ts`) 셋이고 같은 동작을 내도록 맞춘다(`npm run test:store` 는 로컬 파일 · Postgres 구현을 같은 시험에 돌린다) */
export interface Collection<T extends { id: string }> {
  list(): Promise<T[]>;
  get(id: string): Promise<T | null>;
  upsert(item: T): Promise<T>;
  upsertMany(items: T[]): Promise<number>;
  remove(id: string): Promise<void>;
  replaceAll(items: T[]): Promise<void>;
}
/** 건별로 저장해 동시 쓰기에 안전한 컬렉션. createIfAbsent 는 같은 id 가 이미 있으면 false */
export interface RecordCollection<T extends { id: string }> extends Collection<T> {
  createIfAbsent(item: T): Promise<boolean>;
}

class FileCollection<T extends { id: string }> implements RecordCollection<T> {
  private cache: Map<string, T> | null = null;
  private writing: Promise<void> = Promise.resolve();
  constructor(private file: string) {}
  private async load() {
    if (this.cache) return this.cache;
    try {
      const arr = JSON.parse(await fs.readFile(this.file, "utf8")) as T[];
      this.cache = new Map(arr.map((x) => [x.id, x]));
    } catch {
      this.cache = new Map();
    }
    return this.cache;
  }
  private persist() {
    this.writing = this.writing.then(async () => {
      const m = await this.load();
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      await fs.writeFile(tmp, JSON.stringify([...m.values()], null, 2), "utf8");
      await fs.rename(tmp, this.file);
    });
    return this.writing;
  }
  async list() { return [...(await this.load()).values()]; }
  async get(id: string) { return (await this.load()).get(id) ?? null; }
  async upsert(item: T) { (await this.load()).set(item.id, item); await this.persist(); return item; }
  async upsertMany(items: T[]) { const m = await this.load(); for (const it of items) m.set(it.id, it); await this.persist(); return items.length; }
  async remove(id: string) { (await this.load()).delete(id); await this.persist(); }
  async replaceAll(items: T[]) { this.cache = new Map(items.map((x) => [x.id, x])); await this.persist(); }
  async createIfAbsent(item: T) { const m = await this.load(); if (m.has(item.id)) return false; m.set(item.id, item); await this.persist(); return true; }
}

/** 저장 위치에 맞는 구현을 만든다. `kind` 는 Blob 에서의 모양(통째 파일 · 건별 파일)이고 Postgres 는 그 모양의 순서 · 캐시 규칙을 따른다 */
function make<T extends { id: string }>(name: string, kind: CollectionKind): Collection<T> | RecordCollection<T> {
  switch (storeDriver()) {
    case "postgres": return new PgCollection<T>(pgSql, pgSchemaName(), name, kind);
    case "blob": return kind === "record" ? new BlobRecordCollection<T>(name) : new BlobCollection<T>(name);
    default: return new FileCollection<T>(path.join(resolveDataDir(), `${name}.json`));
  }
}

const g = globalThis as unknown as { __aiglCollections?: Map<string, Collection<{ id: string }>> };
export function collection<T extends { id: string }>(name: string): Collection<T> {
  g.__aiglCollections ??= new Map();
  if (!g.__aiglCollections.has(name)) g.__aiglCollections.set(name, make<T>(name, "file") as unknown as Collection<{ id: string }>);
  return g.__aiglCollections.get(name) as unknown as Collection<T>;
}

const gr = globalThis as unknown as { __aiglRecordCollections?: Map<string, RecordCollection<{ id: string }>> };
export function recordCollection<T extends { id: string }>(name: string): RecordCollection<T> {
  gr.__aiglRecordCollections ??= new Map();
  if (!gr.__aiglRecordCollections.has(name)) gr.__aiglRecordCollections.set(name, make<T>(name, "record") as unknown as RecordCollection<{ id: string }>);
  return gr.__aiglRecordCollections.get(name) as unknown as RecordCollection<T>;
}

/** 단일 문서(설정 등) */
export async function readDoc<T>(name: string, fallback: T): Promise<T> {
  const driver = storeDriver();
  if (driver === "postgres") { try { return { ...fallback, ...((await pgReadDoc<T>(pgSql, pgSchemaName(), name)) ?? {}) }; } catch { return fallback; } }
  if (driver === "blob") { try { return { ...fallback, ...((await blobReadJson<T>(name)) ?? {}) }; } catch { return fallback; } }
  try { return { ...fallback, ...(JSON.parse(await fs.readFile(path.join(resolveDataDir(), `${name}.json`), "utf8")) as T) }; }
  catch { return fallback; }
}
/**
 * 단일 문서를 읽되 실패를 숨기지 않는다: 문서가 없으면 null, 읽지 못하면 던진다.
 * `readDoc` 은 읽지 못해도 기본값을 돌려주므로, 그 값으로 무언가를 **지우는** 곳(로그인 이력 보관 기간)에서는 이쪽을 쓴다.
 */
export async function readDocStrict<T>(name: string): Promise<T | null> {
  const driver = storeDriver();
  if (driver === "postgres") return pgReadDoc<T>(pgSql, pgSchemaName(), name);
  if (driver === "blob") return blobReadJson<T>(name);
  try { return JSON.parse(await fs.readFile(path.join(resolveDataDir(), `${name}.json`), "utf8")) as T; }
  catch (e) { if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null; throw e; }
}
export async function writeDoc<T>(name: string, doc: T): Promise<T> {
  const driver = storeDriver();
  if (driver === "postgres") { await pgWriteDoc(pgSql, pgSchemaName(), name, doc); return doc; }
  if (driver === "blob") { await blobWriteJson(name, doc); return doc; }
  const file = path.join(resolveDataDir(), `${name}.json`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(doc, null, 2), "utf8");
  return doc;
}

export const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const nowIso = () => new Date().toISOString();
