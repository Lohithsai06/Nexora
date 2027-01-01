"use client";

import React, { useEffect, useRef } from "react";
import type LType from "leaflet";
import { API_BASE_URL } from "@/lib/config";

export interface MapMember {
  userId: string;
  name: string;
  teamName: string;
  operationName: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  locationStatus: "live" | "stale" | "last_known" | "unavailable";
  connectionState: string;
  checkInOverdue: boolean;
  activeEmergency: any;
}

export interface HistoryPoint {
  locationId: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  capturedAt: string;
  source: string;
}

export function LeafletMap({
  members,
  selectedUserId,
  onSelectMember,
  operation,
  adminLocation = null,
  historyPoints = [],
  onMapClick,
}: {
  members: MapMember[];
  selectedUserId: string | null;
  onSelectMember: (userId: string) => void;
  operation: any;
  adminLocation?: any;
  historyPoints?: HistoryPoint[];
  onMapClick?: (lat: number, lng: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LType.Map | null>(null);
  const leafletRef = useRef<typeof LType | null>(null);
  const layersRef = useRef<LType.LayerGroup | null>(null);
  const tileLayerRef = useRef<LType.TileLayer | null>(null);
  const hasCenteredRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      if (!containerRef.current || mapRef.current) return;
      const L = (await import("leaflet")).default;
      // Load leaflet CSS dynamically on client
      if (!document.getElementById("leaflet-css")) {
        const link = document.createElement("link");
        link.id = "leaflet-css";
        link.rel = "stylesheet";
        link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
        document.head.appendChild(link);
      }

      if (cancelled || !containerRef.current) return;
      leafletRef.current = L;

      const map = L.map(containerRef.current, {
        center: [20, 0],
        zoom: 2,
      });
      mapRef.current = map;
      layersRef.current = L.layerGroup().addTo(map);

      const regionId = operation?.offlineMapRegion?.regionId;
      const hasOffline = regionId && (operation?.offlineMapRegion?.tileCount || 0) > 0;
      const tileUrl = hasOffline
        ? `${API_BASE_URL}/api/maps/tiles/${encodeURIComponent(regionId)}/{z}/{x}/{y}.png`
        : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

      tileLayerRef.current = L.tileLayer(tileUrl, {
        maxZoom: 18,
        attribution: hasOffline ? "NEXORA Local Offline Cache" : "© OpenStreetMap",
      }).addTo(map);
    };

    init();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layersRef.current = null;
        tileLayerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update tile source if operation offline region changes
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    const regionId = operation?.offlineMapRegion?.regionId;
    const hasOffline = regionId && (operation?.offlineMapRegion?.tileCount || 0) > 0;
    const tileUrl = hasOffline
      ? `${API_BASE_URL}/api/maps/tiles/${encodeURIComponent(regionId)}/{z}/{x}/{y}.png`
      : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    tileLayerRef.current = L.tileLayer(tileUrl, {
      maxZoom: 18,
      attribution: hasOffline ? "NEXORA Local Offline Cache" : "© OpenStreetMap",
    }).addTo(map);
  }, [operation?.offlineMapRegion?.regionId, operation?.offlineMapRegion?.tileCount]);

  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handler = (e: LType.LeafletMouseEvent) => {
      onMapClickRef.current?.(e.latlng.lat, e.latlng.lng);
    };
    map.on("click", handler);
    return () => {
      map.off("click", handler);
    };
  }, []);

  // Render markers, base station, routes, and history without resetting user zoom/pan
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const group = layersRef.current;
    if (!L || !map || !group) return;

    group.clearLayers();
    const boundsPoints: [number, number][] = [];

    // Admin / NEXORA Base Station Location
    if (
      adminLocation &&
      typeof adminLocation.latitude === "number" &&
      typeof adminLocation.longitude === "number"
    ) {
      boundsPoints.push([adminLocation.latitude, adminLocation.longitude]);
      const srcLabel = adminLocation.source === "gps" ? "GPS" : "Manual";
      const adminIcon = L.divIcon({
        className: "",
        html: `<div style="background:#111111;color:#FBBF24;border:2px solid #FBBF24;border-radius:10px;padding:3px 8px;font-size:11px;font-weight:900;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);">🛡 ${adminLocation.adminName || "Admin"} (${srcLabel})</div>`,
      });
      L.marker([adminLocation.latitude, adminLocation.longitude], {
        icon: adminIcon,
        zIndexOffset: 200,
      }).addTo(group);

      if (typeof adminLocation.accuracy === "number" && adminLocation.accuracy > 0) {
        L.circle([adminLocation.latitude, adminLocation.longitude], {
          radius: adminLocation.accuracy,
          color: "#F59E0B",
          fillColor: "#F59E0B",
          fillOpacity: 0.08,
          dashArray: "4 4",
          weight: 1.5,
        }).addTo(group);
      }
    }

    // Base station
    const baseLat = operation?.baseStation?.latitude;
    const baseLng = operation?.baseStation?.longitude;
    if (typeof baseLat === "number" && typeof baseLng === "number") {
      boundsPoints.push([baseLat, baseLng]);
      const baseIcon = L.divIcon({
        className: "",
        html: `<div style="background:#1D5CE5;color:#fff;border:2px solid #111;border-radius:8px;padding:3px 7px;font-size:11px;font-weight:800;white-space:nowrap;">⚑ ${operation.baseStation.name || "Base"}</div>`,
      });
      L.marker([baseLat, baseLng], { icon: baseIcon }).addTo(group);
    }

    // Checkpoints
    for (const cp of operation?.checkpoints || []) {
      if (typeof cp.latitude === "number" && typeof cp.longitude === "number") {
        const cpIcon = L.divIcon({
          className: "",
          html: `<div style="background:#7C3AED;color:#fff;border:2px solid #111;border-radius:999px;padding:2px 6px;font-size:10px;font-weight:700;white-space:nowrap;">◆ ${cp.name}</div>`,
        });
        L.marker([cp.latitude, cp.longitude], { icon: cpIcon }).addTo(group);
      }
    }

    // Planned routes (dashed blue)
    for (const r of operation?.plannedRoutes || []) {
      const pts = (r.points || []).map((p: any) => [p.lat, p.lng] as [number, number]);
      if (pts.length >= 2) {
        L.polyline(pts, { color: "#1D5CE5", weight: 3, dashArray: "6 6", opacity: 0.7 }).addTo(group);
      }
    }

    // Historical GPS track (separate live vs gap intervals)
    for (let i = 1; i < historyPoints.length; i += 1) {
      const prev = historyPoints[i - 1];
      const curr = historyPoints[i];
      const gapMs = new Date(curr.capturedAt).getTime() - new Date(prev.capturedAt).getTime();
      const isGap = gapMs > 120000 || curr.source === "offline_sync";
      L.polyline(
        [
          [prev.latitude, prev.longitude],
          [curr.latitude, curr.longitude],
        ],
        {
          color: isGap ? "#D97706" : "#16A34A",
          weight: 3,
          dashArray: isGap ? "5 7" : undefined,
        }
      ).addTo(group);
    }

    // Members
    for (const m of members) {
      if (typeof m.latitude !== "number" || typeof m.longitude !== "number") continue;
      boundsPoints.push([m.latitude, m.longitude]);

      const isEmergency = Boolean(m.activeEmergency);
      const isLive = m.locationStatus === "live";
      const bg = isEmergency ? "#DC2626" : isLive ? "#16A34A" : "#D97706";
      const ring = m.userId === selectedUserId ? "box-shadow:0 0 0 4px rgba(29,92,229,0.45);" : "";
      const initials = (m.name || "U").slice(0, 2).toUpperCase();

      const icon = L.divIcon({
        className: "",
        html: `<div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;">
          <div style="width:32px;height:32px;border-radius:999px;background:${bg};color:#fff;border:2px solid #111;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;${ring}">${isEmergency ? "SOS" : initials}</div>
          <div style="margin-top:2px;background:#fff;color:#111;border:1px solid #111;border-radius:4px;padding:1px 5px;font-size:10px;font-weight:700;white-space:nowrap;">${m.name}</div>
        </div>`,
        iconSize: [40, 46],
        iconAnchor: [20, 16],
      });

      const marker = L.marker([m.latitude, m.longitude], {
        icon,
        zIndexOffset: isEmergency ? 1000 : m.userId === selectedUserId ? 800 : 500,
      }).addTo(group);
      marker.on("click", () => onSelectMember(m.userId));

      if (m.userId === selectedUserId && typeof m.accuracy === "number" && m.accuracy > 0) {
        L.circle([m.latitude, m.longitude], {
          radius: m.accuracy,
          color: bg,
          fillColor: bg,
          fillOpacity: 0.14,
          weight: 1.5,
        }).addTo(group);
      }

      // Render original emergency snapshot accuracy & marker if active emergency has its own coordinates
      if (
        isEmergency &&
        typeof m.activeEmergency?.latitude === "number" &&
        typeof m.activeEmergency?.longitude === "number"
      ) {
        const eAcc = typeof m.activeEmergency.accuracy === "number" ? m.activeEmergency.accuracy : 25;
        L.circle([m.activeEmergency.latitude, m.activeEmergency.longitude], {
          radius: eAcc,
          color: "#DC2626",
          fillColor: "#DC2626",
          fillOpacity: 0.16,
          weight: 1.5,
        }).addTo(group);
      }
    }

    if (!hasCenteredRef.current && boundsPoints.length > 0) {
      hasCenteredRef.current = true;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 15);
      } else {
        map.fitBounds(boundsPoints, { padding: [40, 40], maxZoom: 15 });
      }
    }
  }, [members, selectedUserId, operation, adminLocation, historyPoints, onSelectMember]);

  return <div ref={containerRef} className="w-full h-full min-h-[420px] rounded-xl z-0" />;
}
