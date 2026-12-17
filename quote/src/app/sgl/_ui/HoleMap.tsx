/** 상담 상자의 홀 지도: 야디지북처럼 그린 파4 한 홀(장식 — 실제 골프장의 홀이 아니다). 색은 sgl.css 의 .sgl-hole */
export default function HoleMap() {
  return (
    <svg className="sgl-hole" viewBox="0 0 300 220" aria-hidden>
      <path className="is-rough" d="M26 206c-16-20-12-52 12-70 26-20 58-18 82-38 22-18 30-50 62-68 36-20 88-16 104 14 14 28-2 62-34 74-28 10-56 4-80 22-24 18-28 46-58 62-30 18-70 26-88 4Z" />
      <path className="is-fairway" d="M62 178c-4-14 8-28 26-36 24-10 46-12 64-28 16-14 24-34 42-46 12-8 26-6 28 6 2 14-14 24-28 32-20 12-26 34-46 50-22 18-76 46-86 22Z" />
      <path className="is-green" d="M214 60c-4-16 12-30 32-30s34 12 32 28-18 26-36 26-25-10-28-24Z" />
      <path className="is-contour" d="M224 58c-2-10 9-19 23-19s23 8 21 18-12 17-24 17-18-6-20-16ZM235 56c-1-5 5-10 12-10s12 4 11 9-6 9-13 9-9-3-10-8Z" />
      <path className="is-sand" d="M196 40c4-8 14-10 18-4s-2 14-9 15-12-4-9-11ZM222 98c6-5 18-5 20 1s-6 11-14 10-11-7-6-11ZM118 92c6-6 16-4 16 3s-10 12-16 9-5-7 0-12Z" />
      <path className="is-tee" d="m32 184 16-9 6 10-16 9Z" />
      <path className="is-shot" d="M43 184C64 120 108 92 146 124M146 124c10-50 58-86 101-70" />
      <path className="is-pin" d="M247 54V14l22 8-22 8" />
      <circle className="is-ball" cx="146" cy="124" r="5" />
    </svg>
  );
}
