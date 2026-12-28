import type { Sql } from "./pg-collection";

/**
 * Postgres(Supabase) 연결. `STORE_DRIVER=postgres` 일 때만 불린다(그 전에는 `pg` 를 읽어 들이지도 않는다).
 *
 * - 접속 주소는 `STORE_DATABASE_URL`(없으면 Supabase–Vercel 연동이 넣는 `POSTGRES_URL`). 비밀번호가 들어 있으므로 **어디에도 찍지 않는다**.
 * - Supabase 는 서버리스에서 공유 풀러의 transaction 모드(포트 6543)를 쓰라고 한다. 그 모드는 이름 붙인 prepared statement 와
 *   파이프라이닝을 받지 않는다 — node-postgres(`pg`)는 둘 다 기본으로 쓰지 않는다(쿼리에 `name` 을 주지 않는다).
 * - 인스턴스 하나가 여러 요청을 함께 받으므로(Fluid) 풀을 모듈에 하나만 두고, `attachDatabasePool` 로 인스턴스가 멈추기 전에 놀고 있는 연결을 닫게 한다.
 * - TLS: 기본은 암호화만 한다(libpq 의 `sslmode=require` 와 같다 — Supabase 풀러의 인증서는 공인 CA 가 아니다).
 *   `STORE_PG_CA`(PEM 본문)를 넣으면 그 CA 로 서버까지 확인한다.
 */
const g = globalThis as unknown as { __aiglPg?: Promise<Sql> };
export function pgSql(): Promise<Sql> {
  return (g.__aiglPg ??= connect().catch((e) => { g.__aiglPg = undefined; throw e; }));
}
/** 스크립트가 끝낼 때 부른다(서버는 부르지 않는다) */
export async function pgEnd() {
  const p = g.__aiglPg;
  g.__aiglPg = undefined;
  if (p) await p.then((s) => (s as Sql & { end?: () => Promise<void> }).end?.(), () => undefined);
}

const SSL_PARAMS = ["sslmode", "sslcert", "sslkey", "sslrootcert", "sslnegotiation", "uselibpqcompat", "pgbouncer", "supa"];
const intEnv = (k: string, d: number, min: number, max: number) => { const n = Number(process.env[k]); return Number.isInteger(n) && n >= min && n <= max ? n : d; };

async function connect(): Promise<Sql> {
  const raw = process.env.STORE_DATABASE_URL || process.env.POSTGRES_URL;
  if (!raw) throw new Error("[store] STORE_DRIVER=postgres 인데 접속 주소(STORE_DATABASE_URL)가 없습니다");
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("[store] STORE_DATABASE_URL 의 형식이 올바르지 않습니다(postgresql://…)"); }
  if (!/^postgres(ql)?:$/.test(url.protocol)) throw new Error("[store] STORE_DATABASE_URL 은 postgresql:// 로 시작해야 합니다");
  for (const k of SSL_PARAMS) url.searchParams.delete(k); // TLS 는 아래 ssl 옵션 하나로만 정한다(드라이버 버전마다 sslmode 해석이 달라서)
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const ca = process.env.STORE_PG_CA?.trim();
  const ssl = local ? false : ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false };

  const mod = await import("pg");
  const Pool = (mod as unknown as { Pool?: typeof import("pg").Pool }).Pool ?? mod.default.Pool;
  const pool = new Pool({
    connectionString: url.toString(),
    ssl,
    max: intEnv("STORE_PG_POOL_MAX", 4, 1, 20),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    query_timeout: 30_000,
    allowExitOnIdle: true,
    application_name: "ai-gl",
  });
  // 놀고 있던 연결이 끊기면 풀이 'error' 를 낸다 — 듣는 쪽이 없으면 프로세스가 죽는다. 주소 · 비밀번호가 섞이지 않게 종류만 남긴다
  pool.on("error", (e) => console.error(`[store] postgres 연결 오류: ${(e as { code?: string }).code ?? e.name}`));
  if (process.env.VERCEL) {
    try { (await import("@vercel/functions")).attachDatabasePool(pool); } catch { /* 없어도 동작한다 — 놀고 있는 연결은 idleTimeout 으로 닫힌다 */ }
  }

  const sql: Sql & { end: () => Promise<void> } = {
    query: async <R,>(text: string, params?: unknown[]) => (await pool.query(text, params as unknown[])).rows as R[],
    exec: async (text) => { await pool.query(text); },
    tx: async (fn) => {
      const c = await pool.connect();
      // 빌린 연결이 묶음 도중에 끊기면 연결이 'error' 를 낸다 — 듣는 쪽이 없으면 처리되지 않은 예외가 된다(오류 자체는 진행 중이던 쿼리의 거절로 전달된다)
      const quiet = () => undefined;
      c.on("error", quiet);
      let broken = false;
      try {
        await c.query("begin");
        const out = await fn(async <R,>(text: string, params?: unknown[]) => (await c.query(text, params as unknown[])).rows as R[]);
        await c.query("commit");
        return out;
      } catch (e) {
        // 되돌리기가 실패한 연결은 묶음이 열린 채일 수 있다 — 풀에 돌려놓지 않고 버린다(다음 저장이 그 묶음 안에서 '성공'한 뒤 사라지지 않게)
        await c.query("rollback").catch(() => { broken = true; });
        throw e;
      } finally {
        c.removeListener("error", quiet);
        c.release(broken ? true : undefined);
      }
    },
    end: () => pool.end(),
  };
  return sql;
}
