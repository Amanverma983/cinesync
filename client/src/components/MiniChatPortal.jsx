import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mic, MicOff, PhoneOff, PictureInPicture2, Send, X } from 'lucide-react';
import { REACTION_EMOJIS } from '../lib/config.js';

function copyStylesToDocument(targetDoc) {
  targetDoc.documentElement.className = 'dark';
  targetDoc.body.style.margin = '0';
  targetDoc.body.style.backgroundColor = '#050507';
  targetDoc.body.style.color = '#f5f5f7';
  targetDoc.body.style.fontFamily = "'Inter', system-ui, -apple-system, sans-serif";

  Array.from(document.styleSheets).forEach((sheet) => {
    try {
      const cssRules = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n');
      const style = targetDoc.createElement('style');
      style.textContent = cssRules;
      targetDoc.head.appendChild(style);
    } catch {
      if (sheet.href) {
        const link = targetDoc.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        targetDoc.head.appendChild(link);
      }
    }
  });
}

export default function MiniChatPortal({
  pipWindow,
  onClose,
  code,
  clientId,
  messages,
  onSendMessage,
  onReaction,
  voice,
}) {
  const [text, setText] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    if (!pipWindow || !listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
    requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    });
  }, [messages.length, pipWindow]);

  if (!pipWindow) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setText('');
  };

  const content = (
    <div className="flex h-screen flex-col bg-[#050507] text-white">
      {/* Compact Header */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#0d0d13] px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-cinema-red" />
          <span className="font-display text-xs font-bold tracking-tight">
            Cine<span className="text-cinema-red">Sync</span>
          </span>
          <span className="font-mono text-[10px] text-zinc-400">#{code}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {voice.inVoice ? (
            <>
              <button
                type="button"
                onClick={voice.toggleMute}
                title={voice.isMuted ? 'Unmute Mic' : 'Mute Mic'}
                className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs transition ${
                  voice.isMuted
                    ? 'border-red-500/40 bg-red-500/20 text-red-300'
                    : 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {voice.isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={voice.leaveVoice}
                title="Leave Voice"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-red-500/35 bg-red-600/80 text-white"
              >
                <PhoneOff className="h-3 w-3" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={voice.joinVoice}
              title="Join Voice Call"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 text-[10px] font-semibold text-zinc-200 hover:bg-emerald-600/30"
            >
              <Mic className="h-3 w-3 text-emerald-400" />
              Voice
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close Mini Chat"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Live Messages */}
      <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-3">
        {messages.length === 0 ? (
          <p className="pt-8 text-center text-[11px] text-zinc-500">
            Floating chat ready — keep watching fullscreen!
          </p>
        ) : (
          messages.map((msg) => {
            const isMine = msg.clientId === clientId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <span className="mb-0.5 px-1 text-[10px] text-zinc-500">
                  {isMine ? 'You' : msg.senderName}
                </span>
                <div
                  className={`max-w-[88%] rounded-2xl px-3 py-1.5 text-xs leading-snug ${
                    isMine
                      ? 'rounded-br-sm bg-cinema-red text-white'
                      : 'rounded-bl-sm bg-white/10 text-zinc-100'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Quick Reactions */}
      <div className="flex items-center justify-between border-t border-white/[0.06] px-2.5 py-1.5">
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onReaction(emoji)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-sm hover:bg-white/10"
          >
            {emoji}
          </button>
        ))}
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-1.5 border-t border-white/10 bg-[#0d0d13] p-2"
      >
        <input
          type="text"
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Reply without switching tabs…"
          className="flex-1 rounded-xl bg-black/60 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-cinema-red"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cinema-red text-white disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );

  return createPortal(content, pipWindow.document.body);
}

export async function openFloatingMiniChat({ title = 'CineSync Mini Chat', onClose }) {
  // Prefer true Always-On-Top Document Picture-in-Picture (Chrome / Edge desktop)
  if ('documentPictureInPicture' in window && window.documentPictureInPicture?.requestWindow) {
    try {
      const pipWin = await window.documentPictureInPicture.requestWindow({
        width: 330,
        height: 460,
      });
      pipWin.document.title = title;
      copyStylesToDocument(pipWin.document);
      pipWin.addEventListener('pagehide', () => onClose?.());
      return pipWin;
    } catch {
      // Fall through to popup window
    }
  }

  // Fallback compact popup window (Firefox / Safari / older browsers)
  const popup = window.open(
    '',
    'CineSyncMiniChat',
    'width=340,height=480,menubar=no,toolbar=no,location=no,status=no,resizable=yes'
  );
  if (!popup) return null;
  popup.document.title = title;
  popup.document.body.innerHTML = '';
  copyStylesToDocument(popup.document);
  popup.addEventListener('beforeunload', () => onClose?.());
  return popup;
}

export function PopoutChatIcon({ active }) {
  return <PictureInPicture2 className={`h-3.5 w-3.5 ${active ? 'text-cinema-red' : 'text-zinc-300'}`} />;
}
