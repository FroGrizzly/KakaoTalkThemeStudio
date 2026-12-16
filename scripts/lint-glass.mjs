#!/usr/bin/env node
// No arguments: lint the pinned public gallery and bundled presets. Paths: local .ktheme files only.
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({
  root, configFile: false, server: { middlewareMode: true, watch: null, ws: false, hmr: false },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { validateArchiveBytes } = await server.ssrLoadModule('/src/core/validator.ts');
  const { buildKthemeUint8Array } = await server.ssrLoadModule('/src/core/packagers.ts');
  const { THEME_PRESETS } = await server.ssrLoadModule('/src/core/presets.ts');
  const { isPublicGalleryEntry, isTrustedThemeUrl, validateRegistryList } =
    await server.ssrLoadModule('/src/core/galleryTypes.ts');
  let checked = 0, failed = 0;
  async function lint(label, load) {
    checked++;
    try {
      const report = await validateArchiveBytes(label + '.ktheme', await load());
      const ratios = report.iosInputContrast ?? {};
      const issues = report.issues.filter(i =>
        i.severity === 'error' || i.id.startsWith('contrast-input-') || i.id.startsWith('ios-glass-'));
      const complete = ['off', 'blend', 'glass'].every(mode => Number.isFinite(ratios[mode]));
      const ok = complete && !issues.length;
      if (!ok) failed++;
      const values = ['off', 'blend', 'glass', 'keyboard', 'bottom'].map(key => ratios[key]?.toFixed(2) ?? '—');
      console.log([ok ? 'PASS' : 'FAIL', ...values, label].join('\t'));
      if (!complete) console.error('  일반·반투명·글래스 대비를 모두 계산할 수 없습니다.');
      for (const issue of issues) console.error('  ' + issue.title);
    } catch (err) {
      failed++;
      console.error('FAIL', label, err.message);
    }
  }
  console.log('결과\t끔\t50%\t켬(색)\t열림\t닫힘\t테마  (열림·닫힘은 배경 이미지 위 키보드 상태, —는 표본 없음)');
  const files = process.argv.slice(2);
  if (files.length) {
    for (const file of files) await lint(basename(file), () => readFile(file));
  } else {
    const json = async file => JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8'));
    const registry = validateRegistryList(await json('registry/themes.json'));
    if (!registry.valid) throw new Error(registry.errors.join('\n'));
    const { themes } = await json('public/gallery-index.json');
    for (const { fullName } of registry.entries) {
      const theme = themes.find(t => t.repo === fullName && isPublicGalleryEntry(t));
      await lint(fullName, async () => {
        const url = theme?.urls.kthemeRaw;
        if (!url || !isTrustedThemeUrl(url)) throw new Error('공개 갤러리의 테마 주소를 확인하세요.');
        const response = await fetch(url);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return new Uint8Array(await response.arrayBuffer());
      });
    }
    for (const { project } of THEME_PRESETS) await lint(project.meta.name, () => buildKthemeUint8Array(project));
  }
  console.log(`검사 ${checked}개 · 실패 ${failed}개`);
  if (failed || !checked) process.exitCode = 1;
} finally {
  await server.close();
}
