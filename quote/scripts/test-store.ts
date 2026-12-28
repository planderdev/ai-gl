/**
 * 저장 계층 시험 — `npm run test:store`. 운영 · Supabase 에 닿지 않는다(로컬 임시 폴더 + 내장 Postgres(PGlite) + 메모리 Blob).
 * `npm run test:store:real` 은 같은 시험을 실제 Supabase 에 돌린다: 운영 드라이버(pg) · 풀러를 거쳐, 이름이 매번 다른 시험용 스키마 두 개를
 * 만들어 쓰고 끝나면 지운다(운영 스키마 aigl 과 Blob 은 건드리지 않는다). 접속 주소는 `.env.store.local` 에서 읽는다.
 *  1) 같은 시험을 로컬 파일 구현과 Postgres 구현에 돌려 동작이 같은지 본다.
 *  2) Postgres 에서만 달라지는 것(행 단위 저장 · 이력 · 보관 규칙)을 본다.
 *  3) Blob → Postgres 복사 · 대조 · Postgres → Blob 되돌리기를 왕복으로 본다.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { RecordCollection } from "../src/lib/store/collection";
import { PgCollection, pgReadDoc, pgWriteDoc, type CollectionKind, type Sql } from "../src/lib/store/pg-collection";
import { diffSnapshots, initSchema, loadSnapshot, readBlobSnapshot, readPgSnapshot, writeMeta, writeSnapshotToBlob, type JsonFiles } from "../src/lib/store/pg-migrate";
import { schemaSql } from "../src/lib/store/pg-schema";
import { loadStoreUrl, readStoreUrl, withStorePassword } from "./lib/local-env";

type Item = { id: string; [k: string]: unknown };
const REAL = process.env.STORE_TEST_REAL === "1";
const tag = REAL ? `_${Math.random().toString(36).slice(2, 8)}` : "";
const S = `aigl_test${tag}`, M = `aigl_mig${tag}`;
let db: PGlite | null = null, sql: Sql, dataDir: string;
const source = async () => sql;

before(async () => {
  if (REAL) {
    if (!loadStoreUrl()) throw new Error("접속 주소가 없습니다 — 먼저 `npm run -s store:pg -- set-url`");
    sql = await (await import("../src/lib/store/pg")).pgSql();
  } else {
    const lite = (db = new PGlite());
    const rowsOf = (r: { rows: unknown[] }) => r.rows;
    sql = {
      query: async <R,>(text: string, params?: unknown[]) => rowsOf(await lite.query(text, params as never[])) as R[],
      exec: async (text) => { await lite.exec(text); },
      tx: (fn) => lite.transaction((tx) => fn(async <R,>(text: string, params?: unknown[]) => rowsOf(await tx.query(text, params as never[])) as R[])) as Promise<never>,
    };
  }
  await initSchema(sql, S);
  dataDir = mkdtempSync(path.join(os.tmpdir(), "aigl-store-test-"));
});
after(async () => {
  if (REAL) { await sql.exec(`drop schema if exists "${S}" cascade; drop schema if exists "${M}" cascade;`); await (await import("../src/lib/store/pg")).pgEnd(); }
  else await db?.close();
  rmSync(dataDir, { recursive: true, force: true });
});

let seq = 0;
const fresh = (p: string) => `${p}-${++seq}`;
const pg = <T extends Item = Item>(name: string, kind: CollectionKind) => new PgCollection<T>(source, S, name, kind);
const history = (collection: string) => sql.query<{ id: string; op: string; data: Item }>(`select id, op, data from "${S}".docs_history where collection = $1 order by hid`, [collection]);

/** 세 구현이 함께 지켜야 하는 동작. `ordered` 가 false 면(건별) 목록 순서는 id 순이다 */
function contract(label: string, make: () => Promise<RecordCollection<Item>>, ordered: boolean) {
  const ids = async (c: RecordCollection<Item>) => (await c.list()).map((x) => x.id);
  const expectIds = (got: string[], want: string[]) => assert.deepEqual(got, ordered ? want : [...want].sort());
  describe(label, () => {
    test("빈 컬렉션 · 없는 건", async () => {
      const c = await make();
      assert.deepEqual(await c.list(), []);
      assert.equal(await c.get("none"), null);
      await c.remove("none");
    });
    test("넣기 · 고치기 · 지우기와 목록 순서", async () => {
      const c = await make();
      await c.upsert({ id: "b", v: 1 });
      await c.upsert({ id: "a", v: 1 });
      await c.upsert({ id: "c", v: 1 });
      expectIds(await ids(c), ["b", "a", "c"]);
      assert.deepEqual(await c.upsert({ id: "a", v: 2 }), { id: "a", v: 2 });
      expectIds(await ids(c), ["b", "a", "c"]); // 고쳐도 자리는 그대로
      assert.deepEqual(await c.get("a"), { id: "a", v: 2 });
      await c.remove("b");
      expectIds(await ids(c), ["a", "c"]);
      assert.equal(await c.get("b"), null);
      await c.upsert({ id: "b", v: 3 });
      expectIds(await ids(c), ["a", "c", "b"]); // 지웠다 다시 넣으면 맨 뒤
    });
    test("여러 건 넣기: 같은 id 는 처음 자리 · 마지막 값", async () => {
      const c = await make();
      await c.upsert({ id: "x", v: 0 });
      assert.equal(await c.upsertMany([{ id: "m", v: 1 }, { id: "x", v: 1 }, { id: "k", v: 1 }, { id: "m", v: 2 }]), 4);
      expectIds(await ids(c), ["x", "m", "k"]);
      assert.deepEqual(await c.get("m"), { id: "m", v: 2 });
      assert.deepEqual(await c.get("x"), { id: "x", v: 1 });
      assert.equal(await c.upsertMany([]), 0);
    });
    test("통째로 바꾸기: 순서는 주어진 대로 · 없는 건은 지움", async () => {
      const c = await make();
      await c.upsertMany([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }]);
      await c.replaceAll([{ id: "d", v: 9 }, { id: "z" }, { id: "b" }]);
      expectIds(await ids(c), ["d", "z", "b"]);
      assert.deepEqual(await c.get("d"), { id: "d", v: 9 });
      assert.equal(await c.get("a"), null);
      await c.replaceAll([]);
      assert.deepEqual(await c.list(), []);
    });
    test("없을 때만 만들기", async () => {
      const c = await make();
      assert.equal(await c.createIfAbsent({ id: "one", v: 1 }), true);
      assert.equal(await c.createIfAbsent({ id: "one", v: 2 }), false);
      assert.deepEqual(await c.get("one"), { id: "one", v: 1 });
    });
    test("내용을 그대로 돌려준다(키 순서 · 한글 · 특수 문자 · 중첩 값)", async () => {
      const c = await make();
      const item: Item = {
        id: "예약-한글 id/슬래시?&=#%", z: 1, a: { y: [3, 2, 1], x: null, "키 순서": true }, text: "줄\n바꿈\t탭 \"따옴표\" \\역슬래시 '작은' 😀 <b>&amp;</b>",
        n: [0, -1, 1.5, 1e21, 0.1 + 0.2, 12345678901234567890], empty: "", arr: [], obj: {}, deep: { a: { b: { c: { d: [{ e: "f" }] } } } },
      };
      await c.upsert(item);
      assert.equal(JSON.stringify(await c.get(item.id)), JSON.stringify(item)); // 키 순서까지 같아야 한다
      assert.equal(JSON.stringify((await c.list())[0]), JSON.stringify(item));
      await c.remove(item.id);
      assert.equal(await c.get(item.id), null);
    });
  });
}

