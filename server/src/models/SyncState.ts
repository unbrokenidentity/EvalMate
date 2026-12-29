import mongoose, { Schema } from 'mongoose';

const syncStateSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    popularPage: { type: Number, default: 1 },
    hotPage: { type: Number, default: 1 },
    authorCursor: { type: Number, default: 0 },
    lastRunAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const SyncStateModel = mongoose.model('SyncState', syncStateSchema);
