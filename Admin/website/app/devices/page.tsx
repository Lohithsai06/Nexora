"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { RefreshCw, Search, ShieldOff, Trash2, QrCode } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { RadarWidget } from "@/components/RadarWidget";
import { devicesApi } from "@/services/api";
import { useSocket } from "@/hooks/useSocket";
import { formatRelativeTime } from "@/lib/config";

export default function DevicesPage() {
  const { socket } = useSocket();
  const [devices, setDevices] = useState<any[]>([]);
  const [stats, setStats] = useState({ total: 0, online: 0, offline: 0, revoked: 0 });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await devicesApi.list({ search, status });
      setDevices(res.devices || []);
      setStats(res.stats || { total: 0, online: 0, offline: 0, revoked: 0 });
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => loadDevices();
    socket.on("device:paired", refresh);
    socket.on("device:updated", refresh);
    socket.on("admin:profile-updated", refresh);
    return () => {
      socket.off("device:paired", refresh);
      socket.off("device:updated", refresh);
      socket.off("admin:profile-updated", refresh);
    };
  }, [socket, loadDevices]);

  const handleRevoke = async (id: string) => {
    try {
      await devicesApi.revoke(id);
      loadDevices();
    } catch {
      // ignore
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await devicesApi.remove(id);
      loadDevices();
    } catch {
      // ignore
    }
  };

  return (
    <AdminShell
      title="Devices"
      description="Manage connected devices, pairing status, and nearby LAN discovery."
      actions={
        <>
          <button onClick={loadDevices} className="nexora-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <Link href="/pair" className="nexora-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5">
            <QrCode className="w-3.5 h-3.5" />
            <span>Pair New Device</span>
          </Link>
        </>
      }
    >
      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="nexora-card p-4">
          <div className="text-xs font-bold text-zinc-600">Total Devices</div>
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
        <div className="nexora-card p-4">
          <div className="text-xs font-bold text-zinc-600">Revoked</div>
          <div className="text-2xl font-black text-red-600 mt-1">{stats.revoked}</div>
        </div>
      </div>

      {/* Paired Devices Table */}
      <div className="nexora-card p-5 mb-6">
        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search devices by name, owner, platform, or IP..."
              className="nexora-input w-full pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="nexora-input px-3 py-2 text-sm font-semibold"
          >
            <option value="all">All Devices</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
            <option value="revoked">Revoked</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b-2 border-[#111111] text-xs uppercase text-zinc-600">
                <th className="py-2.5 pr-3">#</th>
                <th className="py-2.5 pr-3">Device Name</th>
                <th className="py-2.5 pr-3">Owner</th>
                <th className="py-2.5 pr-3">Platform</th>
                <th className="py-2.5 pr-3">IP Address</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Last Active</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-zinc-500">
                    Loading devices...
                  </td>
                </tr>
              ) : devices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-zinc-500">
                    No devices found. Pair a device via QR code or NEXORA Radar.
                  </td>
                </tr>
              ) : (
                devices.map((dev, idx) => (
                  <tr key={dev._id} className="hover:bg-[#F8F7F4]">
                    <td className="py-3 pr-3 font-bold">{idx + 1}</td>
                    <td className="py-3 pr-3 font-bold">{dev.name}</td>
                    <td className="py-3 pr-3">{dev.userId?.name || dev.ownerName || "Unassigned"}</td>
                    <td className="py-3 pr-3">{dev.platform}</td>
                    <td className="py-3 pr-3 font-mono text-xs">{dev.ipAddress || "—"}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold border border-[#111111] ${
                          dev.status === "online"
                            ? "bg-green-100 text-green-800"
                            : dev.status === "revoked"
                            ? "bg-red-100 text-red-800"
                            : "bg-zinc-100 text-zinc-700"
                        }`}
                      >
                        ● {dev.status}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs text-zinc-600">{formatRelativeTime(dev.lastActive)}</td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {!dev.isRevoked && (
                          <button
                            onClick={() => handleRevoke(dev._id)}
                            title="Revoke access"
                            className="p-1.5 rounded border border-[#111111] bg-white hover:bg-yellow-100 cursor-pointer"
                          >
                            <ShieldOff className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(dev._id)}
                          title="Delete device"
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

      {/* Nearby Discovery */}
      <RadarWidget />
    </AdminShell>
  );
}
