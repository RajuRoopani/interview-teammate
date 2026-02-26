// src/profile.mjs — build a rich candidate profile using Claude claude-sonnet-4-6

import Anthropic from '@anthropic-ai/sdk';
import { githubToText } from './github.mjs';
import { trimResume }   from './resume.mjs';

const client = new Anthropic();

const SYSTEM = `You are a senior engineering hiring manager building a structured candidate profile.
Given GitHub data and/or a resume, extract and return ONLY valid JSON — no markdown, no explanation.

Return this exact shape:
{
  "name": string,
  "title": string,               // inferred title, e.g. "Senior Full-Stack Engineer"
  "yearsExperience": number,     // estimated
  "topSkills": string[],         // max 8, ordered by strength
  "specializations": string[],   // e.g. ["distributed systems", "ML infra", "frontend"]
  "notableAchievements": string[], // max 4, specific and impressive
  "openSourceSignal": "strong" | "moderate" | "minimal" | "none",
  "communicationSignal": string, // inferred from bio, README quality, commit messages
  "redFlags": string[],          // max 3, honest assessment — empty array if none
  "greenFlags": string[],        // max 4 standout positives
  "suggestedLevel": "L3" | "L4" | "L5" | "L6" | "L7",  // IC level
  "summary": string,             // 3-sentence hiring manager summary
  "recommendedRounds": string[]  // which rounds to include, e.g. ["coding", "system-design", "behavioral"]
}`;

/**
 * Build a structured candidate profile from GitHub data + optional resume.
 */
export async function buildProfile(opts) {
  const { github = null, resume = null, role = 'Software Engineer' } = opts;

  if (!github && !resume) {
    throw new Error('At least one of github or resume must be provided.');
  }

  const parts = [];
  parts.push(`Role being hired for: ${role}`);
  if (github)  parts.push(`\n=== GITHUB ANALYSIS ===\n${githubToText(github)}`);
  if (resume)  parts.push(`\n=== RESUME ===\n${trimResume(resume.text)}`);

  const userMessage = parts.join('\n');

  const response = await client.messages.create({
    model:      'claude-sonnet-4-6',
    max_tokens: 1024,
    system:     SYSTEM,
    messages:   [{ role: 'user', content: userMessage }],
  });

  const raw = response.content[0]?.text?.trim() ?? '{}';
  try {
    return JSON.parse(raw);
  } catch {
    // Try extracting JSON block
    const m = raw.match(/\{[\s\S]+\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error('Profile generation returned invalid JSON');
  }
}

/** Render profile as a readable text summary for display */
export function formatProfile(profile, candidateId) {
  const lines = [
    `Candidate: ${profile.name}  [ID: ${candidateId}]`,
    `Title: ${profile.title}   Level: ${profile.suggestedLevel}   ~${profile.yearsExperience} yrs exp`,
    '',
    `Skills: ${profile.topSkills?.join(', ')}`,
    `Specializations: ${profile.specializations?.join(', ')}`,
    '',
    `Open source: ${profile.openSourceSignal}`,
    `Communication: ${profile.communicationSignal}`,
    '',
  ];

  if (profile.greenFlags?.length) {
    lines.push('Green flags:');
    profile.greenFlags.forEach(f => lines.push(`  ✅ ${f}`));
    lines.push('');
  }

  if (profile.redFlags?.length) {
    lines.push('Watch out:');
    profile.redFlags.forEach(f => lines.push(`  ⚠️  ${f}`));
    lines.push('');
  }

  if (profile.notableAchievements?.length) {
    lines.push('Notable achievements:');
    profile.notableAchievements.forEach(a => lines.push(`  • ${a}`));
    lines.push('');
  }

  lines.push(`Summary: ${profile.summary}`);
  lines.push('');
  lines.push(`Recommended rounds: ${profile.recommendedRounds?.join(', ')}`);

  return lines.join('\n');
}
