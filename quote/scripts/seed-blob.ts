/**
 * 로컬 .data/*.json 을 Vercel Blob 으로 올린다.
 *   BLOB_READ_WRITE_TOKEN=... npx tsx scripts/seed-blob.ts [--force] [--only a,b] [--skip a,b]
 * 크롤링 산출물(fares, vehicle-fares, fare-requests)은 운영이 더 최신인 경우가 많아 기본 제외한다. 올리려면 --only 또는 --include-crawled.
 * 사전신청(cms-vip-applications)은 운영에서 건별로 저장되는 개인정보라 로컬 테스트 값을 올리지 않도록 항상 제외한다.
 * 이 명령은 언제나 Blob 에 쓴다. 운영이 Postgres 로 옮겨 간 뒤(`STORE_DRIVER=postgres`)에는 Blob 이 운영 자료가 아니므로 쓰지 않는다
 * (그 뒤의 Blob ↔ Postgres 복사는 `scripts/store-pg.ts`).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { blobReadJson, blobWriteJson } from "../src/lib/store/blob-collection";

async function main() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error("BLOB_READ_WRITE_TOKEN 이 필요합니다");
  if ((process.env.STORE_DRIVER ?? "").trim().toLowerCase() === "postgres") throw new Error("STORE_DRIVER=postgres 입니다 — 이 명령은 Blob 에만 씁니다. 운영 자료는 Postgres 에 있습니다(scripts/store-pg.ts 를 봅니다).");
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const listOpt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1].split(",").map((x) => x.trim()).filter(Boolean) : null; };
  const only = listOpt("--only");
  const CRAWLED = ["fares", "vehicle-fares", "fare-requests"];
  const skip = new Set([...(listOpt("--skip") ?? []), ...(args.includes("--include-crawled") || only ? [] : CRAWLED)]);
  const dir = path.join(process.cwd(), ".data");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const name = f.replace(/\.json$/, "");
    if (name === "cms-vip-applications") continue;
    if ((only && !only.includes(name)) || skip.has(name)) { console.log(`skip ${name} (${only ? "--only 대상 아님" : "크롤링 산출물 — --include-crawled 또는 --only 로 명시"})`); continue; }
    const existing = await blobReadJson<unknown>(name); // 읽지 못하면 멈춘다(없는 것으로 보고 덮어쓰지 않는다)
    if (existing && !force) { console.log(`skip ${name} (이미 존재, --force 로 덮어쓰기)`); continue; }
    const data = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
    await blobWriteJson(name, data);
    console.log(`uploaded ${name} (${Array.isArray(data) ? data.length + " items" : "doc"})`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
