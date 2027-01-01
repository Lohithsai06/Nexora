"use client";

import React, { useState } from "react";
import { X, Download, ZoomIn, ZoomOut, RotateCcw, FileText } from "lucide-react";
import { filesApi } from "@/services/api";
import { formatBytes, formatRelativeTime } from "@/lib/config";

export interface PreviewFileItem {
  fileId: string;
  originalName: string;
  mimeType?: string;
  category?: string;
  size?: number;
  uploaderName?: string;
  createdAt?: string;
}

export function FilePreviewModal({
  file,
  onClose,
}: {
  file: PreviewFileItem | null;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [mediaError, setMediaError] = useState("");

  if (!file) return null;

  const lower = (file.originalName || "").toLowerCase();
  const mime = (file.mimeType || "").toLowerCase();
  const isImage =
    file.category === "images" ||
    mime.startsWith("image/") ||
    /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(lower);
  const isVideo =
    file.category === "videos" ||
    mime.startsWith("video/") ||
    /\.(mp4|webm|mov|mkv)$/.test(lower);
  const isPdf = mime === "application/pdf" || lower.endsWith(".pdf");

  const previewUrl = filesApi.getPreviewUrl(file.fileId);
  const downloadUrl = filesApi.getDownloadUrl(file.fileId, true);

  const handleWheel = (e: React.WheelEvent) => {
    if (!isImage) return;
    e.preventDefault();
    setZoom((z) => Math.min(4, Math.max(0.5, Number((z + (e.deltaY < 0 ? 0.25 : -0.25)).toFixed(2)))));
  };

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
      <div className="nexora-card w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden bg-white">
        {/* Header */}
        <div className="px-4 py-3 border-b-2 border-[#111111] bg-[#F8F7F4] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-black text-sm truncate">{file.originalName}</div>
            <div className="text-[11px] text-zinc-600 font-semibold">
              {file.uploaderName ? `By ${file.uploaderName} • ` : ""}
              {file.size ? `${formatBytes(file.size)} • ` : ""}
              {file.mimeType || file.category || "File"}
              {file.createdAt ? ` • ${formatRelativeTime(file.createdAt)}` : ""}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isImage && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(4, z + 0.25))}
                  className="nexora-btn-secondary p-2"
                  title="Zoom in"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                  className="nexora-btn-secondary p-2"
                  title="Zoom out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="nexora-btn-secondary p-2"
                  title="Reset view"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </>
            )}

            <a
              href={downloadUrl}
              className="nexora-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5"
              title="Download file"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="nexora-btn-secondary p-2"
              title="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div
          className="flex-1 bg-zinc-900/95 flex items-center justify-center overflow-hidden min-h-[420px] relative select-none"
          onWheel={handleWheel}
          onMouseDown={(e) => {
            if (!isImage || zoom <= 1) return;
            setDragging(true);
            setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
          }}
          onMouseMove={(e) => {
            if (!dragging) return;
            setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
          }}
          onMouseUp={() => setDragging(false)}
          onMouseLeave={() => setDragging(false)}
        >
          {mediaError ? (
            <div className="p-8 text-center text-white space-y-3">
              <p className="text-sm font-bold">{mediaError}</p>
              <a href={downloadUrl} className="nexora-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5">
                <Download className="w-4 h-4" /> Download Instead
              </a>
            </div>
          ) : isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt={file.originalName}
              draggable={false}
              onError={() => setMediaError("Could not load image preview.")}
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                cursor: zoom > 1 ? (dragging ? "grabbing" : "grab") : "default",
              }}
              className="max-h-[75vh] max-w-full object-contain transition-transform duration-75"
            />
          ) : isVideo ? (
            <video
              src={previewUrl}
              controls
              playsInline
              onError={() => setMediaError("Could not play this video format in browser.")}
              className="max-h-[75vh] max-w-full"
            />
          ) : isPdf ? (
            <iframe
              src={previewUrl}
              title={file.originalName}
              className="w-full h-[75vh] bg-white border-0"
            />
          ) : (
            <div className="p-8 bg-white rounded-xl border-2 border-[#111111] max-w-md text-center space-y-3">
              <FileText className="w-12 h-12 mx-auto text-[#1D5CE5]" />
              <div className="font-black text-base">{file.originalName}</div>
              <p className="text-xs text-zinc-600">
                In-browser preview is not supported for this file format ({file.mimeType || "binary"}).
              </p>
              <a
                href={downloadUrl}
                className="nexora-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" /> Download File
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
