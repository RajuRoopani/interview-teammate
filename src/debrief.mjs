// src/debrief.mjs — aggregate interviewer feedback + surface intelligence for the debrief

import Anthropic from '@anthropic-ai/sdk';
import { signalScore, signalLabel } from './feedback.mjs';

const client = new Anthropic();

const SYSTEM = `You are a hiring manager running a structured debrief. Analyze all interviewer \
feedback and return ONLY valid JSON — no markdown, no explanation.

Return this exact shape:
{
  "recommendation": "hire" | "strong-hire" | "no-hire" | "strong-no-hire" | "needs-more-info",
  "confidence":     "high" | "medium" | "low",
  "consensusAreas": string[],      // things all interviewers agreed on
  "splitAreas": [                  // areas with disagreement — most useful for debrief
    {
      "area": string,
      "views": string,             // e.g. "Alice: strong, Bob: weak"
      "suggestedProbe": string     // question to resolve the disagreement
    }
  ],
  "blindSpots": string[],          // topics nobody covered — flag for follow-up
  "topStrengths": string[],        // max 4 across all interviewers
  "topConcerns": string[],         // max 4 across all interviewers
  "standoutMoments": string[],     // max 3 memorable things from interviews
  "hiringManagerNote": string,     // 2-3 sentence synthesis for the hiring manager
  "suggestedOffer": {
    "level": string,               // suggested IC level
    "rationale": string
  },
  "nextSteps": string[]            // e.g. ["reference checks", "bar-raiser round", "extend offer"]
}`;

/**
 * Run AI debrief intelligence over all collected feedback entries.
 * @param {object}   candidate  — saved candidate object
 * @param {object[]} feedbacks  — array of parsed feedback objects
 */
