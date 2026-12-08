/**
 * 공유 미리보기(OG 이미지 · og:url)와 canonical 에 쓰는 사이트 주소. 환경 변수 `SITE_URL` 을 따르고, 없거나 잘못된 값이면 `ai-gl.vercel.app`.
 * Vercel 이 주는 `VERCEL_PROJECT_PRODUCTION_URL` 은 쓰지 않는다 — 프로젝트에 도메인을 추가하는 순간(DNS 를 바꾸기 전에도) 그 도메인으로 바뀌어,
 * 아직 열리지 않는 주소가 미리보기 이미지 · canonical 에 실린다(2026-12-08 `ai-gl.ai` 를 추가했을 때 VIP 랜딩에서 그랬다).
 * 도메인을 옮길 때는 새 도메인이 실제로 열리는 것을 확인한 뒤 `SITE_URL` 을 바꾸고 재배포한다.
 */
export function siteBase(): URL {
  const raw = process.env.SITE_URL?.trim();
  if (raw) {
    try { return new URL(new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin); } catch { /* 잘못된 값이면 아래 기본 주소 */ }
  }
  return new URL("https://ai-gl.vercel.app");
}
