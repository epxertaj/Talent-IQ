import express from "express";
import { protectRoute } from "../middleware/protectRoute.js";
import { testCode } from "../controllers/executeController.js";

const router = express.Router();

router.post("/test", protectRoute, testCode);

export default router;
