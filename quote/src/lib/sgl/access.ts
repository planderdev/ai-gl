import { cache } from "react";
import { notFound } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { getSiteSettings } from "@/lib/cms/service";
import { customerNoticeReady } from "@/lib/notify/alimtalk";
import { alimtalkSettings } from "@/lib/notify/labels";
import { kakaoKeyReady } from "@/lib/members/kakao";
import { memberRetention } from "@/lib/members/labels";
import { memberSecretReady } from "@/lib/members/tokens";
import { loadConfig, toConfig } from "./catalog";

/**
 * 고객 사이트를 지금 이 요청에 보여 줘도 되는지.
 * 공개 중이면 누구에게나, 그 밖(공개 스위치 꺼짐·비공개·점검)에는 로그인한 관리자에게만 미리보기로 연다.
 * 한 번의 렌더(레이아웃·메타데이터)에서는 설정을 한 번만 읽는다.
 */
export const siteAccess = cache(async () => {
  const config = await loadConfig();
  if (config.status === "open") return { config, allowed: true, preview: false };
  const admin = !!(await currentUser());
  return { config, allowed: admin, preview: admin };
});

/**
 * 고객 페이지의 첫 줄에서 부른다. 비공개면 여기서 404 로 끝내고, 점검 중이면 `allowed: false` 를 돌려주니 페이지는 null 을 반환한다.
 * 레이아웃과 페이지는 따로 렌더되어 한 응답에 실리므로, 레이아웃만 막으면 페이지가 읽은 상품·가격이 404 응답의 스트림에 남는다.
 */
export async function guardSite() {
  const access = await siteAccess();
  if (!access.allowed && access.config.status === "private") notFound();
  return access;
}

/** 설정 값이 켜짐인가(체크박스는 true · "1" · "on" 으로 저장될 수 있다) */
const switchedOn = (v: unknown) => v === true || v === 1 || v === "1" || v === "true" || v === "on";
/**
 * 자체 문의폼(/sgl-inquiry)을 지금 이 요청에 보여 줘도 되는지.
 * 고객 사이트(/sgl)와 **따로** 켠다(설정 › 고객 사이트의 ‘문의폼 공개’ — `inquiry_form_open`): 고객 사이트가 닫혀 있어도 문의폼만 열 수 있다.
 * 꺼 두면 고객에게는 404, 로그인한 관리자에게만 미리보기로 열린다. 브랜드 · 연락처 · 사업자 정보는 고객 사이트와 같은 설정을 쓴다.
 * confirmNotice: 고객 접수 확인 알림톡이 켜져 있고 보낼 준비가 되었는가 — 참이면 폼이 동의 문구에 알림톡 안내를 더해 보여 준다.
 */
export const inquiryFormAccess = cache(async () => {
  const settings = await getSiteSettings();
  const config = toConfig(settings), confirmNotice = customerNoticeReady(alimtalkSettings(settings));
  if (switchedOn(settings.inquiry_form_open)) return { config, allowed: true, preview: false, confirmNotice };
  const admin = !!(await currentUser());
  return { config, allowed: admin, preview: admin, confirmNotice };
});

/**
 * 회원 로그인(카카오)을 지금 이 요청에 보여 줘도 되는지. 로그인 · 가입 · 내 정보 화면과 `/api/public/sgl/auth/…` 가 모두 이것을 본다.
 * - ready: 카카오 열쇠(`KAKAO_REST_API_KEY`)와 쿠키 서명용 비밀값이 있는가. 없으면 스위치를 켜도 열리지 않는다(누구에게도).
 * - 스위치(설정 › 고객 사이트 › 회원 로그인 — `member_login_open`)가 켜져 있으면 고객 사이트를 볼 수 있는 누구에게나, 꺼져 있으면 로그인한 관리자에게만 미리보기로 연다.
 * - 고객 사이트 자체가 닫혀 있으면(비공개 · 점검) 관리자 미리보기로만 열린다.
 * retention: 가입 화면의 동의 문구에 보이는 보유 기간 문장(설정의 ‘회원 정보 보유 기간(동의 문구)’ — 비우면 기본 문장).
 */
export const memberAccess = cache(async () => {
  const site = await siteAccess();
  const settings = await getSiteSettings();
  const ready = kakaoKeyReady() && memberSecretReady(), open = switchedOn(settings.member_login_open), retention = memberRetention(settings.member_retention_text);
  if (!ready || !site.allowed) return { config: site.config, ready, allowed: false, preview: false, retention };
  if (open) return { config: site.config, ready, allowed: true, preview: site.preview, retention };
  const admin = site.preview || !!(await currentUser());
  return { config: site.config, ready, allowed: admin, preview: admin, retention };
});
