import { useSyncExternalStore } from "react";
// Match Tailwind's default md breakpoint, including fractional CSS widths.
const query = "(width < 48rem)";
const subscribe = (notify:()=>void) => { const media=window.matchMedia(query); media.addEventListener("change",notify); return ()=>media.removeEventListener("change",notify); };
const read = () => window.matchMedia(query).matches;
export function useNarrowViewport(){return useSyncExternalStore(subscribe,read,()=>false);}
