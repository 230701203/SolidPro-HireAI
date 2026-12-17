import {
  Briefcase,
  CalendarClock,
  CalendarDays,
  Award,
  FlaskConical,
  MonitorCheck,
  Upload,
  Video,
  ClipboardCheck,
  ListChecks,
  PenLine,
  Library,
  LifeBuoy,
  FileText,
  LayoutDashboard,
  ScrollText,
  Search,
  Settings,
  Share2,
  UserCircle,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/types";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shown only when the user holds this permission (admins always do). UX only; the API enforces it. */
  permission?: string;
  /** Shown when the user holds at least one of these permissions. */
  anyPermission?: string[];
  /** Other paths that belong to this item (for example a sub-page opened from it). */
  also?: string[];
  /** Sidebar section this item sits under. Items without a group are shown on their own. */
  group?: string;
}

/** Icon for each collapsible sidebar section. */
export const GROUP_ICONS: Record<string, LucideIcon> = {
  Hiring: Briefcase,
  "Tests & Interviews": ClipboardCheck,
  Administration: Settings,
  "My Applications": FileText,
  "My Assessments": PenLine,
};

/** Account pages live in the profile dropdown in the header instead of the sidebar. */
export const ACCOUNT_LINKS: Record<Role, { to: string; label: string; icon: LucideIcon }[]> = {
  admin: [{ to: "/profile", label: "My Profile", icon: UserCog }],
  employee: [{ to: "/profile", label: "My Profile", icon: UserCog }],
  applicant: [
    { to: "/applicant/profile", label: "My Profile", icon: UserCircle },
    { to: "/profile", label: "Account Settings", icon: Settings },
  ],
};

/** Only pages that exist in the current phase are listed, so there are no dead links. */
export const NAV: Record<Role, NavItem[]> = {
  admin: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/openings", label: "Job Openings", icon: Briefcase, group: "Hiring" },
    { to: "/applications", label: "Applications", icon: FileText, group: "Hiring" },
    { to: "/referrals", label: "Referrals", icon: Share2, group: "Hiring" },
    { to: "/bulk", label: "Bulk Screening", icon: Upload, group: "Hiring" },
    { to: "/assessments", label: "Assessments", icon: ClipboardCheck, group: "Tests & Interviews" },
    { to: "/question-bank", label: "Question Bank", icon: Library, group: "Tests & Interviews" },
    { to: "/schedules", label: "Test Schedules", icon: CalendarClock, group: "Tests & Interviews" },
    { to: "/evaluation", label: "Test Evaluation", icon: ListChecks, group: "Tests & Interviews" },
    { to: "/results", label: "Results", icon: Award, also: ["/analytics"], group: "Tests & Interviews" },
    { to: "/interviews", label: "Interviews", icon: Video, group: "Tests & Interviews" },
    { to: "/admin/users", label: "User Management", icon: Users, group: "Administration" },
    { to: "/admin/logs", label: "Activity Logs", icon: ScrollText, also: ["/admin/audit-logs", "/admin/email-logs"], group: "Administration" },
    { to: "/admin/settings", label: "System Settings", icon: Settings, group: "Administration" },
    { to: "/help", label: "Help Center", icon: LifeBuoy, group: "Support" },
  ],
  employee: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/openings", label: "My Assigned Openings", icon: Briefcase, group: "Hiring" },
    { to: "/applications", label: "Applications", icon: FileText, permission: "review_applications", group: "Hiring" },
    { to: "/referrals", label: "Referrals", icon: Share2, group: "Hiring" },
    { to: "/bulk", label: "Bulk Screening", icon: Upload, permission: "bulk_upload_resumes", group: "Hiring" },
    { to: "/assessments", label: "Assessments", icon: ClipboardCheck, anyPermission: ["generate_assessments", "approve_assessments"], group: "Tests & Interviews" },
    { to: "/question-bank", label: "Question Bank", icon: Library, anyPermission: ["manage_question_bank", "generate_assessments", "approve_assessments"], group: "Tests & Interviews" },
    { to: "/schedules", label: "Test Schedules", icon: CalendarClock, permission: "schedule_tests", group: "Tests & Interviews" },
    { to: "/evaluation", label: "Test Evaluation", icon: ListChecks, permission: "review_results", group: "Tests & Interviews" },
    { to: "/results", label: "Results", icon: Award, permission: "review_results", also: ["/analytics"], group: "Tests & Interviews" },
    { to: "/interviews", label: "Interviews", icon: Video, group: "Tests & Interviews" },
    { to: "/help", label: "Help Center", icon: LifeBuoy, group: "Support" },
  ],
  applicant: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/jobs", label: "Browse Jobs", icon: Search, group: "My Applications" },
    { to: "/my-applications", label: "My Applications", icon: FileText, group: "My Applications" },
    { to: "/my-tests", label: "My Tests", icon: PenLine, group: "My Assessments" },
    { to: "/system-check", label: "System Check", icon: MonitorCheck, group: "My Assessments" },
    { to: "/mock-test", label: "Mock Test", icon: FlaskConical, group: "My Assessments" },
    { to: "/my-results", label: "My Results", icon: Award, group: "My Assessments" },
    { to: "/my-interviews", label: "My Interviews", icon: Video, group: "My Assessments" },
    { to: "/help", label: "Help Center", icon: LifeBuoy, group: "Support" },
  ],
};

/** Does this path belong to the nav item (its own page, a page under it, or one of its extra paths)? */
export function itemMatches(item: NavItem, pathname: string): boolean {
  return [item.to, ...(item.also ?? [])].some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** Calendar is an icon at the bottom of the sidebar, not a menu item; it keeps a title and its own page. */
export const CALENDAR_LINK: NavItem = { to: "/calendar", label: "Calendar", icon: CalendarDays };
