import { constants } from 'node:fs';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { MANIFEST_FILE, writeManifest } from './manifest.js';

export const CONTENT_FILE = 'vuesp.content.json';
export const CONTENT_IMAGES_DIR = 'content/images';

const CONTENT_SCHEMA = 'https://vuesp.ru/schemas/vuesp-content.json';

const IMAGES_README = [
  '# Images',
  '',
  'Положите сюда изображения статьи в WebP.',
  '',
  '- `content/images/logo.webp`',
  '- `content/images/cover.webp`',
  '- `content/images/board-top.webp`',
  '- `content/images/screen.webp`',
  '',
  'Ссылайтесь на них в `vuesp.content.json` через блоки `gallery` / `media-text`.',
  '',
].join('\n');

const exists = async (path) => {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
};

const trimmed = (value) => (typeof value === 'string' ? value.trim() : '');

const isHttpsUrl = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * Builds the minimal `vuesp.content.json` written into a generated project.
 *
 * @param {{ name?: string, summary?: string, description?: string, repository?: string }} input
 * @returns {object}
 */
export const buildStarterContent = ({ name, summary, description, repository }) => {
  const summaryText = trimmed(summary) || trimmed(name) || 'Vuesp project';
  const descriptionText = trimmed(description);
  const overview = descriptionText.startsWith('##')
    ? descriptionText
    : `## Обзор\n\n${descriptionText || summaryText}`;

  const repositoryText = trimmed(repository);
  const source = isHttpsUrl(repositoryText)
    ? { label: 'Репозиторий', url: repositoryText }
    : { label: 'Vuesp', url: 'https://vuesp.ru' };

  return {
    $schema: CONTENT_SCHEMA,
    version: 1,
    blocks: [
      { type: 'markdown', text: { ru: overview } },
      { type: 'callout', tone: 'info', title: { ru: 'Коротко' }, text: { ru: summaryText } },
      {
        type: 'callout',
        tone: 'tip',
        text: { ru: 'Добавьте фотографии устройства в content/images и используйте блоки gallery/media-text.' },
      },
      { type: 'sources', title: { ru: 'Источники' }, items: [source] },
    ],
  };
};

/**
 * Creates the article structure (`vuesp.content.json` and `content/images`) and
 * records the content path in `vuesp.json`.
 *
 * @param {string} dir project directory
 * @param {object} manifest normalized project manifest
 * @param {{ force?: boolean }} options
 * @returns {Promise<{ created: string[], updated: string[], skipped: string[] }>}
 */
export const ensureContentStructure = async (dir, manifest, { force = false } = {}) => {
  if (!manifest || typeof manifest !== 'object') throw new Error('A project manifest is required');

  const result = { created: [], updated: [], skipped: [] };
  const contentPath = join(dir, CONTENT_FILE);
  const readmePath = join(dir, CONTENT_IMAGES_DIR, 'README.md');

  await mkdir(join(dir, CONTENT_IMAGES_DIR), { recursive: true });

  const hasContent = await exists(contentPath);
  if (!hasContent || force) {
    await writeFile(contentPath, `${JSON.stringify(buildStarterContent(manifest), null, 2)}\n`, 'utf8');
    (hasContent ? result.updated : result.created).push(CONTENT_FILE);
  } else {
    result.skipped.push(CONTENT_FILE);
  }

  if (await exists(readmePath)) {
    result.skipped.push(`${CONTENT_IMAGES_DIR}/README.md`);
  } else {
    await writeFile(readmePath, IMAGES_README, 'utf8');
    result.created.push(`${CONTENT_IMAGES_DIR}/README.md`);
  }

  const hasContentPath = manifest.content === CONTENT_FILE;
  manifest.content = CONTENT_FILE;
  await writeManifest(dir, manifest);
  (hasContentPath ? result.skipped : result.updated).push(MANIFEST_FILE);

  return result;
};
