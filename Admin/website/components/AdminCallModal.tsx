"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Video, VideoOff, MonitorUp, PhoneOff, Phone } from "lucide-react";
import { useSocket } from "@/hooks/useSocket";
import { formatDuration } from "@/lib/config";

export interface AdminCallTarget {
  peerId: string;
  peerName: string;
  type: "voice" | "video" | "screen";
  roomId?: string;
  isIncoming?: boolean;
  callId?: string;
  offer?: RTCSessionDescriptionInit;
}

export function AdminCallModal({
  target,
  onClose,
}: {
  target: AdminCallTarget | null;
  onClose: () => void;
}) {
  const { socket } = useSocket();
  const [status, setStatus] = useState("Initializing...");
  const [ringingIncoming, setRingingIncoming] = useState(false);
  const [muted, setMuted] = useState(false);
  const [camOn, setCamOn] = useState(true);
  const [screenOn, setScreenOn] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const callIdRef = useRef<string>("");
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const seenCandidatesRef = useRef<Set<string>>(new Set());
  const remoteSetRef = useRef(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const attachRemoteStream = (stream: MediaStream) => {
    remoteStreamRef.current = stream;
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = stream;
      remoteVideoRef.current.muted = false;
      remoteVideoRef.current.play().catch(() => {});
    }
  };

  const cleanupMedia = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (localVideoRef.current) {
      try {
        localVideoRef.current.pause();
        localVideoRef.current.srcObject = null;
      } catch {
        // ignore
      }
    }
    if (remoteVideoRef.current) {
      try {
        const remoteStream = remoteVideoRef.current.srcObject as MediaStream | null;
        remoteStream?.getTracks().forEach((t) => t.stop());
        remoteVideoRef.current.pause();
        remoteVideoRef.current.srcObject = null;
      } catch {
        // ignore
      }
    }
    remoteStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    remoteStreamRef.current = null;
    localStreamRef.current = null;
    screenStreamRef.current = null;
    pendingCandidatesRef.current = [];
    seenCandidatesRef.current.clear();
    remoteSetRef.current = false;
    if (pcRef.current) {
      pcRef.current.ontrack = null;
      pcRef.current.onicecandidate = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
  };

  const handleHangup = (emit = true) => {
    if (emit && socket && target) {
      socket.emit("call:end", { callId: callIdRef.current, to: target.peerId });
    }
    cleanupMedia();
    onClose();
  };

  const setupPeerConnection = async (stream: MediaStream) => {
    if (!socket || !target) return null;
    const pc = new RTCPeerConnection({ iceServers: [] });
    pcRef.current = pc;

    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        socket.emit("call:candidate", {
          callId: callIdRef.current,
          to: target.peerId,
          candidate: e.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (e) => {
      if (e.streams && e.streams[0]) {
        attachRemoteStream(e.streams[0]);
      } else if (e.track) {
        const stream = remoteStreamRef.current || new MediaStream();
        if (!stream.getTracks().some((t) => t.id === e.track.id)) {
          stream.addTrack(e.track);
        }
        attachRemoteStream(stream);
      }
    };

    const markConnected = () => {
      setStatus("Connected");
      if (!timerRef.current) {
        timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        markConnected();
      } else if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        handleHangup(false);
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
        markConnected();
      }
    };

    return pc;
  };

  useEffect(() => {
    if (!target || !socket) return;

    let cancelled = false;
    setSeconds(0);
    setMuted(false);
    setCamOn(target.type === "video");
    setScreenOn(target.type === "screen");
    remoteSetRef.current = false;
    pendingCandidatesRef.current = [];
    callIdRef.current = target.callId || "";

    const startOutgoing = async () => {
      setRingingIncoming(false);
      setStatus("Calling...");
      try {
        let stream: MediaStream;
        if (target.type === "screen") {
          const disp = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
          screenStreamRef.current = disp;
          stream = disp;
        } else {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: target.type === "video",
          });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }

        const pc = await setupPeerConnection(stream);
        if (!pc) return;

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        socket.emit("call:offer", {
          to: target.peerId,
          receiverName: target.peerName,
          offer: { sdp: offer.sdp, type: offer.type },
          type: target.type,
          roomId: target.roomId || "",
        });
      } catch (err: any) {
        setStatus(err?.message || "Media permission denied");
      }
    };

    if (target.isIncoming) {
      setRingingIncoming(true);
      setStatus(target.type === "video" ? "Incoming Video Call" : "Incoming Voice Call");
    } else {
      startOutgoing();
    }

    const onInitiated = (data: any) => {
      if (data?.callId) callIdRef.current = data.callId;
    };

    const drainCandidates = async () => {
      if (!pcRef.current) return;
      for (const c of pendingCandidatesRef.current) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(c));
        } catch {
          // Ignore stale/unapplicable ICE candidates
        }
      }
      pendingCandidatesRef.current = [];
    };

    const onAccepted = async (data: any) => {
      if (data.callId) callIdRef.current = data.callId;
      if (pcRef.current && data.answer) {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
        remoteSetRef.current = true;
        await drainCandidates();
        setStatus("Connecting...");
      }
    };

    const onCandidate = async (data: any) => {
      if (!data?.candidate) return;
      if (data.callId && callIdRef.current && data.callId !== callIdRef.current) return;
      const candKey = String(data.candidate.candidate || "");
      if (candKey && seenCandidatesRef.current.has(candKey)) return;
      if (candKey) seenCandidatesRef.current.add(candKey);
      if (!pcRef.current || !remoteSetRef.current) {
        pendingCandidatesRef.current.push(data.candidate);
      } else {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch {
          // Ignore malformed/late ICE candidate
        }
      }
    };

    const onRenegotiate = async (data: any) => {
      if (!pcRef.current || !data?.offer) return;
      await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.offer));
      const answer = await pcRef.current.createAnswer();
      await pcRef.current.setLocalDescription(answer);
      socket.emit("call:renegotiate-answer", {
        callId: data.callId || callIdRef.current,
        to: target.peerId,
        answer: { sdp: answer.sdp, type: answer.type },
      });
    };

    const onRenegotiateAnswer = async (data: any) => {
      if (pcRef.current && data?.answer) {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
      }
    };

    const onEnded = () => handleHangup(false);

    socket.on("call:initiated", onInitiated);
    socket.on("call:accepted", onAccepted);
    socket.on("call:candidate", onCandidate);
    socket.on("call:renegotiate", onRenegotiate);
    socket.on("call:renegotiate-answer", onRenegotiateAnswer);
    socket.on("call:rejected", onEnded);
    socket.on("call:ended", onEnded);

    return () => {
      cancelled = true;
      socket.off("call:initiated", onInitiated);
      socket.off("call:accepted", onAccepted);
      socket.off("call:candidate", onCandidate);
      socket.off("call:renegotiate", onRenegotiate);
      socket.off("call:renegotiate-answer", onRenegotiateAnswer);
      socket.off("call:rejected", onEnded);
      socket.off("call:ended", onEnded);
      cleanupMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, socket]);

  const handleAcceptIncoming = async () => {
    if (!target?.offer || !socket) return;
    setRingingIncoming(false);
    setStatus("Connecting...");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: target.type === "video",
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.play().catch(() => {});
      }

      const pc = await setupPeerConnection(stream);
      if (!pc) return;

      await pc.setRemoteDescription(new RTCSessionDescription(target.offer));
      remoteSetRef.current = true;
      for (const c of pendingCandidatesRef.current) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(c));
        } catch {
          // Ignore stale/unapplicable ICE candidates
        }
      }
      pendingCandidatesRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      socket.emit("call:answer", {
        callId: callIdRef.current,
        to: target.peerId,
        answer: { sdp: answer.sdp, type: answer.type },
      });
    } catch (err: any) {
      setStatus(err?.message || "Could not access microphone/camera");
    }
  };

  const handleRejectIncoming = () => {
    if (socket && target) {
      socket.emit("call:reject", { callId: callIdRef.current, to: target.peerId });
    }
    cleanupMedia();
    onClose();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
  };

  const toggleCam = () => {
    const next = !camOn;
    setCamOn(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
  };

  const toggleScreenShare = async () => {
    if (!pcRef.current || !socket || !target) return;
    if (!screenOn) {
      try {
        const disp = await navigator.mediaDevices.getDisplayMedia({ video: true });
        screenStreamRef.current = disp;
        const screenTrack = disp.getVideoTracks()[0];
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === "video");
        if (sender) {
          await sender.replaceTrack(screenTrack);
        } else {
          pcRef.current.addTrack(screenTrack, disp);
        }
        if (localVideoRef.current) localVideoRef.current.srcObject = disp;
        setScreenOn(true);

        const offer = await pcRef.current.createOffer();
        await pcRef.current.setLocalDescription(offer);
        socket.emit("call:renegotiate", {
          callId: callIdRef.current,
          to: target.peerId,
          offer: { sdp: offer.sdp, type: offer.type },
          screenSharing: true,
        });

        screenTrack.onended = () => toggleScreenShare();
      } catch {
        // cancelled
      }
    } else {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenOn(false);
    }
  };

  if (!target) return null;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="nexora-card w-full max-w-2xl overflow-hidden bg-white">
        <div className="p-4 border-b-2 border-[#111111] flex items-center justify-between bg-[#F8F7F4]">
          <div>
            <div className="font-black text-base">{target.peerName}</div>
            <div className="text-xs font-bold text-[#1D5CE5]">
              {status} {seconds > 0 ? `• ${formatDuration(seconds)}` : ""}
            </div>
          </div>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold border border-[#111111] bg-white uppercase">
            {target.type}
          </span>
        </div>

        <div className="relative bg-zinc-900 h-72 flex items-center justify-center">
          <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-contain" />
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="w-36 h-24 object-cover rounded-lg border-2 border-white absolute bottom-3 right-3 bg-black"
          />
        </div>

        <div className="p-4 flex items-center justify-center gap-3 bg-white border-t-2 border-[#111111]">
          {ringingIncoming ? (
            <>
              <button
                onClick={handleRejectIncoming}
                className="px-5 py-3 rounded-lg bg-red-600 text-white border-2 border-[#111111] font-bold flex items-center gap-2 cursor-pointer"
              >
                <PhoneOff className="w-5 h-5" />
                <span>Reject</span>
              </button>
              <button
                onClick={handleAcceptIncoming}
                className="px-5 py-3 rounded-lg bg-green-600 text-white border-2 border-[#111111] font-bold flex items-center gap-2 cursor-pointer"
              >
                <Phone className="w-5 h-5" />
                <span>Accept</span>
              </button>
            </>
          ) : (
            <>
              <button onClick={toggleMute} className="nexora-btn-secondary p-3" title="Mute / Unmute">
                {muted ? <MicOff className="w-5 h-5 text-red-600" /> : <Mic className="w-5 h-5" />}
              </button>
              <button onClick={toggleCam} className="nexora-btn-secondary p-3" title="Toggle Camera">
                {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5 text-red-600" />}
              </button>
              <button
                onClick={toggleScreenShare}
                className={`nexora-btn-secondary p-3 ${screenOn ? "bg-blue-100" : ""}`}
                title="Share Screen"
              >
                <MonitorUp className="w-5 h-5 text-[#1D5CE5]" />
              </button>
              <button
                onClick={() => handleHangup(true)}
                className="px-5 py-3 rounded-lg bg-red-600 text-white border-2 border-[#111111] font-bold flex items-center gap-2 cursor-pointer"
              >
                <PhoneOff className="w-5 h-5" />
                <span>End Call</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
