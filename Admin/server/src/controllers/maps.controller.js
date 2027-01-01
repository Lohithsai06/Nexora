const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { v4: uuidv4 } = require('uuid');
const Operation = require('../models/Operation');
const config = require('../config/env');
const { logActivity } = require('../services/activity.service');

const TILES_ROOT = path.resolve(config.uploadDir, 'map_tiles');
if (!fs.existsSync(TILES_ROOT)) {
  fs.mkdirSync(TILES_ROOT, { recursive: true });
}

function latLngToTile(lat, lng, zoom) {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return {
    x: Math.max(0, Math.min(n - 1, x)),
    y: Math.max(0, Math.min(n - 1, y)),
  };
}

function downloadTileBuffer(url) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    const req = client.get(
      url,
      { headers: { 'User-Agent': 'NEXORA-FieldOps/2.0 (Offline Map Cache)' }, timeout: 8000 },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Tile fetch timeout'));
    });
  });
}

exports.prepareRegion = async (req, res, next) => {
  try {
    const {
      operationId = '',
      name = 'Operation Region',
      minLat,
      maxLat,
      minLng,
      maxLng,
      minZoom = 12,
      maxZoom = 14,
    } = req.body;

    if (minLat == null || maxLat == null || minLng == null || maxLng == null) {
      return res.status(400).json({ success: false, message: 'Bounding box coordinates are required' });
    }

    const zMin = Math.max(8, Math.min(16, parseInt(minZoom, 10) || 12));
    const zMax = Math.max(zMin, Math.min(16, parseInt(maxZoom, 10) || 14));
    const regionId = operationId ? `reg_${operationId}` : `reg_${uuidv4().slice(0, 8)}`;
    const regionDir = path.join(TILES_ROOT, regionId);
    await fs.promises.mkdir(regionDir, { recursive: true });

    const queue = [];
    for (let z = zMin; z <= zMax; z += 1) {
      const topLeft = latLngToTile(Number(maxLat), Number(minLng), z);
      const bottomRight = latLngToTile(Number(minLat), Number(maxLng), z);
      for (let x = topLeft.x; x <= bottomRight.x; x += 1) {
        for (let y = topLeft.y; y <= bottomRight.y; y += 1) {
          queue.push({ z, x, y });
          if (queue.length >= 400) break;
        }
        if (queue.length >= 400) break;
      }
      if (queue.length >= 400) break;
    }

    let downloaded = 0;
    let failed = 0;
    for (const t of queue) {
      const outDir = path.join(regionDir, String(t.z), String(t.x));
      const outPath = path.join(outDir, `${t.y}.png`);
      if (fs.existsSync(outPath)) {
        downloaded += 1;
        continue;
      }
      try {
        const buf = await downloadTileBuffer(`https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`);
        await fs.promises.mkdir(outDir, { recursive: true });
        await fs.promises.writeFile(outPath, buf);
        downloaded += 1;
      } catch {
        failed += 1;
      }
    }

    const regionInfo = {
      regionId,
      name: String(name),
      minLat: Number(minLat),
      maxLat: Number(maxLat),
      minLng: Number(minLng),
      maxLng: Number(maxLng),
      minZoom: zMin,
      maxZoom: zMax,
      tileCount: downloaded,
      downloadedAt: new Date(),
    };

    if (operationId) {
      await Operation.updateOne({ operationId }, { $set: { offlineMapRegion: regionInfo } });
    }

    if (global.io) {
      global.io.to('admin').emit('map:region-updated', { operationId, region: regionInfo });
      if (operationId) {
        global.io.to(`op_${operationId}`).emit('map:region-updated', { operationId, region: regionInfo });
      }
    }

    await logActivity({
      category: 'operation',
      action: 'OFFLINE_MAP_PREPARED',
      description: `Prepared offline map region "${name}" (${downloaded} tiles cached, ${failed} failed)`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      status: downloaded > 0 ? 'success' : 'warning',
      metadata: { operationId, regionId, downloaded, failed },
    });

    return res.json({ success: true, region: regionInfo, failed });
  } catch (err) {
    return next(err);
  }
};

exports.serveTile = async (req, res) => {
  try {
    const { regionId, z, x, y } = req.params;
    const cleanY = String(y).replace(/\.png$/i, '');
    if (!/^[a-zA-Z0-9_-]+$/.test(regionId) || !/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(cleanY)) {
      return res.status(400).json({ success: false, message: 'Invalid tile coordinates' });
    }

    const tilePath = path.resolve(TILES_ROOT, regionId, z, x, `${cleanY}.png`);
    if (!tilePath.startsWith(TILES_ROOT + path.sep) || !fs.existsSync(tilePath)) {
      return res.status(404).json({ success: false, message: 'Offline tile not cached' });
    }

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    return res.sendFile(tilePath);
  } catch {
    return res.status(404).end();
  }
};

exports.getRegionManifest = async (req, res, next) => {
  try {
    const { regionId } = req.params;
    if (!/^[a-zA-Z0-9_-]+$/.test(regionId)) {
      return res.status(400).json({ success: false, message: 'Invalid regionId' });
    }
    const regionDir = path.resolve(TILES_ROOT, regionId);
    if (!fs.existsSync(regionDir)) {
      return res.json({ success: true, regionId, tiles: [] });
    }

    const tiles = [];
    const zoomDirs = await fs.promises.readdir(regionDir);
    for (const z of zoomDirs) {
      const zPath = path.join(regionDir, z);
      const xDirs = await fs.promises.readdir(zPath).catch(() => []);
      for (const x of xDirs) {
        const xPath = path.join(zPath, x);
        const yFiles = await fs.promises.readdir(xPath).catch(() => []);
        for (const yf of yFiles) {
          if (yf.endsWith('.png')) {
            tiles.push({ z: Number(z), x: Number(x), y: Number(yf.replace('.png', '')) });
          }
        }
      }
    }

    return res.json({ success: true, regionId, tiles });
  } catch (err) {
    return next(err);
  }
};
