// Original vector ornaments and character emblems, drawn for this companion.
// Nothing here is traced from or derived from the published game's artwork.
import type { ComponentChildren, JSX } from 'preact';
import type { CharacterId } from '../../engine/types';

/** Eight-pointed star (two overlapping squares), the khatam. */
export function Star({ size = 24, class: cls = '' }: { size?: number; class?: string }) {
  return (
    <svg class={`star ${cls}`} width={size} height={size} viewBox="-12 -12 24 24" aria-hidden="true">
      <rect x="-7.5" y="-7.5" width="15" height="15" />
      <rect x="-7.5" y="-7.5" width="15" height="15" transform="rotate(45)" />
      <circle r="2.6" class="star-eye" />
    </svg>
  );
}

/** A horizontal rule with a star at its heart. */
export function Divider({ class: cls = '' }: { class?: string }) {
  return (
    <div class={`divider ${cls}`} aria-hidden="true">
      <svg viewBox="0 0 240 16" preserveAspectRatio="none">
        <path d="M0 8 H96 M144 8 H240" />
        <path d="M100 8 l6 -4 l6 4 l-6 4 z M128 8 l6 -4 l6 4 l-6 4 z" class="fill" />
      </svg>
      <Star size={18} />
    </div>
  );
}

/** Ogee arch frame used around the paragraph number. */
export function Arch({ children, class: cls = '' }: { children: ComponentChildren; class?: string }) {
  return (
    <div class={`arch ${cls}`}>
      <svg class="arch-frame" viewBox="0 0 300 380" preserveAspectRatio="none" aria-hidden="true">
        <path class="arch-outer" d="M12 372 V150 C12 96 60 72 104 52 C128 41 144 28 150 6 C156 28 172 41 196 52 C240 72 288 96 288 150 V372 Z" />
        <path class="arch-inner" d="M26 360 V154 C26 108 68 86 110 66 C130 56 144 44 150 26 C156 44 170 56 190 66 C232 86 274 108 274 154 V360 Z" />
      </svg>
      <div class="arch-content">{children}</div>
    </div>
  );
}

/** The app mark: khatam star holding an oil lamp. */
export function Mark({ size = 64 }: { size?: number }) {
  return (
    <svg class="mark" width={size} height={size} viewBox="-32 -32 64 64" aria-hidden="true">
      <rect x="-21" y="-21" width="42" height="42" rx="2" />
      <rect x="-21" y="-21" width="42" height="42" rx="2" transform="rotate(45)" />
      <g class="mark-lamp" transform="translate(0 1) scale(0.62) translate(-24 -24)">
        <path d="M6 30 C10 24 20 22 30 24 C34 24.6 38 23 42 19 C40 25 36 30 30 32 C22 35 12 35 6 30 Z" />
        <path class="mark-line" d="M17 23 C17 18 22 16 26 16 C30 16 33 18 33 22" />
        <circle cx="25" cy="13.5" r="2.2" />
        <path class="mark-flame" d="M43 18 C44.5 14 47 12 46 8 C44 11 41 13 42 17 Z" />
        <path d="M14 34 H34 L31 38 H17 Z" />
      </g>
    </svg>
  );
}

