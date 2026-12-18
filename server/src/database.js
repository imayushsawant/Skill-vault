import mongoose from 'mongoose'

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/skill-vault'
  const connection = mongoose.createConnection()

  try {
    return await connection.openUri(uri, { serverSelectionTimeoutMS: 5000 })
  } catch {
    await connection.destroy().catch(() => {})
    throw new Error('Could not connect to MongoDB. Check MONGODB_URI and ensure MongoDB is running.')
  }
}
