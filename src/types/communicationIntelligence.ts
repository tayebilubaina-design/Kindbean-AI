export type CommunicationContextOption =
  | ""
  | "Personal conversation"
  | "Friendship"
  | "Workplace"
  | "Education"
  | "Family"
  | "Customer communication"
  | "Social media"
  | "Other";

export type RecipientOption =
  | ""
  | "Friend"
  | "Parent"
  | "Teacher"
  | "Student"
  | "Colleague"
  | "Manager"
  | "Customer"
  | "Other";

export type PrimaryEmotionLabel =
  | "Happiness"
  | "Sadness"
  | "Anger"
  | "Frustration"
  | "Anxiety"
  | "Disappointment"
  | "Excitement"
  | "Gratitude"
  | "Empathy"
  | "Sarcasm"
  | "Neutrality"
  | "Mixed emotions";

export type CommunicationToneLabel =
  | "Polite"
  | "Professional"
  | "Aggressive"
  | "Passive-aggressive"
  | "Sarcastic"
  | "Supportive"
  | "Empathetic"
  | "Assertive"
  | "Defensive"
  | "Dismissive"
  | "Friendly"
  | "Formal"
  | "Informal"
  | "Constructive";

export interface QualityMetric {
  score: number; // 0-100 AI estimate
  level: "Low" | "Moderate" | "High";
  note: string;
}

export interface LocalNlpScore {
  label: string;
  score: number; // 0-1
}

export interface LocalNlpSignals {
  transformersActive: boolean;
  sentiment: { label: string; score: number } | null;
  topEmotions: LocalNlpScore[];
  topTones: LocalNlpScore[];
  languageHint: string;
  nonEnglishNotice: string | null;
}

export interface EmotionToneRequest {
  message: string;
  context?: CommunicationContextOption;
  recipient?: RecipientOption;
}

export interface EmotionToneAnalysisResult {
  originalMessage: string;
  context: string | null;
  recipient: string | null;
  primaryEmotion: PrimaryEmotionLabel;
  secondaryEmotions: string[];
  communicationTones: CommunicationToneLabel[];
  emotionalIntensity: {
    score: number; // 0-100
    label: "Low" | "Moderate" | "Elevated" | "High";
    disclaimer: string;
  };
  communicationQuality: {
    clarity: QualityMetric;
    respectfulness: QualityMetric;
    empathy: QualityMetric;
    constructiveness: QualityMetric;
    disclaimer: string;
  };
  recipientPerception: {
    summary: string;
    possibleInterpretations: string[];
  };
  potentialRisks: string[];
  improvementSuggestions: string[];
  rewrites: {
    gentle: string;
    balanced: string;
    professional: string;
  };
  uncertaintyNote: string;
  isShortOrAmbiguous: boolean;
  localNlpSignals?: LocalNlpSignals;
  modelAgreementNote?: string | null;
  providerKey: "webllm" | "webllm+transformers" | "safety";
  modeUsed: string;
  safetyNotice?: {
    heading: string;
    message: string;
    resources: string[];
  };
}

export type RelationshipOption =
  | ""
  | "Friends"
  | "Family"
  | "Students"
  | "Teacher and student"
  | "Colleagues"
  | "Employer and employee"
  | "Business partners"
  | "Customer and business"
  | "Other";

export type ConflictCategoryOption =
  | ""
  | "Miscommunication"
  | "Broken trust"
  | "Disagreement"
  | "Work-related conflict"
  | "Personal misunderstanding"
  | "Responsibility or accountability"
  | "Other";

export interface ConflictMediationRequest {
  personOnePerspective: string;
  personTwoPerspective: string;
  relationship?: RelationshipOption;
  conflictCategory?: ConflictCategoryOption;
}

export interface ConflictSideAnalysis {
  mainConcern: string;
  emotionalExpression: string;
  expectations: string[];
  desiredOutcome: string;
  importantFactsMentioned: string[];
}

export interface ConflictSolutionOption {
  type: "Simple Solution" | "Compromise Solution" | "Long-Term Solution";
  title: string;
  summary: string;
  personOneAction: string;
  personTwoAction: string;
  sharedAgreement: string;
}

export interface ConflictMediationResult {
  overview: string;
  relationship: string | null;
  conflictCategory: string | null;
  informationSufficiencyNote: string;
  safetyPriorityTriggered: boolean;
  safetyGuidance?: {
    heading: string;
    summary: string;
    recommendedSteps: string[];
    supportResources: string[];
    disclaimer: string;
  };
  personOne: ConflictSideAnalysis;
  personTwo: ConflictSideAnalysis;
  commonGround: {
    summary: string;
    sharedInterests: string[];
    commonExpectations: string[];
    similarGoals: string[];
    areasOfAgreement: string[];
    possibleMutualMisunderstandings: string[];
  };
  actualConflict: {
    mainPointOfDisagreement: string;
    secondaryDisagreements: string[];
    communicationGaps: string[];
    conflictingExpectations: string[];
    areasNeedingClarification: string[];
    suppliedFactsSummary: string[];
    aiInterpretationsNote: string;
  };
  empathyInsights: {
    personOneToPersonTwo: string;
    personTwoToPersonOne: string;
    perspectiveDisclaimer: string;
  };
  mediatorObservations: {
    likelyOrigin: string;
    possibleMisunderstandings: string;
    escalatingHabits: string[];
    whatBothCouldDoDifferently: string[];
  };
  proposedSolutions: ConflictSolutionOption[];
  mediatedMessages: {
    personOneToPersonTwo: string;
    personTwoToPersonOne: string;
  };
  localNlpSignals?: {
    personOne: LocalNlpSignals;
    personTwo: LocalNlpSignals;
  };
  scopeDisclaimer: string;
  providerKey: "webllm" | "webllm+transformers" | "safety";
  modeUsed: string;
}

export interface AlternativeSolutionsRequest {
  personOnePerspective: string;
  personTwoPerspective: string;
  relationship?: RelationshipOption;
  conflictCategory?: ConflictCategoryOption;
  existingOverview: string;
  existingSolutionTitles: string[];
}

export interface AlternativeSolutionsResult {
  proposedSolutions: ConflictSolutionOption[];
  note: string;
  providerKey: "webllm" | "webllm+transformers";
  modeUsed: string;
}
