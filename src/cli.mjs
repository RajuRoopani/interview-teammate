#!/usr/bin/env node
// src/cli.mjs — interview-teammate CLI
//
// Commands:
//   intake   <github-url>   [--resume <file>] [--role "text"] [--name "text"]
//   prep     <candidate>    --round <round>
//   feedback <candidate>    --interviewer "Name" [--round <round>] [--file <path>]
//   debrief  <candidate>
//   list
//   show     <candidate>

import { parseArgs } from 'node:util';
import readline      from 'node:readline';

import { analyzeGitHub }        from './github.mjs';
import { loadResume }           from './resume.mjs';
import { buildProfile, formatProfile } from './profile.mjs';
import { generateQuestions, formatQuestions, VALID_ROUNDS } from './questions.mjs';
import { parseFeedback, loadFeedback as loadFeedbackText, signalLabel } from './feedback.mjs';
import { runDebrief, formatDebrief, proactiveFlags } from './debrief.mjs';
import { postIntakeCard, postPrepCard, postDebriefCard } from './teams.mjs';
import {
  generateId, saveCandidate, loadCandidate, listCandidates,
  findCandidate, saveFeedback, loadFeedbacks, saveDebrief, loadDebrief,
} from './store.mjs';

// ── Parse args ────────────────────────────────────────────────────────────

const rawArgs = process.argv.slice(2);
const command = rawArgs[0] ?? '';

const { values, positionals } = parseArgs({
  args: rawArgs.slice(1),
  options: {
    role:        { type: 'string',  short: 'r' },
    resume:      { type: 'string' },
    round:       { type: 'string' },
    interviewer: { type: 'string', short: 'i' },
    file:        { type: 'string', short: 'f' },
    name:        { type: 'string', short: 'n' },
    'no-teams':  { type: 'boolean', default: false },
    json:        { type: 'boolean', short: 'j', default: false },
    help:        { type: 'boolean', short: 'h', default: false },
  },
  allowPositionals: true,
  strict: false,
});

// ── Route ─────────────────────────────────────────────────────────────────

switch (command) {
  case 'intake':   await cmdIntake();   break;
  case 'prep':     await cmdPrep();     break;
  case 'feedback': await cmdFeedback(); break;
  case 'debrief':  await cmdDebrief();  break;
  case 'list':     await cmdList();     break;
  case 'show':     await cmdShow();     break;
  case '--help':
  case '-h':       printUsage(); process.exit(0); break;
  default:         printUsage(); process.exit(command ? 1 : 0);
}

// ── Commands ──────────────────────────────────────────────────────────────

async function cmdIntake() {
  const githubArg = positionals[0];
  const role      = values.role ?? 'Software Engineer';
  const resumeArg = values.resume ?? null;

  if (!githubArg && !resumeArg) {
    die('Usage: interview-teammate intake <github-url> [--resume <file>] [--role "text"]');
  }

  console.log('Analyzing candidate…');

  const [github, resume] = await Promise.all([
    githubArg ? analyzeGitHub(githubArg).catch(e => { warn(e.message); return null; }) : null,
    resumeArg ? loadResume(resumeArg).catch(e => { warn(e.message); return null; }) : null,
  ]);

  if (!github && !resume) die('Could not load GitHub profile or resume. Check the inputs.');

  const name = values.name ?? github?.name ?? 'Unknown Candidate';
  console.log(`Building profile for ${name}…`);

  const profile = await buildProfile({ github, resume, role });
  const id      = generateId(profile.name || name);

  const candidate = {
    id,
    name:      profile.name || name,
    role,
    githubUrl: githubArg ?? null,
    resumePath: resumeArg ?? null,
    profile,
    github,
    createdAt: new Date().toISOString(),
  };

  saveCandidate(candidate);

  console.log('\n' + formatProfile(profile, id) + '\n');
  console.log(`✔ Saved as: ${id}`);

  if (!values['no-teams']) {
    const result = await postIntakeCard(candidate, profile).catch(e => { warn(`Teams: ${e.message}`); return null; });
    if (result?.posted) console.log('✔ Posted to Teams');
    else if (!result?.skipped) console.log('  (set TEAMS_WEBHOOK_URL to post to Teams)');
  }
}

