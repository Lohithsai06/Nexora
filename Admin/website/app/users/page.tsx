"use client";

import React, { useEffect, useState, useCallback } from "react";
import { UserPlus, Search, Trash2, Power, X } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { usersApi } from "@/services/api";
import { formatRelativeTime } from "@/lib/config";

export default function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [stats, setStats] = useState({ total: 0, online: 0, offline: 0 });
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: "", username: "", email: "", password: "" });
  const [formError, setFormError] = useState("");

  const loadUsers = useCallback(async () => {
    try {
      const res = await usersApi.list({ search });
      setUsers(res.users || []);
      setStats(res.stats || { total: 0, online: 0, offline: 0 });
    } catch {
      // ignore
    }
  }, [search]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    try {
      await usersApi.create(form);
      setForm({ name: "", username: "", email: "", password: "" });
      setShowAdd(false);
      loadUsers();
    } catch (err: any) {
      setFormError(err.message || "Failed to create user");
    }
  };

  const handleToggle = async (id: string) => {
    await usersApi.toggleActive(id);
    loadUsers();
  };

  const handleDelete = async (id: string) => {
    await usersApi.remove(id);
    loadUsers();
  };

  return (
    <AdminShell
      title="Users"
      description="Manage platform users, online presence, and device associations."
      actions={
        <button
          onClick={() => setShowAdd(true)}
          className="nexora-btn-primary px-3.5 py-2 text-xs flex items-center gap-1.5"
        >
          <UserPlus className="w-4 h-4" />
          <span>Add User</span>
        </button>
      }
    >
      <div className="grid grid-cols-3 gap-4 mb-6">
        <div className="nexora-card p-4">
          <div className="text-xs font-bold text-zinc-600">Total Users</div>
          <div className="text-2xl font-black mt-1">{stats.total}</div>
        </div>
        <div className="nexora-card p-4">
          <div className="text-xs font-bold text-zinc-600">Online</div>
          <div className="text-2xl font-black text-green-600 mt-1">{stats.online}</div>
        </div>
        <div className="nexora-card p-4">
          <div className="text-xs font-bold text-zinc-600">Offline</div>
          <div className="text-2xl font-black text-zinc-700 mt-1">{stats.offline}</div>
        </div>
      </div>

      <div className="nexora-card p-5">
        <div className="relative max-w-md mb-4">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search users..."
            className="nexora-input w-full pl-9 pr-3 py-2 text-sm"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b-2 border-[#111111] text-xs uppercase text-zinc-600">
                <th className="py-2.5 pr-3">Name</th>
                <th className="py-2.5 pr-3">Username</th>
                <th className="py-2.5 pr-3">Role</th>
                <th className="py-2.5 pr-3">Devices</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Last Active</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-zinc-500">
                    No users found. Click &ldquo;Add User&rdquo; to create a user account.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u._id} className="hover:bg-[#F8F7F4]">
                    <td className="py-3 pr-3 font-bold">{u.name}</td>
                    <td className="py-3 pr-3 font-mono text-xs">@{u.username}</td>
                    <td className="py-3 pr-3 capitalize">{u.role}</td>
                    <td className="py-3 pr-3 font-bold">{u.deviceCount || 0}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold border border-[#111111] ${
                          !u.isActive
                            ? "bg-red-100 text-red-800"
                            : u.status === "online"
                            ? "bg-green-100 text-green-800"
                            : "bg-zinc-100 text-zinc-700"
                        }`}
                      >
                        {!u.isActive ? "Disabled" : `● ${u.status}`}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs text-zinc-600">{formatRelativeTime(u.lastSeen)}</td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => handleToggle(u._id)}
                          title={u.isActive ? "Deactivate" : "Activate"}
                          className="p-1.5 rounded border border-[#111111] bg-white hover:bg-yellow-100 cursor-pointer"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(u._id)}
                          title="Delete user"
                          className="p-1.5 rounded border border-[#111111] bg-white hover:bg-red-100 text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="nexora-card w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-black">Add New User</h2>
              <button onClick={() => setShowAdd(false)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {formError && (
              <div className="mb-3 p-2.5 rounded border border-[#111111] bg-red-50 text-red-700 text-xs font-bold">
                {formError}
              </div>
            )}
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="nexora-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  className="nexora-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Email (optional)</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="nexora-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="nexora-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="nexora-btn-secondary px-4 py-2 text-xs">
                  Cancel
                </button>
                <button type="submit" className="nexora-btn-primary px-4 py-2 text-xs">
                  Create User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
