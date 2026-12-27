import { useEffect, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { AnimatePresence, motion as Motion } from "framer-motion";
import { clearApiCache } from "../api";

function initials(name = "") {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "U"
  );
}

function UserAvatar({ user, className = "h-9 w-9 text-xs" }) {
  if (user?.profilePic) {
    return (
      <img
        src={user.profilePic}
        alt=""
        className={`${className} rounded-full object-cover ring-2 ring-white`}
      />
    );
  }
  return (
    <span
      className={`${className} inline-flex items-center justify-center rounded-full bg-orange-500 font-semibold text-white ring-2 ring-white`}
    >
      {initials(user?.name)}
    </span>
  );
}

function IconBase({ children, className = "h-5 w-5" }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const HomeIcon = (props) => (
  <IconBase {...props}>
    <path d="M3 10.5 12 3l9 7.5" />
    <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
  </IconBase>
);

const DashboardIcon = (props) => (
  <IconBase {...props}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </IconBase>
);

const ProfileIcon = (props) => (
  <IconBase {...props}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20c0-3.3 3.6-6 8-6s8 2.7 8 6" />
  </IconBase>
);

const AdminIcon = (props) => (
  <IconBase {...props}>
    <path d="M12 3 4.5 6v5.2c0 4.4 3 8.2 7.5 9.8 4.5-1.6 7.5-5.4 7.5-9.8V6L12 3Z" />
    <path d="m9 12 2 2 4-4" />
  </IconBase>
);

const LogoutIcon = (props) => (
  <IconBase {...props}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="m16 17 5-5-5-5" />
    <path d="M21 12H9" />
  </IconBase>
);

const LoginIcon = (props) => (
  <IconBase {...props}>
    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
    <path d="m10 17 5-5-5-5" />
    <path d="M15 12H3" />
  </IconBase>
);

const ChevronIcon = (props) => (
  <IconBase {...props}>
    <path d="m9 18 6-6-6-6" />
  </IconBase>
);

function MenuLink({ to, label, icon, active, onClick, badge }) {
  return (
    <Link
      to={to}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
        active
          ? "bg-orange-50 text-orange-600"
          : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
          active
            ? "border-orange-200 bg-white text-orange-500"
            : "border-gray-200 bg-white text-gray-400 group-hover:border-orange-200 group-hover:text-orange-500"
        }`}
      >
        {icon}
      </span>
      <span className="flex-1">{label}</span>
      {badge}
      <ChevronIcon className="h-4 w-4 text-gray-300 transition-transform group-hover:translate-x-0.5 group-hover:text-gray-400" />
    </Link>
  );
}

export default function Header({ user }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const isAdmin = user?.role === "admin";

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const mediaQuery = window.matchMedia("(min-width: 640px)");
    const handleBreakpoint = (event) => {
      if (event.matches) setMenuOpen(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    mediaQuery.addEventListener?.("change", handleBreakpoint);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      mediaQuery.removeEventListener?.("change", handleBreakpoint);
    };
  }, [menuOpen]);

  function logout() {
    clearApiCache();
    localStorage.removeItem("arn_token");
    localStorage.removeItem("arn_user");
    setMenuOpen(false);
    navigate("/");
  }

  const navLinkClass = (path) =>
    `rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors ${
      location.pathname === path
        ? "bg-orange-50 text-orange-600"
        : "text-gray-500 hover:text-orange-500"
    }`;

  return (
    <>
      <header className="sticky top-0 z-50 flex h-16 items-center justify-between border-b border-gray-200 bg-white/95 px-4 backdrop-blur sm:px-6">
        <Link
          to="/"
          onClick={() => {
            if (location.pathname === "/") {
              window.scrollTo({ top: 0, behavior: "smooth" });
            }
            setMenuOpen(false);
          }}
          className="text-xl font-bold tracking-tight text-orange-500"
        >
          ARN.IO
        </Link>

        <nav className="hidden items-center gap-3 sm:flex">
          <Link to="/" className={navLinkClass("/")}>
            Home
          </Link>

          {user ? (
            <>
              <Link to="/dashboard" className={navLinkClass("/dashboard")}>
                Dashboard
              </Link>
              {isAdmin && (
                <Link to="/mukuvi" className={navLinkClass("/mukuvi")}>
                  Admin
                </Link>
              )}
              <Link
                to="/profile"
                aria-label={`${user.name}'s profile`}
                className={`ml-1 flex items-center rounded-full transition-opacity hover:opacity-85 ${
                  location.pathname === "/profile"
                    ? "ring-2 ring-orange-400 ring-offset-2"
                    : ""
                }`}
              >
                <UserAvatar user={user} />
              </Link>
            </>
          ) : (
            <Link
              to="/login"
              className="rounded-lg bg-orange-500 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-orange-600"
            >
              Sign In
            </Link>
          )}
        </nav>

        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 shadow-sm transition-colors hover:border-orange-200 hover:bg-orange-50 hover:text-orange-500 sm:hidden"
          onClick={() => setMenuOpen((open) => !open)}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
        >
          <AnimatePresence mode="wait" initial={false}>
            <Motion.span
              key={menuOpen ? "close" : "open"}
              initial={{ opacity: 0, rotate: -45, scale: 0.8 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 45, scale: 0.8 }}
              transition={{ duration: 0.15 }}
              className="flex"
            >
              {menuOpen ? (
                <IconBase className="h-5 w-5">
                  <path d="M6 6l12 12M18 6 6 18" />
                </IconBase>
              ) : (
                <IconBase className="h-5 w-5">
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </IconBase>
              )}
            </Motion.span>
          </AnimatePresence>
        </button>
      </header>

      <AnimatePresence>
        {menuOpen && (
          <>
            <Motion.div
              key="mobile-menu-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMenuOpen(false)}
              className="fixed inset-x-0 bottom-0 top-16 z-40 bg-gray-900/30 backdrop-blur-[2px] sm:hidden"
              aria-hidden="true"
            />

            <Motion.aside
              key="mobile-menu"
              id="mobile-menu"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 320 }}
              className="fixed bottom-0 right-0 top-16 z-50 flex w-[86vw] max-w-xs flex-col border-l border-gray-200 bg-white shadow-2xl sm:hidden"
            >
              <div className="shrink-0 border-b border-gray-100 p-4">
                {user ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-orange-50 via-white to-white p-3 ring-1 ring-orange-100">
                    <UserAvatar user={user} className="h-12 w-12 text-sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-gray-900">
                        {user.name}
                      </p>
                      {user.email && (
                        <p className="truncate text-xs text-gray-500">
                          {user.email}
                        </p>
                      )}
                    </div>
                    {isAdmin && (
                      <span className="shrink-0 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-600">
                        Admin
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-orange-50 via-white to-white p-3 ring-1 ring-orange-100">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-orange-500 text-sm font-bold text-white">
                      ARN
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900">
                        Welcome to ARN.IO
                      </p>
                      <p className="text-xs text-gray-500">
                        Sign in to continue reading
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <nav className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">
                  Menu
                </p>
                <div className="space-y-1">
                  <MenuLink
                    to="/"
                    label="Home"
                    icon={<HomeIcon />}
                    active={location.pathname === "/"}
                    onClick={() => setMenuOpen(false)}
                  />
                  {user && (
                    <>
                      <MenuLink
                        to="/dashboard"
                        label="Dashboard"
                        icon={<DashboardIcon />}
                        active={location.pathname === "/dashboard"}
                        onClick={() => setMenuOpen(false)}
                      />
                      <MenuLink
                        to="/profile"
                        label="Profile"
                        icon={<ProfileIcon />}
                        active={location.pathname === "/profile"}
                        onClick={() => setMenuOpen(false)}
                      />
                      {isAdmin && (
                        <MenuLink
                          to="/mukuvi"
                          label="Admin Panel"
                          icon={<AdminIcon />}
                          active={location.pathname === "/mukuvi"}
                          onClick={() => setMenuOpen(false)}
                          badge={
                            <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-600">
                              Admin
                            </span>
                          }
                        />
                      )}
                    </>
                  )}
                </div>
              </nav>

              <div className="shrink-0 border-t border-gray-100 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                {user ? (
                  <button
                    type="button"
                    onClick={logout}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-red-100 bg-red-50 text-red-500">
                      <LogoutIcon />
                    </span>
                    <span className="flex-1 text-left">Logout</span>
                  </button>
                ) : (
                  <Link
                    to="/login"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-orange-500/20 transition-colors hover:bg-orange-600"
                  >
                    <LoginIcon className="h-4 w-4" />
                    Sign In
                  </Link>
                )}
              </div>
            </Motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
