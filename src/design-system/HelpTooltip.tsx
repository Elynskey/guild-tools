import { Tooltip } from './Tooltip';
import { Icon } from './Icon';

interface HelpTooltipProps {
  text: string;
}

/** A small inline (?) glyph that reveals a sentence of explanation on hover/focus -- the one shared building block for onboarding help across every screen. No dismiss-state, no persistence: always available, costs nothing to leave in permanently. The glyph is a real button so keyboard users can reach it; Escape closes it. Don't place it inside a link or another button. */
export function HelpTooltip({ text }: HelpTooltipProps) {
  return (
    <Tooltip label={text} placement="right" wrap>
      <button type="button" className="crd-tip-trigger crd-tip-trigger--icon" aria-label="Help">
        <Icon name="circle-help" size={14} />
      </button>
    </Tooltip>
  );
}
