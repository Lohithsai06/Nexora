"use client";

import React, { useEffect, useRef, useState } from "react";
import { Eye, PhoneOff, ShieldCheck, Volume2, VolumeX, Video as VideoIcon, VideoOff } from "lucide-react";
import { useSocket } from "@/hooks/useSocket";
import { formatDuration } from "@/lib/config";

export interface SupervisorCallSession {
  callId: string;
  callerName: string;
  receiverName: string;
  type: "voice" | "video" | "screen";
  status: string;
  startedAt?: string | null;
}

interface ParticipantStream {
  participantId: string;
  participantName: string;
  hasAudio: boolean;
  hasVideo: boolean;
  videoReady: boolean;
  videoMuted: boolean;
  iceState: string;
  connectionState: string;
}

export function AdminSupervisorModal({
  call,
  onClose,
}: {
  call: SupervisorCallSession | null;
  onClose: () => void;
}) {
  const { socket } = useSocket();
  const [participants, setParticipants] = useState<Record<string, ParticipantStream>>({});
  const [seconds, setSeconds] = useState(0);
  const [sessionError, setSessionError] = useState("");
  const [autoplayMuted, setAutoplayMuted] = useState(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const pcsRef = useRef<Record<string, RTCPeerConnection>>({});
  const streamsRef = useRef<Record<string, MediaStream>>({});
  const pendingCandidatesRef = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const remoteSetRef = useRef<Record<string, boolean>>({});
  const videoRefs = useRef<Record<string, HTMLVideoElement | HTMLAudioElement | null>>({});

  const callId = call?.callId || "";
  const callStartedAt = call?.startedAt || null;

  useEffect(() => {
    if (!callId) return;
    const initialElapsed = callStartedAt
      ? Math.max(0, Math.round((Date.now() - new Date(callStartedAt).getTime()) / 1000))
      : 0;
    setSeconds(initialElapsed);
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [callId, callStartedAt]);

  useEffect(() => {
    if (!callId || !socket) return;

    let cleanedUp = false;
    setSessionError("");
    setParticipants({});
    setAutoplayMuted(false);

    const cleanupAllSupervisorMedia = () => {
      if (cleanedUp) return;
      cleanedUp = true;

      Object.values(videoRefs.current).forEach((el) => {
        if (el) {
          try {
            el.pause();
            el.srcObject = null;
          } catch {
            // ignore
          }
        }
      });
      videoRefs.current = {};

      Object.values(streamsRef.current).forEach((stream) => {
        stream.getTracks().forEach((t) => {
          t.onmute = null;
          t.onunmute = null;
          t.onended = null;
          t.stop();
        });
      });
      streamsRef.current = {};

      Object.values(pcsRef.current).forEach((pc) => {
        try {
          pc.ontrack = null;
          pc.onicecandidate = null;
          pc.oniceconnectionstatechange = null;
          pc.onconnectionstatechange = null;
          pc.close();
        } catch {
          // ignore
        }
      });
      pcsRef.current = {};
      pendingCandidatesRef.current = {};
      remoteSetRef.current = {};
    };

    const attachAndPlay = (pid: string, stream: MediaStream) => {
      const el = videoRefs.current[pid];
      if (!el) return;
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      el.muted = autoplayMuted;
      el.play().catch((err: any) => {
        if (err?.name === "NotAllowedError") {
          el.muted = true;
          setAutoplayMuted(true);
          el.play().catch(() => {});
        }
      });
    };

    // Join strictly as receive-only supervisor — NEVER request local camera or microphone
    socket.emit("call:supervisor-join", { callId });

    const onSupervisorOffer = async (data: any) => {
      if (cleanedUp || data?.callId !== callId || !data?.offer) return;
      const pid = String(data.participantId || data.from || "");
      const pname = String(data.participantName || "Participant");
      if (!pid) return;

      if (pcsRef.current[pid]) {
        try {
          pcsRef.current[pid].ontrack = null;
          pcsRef.current[pid].onicecandidate = null;
          pcsRef.current[pid].oniceconnectionstatechange = null;
          pcsRef.current[pid].onconnectionstatechange = null;
          pcsRef.current[pid].close();
        } catch {
          // ignore
        }
      }

      const pc = new RTCPeerConnection({ iceServers: [] });
      pcsRef.current[pid] = pc;
      remoteSetRef.current[pid] = false;
      pendingCandidatesRef.current[pid] = pendingCandidatesRef.current[pid] || [];
      streamsRef.current[pid] = new MediaStream();

      setParticipants((prev) => ({
        ...prev,
        [pid]: {
          participantId: pid,
          participantName: pname,
          hasAudio: false,
          hasVideo: false,
          videoReady: false,
          videoMuted: false,
          iceState: pc.iceConnectionState || "new",
          connectionState: "Negotiating...",
        },
      }));

      pc.onicecandidate = (e) => {
        if (e.candidate && !cleanedUp) {
          socket.emit("call:supervisor-candidate", {
            callId,
            to: pid,
            participantId: pid,
            candidate: e.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (e) => {
        if (cleanedUp) return;
        const prevTracks = streamsRef.current[pid]?.getTracks() || [];
        const incomingTracks = e.streams?.[0]?.getTracks()?.length
          ? e.streams[0].getTracks()
          : [e.track];

        // Create a NEW MediaStream instance so HTMLMediaElement.srcObject always re-binds newly added tracks
        const merged = new MediaStream(prevTracks);
        for (const track of incomingTracks) {
          if (!merged.getTracks().some((t) => t.id === track.id)) {
            merged.addTrack(track);
            if (track.kind === "video") {
              track.onmute = () => {
                if (cleanedUp) return;
                setParticipants((p) =>
                  p[pid] ? { ...p, [pid]: { ...p[pid], videoMuted: true } } : p
                );
              };
              track.onunmute = () => {
                if (cleanedUp) return;
                setParticipants((p) =>
                  p[pid] ? { ...p, [pid]: { ...p[pid], videoMuted: false } } : p
                );
                attachAndPlay(pid, merged);
              };
              track.onended = () => {
                if (cleanedUp) return;
                setParticipants((p) =>
                  p[pid] ? { ...p, [pid]: { ...p[pid], videoReady: false, hasVideo: false } } : p
                );
              };
            }
          }
        }
        streamsRef.current[pid] = merged;

        const hasAudio = merged.getAudioTracks().length > 0;
        const vTracks = merged.getVideoTracks();
        const hasVideo = vTracks.length > 0;
        const vMuted = hasVideo ? vTracks.every((t) => t.muted || !t.enabled) : false;

        setParticipants((prev) => ({
          ...prev,
          [pid]: {
            participantId: pid,
            participantName: pname,
            hasAudio,
            hasVideo,
            videoReady: prev[pid]?.videoReady || false,
            videoMuted: vMuted,
            iceState: pc.iceConnectionState || "checking",
            connectionState: hasVideo ? "Waiting for video frames..." : hasAudio ? "Receiving audio" : "Waiting for media",
          },
        }));

        attachAndPlay(pid, merged);
      };

      const syncConnectionLabels = () => {
        if (cleanedUp) return;
        const st = pc.connectionState;
        const ice = pc.iceConnectionState;
        setParticipants((prev) => {
          const cur = prev[pid];
          if (!cur) return prev;
          let label = cur.connectionState;
          if (st === "failed" || ice === "failed") label = "Connection Failed";
          else if (st === "disconnected" || ice === "disconnected") label = "Reconnecting";
          else if (st === "closed") label = "Supervisor disconnected";
          else if (st === "connected" || ice === "connected" || ice === "completed") {
            if (cur.hasVideo && cur.videoReady && !cur.videoMuted) {
              label = "Connected (Audio + Video)";
            } else if (cur.hasVideo && cur.videoMuted) {
              label = "Camera Off (Audio Active)";
            } else if (cur.hasVideo) {
              label = "Waiting for video frames...";
            } else if (cur.hasAudio) {
              label = "Receiving audio";
            }
          }
          return { ...prev, [pid]: { ...cur, iceState: ice, connectionState: label } };
        });
      };

      pc.oniceconnectionstatechange = syncConnectionLabels;
      pc.onconnectionstatechange = syncConnectionLabels;

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
        remoteSetRef.current[pid] = true;

        for (const c of pendingCandidatesRef.current[pid] || []) {
          await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
        pendingCandidatesRef.current[pid] = [];

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        if (!cleanedUp) {
          socket.emit("call:supervisor-answer", {
            callId,
            to: pid,
            answer: { sdp: answer.sdp, type: answer.type },
          });
        }
      } catch (err: any) {
        setSessionError(err?.message || "Failed to negotiate supervisor media stream");
      }
    };

    const onSupervisorCandidate = async (data: any) => {
      if (cleanedUp || data?.callId !== callId || !data?.candidate) return;
      const pid = String(data.participantId || data.from || "");
      const pc = pcsRef.current[pid];
      if (!pc || !remoteSetRef.current[pid]) {
        pendingCandidatesRef.current[pid] = pendingCandidatesRef.current[pid] || [];
        pendingCandidatesRef.current[pid].push(data.candidate);
        return;
      }
      await pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
    };

    const onCallEnded = (data: any) => {
      if (!data?.callId || data.callId === callId) {
        cleanupAllSupervisorMedia();
        onCloseRef.current();
      }
    };

    const onCallUpdate = (updated: any) => {
      if (
        updated?.callId === callId &&
        !["ringing", "connecting", "active"].includes(updated.status)
      ) {
        cleanupAllSupervisorMedia();
        onCloseRef.current();
      }
    };

    const onCallError = (err: any) => {
      if (err?.message) setSessionError(err.message);
    };

    socket.on("call:supervisor-offer", onSupervisorOffer);
    socket.on("call:supervisor-candidate", onSupervisorCandidate);
    socket.on("call:ended", onCallEnded);
    socket.on("call:update", onCallUpdate);
    socket.on("call:error", onCallError);

    return () => {
      socket.emit("call:supervisor-leave", { callId });
      socket.off("call:supervisor-offer", onSupervisorOffer);
      socket.off("call:supervisor-candidate", onSupervisorCandidate);
      socket.off("call:ended", onCallEnded);
      socket.off("call:update", onCallUpdate);
      socket.off("call:error", onCallError);
      cleanupAllSupervisorMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId, socket]);

  const handleUnmuteAll = () => {
    setAutoplayMuted(false);
    Object.values(videoRefs.current).forEach((el) => {
      if (el) {
        el.muted = false;
        el.play().catch(() => {});
      }
    });
  };

  if (!call) return null;

  const participantList = Object.values(participants);

  return (
    <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
      <div className="nexora-card w-full max-w-4xl bg-[#111111] text-white overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400 flex items-center justify-center text-amber-300 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-black text-sm truncate">
                {call.callerName} ↔ {call.receiverName}
              </div>
              <div className="text-[11px] text-zinc-400 flex items-center gap-2">
                <span className="uppercase font-bold text-emerald-400">{call.type}</span>
                <span>•</span>
                <span>{formatDuration(seconds)}</span>
                <span>•</span>
                <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                  <Eye className="w-3 h-3" /> VIEW-ONLY SUPERVISOR MODE
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {autoplayMuted && (
              <button
                type="button"
                onClick={handleUnmuteAll}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <VolumeX className="w-3.5 h-3.5" />
                <span>Unmute Audio</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>Leave Supervisor View</span>
            </button>
          </div>
        </div>

        {sessionError && (
          <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-red-950 border border-red-700 text-red-200 text-xs font-semibold">
            {sessionError}
          </div>
        )}

        {/* Streams Grid */}
        <div className="p-4">
          {participantList.length === 0 ? (
            <div className="h-64 rounded-xl bg-zinc-900 border border-zinc-800 flex flex-col items-center justify-center text-center p-6">
              <div className="w-10 h-10 border-2 border-amber-400 border-t-transparent rounded-full animate-spin mb-3" />
              <div className="font-bold text-sm">Connecting to call...</div>
              <div className="text-xs text-zinc-400 mt-1">
                Admin camera and microphone remain disabled. Waiting for participant media feeds.
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {participantList.map((p) => {
                const showCameraOffOverlay = call.type === "video" && (!p.videoReady || p.videoMuted);
                return (
                  <div
                    key={p.participantId}
                    className="relative rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden"
                  >
                    {call.type === "video" ? (
                      <div className="relative w-full h-64 bg-black">
                        <video
                          ref={(el) => {
                            videoRefs.current[p.participantId] = el;
                            const stream = streamsRef.current[p.participantId];
                            if (el && stream && el.srcObject !== stream) {
                              el.srcObject = stream;
                              el.muted = autoplayMuted;
                              el.play().catch(() => {
                                el.muted = true;
                                setAutoplayMuted(true);
                                el.play().catch(() => {});
                              });
                            }
                          }}
                          onLoadedData={(e) => {
                            const v = e.currentTarget;
                            if (v.videoWidth > 0 && v.videoHeight > 0) {
                              setParticipants((prev) =>
                                prev[p.participantId]
                                  ? {
                                      ...prev,
                                      [p.participantId]: {
                                        ...prev[p.participantId],
                                        videoReady: true,
                                        connectionState: prev[p.participantId].videoMuted
                                          ? "Camera Off (Audio Active)"
                                          : "Connected (Audio + Video)",
                                      },
                                    }
                                  : prev
                              );
                            }
                          }}
                          onResize={(e) => {
                            const v = e.currentTarget;
                            if (v.videoWidth > 0 && v.videoHeight > 0) {
                              setParticipants((prev) =>
                                prev[p.participantId]
                                  ? {
                                      ...prev,
                                      [p.participantId]: {
                                        ...prev[p.participantId],
                                        videoReady: true,
                                        connectionState: prev[p.participantId].videoMuted
                                          ? "Camera Off (Audio Active)"
                                          : "Connected (Audio + Video)",
                                      },
                                    }
                                  : prev
                              );
                            }
                          }}
                          autoPlay
                          playsInline
                          className="w-full h-64 object-cover bg-black"
                        />
                        {showCameraOffOverlay && (
                          <div className="absolute inset-0 bg-zinc-900/85 flex flex-col items-center justify-center text-center p-4 pointer-events-none">
                            <VideoOff className="w-8 h-8 text-zinc-400 mb-2" />
                            <div className="text-xs font-bold text-zinc-200">{p.connectionState}</div>
                            <div className="text-[11px] text-zinc-400 mt-0.5">ICE: {p.iceState}</div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="h-44 flex flex-col items-center justify-center p-4">
                        <audio
                          ref={(el) => {
                            videoRefs.current[p.participantId] = el;
                            const stream = streamsRef.current[p.participantId];
                            if (el && stream && el.srcObject !== stream) {
                              el.srcObject = stream;
                              el.muted = autoplayMuted;
                              el.play().catch(() => {});
                            }
                          }}
                          autoPlay
                        />
                        <div className="w-14 h-14 rounded-full bg-[#1D5CE5] flex items-center justify-center text-xl font-black mb-2">
                          {p.participantName.charAt(0).toUpperCase()}
                        </div>
                        <div className="font-bold text-sm">{p.participantName}</div>
                        <div className="text-xs text-emerald-400 flex items-center gap-1 mt-1">
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>{p.connectionState}</span>
                        </div>
                      </div>
                    )}

                    <div className="px-3 py-2 bg-zinc-950/90 border-t border-zinc-800 flex items-center justify-between text-xs">
                      <span className="font-bold flex items-center gap-1.5">
                        {call.type === "video" ? (
                          <VideoIcon className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        {p.participantName}
                      </span>
                      <span className="text-[11px] text-zinc-400">{p.connectionState}</span>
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