describe("저장 구현이 같은 동작을 낸다", () => {
  contract("로컬 파일", async () => {
    process.env.DATA_DIR = dataDir; delete process.env.STORE_DRIVER; delete process.env.BLOB_READ_WRITE_TOKEN;
    const { recordCollection } = await import("../src/lib/store/collection");
    return recordCollection<Item>(fresh("file"));
  }, true);
  contract("Postgres · 통째 파일 모양", async () => pg(fresh("pgfile"), "file"), true);
  contract("Postgres · 건별 파일 모양", async () => pg(fresh("pgrecord"), "record"), false);
});

describe("Postgres 에서 달라지는 것", () => {
  test("두 서버가 같은 컬렉션의 다른 건을 저장해도 서로 지우지 않는다", async () => {
    const name = fresh("two");
    const a = pg(name, "file"), b = pg(name, "file");
    await a.list(); await b.list(); // 둘 다 빈 목록을 캐시에 들고 있다
    await Promise.all([a.upsert({ id: "from-a" }), b.upsert({ id: "from-b" })]);
    assert.deepEqual((await pg(name, "file").list()).map((x) => x.id).sort(), ["from-a", "from-b"]);
  });
  test("id 없는 항목은 저장하지 않는다", async () => {
    await assert.rejects(pg(fresh("noid"), "file").upsert({ id: "" }), /id 가 없는/);
  });
  test("컬렉션의 모양을 적어 둔다", async () => {
    const name = fresh("kind");
    await pg(name, "file").upsert({ id: "1" });
    const kind = async () => (await sql.query<{ kind: string }>(`select kind from "${S}".collections where name = $1`, [name]))[0]?.kind;
    assert.equal(await kind(), "file");
    await pg(name, "record").upsert({ id: "2" });
    assert.equal(await kind(), "record");
  });
  test("고친 건은 이전 값을 남기고, 같은 내용으로 저장하면 아무것도 남기지 않는다", async () => {
    const name = fresh("hist"), c = pg(name, "file");
    await c.upsert({ id: "1", v: 1 });
    const at = async () => (await sql.query<{ t: string }>(`select updated_at::text as t from "${S}".docs where collection = $1 and id = '1'`, [name]))[0].t;
    const t0 = await at();
    await c.upsert({ id: "1", v: 1 });
    assert.equal(await at(), t0);
    assert.deepEqual(await history(name), []);
    await c.upsert({ id: "1", v: 2 });
    assert.deepEqual(await history(name), [{ id: "1", op: "U", data: { id: "1", v: 1 } }]);
  });
  test("개인정보가 들 수 있는 컬렉션(기본): 지우면 이전 값도 함께 지운다", async () => {
    const name = fresh("personal"), c = pg(name, "record");
    await c.upsert({ id: "m1", phone: "old" });
    await c.upsert({ id: "m1", phone: "new" });
    await c.upsert({ id: "m2", phone: "x" }); await c.upsert({ id: "m2", phone: "y" });
    assert.equal((await history(name)).length, 2);
    await c.remove("m1");
    assert.deepEqual((await history(name)).map((h) => h.id), ["m2"]);
  });
  test("기준 자료(products 등): 지운 건을 남긴다 — 통째로 바꾸다 빠진 건도", async () => {
    const c = pg("products", "file");
    await c.replaceAll([{ id: "p1", name: "A" }, { id: "p2", name: "B" }, { id: "p3", name: "C" }]);
    await c.remove("p1");
    await c.replaceAll([{ id: "p3", name: "C" }]); // p2 가 빠진다. p3 는 그대로라 이력 없음
    assert.deepEqual(await history("products"), [{ id: "p1", op: "D", data: { id: "p1", name: "A" } }, { id: "p2", op: "D", data: { id: "p2", name: "B" } }]);
    await c.replaceAll([]);
  });
  test("이력을 남기지 않는 컬렉션(운임 · 로그 · 여권 정보)", async () => {
    for (const name of ["fares", "login-logs", "inquiry-passports"]) {
      const c = pg(name, name === "inquiry-passports" ? "record" : "file");
      await c.upsert({ id: "1", v: 1 }); await c.upsert({ id: "1", v: 2 }); await c.remove("1");
      assert.deepEqual(await history(name), [], name);
    }
  });
  test("보관 기간이 지난 이력만 지운다", async () => {
    const add = (collection: string, days: number) => sql.query(`insert into "${S}".docs_history (collection, id, op, data, changed_at) values ($1, 'old', 'U', '{}'::json, now() - make_interval(days => $2))`, [collection, days]);
    await add("purge-default", 29); await add("purge-default", 31); await add("hotels", 60); await add("hotels", 91);
    const [{ n }] = await sql.query<{ n: number }>(`select "${S}".purge_history() as n`);
    assert.equal(n, 2);
    const left = await sql.query<{ collection: string }>(`select collection from "${S}".docs_history where id = 'old' order by collection`);
    assert.deepEqual(left.map((r) => r.collection), ["hotels", "purge-default"]);
  });
  test("단일 문서: 없으면 null, 키 순서 그대로, 고치면 이전 값을 남긴다(사용량 카운터는 남기지 않는다)", async () => {
    assert.equal(await pgReadDoc(source, S, "settings-x"), null);
    await pgWriteDoc(source, S, "settings-x", { z: 1, a: 2 });
    assert.equal(JSON.stringify(await pgReadDoc(source, S, "settings-x")), '{"z":1,"a":2}');
    await pgWriteDoc(source, S, "settings-x", { z: 1, a: 3 });
    assert.deepEqual((await history("@settings-x")).map((h) => h.data), [{ z: 1, a: 2 }]);
    await pgWriteDoc(source, S, "agent-usage", { day: "d", n: 1 }); await pgWriteDoc(source, S, "agent-usage", { day: "d", n: 2 });
    assert.deepEqual(await history("@agent-usage"), []);
  });
  test("테이블 정의는 여러 번 돌려도 된다", async () => {
    const before = await sql.query<{ n: number }>(`select count(*)::int as n from "${S}".docs`);
    await sql.exec(schemaSql(S)); await initSchema(sql, S);
    assert.deepEqual(await sql.query<{ n: number }>(`select count(*)::int as n from "${S}".docs`), before);
  });
});

