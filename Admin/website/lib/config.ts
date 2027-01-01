let _dynamicPort: number | null = null;
let _runtimeResolved = false;
let _runtimePromise: Promise<void> | null = null;

function resolveBackendUrl(envUrl: string | undefined): string {
  const port = _dynamicPort || 5000;
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host && (!envUrl || envUrl.includes("localhost") || envUrl.includes("127.0.0.1"))) {
      return `http://${host}:${port}`;
    }
  }
  if (_dynamicPort && envUrl) {
    return envUrl.replace(/:\d+$/, `:${_dynamicPort}`);
  }
  return envUrl || `http://localhost:${port}`;
}

export async function ensureRuntimeServerConfig(): Promise<void> {
  if (typeof window === "undefined" || _runtimeResolved) return;
  if (_runtimePromise) return _runtimePromise;
  _runtimePromise = (async () => {
    try {
      const res = await fetch("/api/runtime-server", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data?.port && Number(data.port) > 0) {
          _dynamicPort = Number(data.port);
        }
      }
    } catch {
      // Keep default port 5000 if route unavailable
    } finally {
      _runtimeResolved = true;
      _runtimePromise = null;
    }
  })();
  return _runtimePromise;
}

export function getApiBaseUrl(): string {
  return resolveBackendUrl(process.env.NEXT_PUBLIC_API_URL);
}

export function getSocketBaseUrl(): string {
  return resolveBackendUrl(process.env.NEXT_PUBLIC_SOCKET_URL);
}

export const API_BASE_URL = resolveBackendUrl(process.env.NEXT_PUBLIC_API_URL);

export const SOCKET_BASE_URL = resolveBackendUrl(process.env.NEXT_PUBLIC_SOCKET_URL);

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val.toFixed(val >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatUptime(seconds: number): string {
  if (!seconds || seconds < 0) return "0m";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m ${Math.floor(seconds % 60)}s`;
}

export function formatRelativeTime(dateInput?: string | Date | null): string {
  if (!dateInput) return "Never";
  const date = new Date(dateInput);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 10) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
