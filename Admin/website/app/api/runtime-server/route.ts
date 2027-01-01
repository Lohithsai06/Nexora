import { connection, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

export async function GET() {
  await connection();
  const runtimePath = path.resolve(process.cwd(), "../server/.nexora-runtime.json");

  try {
    if (!fs.existsSync(runtimePath)) {
      return NextResponse.json(
        {
          ok: false,
          error: "NEXORA backend runtime configuration file not found. Ensure the central server is running.",
        },
        { status: 503, headers: NO_CACHE_HEADERS }
      );
    }

    const raw = fs.readFileSync(runtimePath, "utf8");
    const data = JSON.parse(raw);

    if (!data || !data.ip || !data.port) {
      return NextResponse.json(
        {
          ok: false,
          error: "NEXORA backend runtime configuration is incomplete.",
        },
        { status: 503, headers: NO_CACHE_HEADERS }
      );
    }

    const port = Number(data.port);
    const ip = String(data.ip);
    const host = String(data.host || ip);
    const apiUrl = String(data.apiUrl || `http://${ip}:${port}`);
    const socketUrl = String(data.socketUrl || apiUrl);

    return NextResponse.json(
      {
        ok: true,
        serverId: String(data.serverId || ""),
        host,
        ip,
        port,
        apiUrl,
        socketUrl,
        updatedAt: String(data.updatedAt || ""),
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read runtime configuration";
    return NextResponse.json(
      {
        ok: false,
        error: `Failed to read NEXORA backend runtime configuration: ${message}`,
      },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
