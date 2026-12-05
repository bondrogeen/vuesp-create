import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const MANIFEST_FILE = 'vuesp.json';
export const MANIFEST_SCHEMA = 'https://vuesp.ru/schemas/vuesp.json';

export const LIMITS = {
  name: 120,
  summary: 300,
  description: 20_000,
  platforms: 20,
  platform: 64,
  tags: 20,
  tag: 32,
  specs: 30,
  specLabel: 100,
  specValue: 300,
  preset: 64,
  screenshots: 12,
  assetPath: 200,
  contentPath: 200,
  link: 500,
  license: 32,
  firmwareVersion: 32,
  board: 64,
  forkedFrom: 300,
  repository: 500,
  ownerVerify: 128,
};

const ASSET_EXTENSION = /\.(png|jpe?g|webp)$/i;
const CONTENT_EXTENSION = /\.json$/i;
const LINK_KEYS = ['site', 'docs', 'demo', 'releases'];

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const trimmed = (value) => (typeof value === 'string' ? value.trim() : '');

const list = (value, maxItems, maxLength) => {
  if (!Array.isArray(value)) return [];
  const result = value
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim().slice(0, maxLength))
    .filter(Boolean);

  return [...new Set(result)].slice(0, maxItems);
};

const httpsUrl = (value, max) => {
  const url = trimmed(value);
  if (!url || url.length > max) return '';

  try {
    return new URL(url).protocol === 'https:' ? url : '';
  } catch {
    return '';
  }
};

/** Repository references stay inside the tree and point to a supported file type. */
const isSafeRelativePath = (value, maxLength, extension) => {
  if (typeof value !== 'string') return false;

  const path = value.trim();
  if (!path || path.length > maxLength) return false;
  if (path.startsWith('/') || path.includes('\\') || path.includes('://')) return false;
  if (!extension.test(path)) return false;

  const segments = path.split('/');
  return segments.every((segment) => Boolean(segment) && segment !== '.' && segment !== '..');
};

/** Asset references must stay inside the repository and point to a supported image. */
export const isSafeAssetPath = (value) => isSafeRelativePath(value, LIMITS.assetPath, ASSET_EXTENSION);

/** The optional content document must stay inside the repository and be JSON. */
export const isSafeContentPath = (value) => isSafeRelativePath(value, LIMITS.contentPath, CONTENT_EXTENSION);

const assetPath = (value) => {
  const path = text(value, LIMITS.assetPath);
  return isSafeAssetPath(path) ? path : '';
};

const assetList = (value) => {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => text(item, LIMITS.assetPath)).filter((item) => isSafeAssetPath(item)))].slice(
    0,
    LIMITS.screenshots
  );
};

const parseLinks = (value) => {
  const links = {};
  if (!isRecord(value)) return links;

  for (const key of LINK_KEYS) {
    const url = httpsUrl(value[key], LIMITS.link);
    if (url) links[key] = url;
  }

  return links;
};

const parseSpecs = (value) => {
  if (!Array.isArray(value)) return [];
  const specs = [];

  for (const item of value) {
    if (!isRecord(item)) continue;
    const label = text(item.label, LIMITS.specLabel);
    const specValue = text(item.value, LIMITS.specValue);
    if (!label || !specValue) continue;
    specs.push({ label, value: specValue });
    if (specs.length >= LIMITS.specs) break;
  }

  return specs;
};

const parseFirmware = (value) => {
  if (!isRecord(value)) return null;
  const version = text(value.version, LIMITS.firmwareVersion);
  const board = text(value.board, LIMITS.board);
  if (!version && !board) return null;
  return { ...(version ? { version } : {}), ...(board ? { board } : {}) };
};

const parseTemplate = (value) => {
  if (!isRecord(value)) return null;
  const source = text(value.source, 300);
  const ref = text(value.ref, 120);
  const commit = text(value.commit, 64);
  if (!source) return null;
  return { source, ...(ref ? { ref } : {}), ...(commit ? { commit } : {}) };
};

/**
 * Normalizes a `vuesp.json` payload. Used by the CLI and as a reference for
 * the backend prefill endpoint.
 *
 * Invalid optional fields are dropped. A manifest with an unsupported `version`
 * or without a `vuesp.`-prefixed name and a summary is rejected.
 *
 * @param {unknown} value
 * @returns {object | null}
 */
