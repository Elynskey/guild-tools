import {
  Activity,
  ArrowRight,
  Bell,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleQuestionMark,
  ClipboardCopy,
  Copy,
  Download,
  ExternalLink,
  Folder,
  Gem,
  Hammer,
  HeartHandshake,
  Info,
  KeyRound,
  LogIn,
  MessageCircle,
  Pencil,
  Plus,
  Radar,
  RotateCw,
  ScrollText,
  Search,
  Send,
  Settings,
  Shield,
  Skull,
  SlidersHorizontal,
  Swords,
  Trash2,
  TriangleAlert,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { ComponentType, CSSProperties } from 'react';

/** Ported from _ds_bundle.js's Icon.jsx. Swaps the CDN lucide-static mask for the
 * lucide-react package (removes a runtime third-party network dependency). */

/**
 * Every icon the app uses, by the kebab-case name callers pass. Named imports let the bundler
 * drop the rest of lucide (about 1,600 icons); `import * as` kept all of them. To use a new
 * icon, import it above and add it here. Some names are lucide's older aliases kept so call
 * sites didn't change: alert-triangle and triangle-alert are the same icon, bar-chart-3 is
 * chart-column, circle-help is circle-question-mark.
 */
type IconComponent = ComponentType<{ size?: number; color?: string; style?: CSSProperties; className?: string }>;

const ICONS: Record<string, IconComponent> = {
  activity: Activity,
  'alert-triangle': TriangleAlert,
  'arrow-right': ArrowRight,
  'bar-chart-3': ChartColumn,
  bell: Bell,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevron-up': ChevronUp,
  'circle-help': CircleQuestionMark,
  'clipboard-copy': ClipboardCopy,
  copy: Copy,
  download: Download,
  'external-link': ExternalLink,
  folder: Folder,
  gem: Gem,
  hammer: Hammer,
  'heart-handshake': HeartHandshake,
  info: Info,
  'key-round': KeyRound,
  'log-in': LogIn,
  'message-circle': MessageCircle,
  pencil: Pencil,
  plus: Plus,
  radar: Radar,
  'rotate-cw': RotateCw,
  'scroll-text': ScrollText,
  search: Search,
  send: Send,
  settings: Settings,
  shield: Shield,
  skull: Skull,
  'sliders-horizontal': SlidersHorizontal,
  swords: Swords,
  'trash-2': Trash2,
  'triangle-alert': TriangleAlert,
  trophy: Trophy,
  users: Users,
  x: X,
};

export interface IconProps {
  name: string;
  size?: number;
  color?: string;
  style?: CSSProperties;
  className?: string;
  title?: string;
}

export function Icon({ name, size = 16, color, style, className = '', title }: IconProps) {
  const Glyph = ICONS[name];

  if (!Glyph) {
    return <span role="presentation" className={className} style={{ width: size, height: size, ...style }} />;
  }

  return (
    <Glyph
      size={size}
      color={color ?? 'currentColor'}
      className={className}
      style={style}
      {...(title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true })}
    />
  );
}
