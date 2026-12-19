/**
 * A small always-on-top window for the watch-along, through the Document
 * Picture-in-Picture API (Chrome and Edge on desktop). It floats over whatever
 * the member is watching in another tab or app, so the club's reactions arrive
 * beside the film instead of behind it.
 *
 * The window is a blank document this tab owns: React portals into its body,
 * and the page's stylesheets are copied in so it looks like the room.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

interface DocumentPictureInPicture extends EventTarget {
    requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
    readonly window: Window | null;
}

declare global {
    interface Window {
        documentPictureInPicture?: DocumentPictureInPicture;
    }
}

const api = (): DocumentPictureInPicture | null =>
    typeof window !== 'undefined' ? (window.documentPictureInPicture ?? null) : null;

export const floatingSupported = (): boolean => api() !== null;

/**
 * Copies the page's styles into the floating window. Linked sheets are linked
 * again, by their resolved address, so fonts and images inside them resolve
 * the same way; inline `<style>` (Vite's in development) is copied as text.
 */
function copyStyles(target: Document): void {
    const base = target.createElement('base');
    base.href = document.baseURI;
    target.head.appendChild(base);

    for (const sheet of Array.from(document.styleSheets)) {
        if (sheet.href) {
            const link = target.createElement('link');
            link.rel = 'stylesheet';
            link.href = sheet.href;
            if (sheet.media.mediaText) link.media = sheet.media.mediaText;
            target.head.appendChild(link);
            continue;
        }
        try {
            const style = target.createElement('style');
            style.textContent = Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
            target.head.appendChild(style);
        } catch {
            // A sheet the page can't read can't be copied either.
        }
    }

    target.documentElement.className = document.documentElement.className;
    target.documentElement.style.colorScheme = 'dark';
    target.body.style.margin = '0';
    target.body.style.background = '#000';
}

export function useFloatingWindow(title: string) {
    const [floating, setFloating] = useState<Window | null>(null);
    const floatingRef = useRef<Window | null>(null);
    floatingRef.current = floating;

    const open = useCallback(async (): Promise<boolean> => {
        const pip = api();
        if (!pip) return false;
        if (floatingRef.current) {
            floatingRef.current.focus();
            return true;
        }
        try {
            const win = await pip.requestWindow({ width: 340, height: 460 });
            copyStyles(win.document);
            win.document.title = title;
            win.addEventListener('pagehide', () => setFloating(null), { once: true });
            setFloating(win);
            return true;
        } catch {
            // Refused (no user gesture, or the browser said no): stay in the tab.
            return false;
        }
    }, [title]);

    const close = useCallback(() => {
        floatingRef.current?.close();
        setFloating(null);
    }, []);

    useEffect(() => {
        if (floating) floating.document.title = title;
    }, [floating, title]);

    // Leaving the watch-along takes the window with it.
    useEffect(() => () => floatingRef.current?.close(), []);

    return { supported: floatingSupported(), floating, open, close };
}
