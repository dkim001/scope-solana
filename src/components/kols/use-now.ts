import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  const id = setInterval(cb, 30_000);
  return () => clearInterval(id);
};
const clientNow = () => Math.floor(Date.now() / 60_000) * 60;

/**
 * (Client components only.) Now in unix seconds, rounded to the minute. The server render and hydration
 * use the sweep time (`serverNow`), so the markup matches; the client then
 * switches to its own clock and ticks every 30 seconds.
 */
export function useNow(serverNow: number): number {
  return useSyncExternalStore(subscribe, clientNow, () => serverNow);
}
