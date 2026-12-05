import { promises as fs } from "node:fs";
import path from "node:path";
import { resolveDataDir } from "./data-dir";
import { BlobCollection, BlobRecordCollection, blobReadJson, blobWriteJson } from "./blob-collection";

/** Vercel Blob 토큰이 있으면 Blob, 아니면 로컬 JSON 파일 */
export const isBlobEnabled = () => !!process.env.BLOB_READ_WRITE_TOKEN;

/** 파일 기반 컬렉션(id 키). 인터페이스를 유지한 채 Supabase 구현으로 교체 가능. */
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

const g = globalThis as unknown as { __aiglCollections?: Map<string, Collection<{ id: string }>> };
export function collection<T extends { id: string }>(name: string): Collection<T> {
  g.__aiglCollections ??= new Map();
  if (!g.__aiglCollections.has(name)) g.__aiglCollections.set(name, isBlobEnabled() ? new BlobCollection<T>(name) : new FileCollection<T>(path.join(resolveDataDir(), `${name}.json`)));
  return g.__aiglCollections.get(name) as unknown as Collection<T>;
}

const gr = globalThis as unknown as { __aiglRecordCollections?: Map<string, RecordCollection<{ id: string }>> };
export function recordCollection<T extends { id: string }>(name: string): RecordCollection<T> {
  gr.__aiglRecordCollections ??= new Map();
  if (!gr.__aiglRecordCollections.has(name)) gr.__aiglRecordCollections.set(name, isBlobEnabled() ? new BlobRecordCollection<T>(name) : new FileCollection<T>(path.join(resolveDataDir(), `${name}.json`)));
  return gr.__aiglRecordCollections.get(name) as unknown as RecordCollection<T>;
}

/** 단일 문서(설정 등) */
export async function readDoc<T>(name: string, fallback: T): Promise<T> {
  if (isBlobEnabled()) { try { return { ...fallback, ...((await blobReadJson<T>(name)) ?? {}) }; } catch { return fallback; } }
  try { return { ...fallback, ...(JSON.parse(await fs.readFile(path.join(resolveDataDir(), `${name}.json`), "utf8")) as T) }; }
  catch { return fallback; }
}
/**
 * 단일 문서를 읽되 실패를 숨기지 않는다: 문서가 없으면 null, 읽지 못하면 던진다.
 * `readDoc` 은 읽지 못해도 기본값을 돌려주므로, 그 값으로 무언가를 **지우는** 곳(로그인 이력 보관 기간)에서는 이쪽을 쓴다.
 */
export async function readDocStrict<T>(name: string): Promise<T | null> {
  if (isBlobEnabled()) return blobReadJson<T>(name);
  try { return JSON.parse(await fs.readFile(path.join(resolveDataDir(), `${name}.json`), "utf8")) as T; }
  catch (e) { if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null; throw e; }
}
export async function writeDoc<T>(name: string, doc: T): Promise<T> {
  if (isBlobEnabled()) { await blobWriteJson(name, doc); return doc; }
  const file = path.join(resolveDataDir(), `${name}.json`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(doc, null, 2), "utf8");
  return doc;
}

export const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const nowIso = () => new Date().toISOString();
