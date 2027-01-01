"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  MapPin,
  Search,
  History,
  RefreshCw,
  Siren,
  Battery,
  Clock,
  Wifi,
  WifiOff,
  Download,
} from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import type { HistoryPoint } from "@/components/LeafletMap";

const LeafletMap = dynamic(
  () => import("@/components/LeafletMap").then((m) => m.LeafletMap),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full min-h-[420px] rounded-xl bg-[#F8F7F4] flex items-center justify-center text-xs font-bold text-zinc-500">
        Loading interactive map...
      </div>
    ),
  }
);
import { locationsApi, operationsApi, mapsApi } from "@/services/api";
import { useSocket } from "@/hooks/useSocket";
import { formatRelativeTime } from "@/lib/config";

export default function LiveMapPage() {
  const { socket } = useSocket();
  const [operations, setOperations] = useState<any[]>([]);
  const [selectedOpId, setSelectedOpId] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [members, setMembers] = useState<any[]>([]);
  const [counts, setCounts] = useState({
    totalUsers: 0,
    connectedUsers: 0,
    disconnected: 0,
    liveLocations: 0,
    staleLocations: 0,
    noGps: 0,
  });
  const [adminLocation, setAdminLocation] = useState<any>(null);
  const [pickingBaseStation, setPickingBaseStation] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [historyPoints, setHistoryPoints] = useState<HistoryPoint[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [preparingMap, setPreparingMap] = useState(false);
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    try {
      const [opsRes, locRes] = await Promise.all([
        operationsApi.list(),
        locationsApi.live({ operationId: selectedOpId, teamId: selectedTeamId }),
      ]);
      const opList = opsRes.operations || [];
      setOperations(opList);
      setMembers(locRes.members || []);
      if (locRes.counts) setCounts(locRes.counts);
      if (locRes.adminLocation !== undefined) setAdminLocation(locRes.adminLocation);
    } catch {
      // ignore
    }
  }, [selectedOpId, selectedTeamId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Automatic browser geolocation (non-intrusive: respects manual base station unless forced)
  useEffect(() => {
    if (typeof window === "undefined" || !navigator.geolocation || !window.isSecureContext) {
      return;
    }
    let watchId: number | null = null;
    const pushBrowserPos = async (pos: GeolocationPosition) => {
      try {
        const res = await locationsApi.updateAdminLocation({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          source: "gps",
          label: "Admin PC (Browser GPS)",
          capturedAt: new Date(pos.timestamp).toISOString(),
          force: false,
        });
        if (res.adminLocation) {
          setAdminLocation(res.adminLocation);
        }
      } catch {
        // ignore transient network errors
      }
    };

    navigator.geolocation.getCurrentPosition(
      pushBrowserPos,
      () => {
        // Permission denied or unavailable; do not repeatedly prompt
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );

    watchId = navigator.geolocation.watchPosition(
      pushBrowserPos,
      () => {},
      { enableHighAccuracy: true, maximumAge: 30000 }
    );

    return () => {
      if (watchId != null) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, []);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => loadData();
    const onAdminLoc = (loc: any) => setAdminLocation(loc);
    socket.on("location:latest", refresh);
    socket.on("admin:location-updated", onAdminLoc);
    socket.on("emergency:created", refresh);
    socket.on("emergency:updated", refresh);
    socket.on("emergency:cancelled", refresh);
    socket.on("communication:lost", refresh);
    socket.on("communication:restored", refresh);
    socket.on("checkin:overdue", refresh);
    socket.on("checkin:created", refresh);
    socket.on("operation:updated", refresh);
    return () => {
      socket.off("location:latest", refresh);
      socket.off("admin:location-updated", onAdminLoc);
      socket.off("emergency:created", refresh);
      socket.off("emergency:updated", refresh);
      socket.off("emergency:cancelled", refresh);
      socket.off("communication:lost", refresh);
      socket.off("communication:restored", refresh);
      socket.off("checkin:overdue", refresh);
      socket.off("checkin:created", refresh);
      socket.off("operation:updated", refresh);
    };
  }, [socket, loadData]);

  const activeOperation = useMemo(() => {
    if (selectedOpId) return operations.find((o) => o.operationId === selectedOpId) || null;
    return operations.find((o) => o.status === "active") || operations[0] || null;
  }, [operations, selectedOpId]);

  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!(m.name || "").toLowerCase().includes(q) && !(m.teamName || "").toLowerCase().includes(q)) {
          return false;
        }
      }
      if (statusFilter === "live") return m.locationStatus === "live";
      if (statusFilter === "last_known") return m.locationStatus === "last_known" || m.locationStatus === "stale";
      if (statusFilter === "unavailable") return m.locationStatus === "unavailable";
      if (statusFilter === "emergency") return Boolean(m.activeEmergency);
      if (statusFilter === "overdue") return Boolean(m.checkInOverdue);
      return true;
    });
  }, [members, search, statusFilter]);

  const selectedMember = useMemo(
    () => members.find((m) => m.userId === selectedUserId) || null,
    [members, selectedUserId]
  );

  const handleToggleHistory = async (userId: string) => {
    if (showHistory && selectedUserId === userId) {
      setShowHistory(false);
      setHistoryPoints([]);
      return;
    }
    try {
      const res = await locationsApi.history(userId, activeOperation?.operationId || "");
      setHistoryPoints(res.points || []);
      setShowHistory(true);
    } catch {
      setHistoryPoints([]);
    }
  };

  const handleBrowserAdminGps = () => {
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setNotice("Browser geolocation requires http://localhost:3000 or HTTPS. Use 'Set Base Station on Map' on LAN HTTP.");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setNotice("Browser geolocation is unavailable on this PC. Use 'Set Base Station on Map' instead.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await locationsApi.updateAdminLocation({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            source: "gps",
            label: "Admin PC (Browser GPS)",
            capturedAt: new Date(pos.timestamp).toISOString(),
            force: true,
          });
          setAdminLocation(res.adminLocation);
          setNotice(`Admin PC GPS updated (±${Math.round(pos.coords.accuracy)}m) and shared with mobile.`);
        } catch (err: any) {
          setNotice(err.message || "Failed to save admin location");
        }
      },
      (err) => {
        const msg =
          err.code === 1
            ? "Location permission denied by browser."
            : err.code === 3
            ? "Browser location request timed out."
            : "Location unavailable on this PC.";
        setNotice(`${msg} Click 'Set Base Station on Map' to place it manually.`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleMapClick = async (lat: number, lng: number) => {
    if (!pickingBaseStation) return;
    setPickingBaseStation(false);
    try {
      const res = await locationsApi.updateAdminLocation({
        latitude: lat,
        longitude: lng,
        source: "manual",
        label: "NEXORA Base Station",
      });
      setAdminLocation(res.adminLocation);
      setNotice(`Base station set manually (${lat.toFixed(5)}, ${lng.toFixed(5)}).`);
    } catch (err: any) {
      setNotice(err.message || "Failed to set base station");
    }
  };

  const handlePrepareOfflineMap = async () => {
    if (!activeOperation) return;
    const baseLat = activeOperation.baseStation?.latitude ?? 12.9716;
    const baseLng = activeOperation.baseStation?.longitude ?? 77.5946;
    setPreparingMap(true);
    setNotice("");
    try {
      const res = await mapsApi.prepareRegion({
        operationId: activeOperation.operationId,
        name: `${activeOperation.name} Offline Region`,
        minLat: baseLat - 0.03,
        maxLat: baseLat + 0.03,
        minLng: baseLng - 0.03,
        maxLng: baseLng + 0.03,
        minZoom: 12,
        maxZoom: 14,
      });
      setNotice(`Cached ${res.region?.tileCount || 0} offline map tiles locally on central server.`);
      await loadData();
    } catch (err: any) {
      setNotice(err.message || "Failed to prepare offline map tiles");
    } finally {
      setPreparingMap(false);
    }
  };

  return (
    <AdminShell
      title="Field Operations Live Map"
      description="Real-time & last-known personnel positions, offline map cache, and emergency tracking."
      actions={
        <>
          <button
            onClick={handleBrowserAdminGps}
            className="nexora-btn-secondary px-3 py-1.5 text-xs"
          >
            Detect Admin GPS
          </button>
          <button
            onClick={() => {
              setPickingBaseStation((v) => !v);
              setNotice(!pickingBaseStation ? "Click anywhere on the map to place the Admin / Base Station marker." : "");
            }}
            className={`px-3 py-1.5 text-xs ${
              pickingBaseStation ? "nexora-btn-primary bg-amber-600" : "nexora-btn-secondary"
            }`}
          >
            {pickingBaseStation ? "Cancel Map Pick" : "Set Base Station on Map"}
          </button>
          {activeOperation && (
            <button
              onClick={handlePrepareOfflineMap}
              disabled={preparingMap}
              className="nexora-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{preparingMap ? "Caching Tiles..." : "Cache Offline Map"}</span>
            </button>
          )}
          <Link href="/operations" className="nexora-btn-secondary px-3 py-1.5 text-xs">
            Manage Operations
          </Link>
          <button onClick={loadData} className="nexora-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </>
      }
    >
      {notice && (
        <div className="mb-4 nexora-card-sm px-4 py-2.5 bg-blue-50 text-[#1D5CE5] text-xs font-bold">
          {notice}
        </div>
      )}

      {/* Operational Counts & Admin Location Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-3">
        <div className="nexora-card-sm px-3 py-2 bg-white">
          <div className="text-[10px] font-bold text-zinc-500 uppercase">Connected Users</div>
          <div className="text-lg font-black text-[#1D5CE5]">{counts.connectedUsers}</div>
        </div>
        <div className="nexora-card-sm px-3 py-2 bg-white">
          <div className="text-[10px] font-bold text-zinc-500 uppercase">Live Locations</div>
          <div className="text-lg font-black text-green-700">{counts.liveLocations}</div>
        </div>
        <div className="nexora-card-sm px-3 py-2 bg-white">
          <div className="text-[10px] font-bold text-zinc-500 uppercase">Stale / Last Known</div>
          <div className="text-lg font-black text-amber-700">{counts.staleLocations}</div>
        </div>
        <div className="nexora-card-sm px-3 py-2 bg-white">
          <div className="text-[10px] font-bold text-zinc-500 uppercase">No GPS</div>
          <div className="text-lg font-black text-zinc-700">{counts.noGps}</div>
        </div>
        <div className="nexora-card-sm px-3 py-2 bg-white col-span-2 sm:col-span-1">
          <div className="text-[10px] font-bold text-zinc-500 uppercase">Admin / Base</div>
          <div className="text-xs font-black truncate mt-1">
            {adminLocation
              ? `${adminLocation.source === "gps" ? "GPS" : "MANUAL"}${
                  adminLocation.accuracy != null
                    ? adminLocation.accuracy > 100
                      ? ` Approx ±${Math.round(adminLocation.accuracy)}m`
                      : ` ±${Math.round(adminLocation.accuracy)}m`
                    : ""
                } • ${formatRelativeTime(adminLocation.updatedAt)}`
              : "ADMIN LOCATION UNAVAILABLE"}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="nexora-card p-3 mb-4 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search personnel or team..."
            className="nexora-input w-full pl-9 pr-3 py-1.5 text-xs"
          />
        </div>

        <select
          value={selectedOpId}
          onChange={(e) => {
            setSelectedOpId(e.target.value);
            setSelectedTeamId("");
          }}
          className="nexora-input px-3 py-1.5 text-xs font-bold"
        >
          <option value="">All Active Operations</option>
          {operations.map((op) => (
            <option key={op.operationId} value={op.operationId}>
              {op.name} ({op.status})
            </option>
          ))}
        </select>

        <select
          value={selectedTeamId}
          onChange={(e) => setSelectedTeamId(e.target.value)}
          className="nexora-input px-3 py-1.5 text-xs font-bold"
        >
          <option value="">All Teams</option>
          {(activeOperation?.teams || []).map((t: any) => (
            <option key={t.teamId} value={t.teamId}>
              {t.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="nexora-input px-3 py-1.5 text-xs font-bold"
        >
          <option value="all">All Statuses ({members.length})</option>
          <option value="live">Live Location</option>
          <option value="last_known">Last Known (Offline)</option>
          <option value="unavailable">Location Unavailable</option>
          <option value="emergency">Emergency SOS</option>
          <option value="overdue">Check-In Overdue</option>
        </select>
      </div>

      {/* Main Map + Member Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Map */}
        <div className="lg:col-span-8 nexora-card p-2 h-[540px] flex flex-col">
          <LeafletMap
            members={filteredMembers}
            selectedUserId={selectedUserId}
            onSelectMember={(uid) => {
              setSelectedUserId(uid);
              setShowHistory(false);
              setHistoryPoints([]);
            }}
            operation={activeOperation}
            adminLocation={adminLocation}
            historyPoints={showHistory ? historyPoints : []}
            onMapClick={handleMapClick}
          />
        </div>

        {/* Right Panel: Selected Member OR Member List */}
        <div className="lg:col-span-4 nexora-card p-4 flex flex-col h-[540px]">
          {selectedMember ? (
            <div className="flex-1 overflow-y-auto space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
                <div>
                  <div className="font-black text-base">{selectedMember.name}</div>
                  <div className="text-[11px] font-mono text-zinc-500">ID: {selectedMember.userId}</div>
                </div>
                <button
                  onClick={() => {
                    setSelectedUserId(null);
                    setShowHistory(false);
                    setHistoryPoints([]);
                  }}
                  className="nexora-btn-secondary px-2 py-1 text-[11px]"
                >
                  Back to List
                </button>
              </div>

              {selectedMember.activeEmergency && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-600 text-red-800 space-y-1">
                  <div className="font-black flex items-center gap-1.5">
                    <Siren className="w-4 h-4" /> ACTIVE SOS EMERGENCY
                  </div>
                  <div>Status: {selectedMember.activeEmergency.status}</div>
                  <Link href="/emergencies" className="underline font-bold inline-block mt-1">
                    Manage in Emergency Center →
                  </Link>
                </div>
              )}

              <div className="nexora-card-sm p-3 bg-[#F8F7F4] space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Location State</span>
                  <span className="font-black uppercase">
                    {selectedMember.locationStatus === "live"
                      ? "LIVE LOCATION"
                      : selectedMember.locationStatus === "last_known"
                      ? "LAST KNOWN LOCATION"
                      : "UNAVAILABLE"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Communication</span>
                  <span className="font-bold flex items-center gap-1">
                    {selectedMember.connectionState === "connected" ? (
                      <>
                        <Wifi className="w-3.5 h-3.5 text-green-600" /> Connected
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3.5 h-3.5 text-amber-600" /> Communication Lost
                      </>
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Operation / Team</span>
                  <span className="font-bold">
                    {selectedMember.operationName || "—"} / {selectedMember.teamName || "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Coordinates</span>
                  <span className="font-mono font-bold">
                    {selectedMember.latitude != null
                      ? `${selectedMember.latitude.toFixed(5)}, ${selectedMember.longitude.toFixed(5)}`
                      : "Unavailable"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">GPS Accuracy</span>
                  <span className="font-bold">
                    {selectedMember.accuracy != null ? `± ${Math.round(selectedMember.accuracy)} m` : "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Battery</span>
                  <span className="font-bold flex items-center gap-1">
                    <Battery className="w-3.5 h-3.5" />
                    {selectedMember.batteryLevel != null ? `${selectedMember.batteryLevel}%` : "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Location Captured</span>
                  <span className="font-bold">
                    {selectedMember.capturedAt ? formatRelativeTime(selectedMember.capturedAt) : "Never"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Last Server Comm</span>
                  <span className="font-bold">
                    {selectedMember.lastCommunicationAt
                      ? formatRelativeTime(selectedMember.lastCommunicationAt)
                      : "Never"}
                  </span>
                </div>
              </div>

              <button
                onClick={() => handleToggleHistory(selectedMember.userId)}
                className="nexora-btn-primary w-full py-2 text-xs flex items-center justify-center gap-1.5"
              >
                <History className="w-3.5 h-3.5" />
                <span>{showHistory ? "Hide Location History" : "View Location History"}</span>
              </button>

              {showHistory && (
                <div className="text-[11px] text-zinc-600">
                  Loaded {historyPoints.length} historical GPS point(s). Green = live; dashed amber = offline-synced / missing interval.
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="font-black text-sm mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#1D5CE5]" /> Field Personnel ({filteredMembers.length})
                </span>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-zinc-200">
                {filteredMembers.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-8 text-center">
                    No personnel match the selected filters.
                  </p>
                ) : (
                  filteredMembers.map((m) => (
                    <button
                      key={m.userId}
                      onClick={() => setSelectedUserId(m.userId)}
                      className="w-full text-left py-2.5 px-1 hover:bg-[#F8F7F4] flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate flex items-center gap-1.5">
                          <span>{m.name}</span>
                          {m.activeEmergency && (
                            <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-black">
                              SOS
                            </span>
                          )}
                          {m.checkInOverdue && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                              OVERDUE
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate">
                          {m.teamName || m.operationName || "Unassigned"} •{" "}
                          {m.capturedAt ? formatRelativeTime(m.capturedAt) : "No GPS fix"}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          m.locationStatus === "live"
                            ? "bg-green-100 text-green-800"
                            : m.locationStatus === "last_known"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-zinc-100 text-zinc-600"
                        }`}
                      >
                        {m.locationStatus === "live"
                          ? "Live"
                          : m.locationStatus === "last_known"
                          ? "Last Known"
                          : "No GPS"}
                      </span>
                    </button>
                  ))
                )}
              </div>
              <div className="pt-2 border-t border-zinc-200 text-[10px] text-zinc-500 flex items-center gap-1">
                <Clock className="w-3 h-3" /> Last-known markers remain visible if Wi-Fi drops.
              </div>
            </>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
