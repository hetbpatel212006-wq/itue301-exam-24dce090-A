import mongoose from 'mongoose'

export async function connectDatabase() {
  const uri = process.env.MONGO_URI ?? process.env.MONGODB_URI
  if (!uri) {
    throw new Error('MONGO_URI is required when using the MongoDB backend.')
  }

  await mongoose.connect(uri)
  console.info(`MongoDB connected (${mongoose.connection.name}).`)
}

export async function closeDatabase() {
  await mongoose.disconnect()
}
