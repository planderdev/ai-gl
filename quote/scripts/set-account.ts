/**
 * 관리자 화면 계정을 운영(Vercel 환경 변수)에 하나씩 만들고 · 고치고 · 지운다. 계정 하나가 변수 한 쌍이다:
 *   LOGIN_ACCOUNT_<꼬리> = "아이디:해시"   (Secret — 개별 비밀번호)
 *   LOGIN_NAME_<꼬리>    = "아이디=표시 이름" (Config — 화면 · 이력에 보이는 이름)
 * 꼬리는 아이디에서 정해지므로 같은 아이디로 다시 돌리면 같은 변수를 덮어쓴다(비밀번호 · 이름 바꾸기).
 *
 *   npm run -s set-account -- "아이디=표시 이름" ["아이디=표시 이름" …]   # 만들기 · 고치기(비밀번호는 물어본다)
 *   npm run -s set-account -- --rm 아이디 [아이디 …]                      # 지우기
 *   npm run -s set-account -- --show 아이디 [아이디 …]                    # 그 아이디의 변수 이름만 보기(바꾸지 않는다)
 *
 * 비밀번호는 화면에 보이지 않게 두 번 받고, 해시만 Vercel 로 보낸다(평문 · 해시를 화면에 찍지 않는다).
 * 비밀번호 칸에서 Enter 만 누르면 비밀번호는 그대로 두고 이름만 적는다(이미 있는 계정의 이름 바꾸기 · 공용 비밀번호를 쓰는 계정).
 * 환경 변수는 새 배포부터 적용된다 — 끝나면 재배포한다.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword, normId } from "../src/lib/auth/session";

const ENVIRONMENT = "production", PW_MIN = 8, ID_MAX = 40, NAME_MAX = 40;
const here = path.dirname(fileURLToPath(import.meta.url));
const say = (s: string) => process.stderr.write(`${s}\n`);
class Stop extends Error {}

/** 아이디 → 변수 이름의 꼬리. 영문 아이디는 알아볼 수 있게 글자를 살리고, 겹치지 않게 아이디의 해시 앞 6자를 붙인다 */
export function tailOf(id: string) {
  const hex = createHash("sha256").update(id).digest("hex").slice(0, 6).toUpperCase();
  const ascii = id.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);
  return ascii ? `${ascii}_${hex}` : hex;
}
function parsePair(arg: string) {
  const i = arg.indexOf("=");
  const id = normId(i < 0 ? arg : arg.slice(0, i)), name = i < 0 ? "" : arg.slice(i + 1).replace(/\s+/g, " ").trim();
  if (!id || /[:,=\s]/.test(id)) throw new Stop(`아이디에는 공백 · 콜론 · 콤마 · 등호를 쓸 수 없습니다: "${arg}"`);
  if ([...id].length > ID_MAX) throw new Stop(`아이디는 ${ID_MAX}자까지입니다: "${id}"`);
  if (name.includes(",")) throw new Stop(`표시 이름에는 콤마를 쓸 수 없습니다: "${name}"`);
  if ([...name].length > NAME_MAX) throw new Stop(`표시 이름은 ${NAME_MAX}자까지입니다: "${name}"`);
  return { id, name, tail: tailOf(id) };
}

/** Vercel 프로젝트 연결(.vercel/project.json)을 찾는다: 이 폴더에서 위로, 없으면(워크트리) 저장소 본 폴더에서 */
function vercelLink(): { orgId: string; projectId: string; projectName?: string } {
  const tried: string[] = [];
  const read = (dir: string) => { const f = path.join(dir, ".vercel", "project.json"); tried.push(f); return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null; };
  for (let dir = here; ; dir = path.dirname(dir)) { const j = read(dir); if (j) return j; if (dir === path.dirname(dir)) break; }
  try {
    const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: here, encoding: "utf8" }).trim();
    const j = read(path.dirname(common)); if (j) return j;
  } catch { /* git 저장소가 아니면 넘어간다 */ }
  throw new Stop(`Vercel 프로젝트 연결을 찾지 못했습니다(.vercel/project.json). 저장소 루트에서 \`vercel link\` 를 먼저 합니다.`);
}
function vercel(args: string[], link: { orgId: string; projectId: string }, input?: string) {
  const r = spawnSync(process.env.VERCEL_BIN || "vercel", args, { input, encoding: "utf8", env: { ...process.env, VERCEL_ORG_ID: link.orgId, VERCEL_PROJECT_ID: link.projectId } });
  if (r.error) throw new Stop(`vercel 명령을 실행하지 못했습니다: ${r.error.message}`);
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
}
const lastLine = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean).pop() ?? "";

