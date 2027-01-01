"use client";

import React, { useEffect, useState } from "react";
import { AdminShell } from "@/components/AdminShell";
import { analyticsApi } from "@/services/api";
import { formatBytes, formatDuration } from "@/lib/config";

export default function AnalyticsPage() {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    analyticsApi.get().then(setData).catch(() => {});
  }, []);

  const summary = data?.summary || {};
  const timeline: any[] = data?.timeline || [];
  const maxVal = Math.max(1, ...timeline.map((t) => Math.max(t.messages, t.files, t.calls)));

  return (
    <AdminShell
      title="Analytics"
      description="Aggregated messaging, file transfer, device, and call metrics from MongoDB."
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="nexora-card p-4">
          <div className="text-xs font-bold text-zinc-600">Total Messages</div>
          <div className="text-2xl font-black mt-1">{summary.totalMessages ?? 0}</div>
        </div>
        <div className="nexora-card p-4">
          <div className="text-xs font-bold text-zinc-600">Files Transferred</div>
          <div className="text-2xl font-black mt-1">{summary.totalFiles ?? 0}</div>
        </div>
        <div className="nexora-card p-4">
          <div className="text-xs font-bold text-zinc-600">Total Calls</div>
          <div className="text-2xl font-black mt-1">{summary.totalCalls ?? 0}</div>
        </div>
        <div className="nexora-card p-4">
          <div className="text-xs font-bold text-zinc-600">Active Groups</div>
          <div className="text-2xl font-black mt-1">{summary.totalGroups ?? 0}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 nexora-card p-5">
          <h2 className="text-lg font-extrabold mb-4">7-Day Activity Breakdown</h2>
          <div className="h-56 flex items-end justify-between gap-3 border-b-2 border-[#111111] px-2">
            {timeline.length === 0 ||
            timeline.every((t) => t.messages === 0 && t.files === 0 && t.calls === 0) ? (
              <div className="w-full h-full flex items-center justify-center text-xs font-bold text-zinc-500">
                No activity recorded in the last 7 days.
              </div>
            ) : (
              timeline.map((t) => (
                <div key={t.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <div className="w-full flex items-end justify-center gap-1 h-44">
                    {t.messages > 0 && (
                      <div
                        style={{ height: `${Math.max(4, Math.round((t.messages / maxVal) * 100))}%` }}
                        className="w-3 sm:w-4 bg-[#1D5CE5] border border-[#111111] rounded-t"
                        title={`Messages: ${t.messages}`}
                      />
                    )}
                    {t.files > 0 && (
                      <div
                        style={{ height: `${Math.max(4, Math.round((t.files / maxVal) * 100))}%` }}
                        className="w-3 sm:w-4 bg-yellow-400 border border-[#111111] rounded-t"
                        title={`Files: ${t.files}`}
                      />
                    )}
                    {t.calls > 0 && (
                      <div
                        style={{ height: `${Math.max(4, Math.round((t.calls / maxVal) * 100))}%` }}
                        className="w-3 sm:w-4 bg-purple-500 border border-[#111111] rounded-t"
                        title={`Calls: ${t.calls}`}
                      />
                    )}
                  </div>
                  <span className="text-[11px] font-bold text-zinc-600 pb-1">{t.label}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="nexora-card p-5 space-y-5">
          <div>
            <h3 className="font-extrabold text-sm mb-2">Files by Category</h3>
            {!data?.fileCategories?.length ? (
              <p className="text-xs text-zinc-500">No file data yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {data.fileCategories.map((c: any) => (
                  <div key={c._id} className="flex items-center justify-between p-2 rounded bg-[#F8F7F4] border border-zinc-300">
                    <span className="font-bold capitalize">{c._id}</span>
                    <span>
                      {c.count} ({formatBytes(c.size)})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="font-extrabold text-sm mb-2">Call Breakdown</h3>
            {!data?.callBreakdown?.length ? (
              <p className="text-xs text-zinc-500">No call data yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {data.callBreakdown.map((c: any) => (
                  <div key={c._id} className="flex items-center justify-between p-2 rounded bg-[#F8F7F4] border border-zinc-300">
                    <span className="font-bold capitalize">{c._id} Calls</span>
                    <span>
                      {c.count} ({formatDuration(c.totalDuration)})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
