/**
 * 데이터 저장소를 Vercel Blob(JSON 파일)에서 Postgres(Supabase)로 옮기고 · 맞춰 보고 · 되돌리는 명령.
 *
 *   npm run -s store:pg -- set-url                           # 복사한 접속 주소와 비밀번호를 받아 이 PC 에만 적어 둔다(화면에 보이지 않게 받는다)
 *   npm run -s store:pg -- init      --schema S [--cron]     # 테이블 만들기(이미 있으면 그대로). --cron 은 이력 정리 일정도 건다
 *   npm run -s store:pg -- copy-in   --schema S [--replace]  # Blob → Postgres (Blob 은 읽기만). 복사 뒤에 쓰인 흔적이 있으면 --replace 도 거절된다
 *   npm run -s store:pg -- late      --schema S              # 복사가 본 것과 다른 Blob JSON(복사 뒤에 Blob 에 쓰인 것 — 이름 · 건수만, 읽기만)
 *   npm run -s store:pg -- verify    --schema S              # Blob 과 Postgres 를 건마다 견준다(읽기만)
 *   npm run -s store:pg -- adapters  --schema S              # 앱이 쓰는 두 구현으로 읽은 목록이 같은지 본다(읽기만)
 *   npm run -s store:pg -- status    --schema S              # Postgres 에 든 건수 · 복사 기록 · 이력 정리 일정(읽기만)
 *   npm run -s store:pg -- changed-since <ISO 시각>           # 그 뒤 Blob 에 쓰인 JSON(이름 · 건수만, 읽기만)
 *   npm run -s store:pg -- changed-since <ISO 시각> --pg --schema S   # 그 뒤 Postgres 에서 생기거나 바뀐 건(이름 · 건수만, 읽기만)
 *   npm run -s store:pg -- live on|off --schema S            # ‘운영이 쓰는 중’ 표시 — 켜 두면 copy-in · drop 이 거절된다(전환할 때 켠다)
 *   npm run -s store:pg -- copy-out  --schema S [--yes]      # Postgres → Blob (되돌릴 때 — Blob 의 JSON 을 덮어쓴다). --yes 가 없으면 세기만 한다
 *   npm run -s store:pg -- purge-blob --schema S [--confirm-delete N]   # 전환 뒤 Blob 에 남은 옛 JSON 사본 지우기. 기본은 지울 대상만 보여 준다(읽기만)
 *   npm run -s store:pg -- drop      --schema aigl_…         # 연습용 스키마 지우기(이 도구가 만든 aigl_… 만 — 그 스키마에 건 이력 정리 일정을 먼저 지운다)
 *
 * copy-out 의 안전장치(둘은 따로다): ‘운영이 쓰는 중’ 표시가 없으면 멈춘다(넘기려면 --not-live), 복사가 본 것과 다른 JSON 이 Blob 에 있으면 멈춘다
 * (넘기려면 --force — Postgres 에도 있는 파일은 Postgres 의 내용으로 덮고, Blob 에만 있는 건별 파일은 지우지 않고 남긴다).
 * 다 쓴 뒤 쓴 파일을 다시 읽어, 이 명령이 쓴 뒤에 달라졌거나 없어진 파일은 ‘본 것’으로 적지 않고 알린 뒤 1 로 끝난다
 * 지울 파일(Postgres 에서 지운 건)은 지우기 직전에 한 번 더 살펴, 그 사이에 다시 저장된 것은 지우지 않고 알린다.
 * (처음 살핀 뒤 ~ 이 명령이 그 파일을 쓰기 전에 끼어든 쓰기는 덮이고 가려낼 수 없다. 다시 살핀 뒤 ~ 지우기 전의 짧은 틈도 같다 — 되돌리기는 저장이 없는 시간에 한다).
 *
 * purge-blob 은 되돌릴 수 없다: 미리 보기가 찍은 파일 수를 `--confirm-delete N` 으로 그대로 적어야 지운다(그 사이에 수가 달라졌으면 멈춘다).
 * 이미지 · 여권 사본(files/ · secure/)과, 복사 뒤에 쓰였거나 Postgres 로 옮기지 않은 파일은 지우지 않고 알린다.
 * 복사 뒤에 쓰인 JSON 이 있으면 Blob 을 쓰는 배포가 남아 있을 수 있어 멈춘다(넘기려면 --force — 그 파일은 그래도 남긴다).
 *
 * - **스키마는 늘 적는다**(`--schema 이름` 이나 `--schema=이름`): 운영은 aigl, 리허설은 `aigl_rehearsal` 처럼 `aigl_` 로 시작하는 다른 이름.
 *   적지 않거나 모르는 옵션 · 남는 글자가 있으면 아무것도 하지 않고 멈춘다(오타 하나로 운영 스키마를 상대하지 않게).
 * - 접속 주소는 `STORE_DATABASE_URL`(환경 변수)이나 `.env.store.local`, Blob 토큰은 `BLOB_READ_WRITE_TOKEN` 이나 `.env.vercel.local` 에서 읽는다
 *   (이 폴더에 없으면 저장소 본 폴더의 `quote/`). 두 값 모두 찍지 않는다.
 * - 화면에는 컬렉션 이름과 건수만 찍는다. 건의 내용 · id 는 찍지 않는다.
 * - 앱이 어느 저장소를 쓰는지는 이 명령이 바꾸지 않는다 — `STORE_DRIVER` 환경 변수와 배포가 정한다.
 */
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Sql } from "../src/lib/store/pg-collection";
import type { JsonFiles } from "../src/lib/store/pg-migrate";
import { STORE_URL_FILE, loadBlobToken, loadStoreUrl, quoteDir, readStoreUrl, withStorePassword } from "./lib/local-env";
import { storeShape } from "./lib/store-shape";

