import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MANIFEST_FILE, MANIFEST_SCHEMA, buildManifest, gitRemoteUrl, normalizeManifest, readManifest, writeManifest } from '../utils/manifest.js';
import { run } from '../utils/run.js';

test('normalizeManifest trims, deduplicates and limits values', () => {
  const manifest = normalizeManifest({
    version: 1,
    repository: 'https://github.com/owner/vuesp.bms',
    forkedFrom: 'https://github.com/bondrogeen/vuesp',
    name: '  vuesp.bms  ',
    summary: '  Battery project  ',
    description: '## About',
    descriptionEn: '  ## About (EN)  ',
    content: '  vuesp.content.json  ',
    cover: 'github/images/cover.webp',
    screenshots: [
      'github/images/screen/dashboard.png',
      'github/images/screen/dashboard.png',
      'github/images/screen/settings.jpg',
      'github/images/screen/vector.svg',
      '/absolute.png',
      'https://example.com/remote.png',
      'github/images/../secret.png',
      'github/images/screen/photo.jpeg',
    ],
    platforms: ['ESP32-C3', 'ESP32-C3', ' ESP32 '],
    tags: ['bms', 'bms', 'battery'],
    preset: 'bms',
    firmware: { version: '6.2.0', board: 'esp32-c3-devkitm-1' },
    links: {
      site: 'https://example.com',
      docs: 'http://example.com/docs',
      demo: 'https://example.com/demo',
      releases: 'https://github.com/owner/vuesp.bms/releases',
      other: 'https://example.com/other',
    },
    license: 'MIT',
    ownerVerify: 'vuesp-verify-abc',
    createdWith: 'vuesp-create@1.0.0',
    createdAt: '2026-11-08T00:00:00.000Z',
    template: { source: 'github:bondrogeen/vuesp', ref: 'HEAD', commit: 'abc' },
    unknown: 'ignored',
  });

  assert.deepEqual(manifest, {
    $schema: MANIFEST_SCHEMA,
    version: 1,
    repository: 'https://github.com/owner/vuesp.bms',
    forkedFrom: 'https://github.com/bondrogeen/vuesp',
    name: 'vuesp.bms',
    summary: 'Battery project',
    description: '## About',
    descriptionEn: '## About (EN)',
    content: 'vuesp.content.json',
    cover: 'github/images/cover.webp',
    screenshots: ['github/images/screen/dashboard.png', 'github/images/screen/settings.jpg', 'github/images/screen/photo.jpeg'],
    platforms: ['ESP32-C3', 'ESP32'],
    tags: ['bms', 'battery'],
    preset: 'bms',
    firmware: { version: '6.2.0', board: 'esp32-c3-devkitm-1' },
    links: {
      site: 'https://example.com',
      demo: 'https://example.com/demo',
      releases: 'https://github.com/owner/vuesp.bms/releases',
    },
    license: 'MIT',
    ownerVerify: 'vuesp-verify-abc',
    createdWith: 'vuesp-create@1.0.0',
    createdAt: '2026-11-08T00:00:00.000Z',
    template: { source: 'github:bondrogeen/vuesp', ref: 'HEAD', commit: 'abc' },
  });
});

test('normalizeManifest drops invalid optional fields', () => {
  const manifest = normalizeManifest({
    name: 'vuesp.led',
    summary: 'LED project',
    repository: 'git@github.com:owner/vuesp.led.git',
    forkedFrom: 'http://github.com/bondrogeen/vuesp',
    cover: '/cover.png',
    screenshots: ['https://example.com/screen.png', 'screen.webp'],
    firmware: { board: 'esp32' },
    links: { site: 'ftp://example.com', docs: 'https://example.com/docs' },
    license: 'x'.repeat(40),
    ownerVerify: 'x'.repeat(200),
  });

  assert.equal(manifest.repository, undefined);
  assert.equal(manifest.forkedFrom, undefined);
  assert.equal(manifest.cover, undefined);
  assert.equal(normalizeManifest({ name: 'vuesp.led', summary: 'LED project', cover: 'github/images/cover.svg' }).cover, undefined);
  assert.deepEqual(manifest.screenshots, ['screen.webp']);
  assert.deepEqual(manifest.firmware, { board: 'esp32' });
  assert.deepEqual(manifest.links, { docs: 'https://example.com/docs' });
  assert.equal(manifest.license, 'x'.repeat(32));
  assert.equal(manifest.ownerVerify, 'x'.repeat(128));
});

test('normalizeManifest keeps a safe content path and drops unsafe ones', () => {
  const base = { name: 'vuesp.led', summary: 'LED project' };

  assert.equal(normalizeManifest({ ...base, content: '  vuesp.content.json  ' }).content, 'vuesp.content.json');
  assert.equal(normalizeManifest({ ...base, content: 'docs/vuesp.content.json' }).content, 'docs/vuesp.content.json');

  for (const content of ['/x.json', '../x.json', 'https://example.com/x.json', 'x.txt', 'docs\\x.json', './x.json']) {
    assert.equal(normalizeManifest({ ...base, content }).content, undefined);
  }
});

