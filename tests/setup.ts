import "dotenv/config";
// Deterministic secrets for unit tests (never used outside tests).
process.env.ENCRYPTION_KEY ||= Buffer.alloc(32, 7).toString("base64");
process.env.SESSION_SECRET ||= "test-session-secret-test-session-secret";