const toStderr = (s: string) => { process.stderr.write(`${s}\n`); };
let sink = toStderr;
const say = (s = "") => sink(s);
/** 시험에서 갈아 끼우는 것: 데이터베이스 · Blob · 출력. 실제 명령에서는 비어 있다 */
export interface Deps { sql?: Sql; files?: JsonFiles; say?: (s: string) => void }
class Stop extends Error {}
function needDb() {
  if (!loadStoreUrl()) throw new Stop(`접속 주소가 없습니다. 먼저 \`npm run -s store:pg -- set-url\` 로 적어 둡니다(${STORE_URL_FILE}).`);
}
function needBlob() {
  if (!loadBlobToken()) throw new Stop("Blob 토큰이 없습니다(BLOB_READ_WRITE_TOKEN 또는 quote/.env.vercel.local).");
}

/** 운영 Blob 을 JsonFiles 모양으로 */
async function blobFiles(): Promise<JsonFiles> {
  const { BlobPreconditionFailedError, del, get, list, put } = await import("@vercel/blob");
  return {
    async list(prefix) {
      const out: { pathname: string; uploadedAt?: string; etag?: string }[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix, cursor, limit: 1000 });
        out.push(...page.blobs.map((b) => ({ pathname: b.pathname, uploadedAt: new Date(b.uploadedAt).toISOString(), etag: b.etag })));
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
    async remove(pathname, etag) {
      try { await del(pathname, etag ? { ifMatch: etag } : undefined); }
      catch (e) { if (e instanceof BlobPreconditionFailedError) return "changed"; throw e; }
    },
  };
}

/** 한 줄을 화면에 보이지 않게 받는다(파이프면 한 줄씩 읽는다) */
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
  say("① Supabase 대시보드 › 프로젝트 ai-gl › 위쪽 Connect › Direct › Transaction pooler 를 고르고 ‘Use IPv4 connection’ 을 켠 뒤 주소를 복사해 그대로 붙여 넣습니다.");
  say("   (켜야 공유 풀러 주소가 나옵니다 — 꺼 두면 나오는 전용 풀러 주소는 IPv6 라 Vercel 에서 붙지 않습니다. ‘Enable IPv4 add-on’ 은 유료라 누르지 않습니다.)");
  say("   ([YOUR-PASSWORD] 자리는 고치지 않아도 됩니다 — 비밀번호는 다음 칸에서 따로 받습니다. 붙여 넣은 글자는 화면에 보이지 않습니다.)");
  const raw = (await askHidden("  접속 주소: ")).trim();
  if (!raw) throw new Stop("받은 값이 없습니다. 바뀐 것이 없습니다.");
  let parsed: ReturnType<typeof readStoreUrl>;
  try { parsed = readStoreUrl(raw); } catch (e) { throw new Stop((e as Error).message); }
  const { url } = parsed;
  let value = raw;
  if (parsed.needsPassword) {
    say("② 데이터베이스 비밀번호를 넣습니다(Connect 창 아래쪽이나 Database › Settings 의 Reset database password 로 정한 값). 화면에 보이지 않습니다.");
    const pw = await askHidden("  비밀번호: ");
    if (!pw) throw new Stop("비밀번호를 받지 못했습니다. 바뀐 것이 없습니다.");
    value = withStorePassword(url, pw);
  }
  const pooler = url.hostname.endsWith(".pooler.supabase.com");
  if (!pooler) say("  알림: 공유 풀러 주소(….pooler.supabase.com)가 아닙니다. 직접 연결 · 전용 풀러 주소(db.….supabase.co)는 IPv6 라 Vercel 에서 닿지 않습니다 — Connect 창의 ‘Use IPv4 connection’ 을 켜고 다시 복사합니다.");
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

/**
 * 인자를 엄격히 읽는다: 값 옵션은 `--k v` · `--k=v`, 모르는 옵션 · 값 없는 옵션 · 남는 글자는 멈춘다.
 * 남는 글자는 되찍지 않는다(잘못 붙여 넣은 주소 · 비밀번호일 수 있다).
 */
export function parseArgs(argv: string[], posCount: (cmd: string) => number) {
  const VALUE = new Set(["--schema", "--prefix", "--confirm-delete"]), FLAG = new Set(["--replace", "--yes", "--force", "--not-live", "--pg", "--cron"]);
  const [cmd = "", ...rest] = argv;
  const values = new Map<string, string>(), flags = new Set<string>(), pos: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i], eq = a.startsWith("--") ? a.indexOf("=") : -1, key = eq > 0 ? a.slice(0, eq) : a;
    if (VALUE.has(key)) {
      const v = eq > 0 ? a.slice(eq + 1) : rest[++i];
      if (v === undefined || v === "" || v.startsWith("-")) throw new Stop(`${key} 뒤에 값이 없습니다.`);
      if (values.has(key)) throw new Stop(`${key} 를 두 번 적었습니다.`);
      values.set(key, v);
    } else if (FLAG.has(a)) flags.add(a);
    // 모양이 옵션 이름일 때만 되찍는다(‘-’ 로 시작하는 비밀번호를 잘못 붙였을 수 있다)
    else if (a.startsWith("-")) throw new Stop(`모르는 옵션이 있습니다${/^--[a-z][a-z-]{0,20}$/.test(key) ? `: ${key}` : ""} (help 로 목록을 봅니다)`);
    else pos.push(a);
  }
  if (pos.length !== posCount(cmd)) throw new Stop(`${cmd}: 인자의 수가 맞지 않습니다(남거나 빠진 글자가 있습니다). \`npm run -s store:pg -- ${cmd} …\` 처럼 \`--\` 뒤에 적었는지, 옵션 앞의 \`--\` 를 빠뜨리지 않았는지 봅니다.`);
  return { cmd, values, flags, pos };
}

