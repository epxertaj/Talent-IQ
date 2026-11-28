import { useState, useEffect } from "react";
import { StreamChat } from "stream-chat";
import toast from "react-hot-toast";
import { initializeStreamClient, disconnectStreamClient } from "../lib/stream";
import { sessionApi } from "../api/sessions";

// The previous effect's teardown. A new init waits for it, so a fast re-run (React StrictMode,
// refresh, rejoin) never reuses a client that is still being disconnected.
let pendingTeardown = Promise.resolve();

function useStreamClient(session, loadingSession, isHost, isParticipant) {
  const [streamClient, setStreamClient] = useState(null);
  const [call, setCall] = useState(null);
  const [chatClient, setChatClient] = useState(null);
  const [channel, setChannel] = useState(null);
  const [isInitializingCall, setIsInitializingCall] = useState(true);

  // depend on primitives, not the whole session object: the session is refetched
  // and changes (e.g. when a participant joins) and must not tear down the live call
  const callId = session?.callId;
  const sessionStatus = session?.status;

  useEffect(() => {
    let cancelled = false;
    let videoCall = null;
    let chatClientInstance = null;

    const initCall = async () => {
      if (!callId) return;
      if (!isHost && !isParticipant) return;
      if (sessionStatus === "completed") return;

      try {
        await pendingTeardown;
        if (cancelled) return;

        const { token, userId, userName, userImage } = await sessionApi.getStreamToken();
        if (cancelled) return;

        const client = await initializeStreamClient(
          { id: userId, name: userName, image: userImage },
          token
        );
        if (cancelled) return;

        setStreamClient(client);

        videoCall = client.call("default", callId);
        await videoCall.join({ create: true });
        if (cancelled) return; // cleanup will leave the call
        setCall(videoCall);

        const apiKey = import.meta.env.VITE_STREAM_API_KEY;
        chatClientInstance = StreamChat.getInstance(apiKey);

        await chatClientInstance.connectUser(
          { id: userId, name: userName, image: userImage },
          token
        );
        if (cancelled) return;
        setChatClient(chatClientInstance);

        const chatChannel = chatClientInstance.channel("messaging", callId);
        await chatChannel.watch();
        if (cancelled) return;
        setChannel(chatChannel);
      } catch (error) {
        if (!cancelled) {
          toast.error("Failed to join video call");
          console.error("Error init call", error);
        }
      } finally {
        if (!cancelled) setIsInitializingCall(false);
      }
    };

    const initPromise = callId && !loadingSession ? initCall() : Promise.resolve();

    // leave the call when the tab is refreshed/closed, otherwise the old connection
    // lingers and shows up as a second participant with the same id
    const handlePageHide = () => {
      try {
        videoCall?.leave();
      } catch {
        /* page is going away */
      }
    };
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      cancelled = true;
      window.removeEventListener("pagehide", handlePageHide);

      pendingTeardown = (async () => {
        try {
          await initPromise; // let an in-flight join settle so it can be left properly
          if (videoCall) await videoCall.leave();
          if (chatClientInstance) await chatClientInstance.disconnectUser();
          await disconnectStreamClient();
        } catch (error) {
          console.error("Cleanup error:", error);
        }
      })();
    };
  }, [callId, sessionStatus, loadingSession, isHost, isParticipant]);

  return {
    streamClient,
    call,
    chatClient,
    channel,
    isInitializingCall,
  };
}

export default useStreamClient;