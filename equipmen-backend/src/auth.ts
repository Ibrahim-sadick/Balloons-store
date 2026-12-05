import jwt from "jsonwebtoken"
import type { NextFunction, Request, Response } from "express"
import { env } from "./env"
import { prisma } from "./db"
import { forbidden, unauthorized } from "./errors"

export type SessionUser = {
  id: string
  name: string
  email: string
  /** The director's own flag: every other account may run the store, not wipe it. */
  canDelete: boolean
  /**
   * Bumped in the database to end every session an account holds. Tokens carry
   * the value they were signed with, so raising it cuts lost or shared devices
   * off without changing the password.
   */
  tokenVersion: number
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser
    }
  }
}

export const SESSION_COOKIE = "balons_token"

const TOKEN_ALGORITHM = "HS256" as const
const EXPIRED = "Your session has expired. Sign in again."

export function signToken(user: SessionUser): string {
  return jwt.sign({ name: user.name, email: user.email, ver: user.tokenVersion }, env.jwtSecret, {
    subject: user.id,
    expiresIn: "7d",
    algorithm: TOKEN_ALGORITHM,
  })
}

function readToken(req: Request): string {
  const header = req.headers.authorization
  if (header?.startsWith("Bearer ")) return header.slice(7).trim()
  const cookie = (req as Request & { cookies?: Record<string, string> }).cookies?.[SESSION_COOKIE]
  return typeof cookie === "string" ? cookie : ""
}

/**
 * Every route below /api except /auth/login and /health requires a signed-in
 * account. The account is re-read on each request so a deleted user, a changed
 * session version or a taken-away capability takes effect immediately instead
 * of at token expiry.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = readToken(req)
  if (!token) return next(unauthorized("Sign in to continue."))

  let userId: string
  let tokenVersion: number
  try {
    // The algorithm is pinned: a token may only claim the one this server mints.
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: [TOKEN_ALGORITHM] })
    if (typeof payload === "string" || typeof payload.sub !== "string" || !payload.sub) {
      return next(unauthorized(EXPIRED))
    }
    if (typeof payload.ver !== "number" || !Number.isInteger(payload.ver)) {
      return next(unauthorized(EXPIRED))
    }
    userId = payload.sub
    tokenVersion = payload.ver
  } catch {
    return next(unauthorized(EXPIRED))
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) {
      return next(unauthorized("Your account is no longer active. Sign in again."))
    }
    // A token minted before the account's version was raised belongs to a
    // session that has been ended, so it is refused rather than refreshed.
    if (user.tokenVersion !== tokenVersion) {
      return next(unauthorized(EXPIRED))
    }
    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      canDelete: user.canDelete,
      tokenVersion: user.tokenVersion,
    }
    return next()
  } catch (error) {
    return next(error)
  }
}

/**
 * Removing a record wipes the ledger line that explains the stock, so it is
 * held back from every account except the director's. The flag is re-read with
 * the user on each request, so taking it away takes effect at once.
 */
export function requireDeleteAccess(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthorized("Sign in to continue."))
  if (req.user.canDelete) return next()
  return next(forbidden("Only the director account can delete records."))
}
