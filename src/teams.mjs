// src/teams.mjs — post rich Adaptive Cards to Microsoft Teams via incoming webhook

const WEBHOOK_URL = process.env.TEAMS_WEBHOOK_URL ?? '';

/**
 * Post a candidate intake card to Teams.
 * Fires when a new candidate is added.
 */
export async function postIntakeCard(candidate, profile) {
  const card = buildIntakeCard(candidate, profile);
  return postCard(card);
}

/**
 * Post interview prep card (questions guide) to Teams.
 */
export async function postPrepCard(candidate, round, qSet) {
  const card = buildPrepCard(candidate, round, qSet);
  return postCard(card);
}

/**
 * Post debrief summary card to Teams.
 */
export async function postDebriefCard(candidate, debrief, flags) {
  const card = buildDebriefCard(candidate, debrief, flags);
  return postCard(card);
}

// ── Card builders ────────────────────────────────────────────────────────

function buildIntakeCard(candidate, profile) {
  const levelColor = { 'strong-yes': 'Good', yes: 'Good', 'lean-yes': 'Accent', 'lean-no': 'Warning', no: 'Attention', 'strong-no': 'Attention' };
  const openSourceColors = { strong: 'Good', moderate: 'Accent', minimal: 'Default', none: 'Default' };

  const skillFacts = (profile.topSkills ?? []).slice(0, 6).map(s => ({
    type: 'TableCell', items: [{ type: 'TextBlock', text: s, size: 'Small' }]
  }));

  const greenFlags = (profile.greenFlags ?? []).map(f =>
    `✅ ${f}`
  ).join('\n\n');

  const redFlags = (profile.redFlags ?? []).map(f =>
    `⚠️ ${f}`
  ).join('\n\n');

  return {
    type: 'message',
    attachments: [{
      contentType: 'application/vnd.microsoft.card.adaptive',
      content: {
        $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
        type: 'AdaptiveCard',
        version: '1.4',
        body: [
          {
            type: 'ColumnSet',
            columns: [
              {
                type: 'Column', width: 'stretch',
                items: [
                  { type: 'TextBlock', text: '👤 New Candidate', weight: 'Bolder', size: 'Medium', color: 'Accent' },
                  { type: 'TextBlock', text: profile.name, weight: 'Bolder', size: 'Large', wrap: true },
                  { type: 'TextBlock', text: `${profile.title} · ${profile.suggestedLevel} · ~${profile.yearsExperience} yrs`, color: 'Default', wrap: true },
                  { type: 'TextBlock', text: `Role: **${candidate.role}**`, wrap: true },
                ]
              }
            ]
          },
          { type: 'TextBlock', text: profile.summary, wrap: true, spacing: 'Medium' },
          {
            type: 'FactSet',
            spacing: 'Medium',
            facts: [
              { title: 'Open Source', value: profile.openSourceSignal },
              { title: 'Communication', value: profile.communicationSignal ?? 'not assessed' },
              { title: 'GitHub', value: candidate.githubUrl ?? '—' },
              { title: 'Candidate ID', value: candidate.id },
            ]
          },
          ...(greenFlags ? [{
            type: 'TextBlock', text: '**Green Flags**', weight: 'Bolder', spacing: 'Medium'
          }, {
            type: 'TextBlock', text: greenFlags, wrap: true, color: 'Good'
          }] : []),
          ...(redFlags ? [{
            type: 'TextBlock', text: '**Watch Out**', weight: 'Bolder', spacing: 'Small'
          }, {
            type: 'TextBlock', text: redFlags, wrap: true, color: 'Warning'
          }] : []),
          {
            type: 'TextBlock',
            text: `**Recommended rounds:** ${(profile.recommendedRounds ?? []).join(', ')}`,
            wrap: true, spacing: 'Medium'
          },
        ],
        actions: [
          {
            type: 'Action.OpenUrl',
            title: '🐙 View GitHub',
            url: `https://github.com/${candidate.githubUrl?.replace('https://github.com/', '') ?? ''}`,
            isEnabled: !!candidate.githubUrl
          },
          {
            type: 'Action.OpenUrl',
            title: '📋 Generate Questions',
            url: `#`,
            // In production, this would deep-link to a Teams bot command
          }
        ]
      }
    }]
  };
}

