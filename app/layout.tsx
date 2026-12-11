import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

// Variable Inter with the optical-size axis: next/font serves opsz 14–32 for Inter, and
// weights come from the variable wght axis (headings 500, the wordmark 600).
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: "StockSonar",
  description:
    "An AI research copilot for retail investors: cited bull and bear reports, and alerts when news weakens your reason for owning a stock. Research, not advice.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
