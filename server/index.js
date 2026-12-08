import 'dotenv/config'
import './listeners/reminderListener.js'

if (process.env.MONGO_URI || process.env.MONGODB_URI || process.env.NODE_ENV === 'production') {
  await import('./mongoServer.js')
} else {
  await import('./demoServer.js')
}
