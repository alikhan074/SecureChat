interface SecureChatLogoProps {
  size?: number;
  className?: string;
}

export function SecureChatLogo({ size = 36, className = '' }: SecureChatLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="11" fill="#0B6E8A" />
      <path
        d="M20 7.2L30.8 11.4V19.6C30.8 25.8 26.2 30.8 20 33C13.8 30.8 9.2 25.8 9.2 19.6V11.4L20 7.2Z"
        fill="white"
        fillOpacity="0.14"
        stroke="white"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="18.2" r="3.2" fill="white" />
      <path d="M18.6 20.6H21.4L22.2 25.8H17.8L18.6 20.6Z" fill="white" />
    </svg>
  );
}
