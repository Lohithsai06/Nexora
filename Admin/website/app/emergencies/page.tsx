"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Siren, CheckCircle2, UserCheck, MapPin, RefreshCw } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { emergenciesApi } from "@/services/api";
import { useSocket } from "@/hooks/useSocket";
import { formatRelativeTime } from "@/lib/config";

export default function EmergenciesPage() {
  const { socket } = useSocket();
  const [emergencies, setEmergencies] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<any>(null);
  const [noteInput, setNoteInput] = useState("");
  const [responderInput, setResponderInput] = useState("");

  const loadEmergencies = useCallback(async () => {
    try {
      const res = await emergenciesApi.list(statusFilter);
      const list = res.emergencies || [];
      setEmergencies(list);
      if (selected) {
        const updated = list.find((e: any) => e.emergencyId === selected.emergencyId);
        if (updated) setSelected(updated);
      }
    } catch {
      // ignore
    }
  }, [statusFilter, selected]);

  useEffect(() => {
    loadEmergencies();
  }, [loadEmergencies]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => loadEmergencies();
    socket.on("emergency:created", refresh);
    socket.on("emergency:updated", refresh);
    socket.on("emergency:cancelled", refresh);
    return () => {
      socket.off("emergency:created", refresh);
      socket.off("emergency:updated", refresh);
      socket.off("emergency:cancelled", refresh);
    };
  }, [socket, loadEmergencies]);

  const handleAction = async (emergencyId: string, action: string) => {
    await emergenciesApi.action(emergencyId, {
      action,
      note: noteInput.trim(),
      responderName: responderInput.trim() || undefined,
    });
    setNoteInput("");
    setResponderInput("");
    await loadEmergencies();
  };

  return (
    <AdminShell
      fullViewport
      title="Emergency Management"
      description="Live SOS emergency alerts, responder assignment, and audited resolution."
      actions={
        <button onClick={loadEmergencies} className="nexora-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      }
    >
      <div className="flex flex-wrap gap-1.5 mb-3 shrink-0">
        {["all", "delivered", "acknowledged", "response_assigned", "resolved", "cancelled"].map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border border-[#111111] capitalize cursor-pointer ${
              statusFilter === st ? "bg-[#1D5CE5] text-white" : "bg-white"
            }`}
          >
            {st.replace(/_/g, " ")}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:flex-1 lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]">
        <div className="lg:col-span-6 min-w-0 space-y-3 lg:overflow-y-auto lg:pr-1">
          {emergencies.length === 0 ? (
            <div className="nexora-card p-8 text-center text-xs text-zinc-500">
              No SOS emergencies recorded for this filter.
            </div>
          ) : (
            emergencies.map((e) => {
              const isUrgent = ["delivered", "acknowledged", "response_assigned"].includes(e.status);
              return (
                <button
                  key={e.emergencyId}
                  onClick={() => setSelected(e)}
                  className={`w-full text-left nexora-card p-4 cursor-pointer transition-colors ${
                    selected?.emergencyId === e.emergencyId
                      ? "ring-2 ring-[#1D5CE5]"
                      : isUrgent
                      ? "bg-red-50/70"
                      : "bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-black text-sm flex items-center gap-2">
                      <Siren className={`w-4 h-4 ${isUrgent ? "text-red-600" : "text-zinc-500"}`} />
                      <span>{e.userName}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border border-[#111111] ${
                        isUrgent ? "bg-red-600 text-white" : "bg-zinc-200 text-zinc-700"
                      }`}
                    >
                      {e.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-600 mt-1">
                    {e.operationName || "No operation"} {e.teamName ? `• ${e.teamName}` : ""}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1">
                    Triggered {formatRelativeTime(e.createdAt)} • Delivered {formatRelativeTime(e.deliveredAt)}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-6 min-w-0 nexora-card p-5 flex flex-col lg:overflow-y-auto">
          {!selected ? (
            <div className="text-center py-12 text-xs text-zinc-500">
              Select an emergency alert to inspect details and manage response.
            </div>
          ) : (
            <div className="space-y-4 text-xs min-w-0">
              <div className="flex items-start justify-between gap-3 border-b border-zinc-200 pb-3">
                <div className="min-w-0 flex-1">
                  <div className="font-black text-lg text-red-700 truncate">{selected.userName}</div>
                  <div className="font-mono text-[11px] text-zinc-500 break-all">
                    {selected.emergencyId} • User {selected.userId}
                  </div>
                </div>
                <Link href="/live-map" className="nexora-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1 shrink-0">
                  <MapPin className="w-3.5 h-3.5" /> Open Live Map
                </Link>
              </div>

              <div className="nexora-card-sm p-3 bg-[#F8F7F4] space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Coordinates</span>
                  <span className="font-mono font-bold">
                    {selected.latitude != null
                      ? `${selected.latitude.toFixed(5)}, ${selected.longitude.toFixed(5)} (±${Math.round(selected.accuracy || 0)}m)`
                      : "Unavailable"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Battery</span>
                  <span className="font-bold">{selected.batteryLevel != null ? `${selected.batteryLevel}%` : "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Acknowledged By</span>
                  <span className="font-bold">{selected.acknowledgedByName || "Pending"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Assigned Responder</span>
                  <span className="font-bold">{selected.assignedResponderName || "Unassigned"}</span>
                </div>
              </div>

              {/* Response Actions */}
              {["delivered", "acknowledged", "response_assigned"].includes(selected.status) && (
                <div className="space-y-2.5 border-t border-zinc-200 pt-3">
                  <input
                    type="text"
                    value={responderInput}
                    onChange={(e) => setResponderInput(e.target.value)}
                    placeholder="Responder name/team (optional for Assign)..."
                    className="nexora-input w-full px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Response note (optional)..."
                    className="nexora-input w-full px-3 py-1.5 text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => handleAction(selected.emergencyId, "acknowledge")}
                      className="nexora-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1"
                    >
                      <UserCheck className="w-3.5 h-3.5" /> Acknowledge
                    </button>
                    <button
                      onClick={() => handleAction(selected.emergencyId, "assign")}
                      className="nexora-btn-secondary px-3 py-1.5 text-xs"
                    >
                      Assign Responder
                    </button>
                    <button
                      onClick={() => handleAction(selected.emergencyId, "resolve")}
                      className="nexora-btn-primary bg-green-700 px-3 py-1.5 text-xs flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Mark Resolved
                    </button>
                  </div>
                </div>
              )}

              {/* Audit Trail */}
              <div className="border-t border-zinc-200 pt-3">
                <div className="font-extrabold mb-2">Audit History</div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {(selected.auditTrail || []).map((a: any, idx: number) => (
                    <div key={idx} className="p-2 rounded bg-[#F8F7F4] border border-zinc-300">
                      <div className="font-bold">
                        {a.action} • {a.actorName}
                      </div>
                      {a.note && <div className="text-zinc-600">{a.note}</div>}
                      <div className="text-[10px] text-zinc-400">{formatRelativeTime(a.timestamp)}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
