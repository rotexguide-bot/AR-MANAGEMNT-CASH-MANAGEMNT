import React from 'react';
import {
  FileSpreadsheet,
  LayoutDashboard,
  Clock3,
  MessageCircle,
  Users,
  ClipboardList,
  ShieldAlert,
  Database,
  LogOut,
  Sun,
  Moon,
  X,
  BadgeIndianRupee,
} from 'lucide-react';
import { ActiveTab, AppUser } from '../types';

interface SidebarProps {
  user: AppUser;
  businessName: string;
  activeTab: ActiveTab;
  pendingUsersCount: number;
  followupsDueCount: number;
  openArCount: number;
  collectionsCount?: number;
  isLiveSheets: boolean;
  darkMode: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectTab: (tab: ActiveTab) => void;
  onToggleDark: () => void;
  onOpenSync: () => void;
  onLogout: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  user,
  businessName,
  activeTab,
  pendingUsersCount,
  followupsDueCount,
  openArCount,
  collectionsCount = 0,
  isLiveSheets,
  darkMode,
  mobileOpen,
  onCloseMobile,
  onSelectTab,
  onToggleDark,
  onOpenSync,
  onLogout,
}) => {
  const isAdmin = user.role === 'ADMIN';

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
    adminOnly?: boolean;
    danger?: boolean;
  }> = [
    { id: 'register', label: 'Daily Cash Sheet', icon: FileSpreadsheet },
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'ar', label: 'AR Pending List', icon: Clock3, count: openArCount },
    { id: 'followups', label: 'Follow-Up Queue', icon: MessageCircle, count: followupsDueCount },
    { id: 'collections', label: 'Collections', icon: BadgeIndianRupee, count: collectionsCount },
    { id: 'users', label: 'Users & Access', icon: Users, count: pendingUsersCount, adminOnly: true },
    { id: 'audit', label: 'Audit Logs', icon: ClipboardList, adminOnly: true },
    { id: 'danger', label: 'Danger Zone', icon: ShieldAlert, adminOnly: true, danger: true },
  ];

  const handleNav = (id: ActiveTab) => {
    onSelectTab(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0A1120] border-r border-slate-200 dark:border-slate-800/90">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800/90">
        <div className="min-w-0">
          <div className="text-[13px] leading-snug font-bold tracking-tight text-slate-900 dark:text-white">
            Bhagwati AR &amp; Cash Management
          </div>
          <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400 truncate mt-0.5 uppercase tracking-wider">
            {businessName}
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-slate-800"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems
          .filter((item) => !item.adminOnly || isAdmin)
          .map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? item.danger
                      ? 'bg-rose-600/20 text-rose-400'
                      : 'bg-blue-600/18 text-blue-700 dark:text-blue-400'
                    : item.danger
                    ? 'text-rose-600/80 dark:text-rose-400/80 hover:bg-rose-500/10 hover:text-rose-500'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      item.id === 'users'
                        ? 'text-amber-500 font-semibold'
                        : item.id === 'ar'
                        ? 'text-orange-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}

        {isAdmin && (
          <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800/90">
            <button
              type="button"
              onClick={() => {
                onOpenSync();
                onCloseMobile();
              }}
              className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="flex items-center gap-2.5">
                <Database className="w-4 h-4 shrink-0" />
                <span>Sheet Sync</span>
              </span>
              <span
                className={`text-[11px] font-medium ${
                  isLiveSheets ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {isLiveSheets ? 'Live' : 'Demo'}
              </span>
            </button>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800/90 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
              {user.name}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {user.role === 'ADMIN'
                ? 'Owner · Admin'
                : user.role === 'EDITOR'
                ? 'Staff · Editor'
                : 'Read-only · Viewer'}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
