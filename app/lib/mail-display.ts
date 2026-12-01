// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { useSyncExternalStore } from "react";

type DisplayMode = "comfortable" | "compact" | "right" | "bottom" | "off" | "address" | "name" | "both";
const eventName = "agentic-inbox-mail-display";
const current = new Map<string, DisplayMode>();

function subscribe(listener: () => void) {
	const synchronize = (event: StorageEvent) => {
		if (event.key === null) current.clear();
		else current.delete(event.key);
		listener();
	};
	window.addEventListener(eventName, listener);
	window.addEventListener("storage", synchronize);
	return () => {
		window.removeEventListener(eventName, listener);
		window.removeEventListener("storage", synchronize);
	};
}

function usePreference<T extends DisplayMode>(name: string, initial: T, ...alternates: T[]) {
	const key = `agentic-inbox-${name}`;
	const value = useSyncExternalStore(subscribe, () => {
		let saved: string | undefined | null = current.get(key);
		if (!saved) {
			try { saved = window.localStorage.getItem(key); } catch {}
		}
		return alternates.find((option) => option === saved) ?? initial;
	}, () => initial);
	const setValue = (next: string) => {
		if (next !== initial && !alternates.some((option) => option === next)) return;
		current.set(key, next as T);
		try { window.localStorage.setItem(key, next); } catch {}
		window.dispatchEvent(new Event(eventName));
	};
	return [value, setValue] as const;
}

export function useMailDisplay() {
	const [density, setDensity] = usePreference("density", "comfortable", "compact");
	const [readingPane, setReadingPane] = usePreference("reading-pane", "right", "bottom", "off");
	const [mailboxIdentity, setMailboxIdentity] = usePreference("mailbox-identity", "address", "name", "both");
	return { density, readingPane, mailboxIdentity, setDensity, setReadingPane, setMailboxIdentity };
}
