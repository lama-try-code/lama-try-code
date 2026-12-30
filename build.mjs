// Draws the profile cards from live GitHub data. Run: GH_TOKEN=... node build.mjs
import { mkdirSync, writeFileSync } from 'node:fs';

const LOGIN = 'lama-try-code';
const CARDS = [
  { repo: 'lama-try-code/sre-agent', text: ['Takes an alert, gathers evidence and', 'writes a triage report with citations.'], tags: ['LangGraph', 'Ollama'] },
  { repo: 'lama-try-code/rag-api', text: ['A small RAG service that runs entirely', 'on your machine, with no API keys.'], tags: ['FastAPI', 'ChromaDB', 'Ollama'] },
  { repo: 'orchid-lab/orchid-lab-be', text: ['Back end of a team-built system for', 'orchid tissue culture labs.'], tags: ['.NET'] },
  { repo: 'orchid-lab/orchid-lab-fe', text: ['Front end of the same Orchid Lab', 'management system.'], tags: ['React'] },
];
const THEMES = {
  dark: { card: '#0d1117', line: '#30363d', fg: '#e6edf3', dim: '#9198a1', link: '#4493f8', heat: ['#1c2129', '#1f3a5f', '#2f5d9b', '#5b8fd6', '#a5c8fb'] },
  light: { card: '#ffffff', line: '#d1d9e0', fg: '#1f2328', dim: '#59636e', link: '#0969da', heat: ['#ebedf0', '#c4dcfa', '#86b6f0', '#3f82d6', '#0a4a9e'] },
};

const repoFields = 'nameWithOwner isFork primaryLanguage{name color} languages(first:20){edges{size node{name color}}}';
const query = `{user(login:"${LOGIN}"){createdAt followers{totalCount}
  repositories(first:100,ownerAffiliations:OWNER,privacy:PUBLIC){totalCount nodes{${repoFields}}}
  contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date weekday contributionCount contributionLevel}}}}}
  ${CARDS.map((c, i) => `c${i}:repository(owner:"${c.repo.split('/')[0]}",name:"${c.repo.split('/')[1]}"){${repoFields}}`).join('\n')}}`;
const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, 'User-Agent': 'profile-cards' },
  body: JSON.stringify({ query }),
});
const { data, errors } = await res.json();
if (!data?.user || errors) throw new Error(`GitHub API ${res.status}: ${JSON.stringify(errors)}`);
const { user } = data;
const cards = CARDS.map((c, i) => ({ ...c, lang: data[`c${i}`].primaryLanguage }));

// Forks are other people's code, so only own repos and the featured team repos count.
const repos = new Map([...user.repositories.nodes.filter((r) => !r.isFork), ...CARDS.map((_, i) => data[`c${i}`])].map((r) => [r.nameWithOwner, r]));
const bytes = {};
for (const r of repos.values()) for (const { size, node } of r.languages.edges) (bytes[node.name] ??= { ...node, size: 0 }).size += size;
const total = Object.values(bytes).reduce((sum, l) => sum + l.size, 0);
const langs = Object.values(bytes).sort((a, b) => b.size - a.size).slice(0, 5).map((l) => ({ ...l, share: l.size / total }));

const calendar = user.contributionsCollection.contributionCalendar;
const years = Math.floor((Date.now() - new Date(user.createdAt)) / 31557600000);
const LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const text = (x, y, s, fill, size, more = '') => `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" ${more}>${esc(s)}</text>`;
const box = (x, y, w, h, t) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="8" fill="${t.card}" stroke="${t.line}"/>`;
const svg = (w, h, title, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" font-family="-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"><title>${esc(title)}</title>${body}</svg>\n`;

