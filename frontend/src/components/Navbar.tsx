"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { 
  Sparkles, 
  Layers, 
  TrendingUp, 
  Sliders, 
  Settings as SettingsIcon, 
  RefreshCw,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Compass,
  BarChart3
} from "lucide-react";
import { api } from "@/lib/api";
import { ScanHealth } from "@/lib/types";

export function Navbar() {
  const pathname = usePathname();
  const [scanHealth, setScanHealth] = useState<ScanHealth | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const fetchHealth = async () => {
    try {
      const data = await api.getScanStatus();
      setScanHealth(data);
    } catch (e) {
      // Backend not yet reached or starting up
    }
  };

  useEffect(() => {
    fetchHealth();
    const interval = setInterval(fetchHealth, 30000);
    return () => clearInterval(interval);
  }, []);

  const handleScanNow = async () => {
    setIsScanning(true);
    setScanMessage(null);
    try {
      const res = await api.triggerScanNow();
      setScanMessage(`Scan finished! Examined ${res.posts_examined} posts, found ${res.leads_created} leads.`);
      await fetchHealth();
      // Auto refresh current page data if window supports custom event
      window.dispatchEvent(new CustomEvent("refresh_leads"));
    } catch (err: any) {
      setScanMessage(err.message || "Failed to trigger scan");
    } finally {
      setIsScanning(false);
      setTimeout(() => setScanMessage(null), 5000);
    }
  };

  const navItems = [
    { label: "Dashboard", href: "/", icon: Layers },
    { label: "Leads Feed", href: "/leads", icon: Sparkles },
    { label: "Pipeline & Review", href: "/pipeline", icon: Activity },
    { label: "Analytics", href: "/analytics", icon: BarChart3 },
    { label: "Communities", href: "/communities", icon: Compass },
    { label: "Market Research", href: "/market", icon: TrendingUp },
    { label: "My Services", href: "/services", icon: Sliders },
    { label: "Settings", href: "/settings", icon: SettingsIcon },
  ];

  return (
    <header className="sticky top-0 z-40 w-full border-b border-surface-border bg-slate-950/80 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Brand */}
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-3 group">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-brand-600 to-reddit-orange flex items-center justify-center shadow-lg shadow-brand-500/20 group-hover:scale-105 transition-transform">
                <Sparkles className="w-5 h-5 text-white" />
              </div>
              <div className="flex flex-col">
                <span className="font-bold text-base text-slate-100 tracking-tight flex items-center gap-2">
                  Reddit Leads Finder
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                    Pro
                  </span>
                </span>
                <span className="text-xs text-slate-400">Freelance Discovery & AI Outreach</span>
              </div>
            </Link>

            {/* Navigation links */}
            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2 px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${
                      isActive
                        ? "bg-slate-800 text-white shadow-inner"
                        : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right Header Controls: Source Health & Trigger Scan */}
          <div className="flex items-center gap-3">
            {/* Health pill */}
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs">
              <span className="relative flex h-2 w-2">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  scanHealth?.health_status === "healthy" ? "bg-emerald-400" : "bg-amber-400"
                }`}></span>
                <span className={`relative inline-flex rounded-full h-2 w-2 ${
                  scanHealth?.health_status === "healthy" ? "bg-emerald-500" : "bg-amber-500"
                }`}></span>
              </span>
              <span className="text-slate-400">Reddit:</span>
              <span className="font-medium text-slate-200">
                {scanHealth?.demo_mode ? "Demo Simulator" : "Live OAuth API"}
              </span>
            </div>

            {/* Scan button */}
            <button
              onClick={handleScanNow}
              disabled={isScanning}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-sm transition-all disabled:opacity-50 active:scale-95"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? "animate-spin" : ""}`} />
              {isScanning ? "Scanning Reddit..." : "Scan Now"}
            </button>
          </div>
        </div>
      </div>

      {/* Global alert toast for scan feedback */}
      {scanMessage && (
        <div className="bg-brand-950/90 border-b border-brand-800/40 text-brand-200 text-xs px-4 py-1.5 text-center transition-all animate-fadeIn">
          {scanMessage}
        </div>
      )}
    </header>
  );
}
