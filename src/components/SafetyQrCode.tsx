import { useMemo } from 'react';

interface SafetyQrCodeProps {
  value: string;
  size?: number;
}

// Deterministic cryptographic visual matrix (no external QR dependencies)
export function SafetyQrCode({ value, size = 148 }: SafetyQrCodeProps) {
  const modules = useMemo(() => {
    const grid = 21;
    const matrix: boolean[][] = Array.from({ length: grid }, () => Array(grid).fill(false));

    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const isOuter = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          matrix[r0 + r][c0 + c] = isOuter || isCenter;
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, grid - 7);
    drawFinder(grid - 7, 0);

    // Deterministic bit-stream fill from safety number string
    let seed = 2166136261;
    for (let i = 0; i < value.length; i++) {
      seed ^= value.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        const inFinder =
          (r < 8 && c < 8) || (r < 8 && c >= grid - 8) || (r >= grid - 8 && c < 8);
        if (inFinder) continue;
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        matrix[r][c] = (Math.abs(seed) & 1) === 1;
      }
    }

    return matrix;
  }, [value]);

  const grid = modules.length;
  const cell = size / (grid + 2);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="rounded-xl bg-white p-2 border border-[#E2E8F0] dark:border-[#1F2937]"
      aria-label={`Safety verification code ${value}`}
    >
      <rect width={size} height={size} fill="white" />
      {modules.map((row, r) =>
        row.map((on, c) =>
          on ? (
            <rect
              key={`${r}-${c}`}
              x={(c + 1) * cell}
              y={(r + 1) * cell}
              width={cell + 0.15}
              height={cell + 0.15}
              fill="#0A0F14"
              rx={cell * 0.15}
            />
          ) : null
        )
      )}
    </svg>
  );
}