function overview(t) {
  const bold = 'font-weight="600"';
  let out = '';
  [[user.repositories.totalCount, 'PUBLIC REPOS'], [calendar.totalContributions, 'CONTRIBUTIONS'], [user.followers.totalCount, 'FOLLOWERS'], [years, 'YEARS ON GITHUB']].forEach(([n, label], i) => {
    const x = i * 212;
    out += box(x, 0, 204, 84, t) + text(x + 102, 42, n, t.fg, 26, `text-anchor="middle" ${bold}`) + text(x + 102, 64, label, t.dim, 11, 'text-anchor="middle" letter-spacing=".5"');
  });

  out += text(0, 120, 'Contributions', t.fg, 16, bold) + text(840, 120, `${calendar.totalContributions} in the last year`, t.dim, 12, 'text-anchor="end"') + box(0, 134, 840, 142, t);
  let month = '';
  calendar.weeks.forEach(({ contributionDays: days }, w) => {
    const x = 18 + w * 15.2;
    const name = new Date(days[0].date).toLocaleString('en', { month: 'short', timeZone: 'UTC' });
    // The first column is usually a partial month, so its label would collide with the next one.
    if (name !== month && w > 0 && w < 51) out += text(x, 154, name, t.dim, 10);
    month = name;
    for (const d of days) out += `<rect x="${x.toFixed(1)}" y="${162 + d.weekday * 15}" width="12" height="12" rx="2.5" fill="${t.heat[LEVELS.indexOf(d.contributionLevel)]}"/>`;
  });

  out += text(0, 312, 'Tech stack & languages', t.fg, 16, bold) + box(0, 326, 414, 150, t) + box(426, 326, 414, 150, t) + text(18, 352, 'TOOLS I USE', t.dim, 11, 'letter-spacing=".5"');
  let px = 18;
  let py = 364;
  for (const tool of ['.NET', 'FastAPI', 'LangGraph', 'PostgreSQL', 'Redis', 'RabbitMQ', 'Docker', 'Kubernetes', 'Terraform', 'AWS', 'GitHub Actions', 'GitLab CI', 'Datadog']) {
    const w = Math.round(tool.length * 6.6 + 22);
    if (px + w > 400) { px = 18; py += 27; }
    out += `<rect x="${px}" y="${py}" width="${w}" height="21" rx="10.5" fill="none" stroke="${t.line}"/>` + text(px + w / 2, py + 14.5, tool, t.fg, 11.5, 'text-anchor="middle"');
    px += w + 6;
  }
  const C = 2 * Math.PI * 42;
  let offset = 0;
  langs.forEach((l, i) => {
    out += `<circle cx="496" cy="401" r="42" fill="none" stroke="${l.color}" stroke-width="16" stroke-dasharray="${l.share * C} ${C}" stroke-dashoffset="${-offset * C}" transform="rotate(-90 496 401)"/>`;
    offset += l.share;
    const y = 358 + i * 24;
    out += `<circle cx="576" cy="${y - 4}" r="5" fill="${l.color}"/>` + text(590, y, l.name, t.fg, 13) + text(822, y, `${Math.round(l.share * 100)}%`, t.dim, 13, 'text-anchor="end"');
  });
  return svg(840, 477, `${LOGIN}: GitHub activity and languages`, out);
}

function card(c, t) {
  let out = box(0, 0, 414, 124, t) + text(18, 32, c.repo.split('/')[1], t.link, 16, 'font-weight="600"');
  out += `<text x="396" y="31" fill="${t.dim}" font-size="12" text-anchor="end"><tspan fill="${c.lang.color}">●</tspan> ${esc(c.lang.name)}</text>`;
  c.text.forEach((line, i) => { out += text(18, 56 + i * 18, line, t.fg, 13); });
  return svg(414, 124, c.repo, out + text(18, 106, c.tags.join('  ·  '), t.dim, 12));
}

mkdirSync('assets', { recursive: true });
for (const [name, t] of Object.entries(THEMES)) {
  writeFileSync(`assets/overview-${name}.svg`, overview(t));
  for (const c of cards) writeFileSync(`assets/${c.repo.split('/')[1]}-${name}.svg`, card(c, t));
}
console.log(langs.map((l) => `${l.name} ${Math.round(l.share * 100)}%`).join(', '));
