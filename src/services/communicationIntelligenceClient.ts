import type {
  AlternativeSolutionsRequest,
  AlternativeSolutionsResult,
  ConflictMediationRequest,
  ConflictMediationResult,
  EmotionToneAnalysisResult,
  EmotionToneRequest,
} from "../types/communicationIntelligence";
import {
  cancelLocalInference,
  generateLocalAlternativeSolutions,
  generateLocalConflictMediation,
  generateLocalInterpretation,
  getLocalIntelligenceStatus,
  initializeLocalIntelligence,
  loadTransformersModels,
  loadWebLLMModel,
  type LocalProgressCallback,
} from "./localCommunicationIntelligence";

export {
  cancelLocalInference,
  getLocalIntelligenceStatus,
  initializeLocalIntelligence,
  loadTransformersModels,
  loadWebLLMModel,
};

/**
 * 100% browser-local Emotion & Tone Intelligence via WebLLM + Transformers.js.
 * Zero Gemini API calls and zero server-side cloud AI transmission.
 */
export async function analyzeEmotionAndTone(
  req: EmotionToneRequest,
  signal?: AbortSignal,
  onProgress?: LocalProgressCallback
): Promise<EmotionToneAnalysisResult> {
  return await generateLocalInterpretation(req, { signal, onProgress });
}

/**
 * 100% browser-local AI Conflict Mediator via WebLLM + Transformers.js.
 * Zero Gemini API calls and zero server-side cloud AI transmission.
 */
export async function mediateConflict(
  req: ConflictMediationRequest,
  signal?: AbortSignal,
  onProgress?: LocalProgressCallback
): Promise<ConflictMediationResult> {
  return await generateLocalConflictMediation(req, { signal, onProgress });
}

/**
 * 100% browser-local alternative resolution generator via WebLLM.
 * Zero Gemini API calls and zero server-side cloud AI transmission.
 */
export async function generateAlternativeSolutions(
  req: AlternativeSolutionsRequest,
  signal?: AbortSignal,
  onProgress?: LocalProgressCallback
): Promise<AlternativeSolutionsResult> {
  return await generateLocalAlternativeSolutions(req, { signal, onProgress });
}