export async function runDebrief(candidate, feedbacks) {
  if (!feedbacks || feedbacks.length === 0) {
    throw new Error('No feedback submitted yet. Collect feedback from at least one interviewer first.');
  }

  const profile = candidate.profile ?? {};

  const feedbackSummary = feedbacks.map(f => `
Interviewer: ${f.interviewer}  |  Round: ${f.round}  |  Signal: ${signalLabel(f.hiringSignal)}  (confidence: ${f.confidence})
Ratings: technical=${f.ratings?.technicalDepth ?? '?'}/5, problem-solving=${f.ratings?.problemSolving ?? '?'}/5, communication=${f.ratings?.communication ?? '?'}/5, culture=${f.ratings?.cultureFit ?? '?'}/5, leadership=${f.ratings?.leadershipPotential ?? '?'}/5
Strengths: ${(f.strengths ?? []).join('; ')}
Concerns: ${(f.concerns ?? []).join('; ')}
Standout moments: ${(f.standoutMoments ?? []).join('; ')}
Missed areas: ${(f.missedAreas ?? []).join('; ')}
Notes: ${f.notes ?? ''}`.trim()
  ).join('\n\n---\n\n');

  const userMessage = `
Candidate: ${candidate.name}  |  Role: ${candidate.role}  |  Level: ${profile.suggestedLevel ?? 'unknown'}
Rounds completed: ${feedbacks.map(f => f.round).join(', ')}
Rounds recommended: ${(profile.recommendedRounds ?? []).join(', ')}

=== INTERVIEWER FEEDBACK ===

${feedbackSummary}`.trim();

  const response = await client.messages.create({
    model:      'claude-sonnet-4-6',
    max_tokens: 2048,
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
    else throw new Error('Debrief generation returned invalid JSON');
  }

  // Attach computed stats
  const avgScore = feedbacks.reduce((s, f) => s + signalScore(f.hiringSignal), 0) / feedbacks.length;
  const signals  = feedbacks.map(f => f.hiringSignal);

  return {
    ...parsed,
    stats: {
      totalInterviewers: feedbacks.length,
      avgSignalScore:    Math.round(avgScore * 10) / 10,
      signals,
      roundsCovered:     feedbacks.map(f => f.round),
      roundsMissed:      (profile.recommendedRounds ?? [])
                           .filter(r => !feedbacks.some(f => f.round === r)),
    },
    generatedAt: new Date().toISOString(),
  };
}

/** Format the debrief for terminal output */
export function formatDebrief(debrief, candidateName) {
  const rec = debrief.recommendation?.toUpperCase().replace(/-/g, ' ');
  const recEmoji = { HIRE: '✅', 'STRONG HIRE': '🌟', 'NO HIRE': '❌', 'STRONG NO HIRE': '⛔', 'NEEDS MORE INFO': '🔵' };
  const emoji = recEmoji[rec] ?? '❓';

  const lines = [
    `══════════════════════════════════════════════════`,
    `  DEBRIEF SUMMARY — ${candidateName}`,
    `══════════════════════════════════════════════════`,
    '',
    `${emoji} RECOMMENDATION: ${rec}  (confidence: ${debrief.confidence})`,
    `   Avg signal: ${debrief.stats?.avgSignalScore}/6  |  ${debrief.stats?.totalInterviewers} interviewers`,
    '',
  ];

  if (debrief.topStrengths?.length) {
    lines.push('Top strengths:');
    debrief.topStrengths.forEach(s => lines.push(`  ✅ ${s}`));
    lines.push('');
  }

  if (debrief.topConcerns?.length) {
    lines.push('Top concerns:');
    debrief.topConcerns.forEach(c => lines.push(`  ⚠️  ${c}`));
    lines.push('');
  }

  if (debrief.splitAreas?.length) {
    lines.push('⚡ Disagreements to discuss:');
    debrief.splitAreas.forEach(s => {
      lines.push(`  • ${s.area}: ${s.views}`);
      lines.push(`    Probe: "${s.suggestedProbe}"`);
    });
    lines.push('');
  }

  if (debrief.blindSpots?.length) {
    lines.push('🔍 Blind spots (not covered):');
    debrief.blindSpots.forEach(b => lines.push(`  • ${b}`));
    lines.push('');
  }

  if (debrief.standoutMoments?.length) {
    lines.push('💬 Standout moments:');
    debrief.standoutMoments.forEach(m => lines.push(`  • ${m}`));
    lines.push('');
  }

  lines.push(`📝 Hiring manager note: ${debrief.hiringManagerNote}`);
  lines.push('');

  if (debrief.suggestedOffer) {
    lines.push(`💼 Suggested offer: ${debrief.suggestedOffer.level}`);
    lines.push(`   ${debrief.suggestedOffer.rationale}`);
    lines.push('');
  }

  if (debrief.nextSteps?.length) {
    lines.push('Next steps:');
    debrief.nextSteps.forEach((s, i) => lines.push(`  ${i + 1}. ${s}`));
  }

  if (debrief.stats?.roundsMissed?.length) {
    lines.push('');
    lines.push(`⚠️  Rounds NOT covered: ${debrief.stats.roundsMissed.join(', ')}`);
  }

  return lines.join('\n');
}

/**
 * Proactive flag: surfaces things the panel may miss without AI.
 * Returns array of flag strings.
 */
export function proactiveFlags(debrief, feedbacks) {
  const flags = [];

  // Disagreement flag
  if (debrief.splitAreas?.length >= 2) {
    flags.push(`${debrief.splitAreas.length} areas of interviewer disagreement — worth discussing before decision.`);
  }

  // Low-rated area that nobody mentioned in concerns
  const allConcerns = feedbacks.flatMap(f => f.concerns ?? []).join(' ').toLowerCase();
  const allNotes    = feedbacks.flatMap(f => f.notes ?? '').toLowerCase();
  const avgRatings  = avgRatingsByDimension(feedbacks);
  for (const [dim, avg] of Object.entries(avgRatings)) {
    if (avg < 3 && !allConcerns.includes(dim.toLowerCase())) {
      flags.push(`"${dim}" averaged ${avg.toFixed(1)}/5 across interviewers but wasn't flagged as a concern.`);
    }
  }

  // Blind spots
  if (debrief.blindSpots?.length) {
    flags.push(`These areas were NOT covered in any round: ${debrief.blindSpots.join(', ')}.`);
  }

  // Confidence spread
  const lowConf = feedbacks.filter(f => f.confidence === 'low');
  if (lowConf.length > 0) {
    flags.push(`${lowConf.map(f => f.interviewer).join(', ')} submitted low-confidence feedback — their signal may be unreliable.`);
  }

  return flags;
}

function avgRatingsByDimension(feedbacks) {
  const dims = ['technicalDepth', 'problemSolving', 'communication', 'cultureFit', 'leadershipPotential'];
  const result = {};
  for (const dim of dims) {
    const vals = feedbacks.map(f => f.ratings?.[dim]).filter(v => typeof v === 'number');
    if (vals.length) result[dim] = vals.reduce((a, b) => a + b, 0) / vals.length;
  }
  return result;
}
