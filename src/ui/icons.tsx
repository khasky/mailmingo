// SPDX-License-Identifier: GPL-3.0-or-later

const PATHS = {
  compose: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  refresh: "M21 12a9 9 0 1 1-3-6.7M21 3v6h-6",
  panel: "M3 4h18v16H3zM15 4v16",
  settings: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M16 4v4M10 10v4M18 16v4",
  back: "M19 12H5M12 19l-7-7 7-7",
  next: "M9 6l6 6-6 6",
  star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z",
  archive: "M3 4h18v4H3zM5 8v12h14V8M10 12h4",
  trash: "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14",
  unread: "M3 5h18v14H3zM3 6l9 7 9-7",
  read: "M3 10l9-6 9 6v10H3zM3 10l9 6 9-6",
  reply: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 6 6v4",
  send: "M22 2L11 13M22 2l-7 20-4-9-9-4z",
  external: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  attachment: "M21 11l-9 9a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8",
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, filled }: { name: IconName; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill={filled ? "currentColor" : "none"} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** A button that shows only an icon; `label` is its tooltip and accessible name. */
export function IconButton({ name, label, onClick, filled, disabled, spinning }: { name: IconName; label: string; onClick: () => void; filled?: boolean; disabled?: boolean; spinning?: boolean }) {
  return (
    <button
      type="button"
      class={`icon-button${spinning ? " spinning" : ""}${filled ? " active" : ""}`}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      <Icon name={name} filled={filled} />
    </button>
  );
}
