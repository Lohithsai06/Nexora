"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  MessageSquare,
  Smartphone,
  FolderOpen,
  QrCode,
  Phone,
  UsersRound,
  UserCog,
  MapPin,
  Compass,
  Siren,
  Activity,
  Settings,
  Info,
  Bell,
  Search,
  Menu,
  X,
  LogOut,
  Plus,
  Wifi,
  WifiOff,
  Trash2,
  RotateCw,
  AlertTriangle,
} from "lucide-react";
import { NexoraLogo } from "./NexoraLogo";
import { GlobalAlertPopup } from "./GlobalAlertPopup";
import { useAuth } from "@/hooks/useAuth";
import { useSocket } from "@/hooks/useSocket";
import { useNotifications } from "@/hooks/useNotifications";
import { systemApi } from "@/services/api";
import { formatRelativeTime } from "@/lib/config";

const AdminCallModal = dynamic(
  () => import("./AdminCallModal").then((m) => m.AdminCallModal),
  { ssr: false }
);

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const MAIN_NAV: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Messages", href: "/messages", icon: MessageSquare },
  { label: "Devices", href: "/devices", icon: Smartphone },
  { label: "Files", href: "/files", icon: FolderOpen },
  { label: "Pair Device", href: "/pair", icon: QrCode },
  { label: "Calls", href: "/calls", icon: Phone },
  { label: "Groups", href: "/groups", icon: UsersRound },
];

const MANAGEMENT_NAV: NavItem[] = [
  { label: "Live Map", href: "/live-map", icon: MapPin },
  { label: "Operations", href: "/operations", icon: Compass },
  { label: "Emergencies", href: "/emergencies", icon: Siren },
  { label: "Users", href: "/users", icon: UserCog },
  { label: "Activity Logs", href: "/activity", icon: Activity },
];

const SYSTEM_NAV: NavItem[] = [
  { label: "Settings", href: "/settings", icon: Settings },
  { label: "About", href: "/about", icon: Info },
];

