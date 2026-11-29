// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { useEffect, useState, useSyncExternalStore } from "react";

const KEY = "agentic-inbox-language";
const CHANGE = "agentic-inbox-language-change";
let browserLanguage: "en" | "zh-CN" | undefined;

function language() {
	if (browserLanguage) return browserLanguage;
	try {
		return window.localStorage.getItem(KEY) === "zh-CN" ? "zh-CN" : "en";
	} catch {
		return "en";
	}
}

function subscribe(listener: () => void) {
	window.addEventListener(CHANGE, listener);
	const onStorage = (event: StorageEvent) => {
		if (event.key === KEY || event.key === null) {
			browserLanguage = undefined;
			listener();
		}
	};
	window.addEventListener("storage", onStorage);
	return () => {
		window.removeEventListener(CHANGE, listener);
		window.removeEventListener("storage", onStorage);
	};
}

export function useInboxLocale() {
	const locale = useSyncExternalStore(subscribe, language, () => "en");
	return { locale, t: (en: string, zh: string) => locale === "zh-CN" ? zh : en };
}

export function useInboxLanguageControl() {
	const { locale, t } = useInboxLocale();
	const toggle = () => {
		browserLanguage = locale === "zh-CN" ? "en" : "zh-CN";
		try { window.localStorage.setItem(KEY, browserLanguage); } catch {}
		window.dispatchEvent(new Event(CHANGE));
	};
	return { t, toggle };
}

const THEME_KEY = "agentic-inbox-appearance";
type Appearance = "system" | "light" | "dark";

const THEME_CHANGE = "agentic-inbox-appearance-change";
const SYSTEM_THEME = "(prefers-color-scheme: dark)";

function savedAppearance(): Appearance {
	try {
		const saved = window.localStorage.getItem(THEME_KEY);
		if (saved === "light" || saved === "dark") return saved;
	} catch {}
	return "system";
}

function subscribeAppearance(listener: () => void) {
	window.addEventListener(THEME_CHANGE, listener);
	window.addEventListener("storage", listener);
	return () => {
		window.removeEventListener(THEME_CHANGE, listener);
		window.removeEventListener("storage", listener);
	};
}

export function useInboxAppearance() {
	const appearance = useSyncExternalStore(subscribeAppearance, savedAppearance, () => "system" as Appearance);
	const [systemDark, setSystemDark] = useState(false);
	useEffect(() => {
		const system = window.matchMedia(SYSTEM_THEME);
		const apply = () => setSystemDark(system.matches);
		apply();
		system.addEventListener("change", apply);
		return () => system.removeEventListener("change", apply);
	}, []);
	const saveAppearance = (value: string | null) => {
		if (value !== "system" && value !== "light" && value !== "dark") return;
		try { window.localStorage.setItem(THEME_KEY, value); } catch {}
		window.dispatchEvent(new Event(THEME_CHANGE));
	};
	return {
		appearance,
		resolvedAppearance: appearance === "system" ? (systemDark ? "dark" : "light") : appearance,
		saveAppearance,
	};
}
