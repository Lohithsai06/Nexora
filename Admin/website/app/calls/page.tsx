"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Phone, Video, PhoneMissed } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { callsApi } from "@/services/api";
import { useSocket } from "@/hooks/useSocket";
import { formatDuration, formatRelativeTime } from "@/lib/config";

export default function CallsPage() {
  const { socket } = useSocket();
  const [calls, setCalls] = useState<any[]>([]);
  const [stats, setStats] = useState({ total: 0, voice: 0, video: 0, missed: 0 });
  const [typeFilter, setTypeFilter] = useState("all");
  const [days, setDays] = useState("7");

  const loadCalls = useCallback(async () => {
    try {
      const status = typeFilter === "missed" ? "missed" : "all";
      const type = typeFilter === "missed" ? "all" : typeFilter;
      const res = await callsApi.list({ type, status, days });
      setCalls(res.calls || []);
      setStats(res.stats || { total: 0, voice: 0, video: 0, missed: 0 });
    } catch {
      // ignore
    }
  }, [typeFilter, days]);

  useEffect(() => {
    loadCalls();
  }, [loadCalls]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => loadCalls();
    socket.on("call:update", refresh);
    return () => {
      socket.off("call:update", refresh);
    };
  }, [socket, loadCalls]);

  return (
    <AdminShell
      title="Call Records"
      description="Voice and video WebRTC call history across the local network."
    >
      <div className="nexora-card p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "all", label: `All (${stats.total})` },
              { id: "voice", label: `Voice (${stats.voice})` },
              { id: "video", label: `Video (${stats.video})` },
              { id: "missed", label: `Missed (${stats.missed})` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setTypeFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border-2 border-[#111111] cursor-pointer ${
                  typeFilter === tab.id ? "bg-[#1D5CE5] text-white" : "bg-[#F8F7F4] text-[#111111]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="nexora-input px-3 py-1.5 text-xs font-bold"
          >
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="all">All Time</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b-2 border-[#111111] text-xs uppercase text-zinc-600">
                <th className="py-2.5 pr-3">Caller → Receiver</th>
                <th className="py-2.5 pr-3">Type</th>
                <th className="py-2.5 pr-3">Duration</th>
                <th className="py-2.5 pr-3">Time</th>
                <th className="py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {calls.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-zinc-500">
                    No call records yet. Calls initiated from mobile devices via WebRTC signalling will appear here.
                  </td>
                </tr>
              ) : (
                calls.map((c) => (
                  <tr key={c._id} className="hover:bg-[#F8F7F4]">
                    <td className="py-3 pr-3 font-bold">
                      {c.callerName} → {c.receiverName}
                    </td>
                    <td className="py-3 pr-3">
                      <span className="inline-flex items-center gap-1.5 font-semibold capitalize">
                        {c.type === "video" ? (
                          <Video className="w-4 h-4 text-purple-600" />
                        ) : c.status === "missed" ? (
                          <PhoneMissed className="w-4 h-4 text-red-600" />
                        ) : (
                          <Phone className="w-4 h-4 text-green-600" />
                        )}
                        {c.type}
                      </span>
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs">{formatDuration(c.duration)}</td>
                    <td className="py-3 pr-3 text-xs text-zinc-600">{formatRelativeTime(c.createdAt)}</td>
                    <td className="py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold border border-[#111111] capitalize ${
                          c.status === "completed" || c.status === "active"
                            ? "bg-green-100 text-green-800"
                            : c.status === "missed" || c.status === "rejected"
                            ? "bg-red-100 text-red-800"
                            : "bg-yellow-100 text-yellow-900"
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
