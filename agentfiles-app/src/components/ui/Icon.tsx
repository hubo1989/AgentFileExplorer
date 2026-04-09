import type { JSX } from "solid-js";
import {
  Activity,
  ArrowDownAZ,
  ArrowDownWideNarrow,
  Bot,
  ChartBar,
  Download,
  Eye,
  FileText,
  Filter,
  Flame,
  Folder,
  FolderGit2,
  FolderOpen,
  Layers,
  MessageCircle,
  Package,
  Pencil,
  ScrollText,
  ShoppingBag,
  Sparkles,
  Star,
  StarOff,
  Terminal,
  Trash2,
  TrendingUp,
  TriangleAlert,
  Zap,
} from "lucide-solid";
import { splitProps } from "solid-js";
import { TOOL_SVGS } from "../../lib/tool-icons";

const LUCIDE_ICONS = {
  activity: Activity,
  "arrow-down-a-z": ArrowDownAZ,
  "arrow-down-wide-narrow": ArrowDownWideNarrow,
  bot: Bot,
  "chart-bar": ChartBar,
  download: Download,
  eye: Eye,
  "file-text": FileText,
  filter: Filter,
  flame: Flame,
  folder: Folder,
  "folder-git-2": FolderGit2,
  "folder-open": FolderOpen,
  layers: Layers,
  "message-circle": MessageCircle,
  package: Package,
  pencil: Pencil,
  "scroll-text": ScrollText,
  "shopping-bag": ShoppingBag,
  sparkles: Sparkles,
  star: Star,
  "star-off": StarOff,
  terminal: Terminal,
  "trash-2": Trash2,
  "trending-up": TrendingUp,
  "triangle-alert": TriangleAlert,
  zap: Zap,
} as const;

export type IconName = keyof typeof LUCIDE_ICONS;

interface IconProps extends Omit<JSX.SvgSVGAttributes<SVGSVGElement>, "children"> {
  class?: string;
  label?: string;
  name?: IconName;
  size?: number;
  toolId?: string;
}

function buildA11yProps(label: string | undefined): Pick<
  JSX.SvgSVGAttributes<SVGSVGElement>,
  "aria-hidden" | "aria-label" | "role"
> {
  if (!label) {
    return {
      "aria-hidden": true,
      role: "presentation",
    };
  }

  return {
    "aria-label": label,
    role: "img",
  };
}

export function Icon(props: IconProps) {
  const [local, svgProps] = splitProps(props, [
    "class",
    "label",
    "name",
    "size",
    "toolId",
  ]);

  const a11yProps = buildA11yProps(local.label);
  const size = local.size ?? 16;
  const toolSvg = local.toolId ? TOOL_SVGS[local.toolId] : undefined;

  if (toolSvg) {
    return (
      <svg
        {...svgProps}
        {...a11yProps}
        viewBox={toolSvg.viewBox}
        width={size}
        height={size}
        fill="none"
        class={["af-tool-icon", local.class].filter(Boolean).join(" ")}
        innerHTML={toolSvg.paths}
      />
    );
  }

  if (!local.name) {
    return null;
  }

  const LucideIcon = LUCIDE_ICONS[local.name];
  if (!LucideIcon) {
    return null;
  }

  return (
    <LucideIcon
      {...svgProps}
      {...a11yProps}
      class={["af-lucide-icon", local.class].filter(Boolean).join(" ")}
      size={size}
      stroke-width={1.8}
    />
  );
}
