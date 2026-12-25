import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { API_ORIGIN } from "../utils/constants";

export type EventHandler = (data: any) => void;

export interface RealtimeSocket {
  connected: boolean;
  on: (event: string, handler: EventHandler) => void;
  off: (event: string, handler?: EventHandler) => void;
  emit: (event: string, data?: unknown) => void;
  disconnect: () => void;
}

export interface DispatchOffer {
  bookingId: string;
  customerName: string;
  pickupLocation: string;
  dropLocation?: string;
  hireType: string;
  totalAmount: number;
  startDate: string;
  expiresIn?: number;
}

export interface SocketContextType {
  socket: RealtimeSocket | null;
  isConnected: boolean;
  activeDispatchOffer: DispatchOffer | null;
  clearDispatchOffer: () => void;
}

const SocketContext = createContext<SocketContextType>({
  socket: null,
  isConnected: false,
  activeDispatchOffer: null,
  clearDispatchOffer: () => {},
});

class NativeWebSocketClient implements RealtimeSocket {
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<EventHandler>>();
  private outboundQueue: Array<{ event: string; data?: unknown }> = [];
  private activeRooms = new Map<string, { event: string; data?: unknown }>();
  private closedByCaller = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private backoffMs = 1000;
  private url: string;
  public connected = false;

