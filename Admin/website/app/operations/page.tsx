"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Compass,
  Plus,
  Users,
  Play,
  CheckCircle2,
  MapPin,
  Clock,
  History,
  AlertTriangle,
  Wifi,
  WifiOff,
  Trash2,
} from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { operationsApi, usersApi, checkInsApi } from "@/services/api";
import { useSocket } from "@/hooks/useSocket";
import { formatRelativeTime } from "@/lib/config";

const STATUS_META: Record<
  string,
  { label: string; badgeClass: string; cardAccent: string }
> = {
  safe: {
    label: "SAFE",
    badgeClass: "bg-green-100 text-green-900 border-green-700",
    cardAccent: "border-l-4 border-l-green-600",
  },
  need_assistance: {
    label: "NEED ASSISTANCE",
    badgeClass: "bg-red-600 text-white border-[#111111]",
    cardAccent: "border-l-4 border-l-red-600 bg-red-50/60",
  },
  returning_to_base: {
    label: "RETURNING",
    badgeClass: "bg-blue-100 text-blue-900 border-blue-700",
    cardAccent: "border-l-4 border-l-[#1D5CE5]",
  },
  at_checkpoint: {
    label: "AT CHECKPOINT",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-700",
    cardAccent: "border-l-4 border-l-amber-500",
  },
};

