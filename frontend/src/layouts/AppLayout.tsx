
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";

import {
  ChevronLeft,
  ChevronRight,
  Clock,
  LogOut,
  Menu,
  X,
  ArrowLeft,
  CalendarDays,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ChatButton } from "@/components/ChatCenter";
import { NotificationBell, NotificationPopups } from "@/components/NotificationCenter";
import { api } from "@/services/api";
import ThemeToggle from "@/components/ThemeToggle";
import { clearReferral, readReferral } from "@/utils/referral";
import { ACCOUNT_LINKS, CALENDAR_LINK, GROUP_ICONS, NAV, itemMatches, type NavItem } from "./navigation";
import { RoleBadge } from "@/components/ui";
import { OfflineBanner, SkipLink, usePageTitle, useScrollTopOnNavigate } from "@/components/PageChrome";

function Logo({ collapsed = false }: { collapsed?: boolean }) {
  if (collapsed) {
    return (
      <Link to="/dashboard" aria-label="Solid HIRE home" className="mx-auto flex size-10 items-center justify-center rounded-xl bg-white p-1.5">
        <img src="/solidprogroup_logo.png" alt="" className="size-full object-contain" />
      </Link>
    );
  }
  return (
    <Link to="/dashboard" className="flex flex-col items-center leading-none" aria-label="Solid HIRE home">
      <img src="/solidpro-wordmark-white.png" alt="SolidPro" className="h-7 w-auto" />
      <span className="mt-1.5 text-[11px] font-semibold tracking-[0.18em] text-white/90">HIRE</span>
    </Link>
  );
}

function DateTimeDisplay() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  const date = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(now);

  const time = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(now);

  return (
    <div
      className="flex items-center gap-3 text-slate-600"
      aria-label={`Current date ${date}, current time ${time}`}
    >
      <div className="flex items-center gap-2">
        <Clock className="size-[18px] text-slate-500" aria-hidden />
        <time dateTime={now.toISOString()} className="hidden text-sm sm:inline">
          {date}
        </time>
        <time dateTime={now.toISOString()} className="text-sm tabular-nums">
          {time}
        </time>
      </div>
    </div>
  );
}

function SidebarUser({ collapsed = false }: { collapsed?: boolean }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user) return null;
  const initials = user.full_name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const onCalendar = pathname === "/calendar" || pathname.startsWith("/calendar/");
  const tools = (
    <div className={collapsed ? "flex flex-col items-center gap-1" : "flex items-center justify-around"} role="group" aria-label="Quick tools">
      <ThemeToggle variant="sidebar" />
      <NavLink to="/calendar" aria-label="Calendar" title="Calendar" aria-current={onCalendar ? "page" : undefined}
        className={`flex size-10 items-center justify-center rounded-xl ${onCalendar ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"}`}>
        <CalendarDays className="size-5" aria-hidden />
      </NavLink>
      <ChatButton variant="sidebar" collapsed={collapsed} />
    </div>
  );
  return (
    <div className="shrink-0 space-y-2 border-t border-white/10 p-3" data-testid="sidebar-user">
      {tools}
      <div className={`flex items-center gap-3 rounded-xl bg-white/10 ${collapsed ? "justify-center p-2" : "px-3 py-2.5"}`} title={collapsed ? `${user.full_name} (${user.email})` : undefined}>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-xs font-semibold text-white">{initials}</span>
        {!collapsed && (
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium leading-tight text-white">{user.full_name}</span>
            <span className="block truncate text-xs text-white/70">{user.email}</span>
          </span>
        )}
      </div>
    </div>
  );
}

function ProfileMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) =>
      ref.current &&
      !ref.current.contains(e.target as Node) &&
      setOpen(false);

    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  if (!user) return null;

  const initials = user.full_name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        title={user.full_name}
        className="flex size-10 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white ring-2 ring-brand-600 ring-offset-2 ring-offset-white hover:bg-brand-700"
      >
        {initials}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
        >
          <div className="px-3 py-2">
            <p className="truncate text-sm font-medium">{user.full_name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
            <div className="mt-1">
              <RoleBadge role={user.role} />
            </div>
          </div>

          <hr className="my-1 border-slate-100" />

          {ACCOUNT_LINKS[user.role].map((l) => (
            <button
              key={l.to}
              role="menuitem"
              onClick={() => {
                setOpen(false);
                navigate(l.to);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-50"
            >
              <l.icon className="size-4" /> {l.label}
            </button>
          ))}

          <button
            role="menuitem"
            onClick={async () => {
              await logout();
              navigate("/login");
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
    isActive ? "bg-white/15 text-white before:absolute before:-left-3 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-white" : "text-white/80 hover:bg-white/10 hover:text-white"
  }`;

const railClass = ({ isActive }: { isActive: boolean }) =>
  `relative flex size-11 items-center justify-center rounded-xl transition-colors ${
    isActive ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
  }`;

type Section = { group: string | null; items: NavItem[] };

/** Keep the original order; items that share a group are gathered under the first one's position. */
function toSections(items: NavItem[]): Section[] {
  const out: Section[] = [];
  for (const item of items) {
    if (!item.group) { out.push({ group: null, items: [item] }); continue; }
    const existing = out.find((s) => s.group === item.group);
    if (existing) existing.items.push(item); else out.push({ group: item.group, items: [item] });
  }
  return out;
}

/** A main module in the sidebar: one link that opens the module's first page; the module's other pages are the tabs on top of the page. */
function ModuleLink({ section, pathname, rail }: { section: Section; pathname: string; rail: boolean }) {
  const name = section.group as string;
  const Icon = GROUP_ICONS[name] ?? ChevronRight;
  const active = section.items.some((i) => itemMatches(i, pathname));
  const cls = rail ? railClass({ isActive: active }) : `${linkClass({ isActive: active })}`;
  return (
    <Link to={section.items[0].to} className={cls} aria-current={active ? "page" : undefined} title={rail ? name : undefined} aria-label={rail ? name : undefined}>
      <Icon className={rail ? "size-5" : "size-[18px]"} aria-hidden />{!rail && <> {name}</>}
    </Link>
  );
}

/** The pages of the current module, laid out across the top. */
function ModuleTabs({ sections, pathname }: { sections: Section[]; pathname: string }) {
  const section = sections.find((s) => s.group && s.items.length > 1 && s.items.some((i) => itemMatches(i, pathname)));
  if (!section) return null;
  const best = section.items.filter((i) => itemMatches(i, pathname)).reduce((a, b) => (b.to.length > a.to.length ? b : a));
  return (
    <nav aria-label={`${section.group} pages`} className="mb-6 flex flex-wrap gap-x-1 border-b border-slate-200">
      {section.items.map(({ to, label, icon: I }) => (
        <Link key={to + label} to={to} aria-current={best.to === to ? "page" : undefined}
          className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${best.to === to ? "border-brand-700 text-brand-700" : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"}`}>
          <I className="size-4" aria-hidden /> {label}
        </Link>
      ))}
    </nav>
  );
}

const SIDEBAR_KEY = "solid-hire-sidebar";

function useCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) === "collapsed"; } catch { return false; }
  });
  const toggle = () => setCollapsed((c) => {
    const next = !c;
    try { localStorage.setItem(SIDEBAR_KEY, next ? "collapsed" : "expanded"); } catch { /* still applied for this visit */ }
    return next;
  });
  return [collapsed, toggle];
}

/** Title shown at the left of the top bar: the nav entry whose path best matches the current page. */
function pageTitle(pathname: string, items: NavItem[]): string {
  let best: NavItem | undefined;
  for (const i of items) {
    if (pathname === i.to || pathname.startsWith(i.to + "/")) if (!best || i.to.length > best.to.length) best = i;
  }
  if (best) return best.label;
  if (pathname.startsWith("/profile") || pathname.startsWith("/applicant/profile")) return "My Profile";
  return "";
}

/**
 * In-app trail of pages visited, so "Back" returns to the previous page or module without bouncing between
 * two pages. It is a link, so the unsaved-changes guard on forms still asks before leaving.
 */
function useBackTarget(path: string): string | null {
  const stack = useRef<string[]>([]);
  const s = stack.current;
  if (s[s.length - 1] !== path) {
    if (s.length >= 2 && s[s.length - 2] === path) s.pop(); // went back
    else { s.push(path); if (s.length > 50) s.shift(); }
  }
  return s.length >= 2 ? s[s.length - 2] : null;
}

