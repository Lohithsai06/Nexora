"use client";

import React, { useEffect, useState } from "react";
import { Save, CheckCircle2 } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { settingsApi } from "@/services/api";
import { useAuth } from "@/hooks/useAuth";
import { formatBytes, formatUptime } from "@/lib/config";

type TabId = "general" | "server" | "network" | "security" | "storage" | "about";

export default function SettingsPage() {
  const { admin, updateAdminName } = useAuth();
  const [tab, setTab] = useState<TabId>("general");
  const [settings, setSettings] = useState<any>(null);
  const [runtime, setRuntime] = useState<any>(null);
  const [adminNameInput, setAdminNameInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    if (admin?.name) setAdminNameInput(admin.name);
  }, [admin?.name]);

  useEffect(() => {
    settingsApi
      .get()
      .then((res) => {
        setSettings(res.settings);
        setRuntime(res.runtime);
      })
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setSavedMsg("");
    try {
      const res = await settingsApi.update(settings);
      setSettings(res.settings);
      if (adminNameInput.trim() && adminNameInput.trim() !== admin?.name) {
        await updateAdminName(adminNameInput.trim());
      }
      setSavedMsg("Settings & Admin Name saved to MongoDB");
      setTimeout(() => setSavedMsg(""), 3000);
    } finally {
      setSaving(false);
    }
  };

  const Toggle = ({
    label,
    desc,
    field,
  }: {
    label: string;
    desc: string;
    field: string;
  }) => (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-zinc-200 last:border-b-0">
      <div>
        <div className="font-bold text-sm">{label}</div>
        <div className="text-xs text-zinc-600">{desc}</div>
      </div>
      <input
        type="checkbox"
        checked={Boolean(settings?.[field])}
        onChange={(e) => setSettings({ ...settings, [field]: e.target.checked })}
        className="w-5 h-5 accent-[#1D5CE5] cursor-pointer"
      />
    </div>
  );

  return (
    <AdminShell
      title="Settings"
      description="Configure the application, central server, local network, and storage."
      actions={
        <div className="flex items-center gap-2">
          {savedMsg && (
            <span className="text-xs font-bold text-green-700 flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" /> {savedMsg}
            </span>
          )}
          <button
            onClick={handleSave}
            disabled={saving || !settings}
            className="nexora-btn-primary px-4 py-2 text-xs flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? "Saving..." : "Save Changes"}</span>
          </button>
        </div>
      }
    >
      <div className="nexora-card overflow-hidden grid grid-cols-1 md:grid-cols-4">
        <div className="border-b-2 md:border-b-0 md:border-r-2 border-[#111111] p-3 space-y-1 bg-[#F8F7F4]">
          {(
            [
              ["general", "General"],
              ["server", "Server"],
              ["network", "Network"],
              ["security", "Security"],
              ["storage", "Storage"],
              ["about", "About"],
            ] as [TabId, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`w-full text-left px-3 py-2 rounded-lg text-sm font-bold cursor-pointer ${
                tab === id
                  ? "bg-[#1D5CE5] text-white border-2 border-[#111111]"
                  : "hover:bg-white text-[#111111]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="md:col-span-3 p-6 bg-white">
          {!settings ? (
            <p className="text-sm text-zinc-500">Loading settings...</p>
          ) : (
            <>
              {tab === "general" && (
                <div>
                  <h2 className="text-lg font-black mb-3">Administrator Profile &amp; General Settings</h2>
                  <div className="mb-4 p-3.5 rounded-xl border-2 border-[#111111] bg-[#F8F7F4]">
                    <label className="block text-xs font-bold mb-1">Admin Display Name</label>
                    <input
                      type="text"
                      value={adminNameInput}
                      onChange={(e) => setAdminNameInput(e.target.value)}
                      placeholder="Enter administrator display name"
                      className="nexora-input w-full max-w-sm px-3 py-2 text-sm font-semibold"
                    />
                    <p className="text-[11px] text-zinc-500 mt-1">
                      Saved in MongoDB and shown in the sidebar and official admin messages.
                    </p>
                  </div>
                  <Toggle
                    label="Allow new device registration"
                    desc="Let users join using QR or one-time pairing codes"
                    field="allowNewDeviceRegistration"
                  />
                  <Toggle
                    label="File sharing"
                    desc="Enable local file transfer between users and admin"
                    field="enableFileSharing"
                  />
                  <Toggle
                    label="Enable voice & video calls"
                    desc="Allow WebRTC call signalling across the local network"
                    field="enableVoiceVideoCalls"
                  />
                  <Toggle
                    label="Save chat history"
                    desc="Persist messages in local MongoDB database"
                    field="saveChatHistory"
                  />
                  <Toggle
                    label="NEXORA Radar discovery"
                    desc="Broadcast server presence and detect nearby NEXORA apps on Wi-Fi"
                    field="radarDiscoveryEnabled"
                  />
                </div>
              )}

              {tab === "server" && (
                <div className="space-y-3 text-sm">
                  <h2 className="text-lg font-black mb-3">Central Server Runtime</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="nexora-card-sm p-3 bg-[#F8F7F4]">
                      <div className="text-xs text-zinc-500 font-bold">Bind Host &amp; Port</div>
                      <div className="font-mono font-bold mt-1">
                        {runtime?.host}:{runtime?.port}
                      </div>
                    </div>
                    <div className="nexora-card-sm p-3 bg-[#F8F7F4]">
                      <div className="text-xs text-zinc-500 font-bold">Uptime</div>
                      <div className="font-bold mt-1">{formatUptime(runtime?.uptimeSeconds || 0)}</div>
                    </div>
                    <div className="nexora-card-sm p-3 bg-[#F8F7F4]">
                      <div className="text-xs text-zinc-500 font-bold">Node.js Version</div>
                      <div className="font-mono font-bold mt-1">{runtime?.nodeVersion}</div>
                    </div>
                    <div className="nexora-card-sm p-3 bg-[#F8F7F4]">
                      <div className="text-xs text-zinc-500 font-bold">MongoDB</div>
                      <div className="font-bold mt-1 capitalize">
                        {runtime?.database?.status} ({runtime?.database?.name})
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === "network" && (
                <div className="space-y-4">
                  <h2 className="text-lg font-black">LAN Network Configuration</h2>
                  <div className="nexora-card-sm p-4 bg-[#F8F7F4]">
                    <div className="text-xs font-bold text-zinc-500">Primary LAN URL (for Mobile Clients)</div>
                    <div className="font-mono text-base font-black text-[#1D5CE5] mt-1">
                      http://{runtime?.lanIp}:{runtime?.port}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-bold mb-2">Detected Network Interfaces</div>
                    <div className="space-y-2">
                      {(runtime?.interfaces || []).map((iface: any) => (
                        <div key={`${iface.name}-${iface.address}`} className="p-2.5 rounded border border-[#111111] text-xs flex justify-between">
                          <span className="font-bold">{iface.name}</span>
                          <span className="font-mono">{iface.address} (broadcast {iface.broadcast})</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {tab === "security" && (
                <div className="space-y-4">
                  <h2 className="text-lg font-black">Security &amp; Pairing</h2>
                  <Toggle
                    label="Require admin approval for pairing"
                    desc="Hold incoming QR/code pairing requests in Pending Approval until approved"
                    field="requirePairingApproval"
                  />
                  <div>
                    <label className="block text-xs font-bold mb-1">Pairing Code Expiration (minutes)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={settings.pairingExpirationMinutes || 5}
                      onChange={(e) =>
                        setSettings({ ...settings, pairingExpirationMinutes: Number(e.target.value) })
                      }
                      className="nexora-input px-3 py-2 text-sm w-32"
                    />
                  </div>
                </div>
              )}

              {tab === "storage" && (
                <div className="space-y-4">
                  <h2 className="text-lg font-black">Local File Storage</h2>
                  <div className="nexora-card-sm p-4 bg-[#F8F7F4] text-xs space-y-1">
                    <div className="font-bold">Upload Directory:</div>
                    <div className="font-mono text-zinc-700 break-all">{runtime?.uploadDir}</div>
                    <div className="pt-2 font-bold">
                      Current Usage: {formatBytes(runtime?.uploadDirBytes || 0)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Max File Size Limit (MB)</label>
                    <input
                      type="number"
                      min={1}
                      max={1024}
                      value={settings.maxFileSizeMb || 100}
                      onChange={(e) => setSettings({ ...settings, maxFileSizeMb: Number(e.target.value) })}
                      className="nexora-input px-3 py-2 text-sm w-32"
                    />
                  </div>
                </div>
              )}

              {tab === "about" && (
                <div className="space-y-2 text-sm">
                  <h2 className="text-lg font-black">About NEXORA</h2>
                  <p className="text-zinc-700">
                    NEXORA is an offline-first, local-network communication platform built with Next.js, Node.js, Express, Socket.IO, WebRTC signalling, and MongoDB Community Server.
                  </p>
                  <p className="text-xs font-mono text-zinc-500 pt-2">Version 2.0.0 • Local LAN Mode</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
