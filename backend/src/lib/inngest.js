import { Inngest } from "inngest";
import { connectDB } from "./db.js";
import User from "../models/User.js";
import Session from "../models/Session.js";
import { chatClient, deleteStreamUser, streamClient, upsertStreamUser } from "./stream.js";

export const inngest = new Inngest({ id: "talent-iq" });

// sessions still "active" after this long are considered abandoned
const STALE_SESSION_MS = 6 * 60 * 60 * 1000;

const userFieldsFromClerk = ({ email_addresses, first_name, last_name, image_url }) => ({
  email: email_addresses?.[0]?.email_address,
  name: `${first_name || ""} ${last_name || ""}`,
  profileImage: image_url,
});

// upsert keeps this idempotent: Inngest retries and duplicate events cannot create duplicate users
const syncUser = inngest.createFunction(
  { id: "sync-user" },
  { event: "clerk/user.created" },
  async ({ event }) => {
    await connectDB();

    const fields = userFieldsFromClerk(event.data);
    const clerkId = event.data.id;

    const user = await User.findOneAndUpdate(
      { clerkId },
      { $set: fields },
      { upsert: true, new: true }
    );

    await upsertStreamUser({
      id: clerkId.toString(),
      name: user.name,
      image: user.profileImage,
    });
  }
);

const updateUserInDB = inngest.createFunction(
  { id: "update-user-in-db" },
  { event: "clerk/user.updated" },
  async ({ event }) => {
    await connectDB();

    const fields = userFieldsFromClerk(event.data);
    const clerkId = event.data.id;

    const user = await User.findOneAndUpdate(
      { clerkId },
      { $set: fields },
      { upsert: true, new: true }
    );

    await upsertStreamUser({
      id: clerkId.toString(),
      name: user.name,
      image: user.profileImage,
    });
  }
);

const deleteUserFromDB = inngest.createFunction(
  { id: "delete-user-from-db" },
  { event: "clerk/user.deleted" },
  async ({ event }) => {
    await connectDB();

    const { id } = event.data;
    await User.deleteOne({ clerkId: id });

    await deleteStreamUser(id.toString());
  }
);

// hourly cleanup of abandoned sessions
const closeStaleSessions = inngest.createFunction(
  { id: "close-stale-sessions" },
  { cron: "0 * * * *" },
  async () => {
    await connectDB();

    const cutoff = new Date(Date.now() - STALE_SESSION_MS);
    const staleSessions = await Session.find({ status: "active", createdAt: { $lt: cutoff } });

    for (const session of staleSessions) {
      session.status = "completed";
      await session.save();

      try {
        await streamClient.video.call("default", session.callId).delete({ hard: true });
      } catch (error) {
        console.error("Stale cleanup: video call delete failed:", error.message);
      }

      try {
        await chatClient.channel("messaging", session.callId).delete();
      } catch (error) {
        console.error("Stale cleanup: chat channel delete failed:", error.message);
      }
    }
  }
);

export const functions = [syncUser, updateUserInDB, deleteUserFromDB, closeStaleSessions];