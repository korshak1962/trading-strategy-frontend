// vite-plugins/guideBundle.js
//
// The user guide (docs/user-guide/*.md) as one JSON bundle for the assistant service (screener
// logs/agents/architect_assistant_service_v1.md, section 3.1):
//   { "schema": 1, "bundleHash": "<sha256/12>", "files": [ { "name": "README.md", "text": "..." } ] }
//  - `npm run dev`: GET /guide-bundle.json is built live from disk on every request, with
//    ETag "<bundleHash>"; a matching If-None-Match is a 304.
//  - `npm run build`: written as dist/guide-bundle.json.
// Raw files only, sorted by name, no normalisation: the assistant owns normalisation and
// guideVersion. The same files the UI's guide page reads (import.meta.glob in src/helper/guideFiles.js).

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const BUNDLE_PATH = '/guide-bundle.json';
export const BUNDLE_SCHEMA = 1;
// what the assistant accepts (HttpBundleGuideSource.NAME); anything else would make it reject the
// whole bundle, so it fails here, visibly, instead
const NAME = /^[A-Za-z0-9_-]+\.md$/;

const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/**
 * The bundle of raw guide files [{ name, bytes: Buffer }], in any order. bundleHash is the
 * sha256/12 of the files in name order, each as name, NUL, raw bytes, NUL (a rename or an edit
 * changes it). Throws on a name the assistant would reject or on a duplicate.
 */
export function buildGuideBundle(files) {
  const sorted = [...files].sort(byName);
  const hash = createHash('sha256');
  const seen = new Set();
  for (const f of sorted) {
    if (!NAME.test(f.name)) {
      throw new Error(`guide bundle: bad file name '${f.name}' (allowed: ${NAME})`);
    }
    if (seen.has(f.name)) {
      throw new Error(`guide bundle: duplicate file name '${f.name}'`);
    }
    seen.add(f.name);
    hash.update(f.name, 'utf8').update('\0').update(f.bytes).update('\0');
  }
  return {
    schema: BUNDLE_SCHEMA,
    bundleHash: hash.digest('hex').slice(0, 12),
    files: sorted.map((f) => ({ name: f.name, text: f.bytes.toString('utf8') })),
  };
}

/** The *.md files directly in dir (not recursive), as { name, bytes }. */
export function readGuideFiles(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.md'))
    .map((e) => ({ name: e.name, bytes: readFileSync(join(dir, e.name)) }));
}

/** True when an If-None-Match header value matches the ETag (list, weak prefix and * allowed). */
export function etagMatches(ifNoneMatch, etag) {
  if (!ifNoneMatch) return false;
  return ifNoneMatch.split(',').map((s) => s.trim().replace(/^W\//, ''))
    .some((s) => s === '*' || s === etag);
}

/** Vite plugin: dev middleware + build asset. dir is relative to the Vite root. */
export default function guideBundle({ dir = 'docs/user-guide' } = {}) {
  let guideDir;
  return {
    name: 'guide-bundle',
    configResolved(config) {
      guideDir = resolve(config.root, dir);
    },
    configureServer(server) {
      server.middlewares.use(BUNDLE_PATH, (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          next();
          return;
        }
        let body;
        let etag;
        try {
          const bundle = buildGuideBundle(readGuideFiles(guideDir));
          body = JSON.stringify(bundle);
          etag = `"${bundle.bundleHash}"`;
        } catch (e) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end(String(e && e.message ? e.message : e));
          return;
        }
        res.setHeader('ETag', etag);
        res.setHeader('Cache-Control', 'no-cache');
        if (etagMatches(req.headers['if-none-match'], etag)) {
          res.statusCode = 304;
          res.end();
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(req.method === 'HEAD' ? undefined : body);
      });
    },
    generateBundle() {
      const bundle = buildGuideBundle(readGuideFiles(guideDir));
      this.emitFile({
        type: 'asset',
        fileName: BUNDLE_PATH.slice(1),
        source: JSON.stringify(bundle),
      });
    },
  };
}
