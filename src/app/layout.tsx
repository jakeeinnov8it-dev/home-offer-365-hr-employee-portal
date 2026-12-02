import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { cn } from "@/lib/utils";

const figtree = localFont({
  src: "../assets/fonts/figtree-variable.ttf",
  variable: "--font-figtree",
  display: "swap",
});

const urbanist = localFont({
  src: "../assets/fonts/urbanist-variable.ttf",
  variable: "--font-urbanist",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Home Offer 365 | People workspace",
  description: "Home Offer 365 employee portal.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={cn(
        "h-full",
        "antialiased",
        figtree.variable,
        urbanist.variable,
        "font-sans",
      )}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
