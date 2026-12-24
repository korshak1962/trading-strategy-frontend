// src/components/strategyConstructor/useConstructedVersions.js
//
// The pinned version of every given constructed strategy key (GET /constructed/{id}/versions/{v}, cached): `{key: dto}`;
// a key that is still loading or fails to load has no entry.
import { useEffect, useState } from 'react';
import { getConstructedVersionCached } from '../../api/constructedApi';
import { parseConstructedKey } from './constructedFormat';

export default function useConstructedVersions(keys) {
  const [versions, setVersions] = useState({});
  const signature = [...new Set((keys || []).filter((k) => parseConstructedKey(k)))].sort().join('|');
  useEffect(() => {
    if (!signature) return undefined;
    let alive = true;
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
