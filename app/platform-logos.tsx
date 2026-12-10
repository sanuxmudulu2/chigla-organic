// Simple brand marks, drawn as inline SVG so they take the button's text colour.
// The TikTok mark is black in light mode and white in dark mode (see the button classes).

export type PlatformKey = "tiktok" | "instagram" | "youtube" | "facebook";

export function PlatformLogo({ platform, className = "h-4 w-4" }: { platform: PlatformKey; className?: string }) {
  if (platform === "youtube")
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <rect x="1" y="4.5" width="22" height="15" rx="4.5" fill="#FF0000" />
        <path d="M10 8.9v6.2l5.4-3.1z" fill="#fff" />
      </svg>
    );
  if (platform === "instagram")
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="#E1306C" strokeWidth="2.4">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
        <circle cx="12" cy="12" r="4.3" />
        <circle cx="17.6" cy="6.4" r="1.1" fill="#E1306C" stroke="none" />
      </svg>
    );
  if (platform === "facebook")
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#1877F2" />
        <path d="M13.3 19v-5.6h1.9l.3-2.2h-2.2V9.8c0-.6.2-1.1 1.1-1.1h1.2V6.7c-.2 0-.9-.1-1.7-.1-1.7 0-2.9 1-2.9 2.9v1.7H9.2v2.2h1.9V19z" fill="#fff" />
      </svg>
    );
  // A musical note (TikTok's own mark), drawn as plain shapes rather than one intricate path -
  // the earlier single-path version silently rendered blank.
  return (
    <svg viewBox="0 0 24 24" className={`${className} text-black dark:text-white`} aria-hidden="true" fill="currentColor">
      <circle cx="9.5" cy="17" r="4" />
      <rect x="11.5" y="3" width="2.6" height="14" />
      <path d="M14.1 3c.3 2.3 2.1 4 4.4 4.3v2.7c-1.7-.1-3.3-.7-4.4-1.7z" />
    </svg>
  );
}

// Border and accent colour per platform. Background follows the theme (white / black).
export const PLATFORM_STYLE: Record<PlatformKey, { border: string; text: string }> = {
  tiktok: { border: "border-black dark:border-white", text: "text-black dark:text-white" },
  instagram: { border: "border-[#E1306C]", text: "text-[#E1306C]" },
  youtube: { border: "border-[#FF0000]", text: "text-[#FF0000]" },
  facebook: { border: "border-[#1877F2]", text: "text-[#1877F2]" },
};
