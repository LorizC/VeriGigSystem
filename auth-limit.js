const { MemoryStore, rateLimit } = require("express-rate-limit");

class AuthStore extends MemoryStore {
  async increment(key) {
    const client = await super.increment(key);
    // Start the full cooldown on the last allowed submission, not the first.
    if (client.totalHits === this.attempts) client.resetTime = new Date(Date.now() + this.windowMs);
    return client;
  }
}

function createLimiter(store, attempts, cooldownMs) {
  store.attempts = attempts;
  return rateLimit({
    store,
    windowMs: cooldownMs,
    limit: attempts,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => res.status(429).send(
      "Too many attempts. Try again in " + res.getHeader("Retry-After") + " seconds."
    ),
  });
}

function authLimit() {
  let store, middleware;
  return (req, res, next) => {
    const { loginAttempts, lockMinutes } = req.config;
    const windowMs = lockMinutes * 60000;
    if (!store || store.attempts !== loginAttempts || store.windowMs !== windowMs) {
      store?.shutdown();
      store = new AuthStore();
      middleware = createLimiter(store, loginAttempts, windowMs);
    }
    return middleware(req, res, next);
  };
}

module.exports = { authLimit };