const EMBLEMS: Record<CharacterId, JSX.Element> = {
  // Oil lamp
  aladdin: (
    <g>
      <path d="M6 30 C10 24 20 22 30 24 C34 24.6 38 23 42 19 C40 25 36 30 30 32 C22 35 12 35 6 30 Z" />
      <path d="M17 23 C17 18 22 16 26 16 C30 16 33 18 33 22" class="line" />
      <circle cx="25" cy="13.5" r="2.2" />
      <path d="M43 18 C44.5 14 47 12 46 8 C44 11 41 13 42 17" class="flame" />
      <path d="M14 34 H34 L31 38 H17 Z" />
    </g>
  ),
  // Great jar
  'ali-baba': (
    <g>
      <path d="M18 8 H30 V12 C30 14 33 15 35 18 C40 24 40 34 35 40 C32 43 16 43 13 40 C8 34 8 24 13 18 C15 15 18 14 18 12 Z" />
      <path d="M16 22 H32 M15 30 H33" class="cut" />
      <path d="M16 6 H32" class="line" />
    </g>
  ),
  // Babouche slipper
  maaruf: (
    <g>
      <path d="M4 32 C6 26 14 25 20 25 C28 25 34 20 40 18 C44 17 46 19 44 22 C42 26 40 30 40 34 C40 37 37 38 34 38 H8 C5 38 3.5 35 4 32 Z" />
      <path d="M40 18 C43 13 46 13 46 16" class="line" />
      <path d="M10 33 H36" class="cut" />
    </g>
  ),
  // Open book
  scheherazade: (
    <g>
      <path d="M24 14 C18 10 10 9 4 10 V36 C10 35 18 36 24 40 Z" />
      <path d="M24 14 C30 10 38 9 44 10 V36 C38 35 30 36 24 40 Z" class="alt" />
      <path d="M8 16 C12 15.5 16 16 20 18 M8 22 C12 21.5 16 22 20 24 M28 18 C32 16 36 15.5 40 16 M28 24 C32 22 36 21.5 40 22" class="cut" />
    </g>
  ),
  // Dhow under sail
  sindbad: (
    <g>
      <path d="M22 4 V32" class="line" />
      <path d="M23 6 C32 12 38 22 38 30 H23 Z" />
      <path d="M21 10 C16 16 12 24 12 30 H21 Z" class="alt" />
      <path d="M4 33 H44 C42 38 36 41 28 41 H16 C10 41 6 38 4 33 Z" />
      <path d="M2 45 C8 43 12 47 18 45 S28 43 34 45 S42 47 46 45" class="line" />
    </g>
  ),
  // Emerald (zumurrud)
  zumurrud: (
    <g>
      <path d="M14 8 H34 L44 20 L24 42 L4 20 Z" />
      <path d="M4 20 H44 M14 8 L20 20 L24 42 L28 20 L34 8 M20 20 L24 8 L28 20" class="cut" />
    </g>
  ),
};

export function Emblem({ character, size = 48 }: { character: CharacterId; size?: number }) {
  return (
    <svg class={`emblem emblem-${character}`} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {EMBLEMS[character]}
    </svg>
  );
}

/** Small glyphs for the encounter sources. */
export function SourceIcon({ kind }: { kind: string }) {
  const paths: Record<string, JSX.Element> = {
    character: <path d="M12 3 a4 4 0 1 1 0 8 a4 4 0 1 1 0 -8 M4 21 C4 15 8 13 12 13 S20 15 20 21 Z" />,
    terrain: <path d="M2 20 L9 8 L13 14 L16 10 L22 20 Z" />,
    city: <path d="M3 21 V11 L6 8 L9 11 V21 M9 21 V6 C9 3.5 15 3.5 15 6 V21 M15 21 V12 L18 9 L21 12 V21 Z M12 1.5 V3.5" />,
    chart: <path d="M4 3 H20 V21 H4 Z M8 8 H16 M8 12 H16 M8 16 H13" />,
    matrix: <path d="M3 3 H21 V21 H3 Z M3 9 H21 M3 15 H21 M9 3 V21 M15 3 V21" />,
    paragraph: <path d="M10 4 H19 M15 4 V20 M10 4 C6 4 4 6 4 8.5 S6 13 10 13 V20" />,
    place: <path d="M12 2 L14.5 9 H22 L16 13.5 L18.5 21 L12 16.5 L5.5 21 L8 13.5 L2 9 H9.5 Z" />,
    status: <path d="M12 2 A10 10 0 1 1 11.9 2 Z M12 7 V13 M12 16.5 V17" />,
  };
  return (
    <svg class="source-icon" width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
      {paths[kind]}
    </svg>
  );
}