async function cmdPrep() {
  const query = positionals[0];
  const round = values.round ?? 'coding';

  if (!query) die('Usage: interview-teammate prep <candidate-id-or-name> --round <round>');
  if (!VALID_ROUNDS.includes(round)) {
    die(`Invalid round "${round}". Valid: ${VALID_ROUNDS.join(', ')}`);
  }

  const candidate = findCandidate(query);
  if (!candidate) die(`Candidate not found: "${query}". Run "interview-teammate list" to see all.`);

  console.log(`Generating ${round} questions for ${candidate.name}…`);

  const qSet = await generateQuestions(candidate.profile, round, candidate.role);

  console.log('\n' + formatQuestions(qSet) + '\n');

  if (!values['no-teams']) {
    const result = await postPrepCard(candidate, round, qSet).catch(e => { warn(`Teams: ${e.message}`); return null; });
    if (result?.posted) console.log('✔ Posted prep guide to Teams');
  }
}

async function cmdFeedback() {
  const query       = positionals[0];
  const interviewer = values.interviewer ?? positionals[1];
  const round       = values.round ?? 'general';

  if (!query)       die('Usage: interview-teammate feedback <candidate> --interviewer "Name" [--round <round>] [--file <path>]');
  if (!interviewer) die('--interviewer is required');

  const candidate = findCandidate(query);
  if (!candidate) die(`Candidate not found: "${query}"`);

  let rawNotes;
  if (values.file) {
    rawNotes = await loadFeedbackText(values.file);
  } else {
    // Prompt for inline notes
    rawNotes = await promptMultiline(`Enter feedback notes for ${candidate.name} (${round} round).\nPress Enter twice to submit:\n`);
  }

  if (!rawNotes?.trim()) die('No feedback provided.');

  console.log('Parsing feedback…');
  const feedback = await parseFeedback(rawNotes, interviewer, round);

  saveFeedback(candidate.id, feedback);

  console.log(`\n${signalLabel(feedback.hiringSignal)}  (confidence: ${feedback.confidence})`);
  if (feedback.strengths?.length)  console.log(`Strengths: ${feedback.strengths.join('; ')}`);
  if (feedback.concerns?.length)   console.log(`Concerns:  ${feedback.concerns.join('; ')}`);
  console.log(`\n✔ Feedback saved from ${interviewer}`);
}

async function cmdDebrief() {
  const query = positionals[0];
  if (!query) die('Usage: interview-teammate debrief <candidate-id-or-name>');

  const candidate = findCandidate(query);
  if (!candidate) die(`Candidate not found: "${query}"`);

  const feedbacks = loadFeedbacks(candidate.id);
  if (feedbacks.length === 0) {
    die(`No feedback yet for ${candidate.name}. Submit feedback first:\n  interview-teammate feedback ${candidate.id} --interviewer "Name"`);
  }

  console.log(`Running debrief for ${candidate.name} (${feedbacks.length} interviewer${feedbacks.length !== 1 ? 's' : ''})…`);

  const debrief = await runDebrief(candidate, feedbacks);
  const flags   = proactiveFlags(debrief, feedbacks);

  saveDebrief(candidate.id, debrief);

  console.log('\n' + formatDebrief(debrief, candidate.name) + '\n');

  if (flags.length) {
    console.log('🚩 AI Flags (things the panel might miss without AI):');
    flags.forEach(f => console.log(`   • ${f}`));
    console.log('');
  }

  if (!values['no-teams']) {
    const result = await postDebriefCard(candidate, debrief, flags).catch(e => { warn(`Teams: ${e.message}`); return null; });
    if (result?.posted) console.log('✔ Posted debrief to Teams');
  }
}

