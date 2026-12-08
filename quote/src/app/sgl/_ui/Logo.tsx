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
