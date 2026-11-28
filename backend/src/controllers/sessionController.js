import { randomUUID } from "crypto";
import mongoose from "mongoose";
import { chatClient, streamClient } from "../lib/stream.js";
import { PROBLEM_DIFFICULTY } from "../lib/problems.js";
import Session from "../models/Session.js";

export async function createSession(req, res) {
  let session = null;
  let callId = null;

  try {
    const { problem, difficulty } = req.body;
    const userId = req.user._id;
    const clerkId = req.user.clerkId;

    if (!problem || !difficulty) {
      return res.status(400).json({ message: "Problem and difficulty are required" });
    }

    // validate against the known problem list (title -> difficulty)
    if (typeof problem !== "string" || PROBLEM_DIFFICULTY.get(problem) !== difficulty) {
      return res.status(400).json({ message: "Invalid problem or difficulty" });
    }

    // unguessable call id: whoever knows it can reach the Stream call, so it is only ever
    // returned to the host / participant (see getSessionById)
    callId = `session_${randomUUID()}`;

    // create session in db
    session = await Session.create({ problem, difficulty, host: userId, callId });

    // create stream video call
    await streamClient.video.call("default", callId).getOrCreate({
      data: {
        created_by_id: clerkId,
        custom: { problem, difficulty, sessionId: session._id.toString() },
      },
    });

    // chat messaging
    const channel = chatClient.channel("messaging", callId, {
      name: `${problem} Session`,
      created_by_id: clerkId,
      members: [clerkId],
    });

    await channel.create();

    res.status(201).json({ session });
  } catch (error) {
    console.log("Error in createSession controller:", error.message);

    // roll back partial work so we don't leave an orphaned "active" session
    if (session) {
      await Session.deleteOne({ _id: session._id }).catch(() => { });
      await streamClient.video
        .call("default", callId)
        .delete({ hard: true })
        .catch(() => { });
      await chatClient
        .channel("messaging", callId)
        .delete()
        .catch(() => { });
    }

    res.status(500).json({ message: "Internal Server Error" });
  }
}

export async function getActiveSessions(_, res) {
  try {
    const sessions = await Session.find({ status: "active" })
      .select("-callId")
      .populate("host", "name profileImage clerkId")
      .populate("participant", "name profileImage clerkId")
      .sort({ createdAt: -1 })
      .limit(20);

    res.status(200).json({ sessions });
  } catch (error) {
    console.log("Error in getActiveSessions controller:", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
}

export async function getMyRecentSessions(req, res) {
  try {
    const userId = req.user._id;

    // get sessions where user is either host or participant
    const sessions = await Session.find({
      status: "completed",
      $or: [{ host: userId }, { participant: userId }],
    })
      .sort({ createdAt: -1 })
      .limit(20);

    res.status(200).json({ sessions });
  } catch (error) {
    console.log("Error in getMyRecentSessions controller:", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
}

export async function getSessionById(req, res) {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ message: "Session not found" });
    }

    const session = await Session.findById(id)
      .populate("host", "name profileImage clerkId")
      .populate("participant", "name profileImage clerkId");

    if (!session) return res.status(404).json({ message: "Session not found" });

    // only the host, the participant, or someone who can still join may view a session
    const userId = req.user._id.toString();
    const isHost = session.host?._id.toString() === userId;
    const isParticipant = session.participant?._id.toString() === userId;
    const isJoinable = session.status === "active" && !session.participant;

    if (!isHost && !isParticipant && !isJoinable) {
      return res.status(403).json({ message: "You do not have access to this session" });
    }

    // the Stream call id is only for the people who are in the session
    const payload = session.toObject();
    if (!isHost && !isParticipant) delete payload.callId;

    res.status(200).json({ session: payload });
  } catch (error) {
    console.log("Error in getSessionById controller:", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
}

export async function joinSession(req, res) {
  try {
    const { id } = req.params;
    const userId = req.user._id;
    const clerkId = req.user.clerkId;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ message: "Session not found" });
    }

    // atomic claim of the participant slot: succeeds for exactly one caller
    const session = await Session.findOneAndUpdate(
      { _id: id, status: "active", participant: null, host: { $ne: userId } },
      { participant: userId },
      { new: true }
    );

    if (!session) {
      // work out why the claim failed to return the right error
      const existing = await Session.findById(id);

      if (!existing) return res.status(404).json({ message: "Session not found" });

      if (existing.status !== "active") {
        return res.status(400).json({ message: "Cannot join a completed session" });
      }

      if (existing.host.toString() === userId.toString()) {
        return res.status(400).json({ message: "Host cannot join their own session as participant" });
      }

      // already the participant -> joining again is a no-op
      if (existing.participant?.toString() === userId.toString()) {
        return res.status(200).json({ session: existing });
      }

      return res.status(409).json({ message: "Session is full" });
    }

    try {
      const channel = chatClient.channel("messaging", session.callId);
      await channel.addMembers([clerkId]);
    } catch (error) {
      // release the slot if the chat membership could not be created
      await Session.updateOne({ _id: session._id, participant: userId }, { participant: null });
      throw error;
    }

    res.status(200).json({ session });
  } catch (error) {
    console.log("Error in joinSession controller:", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
}

export async function endSession(req, res) {
  try {
    const { id } = req.params;
    const userId = req.user._id;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ message: "Session not found" });
    }

    const session = await Session.findById(id);

    if (!session) return res.status(404).json({ message: "Session not found" });

    // check if user is the host
    if (session.host.toString() !== userId.toString()) {
      return res.status(403).json({ message: "Only the host can end the session" });
    }

    // check if session is already completed
    if (session.status === "completed") {
      return res.status(400).json({ message: "Session is already completed" });
    }

    // the database is the source of truth: mark completed first
    session.status = "completed";
    await session.save();

    // best-effort cleanup of stream resources (a failure here must not leave the session "active")
    try {
      const call = streamClient.video.call("default", session.callId);
      await call.delete({ hard: true });
    } catch (error) {
      console.error("Failed to delete stream video call:", error.message);
    }

    try {
      const channel = chatClient.channel("messaging", session.callId);
      await channel.delete();
    } catch (error) {
      console.error("Failed to delete stream chat channel:", error.message);
    }

    res.status(200).json({ session, message: "Session ended successfully" });
  } catch (error) {
    console.log("Error in endSession controller:", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
}

export async function leaveSession(req, res) {
  try {
    const { id } = req.params;
    const userId = req.user._id;
    const clerkId = req.user.clerkId;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ message: "Session not found" });
    }

    // atomically free the participant slot (only the participant of an active session can do this)
    const session = await Session.findOneAndUpdate(
      { _id: id, status: "active", participant: userId },
      { participant: null },
      { new: true }
    );

    if (!session) {
      const existing = await Session.findById(id);

      if (!existing) return res.status(404).json({ message: "Session not found" });

      if (existing.status !== "active") {
        return res.status(400).json({ message: "Session is already completed" });
      }

      return res.status(403).json({ message: "You are not a participant of this session" });
    }

    // the slot is already free; removing chat access is best-effort
    try {
      await chatClient.channel("messaging", session.callId).removeMembers([clerkId]);
    } catch (error) {
      console.error("Failed to remove chat member:", error.message);
    }

    res.status(200).json({ message: "Left session successfully" });
  } catch (error) {
    console.log("Error in leaveSession controller:", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
}
