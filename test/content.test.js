import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CONTENT_FILE, CONTENT_IMAGES_DIR, buildStarterContent, ensureContentStructure } from '../utils/content.js';

const exists = async (path) => {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
};

const manifest = {
  name: 'vuesp.led',
  summary: 'LED project',
  description: '## LED\n\nA local LED controller.',
};

test('buildStarterContent builds a valid starter article', () => {
  const content = buildStarterContent({
    name: 'vuesp.led',
    summary: 'LED project',
    description: 'A local LED controller.',
    repository: 'https://github.com/owner/vuesp.led',
  });

  assert.equal(content.$schema, 'https://vuesp.ru/schemas/vuesp-content.json');
  assert.equal(content.version, 1);
  assert.ok(Array.isArray(content.blocks));
  assert.equal(content.blocks.length, 4);

  assert.equal(content.blocks[0].type, 'markdown');
  assert.equal(content.blocks[0].text.ru, '## Обзор\n\nA local LED controller.');

  assert.deepEqual(content.blocks[1], {
    type: 'callout',
    tone: 'info',
    title: { ru: 'Коротко' },
    text: { ru: 'LED project' },
  });

  assert.equal(content.blocks[2].type, 'callout');
  assert.equal(content.blocks[2].tone, 'tip');
  assert.match(content.blocks[2].text.ru, /content\/images/);

  assert.deepEqual(content.blocks[3], {
    type: 'sources',
    title: { ru: 'Источники' },
    items: [{ label: 'Репозиторий', url: 'https://github.com/owner/vuesp.led' }],
  });
});

test('buildStarterContent keeps markdown descriptions and falls back to Vuesp', () => {
  const content = buildStarterContent({
    name: 'vuesp.led',
    summary: 'LED project',
    description: '## LED\n\nDetails.',
    repository: 'git@github.com:owner/vuesp.led.git',
  });

  assert.equal(content.blocks[0].text.ru, '## LED\n\nDetails.');
  assert.deepEqual(content.blocks[3].items, [{ label: 'Vuesp', url: 'https://vuesp.ru' }]);
});

test('ensureContentStructure creates the article structure and updates the manifest', async () => {
  const root = await mkdtemp(join(tmpdir(), 'vuesp-create-content-'));

  try {
    const result = await ensureContentStructure(root, { ...manifest });

    assert.equal(await exists(join(root, CONTENT_FILE)), true);
    assert.equal(await exists(join(root, CONTENT_IMAGES_DIR, 'README.md')), true);
    assert.ok(result.created.includes(CONTENT_FILE));
    assert.ok(result.created.includes(`${CONTENT_IMAGES_DIR}/README.md`));
    assert.ok(result.updated.includes('vuesp.json'));

    const saved = JSON.parse(await readFile(join(root, 'vuesp.json'), 'utf8'));
    assert.equal(saved.content, CONTENT_FILE);

    const content = JSON.parse(await readFile(join(root, CONTENT_FILE), 'utf8'));
    assert.equal(content.version, 1);
    assert.ok(content.blocks.length > 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('ensureContentStructure does not overwrite existing content without force', async () => {
  const root = await mkdtemp(join(tmpdir(), 'vuesp-create-content-keep-'));

  try {
    await ensureContentStructure(root, { ...manifest });
    const custom = `${JSON.stringify({ $schema: 'custom', version: 1, blocks: [] }, null, 2)}\n`;
    await writeFile(join(root, CONTENT_FILE), custom, 'utf8');

    const result = await ensureContentStructure(root, { ...manifest });

    assert.equal(await readFile(join(root, CONTENT_FILE), 'utf8'), custom);
    assert.ok(result.skipped.includes(CONTENT_FILE));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('ensureContentStructure overwrites existing content with force', async () => {
  const root = await mkdtemp(join(tmpdir(), 'vuesp-create-content-force-'));

  try {
    await ensureContentStructure(root, { ...manifest });
    await writeFile(join(root, CONTENT_FILE), '{}\n', 'utf8');

    const result = await ensureContentStructure(root, { ...manifest }, { force: true });

    const content = JSON.parse(await readFile(join(root, CONTENT_FILE), 'utf8'));
    assert.equal(content.version, 1);
    assert.ok(Array.isArray(content.blocks));
    assert.ok(result.updated.includes(CONTENT_FILE));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
