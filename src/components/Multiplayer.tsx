import { useEffect, useRef, useState } from "react";

export type ChatLine = { id: number; name: string; text: string };

export function MultiplayerDialog({
  defaultName,
  onConnect,
  onClose,
}: {
  defaultName: string;
  onConnect: (url: string, name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(() => {
    try {
      return localStorage.getItem("orerush-server") || "ws://localhost:8080";
    } catch {
      return "ws://localhost:8080";
    }
  });
  const [nick, setNick] = useState(defaultName || "Gracz");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    let address = url.trim();
    if (!/^wss?:\/\//i.test(address)) address = "ws://" + address;
    if (!/:\d+$/.test(address.replace(/^wss?:\/\/[^/]*?(?=:\d+$|$)/i, (m) => m)) && !/:\d+(\/|$)/.test(address) && address.startsWith("ws://")) address += ":8080";
    setBusy(true);
    setError("");
    try {
      try {
        localStorage.setItem("orerush-server", url.trim());
      } catch {}
      await onConnect(address, nick.trim() || "Gracz");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się połączyć.");
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="w-full max-w-[420px] rounded-2xl border-2 border-ink/20 bg-paper p-5 text-ink shadow-2xl">
        <h2 className="font-pixel text-lg uppercase">🌐 Multiplayer</h2>
        <p className="mt-1 text-sm text-ink/70">Wspólny świat: widzicie się nawzajem, razem budujecie i kopiecie, pisze się na czacie (T).</p>
        <label className="mt-4 block text-xs font-bold uppercase text-ink/60">Twój nick</label>
        <input value={nick} maxLength={16} onChange={(e) => setNick(e.target.value)} className="mt-1 w-full rounded-lg border-2 border-ink/20 bg-white px-3 py-2 text-base" />
        <label className="mt-3 block text-xs font-bold uppercase text-ink/60">Adres serwera</label>
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !busy && submit()}
          placeholder="ws://adres:8080"
          className="mt-1 w-full rounded-lg border-2 border-ink/20 bg-white px-3 py-2 font-mono text-sm"
        />
        <p className="mt-1 text-xs text-ink/55">Serwer uruchomisz komendą: <code>cd server &amp;&amp; npm install &amp;&amp; node index.js</code></p>
        {error && <p className="mt-3 rounded-lg bg-red-100 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
        <div className="mt-4 flex gap-2">
          <button type="button" disabled={busy} onClick={submit} className="flex-1 rounded-xl bg-gold px-4 py-2.5 font-pixel text-sm uppercase text-ink disabled:opacity-60">
            {busy ? "Łączenie…" : "Dołącz"}
          </button>
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border-2 border-ink/20 px-4 py-2.5 font-pixel text-sm uppercase">
            Anuluj
          </button>
        </div>
      </div>
    </div>
  );
}

export function ChatOverlay({ lines, open, onSend, onClose }: { lines: ChatLine[]; open: boolean; onSend: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState(Date.now());
  const stamps = useRef(new Map<number, number>());

  for (const l of lines) if (!stamps.current.has(l.id)) stamps.current.set(l.id, Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (open) {
      setText("");
      window.setTimeout(() => input.current?.focus(), 30);
    }
  }, [open]);

  const visible = open ? lines.slice(-12) : lines.filter((l) => now - (stamps.current.get(l.id) ?? 0) < 9000).slice(-6);
  return (
    <div className="pointer-events-none fixed bottom-24 left-3 z-30 w-[min(420px,86vw)] text-sm text-white" style={{ textShadow: "0 1px 2px #000" }}>
      {visible.map((l) => (
        <div key={l.id} className="mb-0.5 rounded bg-black/45 px-2 py-0.5">
          {l.name ? <b className="text-gold">{l.name}: </b> : <i className="text-white/70">* </i>}
          <span className={l.name ? "" : "italic text-white/80"}>{l.text}</span>
        </div>
      ))}
      {open && (
        <input
          ref={input}
          value={text}
          maxLength={200}
          placeholder="Napisz wiadomość…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") {
              if (text.trim()) onSend(text.trim());
              onClose();
            } else if (e.key === "Escape") onClose();
          }}
          className="pointer-events-auto mt-1 w-full rounded bg-black/70 px-2 py-1.5 text-white outline-none"
        />
      )}
    </div>
  );
}