export const normalizeManifest = (value) => {
  if (!isRecord(value)) return null;
  const input = /** @type {Record<string, unknown>} */ (value);

  if (input.version !== undefined && input.version !== 1) return null;

  const name = text(input.name, LIMITS.name);
  const summary = text(input.summary, LIMITS.summary);
  if (!name || !summary || !name.toLowerCase().startsWith('vuesp.')) return null;

  const manifest = {
    $schema: typeof input.$schema === 'string' && input.$schema.trim() ? input.$schema.trim() : MANIFEST_SCHEMA,
    version: 1,
  };

  const repository = httpsUrl(input.repository, LIMITS.repository);
  if (repository) manifest.repository = repository;

  const forkedFrom = httpsUrl(input.forkedFrom, LIMITS.forkedFrom);
  if (forkedFrom) manifest.forkedFrom = forkedFrom;

  manifest.name = name;
  manifest.summary = summary;
  manifest.description = text(input.description, LIMITS.description);

  const descriptionEn = text(input.descriptionEn, LIMITS.description);
  if (descriptionEn) manifest.descriptionEn = descriptionEn;

  const content = text(input.content, LIMITS.contentPath);
  if (content && isSafeContentPath(content)) manifest.content = content;

  const logo = assetPath(input.logo);
  if (logo) manifest.logo = logo;

  const cover = assetPath(input.cover);
  if (cover) manifest.cover = cover;

  manifest.screenshots = assetList(input.screenshots);
  manifest.platforms = list(input.platforms, LIMITS.platforms, LIMITS.platform);
  manifest.tags = list(input.tags, LIMITS.tags, LIMITS.tag);

  const specs = parseSpecs(input.specs);
  if (specs.length) manifest.specs = specs;

  const preset = text(input.preset, LIMITS.preset);
  if (preset) manifest.preset = preset;

  const firmware = parseFirmware(input.firmware);
  if (firmware) manifest.firmware = firmware;

  const links = parseLinks(input.links);
  if (Object.keys(links).length) manifest.links = links;

  const license = text(input.license, LIMITS.license);
  if (license) manifest.license = license;

  const ownerVerify = text(input.ownerVerify, LIMITS.ownerVerify);
  if (ownerVerify) manifest.ownerVerify = ownerVerify;

  const createdWith = text(input.createdWith, 64);
  if (createdWith) manifest.createdWith = createdWith;

  const createdAt = text(input.createdAt, 40);
  if (createdAt) manifest.createdAt = createdAt;

  const template = parseTemplate(input.template);
  if (template) manifest.template = template;

  return manifest;
};

/**
 * Reads `vuesp.json` from a project directory.
 *
 * @param {string} dir
 * @returns {Promise<object | null>}
 */
export const readManifest = async (dir) => {
  try {
    return normalizeManifest(JSON.parse(await readFile(join(dir, MANIFEST_FILE), 'utf8')));
  } catch {
    return null;
  }
};

/**
 * Writes `vuesp.json`.
 *
 * @param {string} dir
 * @param {object} manifest
 * @returns {Promise<object>}
 */
export const writeManifest = async (dir, manifest) => {
  const normalized = normalizeManifest(manifest);
  if (!normalized) throw new Error('A manifest requires "name" starting with "vuesp." and a non-empty "summary"');

  await writeFile(join(dir, MANIFEST_FILE), `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
  return normalized;
};

const remoteToHttps = (value) => {
  const remote = value.trim();
  if (!remote) return '';

  const scp = remote.match(/^git@([^:]+):(.+)$/);
  if (scp) return httpsUrl(`https://${scp[1]}/${scp[2]}`, LIMITS.repository);

  const ssh = remote.match(/^ssh:\/\/git@([^/]+)\/(.+)$/);
  if (ssh) return httpsUrl(`https://${ssh[1]}/${ssh[2]}`, LIMITS.repository);

  return httpsUrl(remote, LIMITS.repository);
};

/**
 * Best-effort `repository` value from the git `origin` remote. Returns an empty
 * string when the project is not a git repository, has no origin or the remote
 * is not an https URL.
 *
 * @param {string} dir
 * @returns {string}
 */
export const gitRemoteUrl = (dir) => {
  try {
    const result = spawnSync('git', ['remote', 'get-url', 'origin'], {
      cwd: dir,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    });
    if (result.error || result.status !== 0) return '';
    return remoteToHttps(result.stdout ?? '');
  } catch {
    return '';
  }
};

/**
 * Builds the manifest written into a generated project.
 *
 * @param {{
 *   name: string,
 *   summary: string,
 *   description: string,
 *   descriptionEn?: string,
 *   content?: string,
 *   platforms: string[],
 *   tags: string[],
 *   specs?: { label: string, value: string }[],
 *   repository?: string,
 *   forkedFrom?: string,
 *   logo?: string,
 *   cover?: string,
 *   screenshots?: string[],
 *   preset?: string,
 *   firmware?: { version?: string, board?: string },
 *   links?: { site?: string, docs?: string, demo?: string, releases?: string },
 *   license?: string,
 *   ownerVerify?: string,
 *   createdWith?: string,
 *   createdAt?: string,
 *   template?: object,
 * }} input
 * @returns {object}
 */
export const buildManifest = (input) =>
  normalizeManifest({
    $schema: MANIFEST_SCHEMA,
    version: 1,
    repository: input.repository,
    forkedFrom: input.forkedFrom,
    name: input.name,
    summary: input.summary,
    description: input.description,
    descriptionEn: input.descriptionEn,
    content: input.content,
    logo: input.logo,
    cover: input.cover,
    screenshots: input.screenshots,
    platforms: input.platforms,
    tags: input.tags,
    specs: input.specs,
    preset: input.preset,
    firmware: input.firmware,
    links: input.links,
    license: input.license,
    ownerVerify: input.ownerVerify,
    createdWith: input.createdWith,
    createdAt: input.createdAt,
    template: input.template,
  });
