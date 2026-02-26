// src/questions.mjs — generate tailored interview questions per round

import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic();

const ROUND_PROMPTS = {
  coding: `Generate a tailored coding interview plan. Focus on the candidate's actual languages \
and project types. Include 1 warm-up, 2 core algorithmic, 1 practical/real-world problem. \
Add follow-up probes for each. Also include what to look for in a strong answer.`,

  'system-design': `Generate a tailored system design interview. Pick a system relevant to the \
candidate's background. Include: opening question, 3-4 follow-up drills (scale, reliability, \
trade-offs), and 2 red-flag probes. Add what a strong vs weak answer looks like.`,

  behavioral: `Generate behavioral interview questions using the STAR framework. Tailor them to \
the candidate's level and background. Include 4 core questions, 1 leadership/conflict question, \
1 failure/learning question. Note the green flags to listen for in responses.`,

  leadership: `Generate leadership and management interview questions appropriate for the \
candidate's suggested level. Cover: team building, technical vision, cross-functional influence, \
handling ambiguity, and scaling systems + people. Include probing follow-ups.`,

  'domain-deep-dive': `Generate deep technical questions specific to the candidate's top \
specializations. Go beyond surface level — probe depth of knowledge, edge cases, and real-world \
experience. Include 2 questions per specialization area (max 3 areas).`,

  culture: `Generate culture-fit and values-alignment questions. Cover: how they work with others, \
how they handle feedback, how they balance speed vs quality, growth mindset signals. \
Keep it genuine — not "gotcha" questions.`,
};

const SYSTEM = `You are a senior engineering interviewer. Generate structured interview questions \
tailored to the specific candidate profile provided. Return ONLY valid JSON — no markdown.

Return this shape:
{
  "round": string,
  "candidateName": string,
  "focusAreas": string[],
  "questions": [
    {
      "question": string,
      "rationale": string,      // why this question for THIS candidate
      "followUps": string[],    // 2-3 probing follow-ups
      "greenFlags": string[],   // what a strong answer includes
      "redFlags": string[]      // what would concern you
    }
  ],
  "openingNote": string,        // 1-2 sentence briefing for the interviewer
  "closingNote": string         // what to cover at end, what candidate should ask
}`;

/**
 * Generate tailored questions for a given interview round.
 * @param {object} profile  — candidate profile from profile.mjs
 * @param {string} round    — coding | system-design | behavioral | leadership | domain-deep-dive | culture
 * @param {string} role     — job role being interviewed for
 */
export async function generateQuestions(profile, round, role = 'Software Engineer') {
  const roundKey = round.toLowerCase().replace(/\s+/g, '-');
  const roundPrompt = ROUND_PROMPTS[roundKey] ?? ROUND_PROMPTS.behavioral;

  const candidateSummary = `
Candidate: ${profile.name}
Role: ${role}
Suggested level: ${profile.suggestedLevel}
Years experience: ~${profile.yearsExperience}
Top skills: ${profile.topSkills?.join(', ')}
Specializations: ${profile.specializations?.join(', ')}
Green flags: ${profile.greenFlags?.join('; ')}
Red flags to probe: ${profile.redFlags?.join('; ') || 'none'}
Notable achievements: ${profile.notableAchievements?.join('; ')}
Open source signal: ${profile.openSourceSignal}
Recommended rounds: ${profile.recommendedRounds?.join(', ')}`.trim();

  const userMessage = `${candidateSummary}\n\nRound instruction: ${roundPrompt}`;

  const response = await client.messages.create({
    model:      'claude-sonnet-4-6',
    max_tokens: 2048,
    system:     SYSTEM,
    messages:   [{ role: 'user', content: userMessage }],
  });

  const raw = response.content[0]?.text?.trim() ?? '{}';
  try {
    return JSON.parse(raw);
  } catch {
    const m = raw.match(/\{[\s\S]+\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error('Question generation returned invalid JSON');
  }
}

/** Render questions as a printable interview guide */
export function formatQuestions(qSet) {
  const lines = [
    `═══════════════════════════════════════════════════`,
    `  INTERVIEW GUIDE — ${(qSet.round ?? '').toUpperCase()}`,
    `  Candidate: ${qSet.candidateName}`,
    `═══════════════════════════════════════════════════`,
    '',
  ];

  if (qSet.openingNote) {
    lines.push(`📋 Briefing: ${qSet.openingNote}`);
    lines.push('');
  }

  if (qSet.focusAreas?.length) {
    lines.push(`Focus areas: ${qSet.focusAreas.join(', ')}`);
    lines.push('');
  }

  (qSet.questions ?? []).forEach((q, i) => {
    lines.push(`Q${i + 1}. ${q.question}`);
    if (q.rationale) lines.push(`     Why: ${q.rationale}`);
    if (q.followUps?.length) {
      lines.push('     Follow-ups:');
      q.followUps.forEach(f => lines.push(`       → ${f}`));
    }
    if (q.greenFlags?.length) {
      lines.push(`     ✅ Strong answer includes: ${q.greenFlags.join(' | ')}`);
    }
    if (q.redFlags?.length) {
      lines.push(`     ⚠️  Watch for: ${q.redFlags.join(' | ')}`);
    }
    lines.push('');
  });

  if (qSet.closingNote) {
    lines.push(`🏁 Closing: ${qSet.closingNote}`);
  }

  return lines.join('\n');
}

export const VALID_ROUNDS = Object.keys(ROUND_PROMPTS);
