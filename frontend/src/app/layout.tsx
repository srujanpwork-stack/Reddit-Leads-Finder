import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "Reddit Freelance Lead Finder & AI Outreach Assistant",
  description: "Continuously discover high-intent freelance opportunities on Reddit, prioritize by score, and generate personalized outreach drafts.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="bg-slate-950 text-slate-100 min-h-screen flex flex-col antialiased selection:bg-brand-500/30 selection:text-brand-200">
        <Navbar />
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </main>
        <footer className="w-full border-t border-slate-900 py-6 text-center text-xs text-slate-500">
          Reddit Freelance Lead Finder • Automated Discovery & Compliant AI Outreach
        </footer>
      </body>
    </html>
  );
}
