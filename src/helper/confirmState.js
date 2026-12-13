// src/helper/confirmState.js
//
// The save confirmation in the Helper chat (owner addition; screener architect_assistant_stage2_v1.md
// §4, designer_assistant_stage2_v1.md §4.2). The server is authoritative: the block's data is a
// ConfirmDTO `{confirmId, state: PENDING | SAVED | CANCELLED | EXPIRED | SUPERSEDED | FAILED, mode,
// target {kind: NEW} | {kind: EXISTING, strategyId, strategyName, currentVersion, nextVersion}, name,
// rules, carriedTries, saved?, failure? {code, message, path, locator}}`. Only the user's click on the
// primary button saves (POST /api/agent/confirms/{id}/save from the browser); Enter never does.
// Pure: confirmView turns the DTO + the local click state into what the block shows.

const SERVER_STATES = ['PENDING', 'SAVED', 'CANCELLED', 'EXPIRED', 'SUPERSEDED', 'FAILED'];
const CONFLICT_CODES = ['AGENT_TARGET_CHANGED', 'NAME_EXISTS'];

const isNew = (dto) => dto?.mode === 'NEW_STRATEGY' || dto?.target?.kind === 'NEW' || !dto?.target?.strategyId;

/** "Save as v1" / "Save as v4 of «Price vs MA»" and the narrow "Save as v4". */
export const confirmPrimaryLabel = (dto) => {
  if (isNew(dto)) return { full: 'Save as v1', short: 'Save as v1' };
  const v = dto?.target?.nextVersion ?? ((dto?.target?.currentVersion ?? 0) + 1);
  const name = dto?.target?.strategyName || dto?.name || '';
  return { full: `Save as v${v}${name ? ` of «${name}»` : ''}`, short: `Save as v${v}` };
};

/** The "Will create …" line above the rules. */
export const confirmTargetLine = (dto) => {
  if (isNew(dto)) return `Will create a new strategy «${dto?.name || ''}» v1`;
  const t = dto?.target || {};
  const next = t.nextVersion ?? ((t.currentVersion ?? 0) + 1);
  return `Will create v${next} of «${t.strategyName || dto?.name || ''}» (v${t.currentVersion ?? next - 1} stays as it is)`;
};

/** The conflict sentence of a FAILED confirmation (a newer version of the target / the name taken). */
export const conflictText = (dto, failure) => {
  const code = failure?.code;
  if (code === 'AGENT_TARGET_CHANGED') {
    const cur = failure?.currentVersion ?? dto?.target?.currentVersion;
    const name = dto?.target?.strategyName || dto?.name || 'The strategy';
    return cur != null
      ? `«${name}» has v${cur} now — saving would create v${cur + 1}. Ask the Helper to prepare the save again.`
      : `«${name}» has a newer version now. Ask the Helper to prepare the save again.`;
  }
  if (code === 'NAME_EXISTS') {
    return `A strategy named «${dto?.name || ''}» already exists. Ask the Helper to prepare the save again with another name.`;
  }
  return null;
};

/**
 * What the confirmation block shows.
 * @param {Object} dto the ConfirmDTO (block data, or the re-read one)
 * @param {{saving?: boolean, error?: string|null}} local the click in flight / a transient failure
 * @returns {{state: string, primary: {full, short}|null, canSave: boolean, canCancel: boolean,
 *   text: string|null, failure: {message, locator}|null, savedStrategyId: number|null}}
 */