test('normalizeManifest requires a supported version, a name and a summary', () => {
  assert.equal(normalizeManifest({ version: 2, name: 'vuesp.led', summary: 'LED' }), null);
  assert.equal(normalizeManifest({ version: '1', name: 'vuesp.led', summary: 'LED' }), null);
  assert.equal(normalizeManifest({ name: 'x' }), null);
  assert.equal(normalizeManifest({ summary: 'x' }), null);
  assert.equal(normalizeManifest({ name: 'led', summary: 'LED' }), null);
  assert.equal(normalizeManifest({ name: 'vuesp', summary: 'LED' }), null);
  assert.equal(normalizeManifest({ name: 'bms-12v', summary: 'LED' }), null);
  assert.equal(normalizeManifest(null), null);
});

test('buildManifest writes the new manifest fields', () => {
  const manifest = buildManifest({
    name: 'vuesp.bms',
    summary: 'Battery project',
    description: '## About',
    repository: 'https://github.com/owner/vuesp.bms',
    platforms: ['ESP32-C3'],
    tags: ['bms'],
    preset: 'bms',
    firmware: { version: '6.2.0', board: 'esp32-c3-devkitm-1' },
    links: { docs: 'https://example.com/docs' },
    license: 'MIT',
    createdWith: 'vuesp-create@1.0.0',
    specs: [{ label: 'Board', value: 'ESP32-C3' }],
  });

  assert.equal(manifest.version, 1);
  assert.equal(manifest.repository, 'https://github.com/owner/vuesp.bms');
  assert.deepEqual(manifest.screenshots, []);
  assert.deepEqual(manifest.firmware, { version: '6.2.0', board: 'esp32-c3-devkitm-1' });
  assert.deepEqual(manifest.links, { docs: 'https://example.com/docs' });
  assert.deepEqual(manifest.specs, [{ label: 'Board', value: 'ESP32-C3' }]);
});

test('normalizeManifest parses, trims and limits specs', () => {
  const manifest = normalizeManifest({
    name: 'vuesp.led',
    summary: 'LED project',
    specs: [
      ...Array.from({ length: 35 }, (_, index) => ({ label: ` Label ${index} `, value: ` Value ${index} `, extra: 'ignored' })),
      { label: '   ', value: 'empty label' },
      { label: 'empty value', value: '   ' },
    ],
  });

  assert.equal(manifest.specs.length, 30);
  assert.deepEqual(manifest.specs[0], { label: 'Label 0', value: 'Value 0' });
  assert.equal(manifest.specs.at(-1).label, 'Label 29');
  assert.equal(normalizeManifest({ name: 'vuesp.led', summary: 'LED project' }).specs, undefined);
});

test('writeManifest and readManifest round-trip', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { readFile } = await import('node:fs/promises');

  const root = await mkdtemp(join(tmpdir(), 'vuesp-create-manifest-'));

  try {
    await writeManifest(root, {
      name: 'vuesp.led',
      summary: 'LED project',
      description: 'LED project',
      descriptionEn: 'LED project (EN)',
      platforms: ['ESP32'],
      tags: ['led'],
    });

    const raw = await readFile(join(root, MANIFEST_FILE), 'utf8');
    assert.match(raw, /"name": "vuesp.led"/);
    assert.match(raw, /"descriptionEn": "LED project \(EN\)"/);
    assert.doesNotMatch(raw, /"logo"/);
    const manifest = await readManifest(root);
    assert.equal('logo' in manifest, false);
    assert.deepEqual(manifest, {
      $schema: MANIFEST_SCHEMA,
      version: 1,
      name: 'vuesp.led',
      summary: 'LED project',
      description: 'LED project',
      descriptionEn: 'LED project (EN)',
      screenshots: [],
      platforms: ['ESP32'],
      tags: ['led'],
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('normalizeManifest and writeManifest ignore a legacy logo field', async () => {
  const { mkdtemp, readFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');

  const root = await mkdtemp(join(tmpdir(), 'vuesp-create-manifest-legacy-logo-'));

  try {
    assert.equal(
      'logo' in normalizeManifest({ name: 'vuesp.led', summary: 'LED project', logo: 'github/images/logo.png' }),
      false
    );

    const written = await writeManifest(root, {
      name: 'vuesp.led',
      summary: 'LED project',
      logo: 'github/images/logo.png',
    });
    assert.equal('logo' in written, false);

    const raw = await readFile(join(root, MANIFEST_FILE), 'utf8');
    assert.doesNotMatch(raw, /"logo"/);
    assert.equal('logo' in (await readManifest(root)), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('readManifest returns null for invalid json', async () => {
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');

  const root = await mkdtemp(join(tmpdir(), 'vuesp-create-manifest-bad-'));

  try {
    await writeFile(join(root, MANIFEST_FILE), '{nope');
    assert.equal(await readManifest(root), null);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('gitRemoteUrl reads origin and converts ssh remotes to https', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');

  const root = await mkdtemp(join(tmpdir(), 'vuesp-create-remote-'));

  try {
    assert.equal(gitRemoteUrl(root), '');
    run('git', ['init', '-q'], { cwd: root });
    assert.equal(gitRemoteUrl(root), '');
    run('git', ['remote', 'add', 'origin', 'git@github.com:owner/vuesp.led.git'], { cwd: root });
    assert.equal(gitRemoteUrl(root), 'https://github.com/owner/vuesp.led.git');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
