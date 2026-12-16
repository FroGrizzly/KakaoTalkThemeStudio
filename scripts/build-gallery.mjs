#!/usr/bin/env node
/**
 * SPI-inspired Static Theme Gallery Index Builder & PR Validator.
 *
 * Usage:
 *   node scripts/build-gallery.mjs --validate-only   # PR check (list lint + remote validation)
 *   node scripts/build-gallery.mjs                   # Build public/gallery-index.json
 *   node scripts/build-gallery.mjs --strict          # Fail on any theme error
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const registryPath = resolve(rootDir, 'registry/themes.json');
const outputPath = resolve(rootDir, 'public/gallery-index.json');

const args = new Set(process.argv.slice(2));
const validateOnly = args.has('--validate-only');
const strict = args.has('--strict') || validateOnly;

const githubToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

function apiHeaders() {
  const h = {
    'User-Agent': 'KakaoTalkThemeStudio-CI/1.0',
    Accept: 'application/vnd.github+json',
  };
  if (githubToken) h.Authorization = `Bearer ${githubToken}`;
  return h;
}

async function fetchJsonOrNull(url, useApiHeaders = false) {
  try {
    const res = await fetch(url, {
      headers: useApiHeaders ? apiHeaders() : { 'User-Agent': 'KakaoTalkThemeStudio-CI/1.0' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// Latest commit date touching the shipped theme files. README or manifest edits don't count,
// so the gallery "UP" badge only lights up when the theme itself changed.
async function themeFilesUpdatedAt(fullName, branch, paths) {
  const dates = [];
  for (const path of paths) {
    const commits = await fetchJsonOrNull(
      `https://api.github.com/repos/${fullName}/commits?sha=${encodeURIComponent(branch)}&path=${encodeURIComponent(path)}&per_page=1`,
      true,
    );
    const date = Array.isArray(commits) ? commits[0]?.commit?.committer?.date : undefined;
    if (date) dates.push(date);
  }
  return dates.sort().at(-1);
}

async function urlExists(url) {
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      headers: { 'User-Agent': 'KakaoTalkThemeStudio-CI/1.0' },
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function discoverKthemePath(fullName, branch) {
  for (const dir of ['ios', '']) {
    const items = await fetchJsonOrNull(
      `https://api.github.com/repos/${fullName}/contents/${dir}?ref=${encodeURIComponent(branch)}`,
      true,
    );
    if (!Array.isArray(items)) continue;
    const found = items.find(
      (it) => it.type === 'file' && typeof it.name === 'string' && it.name.toLowerCase().endsWith('.ktheme'),
    );
    if (found) return found.path;
  }
  return null;
}

const rawRegistry = JSON.parse(readFileSync(registryPath, 'utf8'));

const server = await createServer({
  root: rootDir,
  logLevel: 'silent',
  server: { middlewareMode: true },
});

try {
  const { validateRegistryList } = await server.ssrLoadModule('/src/core/galleryTypes.ts');
  const { importKthemeFromBytes } = await server.ssrLoadModule('/src/core/packagers.ts');
  const { validateAndroidColorsXml, validateArchiveBytes, validateThemeProject } = await server.ssrLoadModule('/src/core/validator.ts');

  // 1. Validate registry/themes.json formatting, sorting, uniqueness (SPI PackageList rules)
  const listCheck = validateRegistryList(rawRegistry);
  if (!listCheck.valid) {
    console.error('❌ registry/themes.json 검증 실패:');
    for (const err of listCheck.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log(`✓ registry/themes.json 문법·정렬·중복 검사 통과 (${listCheck.entries.length}개 리포)`);

  const STUDIO_REPO = process.env.LIKES_REPO || 'FroGrizzly/KakaoTalkThemeStudio';
  const ANON_COUNTER_BASE = 'https://abacus.jasoncameron.dev';
  const ANON_COUNTER_NAMESPACE = 'frogrizzly-kts-likes-v1';

  const buildAnonKey = (slug, dir) => {
    const clean = String(slug || '')
      .toLowerCase()
      .replace(/^frogrizzly-kakaotalktheme-/, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return `${clean.slice(0, 50) || 'theme'}-${dir}`;
  };

  const fetchAnonNet = async (slug) => {
    const readKey = async (key) => {
      try {
        const res = await fetch(
          `${ANON_COUNTER_BASE}/get/${encodeURIComponent(ANON_COUNTER_NAMESPACE)}/${encodeURIComponent(key)}`,
          { headers: { 'User-Agent': 'KakaoTalkThemeStudio-CI/1.0' } },
        );
        if (res.status === 404) return 0;
        if (!res.ok) return null;
        const d = await res.json();
        const v = Number(d?.value ?? 0);
        return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
      } catch {
        return null;
      }
    };
    const up = await readKey(buildAnonKey(slug, 'u'));
    if (up === null) return null;
    if (up === 0) return 0;
    const down = await readKey(buildAnonKey(slug, 'd'));
    if (down === null) return null;
    return Math.max(0, up - down);
  };

  const rawLikeIssues = await fetchJsonOrNull(
    `https://api.github.com/repos/${STUDIO_REPO}/issues?labels=theme-likes&state=open&per_page=100`,
    true,
  );
  const likeIssuesBySlug = new Map();
  if (Array.isArray(rawLikeIssues)) {
    for (const issue of rawLikeIssues) {
      if (issue?.pull_request) continue;
      const bodyMatch = /<!--\s*theme-like-slug:\s*([a-z0-9-]+)\s*-->/i.exec(issue?.body || '');
      const titleMatch = /\(([a-z0-9-]+)\)\s*$/i.exec(issue?.title || '');
      const issueSlug = (bodyMatch?.[1] || titleMatch?.[1] || '').toLowerCase();
      if (!issueSlug || likeIssuesBySlug.has(issueSlug)) continue;
      const reactions = Number(issue?.reactions?.heart ?? 0) + Number(issue?.reactions?.['+1'] ?? 0);
      let archivedAnon = 0;
      const snapMatch = /<!--\s*theme-like-anon-snapshot:\s*(\{[^}]+\})\s*-->/i.exec(issue?.body || '');
      if (snapMatch) {
        try {
          const parsed = JSON.parse(snapMatch[1]);
          const n = Number(parsed?.net ?? 0);
          if (Number.isFinite(n) && n > 0) archivedAnon = Math.floor(n);
        } catch {
          // ignore malformed marker
        }
      }
      likeIssuesBySlug.set(issueSlug, {
        issueNumber: issue.number,
        issueUrl: issue.html_url,
        reactions,
        archivedAnon,
      });
    }
  }

  const themes = [];
  let fatalErrors = 0;

  for (const entry of listCheck.entries) {
    const { owner, repo, fullName } = entry;
    console.log(`\n→ 처리 중: ${fullName}`);

    // Fetch GitHub repo info (default branch, updated_at, description, private flag)
    const repoMeta = await fetchJsonOrNull(`https://api.github.com/repos/${fullName}`, true);
    if (repoMeta?.private === true) {
      console.log(`  🔒 비공개(private) 저장소이므로 공개 갤러리에서 숨김 처리합니다: ${fullName}`);
      continue;
    }
    const branch = repoMeta?.default_branch || 'main';
    // Resolve latest commit SHA so raw.githubusercontent.com never serves stale branch CDN cache
    const latestCommit = await fetchJsonOrNull(
      `https://api.github.com/repos/${fullName}/commits/${encodeURIComponent(branch)}`,
      true,
    );
    const rawRef = latestCommit?.sha || branch;
    const rawBase = `https://raw.githubusercontent.com/${fullName}/${rawRef}`;

    // Read theme-manifest.json if provided
    const manifest = await fetchJsonOrNull(`${rawBase}/theme-manifest.json`, false);
    if (manifest?.visibility === 'private' || manifest?.hidden === true) {
      console.log(`  🔒 매니페스트 비공개/숨김 설정으로 공개 갤러리에서 제외합니다: ${fullName}`);
      continue;
    }
    if (!repoMeta && !manifest) {
      console.log(`  🔒 공개 접근 불가 저장소(비공개 추정)이므로 갤러리에서 숨김 처리합니다: ${fullName}`);
      continue;
    }
    const kthemePath = manifest?.kthemePath || (await discoverKthemePath(fullName, branch));

    if (!kthemePath) {
      console.error(`  ❌ ${fullName}: theme-manifest.json 또는 .ktheme 파일을 찾을 수 없습니다.`);
      fatalErrors += 1;
      continue;
    }

    const cleanKthemePath = kthemePath.replace(/^\/+/, '');
    const kthemeRaw = `${rawBase}/${cleanKthemePath}`;
    const kthemeRes = await fetch(kthemeRaw, {
      headers: { 'User-Agent': 'KakaoTalkThemeStudio-CI/1.0' },
    });
    if (!kthemeRes.ok) {
      console.error(`  ❌ ${fullName}: ${kthemeRaw} 다운로드 실패 (HTTP ${kthemeRes.status})`);
      fatalErrors += 1;
      continue;
    }

    const kthemeBytes = new Uint8Array(await kthemeRes.arrayBuffer());
    const fileName = cleanKthemePath.split('/').pop() || `${repo}.ktheme`;
    const [report, parsedProject] = await Promise.all([
      validateArchiveBytes(fileName, kthemeBytes),
      importKthemeFromBytes(kthemeBytes),
    ]);
    const liveReport = validateThemeProject(parsedProject);
    const ratios = report.iosInputContrast ?? {};
    const required = ['off', 'blend', 'glass'];
    if (parsedProject.assets.chatBgImage || ratios.keyboard != null) required.push('keyboard', 'bottom');
    if (required.some(key => !Number.isFinite(ratios[key]) || !Number.isFinite(liveReport.iosInputContrast?.[key]))) {
      console.error(`  ❌ ${fullName} 입력창 대비 검사에 필요한 색상 또는 배경 표본이 없습니다.`);
      fatalErrors++;
      continue;
    }
    console.log('  iOS 입력창 예상 대비', required.map(key => `${key} ${ratios[key].toFixed(2)}:1`).join(' · '));
    // Check Android project & splash presence
    const androidDir = (manifest?.androidDir || 'android').replace(/^\/+|\/+$/g, '');
    const hasAndroid = await urlExists(`${rawBase}/${androidDir}/app/src/main/AndroidManifest.xml`);
    const androidIssues = [];
    if (hasAndroid || manifest?.androidDir) {
      const paths = ['theme', 'res'].map(dir => `${androidDir}/app/src/main/${dir}/values/colors.xml`);
      for (const path of paths) {
        const response = await fetch(`${rawBase}/${path}`);
        if (response.ok) {
          validateAndroidColorsXml(await response.text(), path, androidIssues);
          break;
        }
        if (response.status !== 404 || path === paths.at(-1)) {
          throw new Error(`${fullName}: Android colors.xml 확인 실패 (${response.status})`);
        }
      }
    }
    const issues = [...report.issues, ...liveReport.issues, ...androidIssues];
    const totalErrors = issues.filter(i => i.severity === 'error').length;
    const totalWarnings = issues.filter(i => i.severity === 'warning').length;

    console.log(
      `  ✓ iOS .ktheme 검증: 아카이브(오류 ${report.summary.errors}/경고 ${report.summary.warnings}/통과 ${report.summary.passedChecks}) · 스튜디오(오류 ${liveReport.summary.errors}/경고 ${liveReport.summary.warnings}/통과 ${liveReport.summary.passedChecks}) (${(
        kthemeBytes.byteLength / 1024 / 1024
      ).toFixed(2)} MB)`,
    );

    if (totalErrors > 0 || (strict && totalWarnings > 0)) {
      console.error(`  ❌ ${fullName}: 검증 오류 ${totalErrors}건 / 경고 ${totalWarnings}건`);
      for (const issue of issues.filter(
        (i) => i.severity === 'error' || (strict && i.severity === 'warning'),
      )) {
        console.error(`     - [${issue.severity.toUpperCase()}] ${issue.title}: ${issue.detail}`);
      }
      fatalErrors += 1;
      continue;
    }

    const splashCandidate =
      manifest?.androidSplashPath ||
      `${androidDir}/app/src/main/theme/drawable-xxhdpi/theme_splash_image.png`;
    const hasSplash = hasAndroid && (await urlExists(`${rawBase}/${splashCandidate.replace(/^\/+/, '')}`));

    const rawPreview = (rel) => (rel ? `${rawBase}/${rel.replace(/^\/+/, '')}` : undefined);
    const creditsPath = manifest?.creditsPath || 'CREDITS.md';
    const hasCredits = await urlExists(`${rawBase}/${creditsPath.replace(/^\/+/, '')}`);

    const slug = `${owner}-${repo}`
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');

    const themeUpdatedAt = await themeFilesUpdatedAt(fullName, rawRef, [
      cleanKthemePath,
      ...(hasAndroid ? [`${androidDir}/app/src/main/theme`] : []),
    ]);

    const likeIssue = likeIssuesBySlug.get(slug);
    const stars = Number(repoMeta?.stargazers_count ?? 0);
    const reactions = Number(likeIssue?.reactions ?? 0);
    const liveAnon = await fetchAnonNet(slug);
    const anon = liveAnon !== null ? liveAnon : Number(likeIssue?.archivedAnon ?? 0);
    const likes = {
      ...(likeIssue?.issueNumber ? { issueNumber: likeIssue.issueNumber } : {}),
      ...(likeIssue?.issueUrl ? { issueUrl: likeIssue.issueUrl } : {}),
      reactions,
      stars,
      anon,
      total: reactions + stars + anon,
    };

    themes.push({
      slug,
      repo: fullName,
      repoUrl: `https://github.com/${fullName}`,
      branch,
      visibility: 'public',
      name: manifest?.name || parsedProject.meta.name || repo,
      summary: manifest?.summary || repoMeta?.description || `${parsedProject.meta.name} 카카오톡 테마`,
      author: parsedProject.meta.author || owner,
      themeId: parsedProject.meta.themeId,
      version: parsedProject.meta.version,
      styleMode: parsedProject.meta.styleMode,
      tags: Array.isArray(manifest?.tags) ? manifest.tags : [parsedProject.meta.styleMode],
      palette: {
        headerBg: parsedProject.colors.headerBg,
        mainBg: parsedProject.colors.mainBg,
        chatBg: parsedProject.colors.chatBg,
        sendBubbleBg: parsedProject.colors.sendBubbleBg,
        receiveBubbleBg: parsedProject.colors.receiveBubbleBg,
        accent: parsedProject.colors.tabIconSelected,
      },
      platforms: {
        ios: true,
        android: hasAndroid,
      },
      urls: {
        kthemeRaw,
        ...(hasSplash ? { androidSplashRaw: `${rawBase}/${splashCandidate.replace(/^\/+/, '')}` } : {}),
        ...(hasCredits ? { creditsUrl: `https://github.com/${fullName}/blob/${branch}/${creditsPath}` } : {}),
        iconPreview: rawPreview(manifest?.previews?.icon),
        profilePreview: rawPreview(manifest?.previews?.profile),
        chatPreview: rawPreview(manifest?.previews?.chat),
        passcodePreview: rawPreview(manifest?.previews?.passcode),
        splashPreview: rawPreview(manifest?.previews?.splash),
      },
      validation: {
        errors: totalErrors,
        warnings: totalWarnings,
        infos: report.summary.infos,
        passedChecks: report.summary.passedChecks + liveReport.summary.passedChecks,
        kthemeBytes: kthemeBytes.byteLength,
      },
      likes,
      updatedAt: repoMeta?.pushed_at || repoMeta?.updated_at || new Date().toISOString(),
      ...(repoMeta?.created_at ? { themeCreatedAt: repoMeta.created_at } : {}),
      ...(themeUpdatedAt ? { themeUpdatedAt } : {}),
    });
  }

  if (strict && fatalErrors > 0) {
    console.error(`\n❌ 갤러리 검증 실패: 오류 발생 리포 ${fatalErrors}건`);
    process.exit(1);
  }

  if (!validateOnly) {
    const index = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      registryUrl: 'https://github.com/FroGrizzly/KakaoTalkThemeStudio/blob/main/registry/themes.json',
      themes,
    };
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
    console.log(`\n✓ 정적 갤러리 인덱스 생성 완료: public/gallery-index.json (${themes.length}개 테마)`);
  } else {
    console.log(`\n✓ PR 레지스트리 검증 통과 (${themes.length}개 테마)`);
  }
} finally {
  await server.close();
}
