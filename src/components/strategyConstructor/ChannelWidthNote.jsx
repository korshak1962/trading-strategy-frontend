// src/components/strategyConstructor/ChannelWidthNote.jsx
//
// The grey line at a width condition and "Use as Min channel width" (designer_channel_min_width_v1 §5): the last item
// of the condition's row. The text says how the condition relates to the strategy's Min channel width; the button
// (entry rules; % of price or × ATR, stage 2) moves the number and its unit to the setting and removes the bound.
import { useChannelMinWidth } from './ChannelMinWidthContext';
import { RUN, timeframesText } from '../../api/timeframes';
import { COMMON, commonTimeframes, minWidthFieldFor, minWidthName, valueText, widthNoteOf } from './channelMinWidth';

/**
 * @param {Object} props
 * @param {Object} props.rc the rule's condition `{id, condition, links}`
 * @param {string} props.signalType
 * @param {number} props.ruleIndex
 * @param {number} props.condIndex
 * @param {boolean} props.hasErrors the condition has an error: no note
 * @param {boolean} props.disabled
 */
export default function ChannelWidthNote({ rc, signalType, ruleIndex, condIndex, hasErrors = false, disabled = false }) {
  const ctx = useChannelMinWidth();
  if (!ctx || hasErrors || !ctx.fields?.any) return null;
  const note = widthNoteOf({ rc, signalType, setting: ctx.setting, fields: ctx.fields, axes: ctx.axes, unitMeta: ctx.unitMeta });
  if (!note) return null;
  const own = note.offer && minWidthFieldFor(ctx.setting, ctx.fields, note.offer.tf) !== COMMON && note.offer.unit === ctx.unit
    ? note.offer.tf : null;
  const common = commonTimeframes(ctx.setting, ctx.fields);
  const makes = own && own !== RUN ? minWidthName(own)
    : ctx.setting && common.length > 1 && common.length < ctx.fields.tfs.length && note.offer?.unit === ctx.unit
      ? `Min channel width for ${timeframesText(common)} channels` : 'Min channel width of the whole strategy';
  const id = `cmw-use-r${ruleIndex}-c${condIndex}`;
  return (
    <div className="mt-1 ml-7 flex flex-wrap items-start gap-x-3 gap-y-1" data-testid="channel-width-note">
      <span className="text-xs text-gray-600 flex-1 min-w-0">{note.text}</span>
      {note.offer && (
        <button id={id} type="button" disabled={disabled} onClick={() => ctx.useAs(ruleIndex, condIndex, id)}
          className="py-0.5 px-2 border rounded text-xs text-gray-700 hover:bg-gray-100 disabled:text-gray-400"
          title={`Makes ${valueText(note.offer.value, note.offer.unit)} the ${makes} and removes this condition. Nothing is saved until you press Save.`}
          data-testid="channel-width-use-as">
          Use as Min channel width
        </button>
      )}
    </div>
  );
}
