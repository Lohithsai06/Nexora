const mongoose = require('mongoose');

const operationSchema = new mongoose.Schema(
  {
    operationId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    type: {
      type: String,
      enum: ['forest_survey', 'archaeology', 'police', 'medical', 'wildlife', 'disaster', 'other'],
      default: 'other',
    },
    status: {
      type: String,
      enum: ['draft', 'planned', 'active', 'paused', 'completed', 'cancelled'],
      default: 'planned',
      index: true,
    },
    startAt: { type: Date, default: null },
    endAt: { type: Date, default: null },
    adminId: { type: String, default: '' },
    baseStation: {
      name: { type: String, default: 'Base Station' },
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
    },
    boundary: [{ lat: Number, lng: Number }],
    sectors: [
      {
        sectorId: String,
        name: String,
        color: { type: String, default: '#1D5CE5' },
        points: [{ lat: Number, lng: Number }],
      },
    ],
    checkpoints: [
      {
        checkpointId: String,
        name: String,
        latitude: Number,
        longitude: Number,
        teamId: { type: String, default: '' },
      },
    ],
    plannedRoutes: [
      {
        routeId: String,
        name: String,
        teamId: { type: String, default: '' },
        points: [{ lat: Number, lng: Number }],
      },
    ],
    memberIds: [{ type: String, index: true }],
    trackingPolicy: {
      minIntervalSeconds: { type: Number, default: 20 },
      minDistanceMeters: { type: Number, default: 15 },
      backgroundEnabled: { type: Boolean, default: true },
    },
    checkInPolicy: {
      expectedIntervalMinutes: { type: Number, default: 15 },
      graceMinutes: { type: Number, default: 5 },
    },
    offlineMapRegion: {
      regionId: { type: String, default: '' },
      name: { type: String, default: '' },
      minLat: { type: Number, default: null },
      maxLat: { type: Number, default: null },
      minLng: { type: Number, default: null },
      maxLng: { type: Number, default: null },
      minZoom: { type: Number, default: 12 },
      maxZoom: { type: Number, default: 15 },
      tileCount: { type: Number, default: 0 },
      downloadedAt: { type: Date, default: null },
    },
    isArchived: { type: Boolean, default: false, index: true },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Operation', operationSchema);