export default function AppLayout() {
  const { user, hasPermission } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const backTo = useBackTarget(location.pathname + location.search);

  const navigate = useNavigate();
  const [collapsed, toggleCollapsed] = useCollapsed();

  useEffect(() => setMobileOpen(false), [location.pathname]);
  usePageTitle(user?.role, location.pathname);
  useScrollTopOnNavigate(location.pathname);

  // A candidate who opened an invite link before signing in: attach the referral, then show them the position.
  const role = user?.role;
  useEffect(() => {
    if (!role) return;
    const pending = readReferral();
    if (!pending) return;
    if (role !== "applicant") { clearReferral(); return; }
    if (location.pathname !== "/dashboard") return;
    let cancelled = false;
    void (async () => {
      if (pending.token) { try { await api.post("/referrals/claim", { token: pending.token }); } catch { /* expired or used: they can still apply */ } }
      clearReferral();
      if (!cancelled) navigate(pending.openingId ? `/jobs/${pending.openingId}` : "/jobs", { replace: true });
    })();
    return () => { cancelled = true; };
  }, [role, location.pathname, navigate]);

  if (!user) return null;

  const items = NAV[user.role].filter(
    (i) =>
      (!i.permission || hasPermission(i.permission)) &&
      (!i.anyPermission || i.anyPermission.some(hasPermission)),
  );

  const sections = toSections(items);
  const title = pageTitle(location.pathname, [...items, CALENDAR_LINK, ...ACCOUNT_LINKS[user.role].map((l) => ({ ...l }))]);

  const renderNav = (rail: boolean) => (
    <nav className={`flex-1 overflow-y-auto py-4 ${rail ? "flex flex-col items-center gap-1 px-2" : "space-y-1 px-3"}`} aria-label="Main">
      {sections.map((s) =>
        s.group ? (
          <ModuleLink key={s.group} section={s} pathname={location.pathname} rail={rail} />
        ) : rail ? (
          <NavLink key={s.items[0].to} to={s.items[0].to} className={railClass} title={s.items[0].label} aria-label={s.items[0].label}>{(() => { const I = s.items[0].icon; return <I className="size-5" aria-hidden />; })()}</NavLink>
        ) : (
          <NavLink key={s.items[0].to} to={s.items[0].to} className={linkClass}>
            {(() => { const I = s.items[0].icon; return <I className="size-[18px]" aria-hidden />; })()} {s.items[0].label}
          </NavLink>
        ),
      )}
    </nav>
  );

  return (
    <div className="flex h-full">
      <SkipLink />
      <aside className={`relative z-20 hidden shrink-0 flex-col bg-brand-700 text-white transition-[width] duration-200 lg:flex ${collapsed ? "w-[84px]" : "w-64"}`}>
        <div className="flex h-[68px] shrink-0 items-center justify-center border-b border-white/10 px-4">
          <Logo collapsed={collapsed} />
        </div>
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          className="absolute -right-3.5 top-[22px] z-30 flex size-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-brand-700 shadow-md hover:bg-slate-50"
        >
          {collapsed ? <ChevronRight className="size-4" aria-hidden /> : <ChevronLeft className="size-4" aria-hidden />}
        </button>
        {renderNav(collapsed)}
        <SidebarUser collapsed={collapsed} />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <aside className="relative flex h-full w-72 flex-col bg-brand-700 text-white shadow-xl">
            <div className="flex h-[68px] shrink-0 items-center justify-between border-b border-white/10 px-5">
              <Logo />
              <button
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-1.5 text-white/80 hover:bg-white/10"
              >
                <X className="size-5" />
              </button>
            </div>
            {renderNav(false)}
            <SidebarUser />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <NotificationPopups userId={user?.id} />
        <OfflineBanner />
        <header className="flex h-[68px] shrink-0 items-center gap-3 border-b border-slate-200/70 bg-white px-4 sm:px-6">
          <button
            className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>

          {backTo && (
            <Link to={backTo} aria-label="Go back to the previous page" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100">
              <ArrowLeft className="size-4" aria-hidden /> Back
            </Link>
          )}
          <p className="hidden min-w-0 truncate text-[15px] font-semibold text-slate-900 sm:block" data-testid="page-title">{title}</p>
          <div className="flex-1" />

          <DateTimeDisplay />
          <NotificationBell />
          <ProfileMenu />
        </header>

        <main id="main-content" tabIndex={-1} className="relative flex-1 overflow-y-auto p-4 outline-none sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">
            <ModuleTabs sections={sections} pathname={location.pathname} />
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
