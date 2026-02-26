// src/github.mjs — GitHub profile + repository analysis via REST API

const GH_API = 'https://api.github.com';
const TOKEN  = process.env.GITHUB_TOKEN ?? '';

const headers = {
  'Accept':              'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  ...(TOKEN ? { 'Authorization': `Bearer ${TOKEN}` } : {}),
};

/**
 * Fetch and analyze a GitHub user's profile.
 * Returns a structured summary ready for Claude profiling.
 */
export async function analyzeGitHub(usernameOrUrl) {
  const username = extractUsername(usernameOrUrl);

  const [user, repos, events] = await Promise.all([
    ghGet(`/users/${username}`),
    ghGet(`/users/${username}/repos?sort=updated&per_page=30`),
    ghGet(`/users/${username}/events/public?per_page=30`).catch(() => []),
  ]);

  const topRepos = (repos ?? [])
    .filter(r => !r.fork)
    .sort((a, b) => b.stargazers_count - a.stargazers_count)
    .slice(0, 8);

  // Language distribution
  const langCounts = {};
  for (const r of topRepos) {
    if (r.language) langCounts[r.language] = (langCounts[r.language] ?? 0) + 1;
  }
  const topLanguages = Object.entries(langCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([lang]) => lang);

  // Contribution signals
  const totalStars   = topRepos.reduce((s, r) => s + r.stargazers_count, 0);
  const recentPushes = (events ?? []).filter(e => e.type === 'PushEvent').length;
  const prEvents     = (events ?? []).filter(e => e.type === 'PullRequestEvent').length;
  const reviewEvents = (events ?? []).filter(e => e.type === 'PullRequestReviewEvent').length;

  // Account age in years
  const joinedYear = new Date(user.created_at).getFullYear();
  const yearsActive = new Date().getFullYear() - joinedYear;

  const repoSummaries = topRepos.slice(0, 5).map(r => ({
    name:        r.name,
    description: r.description?.slice(0, 100) ?? '',
    stars:       r.stargazers_count,
    language:    r.language ?? 'unknown',
    updatedAt:   r.updated_at?.slice(0, 10),
    topics:      r.topics?.slice(0, 5) ?? [],
  }));

  return {
    username,
    name:           user.name ?? username,
    bio:            user.bio ?? '',
    company:        user.company ?? '',
    location:       user.location ?? '',
    publicRepos:    user.public_repos,
    followers:      user.followers,
    following:      user.following,
    yearsActive,
    joinedYear,
    topLanguages,
    totalStars,
    recentPushes,
    prActivity:     prEvents,
    reviewActivity: reviewEvents,
    topRepos:       repoSummaries,
    profileUrl:     `https://github.com/${username}`,
  };
}

// ── helpers ───────────────────────────────────────────────────────────────

function extractUsername(input) {
  if (!input.includes('/')) return input.trim();
  const m = input.match(/github\.com\/([^/\s]+)/);
  if (m) return m[1];
  return input.trim().split('/').pop() ?? input.trim();
}

async function ghGet(path) {
  const res = await fetch(`${GH_API}${path}`, { headers });
  if (!res.ok) {
    if (res.status === 404) throw new Error(`GitHub: not found — ${path}`);
    if (res.status === 403) throw new Error('GitHub: rate limited. Set GITHUB_TOKEN env var.');
    throw new Error(`GitHub API error ${res.status}: ${path}`);
  }
  return res.json();
}

/** Format GitHub analysis as a human-readable text block for Claude */
export function githubToText(gh) {
  const lines = [
    `GitHub: ${gh.profileUrl}`,
    `Name: ${gh.name}${gh.company ? ` · ${gh.company}` : ''}`,
    `Bio: ${gh.bio || '(none)'}`,
    `Active since: ${gh.joinedYear} (${gh.yearsActive} years)`,
    `Public repos: ${gh.publicRepos} · Followers: ${gh.followers} · Total stars: ${gh.totalStars}`,
    `Top languages: ${gh.topLanguages.join(', ') || 'none detected'}`,
    `Recent activity (last 30 events): ${gh.recentPushes} pushes, ${gh.prActivity} PRs, ${gh.reviewActivity} reviews`,
    '',
    'Top repositories:',
    ...gh.topRepos.map(r =>
      `  ★${r.stars}  ${r.name} (${r.language}) — ${r.description || 'no description'}` +
      (r.topics.length ? ` [${r.topics.join(', ')}]` : '')
    ),
  ];
  return lines.join('\n');
}
