import dotenv from "dotenv";

dotenv.config({ quiet: true });

export const ENV = {
  PORT: process.env.PORT,
  DB_URL: process.env.DB_URL,
  NODE_ENV: process.env.NODE_ENV,
  CLIENT_URL: process.env.CLIENT_URL,
  INNGEST_EVENT_KEY: process.env.INNGEST_EVENT_KEY,
  INNGEST_SIGNING_KEY: process.env.INNGEST_SIGNING_KEY,
  STREAM_API_KEY: process.env.STREAM_API_KEY,
  STREAM_API_SECRET: process.env.STREAM_API_SECRET,
  // code execution sandbox (Piston). Default = the container from docker-compose.yml.
  // (the public emkc.org API now requires a token: set PISTON_URL + PISTON_API_KEY to use it)
  PISTON_URL: process.env.PISTON_URL || "http://localhost:2000/api/v2",
  PISTON_API_KEY: process.env.PISTON_API_KEY,
  PISTON_RUN_TIMEOUT_MS: process.env.PISTON_RUN_TIMEOUT_MS,
};
