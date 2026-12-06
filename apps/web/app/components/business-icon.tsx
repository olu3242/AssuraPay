import React from 'react';
import { forwardRef, type Ref } from 'react';
import {
  Activity as GlyphActivity,
  Archive as GlyphArchive,
  ArrowLeftRight as GlyphArrowLeftRight,
  BadgeCheck as GlyphBadgeCheck,
  Banknote as GlyphBanknote,
  Bell as GlyphBell,
  Blocks as GlyphBlocks,
  BookOpen as GlyphBookOpen,
  Bot as GlyphBot,
  BriefcaseBusiness as GlyphBriefcaseBusiness,
  Building2 as GlyphBuilding2,
  CalendarDays as GlyphCalendarDays,
  ChartPie as GlyphChartPie,
  Check as GlyphCheck,
  CheckCheck as GlyphCheckCheck,
  ChevronDown as GlyphChevronDown,
  ChevronLeft as GlyphChevronLeft,
  ChevronRight as GlyphChevronRight,
  Circle as GlyphCircle,
  CircleCheck as GlyphCircleCheck,
  CircleDashed as GlyphCircleDashed,
  CircleDollarSign as GlyphCircleDollarSign,
  CircleDot as GlyphCircleDot,
  CircleHelp as GlyphCircleHelp,
  CirclePause as GlyphCirclePause,
  ClipboardCheck as GlyphClipboardCheck,
  Download as GlyphDownload,
  Eye as GlyphEye,
  Files as GlyphFiles,
  FileSearch as GlyphFileSearch,
  FileSignature as GlyphFileSignature,
  FileText as GlyphFileText,
  Filter as GlyphFilter,
  Flag as GlyphFlag,
  FolderOpen as GlyphFolderOpen,
  GitCompareArrows as GlyphGitCompareArrows,
  Handshake as GlyphHandshake,
  History as GlyphHistory,
  Home as GlyphHome,
  Info as GlyphInfo,
  Landmark as GlyphLandmark,
  Layers as GlyphLayers,
  Lightbulb as GlyphLightbulb,
  Link as GlyphLink,
  ListChecks as GlyphListChecks,
  LoaderCircle as GlyphLoaderCircle,
  LockKeyhole as GlyphLockKeyhole,
  LogIn as GlyphLogIn,
  Menu as GlyphMenu,
  MessageSquare as GlyphMessageSquare,
  Moon as GlyphMoon,
  Network as GlyphNetwork,
  OctagonX as GlyphOctagonX,
  PackageCheck as GlyphPackageCheck,
  Palette as GlyphPalette,
  Pause as GlyphPause,
  Pencil as GlyphPencil,
  Play as GlyphPlay,
  PlugZap as GlyphPlugZap,
  Plus as GlyphPlus,
  Presentation as GlyphPresentation,
  ReceiptText as GlyphReceiptText,
  Scale as GlyphScale,
  Search as GlyphSearch,
  SearchCheck as GlyphSearchCheck,
  Settings as GlyphSettings,
  ShieldAlert as GlyphShieldAlert,
  ShieldCheck as GlyphShieldCheck,
  ShoppingBag as GlyphShoppingBag,
  Sparkles as GlyphSparkles,
  Store as GlyphStore,
  Sun as GlyphSun,
  Tag as GlyphTag,
  TriangleAlert as GlyphTriangleAlert,
  Undo2 as GlyphUndo2,
  Upload as GlyphUpload,
  UserRoundPlus as GlyphUserRoundPlus,
  UsersRound as GlyphUsersRound,
  Wallet as GlyphWallet,
  Workflow as GlyphWorkflow,
  X as GlyphX,
  Clock as GlyphClock,
  Fingerprint as GlyphFingerprint,
  HardHat as GlyphHardHat,
  Code2 as GlyphCode2,
  Globe2 as GlyphGlobe2,
  type LucideIcon,
  type LucideProps,
} from 'lucide-react';

