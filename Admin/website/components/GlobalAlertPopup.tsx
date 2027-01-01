"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Siren,
  AlertTriangle,
  MapPin,
  Clock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Wifi,
} from "lucide-react";
import { useNotifications } from "@/hooks/useNotifications";
import { formatRelativeTime } from "@/lib/config";

export function GlobalAlertPopup() {
  const router = useRouter();
  const { activeAlerts, popupMinimized, setPopupMinimized, acknowledgeAlert } = useNotifications();
  const [index, setIndex] = useState(0);
  const [ackingKey, setAckingKey] = useState<string | null>(null);

  if (!activeAlerts || activeAlerts.length === 0) return null;

  const safeIndex = Math.min(index, activeAlerts.length - 1);
  const current = activeAlerts[safeIndex];
  const isSos = current.kind === "sos";

  if (popupMinimized) {
    return (
      <button
        type="button"
        onClick={() => setPopupMinimized(false)}
        className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-red-600 text-white border-2 border-[#111111] shadow-[4px_4px_0px_#111111] font-black text-xs flex items-center gap-2 cursor-pointer animate-pulse"
      >
        <Siren className="w-4 h-4" />
        <span>
          {activeAlerts.length} Unacknowledged {activeAlerts.length === 1 ? "Alert" : "Alerts"} — Open
        </span>
      </button>
    );
  }

  const exactTime = (() => {
    const d = new Date(current.timestamp);
    return Number.isNaN(d.getTime())
      ? "Just now"
      : d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  })();

  const handleAck = async () => {
    if (ackingKey) return;
    setAckingKey(current.alertKey);
    try {
      await acknowledgeAlert(current);
      setIndex(0);
    } finally {
      setAckingKey(null);
    }
  };

  const handleViewLocation = () => {
    setPopupMinimized(true);
    router.push(
      current.userId
        ? `/live-map?userId=${encodeURIComponent(current.userId)}`
        : "/live-map"
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border-4 border-[#111111] bg-white shadow-[8px_8px_0px_#111111] overflow-hidden">
        {/* Header */}
        <div className="bg-red-600 text-white px-5 py-4 border-b-4 border-[#111111] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border-2 border-white/40 flex items-center justify-center shrink-0">
              {isSos ? (
                <Siren className="w-6 h-6 animate-pulse" />
              ) : (
                <AlertTriangle className="w-6 h-6 animate-pulse" />
              )}
            </div>
            <div>
              <div className="text-base font-black tracking-wide uppercase">
                {isSos ? "EMERGENCY ALERT" : "ASSISTANCE REQUESTED"}
              </div>
              <div className="text-[11px] font-bold text-red-100 uppercase">
                {isSos ? "SOS Emergency Trigger" : "Field Operator Status Alert"}
              </div>
            </div>
          </div>

          {activeAlerts.length > 1 && (
            <div className="flex items-center gap-1 bg-black/25 px-2 py-1 rounded-lg text-xs font-black">
              <button
                type="button"
                onClick={() => setIndex((i) => (i - 1 + activeAlerts.length) % activeAlerts.length)}
                className="p-0.5 hover:bg-white/20 rounded cursor-pointer"
                aria-label="Previous alert"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span>
                {safeIndex + 1} / {activeAlerts.length}
              </span>
              <button
                type="button"
                onClick={() => setIndex((i) => (i + 1) % activeAlerts.length)}
                className="p-0.5 hover:bg-white/20 rounded cursor-pointer"
                aria-label="Next alert"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-3 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F8F7F4] p-3.5 rounded-xl border-2 border-[#111111]">
            <div>
              <div className="text-[10px] font-extrabold uppercase text-zinc-500">Operator</div>
              <div className="font-black text-[#111111] text-base">{current.userName}</div>
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase text-zinc-500">Operation</div>
              <div className="font-bold text-[#111111]">
                {current.operationName || "Active Field Operations"}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase text-zinc-500">Location</div>
              <div className="font-mono font-bold text-xs flex items-center gap-1 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-red-600 shrink-0" />
                {current.latitude != null && current.longitude != null
                  ? `${current.latitude.toFixed(5)}, ${current.longitude.toFixed(5)}`
                  : "GPS Unavailable"}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase text-zinc-500">Accuracy & Link</div>
              <div className="font-bold text-xs flex items-center gap-2 mt-0.5">
                <span>
                  {current.accuracy != null ? `±${Math.round(current.accuracy)}m` : "N/A"}
                </span>
                <span className="inline-flex items-center gap-1 text-green-700">
                  <Wifi className="w-3 h-3" /> {current.connectionState}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-600 font-semibold px-1">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-red-600" />
              Received: {formatRelativeTime(current.timestamp)} ({exactTime})
            </span>
            {isSos && (
              <span className="text-[11px] font-bold text-red-700">
                Requires manual resolution after acknowledgement
              </span>
            )}
          </div>

          {/* Actions */}
          <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={handleViewLocation}
              className="nexora-btn-secondary px-4 py-2.5 text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <MapPin className="w-4 h-4 text-[#1D5CE5]" />
              <span>View Location</span>
            </button>
            <button
              type="button"
              disabled={ackingKey === current.alertKey}
              onClick={handleAck}
              className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white border-2 border-[#111111] shadow-[2px_2px_0px_#111111] font-black text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{ackingKey === current.alertKey ? "Acknowledging..." : "Acknowledge"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
