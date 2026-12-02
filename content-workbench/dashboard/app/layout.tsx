import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "콘텐츠 리서치 · Private workspace",
  description: "근거를 모아, 쓸모 있는 발견으로.",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
