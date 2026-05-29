import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "服务排班表管理平台",
  description: "周服务排班、空闲时间和销售派单管理",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
