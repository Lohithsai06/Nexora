"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import {
  Search,
  Send,
  Paperclip,
  Radio,
  Users,
  Eye,
  Phone,
  Video,
  MonitorUp,
  FileText,
  Download,
  ShieldAlert,
  Smartphone,
  Check,
  CheckCheck,
  Trash2,
  Video as VideoIcon,
} from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import type { AdminCallTarget } from "@/components/AdminCallModal";
import type { PreviewFileItem } from "@/components/FilePreviewModal";

const AdminCallModal = dynamic(
  () => import("@/components/AdminCallModal").then((m) => m.AdminCallModal),
  { ssr: false }
);
const FilePreviewModal = dynamic(
  () => import("@/components/FilePreviewModal").then((m) => m.FilePreviewModal),
  { ssr: false }
);
import { messagesApi, filesApi } from "@/services/api";
import { useSocket } from "@/hooks/useSocket";
import { useAuth } from "@/hooks/useAuth";
import { formatBytes, formatRelativeTime } from "@/lib/config";

type WorkspaceMode = "dm" | "broadcast" | "explorer";

export default function MessagesPage() {
  const { socket } = useSocket();
  const { admin } = useAuth();

  const [mode, setMode] = useState<WorkspaceMode>("dm");
  const [users, setUsers] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState<any>(null);

  // DM state
  const [messages, setMessages] = useState<any[]>([]);
  const [sharedFiles, setSharedFiles] = useState<any[]>([]);
  const [composer, setComposer] = useState("");
  const [sending, setSending] = useState(false);

  // Broadcast state
  const [broadcastRecipientType, setBroadcastRecipientType] = useState<"all" | "online" | "selected">("all");
  const [selectedBroadcastIds, setSelectedBroadcastIds] = useState<string[]>([]);
  const [broadcastSearch, setBroadcastSearch] = useState("");
  const [broadcastText, setBroadcastText] = useState("");
  const [broadcastFile, setBroadcastFile] = useState<any>(null);
  const [broadcasts, setBroadcasts] = useState<any[]>([]);
  const [broadcastSending, setBroadcastSending] = useState(false);

  // Conversation Explorer state
  const [personA, setPersonA] = useState("");
  const [personB, setPersonB] = useState("");
  const [explorerData, setExplorerData] = useState<any>(null);
  const [explorerLoading, setExplorerLoading] = useState(false);
  const [explorerComposer, setExplorerComposer] = useState("");

  // Calling modal & File Preview & Delete confirmation
  const [callTarget, setCallTarget] = useState<AdminCallTarget | null>(null);
  const [previewFile, setPreviewFile] = useState<PreviewFileItem | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deletingMsg, setDeletingMsg] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const broadcastFileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadUsers = useCallback(async () => {
    try {
      const res = await messagesApi.getAdminUsers(userSearch);
      const list = res.users || [];
      setUsers(list);
      const params =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      const paramUserId = params?.get("userId");
      const paramRoomId = params?.get("roomId");
      const paramMode = params?.get("mode");
      if (paramMode === "broadcast") {
        setMode("broadcast");
      }
      if (!selectedUser && list.length > 0) {
        const matched =
          (paramUserId && list.find((u: any) => u.id === paramUserId)) ||
          (paramRoomId && list.find((u: any) => u.roomId === paramRoomId)) ||
          list[0];
        setSelectedUser(matched);
      }
    } catch {
      // ignore
    }
  }, [userSearch, selectedUser]);

  const markActiveConversationRead = useCallback(
    async (roomId: string) => {
      if (!roomId) return;
      socket?.emit("message:read", { roomId });
      setUsers((prev) =>
        prev.map((u) => (u.roomId === roomId ? { ...u, unreadCount: 0 } : u))
      );
      await messagesApi.markRead(roomId).catch(() => {});
    },
    [socket]
  );

  const loadDmMessages = useCallback(
    async (roomId: string) => {
      if (!roomId) return;
      try {
        const res = await messagesApi.getMessages(roomId);
        setMessages(res.messages || []);
        setSharedFiles(res.sharedFiles || []);
        if (document.visibilityState === "visible" && document.hasFocus()) {
          await markActiveConversationRead(roomId);
        }
      } catch {
        // ignore
      }
    },
    [markActiveConversationRead]
  );

  const loadBroadcasts = useCallback(async () => {
    try {
      const res = await messagesApi.getBroadcasts();
      setBroadcasts(res.broadcasts || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadUsers();
    loadBroadcasts();
  }, [loadUsers, loadBroadcasts]);

  useEffect(() => {
    if (mode === "dm" && selectedUser?.roomId) {
      loadDmMessages(selectedUser.roomId);
      socket?.emit("room:join", { roomId: selectedUser.roomId });
    }
  }, [mode, selectedUser, loadDmMessages, socket]);

  useEffect(() => {
    if (mode !== "dm" || !selectedUser?.roomId) return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible" && document.hasFocus()) {
        markActiveConversationRead(selectedUser.roomId);
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [mode, selectedUser?.roomId, markActiveConversationRead]);

  useEffect(() => {
    if (!socket) return;
    const onNewMessage = async (msg: any) => {
      const isViewingThisRoom =
        mode === "dm" &&
        selectedUser?.roomId &&
        msg.roomId === selectedUser.roomId;

      if (isViewingThisRoom) {
        setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
        const isIncomingFromPeer = msg.senderId && msg.senderId !== admin?.id;
        if (
          isIncomingFromPeer &&
          typeof document !== "undefined" &&
          document.visibilityState === "visible" &&
          document.hasFocus()
        ) {
          await markActiveConversationRead(selectedUser.roomId);
        }
      }
      if (explorerData?.roomId && msg.roomId === explorerData.roomId) {
        setExplorerData((prev: any) =>
          prev
            ? {
                ...prev,
                messages: prev.messages.some((m: any) => m._id === msg._id)
                  ? prev.messages
                  : [...prev.messages, msg],
              }
            : prev
        );
      }
      loadUsers();
    };
    const onStatus = (st: any) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (st.messageId && m._id === st.messageId) {
            return { ...m, status: st.status, delivered: true };
          }
          if (!st.messageId && st.roomId && m.roomId === st.roomId) {
            return { ...m, status: st.status, read: st.status === "read" };
          }
          return m;
        })
      );
    };
    const onBroadcast = () => loadBroadcasts();
    const onFileNew = (fileDoc: any) => {
      if (selectedUser?.roomId && fileDoc?.roomId === selectedUser.roomId) {
        setSharedFiles((prev) =>
          prev.some((f) => f.fileId === fileDoc.fileId) ? prev : [fileDoc, ...prev]
        );
      }
    };
    const onAdminProfileUpdated = () => {
      if (mode === "dm" && selectedUser?.roomId) {
        loadDmMessages(selectedUser.roomId);
      }
      loadBroadcasts();
      loadUsers();
    };
    const onDeleted = (data: any) => {
      const deletedId = data?.messageId;
      if (!deletedId) return;
      setMessages((prev) => prev.filter((m) => m._id !== deletedId));
      setExplorerData((prev: any) =>
        prev
          ? { ...prev, messages: (prev.messages || []).filter((m: any) => m._id !== deletedId) }
          : prev
      );
      loadUsers();
    };

    socket.on("message:new", onNewMessage);
    socket.on("message:status", onStatus);
    socket.on("message:deleted", onDeleted);
    socket.on("broadcast:new", onBroadcast);
    socket.on("file:new", onFileNew);
    socket.on("admin:profile-updated", onAdminProfileUpdated);
    socket.on("device:updated", loadUsers);
    return () => {
      socket.off("message:new", onNewMessage);
      socket.off("message:status", onStatus);
      socket.off("message:deleted", onDeleted);
      socket.off("broadcast:new", onBroadcast);
      socket.off("file:new", onFileNew);
      socket.off("admin:profile-updated", onAdminProfileUpdated);
      socket.off("device:updated", loadUsers);
    };
  }, [
    socket,
    mode,
    admin?.id,
    selectedUser?.roomId,
    explorerData?.roomId,
    loadUsers,
    loadBroadcasts,
    loadDmMessages,
    markActiveConversationRead,
  ]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSendDm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composer.trim() || !selectedUser || sending) return;
    setSending(true);
    try {
      const res = await messagesApi.send({
        roomId: selectedUser.roomId,
        receiverId: selectedUser.id,
        type: "text",
        content: composer.trim(),
      });
      setComposer("");
      if (res.message) {
        setMessages((prev) =>
          prev.some((m) => m._id === res.message._id) ? prev : [...prev, res.message]
        );
      }
      loadUsers();
    } finally {
      setSending(false);
    }
  };

  const handleDmAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedUser) return;
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("roomId", selectedUser.roomId);
      fd.append("receiverId", selectedUser.id);
      const uploadRes = await filesApi.upload(fd);
      const uploaded = uploadRes.file;
      await messagesApi.send({
        roomId: selectedUser.roomId,
        receiverId: selectedUser.id,
        type: uploaded.category === "images" ? "image" : uploaded.category === "videos" ? "video" : "file",
        content: `Shared ${uploaded.originalName}`,
        fileId: uploaded.fileId,
        fileName: uploaded.originalName,
        fileSize: uploaded.size,
      });
      loadDmMessages(selectedUser.roomId);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleBroadcastAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await filesApi.upload(fd);
      setBroadcastFile(res.file);
    } finally {
      if (broadcastFileRef.current) broadcastFileRef.current.value = "";
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!broadcastText.trim() && !broadcastFile) || broadcastSending) return;
    setBroadcastSending(true);
    try {
      await messagesApi.sendBroadcast({
        content: broadcastText.trim(),
        recipientType: broadcastRecipientType,
        recipientIds: broadcastRecipientType === "selected" ? selectedBroadcastIds : [],
        fileId: broadcastFile?.fileId || "",
        fileName: broadcastFile?.originalName || "",
        fileSize: broadcastFile?.size || 0,
      });
      setBroadcastText("");
      setBroadcastFile(null);
      loadBroadcasts();
    } finally {
      setBroadcastSending(false);
    }
  };

  const handleExplore = async () => {
    if (!personA || !personB || personA === personB) return;
    setExplorerLoading(true);
    try {
      const res = await messagesApi.explore(personA, personB);
      setExplorerData(res);
      socket?.emit("room:join", { roomId: res.roomId });
    } finally {
      setExplorerLoading(false);
    }
  };

  const handleExplorerAdminSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!explorerComposer.trim() || !explorerData?.roomId) return;
    const res = await messagesApi.send({
      roomId: explorerData.roomId,
      type: "text",
      content: explorerComposer.trim(),
    });
    setExplorerComposer("");
    if (res.message) {
      setExplorerData((prev: any) => ({
        ...prev,
        messages: [...(prev?.messages || []), res.message],
      }));
    }
  };

  const recipientCount =
    broadcastRecipientType === "all"
      ? users.length
      : broadcastRecipientType === "online"
      ? users.filter((u) => u.status === "online").length
      : selectedBroadcastIds.length;

  const handleConfirmDelete = async () => {
    if (!deleteTargetId || deletingMsg) return;
    setDeletingMsg(true);
    try {
      await messagesApi.remove(deleteTargetId);
      setMessages((prev) => prev.filter((m) => m._id !== deleteTargetId));
      setExplorerData((prev: any) =>
        prev
          ? { ...prev, messages: (prev.messages || []).filter((m: any) => m._id !== deleteTargetId) }
          : prev
      );
      setDeleteTargetId(null);
      loadUsers();
    } finally {
      setDeletingMsg(false);
    }
  };

  const renderAttachment = (msg: any, isSelf: boolean) => {
    if (!msg.fileId) return null;
    const item: PreviewFileItem = {
      fileId: msg.fileId,
      originalName: msg.fileName || "Attachment",
      category: msg.type === "image" ? "images" : msg.type === "video" ? "videos" : "documents",
      size: msg.fileSize,
      uploaderName: msg.senderName,
      createdAt: msg.timestamp,
    };

    if (msg.type === "image") {
      return (
        <div className="mt-2 space-y-1.5">
          <button
            type="button"
            onClick={() => setPreviewFile(item)}
            className="block rounded-lg overflow-hidden border border-[#111111] cursor-pointer"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={filesApi.getPreviewUrl(msg.fileId)}
              alt={msg.fileName || "Image"}
              className="max-w-[220px] max-h-[160px] object-cover"
            />
          </button>
          <a
            href={filesApi.getDownloadUrl(msg.fileId, true)}
            className={`inline-flex items-center gap-1 text-[11px] font-bold underline ${
              isSelf ? "text-white/90" : "text-[#1D5CE5]"
            }`}
          >
            <Download className="w-3 h-3" /> Download
          </a>
        </div>
      );
    }

    return (
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setPreviewFile(item)}
          className={`flex-1 flex items-center gap-2 p-2 rounded-lg border text-xs font-bold text-left cursor-pointer ${
            isSelf
              ? "bg-white/15 border-white/40 text-white"
              : "bg-[#F8F7F4] border-[#111111] text-[#111111]"
          }`}
        >
          {msg.type === "video" ? (
            <VideoIcon className="w-4 h-4 shrink-0" />
          ) : (
            <FileText className="w-4 h-4 shrink-0" />
          )}
          <span className="truncate">{msg.fileName || "Attachment"}</span>
        </button>
        <a
          href={filesApi.getDownloadUrl(msg.fileId, true)}
          title="Download"
          className={`p-2 rounded-lg border ${
            isSelf ? "border-white/40 text-white" : "border-[#111111] text-[#1D5CE5] bg-white"
          }`}
        >
          <Download className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  };

  const renderTicks = (msg: any) => {
    if (msg.status === "read" || msg.read) {
      return <CheckCheck className="w-3.5 h-3.5 text-yellow-300 inline ml-1" />;
    }
    if (msg.status === "delivered" || msg.delivered) {
      return <CheckCheck className="w-3.5 h-3.5 text-white/80 inline ml-1" />;
    }
    return <Check className="w-3.5 h-3.5 text-white/75 inline ml-1" />;
  };

  return (
    <AdminShell
      fullViewport
      title="Operational Communications"
      description="Direct personal messaging, team broadcasts, and conversation inspection."
      actions={
        <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border-2 border-[#111111]">
          <button
            onClick={() => setMode("dm")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              mode === "dm" ? "bg-[#1D5CE5] text-white" : "text-[#111111] hover:bg-[#F8F7F4]"
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Personal DM
          </button>
          <button
            onClick={() => setMode("broadcast")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              mode === "broadcast" ? "bg-[#1D5CE5] text-white" : "text-[#111111] hover:bg-[#F8F7F4]"
            }`}
          >
            <Radio className="w-3.5 h-3.5" /> Broadcast
          </button>
          <button
            onClick={() => setMode("explorer")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              mode === "explorer" ? "bg-[#1D5CE5] text-white" : "text-[#111111] hover:bg-[#F8F7F4]"
            }`}
          >
            <Eye className="w-3.5 h-3.5" /> Conversation Explorer
          </button>
        </div>
      }
    >
      <div className="nexora-card overflow-hidden grid grid-cols-1 lg:grid-cols-12 lg:flex-1 lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]">
        {/* LEFT: ALL REGISTERED USERS */}
        <div className="lg:col-span-3 border-b-2 lg:border-b-0 lg:border-r-2 border-[#111111] flex flex-col min-h-0 lg:overflow-hidden bg-white">
          <div className="p-3 border-b-2 border-[#111111] space-y-2 shrink-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-zinc-600">
                All Personnel ({users.length})
              </span>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search all users..."
                className="nexora-input w-full pl-9 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-zinc-200 max-h-[360px] lg:max-h-none">
            {users.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                No registered users yet. Add users or pair field devices.
              </div>
            ) : (
              users.map((u) => {
                const isSelected = selectedUser?.id === u.id && mode === "dm";
                return (
                  <button
                    key={u.id}
                    onClick={() => {
                      setSelectedUser(u);
                      setMode("dm");
                    }}
                    className={`w-full text-left p-3 hover:bg-[#F8F7F4] transition-colors cursor-pointer flex items-start gap-2.5 ${
                      isSelected ? "bg-blue-50" : "bg-white"
                    }`}
                  >
                    <div className="relative shrink-0">
                      <div className="w-9 h-9 rounded-full bg-[#1D5CE5] text-white border border-[#111111] flex items-center justify-center font-bold text-sm">
                        {(u.name || u.username || "U").charAt(0).toUpperCase()}
                      </div>
                      <span
                        className={`w-2.5 h-2.5 rounded-full border border-white absolute -bottom-0.5 -right-0.5 ${
                          u.status === "online" ? "bg-green-500" : "bg-zinc-400"
                        }`}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-sm truncate">{u.name}</span>
                        <span className="text-[10px] text-zinc-500 shrink-0">
                          {formatRelativeTime(u.lastMessage?.timestamp || u.lastSeen)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-0.5">
                        <span className="text-xs text-zinc-600 truncate">
                          {u.lastMessage?.content || `@${u.username} • ${u.status}`}
                        </span>
                        {u.unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#1D5CE5] text-white text-[10px] font-bold">
                            {u.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* CENTER: COMMUNICATION WORKSPACE */}
        <div className="lg:col-span-6 flex flex-col min-h-0 lg:overflow-hidden bg-[#F8F7F4]">
          {mode === "dm" && (
            <>
              {!selectedUser ? (
                <div className="flex-1 flex items-center justify-center p-8 text-sm font-bold text-zinc-500">
                  Select any user from the left panel to start a Personal DM.
                </div>
              ) : (
                <>
                  <div className="p-3.5 bg-white border-b-2 border-[#111111] flex items-center justify-between gap-2 shrink-0">
                    <div>
                      <div className="font-extrabold text-sm flex items-center gap-2">
                        <span>{selectedUser.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border border-[#111111] ${
                            selectedUser.status === "online"
                              ? "bg-green-100 text-green-800"
                              : "bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {selectedUser.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-500 font-mono">
                        @{selectedUser.username} • Direct Admin Channel
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() =>
                          setCallTarget({
                            peerId: selectedUser.id,
                            peerName: selectedUser.name,
                            type: "voice",
                            roomId: selectedUser.roomId,
                          })
                        }
                        className="nexora-btn-secondary p-2"
                        title="Audio Call"
                      >
                        <Phone className="w-4 h-4 text-green-700" />
                      </button>
                      <button
                        onClick={() =>
                          setCallTarget({
                            peerId: selectedUser.id,
                            peerName: selectedUser.name,
                            type: "video",
                            roomId: selectedUser.roomId,
                          })
                        }
                        className="nexora-btn-secondary p-2"
                        title="Video Call"
                      >
                        <Video className="w-4 h-4 text-[#1D5CE5]" />
                      </button>
                      <button
                        onClick={() =>
                          setCallTarget({
                            peerId: selectedUser.id,
                            peerName: selectedUser.name,
                            type: "screen",
                            roomId: selectedUser.roomId,
                          })
                        }
                        className="nexora-btn-secondary p-2"
                        title="Share PC Screen"
                      >
                        <MonitorUp className="w-4 h-4 text-purple-700" />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 min-h-[320px] lg:min-h-0">
                    {messages.length === 0 ? (
                      <div className="text-center py-10 text-xs text-zinc-500">
                        No messages with {selectedUser.name} yet. Send a message below to initiate communication.
                      </div>
                    ) : (
                      messages.map((msg) => {
                        if (msg.type === "call_event") {
                          return (
                            <div key={msg._id} className="flex justify-center">
                              <span className="px-3 py-1 rounded-full bg-white border border-[#111111] text-[11px] font-bold text-zinc-700">
                                📞 {msg.content} • {formatRelativeTime(msg.timestamp)}
                              </span>
                            </div>
                          );
                        }
                        const isSelf = msg.senderId === admin?.id || msg.isAdminMessage;
                        return (
                          <div key={msg._id} className={`group flex flex-col ${isSelf ? "items-end" : "items-start"}`}>
                            <div className="flex items-center gap-1.5 mb-0.5 px-1">
                              <span className="text-[10px] font-bold text-zinc-500">
                                {msg.isAdminMessage ? `ADMIN (${msg.senderName})` : msg.senderName} •{" "}
                                {formatRelativeTime(msg.timestamp)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setDeleteTargetId(msg._id)}
                                title="Delete message"
                                className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-red-100 text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <div
                              className={`max-w-[80%] px-3.5 py-2.5 rounded-xl border-2 border-[#111111] text-sm ${
                                isSelf
                                  ? "bg-[#1D5CE5] text-white shadow-[2px_2px_0px_#111111]"
                                  : "bg-white text-[#111111] shadow-[2px_2px_0px_#111111]"
                              }`}
                            >
                              {msg.content && <p>{msg.content}</p>}
                              {renderAttachment(msg, isSelf)}
                              {isSelf && <div className="text-right mt-0.5">{renderTicks(msg)}</div>}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={bottomRef} />
                  </div>

                  <form onSubmit={handleSendDm} className="p-3 bg-white border-t-2 border-[#111111] flex items-center gap-2 shrink-0">
                    <input ref={fileInputRef} type="file" className="hidden" onChange={handleDmAttachment} />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="nexora-btn-secondary p-2"
                      title="Attach file"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                    <input
                      type="text"
                      value={composer}
                      onChange={(e) => setComposer(e.target.value)}
                      placeholder={`Message ${selectedUser.name} as Admin...`}
                      className="nexora-input flex-1 px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={sending || !composer.trim()}
                      className="nexora-btn-primary px-4 py-2 text-sm flex items-center gap-1.5"
                    >
                      <Send className="w-4 h-4" />
                      <span>Send</span>
                    </button>
                  </form>
                </>
              )}
            </>
          )}

          {mode === "broadcast" && (
            <div className="flex-1 min-h-0 flex flex-col p-4 space-y-4 overflow-y-auto">
              <div className="nexora-card-sm p-4 bg-white space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-base flex items-center gap-2">
                    <Radio className="w-4 h-4 text-[#1D5CE5]" /> Operational Broadcast
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-[#1D5CE5] border border-[#111111] text-xs font-bold">
                    {recipientCount} recipient(s)
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["all", "All Registered Users"],
                      ["online", "Currently Connected"],
                      ["selected", "Select Specific Users"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setBroadcastRecipientType(id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border border-[#111111] cursor-pointer ${
                        broadcastRecipientType === id ? "bg-[#1D5CE5] text-white" : "bg-[#F8F7F4]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {broadcastRecipientType === "selected" && (
                  <div className="border border-[#111111] rounded-lg p-2.5 bg-[#F8F7F4] space-y-2">
                    <input
                      type="text"
                      value={broadcastSearch}
                      onChange={(e) => setBroadcastSearch(e.target.value)}
                      placeholder="Filter recipients..."
                      className="nexora-input w-full px-2.5 py-1 text-xs"
                    />
                    <div className="max-h-28 overflow-y-auto grid grid-cols-2 gap-1.5">
                      {users
                        .filter((u) =>
                          (u.name || u.username).toLowerCase().includes(broadcastSearch.toLowerCase())
                        )
                        .map((u) => (
                          <label key={u.id} className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedBroadcastIds.includes(u.id)}
                              onChange={() =>
                                setSelectedBroadcastIds((prev) =>
                                  prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]
                                )
                              }
                            />
                            <span className="truncate">{u.name}</span>
                          </label>
                        ))}
                    </div>
                  </div>
                )}

                <form onSubmit={handleSendBroadcast} className="space-y-2.5">
                  <textarea
                    rows={3}
                    value={broadcastText}
                    onChange={(e) => setBroadcastText(e.target.value)}
                    placeholder="Type announcement for field personnel..."
                    className="nexora-input w-full p-2.5 text-sm"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        ref={broadcastFileRef}
                        type="file"
                        className="hidden"
                        onChange={handleBroadcastAttachment}
                      />
                      <button
                        type="button"
                        onClick={() => broadcastFileRef.current?.click()}
                        className="nexora-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>{broadcastFile ? broadcastFile.originalName : "Attach File"}</span>
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={broadcastSending || recipientCount === 0}
                      className="nexora-btn-primary px-4 py-1.5 text-xs flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{broadcastSending ? "Sending..." : "Send Broadcast"}</span>
                    </button>
                  </div>
                </form>
              </div>

              <div className="nexora-card-sm p-4 bg-white">
                <h4 className="font-extrabold text-sm mb-3">Broadcast History ({broadcasts.length})</h4>
                {broadcasts.length === 0 ? (
                  <p className="text-xs text-zinc-500 text-center py-4">No broadcasts sent yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {broadcasts.map((b) => (
                      <div key={b._id} className="p-3 rounded-lg border border-[#111111] bg-[#F8F7F4] text-xs space-y-1">
                        <div className="flex justify-between font-bold">
                          <span>{b.senderName} → {b.recipientIds?.length || 0} recipient(s)</span>
                          <span className="text-zinc-500">{formatRelativeTime(b.createdAt)}</span>
                        </div>
                        {b.content && <p className="text-sm font-medium text-[#111111]">{b.content}</p>}
                        {b.fileName && <div className="text-[#1D5CE5] font-bold">📎 {b.fileName}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {mode === "explorer" && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="p-3.5 bg-white border-b-2 border-[#111111] space-y-2.5 shrink-0">
                <div className="text-xs font-black uppercase text-zinc-600 flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-[#1D5CE5]" /> Conversation Explorer (Audited)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={personA}
                    onChange={(e) => setPersonA(e.target.value)}
                    className="nexora-input px-2.5 py-1.5 text-xs font-bold flex-1"
                  >
                    <option value="">Select Person A...</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>{u.name} (@{u.username})</option>
                    ))}
                  </select>
                  <span className="font-black text-xs">↔</span>
                  <select
                    value={personB}
                    onChange={(e) => setPersonB(e.target.value)}
                    className="nexora-input px-2.5 py-1.5 text-xs font-bold flex-1"
                  >
                    <option value="">Select Person B...</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>{u.name} (@{u.username})</option>
                    ))}
                  </select>
                  <button
                    onClick={handleExplore}
                    disabled={!personA || !personB || personA === personB || explorerLoading}
                    className="nexora-btn-primary px-3 py-1.5 text-xs"
                  >
                    {explorerLoading ? "Loading..." : "Inspect"}
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
                {!explorerData ? (
                  <div className="text-center py-12 text-xs text-zinc-500">
                    Select Person A and Person B above to inspect their 1-to-1 operational conversation.
                  </div>
                ) : explorerData.messages?.length === 0 ? (
                  <div className="text-center py-12 text-xs text-zinc-500">
                    No conversation history exists between these two users yet.
                  </div>
                ) : (
                  explorerData.messages.map((msg: any) => (
                    <div key={msg._id} className="group p-2.5 rounded-lg border border-[#111111] bg-white text-xs space-y-1">
                      <div className="flex items-center justify-between font-bold">
                        <span className={msg.isAdminMessage ? "text-[#1D5CE5]" : "text-[#111111]"}>
                          {msg.isAdminMessage ? `ADMIN MESSAGE (${msg.senderName})` : msg.senderName}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-zinc-500">{formatRelativeTime(msg.timestamp)}</span>
                          <button
                            type="button"
                            onClick={() => setDeleteTargetId(msg._id)}
                            title="Delete message"
                            className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-red-100 text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {msg.content && <p className="text-sm text-[#111111]">{msg.content}</p>}
                      {renderAttachment(msg, false)}
                    </div>
                  ))
                )}
              </div>

              {explorerData && (
                <form
                  onSubmit={handleExplorerAdminSend}
                  className="p-3 bg-white border-t-2 border-[#111111] flex items-center gap-2 shrink-0"
                >
                  <input
                    type="text"
                    value={explorerComposer}
                    onChange={(e) => setExplorerComposer(e.target.value)}
                    placeholder="Send clearly marked ADMIN MESSAGE into this conversation..."
                    className="nexora-input flex-1 px-3 py-2 text-xs"
                  />
                  <button type="submit" className="nexora-btn-primary px-3 py-2 text-xs">
                    Send Admin Notice
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {/* RIGHT: CONTEXTUAL DETAILS */}
        <div className="lg:col-span-3 border-t-2 lg:border-t-0 lg:border-l-2 border-[#111111] bg-white p-4 space-y-5 min-h-0 lg:overflow-y-auto">
          {mode === "explorer" && explorerData ? (
            <>
              <div>
                <h3 className="font-extrabold text-sm mb-2">Inspected Conversation</h3>
                <div className="nexora-card-sm p-3 bg-[#F8F7F4] text-xs space-y-1.5">
                  <div className="font-mono text-[11px] break-all">ID: {explorerData.roomId}</div>
                  {explorerData.participants?.map((p: any) => (
                    <div key={p.id} className="flex justify-between font-bold">
                      <span>{p.name}</span>
                      <span className={p.status === "online" ? "text-green-600" : "text-zinc-500"}>
                        ● {p.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h3 className="font-extrabold text-sm mb-2">
                  Shared Files ({explorerData.sharedFiles?.length || 0})
                </h3>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {(explorerData.sharedFiles || []).map((f: any) => (
                    <a
                      key={f.fileId}
                      href={filesApi.getDownloadUrl(f.fileId, true)}
                      className="flex items-center justify-between p-2 rounded border border-[#111111] text-xs hover:bg-[#F8F7F4]"
                    >
                      <span className="truncate font-semibold">{f.originalName}</span>
                      <Download className="w-3.5 h-3.5 text-[#1D5CE5] shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
              <div>
                <h3 className="font-extrabold text-sm mb-2">
                  Call Events ({explorerData.calls?.length || 0})
                </h3>
                <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
                  {(explorerData.calls || []).map((c: any) => (
                    <div key={c._id} className="p-2 rounded border border-zinc-300 bg-[#F8F7F4]">
                      <div className="font-bold capitalize">{c.type} • {c.status}</div>
                      <div className="text-[11px] text-zinc-500">{formatRelativeTime(c.createdAt)}</div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : selectedUser ? (
            <>
              <div>
                <h3 className="font-extrabold text-sm mb-2">Personnel Details</h3>
                <div className="nexora-card-sm p-3 bg-[#F8F7F4] text-xs space-y-1.5">
                  <div className="font-black text-sm">{selectedUser.name}</div>
                  <div className="font-mono text-[11px] text-zinc-600">ID: {selectedUser.id}</div>
                  <div className="flex justify-between pt-1">
                    <span className="text-zinc-500">Status</span>
                    <span className="font-bold capitalize">{selectedUser.status}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Last Active</span>
                    <span className="font-bold">{formatRelativeTime(selectedUser.lastSeen)}</span>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="font-extrabold text-sm mb-2 flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-[#1D5CE5]" /> Connected Device
                </h3>
                {selectedUser.device ? (
                  <div className="nexora-card-sm p-3 bg-[#F8F7F4] text-xs space-y-1">
                    <div className="font-bold">{selectedUser.device.name}</div>
                    <div>{selectedUser.device.platform}</div>
                    <div className="font-mono text-[11px]">{selectedUser.device.ipAddress}</div>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">No linked device.</p>
                )}
              </div>

              <div>
                <h3 className="font-extrabold text-sm mb-2 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-green-600" /> Shared Files ({sharedFiles.length})
                </h3>
                {sharedFiles.length === 0 ? (
                  <p className="text-xs text-zinc-500">No files shared in this DM.</p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {sharedFiles.map((f) => (
                      <a
                        key={f.fileId}
                        href={filesApi.getDownloadUrl(f.fileId, true)}
                        className="flex items-center justify-between p-2 rounded-lg border border-[#111111] hover:bg-[#F8F7F4] text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold truncate">{f.originalName}</div>
                          <div className="text-[10px] text-zinc-500">{formatBytes(f.size)}</div>
                        </div>
                        <Download className="w-3.5 h-3.5 shrink-0 text-[#1D5CE5]" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-2.5 rounded-lg border border-zinc-200 bg-[#F8F7F4] text-[11px] text-zinc-600 flex items-start gap-1.5">
                <ShieldAlert className="w-4 h-4 text-[#1D5CE5] shrink-0 mt-0.5" />
                <span>Messages sent here are tagged as official Admin communications.</span>
              </div>
            </>
          ) : (
            <p className="text-xs text-zinc-500">Select a user or conversation to view details.</p>
          )}
        </div>
      </div>

      <AdminCallModal target={callTarget} onClose={() => setCallTarget(null)} />
      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />

      {deleteTargetId && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="nexora-card w-full max-w-md p-6 bg-white">
            <h2 className="text-lg font-black mb-2">Delete Message?</h2>
            <p className="text-sm text-zinc-700 mb-5">
              Are you sure you want to permanently delete this message? This removes it from MongoDB and connected devices.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetId(null)}
                disabled={deletingMsg}
                className="nexora-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deletingMsg}
                className="px-4 py-2 rounded-lg bg-red-600 text-white border-2 border-[#111111] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {deletingMsg ? "Deleting..." : "Delete permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
