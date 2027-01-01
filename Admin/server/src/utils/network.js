const os = require('os');
const { v4: uuidv4 } = require('uuid');
const ServerSettings = require('../models/ServerSettings');

let cachedServerId = '';

function isRfc1918Private(ip) {
  if (!ip) return false;
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true;
  if (ip.startsWith('172.')) {
    const second = parseInt(ip.split('.')[1], 10);
    return second >= 16 && second <= 31;
  }
  return false;
}

function isVirtualOrVpnAdapter(name = '') {
  const n = name.toLowerCase();
  return (
    n.includes('vethernet') ||
    n.includes('virtual') ||
    n.includes('vmware') ||
    n.includes('vbox') ||
    n.includes('wsl') ||
    n.includes('hyper-v') ||
    n.includes('docker') ||
    n.includes('loopback') ||
    n.includes('tun') ||
    n.includes('tap') ||
    n.includes('vpn') ||
    n.includes('wireguard') ||
    n.includes('tailscale') ||
    n.includes('zerotier') ||
    n.includes('hamachi')
  );
}

function scoreInterface(name, address) {
  let score = 0;
  const preferred = (process.env.PREFERRED_INTERFACE || '').trim().toLowerCase();
  if (preferred && name.toLowerCase().includes(preferred)) {
    score += 1000;
  }
  if (isVirtualOrVpnAdapter(name)) {
    score -= 500;
  }
  const n = name.toLowerCase();
  if (n.includes('wi-fi') || n.includes('wifi') || n.includes('wlan') || n.includes('wireless')) {
    score += 100;
  } else if (n.includes('ethernet') || n.includes('eth') || n.includes('en')) {
    score += 80;
  }
  if (isRfc1918Private(address)) {
    score += 50;
  }
  return score;
}

function computeBroadcast(ip, netmask) {
  if (!ip || !netmask) return '255.255.255.255';
  const ipParts = ip.split('.').map(Number);
  const maskParts = netmask.split('.').map(Number);
  if (ipParts.length !== 4 || maskParts.length !== 4) return '255.255.255.255';
  return ipParts.map((part, idx) => (part | (~maskParts[idx] & 255))).join('.');
}

function getLanInterfaces() {
  const interfaces = os.networkInterfaces();
  const results = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const iface of addrs) {
      if (iface.family !== 'IPv4' || iface.internal) continue;
      if (iface.address === '127.0.0.1' || iface.address.startsWith('169.254.')) continue;
      results.push({
        name,
        address: iface.address,
        netmask: iface.netmask,
        mac: iface.mac,
        cidr: iface.cidr,
        broadcast: computeBroadcast(iface.address, iface.netmask),
        isVirtual: isVirtualOrVpnAdapter(name),
        score: scoreInterface(name, iface.address),
      });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

function getLocalIpv4() {
  const ifaces = getLanInterfaces();
  if (ifaces.length === 0) return '127.0.0.1';
  const nonVirtual = ifaces.filter((i) => !i.isVirtual);
  return (nonVirtual[0] || ifaces[0]).address;
}

function getCandidateIpv4List() {
  const ifaces = getLanInterfaces();
  const nonVirtual = ifaces.filter((i) => !i.isVirtual).map((i) => i.address);
  if (nonVirtual.length > 0) return [...new Set(nonVirtual)];
  return [...new Set(ifaces.map((i) => i.address))];
}

async function getOrCreateServerId() {
  if (cachedServerId) return cachedServerId;
  try {
    let settings = await ServerSettings.findOne({ key: 'default' }).lean();
    if (settings?.serverId) {
      cachedServerId = settings.serverId;
      return cachedServerId;
    }
    const newId = `nexora_srv_${uuidv4().slice(0, 12)}`;
    await ServerSettings.findOneAndUpdate(
      { key: 'default' },
      { $set: { serverId: newId } },
      { upsert: true }
    );
    cachedServerId = newId;
    return cachedServerId;
  } catch {
    return 'nexora_srv_local';
  }
}

function getCachedServerId() {
  return cachedServerId || 'nexora_srv_local';
}

module.exports = {
  getLanInterfaces,
  getLocalIpv4,
  getCandidateIpv4List,
  computeBroadcast,
  getOrCreateServerId,
  getCachedServerId,
};
