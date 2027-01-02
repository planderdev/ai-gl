/**
 * 저장 계층 시험 — `npm run test:store`. 운영 · Supabase 에 닿지 않는다(로컬 임시 폴더 + 내장 Postgres(PGlite) + 메모리 Blob).
 * `npm run test:store:real` 은 같은 시험을 실제 Supabase 에 돌린다: 운영 드라이버(pg) · 풀러를 거쳐, 이름이 매번 다른 시험용 스키마
 * (`aigl_test_…` · `aigl_mig_…` · `aigl_cli_…` 셋과 잠깐 쓰는 `…_fa` · `…_fb` · `…_w` · `…_i`)를 만들어 쓰고 끝나면 지운다. 시험 하나는 pg_cron 에
 * 일정을 하나 걸었다가 지운다. 운영 스키마 aigl 과 Blob 은 건드리지 않는다. 접속 주소는 `.env.store.local` 에서 읽는다.
 * 중간에 끊겼다면 `store:pg -- drop --schema <이름>` 으로 지운다(drop 은 남아 있는 aigl_… 스키마를 찍어 준다).
 *  1) 같은 시험을 로컬 파일 구현과 Postgres 구현에 돌려 동작이 같은지 본다.
 *  2) Postgres 에서만 달라지는 것(행 단위 저장 · 이력 · 보관 규칙)을 본다.
 *  3) Blob → Postgres 복사 · 대조 · Postgres → Blob 되돌리기를 왕복으로 본다.
 *  4) 읽기가 실패했을 때 앱의 저장 함수가 있던 값을 덮어쓰지 않는지 본다.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { RecordCollection } from "../src/lib/store/collection";
import { PgCollection, pgReadDoc, pgWriteDoc, type CollectionKind, type Sql } from "../src/lib/store/pg-collection";
import { diffSnapshots, initSchema, loadSnapshot, readBlobSnapshot, readPgSnapshot, schemaFingerprint, writeMeta, writeSnapshotToBlob, type JsonFiles, type StoreShape } from "../src/lib/store/pg-migrate";
import { schemaSql } from "../src/lib/store/pg-schema";
import { loadStoreUrl, quoteDir, readStoreUrl, withStorePassword } from "./lib/local-env";
import { OTHER_RECORD_COLLECTIONS, storeShape } from "./lib/store-shape";
import { main as storePg, parseArgs } from "./store-pg";

type Item = { id: string; [k: string]: unknown };
const REAL = process.env.STORE_TEST_REAL === "1";
const tag = REAL ? `_${Math.random().toString(36).slice(2, 8)}` : "";
const S = `aigl_test${tag}`, M = `aigl_mig${tag}`, C = `aigl_cli${tag}`;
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
  if (REAL) {
    await sql.exec([S, M, C, `${S}_fa`, `${S}_fb`, `${C}_w`, `${C}_i`].map((n) => `drop schema if exists "${n}" cascade;`).join(" "));
    await sql.query(`select cron.unschedule(jobid) from cron.job where jobname like $1`, [`${C.replace(/_/g, "\\_")}%`]).catch((e) => console.error(`시험이 건 이력 정리 일정을 확인하지 못했습니다(${(e as { code?: string }).code ?? "오류"}) — cron.job 에서 ${C} 로 시작하는 이름을 봅니다`)); // 끊긴 시험이 남긴 일정
    await (await import("../src/lib/store/pg")).pgEnd();
  }
  else await db?.close();
  rmSync(dataDir, { recursive: true, force: true });
});

let seq = 0;
const fresh = (p: string) => `${p}-${++seq}`;
const pg = <T extends Item = Item>(name: string, kind: CollectionKind) => new PgCollection<T>(source, S, name, kind);
const history = (collection: string) => sql.query<{ id: string; op: string; data: Item }>(`select id, op, data from "${S}".docs_history where collection = $1 order by hid`, [collection]);

/** 구현들이 함께 지켜야 하는 동작(로컬 파일 · Postgres 에 돌린다 — Blob 구현은 여기서 돌리지 않는다). `ordered` 가 false 면(건별) 목록 순서는 id 순이다 */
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
    test("Blob 이 받던 글자를 그대로 받는다(NUL · 이모지 중간에서 잘린 글자)", async () => {
      const c = await make();
      const cut = "문의합니다 😀".slice(0, -1); // 짝 잃은 서러게이트로 끝난다
      const odd: Item = { id: "odd", memo: cut, nul: "a\u0000b", nested: { list: [cut, "\u0000"] } };
      const same = (a: unknown, b: unknown) => assert.equal(JSON.stringify(a), JSON.stringify(b));
      await c.upsert(odd);
      same(await c.get("odd"), odd);
      assert.equal(await c.upsertMany([{ id: "n1", v: 1 }, { ...odd, v: 2 }, { id: "n2", v: 1 }]), 3);
      same(await c.get("odd"), { ...odd, v: 2 });
      assert.equal(await c.createIfAbsent({ id: "odd2", memo: cut }), true);
      assert.equal(await c.createIfAbsent({ id: "odd2", memo: "x" }), false);
      await c.replaceAll([{ ...odd, v: 3 }, { id: "n2", v: 2 }]);
      same([...(await c.list())].sort((x, y) => (x.id < y.id ? -1 : 1)), [{ id: "n2", v: 2 }, { ...odd, v: 3 }]);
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

/**
 * 운영 스키마(Supabase 의 aigl · Postgres 17)에서 읽은 정의 지문(2026-12-29). 스키마 정의(pg-schema.ts)를 바꾸면 아래 시험이 어느 묶음이 달라졌는지 알려 준다.
 * 그때 할 일: 운영 스키마에 같은 변경을 적용하고(함수 · 트리거 · 새 이력 규칙은 `init --schema aigl`, 테이블 · 인덱스 · 제약과 바뀌거나 빠진 이력 규칙은 직접 SQL —
 * `create … if not exists` 와 `on conflict do nothing` 은 이미 있는 것을 고치지 않는다) `status --schema aigl` 이 찍는 값으로 이 값을 고친다(시험이 찍는 값이 아니라).
 */
const PROD_FINGERPRINT: { all: string; parts: Record<string, string> } = { all: "abaefcd7e6dd", parts: { col: "9e974a", con: "805eb4", idx: "57ad87", trg: "cddb8d", fn: "ab158e", rls: "6046ec", acl: "859b4d", rule: "569b08" } };

describe("Postgres 에서 달라지는 것", () => {
  test("두 서버가 같은 컬렉션의 다른 건을 저장해도 서로 지우지 않는다", async () => {
    const name = fresh("two");
    const a = pg(name, "file"), b = pg(name, "file");
    await a.list(); await b.list(); // 둘 다 빈 목록을 캐시에 들고 있다
    await Promise.all([a.upsert({ id: "from-a" }), b.upsert({ id: "from-b" })]);
    assert.deepEqual((await pg(name, "file").list()).map((x) => x.id).sort(), ["from-a", "from-b"]);
  });
  test("id 없는 항목 · id 에 담을 수 없는 글자는 저장하지 않는다", async () => {
    const c = pg(fresh("noid"), "file");
    await assert.rejects(c.upsert({ id: "" }), /id 가 없는/);
    for (const id of ["a\u0000b", "😀".slice(0, 1), "😀".slice(1)]) {
      await assert.rejects(c.upsert({ id }), /저장할 수 없는 글자/);
      await assert.rejects(c.createIfAbsent({ id }), /저장할 수 없는 글자/);
      await assert.rejects(c.replaceAll([{ id: "ok" }, { id }]), /저장할 수 없는 글자/);
    }
    assert.deepEqual(await c.list(), []);
    await c.upsert({ id: "😀 한글 id" }); // 짝이 맞는 이모지는 된다
    assert.deepEqual((await c.list()).map((x) => x.id), ["😀 한글 id"]);
  });
  test("저장보다 먼저 시작한 읽기의 결과로 캐시를 덮지 않는다", async () => {
    const name = fresh("race");
    await pg(name, "file").upsert({ id: "s1", memo: "처음" });
    let hold: Promise<void> | null = null, release = () => {};
    const slow: Sql = { ...sql, query: async <R,>(text: string, params?: unknown[]) => { const rows = await sql.query<R>(text, params); if (hold && /^select data from/.test(text)) await hold; return rows; } };
    const c = new PgCollection<Item>(async () => slow, S, name, "file");
    hold = new Promise<void>((r) => { release = r; });
    const listing = c.list();              // 목록 읽기가 시작됐고 결과가 늦게 온다
    await new Promise((r) => setTimeout(r, 20));
    hold = null;
    await c.upsert({ id: "s1", memo: "담당자가 고친 메모" }); // 그 사이 저장이 끝났다
    release(); await listing;              // 늦게 온 목록(저장 전 내용)
    assert.deepEqual(await c.get("s1"), { id: "s1", memo: "담당자가 고친 메모" });
  });
  test("저장될 수 없는 id 로 읽거나 지우면 ‘없음’이다(오류도, 다른 건도 아니다)", async () => {
    for (const kind of ["file", "record"] as const) {
      const c = pg(fresh("badid"), kind);
      await c.upsert({ id: "ok\uFFFD", v: 1 }); // 짝 잃은 글자는 보낼 때 U+FFFD 로 바뀐다 — 그 id 의 건을 가리키면 안 된다
      for (const id of ["a\u0000b", "ok\ud83d", ""]) {
        assert.equal(await c.get(id), null);
        await c.remove(id);
      }
      assert.deepEqual(await c.list(), [{ id: "ok\uFFFD", v: 1 }]);
    }
  });
  test("교착 · 직렬화 실패는 다시 시도하고, 다른 오류와 계속되는 교착은 그대로 던진다", async () => {
    const name = fresh("retry");
    let fails = 0, calls = 0, code = "40P01";
    const boom = () => { calls++; if (fails > 0) { fails--; throw Object.assign(new Error("deadlock detected"), { code }); } };
    const flaky: Sql = {
      ...sql,
      query: async <R,>(text: string, params?: unknown[]) => { if (/^\s*(insert into|delete from)\s+"[a-z_0-9]+"\.docs/.test(text)) boom(); return sql.query<R>(text, params); },
      tx: (fn) => { boom(); return sql.tx(fn); },
    };
    const c = new PgCollection<Item>(async () => flaky, S, name, "file");
    fails = 2; await c.upsert({ id: "a", v: 1 });
    fails = 1; assert.equal(await c.createIfAbsent({ id: "b", v: 1 }), true);
    fails = 1; await c.replaceAll([{ id: "b", v: 2 }, { id: "a", v: 2 }]);
    fails = 1; await c.remove("a");
    assert.deepEqual(await c.list(), [{ id: "b", v: 2 }]);
    fails = 3; calls = 0;
    await assert.rejects(c.upsert({ id: "c" }), /deadlock/); // 세 번 모두 실패
    assert.equal(calls, 3);
    fails = 1; calls = 0; code = "23505";
    await assert.rejects(c.upsert({ id: "c" }), /deadlock/); // 다시 해도 되는 오류가 아니다
    assert.equal(calls, 1);
    fails = 0;
    assert.deepEqual(await c.list(), [{ id: "b", v: 2 }]);
  });
  test("정의 지문: 같은 코드로 만든 스키마는 이름이 달라도 같고, 정의가 다르면 다른 묶음이 드러난다", async () => {
    const A = `${S}_fa`, B = `${S}_fb`;
    const fp = (name: string) => schemaFingerprint(sql, name);
    try {
      await initSchema(sql, A);
      const base = await fp(A);
      assert.match(base.all, /^[0-9a-f]{12}$/);
      assert.deepEqual(base, PROD_FINGERPRINT, "스키마 정의가 운영 스키마(aigl)와 다릅니다 — PROD_FINGERPRINT 위의 설명대로 운영에 같은 변경을 적용한 뒤 값을 고칩니다");
      // 서버가 달라도 같은 값이 나오게: NOT NULL 은 열 줄에서만 본다(Postgres 18+ 는 제약 목록에도 싣는다)
      const conLines = await sql.query<{ n: number }>(`select count(*)::int as n from pg_constraint o join pg_class c on c.oid = o.conrelid where c.relnamespace = (select oid from pg_namespace where nspname = $1) and o.contype <> 'n'`, [A]);
      assert.equal(conLines[0].n, 9);
      assert.deepEqual(await fp(S), base); // 자료 · 이력이 들어 있어도 같다
      // 하나씩 바꾼 스키마를 새로 만들어 어느 묶음이 달라지는지 본다
      const changes: [string, string, string][] = [
        ["col", "자료 열이 jsonb", `alter table "${B}".docs alter column data type jsonb using data::jsonb`],
        ["col,acl", "identity 아님(그 시퀀스도 사라진다)", `alter table "${B}".docs_history alter column hid drop identity`],
        ["con", "check 제약 없음", `alter table "${B}".history_rules drop constraint history_rules_keep_days_check`],
        ["idx", "인덱스 추가", `create index extra_idx on "${B}".docs (updated_at)`],
        ["col", "열의 정렬 규칙", `alter table "${B}".docs alter column id type text collate "C"`],
        ["trg", "트리거 꺼짐", `alter table "${B}".docs disable trigger docs_track`],
        ["trg", "트리거에 WHEN 조건", `drop trigger docs_track on "${B}".docs; create trigger docs_track after update or delete on "${B}".docs for each row when (old.id is not null) execute function "${B}".docs_track()`],
        ["trg", "트리거가 UPDATE OF 한 열만", `drop trigger docs_track on "${B}".docs; create trigger docs_track after update of data or delete on "${B}".docs for each row execute function "${B}".docs_track()`],
        ["trg", "트리거 인자", `drop trigger docs_track on "${B}".docs; create trigger docs_track after update or delete on "${B}".docs for each row execute function "${B}".docs_track('x')`],
        ["fn", "함수 설정 바뀜", `alter function "${B}".docs_track() reset search_path`],
        ["fn", "함수 성질(stable)", `alter function "${B}".purge_history() stable`],
        ["fn", "함수 성질(strict)", `alter function "${B}".purge_history() strict`],
        ["fn", "함수 실행 권한", `revoke execute on function "${B}".purge_history() from public`],
        ["fn", "함수 병렬 성질", `alter function "${B}".purge_history() parallel safe`],
        ["fn", "함수 COST", `alter function "${B}".purge_history() cost 5`],
        ["acl", "replica identity", `alter table "${B}".docs replica identity full`],
        ["acl", "뷰가 생김", `create view "${B}".peek as select 1 as x`],
        ["acl", "테이블이 unlogged", `alter table "${B}".meta set unlogged`],
        ["rls", "RLS 꺼짐", `alter table "${B}".docs disable row level security`],
        ["rls", "정책 추가", `create policy open_read on "${B}".docs for select using (true)`],
        ["acl", "권한 부여", `grant select on "${B}".docs to public`],
        ["rule", "이력 규칙 값", `update "${B}".history_rules set keep_days = keep_days + 1 where collection = (select min(collection) from "${B}".history_rules)`],
      ];
      for (const [part, label, ddl] of changes) {
        await sql.exec(`drop schema if exists "${B}" cascade`);
        await initSchema(sql, B);
        assert.deepEqual(await fp(B), base, `${label}: 바꾸기 전`);
        await sql.exec(ddl);
        const after = await fp(B);
        assert.notEqual(after.all, base.all, label);
        assert.deepEqual(Object.keys(base.parts).filter((k) => after.parts[k] !== base.parts[k]), part.split(","), label);
      }
      // 줄은 생기지만 한 가지 성질만 다른 두 정의가 서로 다른 값인지: 정책의 permissive/restrictive, 기본값 열과 생성 열
      const pairs: [string, string, string, string][] = [
        ["rls", "정책의 permissive · restrictive", `create policy p1 on "${B}".docs for select using (true)`, `create policy p1 on "${B}".docs as restrictive for select using (true)`],
        ["col", "기본값 열 · 생성 열", `alter table "${B}".meta add column g integer default 1`, `alter table "${B}".meta add column g integer generated always as (1) stored`],
        ["fn", "SQL 표준 본문", `create function "${B}".f() returns integer language sql return 30`, `create function "${B}".f() returns integer language sql return 0`],
        ["fn", "인자 기본값", `create function "${B}".g(n integer default 1) returns integer language sql as 'select n'`, `create function "${B}".g(n integer default 30) returns integer language sql as 'select n'`],
        ["trg", "WHEN 조건 안의 글자만 다름", ...(["a", "b"].map((v) => `drop trigger docs_track on "${B}".docs; create trigger docs_track after update or delete on "${B}".docs for each row when (old.id <> ') EXECUTE FUNCTION ' and old.collection = '${v}') execute function "${B}".docs_track()`) as [string, string])],
        ["col", "파티션 테이블의 열", `create table "${B}".pt (a integer, b text) partition by list (a)`, `create table "${B}".pt (a integer, b integer) partition by list (a)`],
        ["rls", "파티션 테이블의 RLS", `create table "${B}".pt (a integer) partition by list (a)`, `create table "${B}".pt (a integer) partition by list (a); alter table "${B}".pt enable row level security`],
        ["fn", "RETURNS TABLE 의 열", `create function "${B}".tf() returns table (a integer, b integer) language plpgsql as 'begin return; end'`, `create function "${B}".tf() returns table (a integer, b integer, c text) language plpgsql as 'begin return; end'`],
      ];
      for (const [part, label, one, two] of pairs) {
        const made: Record<string, string>[] = [];
        for (const ddl of [one, two]) {
          await sql.exec(`drop schema if exists "${B}" cascade`);
          await initSchema(sql, B);
          await sql.exec(ddl);
          made.push((await fp(B)).parts);
        }
        assert.deepEqual(Object.keys(base.parts).filter((k) => made[0][k] !== made[1][k]), [part], label);
      }
      // 스키마 이름은 한정자 자리(`스키마.`)만 가린다: 정의 안의 다른 이름에 한쪽 스키마의 이름과 같은 글자가 있어도 두 스키마의 값이 같다
      await sql.exec(`drop schema if exists "${B}" cascade`);
      await initSchema(sql, B);
      for (const X of [A, B]) await sql.exec(`alter table "${X}".meta add column "${A}_ref" integer; create index "${A}_idx" on "${X}".meta ("${A}_ref"); alter table "${X}".meta add constraint "${A}_chk" check ("${A}_ref" <> 0)`);
      assert.deepEqual(await fp(B), await fp(A), "스키마 이름과 같은 글자가 든 이름");
      assert.notEqual((await fp(A)).all, base.all);
      // 그 스키마의 형식 · 함수 · 테이블을 가리키는 자리마다(열의 형식 · 함수의 인자와 반환 형식 · SQL 표준 본문 · 정책의 조건) 한정자가 가려져 두 스키마의 값이 같다
      for (const X of [A, B]) await sql.exec(`create type "${X}".kind as enum ('a'); alter table "${X}".meta add column k "${X}".kind;
        create function "${X}".f(v "${X}".kind default 'a') returns "${X}".kind language sql immutable as 'select v';
        create function "${X}".n() returns bigint language sql stable return (select count(*) from "${X}".docs);
        create function "${X}".t() returns table (a integer, k "${X}".kind) language plpgsql as 'begin return; end';
        create policy p1 on "${X}".docs for all using ("${X}".f() is not null) with check ("${X}".n() >= 0)`);
      assert.deepEqual(await fp(B), await fp(A), "그 스키마의 형식 · 함수를 가리키는 정의");
      // 이름이 그 스키마 이름으로 끝나는 다른 스키마(x_…)는 가리지 않는다 — 가리면 한쪽 스키마에서만 가려져 값이 달라진다. (시험용 이름 밖의 스키마를 만들므로 내장 Postgres 에서만)
      if (!REAL) try {
        await sql.exec(`create schema "x_${A}"; create table "x_${A}".t (id integer primary key)`);
        for (const X of [A, B]) await sql.exec(`alter table "${X}".meta add column o integer references "x_${A}".t (id)`);
        assert.deepEqual(await fp(B), await fp(A), "이름이 스키마 이름으로 끝나는 다른 스키마");
      } finally { await sql.exec(`drop schema if exists "x_${A}" cascade`); }
      // 세션의 search_path 에 그 스키마가 있어도 같은 값이다(지문은 search_path 를 비운 묶음 안에서 읽는다) — 그 스키마의 형식을 쓰는 열이 있을 때 드러난다
      // (search_path 에 있으면 형식 이름에 스키마가 붙지 않아 § 로 가릴 것이 없다). 풀러를 거치는 실제 연결에는 세션 설정을 남기지 않으려고 하지 않는다
      if (!REAL) {
        await sql.exec(`drop schema if exists "${B}" cascade`);
        await initSchema(sql, B);
        await sql.exec(`create type "${B}".kind as enum ('a'); alter table "${B}".meta add column k "${B}".kind`);
        const plain = await fp(B);
        assert.notEqual(plain.parts.col, base.parts.col);
        try {
          await sql.exec(`set search_path = "${B}", public`);
          assert.deepEqual(await fp(B), plain, "search_path");
          assert.match((await sql.query<{ search_path: string }>(`show search_path`))[0].search_path, new RegExp(B)); // 세션의 설정은 그대로다(묶음 안에서만 비운다)
        } finally { await sql.exec(`reset search_path`); }
      }
    } finally { await sql.exec(`drop schema if exists "${A}" cascade; drop schema if exists "${B}" cascade;`); }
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

/**
 * 읽고 → 고쳐 → 통째로 저장하는 곳: 읽기가 실패하면 저장하지 않고 던진다(기본값 · 빈 목록 위에 저장해 있던 값을 지우지 않는다).
 * 앱의 저장 함수를 그대로 부른다. Postgres 는 앱이 쓰는 연결 자리(`__aiglPg`)에 읽기만 실패하는 통로를 넣어 본다.
 */
describe("읽지 못하면 저장하지 않는다", () => {
  const ENV = ["STORE_DRIVER", "BLOB_READ_WRITE_TOKEN", "STORE_PG_SCHEMA", "DATA_DIR"] as const;
  const g = globalThis as unknown as { __aiglPg?: Promise<Sql>; __aiglCollections?: unknown; __aiglRecordCollections?: unknown };
  const REFUSED = /저장돼 있는 값을 읽지 못해/;
  let keep: { env: (string | undefined)[]; pg: typeof g.__aiglPg; c: unknown; r: unknown };
  let failing: RegExp | null = null, failed = 0;
  /** 앱이 저장 위치를 다시 고르게 한다(만들어 둔 컬렉션은 처음 고른 위치를 기억한다) */
  const use = (driver: "file" | "postgres", dir?: string) => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    process.env.STORE_DRIVER = driver; process.env.STORE_PG_SCHEMA = S;
    if (dir) process.env.DATA_DIR = dir;
    g.__aiglCollections = undefined; g.__aiglRecordCollections = undefined;
  };
  const failOn = async <T,>(re: RegExp, fn: () => Promise<T>) => { failing = re; failed = 0; try { return await fn(); } finally { failing = null; assert.ok(failed > 0, "읽기 실패가 일어나지 않았다"); } };
  before(() => {
    keep = { env: ENV.map((k) => process.env[k]), pg: g.__aiglPg, c: g.__aiglCollections, r: g.__aiglRecordCollections };
    const query: Sql["query"] = async (text, params) => {
      if (failing && /^\s*select/i.test(text) && failing.test(`${text} ${JSON.stringify(params ?? [])}`)) { failed++; throw Object.assign(new Error("connection terminated"), { code: "08006" }); }
      return sql.query(text, params);
    };
    g.__aiglPg = Promise.resolve({ ...sql, query });
  });
  after(() => {
    ENV.forEach((k, i) => { if (keep.env[i] === undefined) delete process.env[k]; else process.env[k] = keep.env[i]; });
    g.__aiglPg = keep.pg; g.__aiglCollections = keep.c; g.__aiglRecordCollections = keep.r;
  });
  const docOf = (name: string) => pgReadDoc<Record<string, unknown>>(source, S, name);

  test("Postgres: 설정 · 환율 · AI 사용량", async () => {
    use("postgres");
    const { getSiteSettings, saveSiteSettings } = await import("../src/lib/cms/service");
    const { getSettings, saveSettings } = await import("../src/lib/masters/service");
    const { bumpUsage } = await import("../src/lib/agent/llm");
    // 문서가 아직 없으면 실패가 아니다: 기본값에서 시작해 저장된다
    await saveSiteSettings({ sgl_site_open: 1, sgl_brand_name: "SGL" });
    await saveSettings({ exchangeRate: 9.9, margins: [0.3] });
    assert.ok((await getSettings()).holidays.length > 0);
    await saveSettings({ holidays: ["2027-01-01"] });
    await bumpUsage(); assert.equal(await bumpUsage(), 2);
    const was = { site: await docOf("cms-settings"), set: await docOf("settings"), use: await docOf("agent-usage") };

    await failOn(/singletons/, () => assert.rejects(saveSiteSettings({ sgl_brand_name: "새 이름" }), REFUSED));
    await failOn(/singletons/, () => assert.rejects(saveSettings({ margins: [0.1] }), REFUSED));
    await failOn(/singletons/, () => assert.rejects(bumpUsage(), REFUSED));
    assert.deepEqual({ site: await docOf("cms-settings"), set: await docOf("settings"), use: await docOf("agent-usage") }, was);
    // 보여 주기만 하는 읽기는 지금처럼 기본값으로 이어 간다
    assert.deepEqual(await failOn(/singletons/, () => getSiteSettings()), {});

    await saveSiteSettings({ sgl_brand_name: "새 이름" }); // 읽히면 고친 칸만 바뀐다
    const now = await docOf("cms-settings");
    assert.deepEqual([now?.sgl_site_open, now?.sgl_brand_name], [1, "새 이름"]);
  });
  test("설정 API: 읽지 못하면 500 과 이유를 돌려주고 저장하지 않는다", async () => {
    use("postgres");
    const site = await import("../src/app/api/cms/settings/route"), base = await import("../src/app/api/settings/route");
    const put = (body: unknown) => new Request("http://local/", { method: "PUT", body: JSON.stringify(body) });
    const was = [await docOf("cms-settings"), await docOf("settings")];
    for (const call of [() => site.PUT(put({ sgl_brand_name: "x" })), () => base.PUT(put({ exchangeRate: 8 })), () => site.GET(), () => base.GET()]) {
      const res = await failOn(/singletons/, call);
      assert.equal(res.status, 500);
      assert.match(((await res.json()) as { error: string }).error, REFUSED);
    }
    assert.deepEqual([await docOf("cms-settings"), await docOf("settings")], was);
    assert.equal((await site.PUT(put({ sgl_brand_name: "SGL" }))).status, 200);
  });
  test("고객 목록 맞추기: 예약 · 정산 · 고객 목록을 읽지 못하면 고객을 고치거나 또 만들지 않는다", async () => {
    use("postgres");
    const { syncCustomersFromTrips, syncCustomerByPhone } = await import("../src/lib/customers/analysis");
    const { cmsStore } = await import("../src/lib/cms/service");
    const { collectionById } = await import("../src/lib/cms/schema");
    const phone = "010-0000-0001";
    await cmsStore(collectionById("bookings")!).upsert({ id: "BK-T1", customer_name: "예시", customer_phone: phone, date: "2027-01-10", people: 2, total_price: 1000, payment_amount: 1000, status: "confirmed", created_at: "2027-01-01 10:00:00" });
    await syncCustomersFromTrips("2027-01-02");
    const rows = () => sql.query(`select id, data from "${S}".docs where collection = 'cms-customers' order by id`);
    const was = await rows();
    assert.ok(was.length > 0);
    for (const name of ["cms-bookings", "settlements", "cms-customers"]) {
      for (const run of [() => syncCustomersFromTrips("2027-01-02"), () => syncCustomerByPhone(phone, "2027-01-02")]) {
        use("postgres"); // 5초 캐시를 비워 실제로 다시 읽게 한다
        await failOn(new RegExp(`\\["${name}"`), () => assert.rejects(run(), /connection terminated/));
        assert.deepEqual(await rows(), was, name);
      }
    }
  });
  test("로컬 파일: 깨진 파일을 빈 것으로 보고 덮어쓰지 않는다", async () => {
    const dir = dataDir; // 폴더는 처음 고른 값으로 굳으므로(`resolveDataDir`) 이 시험만의 폴더를 따로 만들지 않는다
    use("file", dir);
    const { saveSiteSettings } = await import("../src/lib/cms/service");
    const { collection } = await import("../src/lib/store/collection");
    await saveSiteSettings({ a: 1 }); // 파일이 없으면 새로 만든다
    for (const f of ["cms-settings.json", "guard-x.json"]) writeFileSync(path.join(dir, f), '[{"id":"a"');
    await assert.rejects(saveSiteSettings({ b: 1 }), REFUSED);
    await assert.rejects(collection<Item>("guard-x").upsert({ id: "b" }));
    for (const f of ["cms-settings.json", "guard-x.json"]) assert.equal(readFileSync(path.join(dir, f), "utf8"), '[{"id":"a"');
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
/**
 * 메모리 Blob. ‘쓰인 때’는 자기 시계로 적는다 — PC 시계보다 3시간 늦고 쓸 때마다 1ms 이상 앞으로 간다(도구가 PC 시계와 견주면 시험이 깨진다).
 * `frozen` 을 주면 모든 파일이 그 한순간에 쓰인 것으로 적힌다(쓰인 때가 같은 파일을 가려내는지 볼 때).
 */
function memFiles(init: Record<string, unknown> = {}, frozen?: string): JsonFiles & { map: Map<string, string>; at: Map<string, string> } {
  const map = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const at = new Map<string, string>(); // 쓴 때(없으면 아주 오래전)
  const SKEW = 3 * 3600_000;
  let tick = Date.now() - SKEW;
  const now = () => frozen ?? new Date((tick = Math.max(tick + 1, Date.now() - SKEW))).toISOString();
  return {
    map, at,
    list: async (prefix) => [...map.keys()].filter((p) => p.startsWith(prefix)).map((pathname) => ({ pathname, uploadedAt: at.get(pathname) ?? frozen ?? "2000-01-01T00:00:00.000Z" })),
    read: async (p) => map.get(p) ?? null,
    write: async (p, t) => { map.set(p, t); at.set(p, now()); },
    remove: async (p) => { map.delete(p); at.delete(p); },
  };
}

describe("Blob ↔ Postgres 복사 · 대조 · 되돌리기", () => {
  const SHAPE: StoreShape = { record: new Set(["cms-bookings", "cms-inquiries", "cms-members", "inquiry-passports", "member-links"]), legacyMerge: new Set(["cms-bookings"]) };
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
  const total = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
  before(async () => { await initSchema(sql, M); });

  test("Blob 을 읽어 넣으면 대조가 같다 — 예전 파일은 앱과 같은 규칙으로만 합친다", async () => {
    const files = blob(), snap = await readBlobSnapshot(files, "ai-gl", SHAPE);
    assert.deepEqual([...snap.collections.keys()].sort(), ["cms-bookings", "cms-inquiries", "hotels", "member-links", "products"]);
    assert.deepEqual(snap.collections.get("cms-bookings")!.items.map((x) => x.id), ["B0", "B1", "B2"]);
    assert.equal(snap.collections.get("cms-bookings")!.items.find((x) => x.id === "B1")!.text, '{"id":"B1","from":"record"}'); // 건별이 이긴다
    assert.deepEqual(snap.collections.get("cms-inquiries")!.items.map((x) => x.id), ["I1"]);
    assert.deepEqual([...snap.singletons.keys()], ["settings"]);
    assert.equal(total(snap.skipped), 3); // 이미지 1 · 여권 사본 1 · 읽지 않는 예전 파일의 1건
    assert.equal(snap.problems.size, 0);
    assert.deepEqual(await loadSnapshot(sql, M, snap), { collections: 5, docs: 7, singletons: 1 });
    assert.equal(diffSnapshots(snap, await readPgSnapshot(sql, M)).same, true);
    // 앱의 Postgres 구현으로 읽어도 순서 · 키 순서가 그대로다
    assert.equal(JSON.stringify(await new PgCollection<Item>(source, M, "hotels", "file").list()), '[{"id":"h2","name":"둘","rates":{"b":1,"a":2}},{"id":"h1","name":"하나"}]');
    assert.deepEqual(await pgReadDoc(source, M, "settings"), { fx: 9.5, updatedAt: "t" });
  });
  test("다른 곳이 있으면 대조가 알려 준다", async () => {
    const snap = await readBlobSnapshot(blob(), "ai-gl", SHAPE);
    await sql.query(`update "${M}".docs set data = '{"id":"h1","name":"바뀜"}'::json where collection = 'hotels' and id = 'h1'`);
    await sql.query(`delete from "${M}".docs where collection = 'cms-bookings' and id = 'B0'`);
    await sql.query(`insert into "${M}".docs (collection, id, data, seq) values ('member-links', 'extra', '{"id":"extra"}'::json, 99)`);
    const d = diffSnapshots(snap, await readPgSnapshot(sql, M));
    assert.equal(d.same, false);
    const line = (n: string) => d.lines.find((l) => l.name === n)!;
    assert.deepEqual([line("hotels").changed, line("cms-bookings").missing, line("member-links").extra], [1, 1, 1]);
  });
  test("차 있는 스키마는 --replace 가 있어야 다시 넣고, 운영이 쓰는 중이면 거절한다", async () => {
    const snap = await readBlobSnapshot(blob(), "ai-gl", SHAPE);
    await assert.rejects(loadSnapshot(sql, M, snap), /--replace/);
    await assert.rejects(loadSnapshot(sql, M, snap, { replace: true }), /쓰인 흔적이 \d+건/); // 앞 시험이 복사 뒤에 건을 넣고 지웠다
    await loadSnapshot(sql, M, snap, { replace: true, force: true });
    assert.equal(diffSnapshots(snap, await readPgSnapshot(sql, M)).same, true);
    await loadSnapshot(sql, M, snap, { replace: true }); // 복사 뒤에 쓴 것이 없으면 다시 넣을 수 있다
    await writeMeta(sql, M, "live", { on: true });
    await assert.rejects(loadSnapshot(sql, M, snap, { replace: true, force: true }), /운영이 쓰고 있는/);
    await writeMeta(sql, M, "live", { on: false });
  });
  test("모양은 Blob 에 놓인 모습이 아니라 코드가 읽는 방식으로 정한다", async () => {
    // 건별 이름에 예전 통째 파일만 있다(건별 파일 0개) — 앱은 읽지 않으므로 옮기지 않는다
    const a = await readBlobSnapshot(memFiles({ "ai-gl/cms-inquiries.json": [{ id: "stale-1" }, { id: "stale-2" }], "ai-gl/inquiry-passports.json": [{ id: "local-test" }] }), "ai-gl", SHAPE);
    assert.deepEqual([[...a.collections.keys()], total(a.skipped), a.problems.size], [[], 3, 0]);
    // 예전 파일을 함께 읽는 이름은 건별 파일이 없어도 건별로 옮긴다
    const b = await readBlobSnapshot(memFiles({ "ai-gl/cms-bookings.json": [{ id: "B0" }] }), "ai-gl", SHAPE);
    assert.deepEqual([b.collections.get("cms-bookings")!.kind, b.collections.get("cms-bookings")!.items.map((x) => x.id)], ["record", ["B0"]]);
    // 통째로 읽는 이름에 폴더가 있으면 통째 파일이 그 컬렉션이고, 폴더는 ‘확인 필요’다
    const c = await readBlobSnapshot(memFiles({ "ai-gl/hotels.json": [{ id: "h1" }, { id: "h2" }], "ai-gl/hotels/x.json": { id: "x" } }), "ai-gl", SHAPE);
    assert.deepEqual([c.collections.get("hotels")!.kind, c.collections.get("hotels")!.items.map((x) => x.id), total(c.problems)], ["file", ["h1", "h2"], 1]);
    await assert.rejects(loadSnapshot(sql, M, c, { replace: true, force: true }), /어긋난 파일/);
  });
  test("앱이 읽는 것과 달라질 파일은 ‘확인 필요’로 센다(파일 이름 ≠ id · 같은 id 두 파일 · 폴더 속 다른 것 · id 에 못 담는 글자)", async () => {
    const snap = await readBlobSnapshot(memFiles({
      "ai-gl/member-links/k1.json": { id: "k2" }, "ai-gl/member-links/k2.json": { id: "k2" }, "ai-gl/member-links/k3.json": { id: "k9" },
      "ai-gl/cms-members/deep/x.json": { id: "x" }, "ai-gl/cms-members/note.txt": "메모",
      "ai-gl/hotels.json": [{ id: "ok" }, { id: "a\u0000b" }], "ai-gl/odd.json": 3,
    }), "ai-gl", SHAPE);
    const keys = [...snap.problems.keys()].join(" | ");
    for (const want of ["member-links/ (파일 이름과 안의 id 가 다름)", "member-links/ (같은 id 가 두 파일에 있음)", "cms-members/ (건별 파일이 아닌 것이 폴더에 있음", "hotels (id 에 저장할 수 없는 글자)", "odd.json (배열 · 객체가 아님)"]) assert.ok(keys.includes(want), want);
    assert.equal(snap.problems.get("member-links/ (파일 이름과 안의 id 가 다름)"), 2);
    assert.deepEqual(snap.collections.get("hotels")!.items.map((x) => x.id), ["ok"]);
  });
  test("깨진 JSON 은 컬렉션 이름만 알리고 원문 조각을 싣지 않는다", async () => {
    const files = memFiles({ "ai-gl/cms-members/k123.json": '{"id":"k123","name":"홍길동","phone":"010-1234-5678","x":tru}' });
    await assert.rejects(readBlobSnapshot(files, "ai-gl", SHAPE), (e: Error) => { assert.match(e.message, /cms-members: JSON 으로 읽지 못한/); assert.doesNotMatch(e.message, /5678|홍길동|k123|tru/); return true; });
  });
  test("Blob 이 받던 글자가 든 건도 그대로 들어가고 되돌아온다", async () => {
    const cut = "문의 😀".slice(0, -1);
    const files = memFiles({ "ai-gl/cms-inquiries/I9.json": { id: "I9", message: `hello\u0000 ${cut}` }, "ai-gl/hotels.json": [{ id: "h1", memo: cut }] });
    const snap = await readBlobSnapshot(files, "ai-gl", SHAPE);
    await loadSnapshot(sql, M, snap, { replace: true, force: true });
    const back = await readPgSnapshot(sql, M);
    assert.equal(diffSnapshots(snap, back).same, true);
    const mem = memFiles();
    await writeSnapshotToBlob(mem, "ai-gl", back, { legacyMerge: SHAPE.legacyMerge });
    assert.equal(mem.map.get("ai-gl/cms-inquiries/I9.json"), files.map.get("ai-gl/cms-inquiries/I9.json"));
  });
  test("전환 뒤 앱이 고친 내용을 Blob 으로 되돌려 쓰면, Blob 구현이 읽는 모양 그대로다", async () => {
    const files = blob();
    await loadSnapshot(sql, M, await readBlobSnapshot(files, "ai-gl", SHAPE), { replace: true, force: true });
    const col = <T extends Item = Item>(name: string, kind: CollectionKind) => new PgCollection<T>(source, M, name, kind);
    await col("hotels", "file").upsert({ id: "h3", name: "셋" });
    await col("hotels", "file").upsert({ id: "h2", name: "둘(수정)" });
    await col("products", "file").upsert({ id: "p9" });
    await col("cms-bookings", "record").remove("B0"); // 예전 파일에만 있던 건을 지운다
    await col("cms-bookings", "record").remove("B2");
    await col("cms-inquiries", "record").upsert({ id: "I2" });
    await col("new-collection", "file").upsert({ id: "n1" });
    await pgWriteDoc(source, M, "settings", { fx: 9.9 });
    files.map.set("ai-gl/cms-inquiries/deep/x.json", '{"id":"x"}'); // 옮긴 적 없는 더 깊은 경로는 지우지 않는다
    const pgSnap = await readPgSnapshot(sql, M);
    const before = new Map(files.map);
    const dry = await writeSnapshotToBlob(files, "ai-gl", pgSnap, { legacyMerge: SHAPE.legacyMerge, dryRun: true });
    assert.deepEqual([dry.written, dry.removed, dry.kept, dry.files.size], [9, 1, 0, 9]);
    assert.deepEqual([...files.map], [...before]); // 세기만 하고 쓰지 않는다
    const r = await writeSnapshotToBlob(files, "ai-gl", pgSnap, { legacyMerge: SHAPE.legacyMerge });
    assert.equal(r.removed, 1); // cms-bookings/B2.json
    const json = (p: string) => JSON.parse(files.map.get(p)!);
    assert.deepEqual(json("ai-gl/hotels.json").map((x: Item) => [x.id, x.name]), [["h2", "둘(수정)"], ["h1", "하나"], ["h3", "셋"]]);
    assert.deepEqual(json("ai-gl/products.json"), [{ id: "p9" }]);
    assert.deepEqual(json("ai-gl/new-collection.json"), [{ id: "n1" }]);
    assert.deepEqual(json("ai-gl/settings.json"), { fx: 9.9 });
    assert.deepEqual(json("ai-gl/cms-bookings.json"), []); // 앱이 함께 읽는 예전 파일 — 비우지 않으면 지운 B0 이 되살아난다
    assert.deepEqual([...files.map.keys()].filter((p) => p.startsWith("ai-gl/cms-bookings/")), ["ai-gl/cms-bookings/B1.json"]);
    assert.deepEqual(json("ai-gl/cms-inquiries/I2.json"), { id: "I2" });
    assert.deepEqual(json("ai-gl/cms-inquiries.json"), [{ id: "stale", note: "앱이 읽지 않는 예전 파일" }]); // 옮긴 적 없는 예전 파일은 그대로 둔다
    assert.equal(files.map.get("ai-gl/cms-inquiries/deep/x.json"), '{"id":"x"}');
    assert.equal(files.map.get("ai-gl/files/poster_abc.png"), "(binary)"); // 파일은 건드리지 않는다
    assert.equal(files.map.get("ai-gl/secure/pp_abc.bin"), "(sealed)");
    assert.deepEqual(json("ai-gl-other/hotels.json"), [{ id: "다른 접두어" }]);
    files.map.delete("ai-gl/cms-inquiries/deep/x.json");
    // 되돌려 쓴 Blob 을 다시 읽으면 Postgres 와 같다(왕복)
    assert.equal(diffSnapshots(await readPgSnapshot(sql, M), await readBlobSnapshot(files, "ai-gl", SHAPE)).same, true);
  });
});

describe("코드가 읽는 모양(건별 이름)과 명령 인자", () => {
  test("recordCollection() 으로 읽는 이름이 모양 표와 같다 — 새 건별 컬렉션을 빠뜨리지 않게", () => {
    const shape = storeShape(), found = new Map<string, Set<string>>();
    const walk = (dir: string) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) walk(f); else if (/\.tsx?$/.test(e.name)) { for (const m of readFileSync(f, "utf8").matchAll(/\b(recordCollection|collection)\s*(?:<[^()]*>)?\(\s*["'`]([a-z0-9@-]+)["'`]\s*\)/g)) found.set(m[1], (found.get(m[1]) ?? new Set()).add(m[2])); } } };
    walk(path.join(quoteDir, "src"));
    const rec = found.get("recordCollection") ?? new Set(), whole = found.get("collection") ?? new Set();
    assert.ok(rec.size >= 3 && whole.size >= 10, "소스에서 컬렉션 이름을 찾지 못했다 — 찾는 식을 고친다");
    for (const name of rec) assert.ok(shape.record.has(name), `${name}: recordCollection() 으로 읽는데 모양 표(scripts/lib/store-shape.ts)에 없다`);
    for (const name of OTHER_RECORD_COLLECTIONS) assert.ok(rec.has(name), `${name}: 모양 표에 있는데 코드가 recordCollection() 으로 읽지 않는다`);
    for (const name of whole) assert.ok(!shape.record.has(name), `${name}: collection() 과 recordCollection() 두 방식으로 읽는다`);
    for (const name of shape.legacyMerge) assert.ok(shape.record.has(name));
  });
  test("명령 인자: --schema=값 · 모르는 옵션 · 남는 글자 · 값 없는 옵션", () => {
    const pos = (c: string) => (c === "live" || c === "changed-since" ? 1 : 0);
    assert.equal(parseArgs(["copy-in", "--schema", "aigl_rehearsal", "--replace"], pos).values.get("--schema"), "aigl_rehearsal");
    assert.equal(parseArgs(["copy-in", "--schema=aigl_rehearsal"], pos).values.get("--schema"), "aigl_rehearsal");
    assert.deepEqual(parseArgs(["live", "on", "--schema", "aigl"], pos).pos, ["on"]);
    assert.throws(() => parseArgs(["copy-in", "aigl_rehearsal"], pos), /인자의 수/);          // npm 이 --schema 를 먹은 경우
    assert.throws(() => parseArgs(["copy-in", "--replace", "--schema"], pos), /값이 없습니다/); // 빈 셸 변수
    assert.throws(() => parseArgs(["copy-in", "--schema", "--replace"], pos), /값이 없습니다/);
    assert.throws(() => parseArgs(["copy-in", "--shema", "x"], pos), /모르는 옵션/);
    assert.throws(() => parseArgs(["copy-in", "--schema", "a", "--schema", "b"], pos), /두 번/);
    assert.throws(() => parseArgs(["verify", "postgresql://u:secret-pw@h/db"], pos), (e: Error) => { assert.doesNotMatch(e.message, /secret-pw/); return true; });
  });
});

describe("명령(store:pg)을 처음부터 끝까지 — 가짜 Blob 과 시험용 스키마", () => {
  // 실제 코드가 읽는 모양(storeShape)에 맞춘 Blob: 통째 파일 · 건별(예전 파일 함께 읽음 / 읽지 않음) · 단일 문서 · 파일
  const blob = () => memFiles({
    "ai-gl/hotels.json": [{ id: "h1", name: "하나" }, { id: "h2", name: "둘" }],
    "ai-gl/settings.json": { fx: 9.5 },
    "ai-gl/cms-bookings.json": [{ id: "B0", from: "legacy-only" }],
    "ai-gl/cms-bookings/B1.json": { id: "B1" },
    "ai-gl/cms-inquiries/I1.json": { id: "I1", message: "문의 😀".slice(0, -1) },
    "ai-gl/member-links/m1.json": { id: "m1" },
    "ai-gl/files/poster.png": "(binary)",
  });
  const cli = async (args: string, files?: JsonFiles) => { const out: string[] = []; const code = await storePg([...args.split(" "), "--schema", C], { sql, files, say: (x) => out.push(x) }); return { code, out: out.join("\n") }; };
  const has = async () => (await sql.query<{ n: number }>(`select count(*)::int as n from pg_namespace where nspname = $1`, [C]))[0].n === 1;
  const files = blob();

  test("copy-in → verify → status, 그리고 다른 곳이 생기면 verify 가 1 로 끝난다", async () => {
    assert.match((await cli("copy-in", files)).out, /컬렉션 4개 · 6건 · 단일 문서 1개/);
    const v = await cli("verify", files);
    assert.deepEqual([v.code, /같습니다/.test(v.out)], [0, true]);
    const st = await cli("status");
    assert.match(st.out, /컬렉션 4개 · 6건 · 단일 문서 1개 · 운영 표시 없음/);
    assert.match(st.out, /마지막 복사: \d{4}-.*Blob 의 JSON 6개를 봄/);
    const clean = await cli("late", files); // 복사 직후: Blob 은 복사가 본 그대로
    assert.deepEqual([clean.code, /JSON 6개는 복사가 본 그대로/.test(clean.out)], [0, true]);
    assert.match(st.out, new RegExp(`정의 지문: ${(await schemaFingerprint(sql, S)).all} .*열 [0-9a-f]{6} · 제약 `)); // 다른 스키마(S)와 같은 정의
    // 접두어 끝의 ‘/’ 는 같은 곳을 가리킨다. 빈 접두어 · 아무것도 읽지 못한 복사는 멈춘다
    assert.equal((await cli("verify --prefix ai-gl/", files)).code, 0);
    // Blob 쪽 changed-since: 자료(JSON)와 파일을 나눠 센다
    const cs: string[] = []; await storePg(["changed-since", "1999-01-01T00:00:00Z", "--prefix", "ai-gl/"], { files, say: (x) => cs.push(x) });
    assert.match(cs.join("\n"), /쓰인 JSON 6개:/);
    assert.match(cs.join("\n"), /그 밖의 파일 — .*files\/ 1개/);
    assert.doesNotMatch(cs.join("\n").split("그 밖의 파일")[0], /files\//);
    await assert.rejects(cli("verify --prefix /", files), /접두어.*비어/);
    await assert.rejects(cli("copy-in --replace --prefix nothing-here", files), /읽은 것이 없습니다/);
    await assert.rejects(cli("verify -pS3cretLooking", files), (e: Error) => { assert.doesNotMatch(e.message, /S3cret/); return true; });
    await assert.rejects(cli("verify --shema", files), /모르는 옵션이 있습니다: --shema/);
    assert.match(st.out, /cms-bookings\s+건별\s+2/);
    files.map.set("ai-gl/cms-inquiries/I2.json", '{"id":"I2"}');
    const v2 = await cli("verify", files);
    assert.deepEqual([v2.code, /다른 곳이 있습니다/.test(v2.out)], [1, true]);
    const l2 = await cli("late", files); // 복사 뒤에 생긴 파일 — 이름과 건수만 찍는다
    assert.deepEqual([l2.code, /다른 JSON 이 Blob\(ai-gl\/\)에 1개 있습니다\(JSON 7개 가운데\)[^]*\n  cms-inquiries\/ 1개/.test(l2.out)], [1, true]);
    assert.doesNotMatch(l2.out, /I2/);
    // 쓰인 때를 알 수 없는 파일은 본 것으로 치지 않는다
    const noTime = await cli("late", { ...files, list: async (pre: string) => (await files.list(pre)).map((f) => (f.pathname.endsWith("hotels.json") ? { pathname: f.pathname } : f)) });
    assert.match(noTime.out, /hotels\.json 1개/);
    files.map.set("ai-gl/hotels/stray.json", '{"id":"stray"}'); // 통째로 읽는 이름의 폴더
    assert.match((await cli("verify", files)).out, /확인 필요: hotels\//);
    await assert.rejects(cli("copy-in --replace", files), /어긋난 파일/);
    files.map.delete("ai-gl/hotels/stray.json");
  });
  test("다시 넣기: --replace 가 있어야 하고, 복사 뒤에 누가 썼으면 --force 가 있어야 한다", async () => {
    await assert.rejects(cli("copy-in", files), /--replace/);
    assert.match((await cli("copy-in --replace", files)).out, /7건/);
    await new PgCollection<Item>(source, C, "cms-inquiries", "record").upsert({ id: "I3", note: "전환 뒤 앱이 받은 문의" });
    await assert.rejects(cli("copy-in --replace", files), /쓰인 흔적이 \d+건/);
    assert.deepEqual(await new PgCollection<Item>(source, C, "cms-inquiries", "record").get("I3"), { id: "I3", note: "전환 뒤 앱이 받은 문의" }); // 지워지지 않았다
    assert.match((await cli(`changed-since 2000-01-01T00:00:00Z --pg`)).out, /cms-inquiries \d+건/);
    await cli("copy-in --replace --force", files);
    assert.equal((await cli("verify", files)).code, 0);
  });
  test("copy-out: ‘운영이 쓰는 중’일 때만(--not-live 로만 넘긴다), --yes 가 있어야 쓰고, 복사가 본 것과 다른 JSON 이 있으면 멈춘다", async () => {
    const before = JSON.stringify([...files.map]);
    await assert.rejects(cli("copy-out --yes", files), /표시돼 있지 않습니다.*--not-live/);
    await assert.rejects(cli("copy-out --yes --force", files), /표시돼 있지 않습니다/); // --force 는 이 안전장치를 넘기지 않는다
    assert.match((await cli("copy-out --not-live", files)).out, /주의: .*표시돼 있지 않습니다/); // 넘겨도 세기에서 알린다
    assert.equal(JSON.stringify([...files.map]), before);
    await cli("live on");
    assert.match((await cli("status")).out, /운영이 쓰는 중/);
    await assert.rejects(cli("copy-in --replace --force", files), /운영이 쓰고 있는/);
    await assert.rejects(cli("drop"), /운영이 쓰고 있는/);
    // 전환 뒤 앱이 Postgres 에 쓴다
    await new PgCollection<Item>(source, C, "hotels", "file").upsert({ id: "h3", name: "셋" });
    await new PgCollection<Item>(source, C, "cms-bookings", "record").remove("B0");
    const dry = await cli("copy-out", files);
    assert.match(dry.out, /아직 한 일이 없습니다/);
    assert.doesNotMatch(dry.out, /주의/);
    assert.equal(JSON.stringify([...files.map]), before);
    // 복사 뒤에 Blob 에 쓰인 것 둘: Blob 에만 있는 새 건, Postgres 에도 있는 파일을 Blob 에서 고친 것
    const I9 = "ai-gl/cms-inquiries/I9.json", blobOnly = '{"id":"I9"}', blobEdit = JSON.stringify([{ id: "h1", name: "Blob 에서 고침" }]);
    await files.write(I9, blobOnly);
    await files.write("ai-gl/hotels.json", blobEdit);
    await files.write("ai-gl/settings.json", '{"fx":1}');
    const warned = await cli("copy-out", files); // 세기는 멈추지 않고 알려 준다
    assert.match(warned.out, /주의: 복사가 본 것과 다른 JSON 이 Blob\(ai-gl\/\)에 3개 있습니다\(cms-inquiries\/ 1개 · hotels\.json 1개 · settings\.json 1개\).*--yes 는 여기서 멈춥니다/);
    assert.equal((await cli("late", files)).code, 1);
    await assert.rejects(cli("copy-out --yes", files), new RegExp(`다른 JSON 이 Blob\\(ai-gl/\\)에 3개.*\`late --schema ${C}\``));
    assert.deepEqual([files.map.get(I9), files.map.get("ai-gl/hotels.json")], [blobOnly, blobEdit]); // 멈췄으면 그대로다
    assert.match((await cli("copy-out --force", files)).out, /--force 가 있어 --yes 는 멈추지 않습니다 — 복사가 본 것과 다른 JSON 3개 가운데 2개는 Postgres 의 내용으로 덮고 1개는 그대로 둡니다/);
    assert.deepEqual([files.map.get(I9), files.map.get("ai-gl/hotels.json")], [blobOnly, blobEdit]); // 세기는 쓰지 않는다
    const forced = await cli("copy-out --yes --force", files);
    assert.equal(forced.code, 0);
    assert.match(forced.out, /3개 가운데 2개는 Postgres 의 내용으로 덮었고 1개는 그대로 두었습니다/);
    assert.equal(files.map.get("ai-gl/settings.json"), '{"fx":9.5}');
    assert.match(forced.out, /읽기 시작 \d{4}-\d\d-\d\dT[\d:]+Z · 서버 시계/);
    assert.equal(files.map.get(I9), blobOnly); // Blob 에만 있는 건은 --force 로도 지우지 않는다
    assert.deepEqual(JSON.parse(files.map.get("ai-gl/hotels.json")!).map((x: Item) => x.id), ["h1", "h2", "h3"]); // Postgres 에도 있는 파일은 Postgres 의 내용
    assert.equal(files.map.get("ai-gl/cms-bookings.json"), "[]"); // 지운 B0 이 예전 파일에서 되살아나지 않는다
    assert.equal(files.map.get("ai-gl/files/poster.png"), "(binary)");
    // 남겨 둔 건은 다음에도 알린다(기록에 넣지 않는다)
    await assert.rejects(cli("copy-out --yes", files), /다른 JSON 이 Blob\(ai-gl\/\)에 1개 있습니다\(cms-inquiries\/ 1개\)/);
    await files.remove(I9);
    assert.match((await cli("copy-out --yes", files)).out, /파일 \d+개 씀/); // 끝까지 간 copy-out 이 쓴 파일 때문에 다음 copy-out 이 막히지 않는다
    assert.equal((await cli("verify", files)).code, 0); // 되돌려 쓴 Blob 이 Postgres 와 같다
    assert.equal((await cli("late", files)).code, 0);
    // 내려 쓰는 사이에 같은 파일에 끼어든 다른 쓰기: 그 파일은 ‘본 것’으로 적지 않고 알린다 — 다음에 덮으려면 --force 가 있어야 한다
    let armed = true;
    const racing: JsonFiles = { ...files, write: async (p, t) => { await files.write(p, t); if (armed && p === "ai-gl/hotels.json") { armed = false; await files.write(p, blobEdit); } } };
    const raced = await cli("copy-out --yes", racing);
    assert.deepEqual([raced.code, /주의: 쓴 뒤에 Blob 에서 달라진 파일이 있습니다\(hotels\.json 1개\)/.test(raced.out), /없어진 것|다시 읽지 못한/.test(raced.out)], [1, true, false]);
    assert.equal(files.map.get("ai-gl/hotels.json"), blobEdit);
    assert.match((await cli("late", files)).out, /hotels\.json 1개/);
    await assert.rejects(cli("copy-out --yes", files), /hotels\.json 1개/);
    assert.match((await cli("copy-out --yes --force", files)).out, /1개 가운데 1개는 Postgres 의 내용으로 덮었고 0개는 그대로 두었습니다/);
    assert.equal((await cli("late", files)).code, 0);
    // 쓴 파일이 그 사이에 없어졌으면: 달라진 것과 따로 알리고 verify 로 보게 한다(late 는 없는 파일을 보지 못한다)
    armed = true;
    const vanishing: JsonFiles = { ...files, write: async (p, t) => { await files.write(p, t); if (armed && p === "ai-gl/hotels.json") { armed = false; await files.write(p, blobEdit); await files.remove("ai-gl/settings.json"); } } };
    const vanished = await cli("copy-out --yes --force", vanishing);
    assert.deepEqual([vanished.code, /달라진 파일이 있습니다\(hotels\.json 1개\)/.test(vanished.out), /없어진 것이 있습니다\(settings\.json 1개\)[^]*verify --schema/.test(vanished.out)], [1, true, true]);
    assert.equal((await cli("verify", files)).code, 1);
    assert.equal((await cli("copy-out --yes --force", files)).code, 0);
    assert.deepEqual([(await cli("verify", files)).code, (await cli("late", files)).code], [0, 0]);
    // 목록에는 있는데 읽으니 없는 파일(목록을 읽은 뒤 지워짐)도 ‘없어진 것’이다 — 달라진 것으로 세지 않고, 그것만 있어도 1 로 끝난다
    const ghost: JsonFiles = { ...files, read: async (p) => (p === "ai-gl/settings.json" ? null : files.read(p)) };
    const ghosted = await cli("copy-out --yes", ghost);
    assert.deepEqual([ghosted.code, /없어진 것이 있습니다\(settings\.json 1개\)/.test(ghosted.out), /달라진 파일/.test(ghosted.out)], [1, true, false]);
    assert.equal((await cli("copy-out --yes --force", files)).code, 0);
    // 다시 읽기가 한 번 실패하면 한 번 더 읽는다. 그래도 못 읽으면 쓰기를 물리지 않고 그 파일만 ‘확인하지 못함’으로 남긴다(나머지는 기록한다)
    let fails = 1;
    const flaky: JsonFiles = { ...files, read: async (p) => { if (p === "ai-gl/hotels.json" && fails-- > 0) throw new TypeError("fetch failed"); return files.read(p); } };
    assert.equal((await cli("copy-out --yes", flaky)).code, 0);
    fails = 99;
    const blind = await cli("copy-out --yes", flaky);
    assert.deepEqual([blind.code, /다시 읽지 못한 파일이 있습니다\(hotels\.json 1개\)/.test(blind.out), /파일 \d+개 씀/.test(blind.out)], [1, true, true]);
    assert.equal((await cli("verify", files)).code, 0); // 쓰기는 끝나 있다
    assert.match((await cli("late", files)).out, /에 1개 있습니다[^]*\n  hotels\.json 1개\n/); // 못 읽은 그 파일만 남는다
    assert.equal((await cli("copy-out --yes --force", files)).code, 0);
    assert.equal((await cli("late", files)).code, 0);
    // Postgres 에서 지운 건의 Blob 파일이 처음 살핀 뒤에 다시 저장됐으면: 지우기 직전에 한 번 더 살펴 지우지 않고 알린다(다시 저장되지 않았으면 지운다)
    const I1 = "ai-gl/cms-inquiries/I1.json", resavedText = '{"id":"I1","v":2}';
    assert.ok(files.map.has(I1));
    await sql.query(`delete from "${C}".docs where collection = 'cms-inquiries' and id = 'I1'`);
    assert.match((await cli("copy-out", files)).out, /쓰고 1개를 지우게 됩니다/);
    let once = true;
    const resaving: JsonFiles = { ...files, list: async (pre) => { const out = await files.list(pre); if (once) { once = false; await files.write(I1, resavedText); } return out; } };
    const spared = await cli("copy-out --yes", resaving);
    assert.deepEqual([spared.code, /· 0개 지움/.test(spared.out), /다시 저장된 것이 있어 지우지 않았습니다\(cms-inquiries\/ 1개\)/.test(spared.out)], [1, true, true]);
    assert.equal(files.map.get(I1), resavedText);
    assert.match((await cli("late", files)).out, /cms-inquiries\/ 1개/);
    await files.write(I1, '{"id":"I1"}'); // 다시 ‘복사가 본’ 상태로: --force 는 Blob 에만 있는 건을 남기므로 지우려면 본 것으로 되돌려야 한다
    await files.remove(I1); await files.write(I1, '{"id":"I1"}');
    assert.equal((await cli("copy-out --yes --force", files)).code, 0); // 남긴다
    assert.ok(files.map.has(I1));
    await files.remove(I1);
    const tidy = await cli("copy-out --yes", files);
    assert.deepEqual([tidy.code, (await cli("late", files)).code, (await cli("verify", files)).code], [0, 0, 0]);
    // 다른 접두어로 내려 쓰기: 빈 곳이면 되고(본래 접두어의 기록을 바꾸지 않는다), 복사한 적 없는 접두어에 JSON 이 있으면 멈춘다
    assert.match((await cli("copy-out --prefix scratch-out --yes", files)).out, /Blob\(scratch-out\/\).*파일 \d+개 씀/);
    await assert.rejects(cli("copy-out --prefix ai-gl-other --yes", { ...files, list: async (pre: string) => [...(await files.list(pre)), { pathname: "ai-gl-other/hotels.json", uploadedAt: "2001-01-01T00:00:00.000Z" }] }), /복사한 기록이 없는데 그곳에 JSON 이 1개/);
    await files.write(I9, blobOnly);
    await assert.rejects(cli("copy-out --yes", files), /에 1개 있습니다/); // scratch-out 으로 내려 쓴 일이 본래 접두어의 기록을 바꾸지 않았다
    await files.remove(I9);
    for (const k of [...files.map.keys()]) if (k.startsWith("scratch-out/")) await files.remove(k);
  });
  test("늦은 쓰기: 쓰인 때가 같아도, 목록을 읽은 뒤에 생겼어도 가려내고 — copy-out 이 살핀 뒤에 생긴 파일은 지우지 않는다", async () => {
    const D = `${C}_w`, AT = "2026-12-29T03:00:00.000Z";
    const runWith = (f: JsonFiles) => async (args: string) => { const out: string[] = []; const code = await storePg([...args.split(" "), "--schema", D], { sql, files: f, say: (x) => out.push(x) }); return { code, out: out.join("\n") }; };
    /** `list` 가 목록을 돌려준 바로 뒤에 한 번만 `then` 을 돌린다(목록을 읽은 뒤에 끼어든 쓰기) */
    const after = (f: JsonFiles, then: () => Promise<void>): JsonFiles => { let armed = true; return { ...f, list: async (pre) => { const out = await f.list(pre); if (armed) { armed = false; await then(); } return out; } }; };
    try {
      // (1) Blob 의 모든 파일이 같은 순간에 쓰인 것으로 적혀 있다(시각만 견주면 아무것도 늦지 않다)
      // 앱이 읽지 않는 예전 통째 파일도 하나 둔다 — 복사는 보지만(옮기지 않음) 내려 쓰지는 않는 파일
      const f2 = memFiles({ ...Object.fromEntries(blob().map), "ai-gl/cms-inquiries.json": "[]" }, AT), run = runWith(f2);
      const copied = await runWith(after(f2, () => f2.write("ai-gl/cms-inquiries/I-mid.json", '{"id":"I-mid"}')))("copy-in --prefix ai-gl"); // 복사가 목록을 읽은 바로 뒤에 들어온 문의
      const hint = /`(late --schema \S+ --prefix ai-gl)`/.exec(copied.out)?.[1]; // 안내 명령에 같은 접두어가 실린다
      assert.ok(hint, copied.out);
      const shown: string[] = [];
      assert.equal(await storePg(hint!.split(" "), { sql, files: f2, say: (x) => shown.push(x) }), 1); // 찍어 준 그대로 돌린다
      assert.match(shown.join("\n"), /에 1개 있습니다[^]*cms-inquiries\/ 1개/);
      await f2.write("ai-gl/cms-inquiries/I-tick.json", '{"id":"I-tick"}'); // 같은 순간에 쓰인 새 건
      assert.match((await run("late")).out, /에 2개 있습니다/);
      await f2.write("ai-gl/files/meta.json", "{}"); // files/ 아래는 자료가 아니다
      assert.match((await run("late")).out, /에 2개 있습니다/);
      // 두 안전장치는 따로다: --not-live 는 ‘다른 JSON’ 안전장치를 넘기지 않는다
      await assert.rejects(run("copy-out --not-live --yes"), /다른 JSON 이 Blob\(ai-gl\/\)에 2개/);
      const loose = await run("copy-out --not-live --yes --force");
      assert.match(loose.out, /2개 가운데 0개는 Postgres 의 내용으로 덮었고 2개는 그대로 두었습니다\. \(‘운영이 쓰는 중’ 표시가 없는 스키마였습니다\.\)/);
      await run("live on");
      await assert.rejects(run("copy-out --yes"), /다른 JSON 이 Blob\(ai-gl\/\)에 2개/);
      assert.deepEqual([f2.map.has("ai-gl/cms-inquiries/I-mid.json"), f2.map.has("ai-gl/cms-inquiries/I-tick.json")], [true, true]); // 지워지지 않았다
      assert.match((await run("status")).out, /운영 표시를 켠 때: \d{4}-/);
      // 다시 하기(live off → copy-in --replace → live on): 새 복사가 그 문의들을 담았으므로 되돌리기가 막히지 않는다
      await run("live off"); await run("copy-in --replace"); await run("live on");
      assert.doesNotMatch((await run("copy-out")).out, /주의/);
      // (2) copy-out 이 목록을 살핀 바로 뒤에 Blob 에 생긴 건: 세지 못했으니 지우지도 않는다 — 다음에 알린다
      const late2 = "ai-gl/cms-inquiries/I-during.json";
      assert.match((await runWith(after(f2, () => f2.write(late2, '{"id":"I-during"}')))("copy-out --yes")).out, /파일 \d+개 씀 · 0개 지움/);
      assert.equal(f2.map.get(late2), '{"id":"I-during"}');
      assert.match((await run("late")).out, /에 1개 있습니다[^]*cms-inquiries\/ 1개/);
      await f2.remove(late2);
      assert.equal((await run("late")).code, 0);
      // (3) 다른 접두어에서 다시 넣으면 지난 copy-out 의 기록은 버린다 — 남겨 두면 그 접두어의 JSON 을 ‘본 것’으로 여겨 말없이 덮는다
      for (const [k, v] of [...f2.map]) if (k.startsWith("ai-gl/") && k.endsWith(".json") && !k.startsWith("ai-gl/files/")) await f2.write(k.replace(/^ai-gl\//, "other/"), v);
      const unknown = await run("late --prefix other"); // 복사한 기록이 없는 접두어: 그곳의 JSON 이 모두 나오고 1 로 끝난다
      assert.deepEqual([unknown.code, /Blob\(other\/\)에서 복사한 기록이 없습니다/.test(unknown.out)], [1, true]);
      await run("live off"); await run("copy-in --replace --prefix other"); await run("live on");
      await assert.rejects(run("copy-out --yes"), /복사한 기록이 없는데 그곳에 JSON 이 \d+개/);
      // (4) 운영이 쓰는 스키마에 copy-in 을 하면 아무것도 하기 전에 멈춘다(함수 · 트리거를 다시 만들지 않는다)
      await sql.exec(`drop trigger docs_track on "${D}".docs`);
      await assert.rejects(run("copy-in --replace --force"), /운영이 쓰고 있는 스키마입니다 — 덮어쓰지 않습니다\. 한 일이 없습니다/);
      assert.equal((await sql.query<{ n: number }>(`select count(*)::int as n from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = $1 and t.tgname = 'docs_track'`, [D]))[0].n, 0);
    } finally { await sql.exec(`drop schema if exists "${D}" cascade`); }
  });
  test("drop: aigl 과 없는 이름은 거절하고, 지운 뒤에는 실제로 없다 — 그 스키마에 건 이력 정리 일정도 함께 지운다", async () => {
    await assert.rejects(storePg(["drop", "--schema", "aigl"], { sql, say: () => {} }), /이 명령으로 지우지 않습니다/);
    await assert.rejects(storePg(["drop", "--schema", `${C}x`], { sql, say: () => {} }), /그런 스키마가 없습니다/);
    await assert.rejects(storePg(["drop", "--schema", "public"], { sql, say: () => {} }), /aigl_ 로 시작/);
    await assert.rejects(storePg(["drop"], { sql, say: () => {} }), /--schema 를 적습니다/);
    assert.equal(await has(), true);
    await cli("live off");
    if (!REAL) { // pg_cron 이 없는 서버(내장 Postgres 가 그렇다): 일정이 없는 것으로 보고 지운다
      const N = `${C}_n`, out: string[] = [];
      try {
        await storePg(["init", "--schema", N], { sql, say: () => {} });
        await storePg(["drop", "--schema", N], { sql, say: (x) => out.push(x) });
        assert.match(out.join("\n"), /지웠습니다\. 남아 있는 스키마/);
        assert.doesNotMatch(out.join("\n"), /일정/);
      } finally { await sql.exec(`drop schema if exists "${N}" cascade`); }
    }
    // 내장 Postgres 에는 pg_cron 이 없다 — 일정 목록과 지우는 함수만 흉내 낸다(실제 Supabase 에서는 진짜 pg_cron 에 걸고 지운다)
    if (!REAL) await sql.exec(`create schema cron; create table cron.job (jobid bigserial primary key, jobname text, schedule text, command text, active boolean default true);
      create function cron.unschedule(bigint) returns boolean language sql as $$ delete from cron.job where jobid = $1 returning true $$;`);
    const I = `${C}_i`, say: string[] = [], jobs = async () => (await sql.query<{ n: number }>(`select count(*)::int as n from cron.job where jobname = $1`, [`${I}-purge-history`]))[0].n;
    try {
      await storePg(["init", "--schema", I, ...(REAL ? ["--cron"] : [])], { sql, say: (x) => say.push(x) }); // init 만으로 빈 스키마를 만든다
      if (!REAL) await sql.query(`insert into cron.job (jobname, schedule, command) values ($1, '17 18 * * *', 'select 1')`, [`${I}-purge-history`]);
      assert.match(say.join("\n"), /테이블을 준비했습니다/);
      const st: string[] = []; await storePg(["status", "--schema", I], { sql, say: (x) => st.push(x) });
      assert.match(st.join("\n"), /컬렉션 0개 · 0건 · 단일 문서 0개[^]*이력 정리 일정: 있음/);
      assert.equal(await jobs(), 1);
      if (!REAL) { // 일정을 지우지 못하면 스키마도 지우지 않는다(다시 돌릴 수 있게)
        await sql.exec(`create or replace function cron.unschedule(bigint) returns boolean language plpgsql as $$ begin raise exception 'denied'; end $$`);
        await assert.rejects(storePg(["drop", "--schema", I], { sql, say: () => {} }), /일정.*지우지 못했습니다.*스키마는 지우지 않았습니다/);
        assert.equal((await sql.query<{ n: number }>(`select count(*)::int as n from pg_namespace where nspname = $1`, [I]))[0].n, 1);
        await sql.exec(`create or replace function cron.unschedule(bigint) returns boolean language sql as $$ delete from cron.job where jobid = $1 returning true $$`);
      }
      const out: string[] = []; await storePg(["drop", "--schema", I], { sql, say: (x) => out.push(x) });
      assert.match(out.join("\n"), /지웠습니다\(이력 정리 일정 1개도 지움\)/);
      assert.equal(await jobs(), 0);
      const plain = await cli("drop"); // 일정을 건 적 없는 스키마
      assert.match(plain.out, /지웠습니다\. 남아 있는 스키마/);
      assert.doesNotMatch(plain.out, /일정/);
    } finally {
      await sql.exec(`drop schema if exists "${I}" cascade`);
      if (!REAL) await sql.exec(`drop schema cron cascade`);
    }
    assert.equal(await has(), false);
    await assert.rejects(cli("drop"), /그런 스키마가 없습니다/);
    await assert.rejects(cli("status"), /그런 스키마가 없습니다/);
    await assert.rejects(cli("verify", files), /그런 스키마가 없습니다/);
    await assert.rejects(cli("late", files), /그런 스키마가 없습니다/);
  });
});
