import React, { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { apiRequest } from "../../services/apiClient";

interface AdminUserRow {
  id: string;
  username: string;
  display_name: string;
  role: "user" | "admin";
  status: "active" | "disabled";
  points: number;
  activity_count: number;
  created_at: string;
  last_active_at: string;
}

export function UsersSection() {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadUsers = useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ users: AdminUserRow[] }>(
        `/api/admin/users?q=${encodeURIComponent(q)}`
      );
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers("");
  }, [loadUsers]);

  const toggleStatus = async (u: AdminUserRow) => {
    const nextStatus = u.status === "active" ? "disabled" : "active";
    try {
      await apiRequest(`/api/admin/users/${u.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadUsers(query);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update user status.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void loadUsers(query);
            }}
            placeholder="Search username or display name..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => void loadUsers(query)}
          className="rounded-lg bg-[#0B1324] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Search
        </button>
      </div>

      {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="px-4 py-3 font-semibold">Account</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Points</th>
              <th className="px-4 py-3 font-semibold">Activity</th>
              <th className="px-4 py-3 font-semibold">Created</th>
              <th className="px-4 py-3 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                  Loading users...
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                  No matching accounts found.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{u.display_name}</div>
                    <div className="font-mono text-[11px] text-slate-500">@{u.username}</div>
                  </td>
                  <td className="px-4 py-3 font-mono uppercase text-slate-700">{u.role}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`font-semibold ${
                        u.status === "active" ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-900">{u.points}</td>
                  <td className="px-4 py-3 font-mono text-slate-700">{u.activity_count}</td>
                  <td className="px-4 py-3 text-slate-500">
                    {new Date(u.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {u.role !== "admin" && (
                      <button
                        type="button"
                        onClick={() => void toggleStatus(u)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {u.status === "active" ? "Disable" : "Reactivate"}
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
