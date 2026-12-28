/**
 * 데이터 저장소를 Vercel Blob(JSON 파일)에서 Postgres(Supabase)로 옮기고 · 맞춰 보고 · 되돌리는 명령.
 *
 *   npm run -s store:pg -- set-url                          # 복사한 접속 주소와 비밀번호를 받아 이 PC 에만 적어 둔다(화면에 보이지 않게 받는다)
 *   npm run -s store:pg -- init      [--schema S]            # 테이블 만들기(이미 있으면 그대로)
 *   npm run -s store:pg -- copy-in   [--schema S] [--replace]  # Blob → Postgres (Blob 은 읽기만)
 *   npm run -s store:pg -- verify    [--schema S]            # Blob 과 Postgres 를 건마다 견준다(읽기만)
 *   npm run -s store:pg -- adapters  [--schema S]            # 앱이 쓰는 두 구현으로 읽은 목록이 같은지 본다(읽기만)
 *   npm run -s store:pg -- status    [--schema S]            # Postgres 에 든 건수 · 복사 기록(읽기만)
 *   npm run -s store:pg -- changed-since <ISO 시각>          # 그 뒤 Blob 에 쓰인 JSON(이름 · 건수만, 읽기만)
 *   npm run -s store:pg -- copy-out  [--schema S] --yes      # Postgres → Blob (되돌릴 때 — Blob 의 JSON 을 덮어쓴다)
 *   npm run -s store:pg -- drop      --schema S              # 연습용 스키마 지우기(aigl 은 지우지 않는다)
 *   npm run -s store:pg -- live on|off [--schema S]          # ‘운영이 쓰는 중’ 표시 — 켜 두면 copy-in · drop 이 거절된다(전환할 때 켠다)
 *
 * - 스키마를 적지 않으면 `STORE_PG_SCHEMA`(없으면 aigl)다. 리허설은 `--schema aigl_rehearsal` 처럼 다른 이름으로 한다.
 * - 접속 주소는 `STORE_DATABASE_URL`(환경 변수)이나 `.env.store.local`, Blob 토큰은 `BLOB_READ_WRITE_TOKEN` 이나 `.env.vercel.local` 에서 읽는다
 *   (이 폴더에 없으면 저장소 본 폴더의 `quote/`). 두 값 모두 찍지 않는다.
 * - 화면에는 컬렉션 이름과 건수만 찍는다. 건의 내용 · id 는 찍지 않는다.
 * - 앱이 어느 저장소를 쓰는지는 이 명령이 바꾸지 않는다 — `STORE_DRIVER` 환경 변수와 배포가 정한다.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { JsonFiles } from "../src/lib/store/pg-migrate";
import { STORE_URL_FILE, loadBlobToken, loadStoreUrl, quoteDir, readStoreUrl, withStorePassword } from "./lib/local-env";

const say = (s = "") => process.stderr.write(`${s}\n`);
class Stop extends Error {}
function needDb() {
  if (!loadStoreUrl()) throw new Stop(`접속 주소가 없습니다. 먼저 \`npm run -s store:pg -- set-url\` 로 적어 둡니다(${STORE_URL_FILE}).`);
}
function needBlob() {
  if (!loadBlobToken()) throw new Stop("Blob 토큰이 없습니다(BLOB_READ_WRITE_TOKEN 또는 quote/.env.vercel.local).");
}

/** 운영 Blob 을 JsonFiles 모양으로 */
async function blobFiles(): Promise<JsonFiles> {
  const { del, get, list, put } = await import("@vercel/blob");
  return {
    async list(prefix) {
      const out: { pathname: string; uploadedAt?: string }[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix, cursor, limit: 1000 });
        out.push(...page.blobs.map((b) => ({ pathname: b.pathname, uploadedAt: new Date(b.uploadedAt).toISOString() })));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return out;
    },
    async read(pathname) {
      const res = await get(pathname, { access: "private", useCache: false });
      if (!res || res.statusCode !== 200) return null;
      return new Response(res.stream).text();
    },
    async write(pathname, text) { await put(pathname, text, { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true }); },
    async remove(pathname) { await del(pathname); },
  };
}

/** 예전 통째 파일을 함께 읽는 컬렉션(앱과 같은 규칙) */
async function legacyNames(): Promise<Set<string>> {
  const { COLLECTIONS } = await import("../src/lib/cms/schema");
  return new Set(COLLECTIONS.filter((c) => c.perRecord && c.legacySingle).map((c) => `cms-${c.id}`));
}

