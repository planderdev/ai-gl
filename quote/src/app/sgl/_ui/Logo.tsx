/**
 * 홈 화면 추가 · 즐겨찾기용 아이콘(남색 바탕 + 흰 로고, `public/sgl-brand/apple-icon.png`). 고객 화면의 `generateMetadata` 가 `icons` 로 싣는다.
 * 브라우저 탭 아이콘은 `src/app/favicon.ico`(같은 그림, 사이트 전체 공용)다. 루트 layout 의 metadata 에 `icons` 를 적지 않는다 — 적으면 VIP 랜딩이 자기 아이콘(`sgl-vip/icon.svg`)을 잃는다(Next 는 metadata 에 icons 가 있으면 폴더의 아이콘 파일을 쓰지 않는다).
 */
export const TOUCH_ICONS = { apple: [{ url: "/sgl-brand/apple-icon.png", sizes: "180x180", type: "image/png" }] };

/**
 * SGL 로고(이미지 두 장 — `public/sgl-brand/`). 밝은 바탕에는 남색, 사진 위 머리줄과 남색 푸터에는 흰색이 보인다.
 * 어느 장을 보일지는 놓인 자리에 따라 CSS 가 고른다(`sgl.css` 의 `.sgl-logo`) — 머리줄이 사진 위에서 단색으로 바뀔 때 두 장이 겹쳐 넘어간다.
 * 감싸는 요소에 `className="sgl-logo"` 를 준다(링크 · span 어느 쪽이든). 이름은 남색 장의 alt 로 읽힌다(가려져 있어도 읽기 프로그램에는 남는다).
 */
export function LogoMark({ brand }: { brand: string }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- 13KB 짜리 로고라 이미지 최적화를 거치지 않는다 */}
      <img className="sgl-logo__navy" src="/sgl-brand/logo-navy.png" alt={brand} width={384} height={200} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="sgl-logo__white" src="/sgl-brand/logo-white.png" alt="" aria-hidden="true" width={384} height={200} />
    </>
  );
}
