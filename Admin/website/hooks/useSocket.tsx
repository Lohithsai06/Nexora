"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { io, Socket } from "socket.io-client";
import { getApiBaseUrl, getSocketBaseUrl, ensureRuntimeServerConfig } from "@/lib/config";
import { useAuth } from "./useAuth";

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
  serverLanAddress: string;
}

const SocketContext = createContext<SocketContextValue>({
  socket: null,
  connected: false,
  serverLanAddress: "",
});

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [serverLanAddress, setServerLanAddress] = useState("");

  useEffect(() => {
    let active = true;
    ensureRuntimeServerConfig().then(() => {
      if (!active) return;
      fetch(`${getApiBaseUrl()}/server-info`)
        .then((r) => r.json())
        .then((d) => {
          if (active && d?.ip && d?.port) {
            setServerLanAddress(`${d.ip}:${d.port}`);
          }
        })
        .catch(() => {});
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!token) {
      if (socket) {
        socket.disconnect();
        setSocket(null);
      }
      setConnected(false);
      return;
    }

    let cancelled = false;
    let activeSocket: Socket | null = null;

    ensureRuntimeServerConfig().then(() => {
      if (cancelled) return;
      const s = io(getSocketBaseUrl(), {
        auth: { token },
        transports: ["websocket", "polling"],
        reconnection: true,
        reconnectionDelay: 1500,
      });
      activeSocket = s;

      s.on("connect", () => setConnected(true));
      s.on("disconnect", () => setConnected(false));
      s.on("connect_error", () => setConnected(false));
      s.on("server:network-changed", (data: any) => {
        if (data?.ip && data?.port) {
          setServerLanAddress(`${data.ip}:${data.port}`);
        }
      });

      setSocket(s);
    });

    return () => {
      cancelled = true;
      activeSocket?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const value = useMemo(
    () => ({ socket, connected, serverLanAddress }),
    [socket, connected, serverLanAddress]
  );

  return (
    <SocketContext.Provider value={value}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
