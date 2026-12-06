// src/helper/guideFiles.js
//
// The user guide (docs/user-guide/*.md), bundled at build time as raw text in its own lazy chunk:
// nothing is loaded until the guide page opens or an answer is checked for citations. The same
// files are the Helper's knowledge on the backend (helper.guide.dir), so a citation always points
// at the text the answer came from (when the frontend build and the backend read one checkout).

import { buildGuideIndex } from './guideIndex';

const loaders = import.meta.glob('/docs/user-guide/*.md', { query: '?raw', import: 'default' });

const nameOf = (path) => path.replace(/^.*\//, '').replace(/\.md$/, '');

let filesPromise = null;
let indexPromise = null;

/** @returns {Promise<Object<string, string>>} {file name without .md: markdown} */
export const loadGuideFiles = () => {
  if (!filesPromise) {
    filesPromise = Promise.all(Object.entries(loaders).map(async ([path, load]) => [nameOf(path), await load()]))
      .then((entries) => Object.fromEntries(entries))
      .catch((e) => {
        filesPromise = null;
        throw e;
      });
  }
  return filesPromise;
};

/** @returns {Promise<ReturnType<typeof buildGuideIndex>>} */
export const loadGuideIndex = () => {
  if (!indexPromise) {
    indexPromise = loadGuideFiles().then(buildGuideIndex).catch((e) => {
      indexPromise = null;
      throw e;
    });
  }
  return indexPromise;
};
