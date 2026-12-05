"use client";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/** 표의 줄을 눌러 고른다(주소만 바꾸고 화면 위치는 그대로). 줄 안의 링크·버튼·입력 칸은 원래대로 동작한다 */
export default function SelectRow({ href, selected, className = "", children }: { href: string; selected: boolean; className?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <tr data-selected={selected ? "true" : undefined} className={`cursor-pointer ${className}`}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a,button,input,select,textarea,label")) return;
        if (window.getSelection()?.toString()) return; // 글자를 끌어 고르는 중이면 넘기지 않는다
        router.push(href, { scroll: false });
      }}>
      {children}
    </tr>
  );
}