function formatClockTime(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export default function OperationsPage() {
  const { socket } = useSocket();
  const [operations, setOperations] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [creating, setCreating] = useState(false);

  const [name, setName] = useState("");
  const [type, setType] = useState("forest_survey");
  const [description, setDescription] = useState("");
  const [baseName, setBaseName] = useState("Base Camp");
  const [baseLat, setBaseLat] = useState("");
  const [baseLng, setBaseLng] = useState("");
  const [checkInMins, setCheckInMins] = useState("15");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);

  const [teamOpId, setTeamOpId] = useState("");
  const [teamName, setTeamName] = useState("");
  const [teamMembers, setTeamMembers] = useState<string[]>([]);
  const [openHistoryKey, setOpenHistoryKey] = useState<string | null>(null);
  const [deleteTargetOp, setDeleteTargetOp] = useState<any | null>(null);
  const [deletingOp, setDeletingOp] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [opRes, userRes] = await Promise.all([operationsApi.list(), usersApi.list()]);
      setOperations(opRes.operations || []);
      setUsers(userRes.users || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!socket) return;

    const onCheckInCreated = (chk: any) => {
      if (!chk?.checkInId || !chk?.userId) return;
      setOperations((prev) =>
        prev.map((op) => {
          if (chk.operationId && op.operationId !== chk.operationId) return op;
          const existingCheckIns: any[] = op.checkIns || [];
          const deduped = existingCheckIns.some((c) => c.checkInId === chk.checkInId)
            ? existingCheckIns
            : [chk, ...existingCheckIns];
          const updatedStatuses = (op.memberStatuses || []).map((ms: any) => {
            if (String(ms.userId) !== String(chk.userId)) return ms;
            return {
              ...ms,
              connectionState: "connected",
              currentStatus: chk.type,
              lastStatusAt: chk.createdAt,
              lastCheckInId: chk.checkInId,
              acknowledgedAt: chk.acknowledgedAt || null,
              acknowledgedByName: chk.acknowledgedByName || "",
              ...(chk.latitude != null && chk.longitude != null
                ? {
                    latitude: chk.latitude,
                    longitude: chk.longitude,
                    accuracy: chk.accuracy ?? ms.accuracy,
                    locationStatus: "live",
                  }
                : {}),
            };
          });
          return { ...op, checkIns: deduped, memberStatuses: updatedStatuses };
        })
      );
    };

    const onCheckInAcknowledged = (chk: any) => {
      if (!chk?.checkInId) return;
      setOperations((prev) =>
        prev.map((op) => {
          if (chk.operationId && op.operationId !== chk.operationId) return op;
          return {
            ...op,
            checkIns: (op.checkIns || []).map((c: any) =>
              c.checkInId === chk.checkInId ? { ...c, ...chk } : c
            ),
            memberStatuses: (op.memberStatuses || []).map((ms: any) =>
              ms.lastCheckInId === chk.checkInId
                ? {
                    ...ms,
                    acknowledgedAt: chk.acknowledgedAt,
                    acknowledgedByName: chk.acknowledgedByName,
                  }
                : ms
            ),
          };
        })
      );
    };

    const onLocationLatest = (loc: any) => {
      if (!loc?.userId) return;
      setOperations((prev) =>
        prev.map((op) => ({
          ...op,
          memberStatuses: (op.memberStatuses || []).map((ms: any) =>
            String(ms.userId) === String(loc.userId)
              ? {
                  ...ms,
                  connectionState: loc.connectionState || "connected",
                  latitude: loc.latitude ?? ms.latitude,
                  longitude: loc.longitude ?? ms.longitude,
                  accuracy: loc.accuracy ?? ms.accuracy,
                  locationStatus: loc.locationStatus || ms.locationStatus,
                }
              : ms
          ),
        }))
      );
    };

    const onOperationUpdated = () => {
      loadAll();
    };

    const onOperationDeleted = (data: any) => {
      if (data?.operationId) {
        setOperations((prev) => prev.filter((o) => o.operationId !== data.operationId));
      } else {
        loadAll();
      }
    };

    socket.on("checkin:created", onCheckInCreated);
    socket.on("checkin:acknowledged", onCheckInAcknowledged);
    socket.on("location:latest", onLocationLatest);
    socket.on("operation:updated", onOperationUpdated);
    socket.on("operation:deleted", onOperationDeleted);

    return () => {
      socket.off("checkin:created", onCheckInCreated);
      socket.off("checkin:acknowledged", onCheckInAcknowledged);
      socket.off("location:latest", onLocationLatest);
      socket.off("operation:updated", onOperationUpdated);
      socket.off("operation:deleted", onOperationDeleted);
    };
  }, [socket, loadAll]);

  const handleCreateOperation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);
    try {
      await operationsApi.create({
        name: name.trim(),
        type,
        description: description.trim(),
        status: "active",
        baseStation: {
          name: baseName.trim() || "Base Camp",
          latitude: baseLat.trim() ? Number(baseLat) : null,
          longitude: baseLng.trim() ? Number(baseLng) : null,
        },
        memberIds: selectedMembers,
        checkInPolicy: { expectedIntervalMinutes: Number(checkInMins) || 15, graceMinutes: 5 },
      });
      setName("");
      setDescription("");
      setSelectedMembers([]);
      await loadAll();
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (operationId: string, status: string) => {
    await operationsApi.update(operationId, { status });
    loadAll();
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamOpId || !teamName.trim()) return;
    await operationsApi.createTeam(teamOpId, {
      name: teamName.trim(),
      memberIds: teamMembers,
    });
    setTeamName("");
    setTeamMembers([]);
    setTeamOpId("");
    loadAll();
  };

  const handleAcknowledge = async (checkInId: string) => {
    if (!checkInId) return;
    await checkInsApi.acknowledge(checkInId).catch(() => {});
  };

  const handleConfirmDeleteOperation = async () => {
    if (!deleteTargetOp || deletingOp) return;
    setDeletingOp(true);
    try {
      await operationsApi.remove(deleteTargetOp.operationId);
      setOperations((prev) => prev.filter((o) => o.operationId !== deleteTargetOp.operationId));
      setDeleteTargetOp(null);
    } finally {
      setDeletingOp(false);
    }
  };

  return (
    <AdminShell
      title="Operation Management"
      description="Organize field operations, monitor real-time operator statuses, and configure base stations."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Create Operation */}
        <form onSubmit={handleCreateOperation} className="lg:col-span-5 nexora-card p-5 space-y-3">
          <h2 className="font-black text-base flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#1D5CE5]" /> Create Field Operation
          </h2>

          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Operation name (e.g., Sector B Forest Survey)"
            className="nexora-input w-full px-3 py-2 text-xs"
            required
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="nexora-input px-3 py-2 text-xs font-bold"
            >
              <option value="forest_survey">Forest Survey</option>
              <option value="archaeology">Archaeology</option>
              <option value="police">Police / Security</option>
              <option value="medical">Medical Camp</option>
              <option value="wildlife">Wildlife Research</option>
              <option value="disaster">Disaster Response</option>
              <option value="other">Other</option>
            </select>
            <input
              type="number"
              value={checkInMins}
              onChange={(e) => setCheckInMins(e.target.value)}
              placeholder="Check-in mins"
              className="nexora-input px-3 py-2 text-xs"
            />
          </div>

          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Operational briefing & instructions..."
            className="nexora-input w-full p-2.5 text-xs"
          />

          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={baseName}
              onChange={(e) => setBaseName(e.target.value)}
              placeholder="Base name"
              className="nexora-input px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={baseLat}
              onChange={(e) => setBaseLat(e.target.value)}
              placeholder="Base Lat"
              className="nexora-input px-2.5 py-1.5 text-xs font-mono"
            />
            <input
              type="text"
              value={baseLng}
              onChange={(e) => setBaseLng(e.target.value)}
              placeholder="Base Lng"
              className="nexora-input px-2.5 py-1.5 text-xs font-mono"
            />
          </div>

          <div>
            <div className="text-xs font-bold mb-1">Assign Personnel ({selectedMembers.length})</div>
            <div className="max-h-32 overflow-y-auto border border-[#111111] rounded-lg p-2 bg-[#F8F7F4] space-y-1">
              {users.map((u) => {
                const uid = u._id || u.id;
                return (
                  <label key={uid} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedMembers.includes(uid)}
                      onChange={() =>
                        setSelectedMembers((prev) =>
                          prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
                        )
                      }
                    />
                    <span className="font-semibold">{u.name}</span>
                    <span className="text-zinc-500">(@{u.username})</span>
                  </label>
                );
              })}
            </div>
          </div>

          <button type="submit" disabled={creating} className="nexora-btn-primary w-full py-2 text-xs">
            {creating ? "Creating..." : "Create & Activate Operation"}
          </button>
        </form>

        {/* Operations List */}
        <div className="lg:col-span-7 space-y-4">
          {operations.length === 0 ? (
            <div className="nexora-card p-8 text-center text-xs text-zinc-500">
              No field operations created yet.
            </div>
          ) : (
            operations.map((op) => {
              const memberStatuses: any[] = op.memberStatuses || [];
              const opCheckIns: any[] = op.checkIns || [];

              return (
                <div key={op.operationId} className="nexora-card p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-black text-base flex items-center gap-2">
                        <Compass className="w-4 h-4 text-[#1D5CE5]" />
                        <span>{op.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border border-[#111111] ${
                            op.status === "active"
                              ? "bg-green-100 text-green-800"
                              : op.status === "completed"
                              ? "bg-zinc-200 text-zinc-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {op.status}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-600 mt-0.5">
                        {op.description || "No description"}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {op.status !== "active" && (
                        <button
                          onClick={() => handleStatusChange(op.operationId, "active")}
                          className="nexora-btn-primary px-2.5 py-1 text-[11px] flex items-center gap-1"
                        >
                          <Play className="w-3 h-3" /> Activate
                        </button>
                      )}
                      {op.status === "active" && (
                        <button
                          onClick={() => handleStatusChange(op.operationId, "completed")}
                          className="nexora-btn-secondary px-2.5 py-1 text-[11px] flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Complete
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTargetOp(op)}
                        title="Delete operation"
                        className="px-2.5 py-1 rounded-lg border-2 border-[#111111] bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Delete
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 text-xs text-zinc-600">
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> {op.memberIds?.length || 0} member(s)
                    </span>
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> {op.baseStation?.name || "Base"} (
                      {op.baseStation?.latitude?.toFixed?.(4) ?? "—"},{" "}
                      {op.baseStation?.longitude?.toFixed?.(4) ?? "—"})
                    </span>
                    <span>Check-in: every {op.checkInPolicy?.expectedIntervalMinutes || 15}m</span>
                  </div>

                  {/* Assigned Personnel Real-Time Status */}
                  <div className="pt-2 border-t border-zinc-200 space-y-2">
                    <div className="text-xs font-extrabold">
                      Field Operator Statuses ({memberStatuses.length})
                    </div>
                    {memberStatuses.length === 0 ? (
                      <div className="text-xs text-zinc-500">No personnel assigned yet.</div>
                    ) : (
                      <div className="space-y-2">
                        {memberStatuses.map((ms) => {
                          const meta = STATUS_META[ms.currentStatus];
                          const historyKey = `${op.operationId}:${ms.userId}`;
                          const isHistoryOpen = openHistoryKey === historyKey;
                          const userHistory = opCheckIns.filter(
                            (c) => String(c.userId) === String(ms.userId)
                          );
                          const needsAck =
                            ms.currentStatus === "need_assistance" &&
                            ms.lastCheckInId &&
                            !ms.acknowledgedAt;

                          return (
                            <div
                              key={ms.userId}
                              className={`p-3 rounded-lg border border-[#111111] bg-[#F8F7F4] ${
                                meta?.cardAccent || ""
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="font-black text-xs">{ms.name}</span>
                                  {ms.username && (
                                    <span className="text-[11px] text-zinc-500">
                                      @{ms.username}
                                    </span>
                                  )}
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      ms.connectionState === "connected"
                                        ? "bg-green-100 text-green-800"
                                        : "bg-zinc-200 text-zinc-700"
                                    }`}
                                  >
                                    {ms.connectionState === "connected" ? (
                                      <Wifi className="w-2.5 h-2.5" />
                                    ) : (
                                      <WifiOff className="w-2.5 h-2.5" />
                                    )}
                                    {ms.connectionState === "connected" ? "Online" : "Offline"}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {meta ? (
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-black border inline-flex items-center gap-1 ${meta.badgeClass}`}
                                    >
                                      {ms.currentStatus === "need_assistance" && (
                                        <AlertTriangle className="w-3 h-3" />
                                      )}
                                      {meta.label}
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-200 text-zinc-700">
                                      Awaiting status update
                                    </span>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenHistoryKey(isHistoryOpen ? null : historyKey)
                                    }
                                    className="px-2 py-0.5 rounded border border-[#111111] bg-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <History className="w-3 h-3" />
                                    History ({userHistory.length})
                                  </button>
                                </div>
                              </div>

                              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-zinc-600">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {ms.lastStatusAt
                                    ? `Updated ${formatRelativeTime(ms.lastStatusAt)} (${formatClockTime(ms.lastStatusAt)})`
                                    : "No updates submitted"}
                                </span>
                                <span className="inline-flex items-center gap-1 font-mono">
                                  <MapPin className="w-3 h-3" />
                                  {ms.latitude != null && ms.longitude != null
                                    ? `${Number(ms.latitude).toFixed(5)}, ${Number(ms.longitude).toFixed(5)}${
                                        ms.accuracy != null
                                          ? ` (±${Math.round(Number(ms.accuracy))}m)`
                                          : ""
                                      }`
                                    : "No GPS"}
                                </span>
                                {ms.acknowledgedAt && (
                                  <span className="text-green-800 font-bold">
                                    Acknowledged by {ms.acknowledgedByName || "Admin"} at{" "}
                                    {formatClockTime(ms.acknowledgedAt)}
                                  </span>
                                )}
                              </div>

                              {needsAck && (
                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                  <Link
                                    href={`/live-map?userId=${encodeURIComponent(ms.userId)}`}
                                    className="px-2.5 py-1 rounded bg-white border border-[#111111] text-[11px] font-bold"
                                  >
                                    View on Live Map
                                  </Link>
                                  <button
                                    type="button"
                                    onClick={() => handleAcknowledge(ms.lastCheckInId)}
                                    className="px-2.5 py-1 rounded bg-amber-300 border border-[#111111] text-[11px] font-black cursor-pointer"
                                  >
                                    Acknowledge Request
                                  </button>
                                </div>
                              )}

                              {isHistoryOpen && (
                                <div className="mt-2 pt-2 border-t border-zinc-300 space-y-1">
                                  {userHistory.length === 0 ? (
                                    <div className="text-[11px] text-zinc-500">
                                      No status history recorded yet.
                                    </div>
                                  ) : (
                                    userHistory.map((h) => {
                                      const hMeta = STATUS_META[h.type];
                                      return (
                                        <div
                                          key={h.checkInId}
                                          className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                                        >
                                          <div className="flex items-center gap-2">
                                            <span className="font-mono text-zinc-600">
                                              {formatClockTime(h.createdAt)}
                                            </span>
                                            <span className="font-black">
                                              {hMeta?.label || h.type}
                                            </span>
                                            {h.latitude != null && h.longitude != null && (
                                              <span className="text-zinc-500 font-mono">
                                                ({Number(h.latitude).toFixed(4)},{" "}
                                                {Number(h.longitude).toFixed(4)})
                                              </span>
                                            )}
                                          </div>
                                          {h.acknowledgedAt && (
                                            <span className="text-green-800 font-semibold">
                                              Ack by {h.acknowledgedByName || "Admin"} (
                                              {formatClockTime(h.acknowledgedAt)})
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Teams */}
                  <div className="pt-2 border-t border-zinc-200">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-extrabold">
                        Teams ({op.teams?.length || 0})
                      </span>
                      <button
                        onClick={() =>
                          setTeamOpId(teamOpId === op.operationId ? "" : op.operationId)
                        }
                        className="text-xs font-bold text-[#1D5CE5] hover:underline cursor-pointer"
                      >
                        + Add Team
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(op.teams || []).map((t: any) => (
                        <span
                          key={t.teamId}
                          className="px-2.5 py-1 rounded-lg bg-[#F8F7F4] border border-[#111111] text-xs font-bold"
                        >
                          {t.name} ({t.memberIds?.length || 0})
                        </span>
                      ))}
                    </div>

                    {teamOpId === op.operationId && (
                      <form
                        onSubmit={handleCreateTeam}
                        className="mt-2.5 p-3 rounded-lg bg-[#F8F7F4] border border-[#111111] space-y-2"
                      >
                        <input
                          type="text"
                          value={teamName}
                          onChange={(e) => setTeamName(e.target.value)}
                          placeholder="Team name (e.g., Alpha Search Team)"
                          className="nexora-input w-full px-2.5 py-1.5 text-xs"
                          required
                        />
                        <div className="flex flex-wrap gap-2">
                          {users.map((u) => {
                            const uid = u._id || u.id;
                            return (
                              <label
                                key={uid}
                                className="flex items-center gap-1 text-xs cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={teamMembers.includes(uid)}
                                  onChange={() =>
                                    setTeamMembers((prev) =>
                                      prev.includes(uid)
                                        ? prev.filter((x) => x !== uid)
                                        : [...prev, uid]
                                    )
                                  }
                                />
                                <span>{u.name}</span>
                              </label>
                            );
                          })}
                        </div>
                        <button type="submit" className="nexora-btn-primary px-3 py-1 text-xs">
                          Save Team
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {deleteTargetOp && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="nexora-card w-full max-w-md p-5 space-y-3 bg-white">
            <h3 className="text-base font-black text-[#111111]">
              Are you sure you want to delete this operation?
            </h3>
            <p className="text-xs text-zinc-700">
              Operation: <span className="font-black">{deleteTargetOp.name}</span>
            </p>
            <p className="text-xs text-zinc-600">
              This will archive the operation and remove it from active lists across the Admin Website and connected mobile devices. Independent SOS emergency records, status history, and audit logs will be preserved.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingOp}
                onClick={() => setDeleteTargetOp(null)}
                className="nexora-btn-secondary px-4 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingOp}
                onClick={handleConfirmDeleteOperation}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white border-2 border-[#111111] font-black text-xs cursor-pointer disabled:opacity-60"
              >
                {deletingOp ? "Deleting..." : "Delete Operation"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