function buildPrepCard(candidate, round, qSet) {
  const questionBlocks = (qSet.questions ?? []).flatMap((q, i) => [
    { type: 'TextBlock', text: `**Q${i + 1}. ${q.question}**`, wrap: true, spacing: i === 0 ? 'Medium' : 'Small' },
    { type: 'TextBlock', text: `_${q.rationale}_`, wrap: true, isSubtle: true, size: 'Small' },
    ...(q.followUps?.length ? [{ type: 'TextBlock', text: '→ ' + q.followUps.join('  →  '), wrap: true, size: 'Small' }] : []),
    ...(q.greenFlags?.length ? [{ type: 'TextBlock', text: `✅ ${q.greenFlags.join(' | ')}`, wrap: true, size: 'Small', color: 'Good' }] : []),
  ]);

  return {
    type: 'message',
    attachments: [{
      contentType: 'application/vnd.microsoft.card.adaptive',
      content: {
        $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
        type: 'AdaptiveCard',
        version: '1.4',
        body: [
          { type: 'TextBlock', text: `🎯 Interview Prep — ${round.toUpperCase()}`, weight: 'Bolder', size: 'Medium', color: 'Accent' },
          { type: 'TextBlock', text: `Candidate: **${candidate.name}** · ID: ${candidate.id}`, wrap: true },
          ...(qSet.openingNote ? [{ type: 'TextBlock', text: `📋 ${qSet.openingNote}`, wrap: true, spacing: 'Medium', isSubtle: true }] : []),
          ...(qSet.focusAreas?.length ? [{ type: 'TextBlock', text: `Focus: ${qSet.focusAreas.join(' · ')}`, wrap: true, size: 'Small' }] : []),
          ...questionBlocks,
          ...(qSet.closingNote ? [{ type: 'TextBlock', text: `🏁 ${qSet.closingNote}`, wrap: true, spacing: 'Medium', isSubtle: true }] : []),
        ]
      }
    }]
  };
}

function buildDebriefCard(candidate, debrief, flags) {
  const recColors = {
    hire: 'Good', 'strong-hire': 'Good',
    'no-hire': 'Attention', 'strong-no-hire': 'Attention',
    'needs-more-info': 'Warning'
  };
  const recEmojis = {
    hire: '✅', 'strong-hire': '🌟',
    'no-hire': '❌', 'strong-no-hire': '⛔',
    'needs-more-info': '🔵'
  };
  const rec   = debrief.recommendation ?? 'needs-more-info';
  const color = recColors[rec] ?? 'Default';
  const emoji = recEmojis[rec] ?? '❓';

  const splitBlocks = (debrief.splitAreas ?? []).flatMap(s => [
    { type: 'TextBlock', text: `**${s.area}**: ${s.views}`, wrap: true, size: 'Small' },
    { type: 'TextBlock', text: `→ Probe: "${s.suggestedProbe}"`, wrap: true, size: 'Small', isSubtle: true },
  ]);

  const flagBlocks = (flags ?? []).map(f => ({
    type: 'TextBlock', text: `🚩 ${f}`, wrap: true, size: 'Small', color: 'Warning'
  }));

  return {
    type: 'message',
    attachments: [{
      contentType: 'application/vnd.microsoft.card.adaptive',
      content: {
        $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
        type: 'AdaptiveCard',
        version: '1.4',
        body: [
          { type: 'TextBlock', text: `${emoji} Debrief — ${candidate.name}`, weight: 'Bolder', size: 'Large', color },
          { type: 'TextBlock', text: `${debrief.recommendation?.toUpperCase().replace(/-/g, ' ')} · confidence: ${debrief.confidence} · ${debrief.stats?.totalInterviewers} interviewers`, wrap: true },
          { type: 'TextBlock', text: debrief.hiringManagerNote, wrap: true, spacing: 'Medium' },
          ...(debrief.topStrengths?.length ? [
            { type: 'TextBlock', text: '**Top Strengths**', weight: 'Bolder', spacing: 'Medium' },
            { type: 'TextBlock', text: debrief.topStrengths.map(s => `✅ ${s}`).join('\n\n'), wrap: true, color: 'Good' },
          ] : []),
          ...(debrief.topConcerns?.length ? [
            { type: 'TextBlock', text: '**Top Concerns**', weight: 'Bolder', spacing: 'Small' },
            { type: 'TextBlock', text: debrief.topConcerns.map(c => `⚠️ ${c}`).join('\n\n'), wrap: true, color: 'Warning' },
          ] : []),
          ...(splitBlocks.length ? [
            { type: 'TextBlock', text: '⚡ Disagreements to Discuss', weight: 'Bolder', spacing: 'Medium' },
            ...splitBlocks,
          ] : []),
          ...(flagBlocks.length ? [
            { type: 'TextBlock', text: '🚩 AI Flags (things the panel might miss)', weight: 'Bolder', spacing: 'Medium' },
            ...flagBlocks,
          ] : []),
          ...(debrief.nextSteps?.length ? [
            { type: 'TextBlock', text: '**Next Steps**', weight: 'Bolder', spacing: 'Medium' },
            { type: 'TextBlock', text: debrief.nextSteps.map((s, i) => `${i + 1}. ${s}`).join('\n\n'), wrap: true },
          ] : []),
        ]
      }
    }]
  };
}

// ── HTTP ─────────────────────────────────────────────────────────────────

async function postCard(payload) {
  const url = WEBHOOK_URL;
  if (!url) {
    console.warn('[teams] TEAMS_WEBHOOK_URL not set — skipping Teams post');
    return { skipped: true };
  }

  const res = await fetch(url, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Teams webhook failed ${res.status}: ${body}`);
  }
  return { posted: true };
}
