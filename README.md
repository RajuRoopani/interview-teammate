# interview-teammate

> AI-powered hiring assistant that profiles candidates, generates tailored interview questions, collects structured feedback, and surfaces debrief intelligence — posted straight to Microsoft Teams.

## The Problem

Hiring is broken in three ways:
1. **Prep is manual** — interviewers write generic questions the night before.
2. **Feedback is inconsistent** — everyone writes different things with no structure.
3. **Debriefs miss things** — the panel talks but AI spots disagreements, blind spots, and rating drift that humans overlook.

`interview-teammate` fixes all three.

## What it does

```
1. intake   → pulls GitHub + resume → Claude builds candidate profile → posts to Teams
2. prep     → reads profile → generates tailored questions per round → posts to Teams
3. feedback → interviewer pastes notes → Claude structures it → saves to disk
4. debrief  → aggregates all feedback → surfaces consensus/conflict/blind spots → posts to Teams
```

## Demo flow

```bash
# 1. Add a candidate
interview-teammate intake https://github.com/sindresorhus --role "Principal Engineer"

# 2. Generate interview questions (per round, per interviewer)
interview-teammate prep sindresorhus-a1b2 --round coding
interview-teammate prep sindresorhus-a1b2 --round system-design
interview-teammate prep sindresorhus-a1b2 --round behavioral

# 3. Submit feedback after each interview
interview-teammate feedback sindresorhus-a1b2 --interviewer "Alice" --round coding --file alice-notes.txt
interview-teammate feedback sindresorhus-a1b2 --interviewer "Bob"   --round system-design

# 4. Run the AI debrief
interview-teammate debrief sindresorhus-a1b2
```

### What the debrief surfaces

```
══════════════════════════════════════════════════
  DEBRIEF SUMMARY — Sindre Sorhus
══════════════════════════════════════════════════

🌟 RECOMMENDATION: STRONG HIRE  (confidence: high)
   Avg signal: 5.5/6  |  2 interviewers

Top strengths:
  ✅ Exceptional open source track record — 1000+ repos, proven at scale
  ✅ Communication is clear and thoughtful across all artifacts
  ✅ Deep JavaScript/Node.js expertise with modern patterns

⚡ Disagreements to discuss:
  • Leadership potential: Alice: strong evidence | Bob: inconclusive from coding round
    Probe: "Tell me about a time you influenced a major technical direction"

🔍 Blind spots (not covered):
  • Behavioral/values alignment not assessed
  • No system design round completed

🚩 AI Flags (things the panel might miss without AI):
  • "leadershipPotential" averaged 2.5/5 but wasn't flagged as a concern.
  • Behavioral and system-design rounds not covered — signal may be incomplete.

Next steps:
  1. Complete behavioral round
  2. Reference checks
  3. Extend offer at L6
```

## Install

```bash
npm install -g interview-teammate
```

## Setup

```bash
export ANTHROPIC_API_KEY=sk-ant-...   # required
export GITHUB_TOKEN=ghp_...           # recommended (avoids rate limits)
export TEAMS_WEBHOOK_URL=https://...  # optional (Teams Adaptive Card posts)
```

## Commands

```
intake   <github-url>   [--resume <file>] [--role "text"] [--name "text"]
prep     <candidate>    --round coding|system-design|behavioral|leadership|domain-deep-dive|culture
feedback <candidate>    --interviewer "Name" [--round <round>] [--file notes.txt]
debrief  <candidate>
list
show     <candidate>    [--json]
```

## Interview rounds

| Round | What it generates |
|---|---|
| `coding` | Warm-up + 2 algorithmic + 1 real-world problem, with follow-ups |
| `system-design` | Tailored system relevant to candidate's background + scale drills |
| `behavioral` | STAR-framework questions at the right level, with green flag patterns |
| `leadership` | Technical vision, team building, cross-functional influence |
| `domain-deep-dive` | Deep questions on candidate's top 3 specializations |
| `culture` | Values alignment, working style, feedback handling |

## Teams integration

Each command posts a rich Adaptive Card to your hiring channel:

- **Intake** → candidate summary card (skills, green/red flags, recommended rounds)
- **Prep** → interview guide card (questions, follow-ups, what to look for)
- **Debrief** → decision card (recommendation, disagreements, AI flags, next steps)

Set `TEAMS_WEBHOOK_URL` to your channel's incoming webhook URL. Use `--no-teams` to skip.

## Data storage

All candidate data is stored locally at `~/.interview-teammate/`:

```
~/.interview-teammate/
└── candidates/
    └── <id>/
        ├── candidate.json   # profile + GitHub data
        ├── debrief.json     # latest debrief
        └── feedback/
            └── alice-coding-1234567.json
```

## Architecture

```
GitHub API ──────────────────┐
                              ├── profile.mjs (claude-sonnet-4-6)
Resume (PDF/TXT) ────────────┘         │
                                        ▼
                               store.mjs (local JSON)
                                        │
                              ┌─────────┴─────────┐
                              ▼                   ▼
                        questions.mjs          feedback.mjs
                   (claude-sonnet-4-6)     (claude-sonnet-4-6)
                              │                   │
                              └─────────┬─────────┘
                                        ▼
                                   debrief.mjs
                               (claude-sonnet-4-6)
                                        │
                                        ▼
                                   teams.mjs
                               (Adaptive Cards)
```

## Related tools

- [session-replay](https://github.com/RajuRoopani/session-replay) — replay Claude Code sessions as an interactive timeline
- [session-monitor](https://github.com/RajuRoopani/session-monitor) — live feedback on whether your AI session is on track
- [agent-handoff](https://github.com/RajuRoopani/agent-handoff) — zero-context-loss between Claude Code sessions

## License

MIT
