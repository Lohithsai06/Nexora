"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, UsersRound, Trash2, X } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { groupsApi, usersApi } from "@/services/api";
import { formatRelativeTime } from "@/lib/config";

export default function GroupsPage() {
  const [groups, setGroups] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);

  const loadData = useCallback(async () => {
    try {
      const [gRes, uRes] = await Promise.all([groupsApi.list(), usersApi.list()]);
      setGroups(gRes.groups || []);
      setUsers(uRes.users || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await groupsApi.create({ name: name.trim(), description, memberIds: selectedUserIds });
    setName("");
    setDescription("");
    setSelectedUserIds([]);
    setShowCreate(false);
    loadData();
  };

  const handleDelete = async (id: string) => {
    await groupsApi.remove(id);
    loadData();
  };

  const toggleUser = (id: string) => {
    setSelectedUserIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <AdminShell
      title="Groups"
      description="Create and manage communication groups and channel permissions."
      actions={
        <button
          onClick={() => setShowCreate(true)}
          className="nexora-btn-primary px-3.5 py-2 text-xs flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>Create Group</span>
        </button>
      }
    >
      {groups.length === 0 ? (
        <div className="nexora-card p-10 text-center">
          <UsersRound className="w-10 h-10 mx-auto text-zinc-400 mb-2" />
          <p className="font-bold text-sm">No groups created yet</p>
          <p className="text-xs text-zinc-500 mt-1">
            Create a group to enable multi-device team messaging.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {groups.map((g) => (
            <div key={g._id} className="nexora-card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-black text-base">{g.name}</h3>
                    <p className="text-xs text-zinc-600 mt-0.5">{g.description || "No description"}</p>
                  </div>
                  <button
                    onClick={() => handleDelete(g._id)}
                    className="p-1.5 rounded border border-[#111111] hover:bg-red-100 text-red-600 cursor-pointer"
                    title="Delete group"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-[#1D5CE5] border border-[#111111]">
                    {g.members?.length || 0} members
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F8F7F4] border border-[#111111]">
                    Room: {g.roomId}
                  </span>
                </div>
              </div>

              <div className="text-[11px] text-zinc-500 pt-2 border-t border-zinc-200 flex justify-between">
                <span>Created {formatRelativeTime(g.createdAt)}</span>
                <span>{g.permissions?.allowFileSharing ? "Files Allowed" : "Files Restricted"}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="nexora-card w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-black">Create New Group</h2>
              <button onClick={() => setShowCreate(false)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">Group Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. ISE Batch 2023"
                  className="nexora-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Description</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Team communication channel"
                  className="nexora-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Select Members</label>
                <div className="max-h-36 overflow-y-auto border-2 border-[#111111] rounded-lg p-2 space-y-1 bg-[#F8F7F4]">
                  {users.length === 0 ? (
                    <p className="text-xs text-zinc-500">No users available yet.</p>
                  ) : (
                    users.map((u) => (
                      <label key={u._id} className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedUserIds.includes(u._id)}
                          onChange={() => toggleUser(u._id)}
                          className="accent-[#1D5CE5]"
                        />
                        <span>{u.name} (@{u.username})</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="nexora-btn-secondary px-4 py-2 text-xs">
                  Cancel
                </button>
                <button type="submit" className="nexora-btn-primary px-4 py-2 text-xs">
                  Create Group
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
