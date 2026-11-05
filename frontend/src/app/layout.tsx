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
      <body className="bg-[#090b10] text-slate-100 min-h-screen flex flex-col antialiased selection:bg-blue-600/30 selection:text-blue-200">
        <Navbar />
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </main>
        <footer className="w-full border-t border-[#1a202c] py-6 text-center text-xs text-slate-500">
          Reddit Freelance Lead Intelligence
        </footer>
      </body>
    </html>
  );
}