/** 명령 하나를 돌린다. 돌려주는 값은 종료 코드(0 = 같음 · 됨, 1 = 다른 곳이 있음). 멈춰야 하는 경우는 던진다 */
export async function main(argv: string[] = process.argv.slice(2), deps: Deps = {}): Promise<number> {
  let code = 0;
  sink = deps.say ?? toStderr;
  try { await run(argv, deps, () => { code = 1; }); } finally { sink = toStderr; }
  return code;
}
async function run(argv: string[], deps: Deps, fail: () => void) {
  if (!argv.length || argv[0] === "help" || argv[0] === "--help") { say(readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0].replace(/^\/\*\*\n?/, "").replace(/^ \* ?/gm, "")); return; }
  const COMMANDS = ["set-url", "init", "copy-in", "late", "verify", "adapters", "status", "changed-since", "live", "copy-out", "purge-blob", "drop"];
  if (!COMMANDS.includes(argv[0])) throw new Stop("모르는 명령입니다(help 로 목록을 봅니다).");
  const { cmd, values, flags, pos } = parseArgs(argv, (c) => (c === "changed-since" || c === "live" ? 1 : 0));
  if (cmd === "set-url") { if (values.size || flags.size) throw new Stop("set-url 에는 옵션이 없습니다."); return setUrl(); }

  const { DEFAULT_PG_SCHEMA, isSchemaName, purgeJobName, purgeScheduleSql } = await import("../src/lib/store/pg-schema");
  const M = await import("../src/lib/store/pg-migrate");
  const { pgSql, pgEnd } = await import("../src/lib/store/pg");
  const prefix = (values.get("--prefix") ?? process.env.BLOB_PREFIX ?? "ai-gl").replace(/\/+$/, "");
  if (!prefix) throw new Stop("Blob 접두어(--prefix · BLOB_PREFIX)가 비어 있습니다.");
  /** 안내로 찍는 명령에 같은 접두어가 실리게(옵션으로 준 때만 — 환경 변수는 그 셸에서 그대로 읽힌다) */
  const prefixOpt = values.has("--prefix") ? ` --prefix ${prefix}` : "";
  /** copy-out 의 ‘읽기 시작’(서버 시계)에 두는 여유 — 읽기 전에 시작해 읽은 뒤에 끝난 저장도 changed-since --pg 에 잡히게 */
  const MARGIN_S = 120;
  const shape = storeShape();
  const fmt = (c: { collections: number; docs: number; singletons: number }) => `컬렉션 ${c.collections}개 · ${c.docs}건 · 단일 문서 ${c.singletons}개`;
  const notes = (snap: { skipped: Map<string, number>; problems: Map<string, number> }) => {
    for (const [k, n] of [...snap.skipped].sort()) say(`  옮기지 않음: ${k} ${n}개`);
    for (const [k, n] of [...snap.problems].sort()) say(`  확인 필요: ${k} ${n}개`);
  };
  const usesDb = !(cmd === "changed-since" && !flags.has("--pg"));
  const allowed: Record<string, string[]> = { init: ["--cron"], "copy-in": ["--replace", "--force"], "copy-out": ["--yes", "--force", "--not-live"], "changed-since": ["--pg"], "purge-blob": ["--force"] };
  for (const f of flags) if (!(allowed[cmd] ?? []).includes(f)) throw new Stop(`${cmd} 에는 ${f} 를 쓰지 않습니다.`);
  if (values.has("--prefix") && !["copy-in", "late", "verify", "copy-out", "purge-blob", "changed-since"].includes(cmd)) throw new Stop(`${cmd} 에는 --prefix 를 쓰지 않습니다.`);
  if (values.has("--confirm-delete") && cmd !== "purge-blob") throw new Stop(`${cmd} 에는 --confirm-delete 를 쓰지 않습니다.`);

  if (!usesDb) {
    if (values.has("--schema")) throw new Stop("Blob 쪽 changed-since 에는 --schema 를 쓰지 않습니다(Postgres 쪽은 --pg 를 붙입니다).");
    const since = new Date(pos[0]); if (Number.isNaN(since.getTime())) throw new Stop("사용법: changed-since 2026-12-29T03:00:00+09:00");
    const hits = (await (deps.files ?? (needBlob(), await blobFiles())).list(`${prefix}/`)).filter((f) => f.uploadedAt && new Date(f.uploadedAt) > since);
    // 자료(JSON)와 파일(이미지 · 여권 사본 — 드라이버와 상관없이 Blob 에 둔다)을 나눠 센다
    const json = M.dataJson(hits, prefix), isData = new Set(json), by = M.groupCounts(json, prefix), other = M.groupCounts(hits.filter((f) => !isData.has(f)), prefix);
    say(json.length ? `${since.toISOString()} 뒤에 Blob(${prefix}/)에 쓰인 JSON ${json.length}개:` : `${since.toISOString()} 뒤에 Blob(${prefix}/)에 쓰인 JSON 이 없습니다.`);
    for (const [k, n] of [...by].sort()) say(`  ${k} ${n}개`);
    if (other.size) say(`  (그 밖의 파일 — 옮기지 않는 것이라 전환 뒤에도 여기에 쓰입니다: ${[...other].sort().map(([k, n]) => `${k} ${n}개`).join(" · ")})`);
    say("  (지워진 건별 파일은 보이지 않습니다 — 지운 건까지 보려면 verify 로 다시 견줍니다.)");
    return;
  }

  const schema = values.get("--schema");
  if (!schema) throw new Stop(`--schema 를 적습니다(운영은 ${DEFAULT_PG_SCHEMA}, 리허설은 ${DEFAULT_PG_SCHEMA}_rehearsal 처럼 다른 이름). 적지 않으면 아무것도 하지 않습니다.`);
  if (!isSchemaName(schema)) throw new Stop("--schema 는 영문 소문자 · 숫자 · 밑줄만 씁니다.");
  if (schema !== DEFAULT_PG_SCHEMA && !schema.startsWith(`${DEFAULT_PG_SCHEMA}_`)) throw new Stop(`스키마 이름은 ${DEFAULT_PG_SCHEMA} 이거나 ${DEFAULT_PG_SCHEMA}_ 로 시작해야 합니다.`);

  const source = deps.sql ? async () => deps.sql! : pgSql;
  try {
    if (!deps.sql) needDb();
    const sql = await source();
    /** 이 도구가 만든 스키마인가(meta 테이블이 있는가) */
    const exists = async () => (await sql.query<{ has: boolean }>(`select to_regclass($1) is not null as has`, [`"${schema}".meta`]))[0].has;
    const needSchema = async () => { if (!(await exists())) throw new Stop(`${schema}: 그런 스키마가 없습니다(이름을 다시 봅니다). 한 일이 없습니다.`); };

    if (cmd === "init") {
      await M.initSchema(sql, schema);
      say(`${schema}: 테이블을 준비했습니다.`);
      if (flags.has("--cron")) { await sql.exec(purgeScheduleSql(schema)); say(`${schema}: 이력 정리 일정(${purgeJobName(schema)} — 매일 03:17 한국 시각)을 걸었습니다.`); }
      return;
    }
    if (cmd === "drop") {
      if (schema === DEFAULT_PG_SCHEMA) throw new Stop(`${DEFAULT_PG_SCHEMA} 는 이 명령으로 지우지 않습니다.`);
      await needSchema();
      if (await M.isLive(sql, schema)) throw new Stop(`${schema} 는 운영이 쓰고 있는 스키마입니다. 지우지 않습니다.`);
      // 이력 정리 일정(init --cron)은 스키마 밖(pg_cron)에 있다 — 먼저 지운다. 지우지 못하면 스키마를 남겨 둔다(없는 스키마를 매일 부르는 일정만 남지 않게 — 다시 돌릴 수 있다)
      const job = purgeJobName(schema);
      const hasCron = (await sql.query<{ has: boolean }>(`select to_regclass('cron.job') is not null as has`))[0].has;
      const jobs = !hasCron ? 0 : await sql.query<{ n: number }>(`select count(cron.unschedule(jobid))::int as n from cron.job where jobname = $1`, [job]).then((r) => r[0].n, () => -1);
      if (jobs < 0) throw new Stop(`${schema}: 이력 정리 일정(${job})을 확인하거나 지우지 못했습니다(pg_cron). 스키마는 지우지 않았습니다 — 권한을 확인하고 다시 돌립니다.`);
      await sql.exec(`drop schema "${schema}" cascade`);
      const left = (await sql.query<{ nspname: string }>(`select nspname from pg_namespace where nspname = $1 or nspname like $2 order by 1`, [DEFAULT_PG_SCHEMA, `${DEFAULT_PG_SCHEMA}\\_%`])).map((r) => r.nspname);
      if (left.includes(schema)) throw new Stop(`${schema}: 지우지 못했습니다(아직 남아 있습니다).`);
      say(`${schema}: 지웠습니다${jobs > 0 ? `(이력 정리 일정 ${jobs}개도 지움)` : ""}. 남아 있는 스키마: ${left.join(", ") || "(없음)"}`);
      return;
    }
    if (cmd === "live") {
      const on = pos[0] === "on"; if (!on && pos[0] !== "off") throw new Stop("사용법: live on|off --schema S");
      await needSchema();
      // onAt = 마지막으로 켠 때(꺼도 남는다) — copy-out 이 ‘그 뒤에도 Blob 에 쓰였는지’를 볼 때 쓴다
      const now = new Date().toISOString(), prev = await M.readMeta<{ on?: boolean; onAt?: string | null }>(sql, schema, "live");
      await M.writeMeta(sql, schema, "live", { on, at: now, onAt: on ? (prev?.on && prev.onAt ? prev.onAt : now) : prev?.onAt ?? null });
      say(`${schema}: ${on ? "운영이 쓰는 스키마로 표시했습니다(copy-in · drop 이 거절됩니다)." : "표시를 풀었습니다."}`);
      return;
    }
    if (cmd === "status") {
      await needSchema();
      const snap = await M.readPgSnapshot(sql, schema);
      say(`${schema}: ${fmt(M.countsOf(snap))}${(await M.isLive(sql, schema)) ? " · 운영이 쓰는 중" : " · 운영 표시 없음"}`);
      const loaded = await M.readMeta<{ at?: string; blobMaxAt?: string | null; blobSeen?: string[] | null }>(sql, schema, "loaded");
      if (loaded?.at) say(`  마지막 복사: ${loaded.at}${loaded.blobSeen ? ` (Blob 의 JSON ${loaded.blobSeen.length}개를 봄${loaded.blobMaxAt ? ` · 가장 늦은 것 ${loaded.blobMaxAt}` : ""})` : ""}`);
      const liveMeta = await M.readMeta<{ on?: boolean; onAt?: string | null }>(sql, schema, "live");
      if (liveMeta?.onAt) say(`  운영 표시를 켠 때: ${liveMeta.onAt}${liveMeta.on ? "" : " (지금은 꺼짐)"}`);
      const fp = await M.schemaFingerprint(sql, schema);
      say(`  정의 지문: ${fp.all} (같은 코드로 만든 스키마는 값이 같습니다 — ${Object.entries(fp.parts).map(([k, v]) => `${M.FINGERPRINT_PARTS[k]} ${v}`).join(" · ")})`);
      const [{ n }] = await sql.query<{ n: number }>(`select count(*)::int as n from "${schema}".docs_history`); say(`  이력 ${n}건`);
      const job = await sql.query<{ n: number }>(`select count(*)::int as n from cron.job where jobname = $1 and active`, [purgeJobName(schema)]).then((r) => r[0].n, () => -1);
      say(`  이력 정리 일정: ${job > 0 ? "있음" : job === 0 ? `없음${schema === DEFAULT_PG_SCHEMA ? " — 기간이 지난 이력이 지워지지 않습니다(init --cron 으로 겁니다)" : "(연습용 스키마에는 필요 없습니다)"}` : "확인하지 못함(pg_cron 을 읽지 못했습니다)"}`);
      for (const [name, c] of [...snap.collections].sort()) say(`  ${name.padEnd(28)} ${c.kind === "record" ? "건별" : "통째"} ${String(c.items.length).padStart(6)}`);
      for (const name of [...snap.singletons.keys()].sort()) say(`  ${name.padEnd(28)} 단일`);
      return;
    }
    if (cmd === "changed-since") {
      const since = new Date(pos[0]); if (Number.isNaN(since.getTime())) throw new Stop("사용법: changed-since 2026-12-29T03:00:00+09:00 --pg --schema S");
      await needSchema();
      const rows = await sql.query<{ name: string; n: number }>(
        `select collection as name, count(*)::int as n from "${schema}".docs where created_at > $1 or updated_at > $1 group by 1
         union all select '(단일) ' || name, 1 from "${schema}".singletons where updated_at > $1 order by 1`, [since.toISOString()]);
      say(rows.length ? `${since.toISOString()} 뒤에 ${schema} 에서 생기거나 바뀐 건:` : `${since.toISOString()} 뒤에 ${schema} 에서 생기거나 바뀐 건이 없습니다.`);
      for (const r of rows) say(`  ${r.name} ${r.n}건`);
      say("  (지운 건은 보이지 않습니다.)");
      return;
    }

    const files = deps.files ?? (needBlob(), await blobFiles());
    if (cmd === "copy-in") {
      // 운영이 쓰는 스키마에는 아무것도 하지 않는다 — 테이블 준비(함수 · 트리거를 이 코드의 것으로 다시 만든다)도 하기 전에 멈춘다
      if ((await exists()) && (await M.isLive(sql, schema))) throw new Stop(`${schema} 는 운영이 쓰고 있는 스키마입니다 — 덮어쓰지 않습니다. 한 일이 없습니다.`);
      const startedAt = new Date().toISOString();
      const snap = await M.readBlobSnapshot(files, prefix, shape);
      notes(snap);
      if (snap.problems.size) throw new Stop("앱이 읽는 모양과 어긋난 파일이 있어 넣지 않았습니다(위 ‘확인 필요’). Blob 의 그 파일들을 먼저 봅니다.");
      if (!snap.collections.size && !snap.singletons.size) throw new Stop(`Blob(${prefix}/)에서 읽은 것이 없습니다 — 접두어와 Blob 토큰을 확인합니다. 넣지 않았습니다.`);
      await M.initSchema(sql, schema);
      const n = await M.loadSnapshot(sql, schema, snap, { replace: flags.has("--replace"), force: flags.has("--force"), source: `blob:${prefix}`, startedAt });
      say(`${schema}: Blob 에서 ${fmt(n)}를 넣었습니다. (Blob 의 JSON ${snap.blobSeen?.length ?? 0}개를 봄${snap.blobMaxAt ? ` · 가장 늦은 것 ${snap.blobMaxAt}` : ""} — 그 뒤 Blob 에 쓰인 것은 \`late --schema ${schema}${prefixOpt}\` 로 봅니다.)`);
      return;
    }
    await needSchema();
    if (cmd === "late") {
      const { late, known, total } = await M.lateBlobJson(sql, schema, prefix, await files.list(`${prefix}/`));
      if (!known) say(`${schema} 는 Blob(${prefix}/)에서 복사한 기록이 없습니다 — 그곳의 JSON ${late.length}개${late.length ? ":" : "."}`);
      else say(late.length ? `복사가 본 것과 다른 JSON 이 Blob(${prefix}/)에 ${late.length}개 있습니다(JSON ${total}개 가운데) — 복사 뒤에 쓰인 것이라 Postgres 에 없을 수 있습니다:` : `Blob(${prefix}/)의 JSON ${total}개는 복사가 본 그대로입니다.`);
      for (const [k, n] of [...M.groupCounts(late, prefix)].sort()) say(`  ${k} ${n}개`);
      say("  (복사 뒤에 Blob 에서 지워진 파일은 보이지 않습니다 — 지운 건까지 보려면 verify 로 견줍니다.)");
      if (late.length) fail();
      return;
    }
    if (cmd === "verify") {
      const a = await M.readBlobSnapshot(files, prefix, shape), b = await M.readPgSnapshot(sql, schema);
      const d = M.diffSnapshots(a, b);
      say(M.formatDiff(d, "Blob", "Postgres")); notes(a);
      const ok = d.same && !a.problems.size;
      say(ok ? `\n같습니다 — ${fmt(M.countsOf(a))}.` : d.same ? "\n건은 같지만 앱이 읽는 모양과 어긋난 파일이 있습니다(위 ‘확인 필요’)." : "\n다른 곳이 있습니다(위 표).");
      if (!ok) fail();
      return;
    }
    if (cmd === "adapters") {
      // 앱이 실제로 쓰는 두 구현(Blob · Postgres)으로 같은 컬렉션을 읽어 견준다. 모양(통째 · 건별)은 코드가 읽는 방식으로 고른다
      const { BlobCollection, BlobRecordCollection, blobReadJson } = await import("../src/lib/store/blob-collection");
      const { PgCollection, pgReadDoc } = await import("../src/lib/store/pg-collection");
      type Item = { id: string };
      const blobSnap = await M.readBlobSnapshot(files, prefix, shape), pgSnap = await M.readPgSnapshot(sql, schema);
      notes(blobSnap);
      const byId = (x: Item, y: Item) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0), sorted = (a: Item[]) => JSON.stringify([...a].sort(byId));
      let bad = blobSnap.problems.size ? 1 : 0;
      for (const name of [...new Set([...blobSnap.collections.keys(), ...pgSnap.collections.keys()])].sort()) {
        const kind = shape.record.has(name) ? "record" : "file";
        const fromBlob: Item[] = await (kind === "record" ? new BlobRecordCollection<Item>(name) : new BlobCollection<Item>(name)).list();
        // 예전 통째 파일을 함께 읽는 이름은 앱(`cms/service.ts` 의 listItems)과 같게: 건별 ∪ 예전 파일에만 있는 건
        let expected = fromBlob, merged = 0;
        if (shape.legacyMerge.has(name)) {
          const have = new Set(fromBlob.map((x) => x.id)), legacy = ((await blobReadJson<Item[]>(name)) ?? []).filter((x) => !have.has(x.id));
          expected = [...fromBlob, ...legacy]; merged = legacy.length;
        }
        const fromPg = await new PgCollection<Item>(source, schema, name, kind).list();
        const exact = JSON.stringify(expected) === JSON.stringify(fromPg), sameSet = exact || sorted(expected) === sorted(fromPg);
        const ok = kind === "file" ? exact : sameSet; // 건별 컬렉션은 내용만 견준다(Blob 은 경로 순, Postgres 는 id 순 — 화면에 보이는 목록은 쓰는 쪽이 정렬한다)
        if (!ok) bad++;
        const note = exact ? "같음" : sameSet ? (kind === "record" ? "같음(목록 순서만 다름 — 건별은 순서를 견주지 않습니다)" : "내용은 같고 순서가 다름") : "다름";
        say(`  ${name.padEnd(28)} ${kind === "record" ? "건별" : "통째"} Blob ${String(expected.length).padStart(5)} · Postgres ${String(fromPg.length).padStart(5)}  ${note}${merged ? ` · 예전 파일에만 있던 ${merged}건 포함` : ""}`);
      }
      for (const name of [...new Set([...blobSnap.singletons.keys(), ...pgSnap.singletons.keys()])].sort()) {
        const same = JSON.stringify(await blobReadJson<unknown>(name)) === JSON.stringify(await pgReadDoc<unknown>(source, schema, name));
        if (!same) bad++;
        say(`  ${name.padEnd(28)} 단일 ${same ? "같음" : "다름"}`);
      }
      say(bad ? `\n다른 곳 ${bad}개.` : "\n두 구현이 같은 내용을 돌려줍니다.");
      if (bad) fail();
      return;
    }
    if (cmd === "purge-blob") {
      const confirm = values.get("--confirm-delete"), force = flags.has("--force");
      if (confirm !== undefined && !/^\d+$/.test(confirm)) throw new Stop("--confirm-delete 뒤에는 미리 보기가 찍은 파일 수를 숫자로 적습니다. 한 일이 없습니다.");
      const listing = await files.list(`${prefix}/`), snap = await M.readPgSnapshot(sql, schema);
      const { late, known } = await M.lateBlobJson(sql, schema, prefix, listing);
      const { targets, left } = M.planBlobPurge(listing, prefix, shape, late, new Set([...snap.collections.keys(), ...snap.singletons.keys()]));
      // 운영이 정말 이 스키마를 쓰고 있고 Blob 이 지난 사본일 때만 지운다. 하나라도 어긋나면 옵션으로도 넘기지 못한다
      const blocks: string[] = [];
      if (!(await M.isLive(sql, schema))) blocks.push(`${schema} 는 ‘운영이 쓰는 중’으로 표시돼 있지 않습니다 — 운영이 Blob 을 쓰고 있을 수 있습니다`);
      if (!known) blocks.push(`${schema} 는 Blob(${prefix}/)에서 복사한 기록이 없습니다`);
      if (await M.readMeta(sql, schema, `copied_out:${prefix}`)) blocks.push(`복사 뒤에 Blob(${prefix}/)으로 되돌린 기록(copy-out)이 있습니다 — 운영이 다시 Blob 을 쓰고 있을 수 있습니다`);
      if (!M.countsOf(snap).docs) blocks.push(`${schema} 가 비어 있습니다`);
      else if (known && (await M.writesSinceLoad(sql, schema)) <= 0) blocks.push(`복사 뒤에 ${schema} 에 쓰인 것이 하나도 없습니다 — 운영이 정말 이 스키마를 쓰는지 알 수 없습니다`);
      const lateNote = `복사 뒤에 Blob 에 쓰인 JSON 이 ${late.length}개 있습니다(${M.formatCounts(M.groupCounts(late, prefix))}) — Blob 을 쓰는 배포나 스크립트가 남아 있을 수 있습니다. 어디서 썼는지 먼저 봅니다(--force 는 그 파일을 남기고 나머지를 지웁니다)`;
      const showLeft = () => { for (const [k, n] of [...left].sort()) say(`  남김: ${k} ${n}개`); };
      const lateBlocks = known && late.length > 0 && !force;

      if (confirm === undefined) {
        say(`[미리 보기 — 지운 것이 없습니다] Blob(${prefix}/)에서 지울 옛 JSON 사본 ${targets.length}개${targets.length ? ":" : ""}`);
        for (const [k, n] of [...M.groupCounts(targets, prefix)].sort()) say(`  지움: ${k} ${n}개`);
        showLeft();
        for (const b of blocks) say(`  지금은 지울 수 없습니다: ${b}.`);
        if (lateBlocks) say(`  지금은 지울 수 없습니다: ${lateNote}.`);
        if (targets.length && !blocks.length && !lateBlocks) say(`  지우면 되살릴 수 없습니다. README 의 ‘옛 사본 지우기’를 확인한 뒤 지우려면: purge-blob --schema ${schema}${prefixOpt}${force ? " --force" : ""} --confirm-delete ${targets.length}`);
        return;
      }
      if (blocks.length) throw new Stop(`${blocks.join(".\n")}.\n지운 것이 없습니다.`);
      if (lateBlocks) throw new Stop(`${lateNote}. 지운 것이 없습니다.`);
      if (Number(confirm) !== targets.length) throw new Stop(`지울 파일은 지금 ${targets.length}개인데 --confirm-delete 에는 ${Number(confirm)} 이 적혀 있습니다. 지운 것이 없습니다 — 미리 보기를 다시 봅니다.`);
      if (!targets.length) { say("지울 것이 없습니다."); showLeft(); return; }
      const r = await M.purgeBlobFiles(files, targets), by = (l: { pathname: string }[]) => M.formatCounts(M.groupCounts(l, prefix));
      say(`Blob(${prefix}/)에서 옛 JSON 사본 ${r.removed.length}개를 지웠습니다${r.removed.length ? ` (${by(r.removed)})` : ""}.`);
      showLeft();
      if (r.changed.length) say(`  주의: 지우기 직전에 다시 쓰인 파일이 있어 남겼습니다(${by(r.changed)}) — Blob 을 쓰는 배포나 스크립트가 남아 있습니다.`);
      if (r.failed.length) say(`  주의: 지우지 못한 파일이 있습니다(${by(r.failed)}) — 미리 보기부터 다시 돌리면 남은 것만 지웁니다.`);
      if (r.changed.length || r.failed.length) fail();
      return;
    }
    if (cmd === "copy-out") {
      // 되돌리기 전용: 운영이 이 스키마를 쓰던 것을 Blob 으로 돌릴 때만. 운영이 아직 Blob 에 쓰고 있으면 Blob 의 새 자료를 덮는다
      const notLive = (await M.readMeta<{ on?: boolean }>(sql, schema, "live"))?.on !== true;
      const notLiveNote = `${schema} 는 ‘운영이 쓰는 중’으로 표시돼 있지 않습니다. copy-out 은 운영이 Postgres 를 쓰던 것을 Blob 으로 되돌릴 때만 씁니다 — 운영이 Blob 을 쓰고 있다면 복사 뒤에 Blob 에 쌓인 자료가 덮입니다`;
      if (notLive && !flags.has("--not-live")) throw new Stop(`${notLiveNote}. 한 일이 없습니다(그래도 하려면 --not-live).`);
      // 복사가 본 것과 다른 JSON(= Postgres 에 없을 수 있는 것)을 같은 목록 하나로 가려내고, 지울 파일도 그 목록에서만 고른다 — 살핀 뒤에 생긴 파일은 지우지 않는다
      const listing = await files.list(`${prefix}/`);
      const { late, known } = await M.lateBlobJson(sql, schema, prefix, listing);
      const dryRun = !flags.has("--yes"), force = flags.has("--force");
      const lateBy = M.formatCounts(M.groupCounts(late, prefix));
      const lateNote = !late.length ? "" : known
        ? `복사가 본 것과 다른 JSON 이 Blob(${prefix}/)에 ${late.length}개 있습니다(${lateBy}) — 복사 뒤에 쓰인 것이라 그 내용은 Postgres 에 없을 수 있고, 앱이 아직 Blob 에 쓰고 있을 수도 있습니다`
        : `${schema} 는 Blob(${prefix}/)에서 복사한 기록이 없는데 그곳에 JSON 이 ${late.length}개 있습니다(${lateBy})`;
      const forceNote = "--force 는 그 가운데 Postgres 에도 있는 파일을 Postgres 의 내용으로 덮고(Blob 쪽 내용은 사라집니다), Blob 에만 있는 건별 파일은 지우지 않고 남깁니다";
      if (late.length && !dryRun && !force) throw new Stop(`${lateNote}. 한 일이 없습니다(\`late --schema ${schema}${prefixOpt}\` 로 다시 볼 수 있습니다. ${forceNote}).`);
      // ‘읽기 시작’은 서버 시계로(여유를 둔다) — 되돌린 뒤 changed-since --pg 가 견주는 created_at · updated_at 이 서버 시계다
      const startedAt = await M.dbTime(sql, MARGIN_S);
      const snap = await M.readPgSnapshot(sql, schema);
      if (!M.countsOf(snap).docs && !snap.singletons.size) throw new Stop(`${schema} 가 비어 있습니다. Blob 을 비우지 않도록 멈춥니다.`);
      const r = await M.writeSnapshotToBlob(files, prefix, snap, { legacyMerge: shape.legacyMerge, dryRun, existing: listing.map((f) => f.pathname), keep: new Set(late.map((f) => f.pathname)), existingAt: new Map(listing.map((f) => [f.pathname, f.uploadedAt])) });
      const own = r.files, over = late.filter((f) => own.has(f.pathname)).length;
      const lateDone = (will: boolean) => !late.length ? "" : ` 복사가 본 것과 다른 JSON ${late.length}개 가운데 ${over}개는 Postgres 의 내용으로 ${will ? "덮고" : "덮었고"} ${late.length - over}개는 그대로 ${will ? "둡니다" : "두었습니다"}.`;
      if (dryRun) {
        say(`${schema} → Blob(${prefix}/): ${fmt(M.countsOf(snap))} · 파일 ${r.written}개를 쓰고 ${r.removed}개를 지우게 됩니다. 아직 한 일이 없습니다 — 하려면 --yes 를 붙입니다.`);
        if (notLive) say(`  주의: ${notLiveNote}.`);
        if (late.length) say(`  주의: ${lateNote}. ${force ? `--force 가 있어 --yes 는 멈추지 않습니다 —${lateDone(true)}` : `--yes 는 여기서 멈춥니다(${forceNote})`}`);
        return;
      }
      // 이번에 쓴 파일의 표식을 적어 둔다(다음 copy-out 이 이 파일들을 ‘복사가 본 것과 다른 것’으로 세지 않게). 남겨 둔 파일은 적지 않는다 — 다음에도 다시 알린다.
      // 목록을 다시 읽은 뒤 그 파일을 읽어 방금 쓴 내용 그대로인 것만 적는다 — 이 명령이 쓴 **뒤에** 같은 경로에 끼어든 다른 쓰기를 ‘본 것’으로 적지 않게.
      // (처음 살핀 뒤 ~ 이 명령이 그 파일을 쓰기 전에 끼어든 쓰기는 덮이고 흔적이 남지 않는다 — 가려낼 수 없다. 그래서 되돌리기는 저장이 없는 시간에 한다.)
      const after = M.dataJson(await files.list(`${prefix}/`), prefix).filter((f) => own.has(f.pathname)), listed = new Set(after.map((f) => f.pathname));
      const mine: typeof after = [], changed: { pathname: string }[] = [], unread: { pathname: string }[] = [];
      const gone: { pathname: string }[] = [...own.keys()].filter((k) => !listed.has(k)).map((pathname) => ({ pathname }));
      // 다시 읽기는 한 번 더 해 본다(Blob 의 읽기에는 다시 시도가 없다). 그래도 못 읽으면 쓰기를 물리지 않고 ‘확인하지 못함’으로 남긴다
      const reread = (k: string) => files.read(k).catch(() => files.read(k)).then((t) => ({ t }), () => undefined);
      for (let i = 0; i < after.length; i += 16) await Promise.all(after.slice(i, i + 16).map(async (f) => {
        const got = await reread(f.pathname);
        if (!got) unread.push(f); else if (got.t === null) gone.push(f); else if (got.t === own.get(f.pathname)) mine.push(f); else changed.push(f);
      }));
      await M.writeMeta(sql, schema, `copied_out:${prefix}`, { at: new Date().toISOString(), startedAt, prefix, blobSeen: M.blobMarks(mine), ...M.countsOf(snap) });
      say(`${schema} → Blob(${prefix}/): ${fmt(M.countsOf(snap))} · 파일 ${r.written}개 씀 · ${r.removed}개 지움.${lateDone(false)}${notLive ? " (‘운영이 쓰는 중’ 표시가 없는 스키마였습니다.)" : ""} (읽기 시작 ${startedAt} · 서버 시계 — 배포를 바꾼 뒤 \`changed-since ${startedAt} --pg --schema ${schema}\` 로 그 사이 Postgres 에 쓰인 것이 없는지 봅니다.)`);
      const by = (list: { pathname: string }[]) => M.formatCounts(M.groupCounts(list, prefix));
      if (changed.length) say(`  주의: 쓴 뒤에 Blob 에서 달라진 파일이 있습니다(${by(changed)}) — 다른 쓰기가 끼어든 것입니다. ‘본 것’으로 적지 않았으니 \`late --schema ${schema}${prefixOpt}\` 에 나옵니다.`);
      if (gone.length) say(`  주의: 방금 쓴 파일 가운데 없어진 것이 있습니다(${by(gone)}) — \`late\` 에는 나오지 않습니다(없는 파일은 보이지 않습니다). \`verify --schema ${schema}${prefixOpt}\` 로 봅니다(빈 통째 파일 · 비워 둔 예전 파일은 없어도 앱에는 빈 것과 같아 verify 에도 나오지 않습니다 — copy-out 을 다시 돌리면 다시 씁니다).`);
      if (unread.length) say(`  주의: 쓴 뒤 다시 읽지 못한 파일이 있습니다(${by(unread)}) — 쓰기는 끝났지만 확인하지 못해 ‘본 것’으로 적지 않았습니다(\`late\` 에 나옵니다). \`verify --schema ${schema}${prefixOpt}\` 가 같다고 하면 쓴 그대로입니다.`);
      const resaved = r.resaved.map((pathname) => ({ pathname }));
      if (resaved.length) say(`  주의: 지우려던 파일 가운데 그 사이에 다시 저장된 것이 있어 지우지 않았습니다(${by(resaved)}) — Postgres 에는 없는 건입니다. \`late --schema ${schema}${prefixOpt}\` 에 나옵니다.`);
      if (changed.length || gone.length || unread.length || resaved.length) fail();
      return;
    }
  } finally {
    if (!deps.sql) await pgEnd();
  }
}
/** 오류 문구에 접속 주소가 섞여 나가지 않게 가린다 */
const scrub = (s: string) => s.replace(/postgres(ql)?:\/\/\S+/gi, "postgresql://(가림)");
/** 이 파일을 직접 돌렸는가(시험이 불러 쓸 때는 아니다). 경로에 심볼릭 링크가 끼어도 같게 본다 — 다르게 보면 아무 일도 하지 않고 0 으로 끝난다 */
const isEntry = (() => { try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isEntry) {
  main().then((code) => { if (code) process.exitCode = code; }).catch((e) => {
    if (e instanceof Stop) console.error(e.message);
    else console.error(`실패: ${scrub(String((e as Error)?.message ?? e))}${(e as { code?: string })?.code ? ` (${(e as { code?: string }).code})` : ""}`);
    process.exit(1);
  });
}