export const confirmView = (dto, local = {}) => {
  const raw = SERVER_STATES.includes(dto?.state) ? dto.state : 'PENDING';
  const base = { primary: null, canSave: false, canCancel: false, text: null, failure: null, savedStrategyId: null, error: null };
  if (raw === 'PENDING') {
    if (local.saving) return { ...base, state: 'saving', primary: { full: 'Saving…', short: 'Saving…' } };
    return {
      ...base, state: 'pending', primary: confirmPrimaryLabel(dto), canSave: true, canCancel: true,
      error: local.error || null,
    };
  }
  if (raw === 'SAVED') {
    const v = dto?.saved?.version ?? 1;
    return {
      ...base, state: 'saved', text: `✓ Saved as «${dto?.name || ''}» v${v}.`,
      savedStrategyId: dto?.saved?.strategyId ?? dto?.target?.strategyId ?? null,
    };
  }
  if (raw === 'CANCELLED') return { ...base, state: 'cancelled', text: 'Not saved (cancelled).' };
  if (raw === 'EXPIRED') {
    return { ...base, state: 'expired', text: 'This confirmation expired (the draft changed or the chat is older than 7 days). Ask again.' };
  }
  if (raw === 'SUPERSEDED') return { ...base, state: 'superseded', text: 'Replaced by the confirmation below.' };
  // FAILED: a conflict, or the validator's 400
  const f = dto?.failure || {};
  if (CONFLICT_CODES.includes(f.code)) return { ...base, state: 'conflict', text: conflictText(dto, f) };
  return {
    ...base,
    state: 'failed',
    failure: { message: f.message || 'The strategy is not valid.', locator: f.locator || f.path || null },
    text: 'Nothing was saved. Ask the Helper to fix it, or open the draft and fix it yourself.',
  };
};

/**
 * After a failed save click: what to do. `refetch` = re-read the confirmation (the server moved it
 * to FAILED / EXPIRED / another state); `error` = a transient failure shown under the buttons (the
 * confirmation stays pending).
 */
export const saveFailureOutcome = (err) => {
  const status = err?.status;
  const code = err?.code || err?.body?.error || null;
  if (status === 400 || status === 409 || status === 404) return { refetch: true, error: null, code };
  if (status === 403) return { refetch: false, error: 'This save can only be clicked in the app.', code };
  if (status === undefined || status === null) return { refetch: false, error: 'The server did not answer. Nothing was saved; try again.', code };
  return { refetch: false, error: `Nothing was saved: ${err?.detail || err?.message || `error ${status}`}.`, code };
};

/**
 * A local ConfirmDTO patch for a failed save when the re-read is not possible (the server stays
 * authoritative: a reload re-reads it).
 */
export const localFailure = (dto, err) => {
  const code = err?.code || err?.body?.error || null;
  const body = err?.body || {};
  if (code === 'AGENT_TARGET_CHANGED' || code === 'NAME_EXISTS') {
    return { ...dto, state: 'FAILED', failure: { code, currentVersion: body.currentVersion ?? null } };
  }
  if (code === 'AGENT_DRAFT_STALE') return { ...dto, state: 'EXPIRED' };
  if (code === 'AGENT_CONFIRM_STATE' && SERVER_STATES.includes(body.state)) return { ...dto, state: body.state };
  if (err?.status === 400) {
    return { ...dto, state: 'FAILED', failure: { code: 'VALIDATION', message: body.message || err?.detail || null, path: body.path || null, locator: body.locator || null } };
  }
  if (err?.status === 404) return { ...dto, state: 'EXPIRED' };
  return dto;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * On first render (a restored chat too): 'read' = re-read the server's state; 'skip' = the stored
 * state is final (only a PENDING one can still change); 'expire' = a PENDING one more than a day past
 * its `expiresAt` (server local time; the day's margin covers any time-zone difference): the server
 * has forgotten it, so it shows as expired without asking (no 404 in the console).
 */
export const confirmRereadStep = (dto, now = Date.now()) => {
  if (!dto || dto.confirmId == null) return 'skip';
  if (SERVER_STATES.includes(dto.state) && dto.state !== 'PENDING') return 'skip';
  const exp = typeof dto.expiresAt === 'string' ? Date.parse(dto.expiresAt) : NaN;
  if (Number.isFinite(exp) && now - exp > DAY_MS) return 'expire';
  return 'read';
};
