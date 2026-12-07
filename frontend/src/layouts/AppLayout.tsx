
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  LogOut,
  Menu,
  X,
  ArrowLeft,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/services/api";
import ThemeToggle from "@/components/ThemeToggle";
import { clearReferral, readReferral } from "@/utils/referral";
import { ACCOUNT_LINKS, GROUP_ICONS, NAV, type NavItem } from "./navigation";
import { RoleBadge } from "@/components/ui";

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

function NotificationBell() {
  const { data } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: async () =>
      (await api.get<{ count: number }>("/notifications/unread-count")).data.count,
    refetchInterval: 30_000,
  });

  return (
    <Link
      to="/notifications"
      aria-label={`Notifications${data ? `, ${data} unread` : ""}`}
      className="relative flex size-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
    >
      <Bell className="size-5" />
      {!!data && (
        <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-4 text-white">
          {data > 99 ? "99+" : data}
        </span>
      )}
    </Link>
  );
}

function SidebarUser({ collapsed = false }: { collapsed?: boolean }) {
  const { user } = useAuth();
  if (!user) return null;
  const initials = user.full_name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div className="shrink-0 border-t border-white/10 p-3" data-testid="sidebar-user">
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

const subLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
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

function NavGroup({ section, pathname }: { section: Section; pathname: string }) {
  const name = section.group as string;
  const Icon = GROUP_ICONS[name] ?? ChevronRight;
  const hasActive = section.items.some((i) => pathname === i.to || pathname.startsWith(i.to + "/"));
  const [open, setOpen] = useState(hasActive);
  useEffect(() => { if (hasActive) setOpen(true); }, [hasActive]);
  const id = `nav-group-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors hover:bg-white/10 ${hasActive ? "text-white" : "text-white/90"}`}
      >
        <Icon className="size-[18px]" aria-hidden /> <span className="flex-1 text-left">{name}</span>
        <ChevronDown className={`size-4 text-white/60 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />
      </button>
      {open && (
        <div id={id} className="ml-5 mt-0.5 space-y-0.5 border-l border-white/20 pl-2">
          {section.items.map(({ to, label, icon: ItemIcon }) => (
            <NavLink key={to + label} to={to} className={subLinkClass}><ItemIcon className="size-4" aria-hidden /> {label}</NavLink>
          ))}
        </div>
      )}
    </div>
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
  if (pathname.startsWith("/notifications")) return "Notifications";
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
  const title = pageTitle(location.pathname, [...items, ...ACCOUNT_LINKS[user.role].map((l) => ({ ...l }))]);

  const renderNav = (rail: boolean) => (
    <nav className={`flex-1 overflow-y-auto py-4 ${rail ? "flex flex-col items-center gap-1 px-2" : "space-y-1 px-3"}`} aria-label="Main">
      {rail
        ? sections.map((s, idx) => (
            <div key={(s.group ?? s.items[0].to) + idx} className={`flex w-full flex-col items-center gap-1 ${idx > 0 && s.group ? "mt-2 border-t border-white/15 pt-2" : ""}`}>
              {s.items.map(({ to, label, icon: I }) => (
                <NavLink key={to + label} to={to} className={railClass} title={label} aria-label={label}><I className="size-5" aria-hidden /></NavLink>
              ))}
            </div>
          ))
        : sections.map((s) =>
            s.group ? (
              <NavGroup key={s.group} section={s} pathname={location.pathname} />
            ) : (
              <NavLink key={s.items[0].to + s.items[0].label} to={s.items[0].to} className={linkClass}>
                {(() => {
                  const I = s.items[0].icon;
                  return <I className="size-[18px]" aria-hidden />;
                })()}{" "}
                {s.items[0].label}
              </NavLink>
            ),
          )}
    </nav>
  );

  return (
    <div className="flex h-full">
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
          <ThemeToggle />
          <NotificationBell />
          <ProfileMenu />
        </header>

        <main className="relative flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
