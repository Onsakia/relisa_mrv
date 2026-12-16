import { ReactNode, useEffect, useRef } from "react";
import { create } from "zustand";

type DrawerState = { content: ReactNode | null; title: string; open: (title: string, content: ReactNode) => void; close: () => void };

export const useDrawer = create<DrawerState>((set) => ({
  content: null,
  title: "",
  open: (title, content) => set({ title, content }),
  close: () => set({ content: null }),
}));

export function Drawer() {
  const { content, title, close } = useDrawer();
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!content) return;
    btn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [content, close]);
  if (!content) return null;
  return (
    <aside className="drawer" role="dialog" aria-label={title}>
      <button ref={btn} className="x" onClick={close} aria-label="Close">
        ×
      </button>
      <h2>{title}</h2>
      {content}
    </aside>
  );
}
