#!/usr/bin/env node
/**
 * Ensures every public theme in public/gallery-index.json has a dedicated
 * GitHub Issue labeled `theme-likes` in FroGrizzly/KakaoTalkThemeStudio, and
 * archives live anonymous web-like PN-counter snapshots into each Issue body
 * so GitHub acts as the permanent ledger alongside GitHub Reactions & Stars.
 *
 * Usage:
 *   GH_TOKEN=... node scripts/ensure-like-issues.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const indexPath = resolve(rootDir, 'public/gallery-index.json');

const STUDIO_REPO = process.env.LIKES_REPO || 'FroGrizzly/KakaoTalkThemeStudio';
const LIKE_LABEL = 'theme-likes';
const ANON_COUNTER_BASE = 'https://abacus.jasoncameron.dev';
const ANON_COUNTER_NAMESPACE = 'frogrizzly-kts-likes-v1';
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

if (!token) {
  console.log('ℹ️ GITHUB_TOKEN/GH_TOKEN이 없어 theme-likes 이슈 자동 생성·아카이브를 건너뜁니다.');
  process.exit(0);
}

const headers = {
  'User-Agent': 'KakaoTalkThemeStudio-CI/1.0',
  Accept: 'application/vnd.github+json',
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
};

async function gh(path, init = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers || {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`GitHub API ${init.method || 'GET'} ${path} failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return res.json();
}

function buildAnonKey(slug, direction) {
  const clean = String(slug || '')
    .toLowerCase()
    .replace(/^frogrizzly-kakaotalktheme-/, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${clean.slice(0, 50) || 'theme'}-${direction}`;
}

async function readCounterKey(key) {
  try {
    const res = await fetch(
      `${ANON_COUNTER_BASE}/get/${encodeURIComponent(ANON_COUNTER_NAMESPACE)}/${encodeURIComponent(key)}`,
      { headers: { 'User-Agent': 'KakaoTalkThemeStudio-CI/1.0' } },
    );
    if (res.status === 404) return { ok: true, value: 0 };
    if (!res.ok) return { ok: false, value: 0 };
    const data = await res.json();
    const v = Number(data?.value ?? 0);
    return { ok: true, value: Number.isFinite(v) && v > 0 ? Math.floor(v) : 0 };
  } catch {
    return { ok: false, value: 0 };
  }
}

async function readAnonSnapshot(slug) {
  const up = await readCounterKey(buildAnonKey(slug, 'u'));
  if (!up.ok) return null;
  if (up.value === 0) return { up: 0, down: 0, net: 0 };
  const down = await readCounterKey(buildAnonKey(slug, 'd'));
  if (!down.ok) return null;
  return { up: up.value, down: down.value, net: Math.max(0, up.value - down.value) };
}

function extractSlugFromIssue(issue) {
  const bodyMatch = /<!--\s*theme-like-slug:\s*([a-z0-9-]+)\s*-->/i.exec(issue.body || '');
  if (bodyMatch) return bodyMatch[1].toLowerCase();
  const titleMatch = /\(([a-z0-9-]+)\)\s*$/i.exec(issue.title || '');
  return titleMatch ? titleMatch[1].toLowerCase() : null;
}

function extractArchivedSnapshot(body) {
  const match = /<!--\s*theme-like-anon-snapshot:\s*(\{[^}]+\})\s*-->/i.exec(body || '');
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function upsertSnapshotInBody(body, snap) {
  const marker = `<!-- theme-like-anon-snapshot:${JSON.stringify({
    up: snap.up,
    down: snap.down,
    net: snap.net,
    updatedAt: new Date().toISOString().slice(0, 10),
  })} -->`;
  const re = /<!--\s*theme-like-anon-snapshot:\s*\{[^}]+\}\s*-->/i;
  if (re.test(body || '')) {
    return (body || '').replace(re, marker);
  }
  return `${(body || '').trimEnd()}\n\n${marker}\n`;
}

async function ensureLabel() {
  try {
    await gh(`/repos/${STUDIO_REPO}/labels/${encodeURIComponent(LIKE_LABEL)}`);
  } catch {
    await gh(`/repos/${STUDIO_REPO}/labels`, {
      method: 'POST',
      body: JSON.stringify({
        name: LIKE_LABEL,
        color: 'D93F6E',
        description: '갤러리 테마 온라인 좋아요(리액션·웹 집계 아카이브)용 이슈',
      }),
    });
    console.log(`✓ 라벨 생성 완료: ${LIKE_LABEL}`);
  }
}

async function main() {
  await ensureLabel();

  const existingIssues = await gh(
    `/repos/${STUDIO_REPO}/issues?labels=${encodeURIComponent(LIKE_LABEL)}&state=open&per_page=100`,
  );
  const bySlug = new Map();
  for (const issue of existingIssues) {
    if (issue.pull_request) continue;
    const slug = extractSlugFromIssue(issue);
    if (slug && !bySlug.has(slug)) bySlug.set(slug, issue);
  }

  const index = JSON.parse(readFileSync(indexPath, 'utf8'));
  const themes = Array.isArray(index.themes) ? index.themes : [];

  let created = 0;
  let archived = 0;
  for (const theme of themes) {
    if (theme.hidden || (theme.visibility && theme.visibility !== 'public')) continue;
    const slug = String(theme.slug || '').toLowerCase();
    if (!slug) continue;

    const liveAnon = await readAnonSnapshot(slug);
    const existing = bySlug.get(slug);

    if (!existing) {
      const galleryUrl = `https://frogrizzly.github.io/KakaoTalkThemeStudio/?theme=${encodeURIComponent(slug)}`;
      let body = [
        `<!-- theme-like-slug:${slug} -->`,
        `## ❤️ ${theme.name}`,
        '',
        '이 이슈에 **❤️ (Heart)** 또는 **👍 (+1)** 리액션을 남기면 **테마 공방 갤러리**의 온라인 좋아요 수에 실시간으로 반영됩니다.',
        '',
        `- **테마 갤러리에서 보기**: ${galleryUrl}`,
        `- **테마 저장소**: ${theme.repoUrl}`,
        `- **테마 ID**: \`${theme.themeId}\``,
        '',
        '> 이 이슈는 GitHub 네이티브 온라인 좋아요 집계 및 비로그인 웹 좋아요 아카이브를 위해 자동 관리됩니다.',
      ].join('\n');
      if (liveAnon && liveAnon.net > 0) {
        body = upsertSnapshotInBody(body, liveAnon);
      }

      const issue = await gh(`/repos/${STUDIO_REPO}/issues`, {
        method: 'POST',
        body: JSON.stringify({
          title: `[좋아요] ${theme.name} (${slug})`,
          body,
          labels: [LIKE_LABEL],
        }),
      });
      created += 1;
      console.log(`✓ 좋아요 이슈 생성 #${issue.number}: ${theme.name} (${slug})`);
      continue;
    }

    if (liveAnon) {
      const prev = extractArchivedSnapshot(existing.body);
      const changed = !prev || prev.up !== liveAnon.up || prev.down !== liveAnon.down || prev.net !== liveAnon.net;
      if (changed && (liveAnon.up > 0 || prev !== null)) {
        const nextBody = upsertSnapshotInBody(existing.body || '', liveAnon);
        await gh(`/repos/${STUDIO_REPO}/issues/${existing.number}`, {
          method: 'PATCH',
          body: JSON.stringify({ body: nextBody }),
        });
        archived += 1;
        console.log(`✓ 웹 좋아요 아카이브 반영 #${existing.number}: ${slug} (net=${liveAnon.net})`);
      }
    }
  }

  console.log(`✓ theme-likes 이슈 동기화 완료 (기존 ${bySlug.size}건 · 신규 ${created}건 · 아카이브 갱신 ${archived}건)`);
}

main().catch((err) => {
  console.error('❌ ensure-like-issues 실패:', err);
  process.exit(1);
});
