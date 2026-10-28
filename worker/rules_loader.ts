import scoringRulesJson from "../shared/scoring_rules.json";

export interface ScoringRulePattern {
  pattern: string;
  weight?: number;
  reason: string;
  reason_code?: string;
}

export interface CompiledDisqualifyingPattern {
  regex: RegExp;
  reason: string;
  reason_code: string;
}

export interface CompiledBuyingIntentPattern {
  regex: RegExp;
  weight: number;
  reason: string;
}

export interface CompiledEmergingPattern {
  regex: RegExp;
  weight: number;
  reason: string;
}

export interface SharedScoringRules {
  rule_version: string;
  updated_at: string;
  description: string;
  scoring_weights: {
    buying_intent: number;
    service_match: number;
    recency: number;
    specificity: number;
    payment_evidence: number;
    feasibility: number;
  };
  thresholds: {
    default_min_intent_score: number;
    direct_buying_intent_hard_gate: number;
    emerging_buying_intent_hard_gate: number;
    service_match_hard_gate: number;
    priority_high_min_score: number;
    priority_medium_min_score: number;
  };
  pre_filter: {
    disqualifying_patterns: ScoringRulePattern[];
    disqualified_flairs: string[];
    discussion_subreddits: string[];
  };
  buying_intent: {
    patterns: ScoringRulePattern[];
  };
  emerging_opportunities: {
    patterns: ScoringRulePattern[];
    commercial_context_patterns: string[];
  };
  payment_evidence: {
    positive_patterns: string[];
    negative_patterns: string[];
  };
  deadline_evidence: {
    patterns: string[];
  };
  domain_capability_stems: Record<string, string[]>;
  personalization_modifiers: {
    preferred_project_type_bonus: number;
    excluded_project_type_penalty_score: number;
    remote_mismatch_penalty_score: number;
    preferred_engagement_type_bonus: number;
  };
  reason_codes: Record<string, { label: string; desc: string; category: string }>;
  client_approach_taxonomy?: {
    pitch_types: Record<string, { label: string; badge: string; description: string }>;
  };
}

export class RulesLoader {
  private static cachedRules: SharedScoringRules | null = null;
  private static compiledDisqualifying: CompiledDisqualifyingPattern[] | null = null;
  private static compiledBuyingIntent: CompiledBuyingIntentPattern[] | null = null;
  private static compiledEmerging: CompiledEmergingPattern[] | null = null;
  private static compiledCommercialContext: RegExp[] | null = null;
  private static compiledPositivePayment: RegExp[] | null = null;
  private static compiledNegativePayment: RegExp[] | null = null;
  private static compiledDeadlines: RegExp[] | null = null;

  public static getRules(): SharedScoringRules {
    if (!this.cachedRules) {
      const raw = scoringRulesJson as unknown as SharedScoringRules;
      this.validate(raw);
      this.cachedRules = raw;
    }
    return this.cachedRules;
  }

  public static validate(rules: SharedScoringRules): void {
    if (!rules || typeof rules !== "object") {
      throw new Error("Scoring rules specification must be an object");
    }
    if (!rules.rule_version || !rules.rule_version.startsWith("1.")) {
      throw new Error(`Unsupported rule_version: ${rules.rule_version}. Expected 1.x.x`);
    }
    const weights = rules.scoring_weights;
    if (!weights) {
      throw new Error("Missing scoring_weights in scoring rules");
    }
    const total =
      weights.buying_intent +
      weights.service_match +
      weights.recency +
      weights.specificity +
      weights.payment_evidence +
      weights.feasibility;
    if (Math.abs(total - 1.0) > 0.001) {
      throw new Error(`Scoring weights must sum to 1.0, got ${total}`);
    }
    if (!rules.pre_filter?.disqualifying_patterns?.length) {
      throw new Error("Missing disqualifying_patterns in scoring rules");
    }
    if (!rules.thresholds?.direct_buying_intent_hard_gate) {
      throw new Error("Missing direct_buying_intent_hard_gate in thresholds");
    }
  }

  public static getDisqualifyingPatterns(): CompiledDisqualifyingPattern[] {
    if (!this.compiledDisqualifying) {
      const rules = this.getRules();
      this.compiledDisqualifying = rules.pre_filter.disqualifying_patterns.map((p) => ({
        regex: new RegExp(p.pattern, "i"),
        reason: p.reason,
        reason_code: p.reason_code || "unknown"
      }));
    }
    return this.compiledDisqualifying;
  }

  public static getBuyingIntentPatterns(): CompiledBuyingIntentPattern[] {
    if (!this.compiledBuyingIntent) {
      const rules = this.getRules();
      this.compiledBuyingIntent = rules.buying_intent.patterns.map((p) => ({
        regex: new RegExp(p.pattern, "i"),
        weight: p.weight || 5,
        reason: p.reason
      }));
    }
    return this.compiledBuyingIntent;
  }

  public static getEmergingOpportunityPatterns(): CompiledEmergingPattern[] {
    if (!this.compiledEmerging) {
      const rules = this.getRules();
      this.compiledEmerging = rules.emerging_opportunities.patterns.map((p) => ({
        regex: new RegExp(p.pattern, "i"),
        weight: p.weight || 5,
        reason: p.reason
      }));
    }
    return this.compiledEmerging;
  }

  public static getCommercialContextPatterns(): RegExp[] {
    if (!this.compiledCommercialContext) {
      const rules = this.getRules();
      this.compiledCommercialContext = rules.emerging_opportunities.commercial_context_patterns.map(
        (p) => new RegExp(p, "i")
      );
    }
    return this.compiledCommercialContext;
  }

  public static getPositivePaymentPatterns(): RegExp[] {
    if (!this.compiledPositivePayment) {
      const rules = this.getRules();
      this.compiledPositivePayment = rules.payment_evidence.positive_patterns.map((p) => new RegExp(p, "i"));
    }
    return this.compiledPositivePayment;
  }

  public static getNegativePaymentPatterns(): RegExp[] {
    if (!this.compiledNegativePayment) {
      const rules = this.getRules();
      this.compiledNegativePayment = rules.payment_evidence.negative_patterns.map((p) => new RegExp(p, "i"));
    }
    return this.compiledNegativePayment;
  }

  public static getDeadlinePatterns(): RegExp[] {
    if (!this.compiledDeadlines) {
      const rules = this.getRules();
      this.compiledDeadlines = rules.deadline_evidence.patterns.map((p) => new RegExp(p, "i"));
    }
    return this.compiledDeadlines;
  }

  public static getDomainCapabilityStems(): Record<string, string[]> {
    return this.getRules().domain_capability_stems;
  }

  public static getThresholds() {
    return this.getRules().thresholds;
  }

  public static getScoringWeights() {
    return this.getRules().scoring_weights;
  }

  public static getPersonalizationModifiers() {
    return this.getRules().personalization_modifiers;
  }

  public static getReasonCodes() {
    return this.getRules().reason_codes;
  }

  public static getClientApproachTaxonomy() {
    return this.getRules().client_approach_taxonomy || { pitch_types: {} };
  }
}
