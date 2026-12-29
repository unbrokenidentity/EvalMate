import mongoose, { Schema } from 'mongoose';

const rateLimitBucketSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    count: { type: Number, required: true, default: 0 },
    resetAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false }
);

export const RateLimitBucketModel = mongoose.model('RateLimitBucket', rateLimitBucketSchema);
