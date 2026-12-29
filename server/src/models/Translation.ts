import mongoose, { Schema } from 'mongoose';

const translationSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    target: { type: String, required: true },
    sourceText: { type: String, required: true },
    translatedText: { type: String, required: true },
  },
  { timestamps: true }
);

export const TranslationModel = mongoose.model('Translation', translationSchema);