describe("저장 위치 고르기(STORE_DRIVER)", () => {
  test("없으면 지금까지와 같고, 모르는 값은 멈춘다", async () => {
    const { storeDriver } = await import("../src/lib/store/collection");
    const keep = { d: process.env.STORE_DRIVER, b: process.env.BLOB_READ_WRITE_TOKEN };
    try {
      delete process.env.STORE_DRIVER; delete process.env.BLOB_READ_WRITE_TOKEN;
      assert.equal(storeDriver(), "file");
      process.env.BLOB_READ_WRITE_TOKEN = "t"; assert.equal(storeDriver(), "blob");
      process.env.STORE_DRIVER = "postgres"; assert.equal(storeDriver(), "postgres");
      process.env.STORE_DRIVER = " Postgres "; assert.equal(storeDriver(), "postgres");
      process.env.STORE_DRIVER = "file"; assert.equal(storeDriver(), "file");
      process.env.STORE_DRIVER = "supabase"; assert.throws(() => storeDriver(), /STORE_DRIVER/);
      delete process.env.BLOB_READ_WRITE_TOKEN; process.env.STORE_DRIVER = "blob"; assert.throws(() => storeDriver(), /BLOB_READ_WRITE_TOKEN/);
    } finally {
      if (keep.d === undefined) delete process.env.STORE_DRIVER; else process.env.STORE_DRIVER = keep.d;
      if (keep.b === undefined) delete process.env.BLOB_READ_WRITE_TOKEN; else process.env.BLOB_READ_WRITE_TOKEN = keep.b;
    }
  });
});

