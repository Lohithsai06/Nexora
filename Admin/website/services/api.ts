import { getApiBaseUrl, ensureRuntimeServerConfig } from "@/lib/config";

const TOKEN_KEY = "nexora_admin_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

const inflightGets = new Map<string, Promise<any>>();

async function request<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  await ensureRuntimeServerConfig();
  const token = getStoredToken();
  const method = (options.method || "GET").toUpperCase();
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}${path}`;
  const dedupeKey = method === "GET" ? `${url}::${token || ""}` : "";

  if (dedupeKey && inflightGets.has(dedupeKey)) {
    return inflightGets.get(dedupeKey) as Promise<T>;
  }

  const exec = (async () => {
    const headers = new Headers(options.headers || {});

    if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const res = await fetch(url, {
      ...options,
      headers,
    });

    const data = await res.json().catch(() => ({}));

    if (res.status === 401 && typeof window !== "undefined" && !path.includes("/auth/admin/login")) {
      setStoredToken(null);
      if (window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    }

    if (!res.ok) {
      throw new Error(data.message || `Request failed (${res.status})`);
    }

    return data as T;
  })();

  if (dedupeKey) {
    inflightGets.set(dedupeKey, exec);
    exec.finally(() => inflightGets.delete(dedupeKey));
  }

  return exec;
}

export const authApi = {
  login: (email: string, password: string) =>
    request<{ success: boolean; token: string; admin: any }>("/api/auth/admin/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<{ success: boolean; admin: any }>("/api/auth/admin/me"),
  updateProfile: (name: string) =>
    request<{ success: boolean; admin: any }>("/api/auth/admin/profile", {
      method: "PUT",
      body: JSON.stringify({ name }),
    }),
  logout: () => request("/api/auth/admin/logout", { method: "POST" }),
};

export const dashboardApi = {
  getOverview: () => request<any>("/api/dashboard/overview"),
};

export const radarApi = {
  getDevices: () => request<any>("/api/radar/devices"),
  scan: () => request<any>("/api/radar/scan", { method: "POST" }),
};

export const devicesApi = {
  list: (params?: { search?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set("search", params.search);
    if (params?.status) qs.set("status", params.status);
    return request<any>(`/api/devices?${qs.toString()}`);
  },
  get: (id: string) => request<any>(`/api/devices/${id}`),
  revoke: (id: string) => request<any>(`/api/devices/${id}/revoke`, { method: "POST" }),
  remove: (id: string) => request<any>(`/api/devices/${id}`, { method: "DELETE" }),
};

export const pairingApi = {
  getCurrent: () => request<any>("/api/pairing/current"),
  generate: () => request<any>("/api/pairing/generate", { method: "POST" }),
  getRequests: () => request<any>("/api/pairing/requests"),
  approve: (id: string) => request<any>(`/api/pairing/${id}/approve`, { method: "POST" }),
  reject: (id: string) => request<any>(`/api/pairing/${id}/reject`, { method: "POST" }),
};

export const messagesApi = {
  getAdminUsers: (search?: string) =>
    request<any>(`/api/messages/users${search ? `?search=${encodeURIComponent(search)}` : ""}`),
  explore: (userA: string, userB: string) =>
    request<any>(`/api/messages/explore?userA=${encodeURIComponent(userA)}&userB=${encodeURIComponent(userB)}`),
  getBroadcasts: () => request<any>("/api/messages/broadcasts"),
  sendBroadcast: (payload: {
    content: string;
    recipientType: "all" | "online" | "selected";
    recipientIds?: string[];
    fileId?: string;
    fileName?: string;
    fileSize?: number;
  }) =>
    request<any>("/api/messages/broadcast", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getConversations: (params?: { filter?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.filter) qs.set("filter", params.filter);
    if (params?.search) qs.set("search", params.search);
    return request<any>(`/api/messages/conversations?${qs.toString()}`);
  },
  getMessages: (roomId: string, page = 1) =>
    request<any>(`/api/messages/conversation/${encodeURIComponent(roomId)}?page=${page}`),
  send: (payload: {
    roomId?: string;
    receiverId?: string;
    type?: string;
    content?: string;
    fileId?: string;
    fileName?: string;
    fileSize?: number;
    fileUrl?: string;
  }) =>
    request<any>("/api/messages/send", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  markRead: (roomId: string) =>
    request<any>(`/api/messages/conversation/${encodeURIComponent(roomId)}/read`, {
      method: "POST",
    }),
  remove: (id: string) => request<any>(`/api/messages/${id}`, { method: "DELETE" }),
};

export const filesApi = {
  list: (params?: { category?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set("category", params.category);
    if (params?.search) qs.set("search", params.search);
    return request<any>(`/api/files?${qs.toString()}`);
  },
  upload: (formData: FormData) =>
    request<any>("/api/files/upload", {
      method: "POST",
      body: formData,
    }),
  getPreviewUrl: (fileId: string) => {
    const token = getStoredToken();
    return `${getApiBaseUrl()}/api/files/${fileId}/download?download=false&token=${encodeURIComponent(token || "")}`;
  },
  getDownloadUrl: (fileId: string, download = true) => {
    const token = getStoredToken();
    return `${getApiBaseUrl()}/api/files/${fileId}/download?download=${download}&token=${encodeURIComponent(token || "")}`;
  },
  remove: (fileId: string) => request<any>(`/api/files/${fileId}`, { method: "DELETE" }),
};

export const callsApi = {
  list: (params?: { type?: string; status?: string; days?: string }) => {
    const qs = new URLSearchParams();
    if (params?.type) qs.set("type", params.type);
    if (params?.status) qs.set("status", params.status);
    if (params?.days) qs.set("days", params.days);
    return request<any>(`/api/calls?${qs.toString()}`);
  },
  active: () => request<any>("/api/calls/active"),
};

export const usersApi = {
  list: (params?: { search?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set("search", params.search);
    if (params?.status) qs.set("status", params.status);
    return request<any>(`/api/users?${qs.toString()}`);
  },
  details: (id: string) => request<any>(`/api/users/${id}`),
  create: (payload: { username: string; name: string; email?: string; password: string; role?: string }) =>
    request<any>("/api/users", { method: "POST", body: JSON.stringify(payload) }),
  toggleActive: (id: string) => request<any>(`/api/users/${id}/toggle-active`, { method: "PATCH" }),
  remove: (id: string) => request<any>(`/api/users/${id}`, { method: "DELETE" }),
};

export const groupsApi = {
  list: (search?: string) =>
    request<any>(`/api/groups${search ? `?search=${encodeURIComponent(search)}` : ""}`),
  create: (payload: { name: string; description?: string; memberIds?: string[] }) =>
    request<any>("/api/groups", { method: "POST", body: JSON.stringify(payload) }),
  update: (id: string, payload: { name?: string; description?: string; permissions?: any }) =>
    request<any>(`/api/groups/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  addMember: (id: string, userId: string) =>
    request<any>(`/api/groups/${id}/members`, { method: "POST", body: JSON.stringify({ userId }) }),
  removeMember: (id: string, userId: string) =>
    request<any>(`/api/groups/${id}/members/${userId}`, { method: "DELETE" }),
  remove: (id: string) => request<any>(`/api/groups/${id}`, { method: "DELETE" }),
};

