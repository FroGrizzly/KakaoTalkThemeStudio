#!/usr/bin/env node
/**
 * Fails when company-only CS diagnosis code or text ends up in the public build (dist/).
 * Skipped for internal builds made with VITE_ENABLE_CS_MODE=true.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

if (process.env.VITE_ENABLE_CS_MODE === 'true') {
  console.log('check-public-bundle: CS mode build, skipped');
  process.exit(0);
}

const FORBIDDEN = ['고객센터', 'CS 진단', '고객 증상', '답변 초안', '파일 요청 문구', 'noFileCause', 'diagnoseReport', 'CS 기록'];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(js|mjs|css|html|json|map|txt)$/.test(name)) yield p;
  }
}

const hits = [];
for (const file of walk('dist')) {
  const text = readFileSync(file, 'utf8');
  for (const word of FORBIDDEN) if (text.includes(word)) hits.push(`${file}: "${word}"`);
}
if (hits.length > 0) {
  console.error('check-public-bundle: company-only CS content found in the public build:');
  for (const h of hits) console.error(`  ${h}`);
  process.exit(1);
}
console.log('check-public-bundle: no CS content in dist/');
