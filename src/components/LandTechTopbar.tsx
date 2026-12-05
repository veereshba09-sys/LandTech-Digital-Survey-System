import { Menu, Moon, Search, Sun } from 'lucide-react';
import type { PageName, UserProfile } from '../types';

interface LandTechTopbarProps {
  activePage: PageName;
  searchText: string;
  onSearchTextChange: (value: string) => void;
  onSearchSubmit: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  user: UserProfile;
}

export function LandTechTopbar({
  activePage,
  searchText,
  onSearchTextChange,
  onSearchSubmit,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  user,
}: LandTechTopbarProps) {
  const initial = user.name.charAt(0).toUpperCase() || 'A';

  return (
    <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#E5EAE5] bg-white px-4 shadow-[0_1px_2px_rgba(32,41,35,0.04)] dark:border-[#232F28] dark:bg-[#131B17] sm:gap-4 sm:px-6 lg:px-8">
      {/* Left: Mobile menu + Breadcrumb */}
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#202923] transition-colors hover:bg-[#F7F9F6] dark:text-[#ECF2EE] dark:hover:bg-[#1C2721] lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden text-[#77827B] dark:text-[#8E9C93] sm:inline">
            LandTech
          </span>
          <span
            aria-hidden="true"
            className="hidden text-[#CBD3CD] dark:text-[#33443B] sm:inline"
          >
            /
          </span>
          <strong className="truncate font-display font-semibold text-[#202923] dark:text-[#ECF2EE]">
            {activePage}
          </strong>
        </div>
      </div>

      {/* Right: Global survey search + Theme toggle + Avatar */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSearchSubmit();
          }}
          className="relative flex w-36 items-center sm:w-60 md:w-72"
        >
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#77827B] dark:text-[#8E9C93]" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => onSearchTextChange(e.target.value)}
            placeholder="Search survey no., village..."
            aria-label="Search survey number or village"
            className="h-9 w-full rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] pr-9 pl-9 text-xs text-[#202923] placeholder:text-[#77827B] transition-colors focus:border-[#174C38] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#174C38]/15 dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE] dark:placeholder:text-[#7E8F85] dark:focus:border-[#8BAF96] dark:focus:bg-[#131B17]"
          />
          <button
            type="submit"
            aria-label="Run land search"
            title="Search Land Explorer"
            className="absolute right-1.5 flex h-6 w-6 items-center justify-center rounded-md border border-[#E5EAE5] bg-white font-mono text-[11px] text-[#525E57] transition-colors hover:border-[#174C38] hover:text-[#174C38] dark:border-[#2D3D34] dark:bg-[#131B17] dark:text-[#A4B3AA]"
          >
            ↵
          </button>
        </form>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5EAE5] bg-white text-[#525E57] transition-colors hover:bg-[#F7F9F6] hover:text-[#202923] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#A4B3AA] dark:hover:bg-[#1F2C25] dark:hover:text-white"
        >
          {theme === 'light' ? (
            <Moon className="h-4 w-4" />
          ) : (
            <Sun className="h-4 w-4" />
          )}
        </button>

        {user.avatar ? (
          <img
            src={user.avatar}
            alt={user.name}
            referrerPolicy="no-referrer"
            className="hidden h-8 w-8 shrink-0 rounded-full border border-[#E5EAE5] object-cover sm:block dark:border-[#26342C]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#174C38] text-xs font-semibold text-white sm:flex"
          >
            {initial}
          </div>
        )}
      </div>
    </header>
  );
}
