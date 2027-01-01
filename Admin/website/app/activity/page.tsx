"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Search, ChevronLeft, ChevronRight } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { activityApi } from "@/services/api";
import { formatRelativeTime } from "@/lib/config";

export default function ActivityLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });

  const loadLogs = useCallback(async () => {
    try {
      const res = await activityApi.list({ category, status, search, page });
      setLogs(res.logs || []);
      setPagination(res.pagination || { page: 1, pages: 1, total: 0 });
    } catch {
      // ignore
    }
  }, [category, status, search, page]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <AdminShell
      title="Activity Logs"
      description="Audit trail of connections, pairing, messaging, file transfers, and admin actions."
    >
      <div className="nexora-card p-5">
        <div className="flex flex-col md:flex-row gap-3 mb-4">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search logs..."
              className="nexora-input w-full pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="nexora-input px-3 py-2 text-xs font-bold"
          >
            <option value="all">All Categories</option>
            <option value="auth">Auth</option>
            <option value="pairing">Pairing</option>
            <option value="device">Device</option>
            <option value="radar">Radar</option>
            <option value="message">Message</option>
            <option value="file">File</option>
            <option value="group">Group</option>
            <option value="call">Call</option>
            <option value="admin">Admin</option>
            <option value="server">Server</option>
          </select>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="nexora-input px-3 py-2 text-xs font-bold"
          >
            <option value="all">All Statuses</option>
            <option value="success">Success</option>
            <option value="info">Info</option>
            <option value="warning">Warning</option>
            <option value="error">Error</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b-2 border-[#111111] text-xs uppercase text-zinc-600">
                <th className="py-2.5 pr-3">Time</th>
                <th className="py-2.5 pr-3">Category</th>
                <th className="py-2.5 pr-3">Description</th>
                <th className="py-2.5 pr-3">Actor / Device</th>
                <th className="py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-zinc-500">
                    No activity logs matching your filters.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log._id} className="hover:bg-[#F8F7F4]">
                    <td className="py-2.5 pr-3 text-xs text-zinc-600 whitespace-nowrap">
                      {formatRelativeTime(log.createdAt)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="px-2 py-0.5 rounded border border-[#111111] bg-[#F8F7F4] text-[10px] font-bold uppercase">
                        {log.category}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-medium">{log.description}</td>
                    <td className="py-2.5 pr-3 text-xs font-semibold">
                      {log.deviceName || log.actorName || "System"}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border border-[#111111] uppercase ${
                          log.status === "success"
                            ? "bg-green-100 text-green-800"
                            : log.status === "warning"
                            ? "bg-yellow-100 text-yellow-900"
                            : log.status === "error"
                            ? "bg-red-100 text-red-800"
                            : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 pt-3 border-t border-zinc-200 flex items-center justify-between text-xs font-bold">
          <span>
            Page {pagination.page} of {Math.max(1, pagination.pages)} ({pagination.total} entries)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="nexora-btn-secondary px-2.5 py-1 disabled:opacity-50"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              disabled={page >= pagination.pages}
              onClick={() => setPage((p) => p + 1)}
              className="nexora-btn-secondary px-2.5 py-1 disabled:opacity-50"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
