import React from "react";

const paths = {
  logo: "M5 8h14l1 12H4L5 8Zm4 0V6a3 3 0 0 1 6 0v2m-6 7h6",
  right: "m9 6 6 6-6 6", left: "m15 6-6 6 6 6", up: "m6 15 6-6 6 6", down: "m6 9 6 6 6-6",
  layers: "m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5",
  grid: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
  phone: "M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm3 17h2",
  desktop: "M3 4h18v13H3zm9 13v4m-4 0h8",
  eye: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Zm13 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z",
  hidden: "m3 3 18 18M10 6a10 10 0 0 1 2 0c6 0 10 6 10 6a19 19 0 0 1-3 3M6 6c-2 2-4 6-4 6s4 6 10 6c2 0 4-1 5-2",
  plus: "M12 5v14M5 12h14", close: "m6 6 12 12M18 6 6 18", check: "m5 12 4 4L19 6",
  undo: "m9 4-5 5 5 5M4 9h10a5 5 0 0 1 0 10h-3",
  redo: "m15 4 5 5-5 5m5-5H10a5 5 0 0 0 0 10h3",
  move: "M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01",
  banner: "M3 5h18v14H3zm3 10 4-4 3 3 2-2 3 3",
  slides: "M6 4h14v13H6zM3 7v13h14m-7-7 2-2 2 2 2-3 2 3",
  image: "M3 4h18v16H3zm0 12 6-6 4 4 3-3 5 5m-6-9h.01",
  text: "M4 5h16m-8 0v14m-3 0h6m-11-4h2m12 0h2",
  box: "m12 3 8 4v10l-8 4-8-4V7l8-4ZM4 7l8 4 8-4m-8 4v10",
  settings: "M4 7h16M4 17h16M8 4v6m8 4v6",
  copy: "M8 8h13v13H8zM3 16V3h13",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2",
  upload: "M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4",
  external: "M14 4h6v6m0-6-9 9m1-9H4v16h16v-8"
};

export default function StudioIcon({ name, size = 20 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "move" ? 3 : 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name] || paths.layers} />
  </svg>;
}