/** 한 줄을 화면에 보이지 않게 받는다(파이프면 한 줄 읽는다) */
let piped: string[] | null = null;
async function askHidden(question: string): Promise<string> {
  const { stdin } = process;
  if (!stdin.isTTY) { if (!piped) { let all = ""; for await (const c of stdin) all += c; piped = all.split(/\r?\n/); } return piped.shift() ?? ""; }
  process.stderr.write(question);
  return new Promise((resolve) => {
    let buf = "";
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding("utf8");
    const done = (v: string) => { stdin.off("data", onData); stdin.setRawMode(false); stdin.pause(); process.stderr.write("\n"); resolve(v); };
    const onData = (chunk: string) => {
      for (const ch of chunk.replace(/\u001b\[[0-9;]*[~A-Za-z]/g, "")) {
        if (ch === "\r" || ch === "\n") return done(buf);
        if (ch === "\u0003") { stdin.setRawMode(false); process.stderr.write("\n"); process.exit(130); }
        if (ch === "\u007f" || ch === "\b") { buf = [...buf].slice(0, -1).join(""); continue; }
        if (ch >= " ") buf += ch;
      }
    };
    stdin.on("data", onData);
  });
}

/** 연결 오류를 한 줄 안내로(주소 · 비밀번호는 싣지 않는다) */
function connectHint(e: unknown): string {
  const code = String((e as { code?: string })?.code ?? ""), msg = String((e as Error)?.message ?? "");
  if (code === "28P01" || /password authentication failed/i.test(msg)) return "비밀번호가 맞지 않습니다";
  if (/tenant or user not found/i.test(msg)) return "이 주소의 서버에 그 프로젝트가 없습니다 — 대시보드의 Transaction pooler 주소를 다시 복사합니다";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "호스트를 찾지 못했습니다 — 주소를 다시 복사합니다";
  if (code === "ETIMEDOUT" || code === "ECONNREFUSED" || /timeout/i.test(msg)) return "서버에 닿지 못했습니다(시간 초과 · 거절) — 직접 연결 주소가 아니라 pooler 주소인지 봅니다";
  return `오류 ${code || (e as Error)?.name || "알 수 없음"}`;
}

async function setUrl() {
  say("① Supabase 대시보드 › 프로젝트 ai-gl › 위쪽 Connect › Transaction pooler 의 주소를 복사해 그대로 붙여 넣습니다.");
  say("   ([YOUR-PASSWORD] 자리는 고치지 않아도 됩니다 — 비밀번호는 다음 칸에서 따로 받습니다. 붙여 넣은 글자는 화면에 보이지 않습니다.)");
  const raw = (await askHidden("  접속 주소: ")).trim();
  if (!raw) throw new Stop("받은 값이 없습니다. 바뀐 것이 없습니다.");
  let parsed: ReturnType<typeof readStoreUrl>;
  try { parsed = readStoreUrl(raw); } catch (e) { throw new Stop((e as Error).message); }
  const { url } = parsed;
  let value = raw;
  if (parsed.needsPassword) {
    say("② 데이터베이스 비밀번호를 넣습니다(Database › Settings 의 Reset database password 로 정한 값). 화면에 보이지 않습니다.");
    const pw = await askHidden("  비밀번호: ");
    if (!pw) throw new Stop("비밀번호를 받지 못했습니다. 바뀐 것이 없습니다.");
    value = withStorePassword(url, pw);
  }
  const pooler = url.hostname.endsWith(".pooler.supabase.com");
  if (!pooler) say("  알림: 풀러 주소(….pooler.supabase.com)가 아닙니다. 직접 연결 주소는 IPv6 전용이라 이 PC 나 Vercel 에서 닿지 않을 수 있습니다.");
  else if (url.port !== "6543") say("  알림: 포트가 6543(Transaction pooler)이 아닙니다. 리허설은 되지만 운영(Vercel)에는 6543 주소를 씁니다.");
  process.env.STORE_DATABASE_URL = value;
  const { pgSql, pgEnd } = await import("../src/lib/store/pg");
  try { await (await pgSql()).query("select 1"); }
  catch (e) { throw new Stop(`연결하지 못했습니다: ${connectHint(e)}. 적어 두지 않았습니다 — 같은 명령을 다시 돌립니다.`); }
  finally { await pgEnd(); }
  const file = path.join(quoteDir, STORE_URL_FILE);
  writeFileSync(file, `# 데이터베이스 접속 주소(비밀번호 포함) — 이 PC 에만 둔다. 저장소에 올리지 않는다(.gitignore 의 .env*)\nSTORE_DATABASE_URL=${value}\n`, { mode: 0o600 });
  say(`  연결 확인. ${path.relative(process.cwd(), file) || file} 에 적어 두었습니다.`);
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const flag = (k: string) => rest.includes(k);
  const opt = (k: string) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
  if (!cmd || cmd === "help" || cmd === "--help") { say(readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0].replace(/^\/\*\*\n?/, "").replace(/^ \* ?/gm, "")); return; }
  if (cmd === "set-url") return setUrl();

  const { DEFAULT_PG_SCHEMA, isSchemaName, pgSchemaName } = await import("../src/lib/store/pg-schema");
  const schema = opt("--schema") ?? pgSchemaName();
  if (!isSchemaName(schema)) throw new Stop("--schema 는 영문 소문자 · 숫자 · 밑줄만 씁니다.");
  const prefix = opt("--prefix") ?? process.env.BLOB_PREFIX ?? "ai-gl";
  const M = await import("../src/lib/store/pg-migrate");
  const { pgSql, pgEnd } = await import("../src/lib/store/pg");
  const fmt = (c: { collections: number; docs: number; singletons: number }) => `컬렉션 ${c.collections}개 · ${c.docs}건 · 단일 문서 ${c.singletons}개`;
  const skippedLines = (m: Map<string, number>) => [...m].map(([k, n]) => `  옮기지 않음: ${k} ${n}개`);

  try {
    if (cmd === "changed-since") {
      const since = new Date(rest[0] ?? ""); if (Number.isNaN(since.getTime())) throw new Stop("사용법: changed-since 2026-12-29T03:00:00+09:00");
      needBlob();
      const hits = (await (await blobFiles()).list(`${prefix}/`)).filter((b) => b.uploadedAt && new Date(b.uploadedAt) > since);
      const by = new Map<string, number>();
      for (const b of hits) { const parts = b.pathname.slice(prefix.length + 1).split("/"); by.set(parts.length > 1 ? `${parts[0]}/` : parts[0], (by.get(parts.length > 1 ? `${parts[0]}/` : parts[0]) ?? 0) + 1); }
      say(hits.length ? `${since.toISOString()} 뒤에 쓰인 파일 ${hits.length}개:` : `${since.toISOString()} 뒤에 쓰인 파일이 없습니다.`);
      for (const [k, n] of [...by].sort()) say(`  ${k} ${n}개`);
      return;
    }

    needDb();
    const sql = await pgSql();
    if (cmd === "init") { await M.initSchema(sql, schema); say(`${schema}: 테이블을 준비했습니다.`); return; }
    if (cmd === "drop") {
      if (!opt("--schema")) throw new Stop("drop 은 --schema 를 꼭 적습니다.");
      if (schema === DEFAULT_PG_SCHEMA) throw new Stop(`${DEFAULT_PG_SCHEMA} 는 이 명령으로 지우지 않습니다.`);
      if (await M.isLive(sql, schema).catch(() => false)) throw new Stop(`${schema} 는 운영이 쓰고 있는 스키마입니다. 지우지 않습니다.`);
      await sql.exec(`drop schema if exists "${schema}" cascade`); say(`${schema}: 지웠습니다.`); return;
    }
    if (cmd === "live") {
      const on = rest.includes("on"); if (!on && !rest.includes("off")) throw new Stop("사용법: live on|off [--schema S]");
      await M.initSchema(sql, schema);
      await M.writeMeta(sql, schema, "live", { on, at: new Date().toISOString() });
      say(`${schema}: ${on ? "운영이 쓰는 스키마로 표시했습니다(copy-in · drop 이 거절됩니다)." : "표시를 풀었습니다."}`); return;
    }
    if (cmd === "status") {
      const snap = await M.readPgSnapshot(sql, schema);
      say(`${schema}: ${fmt(M.countsOf(snap))}${(await M.isLive(sql, schema)) ? " · 운영이 쓰는 중" : ""}`);
      const loaded = await M.readMeta<{ at?: string }>(sql, schema, "loaded"); if (loaded?.at) say(`  마지막 복사: ${loaded.at}`);
      const [{ n }] = await sql.query<{ n: number }>(`select count(*)::int as n from "${schema}".docs_history`); say(`  이력 ${n}건`);
      for (const [name, c] of [...snap.collections].sort()) say(`  ${name.padEnd(28)} ${c.kind === "record" ? "건별" : "통째"} ${String(c.items.length).padStart(6)}`);
      for (const name of [...snap.singletons.keys()].sort()) say(`  ${name.padEnd(28)} 단일`);
      return;
    }

    needBlob();
    const files = await blobFiles();
    if (cmd === "copy-in") {
      await M.initSchema(sql, schema);
      const snap = await M.readBlobSnapshot(files, prefix, await legacyNames());
      const n = await M.loadSnapshot(sql, schema, snap, { replace: flag("--replace"), source: `blob:${prefix}` });
      say(`${schema}: Blob 에서 ${fmt(n)}를 넣었습니다.`); for (const l of skippedLines(snap.skipped)) say(l);
      return;
    }
    if (cmd === "verify") {
      const a = await M.readBlobSnapshot(files, prefix, await legacyNames()), b = await M.readPgSnapshot(sql, schema);
      const d = M.diffSnapshots(a, b);
      say(M.formatDiff(d, "Blob", "Postgres")); for (const l of skippedLines(a.skipped)) say(l);
      say(d.same ? `\n같습니다 — ${fmt(M.countsOf(a))}.` : "\n다른 곳이 있습니다(위 표).");
      if (!d.same) process.exitCode = 1;
      return;
    }
    if (cmd === "adapters") {
      // 앱이 실제로 쓰는 두 구현(Blob · Postgres)으로 같은 컬렉션을 읽어 목록이 순서까지 같은지 본다
      const { BlobCollection, BlobRecordCollection } = await import("../src/lib/store/blob-collection");
      const { PgCollection } = await import("../src/lib/store/pg-collection");
      const legacy = await legacyNames(), snap = await M.readPgSnapshot(sql, schema);
      let bad = 0;
      for (const [name, c] of [...snap.collections].sort()) {
        const fromBlob = await (c.kind === "record" ? new BlobRecordCollection<{ id: string }>(name) : new BlobCollection<{ id: string }>(name)).list();
        const fromPg = await new PgCollection<{ id: string }>(pgSql, schema, name, c.kind).list();
        const same = JSON.stringify(fromBlob) === JSON.stringify(fromPg);
        const sameSet = same || JSON.stringify([...fromBlob].sort((x, y) => (x.id < y.id ? -1 : 1))) === JSON.stringify([...fromPg].sort((x, y) => (x.id < y.id ? -1 : 1)));
        const note = same ? "같음" : legacy.has(name) && fromPg.length >= fromBlob.length ? "예전 파일의 건이 합쳐짐(앱도 합쳐 읽는다)" : sameSet ? "내용은 같고 순서가 다름" : "다름";
        if (!same && !(legacy.has(name) && fromPg.length >= fromBlob.length)) bad++;
        say(`  ${name.padEnd(28)} ${c.kind === "record" ? "건별" : "통째"} Blob ${String(fromBlob.length).padStart(5)} · Postgres ${String(fromPg.length).padStart(5)}  ${note}`);
      }
      say(bad ? `\n다른 컬렉션 ${bad}개.` : "\n두 구현이 같은 목록을 돌려줍니다.");
      if (bad) process.exitCode = 1;
      return;
    }
    if (cmd === "copy-out") {
      if (!flag("--yes")) throw new Stop(`copy-out 은 Blob(${prefix}/)의 JSON 을 ${schema} 의 내용으로 덮어씁니다. 되돌릴 때만 쓰고, 하려면 --yes 를 붙입니다.`);
      const snap = await M.readPgSnapshot(sql, schema);
      if (!M.countsOf(snap).docs && !snap.singletons.size) throw new Stop(`${schema} 가 비어 있습니다. Blob 을 비우지 않도록 멈춥니다.`);
      const r = await M.writeSnapshotToBlob(files, prefix, snap);
      await M.writeMeta(sql, schema, "copied_out", { at: new Date().toISOString(), prefix, ...M.countsOf(snap) });
      say(`${schema} → Blob(${prefix}/): ${fmt(M.countsOf(snap))} · 파일 ${r.written}개 씀 · ${r.removed}개 지움.`);
      return;
    }
    throw new Stop(`모르는 명령: ${cmd} (help 로 목록을 봅니다)`);
  } finally {
    await pgEnd();
  }
}
/** 오류 문구에 접속 주소가 섞여 나가지 않게 가린다 */
const scrub = (s: string) => s.replace(/postgres(ql)?:\/\/\S+/gi, "postgresql://(가림)");
main().catch((e) => {
  if (e instanceof Stop) console.error(e.message);
  else console.error(`실패: ${scrub(String((e as Error)?.message ?? e))}${(e as { code?: string })?.code ? ` (${(e as { code?: string }).code})` : ""}`);
  process.exit(1);
});
