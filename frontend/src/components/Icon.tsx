const paths: Record<string, string> = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.35-4.35',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42',
  moon: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  monitor: 'M3 4h18v12H3zM8 20h8M12 16v4',
  // Lucide triangle-alert.
  alert: 'M21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3zM12 9v4M12 17h.01',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  menu: 'M3 6h18M3 12h18M3 18h18',
  chevron: 'M9 6l6 6-6 6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  check: 'M20 6L9 17l-5-5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  reset: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  close: 'M18 6L6 18M6 6l12 12',
  panel: 'M3 4h18v16H3zM9 4v16',
  external: 'M14 3h7v7M10 14L21 3M19 14v7H3V5h7',
  doc: 'M14 2H6v20h12V6zM14 2v4h4M9 13h6M9 17h6',
  box: 'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  font: 'M4 20l6-16 6 16M6.5 14h7M17 20l2.5-6 2.5 6M17.8 18h3.4',
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  history: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  // Lucide grip-vertical: six circles of radius 1 written as arcs.
  grip: 'M9 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0M9 5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0M9 19m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0M15 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0M15 5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0M15 19m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
  graph: 'M5 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 22a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.5 5.5l4.5 12.5M17.5 5.5L13 18M7 4h10',
};

/**
 * Renders an inline stroke icon.
 * @param props Icon name, size and optional class name.
 * @returns An SVG icon element.
 */
const Icon = ({ name, size = 16, className }: { name: keyof typeof paths | string; size?: number; className?: string }) => <svg
  className={className}
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  strokeWidth="2"
  strokeLinecap="round"
  strokeLinejoin="round"
  aria-hidden="true"
>
  <path d={paths[name] ?? ''} />
</svg>;

export default Icon;
