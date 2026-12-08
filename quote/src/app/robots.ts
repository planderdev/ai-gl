import type { MetadataRoute } from "next";

/** 관리자 화면(/mng)과 API 는 검색 로봇이 들어오지 않게 한다. 고객 화면은 각 화면이 공개 여부에 따라 스스로 noindex 를 건다 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/mng", "/api/"] } };
}
