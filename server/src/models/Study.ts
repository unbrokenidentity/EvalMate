import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const studySchema = new Schema(
  {
    studyId: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, index: true },
    author: { type: String, default: null },
    description: { type: String, default: '' },
    category: {
      type: String,
      enum: ['openings', 'games', 'endgames', 'tactics'],
      default: 'openings',
      index: true,
    },
    level: { type: String, default: 'All Levels' },
    tags: { type: [String], default: [], index: true },
    defaultMode: {
      type: String,
      enum: ['study', 'interactive'],
      default: 'study',
    },
    chaptersCount: { type: Number, required: true, default: 1 },
    views: { type: Number, default: 0, index: true },
    rawPgn: { type: String, required: true },
    sourceFetchedAt: { type: Date, default: Date.now },
    chapterModes: {
      type: Schema.Types.Mixed,
      default: {},
    },
    chapterModesSyncedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  }
);

studySchema.index({ category: 1, views: -1 });
studySchema.index({ category: 1, createdAt: -1 });
studySchema.index({ views: -1, createdAt: -1 });
studySchema.index({ createdAt: -1 });

export type StudyDocument = InferSchemaType<typeof studySchema>;

export const StudyModel = mongoose.model('Study', studySchema);