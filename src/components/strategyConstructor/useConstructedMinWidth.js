// src/components/strategyConstructor/useConstructedMinWidth.js
//
// The Min channel width setting of every given constructed strategy key, read from its pinned version
// (GET /constructed/{id}/versions/{v}, cached): `{key: {unit, value, week, links?}}`; a key without the setting, or one
// that fails to load, has no entry. Stage 3 (designer_channel_min_width_v1 §8): tells the Backtester and Best Parameters
// which axis carries the number and in which unit.
import { useEffect, useState } from 'react';
import { getConstructedVersionCached } from '../../api/constructedApi';
import { parseConstructedKey } from './constructedFormat';

export default function useConstructedMinWidth(keys) {
  const [settings, setSettings] = useState({});
  const signature = [...new Set((keys || []).filter((k) => parseConstructedKey(k)))].sort().join('|');
  useEffect(() => {
    if (!signature) return undefined;
    let alive = true;
    signature.split('|').forEach((key) => {
      const { id, version } = parseConstructedKey(key);
      if (id == null || version == null) return;
      getConstructedVersionCached(id, version)
        .then((dto) => {
          if (alive && dto?.channelMinWidth) setSettings((prev) => (prev[key] ? prev : { ...prev, [key]: dto.channelMinWidth }));
        })
        .catch(() => {});
    });
    return () => { alive = false; };
  }, [signature]);
  return settings;
}
