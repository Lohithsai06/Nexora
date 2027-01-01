"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";
import { notificationsApi, checkInsApi, emergenciesApi } from "@/services/api";
import { useAuth } from "./useAuth";
import { useSocket } from "./useSocket";
import type { AdminCallTarget } from "@/components/AdminCallModal";

export interface GlobalOperationalAlert {
  alertKey: string;
  kind: "sos" | "assistance";
  id: string; // emergencyId or checkInId
  userId: string;
  userName: string;
  operationId: string;
  operationName: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  connectionState: string;
  timestamp: string;
}

interface NotificationContextValue {
  notifications: any[];
  unreadCount: number;
  liveAdminName: string;
  incomingCall: AdminCallTarget | null;
  activeAlerts: GlobalOperationalAlert[];
  popupMinimized: boolean;
  setPopupMinimized: (v: boolean) => void;
  markRead: (id: string) => void;
  removeOne: (id: string) => Promise<void>;
  clearAll: () => Promise<void>;
  clearIncomingCall: () => void;
  acknowledgeAlert: (alert: GlobalOperationalAlert) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

function playAlertTone() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Ignore autoplay restrictions
  }
}

function sosToAlert(emerg: any): GlobalOperationalAlert {
  return {
    alertKey: `sos:${emerg.emergencyId}`,
    kind: "sos",
    id: String(emerg.emergencyId),
    userId: String(emerg.userId || ""),
    userName: String(emerg.userName || "Field Operator"),
    operationId: String(emerg.operationId || ""),
    operationName: String(emerg.operationName || ""),
    latitude: emerg.latitude != null ? Number(emerg.latitude) : null,
    longitude: emerg.longitude != null ? Number(emerg.longitude) : null,
    accuracy: emerg.accuracy != null ? Number(emerg.accuracy) : null,
    connectionState: "Connected",
    timestamp: String(emerg.deliveredAt || emerg.createdAt || new Date().toISOString()),
  };
}