export function AdminShell({
  title,
  description,
  actions,
  fullViewport = false,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  fullViewport?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { admin, loading, logout } = useAuth();
  const { connected, serverLanAddress } = useSocket();
  const {
    notifications,
    unreadCount,
    liveAdminName,
    incomingCall,
    markRead,
    removeOne,
    clearAll,
    clearIncomingCall,
  } = useNotifications();

  const notifContainerRef = useRef<HTMLDivElement>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [clearNotifConfirmOpen, setClearNotifConfirmOpen] = useState(false);
  const [restartModalOpen, setRestartModalOpen] = useState(false);
  const [restartState, setRestartState] = useState<
    "idle" | "requested" | "restarting" | "online" | "failed"
  >("idle");
  const [restartMessage, setRestartMessage] = useState("");

  useEffect(() => {
    if (!loading && !admin) {
      router.replace("/login");
    }
  }, [loading, admin, router]);

  useEffect(() => {
    if (!notifOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [notifOpen]);

  const handleConfirmClearNotifications = async () => {
    setClearNotifConfirmOpen(false);
    await clearAll();
  };

  const handleNotificationClick = (n: any) => {
    if (!n.isRead) {
      markRead(n._id);
    }
    setNotifOpen(false);

    const meta = n.metadata || {};
    if (n.type === "message") {
      const qs = new URLSearchParams();
      if (meta.roomId) qs.set("roomId", meta.roomId);
      if (meta.userId) qs.set("userId", meta.userId);
      if (meta.messageId) qs.set("messageId", meta.messageId);
      router.push(`/messages?${qs.toString()}`);
    } else if (n.type === "file") {
      router.push(meta.fileId ? `/files?fileId=${encodeURIComponent(meta.fileId)}` : "/files");
    } else if (n.type === "call") {
      router.push(meta.callId ? `/calls?callId=${encodeURIComponent(meta.callId)}` : "/calls");
    } else if (n.type === "device" || n.type === "pairing") {
      router.push(meta.deviceId ? `/devices?deviceId=${encodeURIComponent(meta.deviceId)}` : "/devices");
    } else if (n.type === "group") {
      router.push("/groups");
    } else if (n.type === "emergency") {
      router.push("/emergencies");
    } else if (n.type === "operation") {
      router.push("/operations");
    } else if (meta.broadcastId) {
      router.push("/messages?mode=broadcast");
    } else {
      router.push("/");
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    router.push(`/devices?search=${encodeURIComponent(searchQuery.trim())}`);
  };

  const handleConfirmRestart = async () => {
    setRestartModalOpen(false);
    setRestartState("requested");
    setRestartMessage("Restart requested...");

    try {
      await systemApi.restart();
      setRestartState("restarting");
      setRestartMessage("Server restarting... waiting for backend to come back online.");

      // Wait briefly for shutdown, then poll /health until online
      let backOnline = false;
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await new Promise((r) => setTimeout(r, 1000));
        try {
          const health = await systemApi.health();
          if (health && health.status) {
            backOnline = true;
            break;
          }
        } catch {
          // expected while server is restarting
        }
      }

      if (backOnline) {
        setRestartState("online");
        setRestartMessage("Server online again. Status refreshed.");
        router.refresh();
        setTimeout(() => {
          setRestartState("idle");
          setRestartMessage("");
        }, 4000);
      } else {
        setRestartState("failed");
        setRestartMessage("Restart timed out. Check backend terminal logs.");
      }
    } catch (err: any) {
      setRestartState("failed");
      setRestartMessage(err?.message || "Restart failed.");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F7F4]">
        <div className="nexora-card px-8 py-6 flex items-center gap-3">
          <div className="w-5 h-5 border-2 border-[#111111] border-t-[#1D5CE5] rounded-full animate-spin" />
          <span className="font-bold text-sm">Loading NEXORA Admin...</span>
        </div>
      </div>
    );
  }

  if (!admin) return null;

  const renderNavSection = (heading: string, items: NavItem[]) => (
    <div className="mb-4">
      <div className="px-3 mb-1.5 text-[11px] font-extrabold tracking-wider text-zinc-500 uppercase">
        {heading}
      </div>
      <div className="space-y-1">
        {items.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/" || pathname === "/dashboard"
              : item.href === "/pair"
              ? pathname.startsWith("/pair")
              : item.href === "/activity"
              ? pathname.startsWith("/activity")
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-semibold transition-all ${
                isActive
                  ? "bg-[#1D5CE5] text-white border-2 border-[#111111] shadow-[2px_2px_0px_#111111]"
                  : "text-[#111111] hover:bg-[#F0EFEA] border-2 border-transparent"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      className={`min-h-screen flex bg-[#F8F7F4] text-[#111111] ${
        fullViewport ? "lg:h-screen lg:overflow-hidden" : ""
      }`}
    >
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/35 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white border-r-2 border-[#111111] flex flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="p-4 overflow-y-auto flex-1">
          <div className="flex items-center justify-between mb-6 px-1">
            <Link href="/" onClick={() => setSidebarOpen(false)}>
              <NexoraLogo size="md" />
            </Link>
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-lg border border-[#111111]"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {renderNavSection("MAIN", MAIN_NAV)}
          {renderNavSection("MANAGEMENT", MANAGEMENT_NAV)}
          {renderNavSection("SYSTEM", SYSTEM_NAV)}
        </div>

        {/* Admin Profile & Logout */}
        <div className="p-3 border-t-2 border-[#111111] bg-[#F8F7F4]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#1D5CE5] text-white border-2 border-[#111111] flex items-center justify-center font-bold text-sm shrink-0">
                {(liveAdminName || admin.name)?.charAt(0).toUpperCase() || "A"}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{liveAdminName || admin.name}</div>
                <div className="text-[11px] text-zinc-600 truncate">{admin.email}</div>
              </div>
            </div>
            <button
              onClick={async () => {
                await logout();
                router.push("/login");
              }}
              title="Logout"
              className="p-2 rounded-lg border-2 border-[#111111] bg-white hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 ${
          fullViewport ? "lg:min-h-0 lg:overflow-hidden" : ""
        }`}
      >
        {/* Top Bar */}
        <header className="sticky top-0 z-20 bg-white border-b-2 border-[#111111] px-4 lg:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border-2 border-[#111111] bg-white"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md hidden sm:block">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search users, messages, devices, files..."
                className="nexora-input w-full pl-9 pr-3 py-1.5 text-sm"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Live Socket + Detected Server LAN IP Indicator */}
            <div
              className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full border-2 border-[#111111] text-xs font-bold ${
                connected ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
              }`}
              title="Central NEXORA Server Status & Detected LAN Address"
            >
              {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span>{connected ? "Live" : "Offline"}</span>
              {serverLanAddress && (
                <span className="font-mono text-[11px] opacity-80">• {serverLanAddress}</span>
              )}
            </div>

            {/* Restart Server Button */}
            <button
              type="button"
              onClick={() => setRestartModalOpen(true)}
              disabled={restartState === "requested" || restartState === "restarting"}
              title="Restart Server"
              aria-label="Restart Server"
              className="p-2 rounded-lg border-2 border-[#111111] bg-white hover:bg-amber-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RotateCw
                className={`w-4 h-4 ${
                  restartState === "requested" || restartState === "restarting"
                    ? "animate-spin text-[#1D5CE5]"
                    : "text-[#111111]"
                }`}
              />
            </button>

            {/* Notifications */}
            <div ref={notifContainerRef} className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-lg border-2 border-[#111111] bg-white hover:bg-[#F8F7F4] cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center border border-[#111111]">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 nexora-card p-3 z-50">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-zinc-200">
                    <span className="font-bold text-sm">Notifications</span>
                    {notifications.length > 0 && (
                      <button
                        onClick={() => setClearNotifConfirmOpen(true)}
                        className="text-xs font-semibold text-red-600 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Clear Notifications
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto space-y-2">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-4 text-center">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n._id}
                          onClick={() => handleNotificationClick(n)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleNotificationClick(n);
                            }
                          }}
                          className={`w-full text-left p-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                            n.isRead
                              ? "bg-white border-zinc-200 hover:bg-zinc-50"
                              : "bg-blue-50/70 border-[#111111] hover:bg-blue-100/70"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-bold text-[#111111] truncate flex-1">{n.title}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {!n.isRead && (
                                <span className="w-2 h-2 rounded-full bg-[#1D5CE5]" />
                              )}
                              <button
                                type="button"
                                title="Clear notification"
                                aria-label="Clear notification"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeOne(n._id);
                                }}
                                className="p-0.5 rounded hover:bg-red-100 text-zinc-400 hover:text-red-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="text-zinc-600 mt-0.5 line-clamp-2">{n.message}</div>
                          <div className="text-[10px] text-zinc-400 mt-1">
                            {formatRelativeTime(n.createdAt)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <Link
              href="/messages"
              className="p-2 rounded-lg border-2 border-[#111111] bg-white hover:bg-[#F8F7F4]"
              aria-label="Messages"
            >
              <MessageSquare className="w-4 h-4" />
            </Link>

            <Link
              href="/pair"
              className="nexora-btn-primary px-3 py-1.5 text-sm flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Pair Device</span>
            </Link>
          </div>
        </header>

        {/* Page Body */}
        <main
          className={`flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto ${
            fullViewport ? "lg:flex lg:flex-col lg:min-h-0 lg:overflow-hidden lg:py-4" : ""
          }`}
        >
          {restartState !== "idle" && (
            <div
              className={`mb-4 nexora-card-sm px-4 py-2.5 flex items-center justify-between text-xs font-bold ${
                restartState === "online"
                  ? "bg-green-100 text-green-900"
                  : restartState === "failed"
                  ? "bg-red-100 text-red-900"
                  : "bg-amber-100 text-amber-900"
              }`}
            >
              <span>{restartMessage}</span>
              {restartState === "failed" && (
                <button
                  type="button"
                  onClick={() => setRestartState("idle")}
                  className="underline cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          <div
            className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
              fullViewport ? "mb-3 shrink-0" : "mb-6"
            }`}
          >
            <div>
              <h1 className="text-2xl lg:text-3xl font-black tracking-tight text-[#111111]">
                {title}
              </h1>
              {description && (
                <p className="text-sm font-medium text-zinc-600 mt-0.5">{description}</p>
              )}
            </div>
            {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
          </div>

          {children}
        </main>
      </div>

      {/* Restart Server Confirmation Dialog */}
      {restartModalOpen && (
        <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-4">
          <div className="nexora-card w-full max-w-md p-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 border-2 border-[#111111] flex items-center justify-center text-amber-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-black">Restart Backend Server?</h2>
                <p className="text-xs text-zinc-600">Controlled Central Server Restart</p>
              </div>
            </div>
            <p className="text-sm text-zinc-700 leading-relaxed mb-5">
              Active Socket.IO connections, real-time messaging, and ongoing file transfers will be briefly interrupted while the central Node.js server restarts. Clients will reconnect automatically once online.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestartModalOpen(false)}
                className="nexora-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRestart}
                className="nexora-btn-primary px-4 py-2 text-xs flex items-center gap-1.5"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Confirm Restart</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Clear Notifications Confirmation Dialog */}
      {clearNotifConfirmOpen && (
        <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-4">
          <div className="nexora-card w-full max-w-sm p-5">
            <h2 className="text-base font-black mb-2">Clear Notifications?</h2>
            <p className="text-xs text-zinc-600 leading-relaxed mb-4">
              This will clear all items from your notification inbox. Underlying messages, files, calls, devices, and activity logs will not be deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClearNotifConfirmOpen(false)}
                className="nexora-btn-secondary px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClearNotifications}
                className="nexora-btn-primary bg-red-600 px-3 py-1.5 text-xs"
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      )}
      {incomingCall && <AdminCallModal target={incomingCall} onClose={clearIncomingCall} />}
      <GlobalAlertPopup />
    </div>
  );
}
