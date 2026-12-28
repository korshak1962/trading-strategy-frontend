// src/components/strategyConstructor/useConstructedVersions.js
//
// The pinned version of every given constructed strategy key (GET /constructed/{id}/versions/{v}, cached): `{key: dto}`;
// a key that is still loading or fails to load has no entry. With such a key the operand catalog is loaded too, and the
// component re-renders when it arrives: what the thresholds measure is read from it.
import { useEffect, useState } from 'react';
import { getConstructedVersionCached, loadOperandCatalog } from '../../api/constructedApi';
import { useIndicatorCatalog } from '../../api/indicatorCatalog';
import { parseConstructedKey } from './constructedFormat';

export default function useConstructedVersions(keys) {
  useIndicatorCatalog();
  const [versions, setVersions] = useState({});
  const signature = [...new Set((keys || []).filter((k) => parseConstructedKey(k)))].sort().join('|');
  useEffect(() => {
    if (!signature) return undefined;
    let alive = true;
    loadOperandCatalog();
    signature.split('|').forEach((key) => {
      const { id, version } = parseConstructedKey(key);
      if (id == null || version == null) return;
      getConstructedVersionCached(id, version)
        .then((dto) => { if (alive && dto) setVersions((prev) => (prev[key] ? prev : { ...prev, [key]: dto })); })
        .catch(() => {});
    });
    return () => { alive = false; };
  }, [signature]);
  return versions;
}
