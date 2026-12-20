import {useCallback, useEffect, useRef, useState} from "react";

const HEARTBEAT_MS = 15000;
const PONG_TIMEOUT_MS = 6000;
const MAX_RETRY_MS = 15000;

// Keeps one live connection to a game open, and gets it back by itself.
//
// Phones drop sockets all the time (screen lock, switching apps, changing
// networks), so this:
// - reconnects with back-off (1s, 2s, 4s… up to 15s) whenever the socket closes,
// - sends a heartbeat and treats a missing "pong" as a dead connection,
// - reconnects at once when the tab becomes visible again or the network returns,
// - calls onReconnected after a reconnect, so the caller can catch up on missed turns.
//
// status: "idle" | "connecting" | "live" | "reconnecting"
export function useLiveGame({onMessage, onReconnected}) {
  const [status, setStatus] = useState("idle");
  const socketRef = useRef(null);
  const targetRef = useRef(null);
  const attemptRef = useRef(0);
  const hasConnectedRef = useRef(false);
  const retryTimerRef = useRef(null);
  const heartbeatTimerRef = useRef(null);
  const pongTimerRef = useRef(null);
  const handlersRef = useRef({onMessage, onReconnected});
  handlersRef.current = {onMessage, onReconnected};

  const clearTimers = useCallback(() => {
    window.clearTimeout(retryTimerRef.current);
    window.clearInterval(heartbeatTimerRef.current);
    window.clearTimeout(pongTimerRef.current);
  }, []);

  const ping = useCallback(() => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send("ping");
    window.clearTimeout(pongTimerRef.current);
    pongTimerRef.current = window.setTimeout(() => {
      // No answer: the connection is dead even if the browser hasn't noticed yet
      socket.close();
    }, PONG_TIMEOUT_MS);
  }, []);

  const open = useCallback(() => {
    const target = targetRef.current;
    if (!target) return;

    clearTimers();
    const previous = socketRef.current;
    socketRef.current = null;
    previous?.close();

    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const query = target.token ? `?k=${encodeURIComponent(target.token)}` : "";
    const socket = new WebSocket(`${protocol}://${window.location.host}/ws/${encodeURIComponent(target.gameId)}/${encodeURIComponent(target.playerName)}${query}`);
    socketRef.current = socket;
    setStatus(hasConnectedRef.current ? "reconnecting" : "connecting");

    socket.addEventListener("open", () => {
      if (socketRef.current !== socket) return;
      const isReconnect = hasConnectedRef.current;
      hasConnectedRef.current = true;
      attemptRef.current = 0;
      setStatus("live");
      // Opened in the background: alerts should still reach this player
      if (document.visibilityState === "hidden") socket.send("away");
      heartbeatTimerRef.current = window.setInterval(ping, HEARTBEAT_MS);
      if (isReconnect) {
        handlersRef.current.onReconnected?.();
      }
    });

    socket.addEventListener("message", (event) => {
      if (socketRef.current !== socket) return;
      if (event.data === "pong") {
        window.clearTimeout(pongTimerRef.current);
        return;
      }
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      handlersRef.current.onMessage?.(data);
    });

    socket.addEventListener("close", () => {
      if (socketRef.current !== socket) return;
      socketRef.current = null;
      clearTimers();
      if (!targetRef.current) {
        setStatus("idle");
        return;
      }
      const delay = Math.min(MAX_RETRY_MS, 1000 * 2 ** attemptRef.current) + Math.random() * 500;
      attemptRef.current += 1;
      setStatus("reconnecting");
      retryTimerRef.current = window.setTimeout(open, delay);
    });
  }, [clearTimers, ping]);

  const connect = useCallback((gameId, playerName, token) => {
    targetRef.current = {gameId, playerName, token};
    attemptRef.current = 0;
    hasConnectedRef.current = false;
    open();
  }, [open]);

  const disconnect = useCallback(() => {
    targetRef.current = null;
    clearTimers();
    const socket = socketRef.current;
    socketRef.current = null;
    socket?.close();
    setStatus("idle");
  }, [clearTimers]);

  useEffect(() => {
    // Phone woke up or network came back: reconnect now instead of waiting for the back-off,
    // and check an open socket is really alive.
    const wake = () => {
      if (!targetRef.current || document.visibilityState === "hidden") return;
      const socket = socketRef.current;
      if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
        attemptRef.current = 0;
        open();
      } else if (socket.readyState === WebSocket.OPEN) {
        ping();
      }
    };
    // Tell the server when the game goes into the background (phone locked, another app),
    // so "your turn" arrives as an alert instead of on a screen nobody is looking at
    const report = () => {
      const socket = socketRef.current;
      if (socket?.readyState === WebSocket.OPEN) socket.send(document.visibilityState === "hidden" ? "away" : "here");
    };
    const away = () => {
      const socket = socketRef.current;
      if (socket?.readyState === WebSocket.OPEN) socket.send("away");
    };
    document.addEventListener("visibilitychange", report);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pagehide", away);
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", wake);
    return () => {
      document.removeEventListener("visibilitychange", report);
      window.removeEventListener("pagehide", away);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("pageshow", wake);
    };
  }, [open, ping]);

  useEffect(() => () => {
    targetRef.current = null;
    clearTimers();
    socketRef.current?.close();
  }, [clearTimers]);

  return {status, connect, disconnect};
}
