const dgram = require('dgram');
const config = require('../config/env');
const { getLanInterfaces, getLocalIpv4, getCandidateIpv4List, getCachedServerId } = require('../utils/network');
const Device = require('../models/Device');
const { logActivity } = require('./activity.service');

class NexoraRadarService {
  constructor() {
    this.socket = null;
    this.discovered = new Map(); // deviceId -> device info
    this.broadcastTimer = null;
    this.cleanupTimer = null;
    this.isRunning = false;
    this.lastScanAt = null;
  }

  start() {
    if (this.isRunning) return;

    try {
      this.socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

      this.socket.on('error', (err) => {
        console.warn(`⚠️  NEXORA Radar UDP warning: ${err.message}`);
      });

      this.socket.on('message', async (msg, rinfo) => {
        try {
          const text = msg.toString('utf8');
          const packet = JSON.parse(text);
          if (!packet || packet.protocol !== 'NEXORA_RADAR_V1') return;

          if (packet.type === 'DEVICE_HELLO' || packet.type === 'DEVICE_HEARTBEAT') {
            await this.registerDiscovery({
              deviceId: packet.deviceId || `radar-${rinfo.address}`,
              name: packet.name || packet.deviceName || 'NEXORA Device',
              platform: packet.platform || 'Android',
              osVersion: packet.osVersion || '',
              appVersion: packet.appVersion || '',
              ipAddress: packet.ipAddress || rinfo.address,
              port: packet.port || rinfo.port,
            });
          } else if (packet.type === 'SERVER_DISCOVER') {
            this.sendServerAnnounce('SERVER_ANNOUNCE', rinfo.address, rinfo.port);
          } else if (packet.type === 'DEVICE_BYE' && packet.deviceId) {
            this.markDisconnected(packet.deviceId);
          }
        } catch {
          // Ignore malformed non-NEXORA UDP traffic on LAN
        }
      });

      this.socket.bind(config.radarUdpPort, '0.0.0.0', () => {
        try {
          this.socket.setBroadcast(true);
        } catch (err) {
          console.warn('Radar setBroadcast warning:', err.message);
        }
        this.isRunning = true;
        console.log(`📡 NEXORA Radar active on UDP port ${config.radarUdpPort}`);
        this.sendServerAnnounce();
      });

      this.broadcastTimer = setInterval(() => {
        this.sendServerAnnounce();
      }, 4000);

      this.cleanupTimer = setInterval(() => {
        this.pruneStaleDevices();
      }, 5000);
    } catch (err) {
      console.error('❌ Failed to start NEXORA Radar:', err.message);
    }
  }

  stop() {
    if (this.broadcastTimer) clearInterval(this.broadcastTimer);
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    if (this.socket) {
      try {
        this.socket.close();
      } catch {}
      this.socket = null;
    }
    this.isRunning = false;
  }

  sendServerAnnounce(type = 'SERVER_ANNOUNCE', directIp = null, directPort = null) {
    if (!this.socket || !this.isRunning) return;

    const ip = getLocalIpv4();
    const candidateHosts = getCandidateIpv4List();
    const payload = JSON.stringify({
      protocol: 'NEXORA_RADAR_V1',
      protocolVersion: 1,
      apiVersion: 'NEXORA_V2',
      type,
      service: 'NEXORA',
      serverId: getCachedServerId(),
      serverName: 'NEXORA Central Server',
      ip,
      host: ip,
      port: config.port,
      apiUrl: `http://${ip}:${config.port}`,
      socketUrl: `http://${ip}:${config.port}`,
      serverUrl: `http://${ip}:${config.port}`,
      candidateHosts,
      status: 'online',
      timestamp: new Date().toISOString(),
    });

    const buffer = Buffer.from(payload, 'utf8');
    if (directIp && directPort) {
      this.socket.send(buffer, 0, buffer.length, directPort, directIp, () => {});
    }
    const ifaces = getLanInterfaces();
    const targets = new Set(ifaces.map((i) => i.broadcast));
    targets.add('255.255.255.255');

    for (const target of targets) {
      this.socket.send(buffer, 0, buffer.length, config.radarUdpPort, target, () => {});
    }
  }

  triggerScan() {
    this.lastScanAt = new Date().toISOString();
    this.sendServerAnnounce('SERVER_PROBE');
    if (global.io) {
      global.io.to('admin').emit('radar:scanning', { timestamp: this.lastScanAt });
    }
    return { scanning: true, timestamp: this.lastScanAt, devices: this.getDiscoveredDevices() };
  }

  async registerDiscovery(info) {
    const now = new Date();
    const existingInDb = await Device.findOne({ deviceId: info.deviceId }).lean().catch(() => null);
    const isNew = !this.discovered.has(info.deviceId);

    const record = {
      deviceId: info.deviceId,
      name: info.name,
      platform: info.platform,
      osVersion: info.osVersion || '',
      appVersion: info.appVersion || '',
      ipAddress: info.ipAddress,
      discoveryStatus: existingInDb?.isPaired && !existingInDb?.isRevoked ? 'connected' : 'discovered',
      isPaired: Boolean(existingInDb && existingInDb.isPaired && !existingInDb.isRevoked),
      pairedDeviceStatus: existingInDb?.status || null,
      ownerName: existingInDb?.ownerName || '',
      lastDetectedAt: now.toISOString(),
    };

    this.discovered.set(info.deviceId, record);

    if (global.io) {
      global.io.to('admin').emit('radar:devices', this.getDiscoveredDevices());
      if (isNew) {
        global.io.to('admin').emit('radar:device-discovered', record);
      }
    }

    if (isNew) {
      await logActivity({
        category: 'radar',
        action: 'DEVICE_DISCOVERED',
        description: `NEXORA Radar detected nearby device "${record.name}" (${record.platform}) at ${record.ipAddress}`,
        deviceId: record.deviceId,
        deviceName: record.name,
        ipAddress: record.ipAddress,
        status: 'info',
      });
    }

    return record;
  }

  markDisconnected(deviceId) {
    const entry = this.discovered.get(deviceId);
    if (!entry) return;
    entry.discoveryStatus = 'disconnected';
    this.discovered.set(deviceId, entry);
    if (global.io) {
      global.io.to('admin').emit('radar:devices', this.getDiscoveredDevices());
    }
  }

  pruneStaleDevices() {
    const now = Date.now();
    let changed = false;

    for (const [id, item] of this.discovered.entries()) {
      const ageMs = now - new Date(item.lastDetectedAt).getTime();
      if (ageMs > 60000) {
        this.discovered.delete(id);
        changed = true;
      } else if (ageMs > 15000 && item.discoveryStatus !== 'disconnected') {
        item.discoveryStatus = 'disconnected';
        this.discovered.set(id, item);
        changed = true;
      }
    }

    if (changed && global.io) {
      global.io.to('admin').emit('radar:devices', this.getDiscoveredDevices());
    }
  }

  getDiscoveredDevices() {
    return Array.from(this.discovered.values()).sort(
      (a, b) => new Date(b.lastDetectedAt).getTime() - new Date(a.lastDetectedAt).getTime()
    );
  }
}

module.exports = new NexoraRadarService();
