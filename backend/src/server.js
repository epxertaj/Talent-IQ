import express from "express";
import path from "path";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { serve } from "inngest/express";
import { clerkMiddleware } from "@clerk/express";

import { ENV } from "./lib/env.js";
import { connectDB } from "./lib/db.js";
import { inngest, functions } from "./lib/inngest.js";
import { checkExecutionService } from "./lib/execution.js";

import chatRoutes from "./routes/chatRoutes.js";
import sessionRoutes from "./routes/sessionRoute.js";
import executeRoutes from "./routes/executeRoute.js";

const app = express();

const __dirname = path.resolve();

// behind a reverse proxy in production, so rate limiting sees the real client IP
if (ENV.NODE_ENV === "production") app.set("trust proxy", 1);

// basic rate limits (values are starting points - tune for your traffic)
const sessionLimiter = rateLimit({ windowMs: 60 * 1000, limit: 240, standardHeaders: true, legacyHeaders: false });
const executeLimiter = rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const tokenLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

// middleware
app.use(express.json({ limit: "100kb" }));
// credentials:true meaning?? => server allows a browser to include cookies on request
app.use(cors({ origin: ENV.CLIENT_URL, credentials: true }));
app.use(clerkMiddleware()); // this adds auth field to request object: req.auth()

app.use("/api/inngest", serve({ client: inngest, functions }));
app.use("/api/chat", tokenLimiter, chatRoutes);
app.use("/api/sessions", sessionLimiter, sessionRoutes);
app.use("/api/execute", executeLimiter, executeRoutes);

app.get("/health", (req, res) => {
  res.status(200).json({ msg: "api is up and running" });
});

// make our app ready for deployment
if (ENV.NODE_ENV === "production") {
  app.use(express.static(path.join(__dirname, "../frontend/dist")));

  app.get("/{*any}", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend", "dist", "index.html"));
  });
}

const startServer = async () => {
  try {
    await connectDB();
    app.listen(ENV.PORT, () => console.log("Server is running on port:", ENV.PORT));
    checkExecutionService(); // warns (does not stop the server) if the sandbox is unavailable
  } catch (error) {
    console.error("💥 Error starting the server", error);
  }
};

startServer();