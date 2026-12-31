// src/components/helper/HelperConfirm.jsx
//
// "SAVE TO YOUR STRATEGIES?" - the save confirmation in the Helper chat (owner addition; screener
// architect_assistant_stage2_v1.md §4, designer_assistant_stage2_v1.md §4.2). Shows what will be
// written (name, target version, rules, carried tries); nothing is saved until the user clicks the
// primary button (the browser's POST /api/agent/confirms/{id}/save - the model cannot). No default
// focus, so a stray Enter from the question box never saves; the first click disables the button at
// once. The server is authoritative: the block re-reads its state on first render (a reload too).
import { useEffect, useRef, useState } from 'react';
import { cancelConfirm, getConfirm, saveConfirm } from '../../api/agentApi';
import {
  confirmRereadStep, confirmTargetLine, confirmView, localFailure, saveFailureOutcome,
} from '../../helper/confirmState';
import { signalWord } from '../../helper/cardFormat';
import { HelperActionRow } from './HelperActions';
import { wireSettingText } from '../strategyConstructor/channelMinWidth';
import { wireConfirmText } from '../strategyConstructor/channelConfirm';
import { timeframeLabel } from '../../api/timeframes';

/**
 * @param {{data: Object, ctx: Object, onData: (dto: Object) => void}} props
 *   onData stores the newest DTO with the message (sessionStorage)
 */
