import React, { useState, useEffect, useRef } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { HiChat, HiPaperAirplane, HiArrowLeft } from "react-icons/hi";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import Avatar from "../components/Avatar";
import api from "../api/axios";
import toast from "react-hot-toast";

function timeAgo(date: string | Date) {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

interface MessageItem {
  _id: string;
  conversation: string;
  senderModel: "User" | "Driver";
  text: string;
  createdAt: string;
}

interface ConversationItem {
  _id: string;
  user?: {
    name?: string;
    avatar?: { url?: string };
  };
  driver?: {
    name?: string;
    avatar?: { url?: string };
    locality?: string;
  };
  lastMessage?: string;
  lastMessageAt?: string;
  lastSenderModel?: string;
  unreadCount?: number;
}

export default function MessagesPage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const { user, role } = useAuth();

  const currentUserId = user?._id || user?.id;
  const myModel = role === "driver" ? "Driver" : "User";

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeConvRef = useRef<string | undefined>(conversationId);
  activeConvRef.current = conversationId;

  const { socket, isConnected } = useSocket() || {};

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
    };
  }, [conversationId]);

  useEffect(() => {
    let active = true;
    const fetchConversations = async () => {
      try {
        const { data } = await api.get("/messages/conversations");
        if (active) setConversations(data.conversations || []);
      } catch {
        // Ignore transient network errors
      } finally {
        if (active) setLoadingList(false);
      }
    };
    fetchConversations();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!conversationId) return;
    const controller = new AbortController();
    let active = true;

    const fetchMessages = async () => {
      try {
        const { data } = await api.get(`/messages/${conversationId}`, {
          signal: controller.signal,
        });
        if (!active) return;
        setMessages(data.messages || []);
        setLoadedId(conversationId);
        setIsTyping(false);
        setConversations((prev) =>
          prev.map((c) => (c._id === conversationId ? { ...c, unreadCount: 0 } : c))
        );
      } catch {
        // Ignored when aborted or unavailable
      }
    };
    fetchMessages();

    if (socket) {
      socket.emit("join_conversation", { conversationId });
    }

    return () => {
      active = false;
      controller.abort();
      if (socket) {
        socket.emit("leave_conversation", { conversationId });
      }
    };
  }, [conversationId, socket]);

  useEffect(() => {
    if (!socket) return;

    const handleReceiveMessage = (msg: MessageItem) => {
      if (!msg?._id) return;

      if (msg.conversation === conversationId) {
        setMessages((prev) =>
          prev.some((existing) => existing._id === msg._id) ? prev : [...prev, msg]
        );
        setIsTyping(false);
        if (msg.senderModel !== myModel) {
          api.put(`/messages/${conversationId}/read`).catch(() => {});
        }
      }

      setConversations((prev) => {
        const idx = prev.findIndex((c) => c._id === msg.conversation);
        if (idx === -1) {
          // Newly initiated conversation arrived over WebSocket — refresh thread list
          api
            .get("/messages/conversations")
            .then(({ data }) => setConversations(data.conversations || []))
            .catch(() => {});
          return prev;
        }
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          lastMessage: msg.text,
          lastMessageAt: msg.createdAt,
          lastSenderModel: msg.senderModel,
          unreadCount:
            msg.conversation === conversationId ? 0 : (updated[idx].unreadCount || 0) + 1,
        };
        return updated.sort(
          (a, b) =>
            new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime()
        );
      });
    };

    const handleTypingStart = (data: { conversationId: string; userId?: string }) => {
      if (data.conversationId === conversationId && data.userId !== currentUserId) {
        setIsTyping(true);
      }
    };

    const handleTypingStop = (data: { conversationId: string; userId?: string }) => {
      if (data.conversationId === conversationId && data.userId !== currentUserId) {
        setIsTyping(false);
      }
    };

    socket.on("receive_message", handleReceiveMessage);
    socket.on("typing_start", handleTypingStart);
    socket.on("typing_stop", handleTypingStop);

    return () => {
      socket.off("receive_message", handleReceiveMessage);
      socket.off("typing_start", handleTypingStart);
      socket.off("typing_stop", handleTypingStop);
    };
  }, [socket, conversationId, currentUserId, myModel]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending || !conversationId) return;
    setSending(true);
    const targetConvId = conversationId;
    try {
      const { data } = await api.post("/messages", { conversationId: targetConvId, text: text.trim() });
      const sentMsg: MessageItem = data.message;
      if (activeConvRef.current === targetConvId) {
        setMessages((prev) =>
          prev.some((existing) => existing._id === sentMsg._id) ? prev : [...prev, sentMsg]
        );
        setText("");
      }
      setConversations((prev) =>
        prev.map((c) =>
          c._id === targetConvId
            ? {
                ...c,
                lastMessage: sentMsg.text,
                lastMessageAt: sentMsg.createdAt,
                lastSenderModel: myModel,
                unreadCount: 0,
              }
            : c
        )
      );
      if (socket) socket.emit("typing_stop", { conversationId: targetConvId });
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  const handleTyping = (e: React.ChangeEvent<HTMLInputElement>) => {
    setText(e.target.value);
    if (socket && conversationId) {
      socket.emit("typing_start", { conversationId });
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        socket.emit("typing_stop", { conversationId });
      }, 2000);
    }
  };

  const otherParty = (conv?: ConversationItem) => (role === "driver" ? conv?.user : conv?.driver);
  const activeConv = conversations.find((c) => c._id === conversationId);
  const showChatMobile = !!conversationId;
  const chatLoading = !!conversationId && loadedId !== conversationId;

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Messages
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Direct encrypted WebSocket messaging with your driver or passenger.
          </p>
        </div>
      </div>

      <div className="grid md:grid-cols-[320px_1fr] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden h-[calc(100vh-12rem)] min-h-[480px]">
        <aside
          className={`${
            showChatMobile ? "hidden md:flex" : "flex"
          } flex-col border-r border-slate-200 dark:border-slate-800`}
        >
          <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Conversations</h2>
            {!isConnected && (
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded-md">
                Offline
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loadingList ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="p-4 flex items-center gap-3">
                  <div className="skeleton h-10 w-10 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton h-3.5 w-24 rounded" />
                    <div className="skeleton h-3 w-36 rounded" />
                  </div>
                </div>
              ))
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center">
                <HiChat className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-sm text-slate-500 dark:text-slate-400">No conversations yet.</p>
                {role === "user" && (
                  <Link
                    to="/drivers"
                    className="mt-2 inline-block text-blue-600 dark:text-blue-400 font-semibold text-xs hover:underline"
                  >
                    Browse drivers to message →
                  </Link>
                )}
              </div>
            ) : (
              conversations.map((conv) => {
                const party = otherParty(conv);
                const isActive = conv._id === conversationId;
                return (
                  <button
                    type="button"
                    key={conv._id}
                    onClick={() => navigate(`/messages/${conv._id}`)}
                    className={`w-full flex items-center gap-3 p-4 text-left transition-colors cursor-pointer ${
                      isActive
                        ? "bg-blue-50/70 dark:bg-blue-950/40"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Avatar src={party?.avatar} name={party?.name || "?"} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white truncate text-sm">
                          {party?.name || "Unknown"}
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {conv.lastMessageAt ? timeAgo(conv.lastMessageAt) : ""}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {conv.lastSenderModel === myModel && "You: "}
                          {conv.lastMessage || "No messages yet"}
                        </p>
                        {conv.unreadCount && conv.unreadCount > 0 ? (
                          <span className="bg-blue-600 text-white text-[10px] font-bold rounded-full px-1.5 min-w-[18px] text-center tabular-nums">
                            {conv.unreadCount}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className={`${showChatMobile ? "flex" : "hidden md:flex"} flex-col min-w-0`}>
          {!conversationId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <HiChat className="w-12 h-12 text-slate-300 dark:text-slate-700 mb-3" />
              <p className="text-slate-700 dark:text-slate-200 font-semibold">
                Select a conversation
              </p>
              <p className="text-slate-400 text-xs mt-1">
                Choose a thread on the left to coordinate pickup details.
              </p>
            </div>
          ) : (
            <>
              <header className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => navigate("/messages")}
                    className="md:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    aria-label="Back to conversations"
                  >
                    <HiArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-300" />
                  </button>
                  <Avatar
                    src={otherParty(activeConv)?.avatar}
                    name={otherParty(activeConv)?.name || "?"}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {otherParty(activeConv)?.name || "Conversation"}
                    </p>
                    {activeConv?.driver?.locality && role === "user" && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {activeConv.driver.locality}
                      </p>
                    )}
                  </div>
                </div>
                {!isConnected && (
                  <span className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2.5 py-0.5 rounded-md font-medium">
                    Reconnecting...
                  </span>
                )}
              </header>

              <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-50/70 dark:bg-slate-950/50">
                {chatLoading ? (
                  <div className="flex justify-center py-10">
                    <div className="w-6 h-6 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-blue-600 animate-spin" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="text-center py-10 text-xs text-slate-400">
                    No messages yet. Say hello to start coordinating.
                  </div>
                ) : (
                  messages.map((m) => {
                    const mine = m.senderModel === myModel;
                    return (
                      <div key={m._id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[75%] px-3.5 py-2.5 rounded-2xl text-sm ${
                            mine
                              ? "bg-blue-600 text-white rounded-br-sm"
                              : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm"
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.text}</p>
                          <p
                            className={`text-[10px] mt-1 ${
                              mine ? "text-blue-100" : "text-slate-400"
                            }`}
                          >
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}

                {isTyping && (
                  <div className="flex justify-start">
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 rounded-xl text-xs text-slate-500 dark:text-slate-400">
                      Typing...
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="flex items-center gap-2 p-3.5 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                <input
                  type="text"
                  value={text}
                  onChange={handleTyping}
                  maxLength={4000}
                  placeholder="Write a message..."
                  className="flex-1 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={!text.trim() || sending}
                  className="p-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl disabled:opacity-45 cursor-pointer"
                  aria-label="Send message"
                >
                  <HiPaperAirplane className="w-5 h-5" />
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
