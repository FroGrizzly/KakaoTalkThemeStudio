#!/usr/bin/env node
/**
 * Extracts a GitHub repository from a theme-submission issue body (or direct CLI arg),
 * inserts the canonical sorted `.git` URL into registry/themes.json, and emits JSON metadata.
 *
 * Usage:
 *   REPO_INPUT="owner/repo" node scripts/register-theme-from-issue.mjs
 *   ISSUE_BODY="..." node scripts/register-theme-from-issue.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const registryPath = resolve(rootDir, 'registry/themes.json');

export function extractGithubRepoFromText(text) {
  if (!text || typeof text !== 'string') return null;

  // Prefer explicit section under "### 테마 저장소 주소" from GitHub Issue Form
  const sectionMatch = text.match(/###\s*테마 저장소 주소\s*\n+([^\n]+)/i);
  const candidate = (sectionMatch ? sectionMatch[1] : text).trim();

  // Match full GitHub URL first
  const urlMatch = candidate.match(/https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:[/?#\s]|$)/i);
  if (urlMatch) {
    return {
      owner: urlMatch[1],
      repo: urlMatch[2].replace(/\.git$/i, ''),
    };
  }

  // Fallback to owner/repo shorthand
  const shortMatch = candidate.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/);
  if (shortMatch) {
    return {
      owner: shortMatch[1],
      repo: shortMatch[2].replace(/\.git$/i, ''),
    };
  }

  return null;
}

export function insertRepoIntoRegistryList(currentList, owner, repo) {
  const canonicalUrl = `https://github.com/${owner}/${repo}.git`;
  const lower = canonicalUrl.toLowerCase();
  const exists = currentList.some((u) => typeof u === 'string' && u.toLowerCase() === lower);
  if (exists) {
    return { alreadyExists: true, canonicalUrl, nextList: currentList };
  }
  const nextList = [...currentList, canonicalUrl].sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase()),
  );
  return { alreadyExists: false, canonicalUrl, nextList };
}

const isDirectRun =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const rawInput = (process.env.REPO_INPUT || process.env.ISSUE_BODY || process.argv[2] || '').trim();
  const parsed = extractGithubRepoFromText(rawInput);
  if (!parsed) {
    console.error('ERROR: 유효한 GitHub 저장소 주소(https://github.com/owner/repo 또는 owner/repo)를 찾지 못했습니다.');
    process.exit(1);
  }

  const current = JSON.parse(readFileSync(registryPath, 'utf8'));
  const { alreadyExists, canonicalUrl, nextList } = insertRepoIntoRegistryList(
    current,
    parsed.owner,
    parsed.repo,
  );

  if (!alreadyExists) {
    writeFileSync(registryPath, `${JSON.stringify(nextList, null, 2)}\n`, 'utf8');
  }

  console.log(
    JSON.stringify({
      owner: parsed.owner,
      repo: parsed.repo,
      fullName: `${parsed.owner}/${parsed.repo}`,
      canonicalUrl,
      alreadyExists,
    }),
  );
}
