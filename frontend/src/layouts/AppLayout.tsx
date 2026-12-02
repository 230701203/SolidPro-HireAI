
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import {
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/services/api";
import ThemeToggle from "@/components/ThemeToggle";
import { clearReferral, readReferral } from "@/utils/referral";
import { ACCOUNT_LINKS, GROUP_ICONS, NAV, type NavItem } from "./navigation";
import { RoleBadge } from "@/components/ui";

function Logo() {
  return (
    <Link to="/dashboard" className="flex items-center gap-2.5">
      <img
        src="/solidprogroup_logo.png"
        alt="SolidPro Company Logo"
        className="h-10 w-10 object-contain"
      />

      <span className="leading-tight">
        <span className="block text-sm font-semibold text-slate-900">
          Solid HIRE
        </span>
        <span className="block text-[11px] text-slate-500">
          SolidPro Groups
        </span>
      </span>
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
      <div className="hidden items-center gap-2 sm:flex">
        <CalendarDays className="size-4 text-slate-400" />
        <time dateTime={now.toISOString()} className="text-sm font-medium">
          {date}
        </time>
      </div>

      <div className="flex items-center gap-2">
        <Clock className="size-4 text-slate-400" />
        <time dateTime={now.toISOString()} className="text-sm font-medium tabular-nums">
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
      className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
    >
      <Bell className="size-5" />
      {!!data && (
        <span className="absolute right-0.5 top-0.5 flex min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-4 text-white">
          {data > 99 ? "99+" : data}
        </span>
      )}
    </Link>
  );
}

function SidebarUser() {
  const { user } = useAuth();
  if (!user) return null;
  const initials = user.full_name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div className="shrink-0 border-t border-slate-200 p-3" data-testid="sidebar-user">
      <div className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800">{initials}</span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium leading-tight text-slate-900">{user.full_name}</span>
          <span className="block truncate text-xs text-slate-500">{user.email}</span>
        </span>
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
        className="flex size-10 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white ring-2 ring-white hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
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
  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
    isActive ? "bg-brand-50 text-brand-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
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
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors hover:bg-slate-100 ${hasActive ? "text-brand-800" : "text-slate-800"}`}
      >
        <Icon className="size-[18px]" aria-hidden /> <span className="flex-1 text-left">{name}</span>
        <ChevronDown className={`size-4 text-slate-400 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />
      </button>
      {open && (
        <div id={id} className="ml-5 mt-0.5 space-y-0.5 border-l border-slate-200 pl-2">
          {section.items.map(({ to, label, icon: ItemIcon }) => (
            <NavLink key={to + label} to={to} className={linkClass}><ItemIcon className="size-4" aria-hidden /> {label}</NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AppLayout() {
  const { user, hasPermission } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const navigate = useNavigate();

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

  const nav = (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main">
      {toSections(items).map((s) =>
        s.group ? (
          <NavGroup key={s.group} section={s} pathname={location.pathname} />
        ) : (
          <NavLink
            key={s.items[0].to + s.items[0].label}
            to={s.items[0].to}
            className={linkClass}
          >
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
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-[73px] shrink-0 items-center border-b border-slate-200 px-5">
          <Logo />
        </div>
        {nav}
        <SidebarUser />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <aside className="relative flex h-full w-72 flex-col bg-white shadow-xl">
            <div className="flex h-[73px] shrink-0 items-center justify-between border-b border-slate-200 px-5">
              <Logo />
              <button
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
              >
                <X className="size-5" />
              </button>
            </div>
            {nav}
            <SidebarUser />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[73px] shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
          <button
            className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>

          <div className="flex-1" />

          <DateTimeDisplay />
          <ThemeToggle />
          <NotificationBell />
          <ProfileMenu />
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
