/// 簡易圖示元件（內嵌 SVG，不依賴圖示庫）。

export type IconName =
  | 'chart' // 微分
  | 'integral' // 積分
  | 'zoom' // 極限
  | 'curve' // 隱函數
  | 'help'
  | 'play'
  | 'copy'
  | 'error'
  | 'lightbulb'
  | 'close'
  | 'check';

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'currentColor',
    'aria-hidden': true as const,
  };
  switch (name) {
    case 'chart':
      return (
        <svg {...common}>
          <path
            d="M3.5 18.5 L9 13 L12.5 16.5 L20.5 6.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M15.5 6.5 H20.5 V11.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'integral':
      return (
        <svg {...common}>
          <text
            x="12"
            y="19"
            textAnchor="middle"
            fontSize="21"
            fontStyle="italic"
            fontFamily="Georgia, 'Times New Roman', serif"
            fill="currentColor"
          >
            ∫
          </text>
        </svg>
      );
    case 'zoom':
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="6.2" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <line x1="14.8" y1="14.8" x2="20.5" y2="20.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="10" y1="7.2" x2="10" y2="12.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="7.2" y1="10" x2="12.8" y2="10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'curve':
      return (
        <svg {...common}>
          <path
            d="M4 19 C 7 5, 11 19, 14 10 S 19 4, 20.5 5.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'help':
      return (
        <svg {...common}>
          <path d="M11 18h2v-2h-2v2zm1-16C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm0-14c-2.21 0-4 1.79-4 4h2c0-1.1.9-2 2-2s2 .9 2 2c0 2-3 1.75-3 5h2c0-2.25 3-2.5 3-5 0-2.21-1.79-4-4-4z" />
        </svg>
      );
    case 'play':
      return (
        <svg {...common}>
          <path d="M8 5v14l11-7z" />
        </svg>
      );
    case 'copy':
      return (
        <svg {...common}>
          <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" />
        </svg>
      );
    case 'error':
      return (
        <svg {...common}>
          <path d="M11 15h2v2h-2v2zm0-8h2v6h-2V7zm.99-5C6.47 2 2 6.48 2 12s4.47 10 10 10 10-4.48 10-10S17.52 2 12.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z" />
        </svg>
      );
    case 'lightbulb':
      return (
        <svg {...common}>
          <path d="M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7zm2.85 8.9l-.85.6V16h-4v-2.1l-.85-.6C7.8 12.16 7 10.63 7 9c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.63-.8 3.16-2.15 4.9z" />
        </svg>
      );
    case 'close':
      return (
        <svg {...common}>
          <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
        </svg>
      );
    case 'check':
      return (
        <svg {...common}>
          <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
        </svg>
      );
  }
}
