import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowUpRight,
  Clock3,
  Compass,
  FileCheck2,
  FileText,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  MapPinned,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  UserCheck,
  X,
} from 'lucide-react';
import type { PageName, UserProfile } from '../types';

interface LandTechSidebarProps {
  activePage: PageName;
  onSelectPage: (page: PageName) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  applicationsCount: number;
  user: UserProfile;
  onSignOut?: () => void;
}

const NAVIGATION_GROUPS: Array<{
  heading: string;
  items: Array<{ name: PageName; icon: typeof LayoutDashboard }>;
}> = [
  {
    heading: 'Workspace',
    items: [
      { name: 'Dashboard', icon: LayoutDashboard },
      { name: 'Land Explorer', icon: MapIcon },
      { name: 'Land Records', icon: FileText },
      { name: 'Survey Applications', icon: FileCheck2 },
      { name: 'My Portal', icon: UserCheck },
    ],
  },
  {
    heading: 'Geospatial Intelligence',
    items: [
      { name: 'Historical Imagery', icon: Clock3 },
      { name: 'Reports', icon: Activity },
    ],
  },
];

export function LandTechLogo({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="9" fill="#174C38" />
      <path
        d="M9.5 13.5L18 9L26.5 13.5V22.5L18 27L9.5 22.5V13.5Z"
        stroke="#B7D9A8"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M18 9V18M18 18L26.5 13.5M18 18L9.5 22.5"
        stroke="#8BAF96"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="18" cy="18" r="2.6" fill="#FFFFFF" />
      <circle cx="18" cy="9" r="1.5" fill="#B7D9A8" />
      <circle cx="26.5" cy="13.5" r="1.5" fill="#B7D9A8" />
      <circle cx="9.5" cy="22.5" r="1.5" fill="#B7D9A8" />
    </svg>
  );
}

