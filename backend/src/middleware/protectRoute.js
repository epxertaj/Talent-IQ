import { clerkClient, requireAuth } from "@clerk/express";
import User from "../models/User.js";
import { upsertStreamUser } from "../lib/stream.js";

export const protectRoute = [
  requireAuth(),
  async (req, res, next) => {
    try {
      const clerkId = req.auth().userId;

      if (!clerkId) return res.status(401).json({ message: "Unauthorized - invalid token" });

      // find user in db by clerk ID
      let user = await User.findOne({ clerkId });

      // the Inngest webhook may not have synced this user yet -> create it from Clerk data
      if (!user) {
        const clerkUser = await clerkClient.users.getUser(clerkId);
        const email = clerkUser.emailAddresses?.[0]?.emailAddress;

        if (!email) return res.status(404).json({ message: "User not found" });

        try {
          user = await User.findOneAndUpdate(
            { clerkId },
            {
              $setOnInsert: {
                email,
                name: `${clerkUser.firstName || ""} ${clerkUser.lastName || ""}`,
                profileImage: clerkUser.imageUrl,
              },
            },
            { upsert: true, new: true }
          );
        } catch (error) {
          // concurrent insert (e.g. the webhook won the race) -> read the existing document
          if (error.code !== 11000) throw error;
          user = await User.findOne({ clerkId });
        }

        if (!user) return res.status(404).json({ message: "User not found" });

        await upsertStreamUser({
          id: clerkId.toString(),
          name: user.name,
          image: user.profileImage,
        });
      }

      // attach user to req
      req.user = user;

      next();
    } catch (error) {
      console.error("Error in protectRoute middleware", error);
      res.status(500).json({ message: "Internal Server Error" });
    }
  },
];