/** 한 줄 입력. 터미널이면 글자를 화면에 찍지 않고(hidden) 받고, 파이프면 줄 단위로 읽는다 */
let piped: string[] | null = null;
async function ask(question: string, hidden: boolean): Promise<string> {
  const { stdin } = process;
  if (!stdin.isTTY) {
    if (!piped) { let all = ""; for await (const c of stdin) all += c; piped = all.split(/\r?\n/); }
    return piped.shift() ?? "";
  }
  process.stderr.write(question);
  return new Promise((resolve) => {
    let buf = "";
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding("utf8");
    const done = (v: string) => { stdin.off("data", onData); stdin.setRawMode(false); stdin.pause(); process.stderr.write("\n"); resolve(v); };
    const onData = (chunk: string) => {
      if (chunk.startsWith("\u001b")) return; // 방향키 등은 버린다
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") return done(buf);
        if (ch === "\u0003") { stdin.setRawMode(false); process.stderr.write("\n"); process.exit(130); }
        if (ch === "\u007f" || ch === "\b") { buf = [...buf].slice(0, -1).join(""); if (!hidden) process.stderr.write("\b \b"); continue; }
        if (ch < " ") continue;
        buf += ch; if (!hidden) process.stderr.write(ch);
      }
    };
    stdin.on("data", onData);
  });
}
/** 비밀번호를 두 번 받아 같으면 돌려준다. 빈 값이면 null(비밀번호는 그대로 둔다) */
async function askPassword(label: string): Promise<string | null> {
  for (let n = 0; n < 3; n++) {
    const a = await ask(`  ${label} 비밀번호(${PW_MIN}자 이상 · 그대로 두려면 Enter): `, true);
    if (!a) return null;
    if ([...a].length < PW_MIN) { say(`  ${PW_MIN}자 이상으로 적어 주세요.`); continue; }
    if ((await ask("  한 번 더: ", true)) === a) return a;
    say("  두 번 적은 값이 다릅니다. 다시 적어 주세요.");
  }
  throw new Stop("비밀번호를 받지 못해 멈춥니다(이 계정부터는 바뀌지 않았습니다).");
}

async function main() {
  const args = process.argv.slice(2);
  const mode = args[0] === "--rm" ? "rm" : args[0] === "--show" ? "show" : "set";
  const pairs = (mode === "set" ? args : args.slice(1)).map(parsePair);
  if (!pairs.length) throw new Stop('사용법: npm run -s set-account -- "아이디=표시 이름" …   (지우기: --rm 아이디 …, 변수 이름 보기: --show 아이디 …)');
  if (new Set(pairs.map((p) => p.id)).size !== pairs.length) throw new Stop("같은 아이디를 두 번 적었습니다.");

  if (mode === "show") { for (const p of pairs) say(`${p.id}: LOGIN_ACCOUNT_${p.tail} · LOGIN_NAME_${p.tail}`); return; }

  const link = vercelLink();
  const who = vercel(["whoami"], link);
  if (!who.ok) throw new Stop(`Vercel 에 로그인돼 있지 않습니다. \`vercel login\` 을 먼저 합니다.\n${lastLine(who.out)}`);
  say(`Vercel 프로젝트 ${link.projectName ?? link.projectId} · ${ENVIRONMENT} 환경 변수를 바꿉니다(적용은 재배포 뒤).`);

  let changed = 0;
  if (mode === "rm") {
    for (const p of pairs) {
      const done = [`LOGIN_ACCOUNT_${p.tail}`, `LOGIN_NAME_${p.tail}`].filter((v) => vercel(["env", "rm", v, "--environment", ENVIRONMENT, "--confirm-name", v], link).ok);
      say(done.length ? `${p.id}: 지움 (${done.join(" · ")})` : `${p.id}: 이 방식으로 만든 변수가 없습니다(LOGIN_ACCOUNTS · LOGIN_ALLOWED_IDS 에 적힌 계정은 그 값에서 뺍니다).`);
      changed += done.length;
    }
  } else {
    for (const p of pairs) {
      say(`${p.id}${p.name ? ` (${p.name})` : ""}`);
      const pw = await askPassword(p.id);
      const jobs: [string, string, string][] = [];
      if (pw) jobs.push([`LOGIN_ACCOUNT_${p.tail}`, `${p.id}:${await hashPassword(pw)}`, "--sensitive"]);
      if (p.name) jobs.push([`LOGIN_NAME_${p.tail}`, `${p.id}=${p.name}`, "--no-sensitive"]);
      if (!jobs.length) { say("  바꿀 것이 없습니다(비밀번호도 이름도 없음)."); continue; }
      for (const [variable, value, kind] of jobs) {
        const add = (k: string) => vercel(["env", "add", variable, "--environment", ENVIRONMENT, k, "--force", "--yes"], link, value);
        let r = add(kind);
        if (!r.ok && kind === "--no-sensitive") r = add("--sensitive"); // 팀 정책이 읽을 수 있는 값을 막으면 Secret 으로 넣는다(동작은 같다)
        if (!r.ok) throw new Stop(`  ${variable} 저장 실패 — 여기서 멈춥니다.\n  ${lastLine(r.out)}`);
        say(`  ${variable} 저장`); changed++;
      }
      if (!pw) say("  비밀번호는 그대로 두었습니다.");
    }
  }
  say(changed ? `끝. 변수 ${changed}개를 바꿨습니다 — 재배포해야 적용됩니다.` : "바뀐 것이 없습니다.");
}
main().catch((e) => { console.error(e instanceof Stop ? e.message : e); process.exit(1); });