async function cmdList() {
  const candidates = listCandidates();
  if (candidates.length === 0) {
    console.log('No candidates yet. Add one:\n  interview-teammate intake <github-url>');
    return;
  }

  console.log(`\n${'ID'.padEnd(22)} ${'Name'.padEnd(26)} ${'Role'.padEnd(22)} ${'Level'.padEnd(6)} ${'Added'.padEnd(12)} Feedback`);
  console.log('─'.repeat(100));

  for (const c of candidates) {
    const feedbacks = loadFeedbacks(c.id);
    const debrief   = loadDebrief(c.id);
    const recLabel  = debrief ? ` → ${debrief.recommendation}` : '';
    const date      = c.createdAt?.slice(0, 10) ?? '?';
    const level     = c.profile?.suggestedLevel ?? '?';
    console.log(
      `${c.id.padEnd(22)} ${(c.name ?? '').padEnd(26)} ${(c.role ?? '').slice(0, 22).padEnd(22)} ${level.padEnd(6)} ${date.padEnd(12)} ${feedbacks.length} interviewers${recLabel}`
    );
  }
  console.log('');
}

async function cmdShow() {
  const query = positionals[0];
  if (!query) die('Usage: interview-teammate show <candidate-id-or-name>');

  const candidate = findCandidate(query);
  if (!candidate) die(`Not found: "${query}"`);

  if (values.json) {
    console.log(JSON.stringify(candidate, null, 2));
    return;
  }

  console.log('\n' + formatProfile(candidate.profile ?? {}, candidate.id));

  const feedbacks = loadFeedbacks(candidate.id);
  if (feedbacks.length > 0) {
    console.log(`\nFeedback (${feedbacks.length} interviewers):`);
    feedbacks.forEach(f =>
      console.log(`  ${f.interviewer} · ${f.round} · ${signalLabel(f.hiringSignal)} · confidence: ${f.confidence}`)
    );
  }

  const debrief = loadDebrief(candidate.id);
  if (debrief) {
    console.log('\n' + formatDebrief(debrief, candidate.name));
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────

function printUsage() {
  console.log(`
\x1b[1minterview-teammate\x1b[0m — AI-powered hiring & interview assistant

\x1b[1mCommands:\x1b[0m
  intake   <github-url>   [--resume <file>] [--role "Senior SWE"] [--name "Name"]
  prep     <candidate>    --round coding|system-design|behavioral|leadership|domain-deep-dive|culture
  feedback <candidate>    --interviewer "Alice" [--round coding] [--file notes.txt]
  debrief  <candidate>
  list
  show     <candidate>    [--json]

\x1b[1mOptions:\x1b[0m
  --no-teams    Skip posting to Microsoft Teams
  --json        JSON output (show command)

\x1b[1mEnv vars:\x1b[0m
  ANTHROPIC_API_KEY     Required for AI features
  GITHUB_TOKEN          GitHub API (avoids rate limits)
  TEAMS_WEBHOOK_URL     Post cards to Teams

\x1b[1mExamples:\x1b[0m
  interview-teammate intake https://github.com/torvalds --role "Principal Engineer"
  interview-teammate prep john-doe-a1b2 --round system-design
  interview-teammate feedback john-doe-a1b2 --interviewer "Alice" --round coding --file alice-notes.txt
  interview-teammate debrief john-doe-a1b2
  interview-teammate list
  `.trim());
}

function die(msg) {
  console.error(`\x1b[31mError:\x1b[0m ${msg}`);
  process.exit(1);
}

function warn(msg) {
  console.warn(`\x1b[33mWarning:\x1b[0m ${msg}`);
}

async function promptMultiline(prompt) {
  process.stdout.write(prompt);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const lines = [];
  let emptyCount = 0;

  return new Promise((resolve) => {
    rl.on('line', (line) => {
      if (line === '') {
        emptyCount++;
        if (emptyCount >= 2) { rl.close(); resolve(lines.join('\n')); }
        else lines.push('');
      } else {
        emptyCount = 0;
        lines.push(line);
      }
    });
    rl.on('close', () => resolve(lines.join('\n')));
  });
}
