"use client";

import React, { useEffect, useState, useCallback } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Check, RefreshCw, Clock, CheckCircle, XCircle, Smartphone } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { pairingApi } from "@/services/api";
import { useSocket } from "@/hooks/useSocket";
import { formatRelativeTime } from "@/lib/config";

export default function PairDevicePage() {
  const { socket } = useSocket();
  const [session, setSession] = useState<any>(null);
  const [pending, setPending] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [copied, setCopied] = useState(false);
  const [remainingSec, setRemainingSec] = useState(0);
  const [generating, setGenerating] = useState(false);

  const loadPairingData = useCallback(async () => {
    try {
      const [curr, reqs] = await Promise.all([pairingApi.getCurrent(), pairingApi.getRequests()]);
      setSession(curr.session || null);
      setPending(reqs.pending || []);
      setHistory(reqs.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadPairingData();
  }, [loadPairingData]);

  useEffect(() => {
    if (!session?.expiresAt) return;
    const updateTimer = () => {
      const diff = Math.max(0, Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000));
      setRemainingSec(diff);
    };
    updateTimer();
    const timer = setInterval(updateTimer, 1000);
    return () => clearInterval(timer);
  }, [session?.expiresAt]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => loadPairingData();
    socket.on("pairing:request", refresh);
    socket.on("device:paired", refresh);
    return () => {
      socket.off("pairing:request", refresh);
      socket.off("device:paired", refresh);
    };
  }, [socket, loadPairingData]);

  const handleGenerateNew = async () => {
    setGenerating(true);
    try {
      const res = await pairingApi.generate();
      setSession(res.session);
    } catch {
      // ignore
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = () => {
    if (!session?.code) return;
    navigator.clipboard.writeText(session.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleApprove = async (id: string) => {
    await pairingApi.approve(id);
    loadPairingData();
  };

  const handleReject = async (id: string) => {
    await pairingApi.reject(id);
    loadPairingData();
  };

  const mins = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const secs = String(remainingSec % 60).padStart(2, "0");

  return (
    <AdminShell
      title="Pair New Device"
      description="Connect a new device to the NEXORA local network using QR or a one-time pairing code."
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Main QR & Code Card */}
        <div className="lg:col-span-2 nexora-card p-6 flex flex-col md:flex-row items-center gap-8">
          <div className="p-4 bg-white border-2 border-[#111111] rounded-xl shadow-[3px_3px_0px_#111111] shrink-0">
            {session?.qrPayload ? (
              <QRCodeSVG value={session.qrPayload} size={200} level="M" includeMargin={false} />
            ) : (
              <div className="w-[200px] h-[200px] flex items-center justify-center text-xs text-zinc-500">
                Generating QR...
              </div>
            )}
          </div>

          <div className="flex-1 w-full space-y-4">
            <div>
              <div className="text-xs font-bold text-zinc-500 uppercase">Or enter pairing code</div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="nexora-input px-4 py-2.5 font-mono text-2xl font-black tracking-wider bg-[#F8F7F4] flex-1 text-center">
                  {session?.code || "NEX-----"}
                </div>
                <button
                  onClick={handleCopy}
                  className="nexora-btn-secondary p-3"
                  title="Copy pairing code"
                >
                  {copied ? <Check className="w-5 h-5 text-green-600" /> : <Copy className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5 text-zinc-600">
                <Clock className="w-4 h-4 text-[#1D5CE5]" />
                <span>
                  {remainingSec > 0 ? `Expires in ${mins}:${secs}` : "Code expired"}
                </span>
              </span>
              <span className="font-mono text-zinc-500">{session?.serverUrl || ""}</span>
            </div>

            <button
              onClick={handleGenerateNew}
              disabled={generating}
              className="nexora-btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${generating ? "animate-spin" : ""}`} />
              <span>Generate New Code</span>
            </button>
          </div>
        </div>

        {/* How to Pair Instructions */}
        <div className="nexora-card p-6 bg-white">
          <h2 className="text-lg font-extrabold mb-4">How to Pair?</h2>
          <ol className="space-y-4 text-sm">
            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#1D5CE5] text-white border border-[#111111] flex items-center justify-center text-xs font-black shrink-0">
                1
              </span>
              <span className="font-medium">
                Connect your mobile phone to the same Wi-Fi network and open the <strong>NEXORA</strong> app.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#1D5CE5] text-white border border-[#111111] flex items-center justify-center text-xs font-black shrink-0">
                2
              </span>
              <span className="font-medium">
                Tap on <strong>&ldquo;Pair Device&rdquo;</strong> or select this server from <strong>NEXORA Radar</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#1D5CE5] text-white border border-[#111111] flex items-center justify-center text-xs font-black shrink-0">
                3
              </span>
              <span className="font-medium">
                Scan the QR code or enter the single-use pairing code above.
              </span>
            </li>
          </ol>
        </div>
      </div>

      {/* Pending Requests & History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="nexora-card p-5">
          <h2 className="text-lg font-extrabold mb-3">Pending Approval Requests ({pending.length})</h2>
          {pending.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">
              No pending pairing requests right now.
            </p>
          ) : (
            <div className="space-y-3">
              {pending.map((req) => (
                <div key={req._id} className="nexora-card-sm p-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Smartphone className="w-5 h-5 text-[#1D5CE5]" />
                    <div>
                      <div className="font-bold text-sm">{req.requestedDevice?.name}</div>
                      <div className="text-xs text-zinc-500">
                        {req.requestedDevice?.platform} • {req.requestedDevice?.ipAddress}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleApprove(req._id)}
                      className="px-2.5 py-1 rounded border border-[#111111] bg-green-100 text-green-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      onClick={() => handleReject(req._id)}
                      className="px-2.5 py-1 rounded border border-[#111111] bg-red-100 text-red-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="nexora-card p-5">
          <h2 className="text-lg font-extrabold mb-3">Recent Pairing History</h2>
          {history.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">No pairing history yet.</p>
          ) : (
            <div className="divide-y divide-zinc-200 max-h-64 overflow-y-auto">
              {history.map((item) => (
                <div key={item._id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono font-bold mr-2">{item.code}</span>
                    <span className="text-zinc-700">
                      {item.pairedDeviceId?.name || item.requestedDevice?.name || "Unused session"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded border border-[#111111] bg-[#F8F7F4] font-bold uppercase text-[10px]">
                      {item.status}
                    </span>
                    <span className="text-zinc-500">{formatRelativeTime(item.updatedAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