describe("접속 주소 읽기(set-url)", () => {
  const COPIED = "postgresql://postgres.abcdefghijklmnop:[YOUR-PASSWORD]@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres";
  test("대시보드에서 복사한 그대로면 비밀번호를 따로 받는다", () => {
    const r = readStoreUrl(`  ${COPIED}\n`);
    assert.equal(r.needsPassword, true);
    assert.deepEqual([r.url.username, r.url.hostname, r.url.port, r.url.pathname], ["postgres.abcdefghijklmnop", "aws-0-ap-northeast-2.pooler.supabase.com", "6543", "/postgres"]);
    assert.equal(readStoreUrl("postgres://u@h:5432/db").needsPassword, true);
    assert.equal(readStoreUrl("postgresql://u:real-pw@h:6543/db").needsPassword, false);
  });
  test("특수 문자가 든 비밀번호도 드라이버가 같은 글자로 읽는다", async () => {
    const { parse } = await import("pg-connection-string");
    for (const pw of ["abcDEF123", "p@ss:w/rd?#[x]&=+ %41%zz", "한글 비밀번호!*'()~", "a\\b\"c$d`e"]) {
      const got = parse(withStorePassword(readStoreUrl(COPIED).url, pw));
      assert.deepEqual([got.password, got.user, got.host, got.port, got.database], [pw, "postgres.abcdefghijklmnop", "aws-0-ap-northeast-2.pooler.supabase.com", "6543", "postgres"], pw);
    }
  });
  test("주소가 아니면 이유를 말한다", () => {
    assert.throws(() => readStoreUrl("https://example.com/x"), /postgresql:\/\//);
    assert.throws(() => readStoreUrl("그냥 글자"), /형식/);
  });
});

/** 메모리 Blob */
function memFiles(init: Record<string, unknown> = {}): JsonFiles & { map: Map<string, string> } {
  const map = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  return {
    map,
    list: async (prefix) => [...map.keys()].filter((p) => p.startsWith(prefix)).map((pathname) => ({ pathname })),
    read: async (p) => map.get(p) ?? null,
    write: async (p, t) => { map.set(p, t); },
    remove: async (p) => { map.delete(p); },
  };
}

describe("Blob ↔ Postgres 복사 · 대조 · 되돌리기", () => {
  const LEGACY = new Set(["cms-bookings"]);
  const blob = () => memFiles({
    "ai-gl/hotels.json": [{ id: "h2", name: "둘", rates: { b: 1, a: 2 } }, { id: "h1", name: "하나" }],
    "ai-gl/products.json": [],
    "ai-gl/settings.json": { fx: 9.5, updatedAt: "t" },
    "ai-gl/cms-bookings.json": [{ id: "B1", from: "legacy" }, { id: "B0", from: "legacy-only" }],
    "ai-gl/cms-bookings/B2.json": { id: "B2", from: "record" },
    "ai-gl/cms-bookings/B1.json": { id: "B1", from: "record" },
    "ai-gl/cms-inquiries.json": [{ id: "stale", note: "앱이 읽지 않는 예전 파일" }],
    "ai-gl/cms-inquiries/I1.json": { id: "I1" },
    [`ai-gl/member-links/${encodeURIComponent("회원 1")}.json`]: { id: "회원 1", bookings: [] },
    "ai-gl/files/poster_abc.png": "(binary)",
    "ai-gl/secure/pp_abc.bin": "(sealed)",
    "ai-gl-other/hotels.json": [{ id: "다른 접두어" }],
  });
  before(async () => { await initSchema(sql, M); });

  test("Blob 을 읽어 넣으면 대조가 같다 — 예전 파일은 앱과 같은 규칙으로만 합친다", async () => {
    const files = blob(), snap = await readBlobSnapshot(files, "ai-gl", LEGACY);
    assert.deepEqual([...snap.collections.keys()].sort(), ["cms-bookings", "cms-inquiries", "hotels", "member-links", "products"]);
    assert.deepEqual(snap.collections.get("cms-bookings")!.items.map((x) => x.id), ["B0", "B1", "B2"]);
    assert.equal(snap.collections.get("cms-bookings")!.items.find((x) => x.id === "B1")!.text, '{"id":"B1","from":"record"}'); // 건별이 이긴다
    assert.deepEqual(snap.collections.get("cms-inquiries")!.items.map((x) => x.id), ["I1"]);
    assert.deepEqual([...snap.singletons.keys()], ["settings"]);
    assert.equal([...snap.skipped.values()].reduce((a, b) => a + b, 0), 3); // 이미지 1 · 여권 사본 1 · 읽지 않는 예전 파일 1
    assert.deepEqual(await loadSnapshot(sql, M, snap), { collections: 5, docs: 7, singletons: 1 });
    assert.equal(diffSnapshots(snap, await readPgSnapshot(sql, M)).same, true);
    // 앱의 Postgres 구현으로 읽어도 순서 · 키 순서가 그대로다
    assert.equal(JSON.stringify(await new PgCollection<Item>(source, M, "hotels", "file").list()), '[{"id":"h2","name":"둘","rates":{"b":1,"a":2}},{"id":"h1","name":"하나"}]');
    assert.deepEqual(await pgReadDoc(source, M, "settings"), { fx: 9.5, updatedAt: "t" });
  });
  test("다른 곳이 있으면 대조가 알려 준다", async () => {
    const snap = await readBlobSnapshot(blob(), "ai-gl", LEGACY);
    await sql.query(`update "${M}".docs set data = '{"id":"h1","name":"바뀜"}'::json where collection = 'hotels' and id = 'h1'`);
    await sql.query(`delete from "${M}".docs where collection = 'cms-bookings' and id = 'B0'`);
    await sql.query(`insert into "${M}".docs (collection, id, data, seq) values ('member-links', 'extra', '{"id":"extra"}'::json, 99)`);
    const d = diffSnapshots(snap, await readPgSnapshot(sql, M));
    assert.equal(d.same, false);
    const line = (n: string) => d.lines.find((l) => l.name === n)!;
    assert.deepEqual([line("hotels").changed, line("cms-bookings").missing, line("member-links").extra], [1, 1, 1]);
  });
  test("차 있는 스키마는 --replace 가 있어야 다시 넣고, 운영이 쓰는 중이면 거절한다", async () => {
    const snap = await readBlobSnapshot(blob(), "ai-gl", LEGACY);
    await assert.rejects(loadSnapshot(sql, M, snap), /--replace/);
    await loadSnapshot(sql, M, snap, { replace: true });
    assert.equal(diffSnapshots(snap, await readPgSnapshot(sql, M)).same, true);
    await writeMeta(sql, M, "live", { on: true });
    await assert.rejects(loadSnapshot(sql, M, snap, { replace: true }), /운영이 쓰고 있는/);
    await writeMeta(sql, M, "live", { on: false });
  });
  test("전환 뒤 앱이 고친 내용을 Blob 으로 되돌려 쓰면, Blob 구현이 읽는 모양 그대로다", async () => {
    const files = blob();
    await loadSnapshot(sql, M, await readBlobSnapshot(files, "ai-gl", LEGACY), { replace: true });
    const col = <T extends Item = Item>(name: string, kind: CollectionKind) => new PgCollection<T>(source, M, name, kind);
    await col("hotels", "file").upsert({ id: "h3", name: "셋" });
    await col("hotels", "file").upsert({ id: "h2", name: "둘(수정)" });
    await col("products", "file").upsert({ id: "p9" });
    await col("cms-bookings", "record").remove("B0"); // 예전 파일에만 있던 건을 지운다
    await col("cms-bookings", "record").remove("B2");
    await col("cms-inquiries", "record").upsert({ id: "I2" });
    await col("new-collection", "file").upsert({ id: "n1" });
    await pgWriteDoc(source, M, "settings", { fx: 9.9 });
    const r = await writeSnapshotToBlob(files, "ai-gl", await readPgSnapshot(sql, M));
    assert.equal(r.removed, 1); // cms-bookings/B2.json
    const json = (p: string) => JSON.parse(files.map.get(p)!);
    assert.deepEqual(json("ai-gl/hotels.json").map((x: Item) => [x.id, x.name]), [["h2", "둘(수정)"], ["h1", "하나"], ["h3", "셋"]]);
    assert.deepEqual(json("ai-gl/products.json"), [{ id: "p9" }]);
    assert.deepEqual(json("ai-gl/new-collection.json"), [{ id: "n1" }]);
    assert.deepEqual(json("ai-gl/settings.json"), { fx: 9.9 });
    assert.deepEqual(json("ai-gl/cms-bookings.json"), []); // 비우지 않으면 지운 B0 이 예전 파일에서 되살아난다
    assert.deepEqual([...files.map.keys()].filter((p) => p.startsWith("ai-gl/cms-bookings/")), ["ai-gl/cms-bookings/B1.json"]);
    assert.deepEqual(json("ai-gl/cms-inquiries/I2.json"), { id: "I2" });
    assert.deepEqual(json("ai-gl/cms-inquiries.json"), []);
    assert.equal(files.map.get("ai-gl/files/poster_abc.png"), "(binary)"); // 파일은 건드리지 않는다
    assert.equal(files.map.get("ai-gl/secure/pp_abc.bin"), "(sealed)");
    assert.deepEqual(json("ai-gl-other/hotels.json"), [{ id: "다른 접두어" }]);
    // 되돌려 쓴 Blob 을 다시 읽으면 Postgres 와 같다(왕복)
    assert.equal(diffSnapshots(await readPgSnapshot(sql, M), await readBlobSnapshot(files, "ai-gl", LEGACY)).same, true);
  });
});