export default function HelperConfirm({ data, ctx, onData }) {
  const [dto, setDto] = useState(data);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const clicked = useRef(false);
  const onDataRef = useRef(onData);
  useEffect(() => { onDataRef.current = onData; });

  const apply = (next) => {
    if (!next || typeof next !== 'object') return;
    setDto(next);
    onDataRef.current?.(next);
  };

  // first render: the server's current state (a final state is not re-read; a long-expired one, as
  // in a chat restored days later, shows expired without a request); an unknown id (404) → expired
  useEffect(() => {
    const step = confirmRereadStep(dto);
    if (step === 'expire') { apply({ ...dto, state: 'EXPIRED' }); return undefined; }
    if (step !== 'read') return undefined;
    const ctrl = new AbortController();
    getConfirm(data.confirmId, { signal: ctrl.signal })
      .then((d) => { if (!ctrl.signal.aborted) apply(d); })
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        if (e?.status === 404) apply({ ...dto, state: 'EXPIRED' });
        // other failures: the stored state stays; the save click reports its own error
      });
    return () => ctrl.abort();
    // once per confirmation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.confirmId]);

  const view = confirmView(dto, { saving, error });

  const save = async () => {
    if (clicked.current || view.state !== 'pending') return;
    clicked.current = true;
    setSaving(true);
    setError(null);
    try {
      apply(await saveConfirm(dto.confirmId));
    } catch (err) {
      const out = saveFailureOutcome(err);
      if (out.refetch) {
        const local = localFailure(dto, err);
        try {
          const fresh = await getConfirm(dto.confirmId);
          apply(fresh?.state === 'FAILED' && !fresh.failure && local.failure ? { ...fresh, failure: local.failure } : fresh);
        } catch {
          apply(local);
        }
      } else {
        setError(out.error);
      }
    } finally {
      clicked.current = false;
      setSaving(false);
    }
  };

  const cancel = async () => {
    if (clicked.current || view.state !== 'pending') return;
    clicked.current = true;
    try {
      await cancelConfirm(dto.confirmId);
      apply({ ...dto, state: 'CANCELLED' });
    } catch (err) {
      if (err?.status === 404) apply({ ...dto, state: 'EXPIRED' });
      else setError(saveFailureOutcome(err).error);
    } finally {
      clicked.current = false;
    }
  };

  const rules = Array.isArray(dto.rules) ? dto.rules : [];
  const tries = (Array.isArray(dto.carriedTries) ? dto.carriedTries : []).filter((t) => t && t.previews > 0);
  const showBody = view.state === 'pending' || view.state === 'saving';

  return (
    <div className={`helper-confirm-card helper-confirm-card--${view.state}`} data-testid="helper-confirm" data-state={view.state}>
      <div className="helper-card-strip helper-card-strip--confirm">SAVE TO YOUR STRATEGIES?</div>
      <div className="helper-card-body">
        {showBody && (
          <>
            <div className="helper-confirm-row"><span className="helper-confirm-label">Name</span><span>{dto.name}</span></div>
            <div className="helper-confirm-row"><span className="helper-confirm-label" /><span>{confirmTargetLine(dto)}</span></div>
            {rules.length > 0 && (
              <div className="helper-confirm-row">
                <span className="helper-confirm-label">Rules</span>
                <span>{rules.map((r, i) => <div key={i}>{signalWord(r.signalType)} {r.displayLabel || r.label || ''}</div>)}</span>
              </div>
            )}
            {wireSettingText(dto.channelMinWidth ?? dto.definition?.channelMinWidth, dto.axes ?? dto.definition?.axes) && (
              <div className="helper-confirm-row" data-testid="helper-confirm-min-width">
                <span className="helper-confirm-label">Settings</span>
                <span>{wireSettingText(dto.channelMinWidth ?? dto.definition?.channelMinWidth, dto.axes ?? dto.definition?.axes)}</span>
              </div>
            )}
            {wireConfirmText(dto.channelConfirm ?? dto.definition?.channelConfirm, dto.axes ?? dto.definition?.axes) && (
              <div className="helper-confirm-row" data-testid="helper-confirm-confirm">
                <span className="helper-confirm-label">{wireSettingText(dto.channelMinWidth ?? dto.definition?.channelMinWidth) ? '' : 'Settings'}</span>
                <span>{wireConfirmText(dto.channelConfirm ?? dto.definition?.channelConfirm, dto.axes ?? dto.definition?.axes)}</span>
              </div>
            )}
            {tries.length > 0 && (
              <div className="helper-confirm-row">
                <span className="helper-confirm-label">Tries</span>
                <span>
                  {tries.map((t) => `${t.previews} draft preview${t.previews === 1 ? '' : 's'} on ${t.ticker} ${timeframeLabel(t.timeframe)}`).join(', ')}
                  {' '}become attempts of the saved version (by Helper).
                </span>
              </div>
            )}
            <div className="helper-card-sub">Nothing is saved until you click.</div>
            <div className="helper-actions">
              <button type="button" className="helper-btn helper-btn--primary" onClick={save} disabled={!view.canSave}
                title="Save this draft as written above. Nothing else changes." data-testid="helper-confirm-save">
                <span className="helper-confirm-full">{view.primary?.full}</span>
                <span className="helper-confirm-short">{view.primary?.short}</span>
              </button>
              {view.canCancel && (
                <button type="button" className="helper-btn helper-btn--small" onClick={cancel}
                  title="Do not save; the draft stays in the chat" data-testid="helper-confirm-cancel">Cancel</button>
              )}
            </div>
            {view.error && <div className="helper-box helper-box--error" role="alert">{view.error}</div>}
          </>
        )}
        {view.state === 'saved' && (
          <>
            <div className="helper-card-ok">{view.text}</div>
            {view.savedStrategyId != null && (
              <HelperActionRow ctx={ctx} actions={[{ actionId: `c${dto.confirmId}-open`, type: 'OPEN_STRATEGY', payload: { strategyId: view.savedStrategyId, version: null } }]} />
            )}
          </>
        )}
        {view.state === 'failed' && (
          <>
            <div className="helper-box helper-box--error" role="alert">
              {view.failure.message}
              {view.failure.locator && <div>{view.failure.locator}</div>}
              <div>{view.text}</div>
            </div>
            {dto.draftId != null && (
              <HelperActionRow ctx={ctx} actions={[{ actionId: `c${dto.confirmId}-draft`, type: 'OPEN_DRAFT', payload: { draftId: dto.draftId } }]} />
            )}
          </>
        )}
        {view.state === 'conflict' && <div className="helper-card-warn">{view.text}</div>}
        {(view.state === 'cancelled' || view.state === 'expired' || view.state === 'superseded') && (
          <div className="helper-card-sub">{view.text}</div>
        )}
      </div>
    </div>
  );
}
