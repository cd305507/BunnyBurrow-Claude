import { Gift, Heart, HeartHandshake, MessageCircle, Sparkles, X } from 'lucide-react';
import {
  ActiveNpcChat,
  EYE_COLORS,
  FUR_PALETTES,
  SCARF_PALETTES,
} from '../game/types';

interface NpcChatCardProps {
  chat: ActiveNpcChat;
  isTouchMode: boolean;
  canPlayHideAndSeek?: boolean;
  onPlayHideAndSeek?: () => void;
  onWaveBack: () => void;
  onClose: () => void;
}

function NpcAvatarBadge({ chat }: { chat: ActiveNpcChat }) {
  const fur = FUR_PALETTES[chat.appearance.furColor];
  const scarf = SCARF_PALETTES[chat.appearance.scarfColor];
  const eye = EYE_COLORS[chat.appearance.eyeColor];

  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-[#a8e3be] bg-[#f4fcf7] shadow-inner">
      <svg viewBox="0 0 40 40" className="h-10 w-10" fill="none" aria-hidden="true">
        {/* Ears */}
        <ellipse
          cx="14"
          cy="11"
          rx="3.6"
          ry="8.2"
          transform="rotate(-10 14 11)"
          fill={fur.primary}
          stroke="#264532"
          strokeWidth="1.5"
        />
        <ellipse
          cx="26"
          cy="11"
          rx="3.6"
          ry="8.2"
          transform="rotate(10 26 11)"
          fill={fur.primary}
          stroke="#264532"
          strokeWidth="1.5"
        />
        <ellipse
          cx="14"
          cy="11.5"
          rx="1.6"
          ry="4.8"
          transform="rotate(-10 14 11.5)"
          fill={fur.innerEar}
        />
        <ellipse
          cx="26"
          cy="11.5"
          rx="1.6"
          ry="4.8"
          transform="rotate(10 26 11.5)"
          fill={fur.innerEar}
        />
        {/* Head */}
        <ellipse
          cx="20"
          cy="24.5"
          rx="10.2"
          ry="8.6"
          fill={fur.primary}
          stroke="#264532"
          strokeWidth="1.5"
        />
        {/* Cheeks & Muzzle */}
        <ellipse cx="20" cy="27.2" rx="4.5" ry="3.2" fill={fur.belly} />
        <circle cx="13.8" cy="25.8" r="1.7" fill="#f59ea7" opacity="0.65" />
        <circle cx="26.2" cy="25.8" r="1.7" fill="#f59ea7" opacity="0.65" />
        {/* Eyes */}
        <circle cx="16.2" cy="23.4" r="1.5" fill={eye.hex} />
        <circle cx="23.8" cy="23.4" r="1.5" fill={eye.hex} />
        <circle cx="15.7" cy="22.8" r="0.45" fill="#ffffff" />
        <circle cx="23.3" cy="22.8" r="0.45" fill="#ffffff" />
        {/* Nose */}
        <ellipse cx="20" cy="26.2" rx="1.5" ry="1.05" fill="#f27a92" />
        {/* Scarf Accent */}
        {chat.appearance.scarfColor !== 'none' && (
          <path
            d="M12.5 32.5 Q20 35.8 27.5 32.5 L26 35.8 Q20 38 14 35.8 Z"
            fill={scarf.hex}
            stroke="#264532"
            strokeWidth="1.1"
          />
        )}
      </svg>
    </div>
  );
}

export function NpcChatCard({
  chat,
  isTouchMode,
  canPlayHideAndSeek,
  onPlayHideAndSeek,
  onWaveBack,
  onClose,
}: NpcChatCardProps) {
  return (
    <div
      className={`pointer-events-none fixed inset-x-0 z-30 flex justify-center px-3 sm:px-4 ${
        isTouchMode ? 'bottom-44 sm:bottom-48' : 'bottom-32 sm:bottom-36'
      }`}
    >
      <div
        className={`pointer-events-auto animate-toast-in w-full max-w-[min(27rem,calc(100vw-1.5rem))] overflow-hidden rounded-3xl border-2 bg-[#fffdf7] p-3.5 text-[#1d3526] shadow-2xl sm:p-4 ${
          chat.isBaby ? 'border-[#f5a7c0]' : 'border-[#8cd4a1]'
        }`}
      >
        <div className="flex items-start gap-3">
          <NpcAvatarBadge chat={chat} />

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="font-display text-sm font-bold text-[#1d3526] sm:text-base">
                    {chat.name}
                  </h3>
                  <span
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-extrabold ${
                      chat.isBaby
                        ? 'bg-[#ffe8f0] text-[#c72c61]'
                        : 'bg-[#e6f7ec] text-[#1f8a48]'
                    }`}
                  >
                    {chat.role}
                  </span>
                  {chat.isFirstMeeting && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#fff2d6] px-2 py-0.5 text-[10px] font-extrabold text-[#b86700]">
                      <HeartHandshake className="h-3 w-3" />
                      New Friend!
                    </span>
                  )}
                </div>
                {chat.isBaby && chat.personality && (
                  <p className="mt-0.5 text-[10px] font-bold text-[#a64b6e] break-words">
                    {chat.personality}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close chat"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-[#d6ede0] bg-white text-[#466c55] transition-colors hover:bg-[#eaf7ef] hover:text-[#1d3526]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-1.5 text-xs font-semibold leading-relaxed text-[#294835] break-words sm:text-[13px]">
              “{chat.message}”
            </p>

            {chat.giftNote && (
              <div className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[#9ce0b5] bg-[#ecfff3] px-2.5 py-1 text-[11px] font-extrabold text-[#15783c] break-words">
                <Gift className="h-3.5 w-3.5 shrink-0" />
                <span>{chat.giftNote}</span>
              </div>
            )}

            <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
              {chat.isBaby && canPlayHideAndSeek && onPlayHideAndSeek && (
                <button
                  type="button"
                  onClick={onPlayHideAndSeek}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#f5c76e] bg-[#fff7e0] px-3 py-1 text-[11px] font-extrabold text-[#a85e00] transition-colors hover:bg-[#ffefc4]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Hide &amp; Seek!</span>
                </button>
              )}
              <button
                type="button"
                onClick={onWaveBack}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#f5a7c0] bg-[#fff0f5] px-3 py-1 text-[11px] font-extrabold text-[#c72c61] transition-colors hover:bg-[#ffe1eb]"
              >
                {chat.isBaby ? (
                  <>
                    <Heart className="h-3.5 w-3.5 fill-current" />
                    <span>Give Hug</span>
                  </>
                ) : (
                  <>
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Next Tip / Wave</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                className={`rounded-xl px-3 py-1 text-[11px] font-extrabold text-white shadow-sm transition-colors ${
                  chat.isBaby
                    ? 'bg-[#e64072] hover:bg-[#cc2f60]'
                    : 'bg-[#2fb85d] hover:bg-[#269e4e]'
                }`}
              >
                {chat.isBaby ? 'See you!' : 'Bye!'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
