// src/hooks/useHelper.js
//
// App-level state of the Helper drawer (screener logs/agents/designer.md helper §1, §7): open /
// closed (not restored after a reload), the server's /status, the "Ask helper" pre-fill, and the
// Ctrl+/ (⌘/) shortcut - which leaves a fullscreen chart first, then opens (owner decision 11).
//
// The header button is shown unless the server has no helper at all (404 on /status: an older
// backend). When the helper exists but is not usable (no API key, no guide, disabled) the button
// stays, and the panel says why (designer §6) - its tooltip names the reason too.
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchHelperStatus } from '../api/helperApi';
import { subscribeHelperOpen } from '../helper/helperContextStore';

const REASON_TEXT = {
  NO_API_KEY: 'not set up on this server',
  GUIDE_MISSING: 'the user guide is missing on this server',
  DISABLED: 'turned off on this server',
};

export function useHelper() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [status, setStatus] = useState(null);
  const [missing, setMissing] = useState(false);
  const [prefill, setPrefill] = useState(null);
  const prefillSeq = useRef(0);

  const refreshStatus = useCallback(async () => {
    try {
      const s = await fetchHelperStatus();
      setStatus(s);
      setMissing(false);
    } catch (e) {
      // 404: no helper on this backend; anything else (backend down) - keep the button, the panel shows it
      setMissing(e?.status === 404);
      setStatus(null);
    }
  }, []);

  useEffect(() => { refreshStatus(); }, [refreshStatus]);

  const show = useCallback(() => {
    setMounted(true);
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => document.querySelector('[data-testid="helper-button"]')?.focus());
  }, []);

  const toggle = useCallback(() => {
    if (open) close();
    else {
      show();
      refreshStatus();
    }
  }, [open, close, show, refreshStatus]);

  // "Ask helper" links
  useEffect(() => subscribeHelperOpen(({ prefill: text }) => {
    show();
    if (text) {
      prefillSeq.current += 1;
      setPrefill({ text, seq: prefillSeq.current });
    }
  }), [show]);

  // Ctrl+/ toggles from anywhere (it is not typed text); a fullscreen chart is left first
  const toggleRef = useRef(toggle);
  useEffect(() => { toggleRef.current = toggle; }, [toggle]);
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key !== '/') return;
      e.preventDefault();
      if (document.fullscreenElement && document.exitFullscreen) {
        Promise.resolve(document.exitFullscreen()).catch(() => {}).then(() => {
          show();
          refreshStatus();
        });
        return;
      }
      toggleRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show, refreshStatus]);

  const reason = status?.available === false ? (REASON_TEXT[status.reason] || 'unavailable') : null;
  const title = reason
    ? `Helper: ${reason} (Ctrl+/)`
    : 'Helper: ask how to use this screen (Ctrl+/)';

  return {
    open, mounted, status, prefill, title, visible: !missing,
    toggle, close, refreshStatus,
  };
}

export default useHelper;
