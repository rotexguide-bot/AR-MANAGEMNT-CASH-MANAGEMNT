import React, { useMemo } from 'react';
import { Check, X, Ban, UserCheck, KeyRound } from 'lucide-react';
import { AppUser, UserRole, UserStatus } from '../types';
import { formatDateTime } from '../lib/format';

interface AdminUsersViewProps {
  currentUser: AppUser;
  users: AppUser[];
  busyUserId: string | null;
  onApproveUser: (user: AppUser, role: UserRole) => void;
  onRejectUser: (user: AppUser) => void;
  onToggleStatus: (user: AppUser, status: UserStatus) => void;
  onChangeRole: (user: AppUser, role: UserRole) => void;
  onOpenResetPin: (user: AppUser) => void;
}

export const AdminUsersView: React.FC<AdminUsersViewProps> = ({
  currentUser,
  users,
  busyUserId,
  onApproveUser,
  onRejectUser,
  onToggleStatus,
  onChangeRole,
  onOpenResetPin,
}) => {
  const pendingUsers = useMemo(() => users.filter((u) => u.status === 'PENDING'), [users]);
  const managedUsers = useMemo(() => users.filter((u) => u.status !== 'PENDING'), [users]);

  return (
    <div className="space-y-6">
      {/* Pending Approval Queue */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Pending Approval Requests
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Self-registered users cannot view any financial data until approved here.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-amber-700 dark:text-amber-400 font-medium">
            {pendingUsers.length} pending
          </span>
        </div>

        {pendingUsers.length === 0 ? (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-sm text-slate-500 dark:text-slate-400">
            No pending access requests right now.
          </div>
        ) : (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
            {pendingUsers.map((u) => {
              const busy = busyUserId === u.userId;
              return (
                <div
                  key={u.userId}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{u.name}</p>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {u.emailOrUsername} · Requested {formatDateTime(u.createdAt || '')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onApproveUser(u, 'VIEWER')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve as Viewer
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onApproveUser(u, 'EDITOR')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve as Editor
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRejectUser(u)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Active & Blocked Users */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Team Accounts &amp; Role Control
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Changes take effect immediately on the next server request. Blocking revokes active sessions.
          </p>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Name · Username</th>
                  <th className="py-3 px-4 whitespace-nowrap">Role</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap">Last Login</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Owner Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {managedUsers.map((u) => {
                  const isSelf = u.userId === currentUser.userId;
                  const busy = busyUserId === u.userId;
                  return (
                    <tr key={u.userId} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {u.name} {isSelf && <span className="text-xs text-slate-400">(You)</span>}
                        </p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {u.emailOrUsername}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {isSelf || u.role === 'ADMIN' ? (
                          <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                            ADMIN
                          </span>
                        ) : (
                          <select
                            aria-label={`Role for ${u.name}`}
                            value={u.role}
                            disabled={busy}
                            onChange={(e) => onChangeRole(u, e.target.value as UserRole)}
                            className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                          >
                            <option value="VIEWER">VIEWER (Read-only)</option>
                            <option value="EDITOR">EDITOR (Add &amp; Pay)</option>
                          </select>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            u.status === 'ACTIVE'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-mono text-slate-500 dark:text-slate-400">
                        {u.lastLogin ? formatDateTime(u.lastLogin) : 'Never'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onOpenResetPin(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Reset PIN
                          </button>

                          {!isSelf && u.role !== 'ADMIN' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                onToggleStatus(u, u.status === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE')
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer disabled:opacity-50 ${
                                u.status === 'ACTIVE'
                                  ? 'text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                  : 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                              }`}
                            >
                              {u.status === 'ACTIVE' ? (
                                <>
                                  <Ban className="w-3.5 h-3.5" />
                                  Block
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Activate
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
