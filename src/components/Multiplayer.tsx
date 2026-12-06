import { useEffect, useRef, useState } from "react";
import type { NetAuth } from "../game/net";

export type ChatLine = { id: number; name: string; text: string };

export function MultiplayerDialog({
  defaultName,
  onConnect,
  onClose,
}: {
  defaultName: string;
  onConnect: (url: string, auth: NetAuth) => Promise<void>;
  onClose: () => void;
}) {
  const read = (key: string, fallback: string) => {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  };
  const [url, setUrl] = useState(() => read("orerush-server", "ws://localhost:8080"));
  const [mode, setMode] = useState<"login" | "register">(() => (read("orerush-has-account", "") ? "login" : "register"));
  const [nick, setNick] = useState(() => read("orerush-account", defaultName || ""));
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    let address = url.trim();
    if (!/^wss?:\/\//i.test(address)) address = "ws://" + address;
    if (address.startsWith("ws://") && !/:\d+(\/|$)/.test(address)) address += ":8080";
    setBusy(true);
    setError("");
    try {
      try {
        localStorage.setItem("orerush-server", url.trim());
        localStorage.setItem("orerush-account", nick.trim());
      } catch {}
      await onConnect(address, { mode, name: nick.trim(), password, email: email.trim() });
      try {
        localStorage.setItem("orerush-has-account", "1");
      } catch {}
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się połączyć.");
      setBusy(false);
    }
  };

  const field = "mt-1 w-full rounded-lg border-2 border-ink/20 bg-white px-3 py-2 text-base";
  const label = "mt-3 block text-xs font-bold uppercase text-ink/60";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="w-full max-w-[420px] rounded-2xl border-2 border-ink/20 bg-paper p-5 text-ink shadow-2xl">
        <h2 className="font-pixel text-lg uppercase">🌐 Multiplayer</h2>
        <p className="mt-1 text-sm text-ink/70">Wspólny świat. Zapisuje się razem z miejscem, w którym skończyłeś grę.</p>
        <div className="mt-3 flex gap-2">
          {(["login", "register"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={busy}
              onClick={() => {
                setMode(m);
                setError("");
              }}
              className={`flex-1 rounded-lg border-2 px-3 py-1.5 font-pixel text-xs uppercase ${mode === m ? "border-ink bg-gold" : "border-ink/20"}`}
            >
              {m === "login" ? "Zaloguj" : "Załóż konto"}
            </button>
          ))}
        </div>
        <label className={label}>Nazwa konta</label>
        <input value={nick} maxLength={16} autoComplete="username" onChange={(e) => setNick(e.target.value)} className={field} />
        <label className={label}>Hasło</label>
        <input
          type="password"
          value={password}
          maxLength={64}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !busy && submit()}
          className={field}
        />
        {mode === "register" && (
          <>
            <label className={label}>E-mail (nieobowiązkowy)</label>
            <input type="email" value={email} maxLength={100} onChange={(e) => setEmail(e.target.value)} className={field} />
            <p className="mt-1 text-xs text-ink/55">E-mail jest tylko zapisany przy koncie (do kontaktu). Gra nie wysyła żadnych wiadomości, więc nie odzyska hasła.</p>
          </>
        )}
        <label className={label}>Adres serwera</label>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="ws://adres:8080" className={`${field} font-mono text-sm`} />
        {error && <p className="mt-3 rounded-lg bg-red-100 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
        <div className="mt-4 flex gap-2">
          <button type="button" disabled={busy} onClick={submit} className="flex-1 rounded-xl bg-gold px-4 py-2.5 font-pixel text-sm uppercase text-ink disabled:opacity-60">
            {busy ? "Łączenie…" : mode === "login" ? "Zaloguj i graj" : "Załóż konto i graj"}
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
