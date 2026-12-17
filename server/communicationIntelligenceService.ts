import type { Request, Response } from "express";

/**
 * Emotion & Tone Intelligence and AI Conflict Mediator have been completely migrated
 * to 100% browser-local execution using WebLLM and Transformers.js.
 *
 * These handlers intentionally refuse server-side cloud AI execution and never call Gemini.
 */
function respondLocalOnly(_req: Request, res: Response): void {
  res.status(410).json({
    ok: false,
    errorCode: "LOCAL_ONLY_FEATURE",
    error:
      "Emotion & Tone Intelligence and AI Conflict Mediator run 100% locally in your browser using WebLLM and Transformers.js. No user messages are processed by Gemini Cloud AI.",
    fallbackAllowed: false,
  });
}

export async function handleEmotionToneAnalysis(req: Request, res: Response): Promise<void> {
  respondLocalOnly(req, res);
}

export async function handleConflictMediation(req: Request, res: Response): Promise<void> {
  respondLocalOnly(req, res);
}

export async function handleAlternativeSolutions(req: Request, res: Response): Promise<void> {
  respondLocalOnly(req, res);
}
