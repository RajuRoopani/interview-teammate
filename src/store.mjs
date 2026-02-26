// src/store.mjs — persist candidates, feedback, and debriefs to ~/.interview-teammate/

import fs   from 'node:fs';
import path from 'node:path';
import os   from 'node:os';

export const DATA_DIR = path.join(os.homedir(), '.interview-teammate');

// ── Paths ────────────────────────────────────────────────────────────────

function candidateDir(id)    { return path.join(DATA_DIR, 'candidates', id); }
function candidateFile(id)   { return path.join(candidateDir(id), 'candidate.json'); }
function feedbackDir(id)     { return path.join(candidateDir(id), 'feedback'); }
function debriefFile(id)     { return path.join(candidateDir(id), 'debrief.json'); }

// ── Candidate CRUD ────────────────────────────────────────────────────────

export function saveCandidate(candidate) {
  const dir = candidateDir(candidate.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(feedbackDir(candidate.id), { recursive: true });
  fs.writeFileSync(candidateFile(candidate.id), JSON.stringify(candidate, null, 2), 'utf8');
  return candidate;
}

export function loadCandidate(id) {
  const file = candidateFile(id);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function listCandidates() {
  const dir = path.join(DATA_DIR, 'candidates');
  if (!fs.existsSync(dir)) return [];

  return fs.readdirSync(dir)
    .map(id => {
      try { return JSON.parse(fs.readFileSync(candidateFile(id), 'utf8')); }
      catch { return null; }
    })
    .filter(Boolean)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export function findCandidate(query) {
  // Exact ID match
  const byId = loadCandidate(query);
  if (byId) return byId;

  // Prefix match on ID
  const all  = listCandidates();
  const byPrefix = all.find(c => c.id.startsWith(query));
  if (byPrefix) return byPrefix;

  // Name match (case-insensitive)
  const q = query.toLowerCase();
  return all.find(c => c.name?.toLowerCase().includes(q)) ?? null;
}

// ── Feedback ──────────────────────────────────────────────────────────────

export function saveFeedback(candidateId, feedback) {
  const dir = feedbackDir(candidateId);
  fs.mkdirSync(dir, { recursive: true });

  // Filename: interviewer-round-timestamp.json
  const slug = `${slugify(feedback.interviewer)}-${slugify(feedback.round)}`;
  const file = path.join(dir, `${slug}-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(feedback, null, 2), 'utf8');
  return file;
}

export function loadFeedbacks(candidateId) {
  const dir = feedbackDir(candidateId);
  if (!fs.existsSync(dir)) return [];

  return fs.readdirSync(dir)
    .filter(f => f.endsWith('.json'))
    .map(f => {
      try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); }
      catch { return null; }
    })
    .filter(Boolean)
    .sort((a, b) => new Date(a.submittedAt) - new Date(b.submittedAt));
}

// ── Debrief ───────────────────────────────────────────────────────────────

export function saveDebrief(candidateId, debrief) {
  fs.mkdirSync(candidateDir(candidateId), { recursive: true });
  fs.writeFileSync(debriefFile(candidateId), JSON.stringify(debrief, null, 2), 'utf8');
}

export function loadDebrief(candidateId) {
  const file = debriefFile(candidateId);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// ── ID generation ─────────────────────────────────────────────────────────

export function generateId(name) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const rand = Math.random().toString(36).slice(2, 6);
  return `${slug}-${rand}`;
}

// ── Utils ─────────────────────────────────────────────────────────────────

function slugify(str) {
  return (str ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
