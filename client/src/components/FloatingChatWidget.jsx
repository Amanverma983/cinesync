import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  MessageSquare,
  Mic,
  MicOff,
  Minus,
  PictureInPicture2,
  Send,
} from 'lucide-react';
import { REACTION_EMOJIS } from '../lib/config.js';

export default function FloatingChatWidget({
  isOpen,
  onToggleOpen,
  unreadCount = 0,
  messages = [],
  clientId,
  onSendMessage,
  onReaction,
  voice,
  isFullscreen = false,
  onPopoutDesktop,
  isPopoutOpen = false,
}) {
  const [text, setText] = useState('');
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const listRef = useRef(null);
  const wasNearBottomRef = useRef(true);

  const scrollToBottom = (force = false) => {
    const el = listRef.current;
    if (!el) return;
    if (force || wasNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      requestAnimationFrame(() => {
        if (listRef.current) {
          listRef.current.scrollTop = listRef.current.scrollHeight;
        }
      });
      setShowJumpToLatest(false);
      wasNearBottomRef.current = true;
    } else {
      setShowJumpToLatest(true);
    }
  };

  // Always snap to latest message when opened
  useEffect(() => {
    if (isOpen) {
      wasNearBottomRef.current = true;
      scrollToBottom(true);
    }
  }, [isOpen]);

  // Auto-scroll on every new message
  useEffect(() => {
    if (!isOpen) return;
    const latest = messages[messages.length - 1];
    const isMine = latest?.clientId === clientId;
    scrollToBottom(isMine);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, isOpen, clientId]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 56;
    wasNearBottomRef.current = nearBottom;
    if (nearBottom) setShowJumpToLatest(false);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = text.trim();
    if (!trimmed) return;
    setText('');
    onSendMessage?.(trimmed);
    wasNearBottomRef.current = true;
  };

  // Position cleanly above bottom video controls when inside fullscreen
  const wrapperPositionClass = isFullscreen
    ? 'absolute right-3 bottom-16 z-40 sm:right-4 sm:bottom-20'
    : 'fixed right-3 bottom-4 z-40 sm:right-5 sm:bottom-5 safe-bottom';

  // Minimized floating bubble
  if (!isOpen) {
    return (
      <div
        className={wrapperPositionClass}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Open floating chat"
          title="Open Floating Chat"
          className="group relative flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-cinema-red text-white shadow-[0_10px_30px_-4px_rgba(229,9,20,0.7)] transition hover:scale-105 hover:brightness-110 active:scale-95"
        >
          <MessageSquare className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-black bg-white px-1 font-mono text-[10px] font-extrabold text-cinema-red">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      className={`${wrapperPositionClass} flex w-[min(90vw,310px)] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0a0a0f]/88 text-white shadow-2xl backdrop-blur-xl animate-slide-up sm:w-[320px] ${
        isFullscreen ? 'h-[min(60dvh,360px)]' : 'h-[min(58dvh,400px)]'
      }`}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onMouseMove={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-black/50 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-cinema-red" />
          <span className="font-display text-xs font-bold tracking-tight text-white">
            Live Chat
          </span>
        </div>

        <div className="flex items-center gap-1">
          {voice && (
            <button
              type="button"
              onClick={voice.inVoice ? voice.toggleMute : voice.joinVoice}
              title={
                voice.inVoice
                  ? voice.isMuted
                    ? 'Unmute Mic'
                    : 'Mute Mic'
                  : 'Join Voice Call'
              }
              className={`flex h-7 w-7 items-center justify-center rounded-lg border transition active:scale-95 ${
                voice.inVoice
                  ? voice.isMuted
                    ? 'border-red-500/40 bg-red-500/20 text-red-300'
                    : 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                  : 'border-white/10 bg-white/5 text-zinc-300 hover:text-white'
              }`}
            >
              {voice.inVoice && voice.isMuted ? (
                <MicOff className="h-3.5 w-3.5" />
              ) : (
                <Mic className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {onPopoutDesktop && !isFullscreen && (
            <button
              type="button"
              onClick={onPopoutDesktop}
              title="Pop out floating window over other tabs"
              className={`hidden h-7 w-7 items-center justify-center rounded-lg border transition sm:flex ${
                isPopoutOpen
                  ? 'border-cinema-red/50 bg-cinema-red/20 text-red-200'
                  : 'border-white/10 bg-white/5 text-zinc-300 hover:text-white'
              }`}
            >
              <PictureInPicture2 className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleOpen}
            aria-label="Minimize chat"
            title="Minimize Chat"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-200 transition hover:bg-white/15 hover:text-white active:scale-95"
          >
            <Minus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Messages */}
      <div className="relative flex-1 overflow-hidden">
        <div
          ref={listRef}
          onScroll={handleScroll}
          className="h-full space-y-2 overflow-y-auto overscroll-contain p-3"
        >
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-[11px] text-zinc-400">
              <MessageSquare className="mb-1.5 h-5 w-5 text-zinc-600" />
              <p>No messages yet — say hi!</p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.clientId === clientId;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <span className="mb-0.5 px-1 text-[9px] text-zinc-400">
                    {isMine ? 'You' : msg.senderName}
                  </span>
                  <div
                    className={`max-w-[88%] break-words rounded-2xl px-3 py-1.5 text-xs leading-snug ${
                      isMine
                        ? 'rounded-br-sm bg-cinema-red text-white'
                        : 'rounded-bl-sm bg-white/15 text-zinc-100'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {showJumpToLatest && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            className="absolute bottom-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-cinema-red px-2.5 py-1 text-[10px] font-semibold text-white shadow-lg"
          >
            <ChevronDown className="h-3 w-3" />
            Latest
          </button>
        )}
      </div>

      {/* Reactions Row */}
      <div className="flex shrink-0 items-center justify-between gap-0.5 overflow-x-auto no-scrollbar border-t border-white/[0.08] bg-black/35 px-2 py-1">
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onReaction?.(emoji)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm transition hover:bg-white/15 active:scale-90"
          >
            {emoji}
          </button>
        ))}
      </div>

      {/* Input Row */}
      <form
        onSubmit={handleSubmit}
        className="flex shrink-0 items-center gap-1.5 border-t border-white/10 bg-black/60 p-2"
      >
        <input
          type="text"
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="Type message…"
          className="flex-1 rounded-xl bg-white/10 px-3 py-1.5 text-base text-white placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-cinema-red sm:text-xs"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          aria-label="Send message"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cinema-red text-white transition hover:brightness-110 active:scale-95 disabled:opacity-40 sm:h-8 sm:w-8"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
