"use client";

import { useState, useEffect } from "react";
import { 
  Sliders, 
  Plus, 
  Trash2, 
  Edit, 
  Check, 
  X, 
  Tag, 
  Sparkles, 
  AlertCircle, 
  HelpCircle,
  Briefcase,
  DollarSign,
  ShieldAlert,
  ChevronDown,
  Layers
} from "lucide-react";
import { api } from "@/lib/api";
import { UserServiceProfile, ServiceCategory, UserKeywordRule } from "@/lib/types";

export default function ServicesPage() {
  const [profiles, setProfiles] = useState<UserServiceProfile[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [keywordRules, setKeywordRules] = useState<UserKeywordRule | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Profile modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<number | null>(null);
  const [formData, setFormData] = useState({
    service_name: "",
    category: "",
    description: "",
    keywords_raw: "",
    synonyms_raw: "",
    deliverables_raw: "",
    technologies_raw: "",
    min_budget: 250,
    preferred_clients_raw: "",
    excluded_work_raw: "",
    preferred_project_types_raw: "mvp, automation_script, api_integration",
    excluded_project_types_raw: "wordpress, crypto",
    remote_preferences: "any",
    preferred_engagement_types: ["fixed_price", "hourly_contract"] as string[],
    tone: "Professional & Practical",
    prohibited_claims_raw: "",
    is_active: true
  });

  const [isSavingRules, setIsSavingRules] = useState(false);
  const [rulesSuccess, setRulesSuccess] = useState(false);

  const loadData = async () => {
    try {
      const [pData, cData, kData] = await Promise.all([
        api.getServiceProfiles(),
        api.getServiceCategories(),
        api.getKeywordRules()
      ]);
      setProfiles(pData || []);
      setCategories(cData || []);
      setKeywordRules(kData || null);
    } catch (err) {
      console.error("Failed to load service profiles:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenCreateModal = (cat?: ServiceCategory) => {
    setEditingProfileId(null);
    setFormData({
      service_name: cat ? cat.name : "",
      category: cat ? cat.name : (categories[0]?.name || "Custom Service"),
      description: cat?.description || "",
      keywords_raw: "workflow, automation, python, api",
      synonyms_raw: "script, bot",
      deliverables_raw: "Functional script\nSetup documentation\nTesting",
      technologies_raw: "Python, FastAPI, Docker",
      min_budget: 250,
      preferred_clients_raw: "Startups, Small business owners",
      excluded_work_raw: "WordPress plugins",
      preferred_project_types_raw: "mvp, automation_script, api_integration",
      excluded_project_types_raw: "wordpress, crypto",
      remote_preferences: "any",
      preferred_engagement_types: ["fixed_price", "hourly_contract"],
      tone: "Professional & Practical",
      prohibited_claims_raw: "Never claim to have reviewed code not shared in the post.",
      is_active: true
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (p: UserServiceProfile) => {
    setEditingProfileId(p.id);
    setFormData({
      service_name: p.service_name,
      category: p.category,
      description: p.description,
      keywords_raw: (p.keywords || []).join(", "),
      synonyms_raw: (p.synonyms || []).join(", "),
      deliverables_raw: (p.deliverables || []).join("\n"),
      technologies_raw: (p.technologies || []).join(", "),
      min_budget: p.min_budget || 200,
      preferred_clients_raw: (p.preferred_clients || []).join(", "),
      excluded_work_raw: (p.excluded_work || []).join(", "),
      preferred_project_types_raw: (p.preferred_project_types || []).join(", "),
      excluded_project_types_raw: (p.excluded_project_types || []).join(", "),
      remote_preferences: p.remote_preferences || "any",
      preferred_engagement_types: p.preferred_engagement_types || ["fixed_price", "hourly_contract"],
      tone: p.tone || "Professional & Practical",
      prohibited_claims_raw: (p.prohibited_claims || []).join("\n"),
      is_active: p.is_active
    });
    setIsModalOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      service_name: formData.service_name.trim(),
      category: formData.category.trim(),
      description: formData.description.trim(),
      keywords: formData.keywords_raw.split(",").map((s) => s.trim()).filter(Boolean),
      synonyms: formData.synonyms_raw.split(",").map((s) => s.trim()).filter(Boolean),
      deliverables: formData.deliverables_raw.split("\n").map((s) => s.trim()).filter(Boolean),
      technologies: formData.technologies_raw.split(",").map((s) => s.trim()).filter(Boolean),
      min_budget: Number(formData.min_budget) || undefined,
      preferred_clients: formData.preferred_clients_raw.split(",").map((s) => s.trim()).filter(Boolean),
      excluded_work: formData.excluded_work_raw.split(",").map((s) => s.trim()).filter(Boolean),
      preferred_project_types: formData.preferred_project_types_raw.split(",").map((s) => s.trim()).filter(Boolean),
      excluded_project_types: formData.excluded_project_types_raw.split(",").map((s) => s.trim()).filter(Boolean),
      remote_preferences: formData.remote_preferences,
      preferred_engagement_types: formData.preferred_engagement_types,
      tone: formData.tone.trim(),
      prohibited_claims: formData.prohibited_claims_raw.split("\n").map((s) => s.trim()).filter(Boolean),
      is_active: formData.is_active
    };

    try {
      if (editingProfileId) {
        await api.updateServiceProfile(editingProfileId, payload);
      } else {
        await api.createServiceProfile(payload);
      }
      setIsModalOpen(false);
      loadData();
    } catch (err: any) {
      alert("Failed to save service profile: " + err.message);
    }
  };

  const handleDeleteProfile = async (id: number) => {
    if (!confirm("Are you sure you want to delete this service profile?")) return;
    try {
      await api.deleteServiceProfile(id);
      setProfiles((prev) => prev.filter((p) => p.id !== id));
    } catch (err: any) {
      alert("Failed to delete profile: " + err.message);
    }
  };

  const handleToggleActive = async (profile: UserServiceProfile) => {
    try {
      const updated = await api.updateServiceProfile(profile.id, { is_active: !profile.is_active });
      setProfiles((prev) => prev.map((p) => (p.id === profile.id ? updated : p)));
    } catch (err: any) {
      alert("Failed to toggle status: " + err.message);
    }
  };

  const handleSaveKeywordRules = async () => {
    if (!keywordRules) return;
    setIsSavingRules(true);
    try {
      await api.updateKeywordRules(keywordRules);
      setRulesSuccess(true);
      setTimeout(() => setRulesSuccess(false), 3000);
    } catch (err: any) {
      alert("Failed to save keyword rules: " + err.message);
    } finally {
      setIsSavingRules(false);
    }
  };

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Service Profiles & Keyword Matching
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Define the services you can deliver and configure exact keywords, exclusions, and target subreddits.
          </p>
        </div>

        <button
          onClick={() => handleOpenCreateModal()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-md shadow-brand-600/20 transition-all"
        >
          <Plus className="w-4 h-4" />
          Create Custom Service
        </button>
      </div>

      {/* SECTION 1: Active Service Profiles */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-brand-400" />
          My Configured Services ({profiles.length})
        </h2>

        {isLoading ? (
          <div className="p-8 text-center text-slate-500 text-sm">Loading service profiles...</div>
        ) : profiles.length === 0 ? (
          <div className="p-10 rounded-2xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
            <Briefcase className="w-8 h-8 text-slate-600 mx-auto" />
            <h3 className="text-sm font-semibold text-slate-300">No service profiles configured</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Add at least one service capability to start matching against Reddit posts.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {profiles.map((profile) => (
              <div
                key={profile.id}
                className={`p-5 rounded-2xl border transition-all space-y-3 ${
                  profile.is_active
                    ? "bg-slate-900/80 border-slate-800 shadow-sm"
                    : "bg-slate-950/40 border-slate-900 opacity-60"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-brand-500/10 text-brand-400 border border-brand-500/20">
                        {profile.category}
                      </span>
                      {profile.min_budget && (
                        <span className="text-[11px] text-slate-400 font-mono">
                          Min ${profile.min_budget}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-100">
                      {profile.service_name}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleToggleActive(profile)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        profile.is_active
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-slate-800 text-slate-500"
                      }`}
                    >
                      {profile.is_active ? "Active" : "Paused"}
                    </button>
                    <button
                      onClick={() => handleOpenEditModal(profile)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                      title="Edit Profile"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteProfile(profile.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                      title="Delete Profile"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                  {profile.description}
                </p>

                {/* Opportunity Profile Preferences (Phase 3) */}
                <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-400">
                  <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800">
                    🌍 {profile.remote_preferences === "remote_only" ? "Remote Only" : profile.remote_preferences === "us_only" ? "US Only" : "Any Location"}
                  </span>
                  {profile.preferred_engagement_types && profile.preferred_engagement_types.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800">
                      💼 {profile.preferred_engagement_types.map(e => e.replace(/_/g, " ")).join(", ")}
                    </span>
                  )}
                  {profile.preferred_project_types && profile.preferred_project_types.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      🎯 {profile.preferred_project_types.slice(0, 2).join(", ")}
                    </span>
                  )}
                </div>

                {/* Keywords pill list */}
                {profile.keywords && profile.keywords.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-800/80">
                    <Tag className="w-3 h-3 text-slate-500 shrink-0" />
                    {profile.keywords.slice(0, 6).map((kw, i) => (
                      <span key={i} className="text-[10px] px-2 py-0.5 rounded-md bg-slate-950 text-slate-300 border border-slate-800">
                        {kw}
                      </span>
                    ))}
                    {profile.keywords.length > 6 && (
                      <span className="text-[10px] text-slate-500">+{profile.keywords.length - 6} more</span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SECTION 2: Starter Catalog Explorer */}
      <div className="p-6 rounded-2xl bg-slate-900/40 border border-slate-800 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-200">
            Suggested Starter Categories
          </h2>
          <p className="text-xs text-slate-400">
            Click any starter category to quickly create a pre-configured service capability.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => handleOpenCreateModal(cat)}
              className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 hover:border-brand-500/40 text-left transition-all group space-y-1.5"
            >
              <div className="text-xs font-semibold text-slate-200 group-hover:text-brand-400 transition-colors line-clamp-1">
                {cat.name}
              </div>
              <p className="text-[11px] text-slate-500 line-clamp-2 leading-snug">
                {cat.description}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 3: Global Keywords & Subreddits Controls */}
      {keywordRules && (
        <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-brand-400" />
                Global Keyword & Community Filter Rules
              </h2>
              <p className="text-xs text-slate-400">
                Applied across all monitored Reddit posts before scoring and AI inference.
              </p>
            </div>

            <button
              onClick={handleSaveKeywordRules}
              disabled={isSavingRules}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white transition-all shadow-sm disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {isSavingRules ? "Saving..." : rulesSuccess ? "Saved Successfully!" : "Save Rules"}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {/* Target Subreddits */}
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-300">
                Target Subreddits (comma separated)
              </label>
              <input
                type="text"
                value={keywordRules.target_subreddits.join(", ")}
                onChange={(e) =>
                  setKeywordRules({
                    ...keywordRules,
                    target_subreddits: e.target.value.split(",").map((s) => s.trim().replace(/^r\//, "")).filter(Boolean)
                  })
                }
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-brand-500"
              />
              <span className="text-[10px] text-slate-500">e.g. forhire, smallbusiness, startups, automation, webdev</span>
            </div>

            {/* Negative Exclusions */}
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-300">
                Negative Keywords / Disqualifiers (comma separated)
              </label>
              <input
                type="text"
                value={keywordRules.negative_keywords.join(", ")}
                onChange={(e) =>
                  setKeywordRules({
                    ...keywordRules,
                    negative_keywords: e.target.value.split(",").map((s) => s.trim()).filter(Boolean)
                  })
                }
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-brand-500"
              />
              <span className="text-[10px] text-slate-500">e.g. [FOR HIRE], homework, free advice, unpaid</span>
            </div>

            {/* Minimum Intent Score */}
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <label className="font-semibold text-slate-300">
                  Minimum Score Threshold to Qualify
                </label>
                <span className="text-brand-400 font-bold">{keywordRules.min_intent_score} / 100</span>
              </div>
              <input
                type="range"
                min="30"
                max="85"
                step="5"
                value={keywordRules.min_intent_score}
                onChange={(e) =>
                  setKeywordRules({ ...keywordRules, min_intent_score: parseInt(e.target.value) })
                }
                className="w-full h-2 bg-slate-950 rounded-lg appearance-none cursor-pointer accent-brand-500"
              />
              <span className="text-[10px] text-slate-500">Posts below this score will not trigger notifications or AI drafts.</span>
            </div>

            {/* Max Post Age */}
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-300">
                Max Post Age (Hours)
              </label>
              <input
                type="number"
                min="6"
                max="168"
                value={keywordRules.max_post_age_hours}
                onChange={(e) =>
                  setKeywordRules({ ...keywordRules, max_post_age_hours: parseInt(e.target.value) || 48 })
                }
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-brand-500"
              />
              <span className="text-[10px] text-slate-500">Ignore opportunities older than this threshold (default 48h).</span>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Create / Edit Service Profile */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="glass-panel w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {editingProfileId ? "Edit Service Profile" : "Create New Service Profile"}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="p-1 rounded-lg text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Service Name</label>
                  <input
                    type="text"
                    required
                    value={formData.service_name}
                    onChange={(e) => setFormData({ ...formData, service_name: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Category</label>
                  <input
                    type="text"
                    required
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-brand-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Description & Value Proposition</label>
                <textarea
                  required
                  rows={3}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-brand-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Keywords (comma separated)</label>
                  <input
                    type="text"
                    value={formData.keywords_raw}
                    onChange={(e) => setFormData({ ...formData, keywords_raw: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Technologies & Tools</label>
                  <input
                    type="text"
                    value={formData.technologies_raw}
                    onChange={(e) => setFormData({ ...formData, technologies_raw: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Minimum Budget ($)</label>
                  <input
                    type="number"
                    value={formData.min_budget}
                    onChange={(e) => setFormData({ ...formData, min_budget: parseInt(e.target.value) || 0 })}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Outreach Tone</label>
                  <input
                    type="text"
                    value={formData.tone}
                    onChange={(e) => setFormData({ ...formData, tone: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Preferred Project Types (comma separated)</label>
                  <input
                    type="text"
                    value={formData.preferred_project_types_raw}
                    onChange={(e) => setFormData({ ...formData, preferred_project_types_raw: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
                    placeholder="e.g. mvp, automation_script, api_integration, fullstack_app"
                  />
                  <span className="text-[10px] text-slate-500">mvp, automation_script, api_integration, bug_fix, fullstack_app</span>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Excluded Project Types (comma separated)</label>
                  <input
                    type="text"
                    value={formData.excluded_project_types_raw}
                    onChange={(e) => setFormData({ ...formData, excluded_project_types_raw: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
                    placeholder="e.g. wordpress, crypto, seo_marketing"
                  />
                  <span className="text-[10px] text-slate-500">wordpress, crypto, mobile_native, seo_marketing</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Remote Work Preference</label>
                  <select
                    value={formData.remote_preferences}
                    onChange={(e) => setFormData({ ...formData, remote_preferences: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
                  >
                    <option value="any">Any / No Location Preference</option>
                    <option value="remote_only">Remote Only (Strict)</option>
                    <option value="us_only">US / North America Preferred</option>
                    <option value="worldwide">Worldwide Distributed</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Preferred Engagement Types</label>
                  <div className="flex items-center gap-3 pt-2 text-xs text-slate-300">
                    {[
                      { id: "fixed_price", label: "Fixed Price" },
                      { id: "hourly_contract", label: "Hourly" },
                      { id: "monthly_retainer", label: "Monthly Retainer" }
                    ].map((eng) => (
                      <label key={eng.id} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.preferred_engagement_types.includes(eng.id)}
                          onChange={(e) => {
                            const cur = [...formData.preferred_engagement_types];
                            if (e.target.checked) {
                              if (!cur.includes(eng.id)) cur.push(eng.id);
                            } else {
                              const idx = cur.indexOf(eng.id);
                              if (idx > -1) cur.splice(idx, 1);
                            }
                            setFormData({ ...formData, preferred_engagement_types: cur });
                          }}
                          className="rounded bg-slate-950 border-slate-800 accent-brand-500"
                        />
                        <span>{eng.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Concrete Deliverables (one per line)</label>
                <textarea
                  rows={2}
                  value={formData.deliverables_raw}
                  onChange={(e) => setFormData({ ...formData, deliverables_raw: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-rose-400 mb-1">Prohibited Claims (AI must NEVER claim these)</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Never claim to have reviewed code not shared. Never promise 100% bug free."
                  value={formData.prohibited_claims_raw}
                  onChange={(e) => setFormData({ ...formData, prohibited_claims_raw: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="is_active"
                  checked={formData.is_active}
                  onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                  className="w-4 h-4 rounded bg-slate-950 border-slate-800 accent-brand-500"
                />
                <label htmlFor="is_active" className="text-xs text-slate-300 font-medium cursor-pointer">
                  Activate this service profile for Reddit lead matching
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 text-slate-300 hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-sm"
                >
                  Save Service Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
