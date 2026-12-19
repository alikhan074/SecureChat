const EMOJI_GROUPS = [
  ['😀', '😊', '😂', '🥰', '😍', '😎', '🤔', '🙏', '👍', '❤️', '🔥', '✨'],
  ['👏', '🎉', '🤝', '💯', '😅', '😢', '😮', '🤩', '🙌', '👌', '💪', '🌟'],
  ['🔒', '🛡️', '📞', '🎥', '🌍', '🇵🇰', '🇸🇦', '🇨🇳', '🇬🇧', '🇺🇸', '🇹🇷', '🇦🇪'],
  ['📄', '📷', '🎙️', '⏰', '✅', '⚡', '☕', '🌙', '☀️', '💬', '📍', '🚀'],
];

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
}

export function EmojiPicker({ onSelect }: EmojiPickerProps) {
  return (
    <div className="w-64 rounded-2xl border border-[#E4E7EC] dark:border-[#253147] bg-white dark:bg-[#161E2E] shadow-xl p-2.5">
      <div className="grid grid-cols-6 gap-1">
        {EMOJI_GROUPS.flat().map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onSelect(emoji)}
            className="h-9 w-9 flex items-center justify-center rounded-lg text-lg hover:bg-[#F2F4F7] dark:hover:bg-[#222D40] transition-colors cursor-pointer"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