  constructor(url: string) {
    this.url = url;
    this.connect();
    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleOnline);
    }
  }

  private handleOnline = () => {
    if (!this.closedByCaller && !this.connected && !this.ws) {
      this.backoffMs = 1000;
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.connect();
    }
  };

  private scheduleReconnect() {
    if (this.closedByCaller || this.reconnectTimer) return;
    // Randomized jitter (70%-130%) prevents thundering herd reconnect storms after pod restarts
    const jittered = Math.round(this.backoffMs * (0.7 + Math.random() * 0.6));
    this.backoffMs = Math.min(this.backoffMs * 2, 15000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, jittered);
  }

  private trackRoomSubscription(event: string, data?: unknown) {
    const extractId = (val: unknown): string => {
      if (typeof val === "string") return val;
      if (val && typeof val === "object") {
        const obj = val as Record<string, unknown>;
        return String(obj.bookingId || obj.conversationId || obj.id || "");
      }
      return "";
    };
    const roomId = extractId(data);
    if (event === "join_booking" && roomId) {
      this.activeRooms.set(`booking:${roomId}`, { event, data });
    } else if (event === "leave_booking" && roomId) {
      this.activeRooms.delete(`booking:${roomId}`);
    } else if (event === "join_conversation" && roomId) {
      this.activeRooms.set(`conv:${roomId}`, { event, data });
    } else if (event === "leave_conversation" && roomId) {
      this.activeRooms.delete(`conv:${roomId}`);
    } else if (event === "join_radar") {
      this.activeRooms.set("radar", { event, data });
    } else if (event === "leave_radar") {
      this.activeRooms.delete("radar");
    }
  }

  private connect() {
    if (this.closedByCaller) return;
    try {
      const ws = new WebSocket(this.url);
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        this.backoffMs = 1000;
        this.dispatch("connect", undefined);
        // Automatically re-join tracked rooms after reconnect so live tracking/chat recovers cleanly
        this.activeRooms.forEach((sub) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: sub.event, data: sub.data ?? {} }));
          }
        });
        // Flush queued room joins or messages emitted during handshake
        while (this.outboundQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
          const item = this.outboundQueue.shift();
          if (item) {
            ws.send(JSON.stringify({ event: item.event, data: item.data ?? {} }));
          }
        }
      };

      ws.onmessage = (evt) => {
        try {
          const packet = JSON.parse(evt.data);
          if (packet && typeof packet.event === "string") {
            this.dispatch(packet.event, packet.data);
          }
        } catch {
          // Ignore malformed keepalive frames
        }
      };

      ws.onclose = () => {
        const wasConnected = this.connected;
        this.connected = false;
        this.ws = null;
        if (wasConnected) {
          this.dispatch("disconnect", undefined);
        }
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        this.dispatch("connect_error", undefined);
      };
    } catch {
      this.ws = null;
      this.scheduleReconnect();
    }
  }

  private dispatch(event: string, data: any) {
    const handlers = this.listeners.get(event);
    if (handlers) {
      handlers.forEach((fn) => {
        try {
          fn(data);
        } catch (err) {
          console.error(`[WS] Handler error on '${event}':`, err);
        }
      });
    }
  }

  on(event: string, handler: EventHandler) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(handler);
  }

  off(event: string, handler?: EventHandler) {
    if (!handler) {
      this.listeners.delete(event);
      return;
    }
    this.listeners.get(event)?.delete(handler);
  }

  emit(event: string, data?: unknown) {
    this.trackRoomSubscription(event, data);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ event, data: data ?? {} }));
    } else if (!this.closedByCaller) {
      // Bound buffer to avoid runaway growth while offline
      if (this.outboundQueue.length < 32) {
        this.outboundQueue.push({ event, data });
      }
    }
  }

  disconnect() {
    this.closedByCaller = true;
    this.connected = false;
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleOnline);
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, "client disconnect");
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.listeners.clear();
    this.outboundQueue = [];
    this.activeRooms.clear();
  }
}

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, role } = useAuth();
  const [socket, setSocket] = useState<RealtimeSocket | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [activeDispatchOffer, setActiveDispatchOffer] = useState<DispatchOffer | null>(null);
  const offerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearDispatchOffer = useCallback(() => {
    setActiveDispatchOffer(null);
    if (offerTimerRef.current) {
      clearTimeout(offerTimerRef.current);
      offerTimerRef.current = null;
    }
  }, []);

  const userId = user?._id || user?.id;

  useEffect(() => {
    if (!userId) {
      setSocket((prev) => {
        if (prev) prev.disconnect();
        return null;
      });
      setIsConnected(false);
      clearDispatchOffer();
      return;
    }

    const wsBase = API_ORIGIN.replace(/^http/, "ws");
    const wsUrl = `${wsBase}/ws`;
    const client = new NativeWebSocketClient(wsUrl);

    const onConnect = () => setIsConnected(true);
    const onDisconnect = () => setIsConnected(false);

    const onNotification = (payload: any) => {
      window.dispatchEvent(new CustomEvent("mymate:notification", { detail: payload }));
    };

    const onDispatchOffer = (offer: DispatchOffer) => {
      if (role !== "driver" || !offer?.bookingId) return;
      setActiveDispatchOffer(offer);
      if (offerTimerRef.current) clearTimeout(offerTimerRef.current);
      const ttlMs = ((offer.expiresIn || 45) * 1000);
      offerTimerRef.current = setTimeout(() => {
        setActiveDispatchOffer(null);
      }, ttlMs);
    };

    const onShiftEvent = (payload: any) => {
      window.dispatchEvent(new CustomEvent("mymate:shift_event", { detail: payload }));
    };

    const onSosAlert = (payload: any) => {
      window.dispatchEvent(new CustomEvent("mymate:sos_alert", { detail: payload }));
    };

    client.on("connect", onConnect);
    client.on("disconnect", onDisconnect);
    client.on("new_notification", onNotification);
    client.on("new_dispatch_offer", onDispatchOffer);
    client.on("shift_assigned", onShiftEvent);
    client.on("shift_cancelled", onShiftEvent);
    client.on("emergency_sos_alert", onSosAlert);

    setSocket(client);

    return () => {
      client.off("connect", onConnect);
      client.off("disconnect", onDisconnect);
      client.off("new_notification", onNotification);
      client.off("new_dispatch_offer", onDispatchOffer);
      client.off("shift_assigned", onShiftEvent);
      client.off("shift_cancelled", onShiftEvent);
      client.off("emergency_sos_alert", onSosAlert);
      client.disconnect();
      setIsConnected(false);
      setSocket(null);
      if (offerTimerRef.current) clearTimeout(offerTimerRef.current);
    };
  }, [userId, role]);

  const contextValue = useMemo(
    () => ({ socket, isConnected, activeDispatchOffer, clearDispatchOffer }),
    [socket, isConnected, activeDispatchOffer, clearDispatchOffer]
  );

  return (
    <SocketContext.Provider value={contextValue}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = (): SocketContextType => {
  return useContext(SocketContext);
};
