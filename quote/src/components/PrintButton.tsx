"use client";

/** 브라우저 인쇄 창을 연다(PDF 로 저장 포함). 인쇄할 때 화면 틀은 `@media print` 가 숨긴다 */
export default function PrintButton({ label = "인쇄 · PDF 저장" }: { label?: string }) {
  return <button type="button" className="admin-btn admin-btn--primary" onClick={() => window.print()}><i className="ri-printer-line" /> {label}</button>;
}