export function LandTechSidebar({
  activePage,
  onSelectPage,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  applicationsCount,
  user,
  onSignOut,
}: LandTechSidebarProps) {
  const initial = user.name.charAt(0).toUpperCase() || 'A';

  const renderContent = (isCompact: boolean, isMobile = false) => (
    <div className="flex h-full flex-col bg-white dark:bg-[#131B17]">
      {/* Brand header */}
      <div
        className={`flex h-16 shrink-0 items-center border-b border-[#E5EAE5] dark:border-[#232F28] ${
          isCompact ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onSelectPage('Dashboard');
            if (isMobile) onCloseMobile();
          }}
          className="flex min-w-0 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174C38]"
        >
          <LandTechLogo size={34} />
          {!isCompact && (
            <div className="min-w-0">
              <div className="truncate font-display text-[15px] font-bold tracking-tight text-[#202923] dark:text-[#ECF2EE]">
                LandTech
              </div>
              <div className="truncate text-[11px] font-medium text-[#77827B] dark:text-[#8E9C93]">
                Land Intelligence
              </div>
            </div>
          )}
        </button>

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-2 text-[#77827B] transition-colors hover:bg-[#F7F9F6] hover:text-[#202923] dark:hover:bg-[#1C2721] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          !isCompact && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="rounded-lg p-1.5 text-[#77827B] transition-colors hover:bg-[#F7F9F6] hover:text-[#202923] dark:hover:bg-[#1C2721] dark:hover:text-white"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {/* Expand toggle when compact */}
      {isCompact && !isMobile && (
        <div className="flex justify-center border-b border-[#E5EAE5] py-2.5 dark:border-[#232F28]">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="rounded-lg p-2 text-[#77827B] transition-colors hover:bg-[#F7F9F6] hover:text-[#202923] dark:hover:bg-[#1C2721] dark:hover:text-white"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Karnataka Workspace context */}
      {!isCompact && (
        <div className="px-3 pt-3.5 pb-1">
          <div className="flex items-center gap-2.5 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3 py-2 dark:border-[#232F28] dark:bg-[#18221D]">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#EAF3EC] text-[#174C38] dark:bg-[#1C382A] dark:text-[#B7D9A8]">
              <MapPinned className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                Karnataka Workspace
              </p>
              <p className="truncate text-[11px] text-[#77827B] dark:text-[#8E9C93]">
                Land administration
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Primary navigation groups */}
      <nav
        aria-label="Main navigation"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {NAVIGATION_GROUPS.map((group) => (
          <div key={group.heading}>
            {!isCompact && (
              <p className="mb-1.5 px-3 text-[11px] font-semibold text-[#77827B] dark:text-[#8E9C93]">
                {group.heading}
              </p>
            )}
            <div className="space-y-1">
              {group.items.map(({ name, icon: Icon }) => {
                const isActive = activePage === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      onSelectPage(name);
                      if (isMobile) onCloseMobile();
                    }}
                    title={isCompact ? name : undefined}
                    className={`group flex w-full items-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174C38] ${
                      isCompact ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2'
                    } ${
                      isActive
                        ? 'bg-[#EAF3EC] font-semibold text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
                        : 'font-medium text-[#525E57] hover:bg-[#F7F9F6] hover:text-[#202923] dark:text-[#A4B3AA] dark:hover:bg-[#1B2520] dark:hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                        isActive
                          ? 'text-[#174C38] dark:text-[#B7D9A8]'
                          : 'text-[#77827B] group-hover:text-[#202923] dark:text-[#84948A] dark:group-hover:text-white'
                      }`}
                      strokeWidth={isActive ? 2 : 1.75}
                    />
                    {!isCompact && (
                      <span className="truncate whitespace-nowrap text-sm">
                        {name}
                      </span>
                    )}
                    {!isCompact && name === 'Survey Applications' && (
                      <span className="ml-auto tabular-nums text-xs font-medium text-[#77827B] dark:text-[#8E9C93]">
                        {applicationsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom section: Earth intelligence CTA, Settings, Profile */}
      <div className="shrink-0 space-y-2 border-t border-[#E5EAE5] p-3 dark:border-[#232F28]">
        {!isCompact && (
          <div className="rounded-xl border border-[#DCE6DE] bg-[#F4F8F5] p-3 dark:border-[#24382D] dark:bg-[#17241D]">
            <div className="flex items-center gap-2 text-[#174C38] dark:text-[#B7D9A8]">
              <Compass className="h-4 w-4 shrink-0" />
              <span className="text-xs font-semibold">Earth intelligence</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#525E57] dark:text-[#98A89E]">
              Compare Sentinel-2 satellite imagery across dates.
            </p>
            <button
              type="button"
              onClick={() => {
                onSelectPage('Historical Imagery');
                if (isMobile) onCloseMobile();
              }}
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#174C38] transition-colors hover:underline dark:text-[#B7D9A8]"
            >
              Explore imagery
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            onSelectPage('Settings');
            if (isMobile) onCloseMobile();
          }}
          title={isCompact ? 'Settings' : undefined}
          className={`flex w-full items-center rounded-lg transition-colors ${
            isCompact ? 'justify-center px-2 py-2' : 'gap-3 px-3 py-2'
          } ${
            activePage === 'Settings'
              ? 'bg-[#EAF3EC] font-semibold text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
              : 'font-medium text-[#525E57] hover:bg-[#F7F9F6] hover:text-[#202923] dark:text-[#A4B3AA] dark:hover:bg-[#1B2520] dark:hover:text-white'
          }`}
        >
          <Settings className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
          {!isCompact && <span className="text-sm">Settings</span>}
        </button>

        {/* Profile footer */}
        <div
          className={`flex items-center rounded-lg px-2 py-1.5 ${
            isCompact ? 'justify-center' : 'gap-2.5'
          }`}
        >
          {user.avatar ? (
            <img
              src={user.avatar}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="h-8 w-8 shrink-0 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#174C38] text-xs font-semibold text-white">
              {initial}
            </div>
          )}
          {!isCompact && (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  {user.name}
                </p>
                <p className="truncate text-[11px] text-[#77827B] dark:text-[#8E9C93]">
                  {user.email || 'Admin · Survey Office'}
                </p>
              </div>
              {user.authenticated && onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                  className="rounded-md p-1.5 text-[#77827B] transition-colors hover:bg-[#F7F9F6] hover:text-[#B42318] dark:hover:bg-[#1B2520]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`relative z-30 hidden shrink-0 border-r border-[#E5EAE5] bg-white transition-[width] duration-200 ease-out dark:border-[#232F28] dark:bg-[#131B17] lg:block ${
          collapsed ? 'w-[72px]' : 'w-[260px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderContent(collapsed)}</div>
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={onCloseMobile}
              className="fixed inset-0 z-[1050] bg-[#0E1411]/45 backdrop-blur-[1px] lg:hidden"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 left-0 z-[1060] w-[272px] border-r border-[#E5EAE5] bg-white shadow-xl dark:border-[#232F28] dark:bg-[#131B17] lg:hidden"
            >
              {renderContent(false, true)}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
