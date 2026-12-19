import {
  LayoutDashboard, PenSquare, CalendarDays, Send, FileText, Images, Frame, Sparkles, BarChart3, Link2, Settings, Repeat2,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; group: "main" | "content" | "create" | "insights" | "system" };

export const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, group: "main" },
  { href: "/create", label: "Create Post", icon: PenSquare, group: "main" },
  { href: "/calendar", label: "Content Calendar", icon: CalendarDays, group: "main" },
  { href: "/posts", label: "Published Posts", icon: Send, group: "content" },
  { href: "/drafts", label: "Drafts", icon: FileText, group: "content" },
  { href: "/media", label: "Media Library", icon: Images, group: "content" },
  { href: "/thumbnails", label: "Thumbnail Studio", icon: Frame, group: "create" },
  { href: "/studio", label: "AI Creative Studio", icon: Sparkles, group: "create" },
  { href: "/repurpose", label: "Repurpose", icon: Repeat2, group: "create" },
  { href: "/analytics", label: "Analytics", icon: BarChart3, group: "insights" },
  { href: "/accounts", label: "Social Accounts", icon: Link2, group: "system" },
  { href: "/settings", label: "Settings", icon: Settings, group: "system" },
];

export const GROUP_LABEL: Record<NavItem["group"], string> = { main: "Command", content: "Content", create: "Creative", insights: "Insights", system: "System" };

export function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}
