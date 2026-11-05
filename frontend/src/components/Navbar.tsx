"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { 
  Layers, 
  Sparkles, 
  Activity, 
  BarChart3, 
  Compass, 
  TrendingUp, 
  Sliders, 
  Settings as SettingsIcon, 
  RefreshCw,
  Menu,
  X
} from "lucide-react";
import { api } from "@/lib/api";
import { ScanHealth } from "@/lib/types";

export function Navbar() {
  const pathname = usePathname();
  const [scanHealth, setScanHealth] = useState<ScanHealth | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
      setScanMessage(`Scan complete: ${res.posts_examined} posts checked, ${res.leads_created} qualified.`);
      await fetchHealth();
      window.dispatchEvent(new CustomEvent("refresh_leads"));
    } catch (err: any) {
      setScanMessage(err.message || "Failed to trigger scan");
    } finally {
      setIsScanning(false);
      setTimeout(() => setScanMessage(null), 4000);
    }
  };

  const navItems = [
    { label: "Dashboard", href: "/", icon: Layers },
    { label: "Leads", href: "/leads", icon: Sparkles },
    { label: "Pipeline", href: "/pipeline", icon: Activity },
    { label: "Analytics", href: "/analytics", icon: BarChart3 },
    { label: "Communities", href: "/communities", icon: Compass },
    { label: "Market", href: "/market", icon: TrendingUp },
    { label: "Services", href: "/services", icon: Sliders },
    { label: "Settings", href: "/settings", icon: SettingsIcon },
  ];

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#1a202c] bg-[#090b10]/95 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14">
          {/* Logo & Brand */}
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-md bg-[#ff4500] flex items-center justify-center text-white font-bold text-xs tracking-wider">
                r/
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm text-slate-100 tracking-tight">
                  LeadFinder
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700/60">
                  Reddit
                </span>
              </div>
            </Link>

            {/* Desktop Navigation */}
            <nav className="hidden lg:flex items-center gap-0.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      isActive
                        ? "bg-[#181f2c] text-white border border-[#2b3547]"
                        : "text-slate-400 hover:text-slate-200 hover:bg-[#121620]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 opacity-70" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-3">
            {/* Live Scan Status Pill */}
            <div className="hidden sm:flex items-center gap-2 px-2 py-1 rounded-md bg-[#10141d] border border-[#1e2636] text-[11px]">
              <span className={`w-1.5 h-1.5 rounded-full ${
                scanHealth?.health_status === "healthy" ? "bg-emerald-400" : "bg-amber-400"
              }`} />
              <span className="text-slate-400 font-mono">
                {scanHealth?.demo_mode ? "Demo Mode" : "Live (8m)"}
              </span>
            </div>

            {/* Scan button */}
            <button
              onClick={handleScanNow}
              disabled={isScanning}
              className="inline-flex items-center gap-1.5 px-3 py-1.2 rounded-md text-xs font-medium bg-[#1d2636] hover:bg-[#253044] text-slate-100 border border-[#2e3b52] transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isScanning ? "animate-spin text-blue-400" : "text-slate-400"}`} />
              {isScanning ? "Scanning..." : "Scan Now"}
            </button>

            {/* Mobile menu button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#121620]"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-[#1a202c] bg-[#0c0f16] px-4 py-2 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md ${
                  isActive
                    ? "bg-[#181f2c] text-white border border-[#2b3547]"
                    : "text-slate-400 hover:text-slate-200 hover:bg-[#121620]"
                }`}
              >
                <Icon className="w-4 h-4 opacity-70" />
                {item.label}
              </Link>
            );
          })}
        </div>
      )}

      {/* Global alert toast */}
      {scanMessage && (
        <div className="bg-[#121c2e] border-b border-[#233554] text-blue-200 text-xs px-4 py-1.5 text-center font-mono">
          {scanMessage}
        </div>
      )}
    </header>
  );
}
