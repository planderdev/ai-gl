// 고객 사이트 기본 사진(예시 사진)을 원본 jpg 에서 webp 두 벌로 만든다: 큰 파일 `stock-<이름>.webp` 와 카드용 `stock-<이름>-s.webp`(폭 900).
// 쓰는 법: node scripts/stock-photos.mjs <원본 폴더> — 원본은 `<이름>.jpg`(이름은 src/lib/sgl/config.ts 의 PHOTO 키). 원본은 저장소에 넣지 않는다.
// 원본은 `https://images.unsplash.com/photo-<id>?fm=jpg&q=95&w=3200&fit=max` 로 받은 것이다(id 는 public/sgl-licenses/stock-photos.txt).
// 비율은 바꾸지 않는다(폭만 줄인다). 히어로에 쓰는 사진은 폭 2400, 나머지는 2000(상세 사진 띠의 폭). 색 프로파일은 원본 것을 그대로 싣는다.
// sharp 는 next 가 함께 설치한 것을 쓴다(package.json 에 따로 적지 않았다 — 버전이 바뀌면 같은 원본에서 다른 바이트가 나올 수 있다).
import sharp from "sharp";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
const HERO = new Set(["golfMist", "ryokan", "pagodaDusk"]);
const KNOWN = new Set([...HERO, "golfLinks", "golfAerial", "golfBunker", "golfCourseMap", "golfBall", "golfSwing", "golfFriends", "roomClassic", "roomModern"]);
const kebab = (s) => s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
const src = process.argv[2];
if (!src) { console.error("원본 폴더를 적어 주세요"); process.exit(1); }
const out = path.join(import.meta.dirname, "..", "public", "sgl-photos");
for (const f of readdirSync(src).filter((f) => f.endsWith(".jpg")).sort()) {
  const key = f.replace(/\.jpg$/, "");
  if (!KNOWN.has(key)) { console.warn("건너뜀(모르는 이름):", f); continue; }
  const base = path.join(out, `stock-${kebab(key)}`);
  const big = HERO.has(key) ? 2400 : 2000;
  await sharp(path.join(src, f)).resize({ width: big, withoutEnlargement: true }).keepIccProfile().webp({ quality: 80, effort: 6 }).toFile(`${base}.webp`);
  await sharp(path.join(src, f)).resize({ width: 900, withoutEnlargement: true }).keepIccProfile().webp({ quality: 80, effort: 6 }).toFile(`${base}-s.webp`);
  console.log(key, big, Math.round(statSync(`${base}.webp`).size / 1024) + "KB", Math.round(statSync(`${base}-s.webp`).size / 1024) + "KB");
}