/** Generic SVG vocabulary only. Protected feature/agent mappings live outside the public bundle. */
export const ICON_REGISTRY = {
  activity: GlyphActivity,
  archive: GlyphArchive,
  exchange: GlyphArrowLeftRight,
  verified: GlyphBadgeCheck,
  deposit: GlyphBanknote,
  notification: GlyphBell,
  objects: GlyphBlocks,
  ledger: GlyphBookOpen,
  agent: GlyphBot,
  programme: GlyphBriefcaseBusiness,
  enterprise: GlyphBuilding2,
  calendar: GlyphCalendarDays,
  pending: GlyphClock,
  identity: GlyphFingerprint,
  construction: GlyphHardHat,
  software: GlyphCode2,
  trade: GlyphGlobe2,
  allocation: GlyphChartPie,
  check: GlyphCheck,
  approval: GlyphCheckCheck,
  'chevron-down': GlyphChevronDown,
  'chevron-left': GlyphChevronLeft,
  'chevron-right': GlyphChevronRight,
  circle: GlyphCircle,
  confirmed: GlyphCircleCheck,
  draft: GlyphCircleDashed,
  settlement: GlyphCircleDollarSign,
  selected: GlyphCircleDot,
  help: GlyphCircleHelp,
  restricted: GlyphCirclePause,
  inspection: GlyphClipboardCheck,
  export: GlyphDownload,
  visibility: GlyphEye,
  evidence: GlyphFiles,
  analysis: GlyphFileSearch,
  agreement: GlyphFileSignature,
  document: GlyphFileText,
  filter: GlyphFilter,
  milestone: GlyphFlag,
  related: GlyphFolderOpen,
  reconciliation: GlyphGitCompareArrows,
  confidence: GlyphHandshake,
  audit: GlyphHistory,
  home: GlyphHome,
  info: GlyphInfo,
  finance: GlyphLandmark,
  blueprint: GlyphLayers,
  advice: GlyphLightbulb,
  link: GlyphLink,
  criteria: GlyphListChecks,
  processing: GlyphLoaderCircle,
  reservation: GlyphLockKeyhole,
  login: GlyphLogIn,
  menu: GlyphMenu,
  message: GlyphMessageSquare,
  moon: GlyphMoon,
  relationships: GlyphNetwork,
  rejected: GlyphOctagonX,
  delivery: GlyphPackageCheck,
  branding: GlyphPalette,
  pause: GlyphPause,
  edit: GlyphPencil,
  play: GlyphPlay,
  integration: GlyphPlugZap,
  create: GlyphPlus,
  demo: GlyphPresentation,
  invoice: GlyphReceiptText,
  dispute: GlyphScale,
  search: GlyphSearch,
  validation: GlyphSearchCheck,
  configuration: GlyphSettings,
  risk: GlyphShieldAlert,
  compliance: GlyphShieldCheck,
  buyer: GlyphShoppingBag,
  assistance: GlyphSparkles,
  seller: GlyphStore,
  sun: GlyphSun,
  tag: GlyphTag,
  exception: GlyphTriangleAlert,
  refund: GlyphUndo2,
  upload: GlyphUpload,
  register: GlyphUserRoundPlus,
  counterparty: GlyphUsersRound,
  funding: GlyphWallet,
  workflow: GlyphWorkflow,
  blocked: GlyphX,
} satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof ICON_REGISTRY;
export const ICON_SIZES = { sm: 16, md: 20, lg: 24, xl: 32, hero: 48 } as const;
export type IconSize = keyof typeof ICON_SIZES;

function renderIcon(
  name: IconName,
  { size = 20, className = '', children, ...props }: LucideProps,
  ref?: Ref<SVGSVGElement>,
) {
  const Glyph = ICON_REGISTRY[name];
  const dimension =
    typeof size === 'number'
      ? Object.values(ICON_SIZES).reduce<number>(
          (closest, value) =>
            Math.abs(value - size) < Math.abs(closest - size) ? value : closest,
          20,
        )
      : 20;
  const labelled = Boolean(props['aria-label'] || props['aria-labelledby']);
  return (
    <Glyph
      {...props}
      ref={ref}
      data-icon={name}
      size={dimension}
      className={('business-icon ' + className).trim()}
      strokeWidth={1.8}
      focusable="false"
      aria-hidden={labelled ? undefined : true}
      role={labelled ? 'img' : undefined}
    >
      {children}
    </Glyph>
  );
}
export function BusinessIcon({
  name,
  size = 'md',
  label,
  className = '',
}: {
  name: IconName;
  size?: IconSize;
  label?: string;
  className?: string;
}) {
  return renderIcon(name, {
    size: ICON_SIZES[size],
    className,
    'aria-label': label,
    children: label ? <title>{label}</title> : undefined,
  });
}
/** Existing template components share the same glyph vocabulary and rendering contract. */
function compatibleIcon(name: IconName): LucideIcon {
  const Icon = forwardRef<SVGSVGElement, LucideProps>((props, ref) =>
    renderIcon(name, props, ref),
  );
  Icon.displayName = 'BusinessIcon(' + name + ')';
  return Icon;
}
export type { LucideIcon };
export const UploadCloud = compatibleIcon('upload');
export const FileText = compatibleIcon('document');
export const Check = compatibleIcon('check');
export const LockKeyhole = compatibleIcon('reservation');
export const Sparkles = compatibleIcon('assistance');
export const Circle = compatibleIcon('circle');
export const CheckCircle2 = compatibleIcon('confirmed');
export const PencilLine = compatibleIcon('edit');
export const ShieldCheck = compatibleIcon('compliance');
export const Clock = compatibleIcon('pending');
export const Lock = compatibleIcon('reservation');
export const ChevronLeft = compatibleIcon('chevron-left');
export const ChevronRight = compatibleIcon('chevron-right');
export const Menu = compatibleIcon('menu');
export const X = compatibleIcon('blocked');
export const Sun = compatibleIcon('sun');
export const Moon = compatibleIcon('moon');
export const BadgeCheck = compatibleIcon('verified');
export const Fingerprint = compatibleIcon('identity');
export const ChevronDown = compatibleIcon('chevron-down');
export const Building2 = compatibleIcon('enterprise');
export const CircleCheck = compatibleIcon('confirmed');
export const Briefcase = compatibleIcon('programme');
export const HardHat = compatibleIcon('construction');
export const Code2 = compatibleIcon('software');
export const Globe2 = compatibleIcon('trade');
