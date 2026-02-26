// src/feedback.mjs — collect and parse structured interviewer feedback

import Anthropic from '@anthropic-ai/sdk';
import fs from 'node:fs';

const client = new Anthropic();

const SYSTEM = `You are a hiring coordinator extracting structured feedback from an interviewer's notes.
Return ONLY valid JSON — no markdown, no explanation.

Return this exact shape:
{
  "interviewer": string,
  "round": string,
  "ratings": {
    "technicalDepth":     1-5,
    "problemSolving":     1-5,
    "communication":      1-5,
    "cultureFit":         1-5,
    "leadershipPotential":1-5
  },
  "strengths": string[],       // max 4, specific observations
  "concerns": string[],        // max 4, honest concerns
  "standoutMoments": string[], // max 2, memorable things they said or did
  "missedAreas": string[],     // topics you didn't get to cover
  "hiringSignal": "strong-yes" | "yes" | "lean-yes" | "lean-no" | "no" | "strong-no",
  "confidence": "high" | "medium" | "low",  // how confident in this signal
  "notes": string              // any free-form notes to share with the panel
}`;

/**
 * Parse raw interviewer feedback notes (freeform text) → structured JSON.
 */
export async function parseFeedback(rawNotes, interviewer, round) {
  const userMessage =
    `Interviewer: ${interviewer}\nRound: ${round}\n\nFeedback notes:\n${rawNotes}`;

  const response = await client.messages.create({
    model:      'claude-sonnet-4-6',
    max_tokens: 1024,
    system:     SYSTEM,
    messages:   [{ role: 'user', content: userMessage }],
  });

  const raw = response.content[0]?.text?.trim() ?? '{}';
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const m = raw.match(/\{[\s\S]+\}/);
    if (m) parsed = JSON.parse(m[0]);
    else throw new Error('Feedback parsing returned invalid JSON');
  }

  return {
    ...parsed,
    interviewer: parsed.interviewer || interviewer,
    round:       parsed.round       || round,
    submittedAt: new Date().toISOString(),
  };
}

/**
 * Load feedback from a file path or use raw string.
 */
export async function loadFeedback(input) {
  if (!input) return null;
  if (fs.existsSync(input)) {
    return fs.readFileSync(input, 'utf8').trim();
  }
  return input.trim(); // treat as raw notes
}

/** Signal → emoji + label */
export function signalLabel(signal) {
  const MAP = {
    'strong-yes': '🟢 Strong Yes',
    'yes':        '✅ Yes',
    'lean-yes':   '🔵 Lean Yes',
    'lean-no':    '🟡 Lean No',
    'no':         '🔴 No',
    'strong-no':  '⛔ Strong No',
  };
  return MAP[signal] ?? signal;
}

/** Score signal as a number for averaging */
export function signalScore(signal) {
  const SCORES = {
    'strong-yes': 6, 'yes': 5, 'lean-yes': 4,
    'lean-no': 3, 'no': 2, 'strong-no': 1,
  };
  return SCORES[signal] ?? 3;
}
