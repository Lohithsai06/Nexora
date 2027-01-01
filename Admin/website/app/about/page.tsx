"use client";

import React from "react";
import { AdminShell } from "@/components/AdminShell";
import { NexoraLogo } from "@/components/NexoraLogo";
import { ShieldCheck, Wifi, Database, Smartphone } from "lucide-react";

export default function AboutPage() {
  return (
    <AdminShell
      title="About NEXORA"
      description="Platform architecture and offline communication capabilities."
    >
      <div className="nexora-card p-6 space-y-6">
        <NexoraLogo size="lg" />
        <p className="text-sm text-zinc-700 max-w-2xl leading-relaxed">
          NEXORA enables teams, classrooms, and local communities to message, share files, manage groups, and initiate voice/video calls over a shared Wi-Fi or LAN network without any internet connection or cloud dependency.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="nexora-card-sm p-4 bg-[#F8F7F4] flex items-start gap-3">
            <Wifi className="w-5 h-5 text-[#1D5CE5] shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-sm">Single Central LAN Server</div>
              <p className="text-xs text-zinc-600 mt-0.5">
                Node.js + Express + Socket.IO bound to 0.0.0.0:5000 with UDP Radar discovery.
              </p>
            </div>
          </div>
          <div className="nexora-card-sm p-4 bg-[#F8F7F4] flex items-start gap-3">
            <Database className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-sm">Local MongoDB Persistence</div>
              <p className="text-xs text-zinc-600 mt-0.5">
                All users, devices, messages, groups, calls, and logs stored in mongodb://127.0.0.1:27017/nexora.
              </p>
            </div>
          </div>
          <div className="nexora-card-sm p-4 bg-[#F8F7F4] flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-purple-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-sm">Authenticated Real-Time</div>
              <p className="text-xs text-zinc-600 mt-0.5">
                JWT-authenticated REST APIs and Socket.IO connections with single-use expiring pairing codes.
              </p>
            </div>
          </div>
          <div className="nexora-card-sm p-4 bg-[#F8F7F4] flex items-start gap-3">
            <Smartphone className="w-5 h-5 text-yellow-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-sm">Future Flutter Mobile Ready</div>
              <p className="text-xs text-zinc-600 mt-0.5">
                Chunked file uploads, QR pairing payload, UDP Radar protocol, and WebRTC signalling ready.
              </p>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
