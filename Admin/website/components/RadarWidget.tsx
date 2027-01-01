"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Radar, Smartphone, Laptop, RefreshCw, Link2, CheckCircle2, WifiOff } from "lucide-react";
import { useSocket } from "@/hooks/useSocket";
import { radarApi } from "@/services/api";
import { formatRelativeTime } from "@/lib/config";

export interface RadarDevice {
  deviceId: string;
  name: string;
  platform: string;
  ipAddress: string;
  discoveryStatus: "discovered" | "connected" | "disconnected";
  isPaired: boolean;
  ownerName?: string;
  lastDetectedAt: string;
}

const EMPTY_DEVICES: RadarDevice[] = [];

function getDevicesSignature(list: RadarDevice[]): string {
  return list
    .map((d) => `${d.deviceId}:${d.lastDetectedAt}:${d.discoveryStatus}:${d.isPaired}`)
    .join("|");
}

export function RadarWidget({ initialDevices = EMPTY_DEVICES }: { initialDevices?: RadarDevice[] }) {
  const { socket } = useSocket();
  const [devices, setDevices] = useState<RadarDevice[]>(initialDevices);
  const [scanning, setScanning] = useState(false);
  const lastInitialSigRef = React.useRef<string>(getDevicesSignature(initialDevices));

  useEffect(() => {
    const nextSig = getDevicesSignature(initialDevices);
    if (nextSig !== lastInitialSigRef.current) {
      lastInitialSigRef.current = nextSig;
      setDevices(initialDevices);
    }
  }, [initialDevices]);

  useEffect(() => {
    radarApi
      .getDevices()
      .then((res) => setDevices(res.devices || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onDevices = (list: RadarDevice[]) => setDevices(list || []);
    const onScanning = () => {
      setScanning(true);
      setTimeout(() => setScanning(false), 2000);
    };
    socket.on("radar:devices", onDevices);
    socket.on("radar:scanning", onScanning);
    return () => {
      socket.off("radar:devices", onDevices);
      socket.off("radar:scanning", onScanning);
    };
  }, [socket]);

  const handleScan = async () => {
    setScanning(true);
    try {
      const res = await radarApi.scan();
      if (res.devices) setDevices(res.devices);
    } catch {
      // ignore
    } finally {
      setTimeout(() => setScanning(false), 1500);
    }
  };

  return (
    <div className="nexora-card p-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-100 border-2 border-[#111111] flex items-center justify-center text-[#1D5CE5]">
            <Radar className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-extrabold">NEXORA Radar — Nearby Devices</h2>
              <span className="px-2 py-0.5 text-xs font-bold rounded-full border border-[#111111] bg-[#F8F7F4]">
                {devices.length} nearby
              </span>
            </div>
            <p className="text-xs text-zinc-600">
              Automatic local-network discovery for NEXORA apps on the same Wi-Fi/LAN
            </p>
          </div>
        </div>

        <button
          onClick={handleScan}
          disabled={scanning}
          className="nexora-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${scanning ? "animate-spin text-[#1D5CE5]" : ""}`} />
          <span>{scanning ? "Scanning LAN..." : "Scan Nearby"}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
        {/* Animated Radar Visualization */}
        <div className="flex flex-col items-center justify-center py-4 bg-[#F8F7F4] rounded-xl border-2 border-[#111111]">
          <div className="relative w-36 h-36 flex items-center justify-center">
            <div className="absolute inset-0 rounded-full border-2 border-dashed border-blue-400/70" />
            <div className="absolute inset-4 rounded-full border-2 border-blue-400/60" />
            <div className="absolute inset-8 rounded-full border-2 border-blue-500/70" />
            <div className="absolute inset-2 rounded-full bg-blue-400/15 animate-radar-ping" />
            <div
              className="absolute inset-0 rounded-full animate-radar-sweep"
              style={{
                background:
                  "conic-gradient(from 0deg, rgba(29,92,229,0.28) 0deg, rgba(29,92,229,0) 75deg)",
              }}
            />
            <div className="relative z-10 w-10 h-10 rounded-full bg-[#1D5CE5] border-2 border-[#111111] shadow-[2px_2px_0px_#111111] flex items-center justify-center text-white font-black text-sm">
              N
            </div>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-xs font-bold text-[#111111]">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            <span>{scanning ? "Scanning Wi-Fi / LAN..." : "Radar Active (UDP 41234)"}</span>
          </div>
        </div>

        {/* Discovered Devices List */}
        <div className="lg:col-span-2">
          {devices.length === 0 ? (
            <div className="p-6 rounded-xl border-2 border-dashed border-zinc-300 text-center bg-[#F8F7F4]/60">
              <p className="text-sm font-bold text-zinc-700">No nearby NEXORA devices detected yet</p>
              <p className="text-xs text-zinc-500 mt-1">
                Open the NEXORA mobile app on any phone connected to this Wi-Fi network to appear here automatically.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-60 overflow-y-auto pr-1">
              {devices.map((dev) => {
                const isMobile = dev.platform.toLowerCase().includes("android") || dev.platform.toLowerCase().includes("ios");
                return (
                  <div
                    key={dev.deviceId}
                    className="nexora-card-sm p-3 flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-blue-50 border border-[#111111] flex items-center justify-center shrink-0">
                          {isMobile ? (
                            <Smartphone className="w-4 h-4 text-[#1D5CE5]" />
                          ) : (
                            <Laptop className="w-4 h-4 text-[#1D5CE5]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-sm truncate">{dev.name}</div>
                          <div className="text-[11px] text-zinc-600 font-mono">{dev.ipAddress}</div>
                        </div>
                      </div>

                      {dev.discoveryStatus === "connected" ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-800 border border-[#111111] flex items-center gap-1 shrink-0">
                          <CheckCircle2 className="w-3 h-3" /> Paired
                        </span>
                      ) : dev.discoveryStatus === "disconnected" ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100 text-zinc-600 border border-[#111111] flex items-center gap-1 shrink-0">
                          <WifiOff className="w-3 h-3" /> Offline
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-100 text-yellow-900 border border-[#111111] shrink-0">
                          Nearby
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-1 border-t border-zinc-200">
                      <span>
                        {dev.platform} • {formatRelativeTime(dev.lastDetectedAt)}
                      </span>
                      {!dev.isPaired ? (
                        <Link
                          href="/pair"
                          className="font-bold text-[#1D5CE5] hover:underline flex items-center gap-1"
                        >
                          <Link2 className="w-3 h-3" /> Pair
                        </Link>
                      ) : (
                        <Link href="/devices" className="font-bold text-zinc-700 hover:underline">
                          Manage
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
