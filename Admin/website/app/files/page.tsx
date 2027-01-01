"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import { Upload, Search, Download, Trash2, FileText, Video, Folder, Eye } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import type { PreviewFileItem } from "@/components/FilePreviewModal";

const FilePreviewModal = dynamic(
  () => import("@/components/FilePreviewModal").then((m) => m.FilePreviewModal),
  { ssr: false }
);
import { filesApi } from "@/services/api";
import { useSocket } from "@/hooks/useSocket";
import { formatBytes, formatRelativeTime } from "@/lib/config";

const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "documents", label: "Documents" },
  { id: "images", label: "Images" },
  { id: "videos", label: "Videos" },
  { id: "others", label: "Others" },
];

export default function FilesPage() {
  const { socket } = useSocket();
  const [files, setFiles] = useState<any[]>([]);
  const [stats, setStats] = useState({ totalFiles: 0, totalBytes: 0 });
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [previewFile, setPreviewFile] = useState<PreviewFileItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadFiles = useCallback(async () => {
    try {
      const res = await filesApi.list({ category, search });
      setFiles(res.files || []);
      setStats(res.stats || { totalFiles: 0, totalBytes: 0 });
    } catch {
      // ignore
    }
  }, [category, search]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  useEffect(() => {
    const targetFileId =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("fileId")
        : null;
    if (!targetFileId || files.length === 0) return;
    const found = files.find((f) => f.fileId === targetFileId);
    if (found) {
      setPreviewFile({
        fileId: found.fileId,
        originalName: found.originalName,
        mimeType: found.mimeType,
        category: found.category,
        size: found.size,
        uploaderName: found.uploaderName,
      });
    }
  }, [files]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => loadFiles();
    socket.on("file:new", refresh);
    socket.on("file:deleted", refresh);
    socket.on("admin:profile-updated", refresh);
    return () => {
      socket.off("file:new", refresh);
      socket.off("file:deleted", refresh);
      socket.off("admin:profile-updated", refresh);
    };
  }, [socket, loadFiles]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      await filesApi.upload(fd);
      await loadFiles();
    } catch (err: any) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDelete = async (fileId: string) => {
    try {
      await filesApi.remove(fileId);
      loadFiles();
    } catch {
      // ignore
    }
  };

  const renderThumb = (file: any) => {
    if (file.category === "images") {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={filesApi.getPreviewUrl(file.fileId)}
          alt={file.originalName}
          className="w-9 h-9 rounded-lg object-cover border border-[#111111] shrink-0"
        />
      );
    }
    if (file.category === "videos") {
      return (
        <div className="w-9 h-9 rounded-lg bg-red-100 border border-[#111111] flex items-center justify-center shrink-0">
          <Video className="w-4 h-4 text-red-600" />
        </div>
      );
    }
    if (file.category === "documents") {
      return (
        <div className="w-9 h-9 rounded-lg bg-blue-100 border border-[#111111] flex items-center justify-center shrink-0">
          <FileText className="w-4 h-4 text-[#1D5CE5]" />
        </div>
      );
    }
    return (
      <div className="w-9 h-9 rounded-lg bg-yellow-100 border border-[#111111] flex items-center justify-center shrink-0">
        <Folder className="w-4 h-4 text-yellow-700" />
      </div>
    );
  };

  return (
    <AdminShell
      title="Files"
      description="Shared files and local transfer activities. Click any file to preview."
      actions={
        <>
          <input ref={fileInputRef} type="file" className="hidden" onChange={handleUpload} />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="nexora-btn-primary px-3.5 py-2 text-xs flex items-center gap-1.5"
          >
            <Upload className="w-4 h-4" />
            <span>{uploading ? "Uploading..." : "Upload File"}</span>
          </button>
        </>
      }
    >
      {error && (
        <div className="mb-4 nexora-card p-3 bg-red-50 text-red-800 text-xs font-bold">{error}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        <div className="nexora-card p-4">
          <div className="text-xs font-bold text-zinc-600">Total Shared Files</div>
          <div className="text-2xl font-black mt-1">{stats.totalFiles}</div>
        </div>
        <div className="nexora-card p-4">
          <div className="text-xs font-bold text-zinc-600">Local Storage Used</div>
          <div className="text-2xl font-black mt-1">{formatBytes(stats.totalBytes)}</div>
        </div>
      </div>

      <div className="nexora-card p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setCategory(c.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border-2 border-[#111111] cursor-pointer ${
                  category === c.id ? "bg-[#1D5CE5] text-white" : "bg-[#F8F7F4] text-[#111111]"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search files..."
              className="nexora-input w-full pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b-2 border-[#111111] text-xs uppercase text-zinc-600">
                <th className="py-2.5 pr-3">File</th>
                <th className="py-2.5 pr-3">Type</th>
                <th className="py-2.5 pr-3">Sender</th>
                <th className="py-2.5 pr-3">Size</th>
                <th className="py-2.5 pr-3">Uploaded</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {files.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-zinc-500">
                    No files shared yet. Click &ldquo;Upload File&rdquo; to share a file on the local network.
                  </td>
                </tr>
              ) : (
                files.map((file) => (
                  <tr key={file.fileId} className="hover:bg-[#F8F7F4]">
                    <td className="py-3 pr-3">
                      <button
                        type="button"
                        onClick={() => setPreviewFile(file)}
                        className="flex items-center gap-2.5 font-bold text-left hover:text-[#1D5CE5] cursor-pointer"
                      >
                        {renderThumb(file)}
                        <span className="truncate max-w-xs">{file.originalName}</span>
                      </button>
                    </td>
                    <td className="py-3 pr-3 text-xs font-mono text-zinc-600">{file.mimeType || file.category}</td>
                    <td className="py-3 pr-3 font-semibold">{file.uploaderName || "Field User"}</td>
                    <td className="py-3 pr-3 font-mono text-xs">{formatBytes(file.size)}</td>
                    <td className="py-3 pr-3 text-xs text-zinc-600">{formatRelativeTime(file.createdAt)}</td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewFile(file)}
                          title="Preview"
                          className="p-1.5 rounded border border-[#111111] bg-white hover:bg-blue-50 text-[#1D5CE5] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <a
                          href={filesApi.getDownloadUrl(file.fileId, true)}
                          title="Download"
                          className="p-1.5 rounded border border-[#111111] bg-white hover:bg-blue-50 text-[#1D5CE5]"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        <button
                          onClick={() => handleDelete(file.fileId)}
                          title="Delete"
                          className="p-1.5 rounded border border-[#111111] bg-white hover:bg-red-100 text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </AdminShell>
  );
}
