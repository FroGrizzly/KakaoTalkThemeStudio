#!/usr/bin/env node
/**
 * Ensures every public theme in public/gallery-index.json has a dedicated
 * GitHub Issue labeled `theme-likes` in FroGrizzly/KakaoTalkThemeStudio so
 * online likes can be stored & aggregated natively via GitHub Issue Reactions.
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
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

if (!token) {
  console.log('ℹ️ GITHUB_TOKEN/GH_TOKEN이 없어 theme-likes 이슈 자동 생성을 건너뜁니다.');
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

function extractSlugFromIssue(issue) {
  const bodyMatch = /<!--\s*theme-like-slug:\s*([a-z0-9-]+)\s*-->/i.exec(issue.body || '');
  if (bodyMatch) return bodyMatch[1].toLowerCase();
  const titleMatch = /\(([a-z0-9-]+)\)\s*$/i.exec(issue.title || '');
  return titleMatch ? titleMatch[1].toLowerCase() : null;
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
        description: '갤러리 테마 온라인 좋아요(리액션) 집계용 이슈',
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
  for (const theme of themes) {
    if (theme.hidden || (theme.visibility && theme.visibility !== 'public')) continue;
    const slug = String(theme.slug || '').toLowerCase();
    if (!slug || bySlug.has(slug)) continue;

    const galleryUrl = `https://frogrizzly.github.io/KakaoTalkThemeStudio/?theme=${encodeURIComponent(slug)}`;
    const body = [
      `<!-- theme-like-slug:${slug} -->`,
      `## ❤️ ${theme.name}`,
      '',
      '이 이슈에 **❤️ (Heart)** 또는 **👍 (+1)** 리액션을 남기면 **테마 공방 갤러리**의 온라인 좋아요 수에 실시간으로 반영됩니다.',
      '',
      `- **테마 갤러리에서 보기**: ${galleryUrl}`,
      `- **테마 저장소**: ${theme.repoUrl}`,
      `- **테마 ID**: \`${theme.themeId}\``,
      '',
      '> 이 이슈는 GitHub 네이티브 온라인 좋아요 집계를 위해 자동 생성되었습니다.',
    ].join('\n');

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
  }

  console.log(`✓ theme-likes 이슈 동기화 완료 (기존 ${bySlug.size}건 · 신규 ${created}건)`);
}

main().catch((err) => {
  console.error('❌ ensure-like-issues 실패:', err);
  process.exit(1);
});
