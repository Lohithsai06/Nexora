"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  MessageSquare,
  Phone,
  FolderOpen,
  Activity,
  RefreshCw,
  Download,
  QrCode,
  Radio,
  ShieldCheck,
} from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import type { SupervisorCallSession } from "@/components/AdminSupervisorModal";
import { RadarWidget } from "@/components/RadarWidget";

const AdminSupervisorModal = dynamic(
  () => import("@/components/AdminSupervisorModal").then((m) => m.AdminSupervisorModal),
  { ssr: false }
);
import { dashboardApi, callsApi, filesApi } from "@/services/api";
import { useSocket } from "@/hooks/useSocket";
import { formatBytes, formatDuration, formatUptime, formatRelativeTime } from "@/lib/config";

export default function DashboardPage() {
  const { socket } = useSocket();
  const [data, setData] = useState<any>(null);
  const [activeCalls, setActiveCalls] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [supervisorCall, setSupervisorCall] = useState<SupervisorCallSession | null>(null);

  const fetchOverview = useCallback(async () => {
    try {
      setError("");
      const [overviewRes, activeRes] = await Promise.all([
        dashboardApi.getOverview(),
        callsApi.active().catch(() => ({ calls: [] })),
      ]);
      setData(overviewRes);
      const rawCalls: any[] = activeRes.calls || [];
      const dedupedMap = new Map<string, any>();
      for (const c of rawCalls) {
        if (c?.callId && ["ringing", "active"].includes(c.status) && !dedupedMap.has(c.callId)) {
          dedupedMap.set(c.callId, c);
        }
      }
      setActiveCalls(Array.from(dedupedMap.values()));
    } catch (err: any) {
      setError(err.message || "Failed to load operational overview");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const refreshTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = setTimeout(() => {
        fetchOverview();
      }, 350);
    };
    socket.on("message:new", refresh);
    socket.on("message:deleted", refresh);
    socket.on("device:paired", refresh);
    socket.on("device:updated", refresh);
    socket.on("file:new", refresh);
    socket.on("file:deleted", refresh);
    socket.on("call:update", refresh);
    socket.on("activity:new", refresh);
    socket.on("admin:profile-updated", refresh);
    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      socket.off("message:new", refresh);
      socket.off("message:deleted", refresh);
      socket.off("device:paired", refresh);
      socket.off("device:updated", refresh);
      socket.off("file:new", refresh);
      socket.off("file:deleted", refresh);
      socket.off("call:update", refresh);
      socket.off("activity:new", refresh);
      socket.off("admin:profile-updated", refresh);
    };
  }, [socket, fetchOverview]);

  const handleSupervisorJoin = useCallback((c: any) => {
    setSupervisorCall({
      callId: c.callId,
      callerName: c.callerName || "User A",
      receiverName: c.receiverName || "User B",
      type: c.type === "video" ? "video" : c.type === "screen" ? "screen" : "voice",
      status: c.status,
      startedAt: c.startedAt || null,
    });
  }, []);

  const handleCloseSupervisor = useCallback(() => {
    setSupervisorCall(null);
  }, []);

  const serverStatus = data?.serverStatus;
  const recentConversations: any[] = data?.recentConversations || [];
  const recentMessages: any[] = data?.recentMessages || [];
  const recentCalls: any[] = data?.recentCalls || [];
  const recentUploads: any[] = data?.recentUploads || [];
  const liveActivity: any[] = data?.liveActivity || [];

  return (
    <AdminShell
      title="Operations Command Center"
      description="Live field communications, file transfers, calls, and network monitoring."
      actions={
        <>
          <Link href="/messages" className="nexora-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5" />
            <span>Broadcast</span>
          </Link>
          <Link href="/pair" className="nexora-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5">
            <QrCode className="w-3.5 h-3.5" />
            <span>Pair Device</span>
          </Link>
          <button onClick={fetchOverview} className="nexora-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </>
      }
    >
      {error && (
        <div className="mb-4 nexora-card p-4 bg-red-50 text-red-800 text-sm font-bold">{error}</div>
      )}

      {/* Row 1: Recent Conversations + Recent Messages + Server Status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-6">
        <div className="nexora-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-extrabold flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#1D5CE5]" /> Recent Conversations
            </h2>
            <Link href="/messages" className="text-xs font-bold text-[#1D5CE5] hover:underline">Open</Link>
          </div>
          {loading ? (
            <p className="text-xs text-zinc-500">Loading...</p>
          ) : recentConversations.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">No conversations recorded yet.</p>
          ) : (
            <div className="divide-y divide-zinc-200">
              {recentConversations.map((c) => (
                <div key={c.roomId} className="py-2.5 text-xs">
                  <div className="flex justify-between font-bold">
                    <span className="truncate">{c.title || c.roomId}</span>
                    <span className="text-zinc-500 shrink-0">{formatRelativeTime(c.lastMessage?.timestamp || c.updatedAt)}</span>
                  </div>
                  <div className="text-zinc-600 truncate mt-0.5">{c.lastMessage?.content || "No messages"}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="nexora-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-extrabold flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-yellow-600" /> Recent Messages
            </h2>
            <Link href="/messages" className="text-xs font-bold text-[#1D5CE5] hover:underline">All</Link>
          </div>
          {loading ? (
            <p className="text-xs text-zinc-500">Loading...</p>
          ) : recentMessages.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">No messages sent yet.</p>
          ) : (
            <div className="divide-y divide-zinc-200 max-h-64 overflow-y-auto">
              {recentMessages.map((m) => (
                <div key={m._id} className="py-2 text-xs">
                  <div className="flex justify-between font-bold">
                    <span className="truncate">
                      {m.senderName}{m.receiverName ? ` → ${m.receiverName}` : ""}
                    </span>
                    <span className="text-zinc-500 shrink-0">{formatRelativeTime(m.timestamp)}</span>
                  </div>
                  <div className="text-zinc-600 truncate mt-0.5">{m.content || m.fileName}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="nexora-card p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-extrabold mb-3">Central Server Status</h2>
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-zinc-600 font-semibold">Server</span>
                <span className="font-bold text-green-700">
                  ● {loading ? "Checking..." : serverStatus?.server || "Unreachable"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-600 font-semibold">MongoDB</span>
                <span className="font-bold">
                  ● {loading ? "Checking..." : serverStatus?.database?.connected ? "Connected" : "Disconnected"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-600 font-semibold">LAN Address</span>
                <span className="font-mono font-bold">
                  {serverStatus?.network?.ip ? `${serverStatus.network.ip}:${serverStatus.network.port}` : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-600 font-semibold">Online Users / Devices</span>
                <span className="font-bold">
                  {serverStatus ? `${serverStatus.onlineUsersCount ?? 0} / ${serverStatus.onlineDevicesCount ?? 0}` : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-600 font-semibold">Active Operations / Emergencies</span>
                <span className="font-bold">
                  {serverStatus
                    ? `${serverStatus.activeOperationsCount ?? 0} ops • ${serverStatus.activeEmergenciesCount ?? 0} SOS`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-600 font-semibold">Overdue Check-Ins</span>
                <span className="font-bold">
                  {serverStatus ? `${serverStatus.overdueCheckInsCount ?? 0}` : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-600 font-semibold">Active Sockets / Uptime</span>
                <span className="font-bold">
                  {serverStatus ? `${serverStatus.activeSockets ?? 0} • ${formatUptime(serverStatus.uptimeSeconds || 0)}` : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-600 font-semibold">Upload Storage</span>
                <span className="font-bold">
                  {serverStatus ? `${formatBytes(serverStatus.storage?.usedBytes || 0)} used` : "—"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Recent Calls + Recent Uploads */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-6">
        <div className="nexora-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-extrabold flex items-center gap-2">
              <Phone className="w-4 h-4 text-purple-600" /> Recent Calls
            </h2>
            <Link href="/calls" className="text-xs font-bold text-[#1D5CE5] hover:underline">History</Link>
          </div>
          {recentCalls.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">No call history recorded yet.</p>
          ) : (
            <div className="divide-y divide-zinc-200">
              {recentCalls.map((c) => (
                <div key={c._id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold">{c.callerName} → {c.receiverName}</div>
                    <div className="text-zinc-500 capitalize">
                      {c.type} • {c.status} • {formatDuration(c.duration)}
                    </div>
                  </div>
                  <span className="text-zinc-500">{formatRelativeTime(c.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="nexora-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-extrabold flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-green-600" /> Recent Uploads
            </h2>
            <Link href="/files" className="text-xs font-bold text-[#1D5CE5] hover:underline">All Files</Link>
          </div>
          {recentUploads.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">No files uploaded yet.</p>
          ) : (
            <div className="divide-y divide-zinc-200">
              {recentUploads.map((f) => (
                <div key={f.fileId} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold truncate">{f.originalName}</div>
                    <div className="text-zinc-500">
                      {f.category} • {formatBytes(f.size)} • by {f.uploaderName} • {formatRelativeTime(f.createdAt)}
                    </div>
                  </div>
                  <a
                    href={filesApi.getDownloadUrl(f.fileId, true)}
                    className="p-1.5 rounded border border-[#111111] hover:bg-blue-50 text-[#1D5CE5] shrink-0"
                    title="Download"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Live Operational Activity + NEXORA Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="nexora-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-extrabold flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#1D5CE5]" /> Live Operational Activity
            </h2>
            <Link href="/activity" className="text-xs font-bold text-[#1D5CE5] hover:underline">View Logs</Link>
          </div>
          {liveActivity.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">No operational activity recorded yet.</p>
          ) : (
            <div className="divide-y divide-zinc-200 max-h-64 overflow-y-auto">
              {liveActivity.map((item) => (
                <div key={item._id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="inline-block px-1.5 py-0.5 rounded border border-[#111111] bg-[#F8F7F4] font-bold uppercase text-[10px] mr-2">
                      {item.category}
                    </span>
                    <span className="font-semibold">{item.description}</span>
                  </div>
                  <span className="text-zinc-500 shrink-0">{formatRelativeTime(item.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <RadarWidget initialDevices={data?.radar?.devices || []} />
      </div>

      {/* Compact Active Calls Section at the Bottom */}
      {activeCalls.length > 0 && (
        <div className="mt-5 nexora-card p-3.5 bg-amber-50/80">
          <div className="font-black text-xs mb-2 flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
            <span>Active Calls ({activeCalls.length})</span>
          </div>
          <div className="space-y-1.5">
            {activeCalls.map((c) => (
              <div
                key={c.callId}
                className="px-3 py-2 rounded-lg bg-white border border-[#111111] flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold">
                    {c.callerName} ↔ {c.receiverName}
                  </span>
                  <span className="uppercase px-1.5 py-0.5 rounded bg-green-100 text-green-800 font-bold text-[10px]">
                    {c.type}
                  </span>
                  <span className="capitalize text-zinc-600 font-semibold">{c.status}</span>
                  {c.status === "active" && c.startedAt && (
                    <span className="font-mono text-zinc-500">
                      {formatDuration(
                        Math.max(0, Math.round((Date.now() - new Date(c.startedAt).getTime()) / 1000))
                      )}
                    </span>
                  )}
                </div>
                <button
                  onClick={() => handleSupervisorJoin(c)}
                  className="nexora-btn-primary px-2.5 py-1 text-[11px]"
                >
                  {c.supervisorJoined ? "View as Supervisor" : "Join as Supervisor"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {supervisorCall && (
        <AdminSupervisorModal call={supervisorCall} onClose={handleCloseSupervisor} />
      )}
    </AdminShell>
  );
}
