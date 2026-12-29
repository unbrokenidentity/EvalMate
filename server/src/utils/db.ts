import mongoose from 'mongoose';

let connectPromise: Promise<typeof mongoose> | null = null;

mongoose.connection.on('disconnected', () => {
  connectPromise = null;
});
mongoose.connection.on('error', () => {
  connectPromise = null;
});

export async function connectToDatabase(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }
  if (mongoose.connection.readyState !== 2) {
    connectPromise = null;
  }
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('Missing MONGODB_URI environment variable.');
  }
  if (!connectPromise) {
    connectPromise = mongoose
      .connect(uri, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 6000,
      })
      .catch((err) => {
        connectPromise = null;
        throw err;
      });
  }
  return connectPromise;
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}
