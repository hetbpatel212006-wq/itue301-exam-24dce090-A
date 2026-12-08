import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'

const roles = ['patient', 'doctor', 'admin']
const secret = () => process.env.JWT_SECRET ?? 'local-development-only-secret-change-before-deploy'

export function authGuard(req, res, next) {
  const match = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '')
  if (!match) {
    return res.status(401).json({ success: false, message: 'Authentication required.' })
  }

  let payload
  try {
    payload = jwt.verify(match[1], secret())
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired token.' })
  }

  if (
    typeof payload !== 'object'
    || typeof payload.id !== 'string'
    || !mongoose.isValidObjectId(payload.id)
    || !roles.includes(payload.role)
  ) {
    return res.status(401).json({ success: false, message: 'Invalid or expired token.' })
  }

  req.user = { id: payload.id, role: payload.role }
  return next()
}
