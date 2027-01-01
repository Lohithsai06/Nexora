const mongoose = require('mongoose');

const operationTeamSchema = new mongoose.Schema(
  {
    teamId: { type: String, required: true, unique: true, index: true },
    operationId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    leaderId: { type: String, default: '' },
    memberIds: [{ type: String, index: true }],
    assignedSector: { type: String, default: '' },
    color: { type: String, default: '#16A34A' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('OperationTeam', operationTeamSchema);