export const analyticsApi = {
  get: () => request<any>("/api/analytics"),
};

export const activityApi = {
  list: (params?: { category?: string; status?: string; search?: string; page?: number }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set("category", params.category);
    if (params?.status) qs.set("status", params.status);
    if (params?.search) qs.set("search", params.search);
    if (params?.page) qs.set("page", String(params.page));
    return request<any>(`/api/activity-logs?${qs.toString()}`);
  },
};

export const settingsApi = {
  get: () => request<any>("/api/settings"),
  update: (payload: any) =>
    request<any>("/api/settings", { method: "PUT", body: JSON.stringify(payload) }),
};

export const systemApi = {
  restart: () => request<{ success: boolean; restarting: boolean; message: string }>("/api/system/restart", {
    method: "POST",
  }),
  health: async () => {
    await ensureRuntimeServerConfig();
    const res = await fetch(`${getApiBaseUrl()}/health`, { cache: "no-store" });
    if (!res.ok) throw new Error(`Health check failed (${res.status})`);
    return res.json();
  },
};

export const notificationsApi = {
  list: () => request<any>("/api/notifications"),
  markRead: (id: string) => request<any>(`/api/notifications/${id}/read`, { method: "PATCH" }),
  markAllRead: () => request<any>("/api/notifications/read-all", { method: "POST" }),
  remove: (id: string) => request<any>(`/api/notifications/${encodeURIComponent(id)}`, { method: "DELETE" }),
  clear: () => request<any>("/api/notifications", { method: "DELETE" }),
};

export const operationsApi = {
  list: () => request<any>("/api/operations"),
  create: (payload: any) =>
    request<any>("/api/operations", { method: "POST", body: JSON.stringify(payload) }),
  update: (operationId: string, payload: any) =>
    request<any>(`/api/operations/${encodeURIComponent(operationId)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  remove: (operationId: string) =>
    request<any>(`/api/operations/${encodeURIComponent(operationId)}`, { method: "DELETE" }),
  createTeam: (operationId: string, payload: any) =>
    request<any>(`/api/operations/${encodeURIComponent(operationId)}/teams`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTeam: (operationId: string, teamId: string, payload: any) =>
    request<any>(`/api/operations/${encodeURIComponent(operationId)}/teams/${encodeURIComponent(teamId)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};

export const locationsApi = {
  live: (params?: { operationId?: string; teamId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.operationId) qs.set("operationId", params.operationId);
    if (params?.teamId) qs.set("teamId", params.teamId);
    return request<any>(`/api/locations/live?${qs.toString()}`);
  },
  history: (userId: string, operationId = "") =>
    request<any>(
      `/api/locations/history/${encodeURIComponent(userId)}${
        operationId ? `?operationId=${encodeURIComponent(operationId)}` : ""
      }`
    ),
  getAdminLocation: () => request<any>("/api/locations/admin"),
  updateAdminLocation: (payload: {
    latitude: number;
    longitude: number;
    accuracy?: number | null;
    source: "gps" | "manual";
    label?: string;
    capturedAt?: string;
    force?: boolean;
  }) => request<any>("/api/locations/admin", { method: "PUT", body: JSON.stringify(payload) }),
  clearAdminLocation: () => request<any>("/api/locations/admin", { method: "DELETE" }),
};

export const emergenciesApi = {
  list: (status = "all") => request<any>(`/api/emergencies?status=${encodeURIComponent(status)}`),
  action: (emergencyId: string, payload: { action: string; note?: string; responderId?: string; responderName?: string }) =>
    request<any>(`/api/emergencies/${encodeURIComponent(emergencyId)}/action`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
};

export const checkInsApi = {
  list: (operationId = "") =>
    request<any>(`/api/checkins${operationId ? `?operationId=${encodeURIComponent(operationId)}` : ""}`),
  acknowledge: (checkInId: string) =>
    request<any>(`/api/checkins/${encodeURIComponent(checkInId)}/acknowledge`, {
      method: "PATCH",
    }),
};

export const mapsApi = {
  prepareRegion: (payload: {
    operationId: string;
    name: string;
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
    minZoom?: number;
    maxZoom?: number;
  }) => request<any>("/api/maps/regions/prepare", { method: "POST", body: JSON.stringify(payload) }),
};
