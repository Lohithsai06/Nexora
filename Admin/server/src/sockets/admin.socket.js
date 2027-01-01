const radarService = require('../services/radar.service');

const registerAdminHandlers = (io, socket) => {
  socket.emit('radar:devices', radarService.getDiscoveredDevices());

  socket.on('radar:scan', () => {
    const result = radarService.triggerScan();
    socket.emit('radar:devices', result.devices);
  });

  socket.on('admin:forceEndCall', async ({ callId, callerId, receiverId }) => {
    if (callerId) io.to(callerId).emit('call:ended', { callId, reason: 'Ended by administrator' });
    if (receiverId) io.to(receiverId).emit('call:ended', { callId, reason: 'Ended by administrator' });
  });
};

module.exports = registerAdminHandlers;