function assistanceToAlert(chk: any): GlobalOperationalAlert {
  return {
    alertKey: `assist:${chk.checkInId}`,
    kind: "assistance",
    id: String(chk.checkInId),
    userId: String(chk.userId || ""),
    userName: String(chk.userName || "Field Operator"),
    operationId: String(chk.operationId || ""),
    operationName: String(chk.operationName || ""),
    latitude: chk.latitude != null ? Number(chk.latitude) : null,
    longitude: chk.longitude != null ? Number(chk.longitude) : null,
    accuracy: chk.accuracy != null ? Number(chk.accuracy) : null,
    connectionState: "Connected",
    timestamp: String(chk.createdAt || new Date().toISOString()),
  };
}

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { admin } = useAuth();
  const { socket } = useSocket();

  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveAdminName, setLiveAdminName] = useState("");
  const [incomingCall, setIncomingCall] = useState<AdminCallTarget | null>(null);
  const [activeAlerts, setActiveAlerts] = useState<GlobalOperationalAlert[]>([]);
  const [popupMinimized, setPopupMinimized] = useState(false);

  const upsertAlert = useCallback((alert: GlobalOperationalAlert) => {
    setActiveAlerts((prev) => {
      if (prev.some((a) => a.alertKey === alert.alertKey)) return prev;
      playAlertTone();
      setPopupMinimized(false);
      return [alert, ...prev];
    });
  }, []);

  const removeAlertByKey = useCallback((alertKey: string) => {
    setActiveAlerts((prev) => prev.filter((a) => a.alertKey !== alertKey));
  }, []);

  useEffect(() => {
    if (!admin) {
      setNotifications([]);
      setUnreadCount(0);
      setLiveAdminName("");
      setActiveAlerts([]);
      return;
    }
    setLiveAdminName(admin.name || "");

    Promise.all([
      notificationsApi.list().catch(() => ({ notifications: [], unreadCount: 0 })),
      emergenciesApi.list("delivered").catch(() => ({ emergencies: [] })),
      checkInsApi.list().catch(() => ({ checkIns: [] })),
    ]).then(([notifRes, emergRes, chkRes]) => {
      setNotifications(notifRes.notifications || []);
      setUnreadCount(notifRes.unreadCount || 0);

      const unackSos = (emergRes.emergencies || [])
        .filter((e: any) => !e.acknowledgedAt && !["resolved", "cancelled"].includes(e.status))
        .map(sosToAlert);
      const unackAssist = (chkRes.checkIns || [])
        .filter((c: any) => c.type === "need_assistance" && !c.acknowledgedAt)
        .map(assistanceToAlert);

      const merged = [...unackSos, ...unackAssist].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
      setActiveAlerts(merged);
    });
  }, [admin]);

  useEffect(() => {
    if (!socket) return;

    const onNotif = (notif: any) => {
      if (!notif?._id) return;
      setNotifications((prev) => {
        if (prev.some((n) => n._id === notif._id)) return prev;
        return [notif, ...prev].slice(0, 30);
      });
      if (!notif.isRead) {
        setUnreadCount((c) => c + 1);
      }
    };

    const onNotifRead = (data: any) => {
      if (typeof data?.unreadCount === "number") setUnreadCount(data.unreadCount);
      if (data?.id) {
        setNotifications((prev) =>
          prev.map((n) => (n._id === data.id ? { ...n, isRead: true } : n))
        );
      }
    };

    const onNotifCleared = () => {
      setNotifications([]);
      setUnreadCount(0);
    };

    const onNotifDeleted = (data: any) => {
      if (data?.id) setNotifications((prev) => prev.filter((n) => n._id !== data.id));
      if (typeof data?.unreadCount === "number") setUnreadCount(data.unreadCount);
    };

    const onAdminProfileUpdated = (data: any) => {
      if (data?.name) setLiveAdminName(data.name);
    };

    const onEmergencyCreated = (emerg: any) => {
      if (!emerg?.emergencyId || emerg?.acknowledgedAt) return;
      if (["resolved", "cancelled"].includes(emerg.status)) return;
      upsertAlert(sosToAlert(emerg));
    };

    const onEmergencyUpdated = (emerg: any) => {
      if (!emerg?.emergencyId) return;
      if (emerg.acknowledgedAt || ["acknowledged", "resolved", "cancelled"].includes(emerg.status)) {
        removeAlertByKey(`sos:${emerg.emergencyId}`);
      }
    };

    const onCheckInCreated = (chk: any) => {
      if (chk?.type === "need_assistance" && chk?.checkInId && !chk?.acknowledgedAt) {
        upsertAlert(assistanceToAlert(chk));
      }
    };

    const onCheckInAcknowledged = (chk: any) => {
      if (chk?.checkInId) {
        removeAlertByKey(`assist:${chk.checkInId}`);
      }
    };

    const onIncomingCall = (data: any) => {
      if (!data?.from || !data?.offer) return;
      setIncomingCall((prev) =>
        prev
          ? prev
          : {
              peerId: data.from,
              peerName: data.callerName || "Field User",
              type: data.type === "video" ? "video" : "voice",
              roomId: data.roomId || "",
              isIncoming: true,
              callId: data.callId || "",
              offer: data.offer,
            }
      );
    };

    socket.on("notification:new", onNotif);
    socket.on("notification:read", onNotifRead);
    socket.on("notification:cleared", onNotifCleared);
    socket.on("notification:deleted", onNotifDeleted);
    socket.on("admin:profile-updated", onAdminProfileUpdated);
    socket.on("emergency:created", onEmergencyCreated);
    socket.on("emergency:updated", onEmergencyUpdated);
    socket.on("emergency:cancelled", onEmergencyUpdated);
    socket.on("checkin:created", onCheckInCreated);
    socket.on("checkin:acknowledged", onCheckInAcknowledged);
    socket.on("call:incoming", onIncomingCall);

    return () => {
      socket.off("notification:new", onNotif);
      socket.off("notification:read", onNotifRead);
      socket.off("notification:cleared", onNotifCleared);
      socket.off("notification:deleted", onNotifDeleted);
      socket.off("admin:profile-updated", onAdminProfileUpdated);
      socket.off("emergency:created", onEmergencyCreated);
      socket.off("emergency:updated", onEmergencyUpdated);
      socket.off("emergency:cancelled", onEmergencyUpdated);
      socket.off("checkin:created", onCheckInCreated);
      socket.off("checkin:acknowledged", onCheckInAcknowledged);
      socket.off("call:incoming", onIncomingCall);
    };
  }, [socket, upsertAlert, removeAlertByKey]);

  const markRead = useCallback((id: string) => {
    setNotifications((prev) =>
      prev.map((item) => (item._id === id ? { ...item, isRead: true } : item))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    notificationsApi.markRead(id).catch(() => {});
  }, []);

  const removeOne = useCallback(async (id: string) => {
    setNotifications((prev) => {
      const target = prev.find((n) => n._id === id);
      if (target && !target.isRead) setUnreadCount((c) => Math.max(0, c - 1));
      return prev.filter((n) => n._id !== id);
    });
    try {
      const res = await notificationsApi.remove(id);
      if (typeof res?.unreadCount === "number") setUnreadCount(res.unreadCount);
    } catch {}
  }, []);

  const clearAll = useCallback(async () => {
    try {
      await notificationsApi.clear();
      setNotifications([]);
      setUnreadCount(0);
    } catch {}
  }, []);

  const clearIncomingCall = useCallback(() => setIncomingCall(null), []);

  const acknowledgeAlert = useCallback(
    async (alert: GlobalOperationalAlert) => {
      if (alert.kind === "sos") {
        await emergenciesApi.action(alert.id, { action: "acknowledge" });
      } else {
        await checkInsApi.acknowledge(alert.id);
      }
      removeAlertByKey(alert.alertKey);
    },
    [removeAlertByKey]
  );

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      liveAdminName,
      incomingCall,
      activeAlerts,
      popupMinimized,
      setPopupMinimized,
      markRead,
      removeOne,
      clearAll,
      clearIncomingCall,
      acknowledgeAlert,
    }),
    [
      notifications,
      unreadCount,
      liveAdminName,
      incomingCall,
      activeAlerts,
      popupMinimized,
      markRead,
      removeOne,
      clearAll,
      clearIncomingCall,
      acknowledgeAlert,
    ]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotifications must be used inside NotificationProvider");
  return ctx;
}
