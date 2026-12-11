import { useEffect, useRef, useState } from "react";
import { resetCall, serverAddress, takeIssuedToken, type NetAuth } from "../game/net";
import { clearLogin, knownServers, readSaved, rememberServer, saveLogin } from "../game/session";

export type ChatLine = { id: number; name: string; text: string };

export function MultiplayerDialog({
  defaultName,
  onConnect,
  onClose,
  gate = false,
  initialError = "",
}: {
  defaultName: string;
  onConnect: (url: string, auth: NetAuth) => Promise<void>;
  onClose: () => void;
  /** shown at launch: the close button then means "play offline" */
  gate?: boolean;
  initialError?: string;
}) {
  const read = (key: string, fallback: string) => {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  };
  const [url, setUrl] = useState(() => read("orerush-server", "ws://localhost:8080"));
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "recover">(() => (read("orerush-has-account", "") ? "login" : "register"));
  const [nick, setNick] = useState(() => read("orerush-account", defaultName || ""));
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const saved = readSaved();
  const [remember, setRemember] = useState(true);
  const [askEvery, setAskEvery] = useState(() => saved?.askEvery ?? 7);
  const [info, setInfo] = useState("");
  const [step, setStep] = useState<"ask" | "code">("ask");
  const [code, setCode] = useState("");
  const [recKey, setRecKey] = useState("");
  const [byMail, setByMail] = useState(false);

  const address = () => serverAddress(url);

  const goto = (m: typeof mode) => {
    setMode(m);
    setError("");
    setInfo("");
    setStep("ask");
    setCode("");
    setPassword("");
    setRecKey("");
    setByMail(false);
  };

  /* forgot the password: account name + recovery key (shown at sign-up) -> new password */
  const submitKey = async () => {
    setBusy(true);
    setError("");
    setInfo("");
    const result = await resetCall(address(), { t: "reset-key", name: nick.trim(), key: recKey.trim(), password });
    setBusy(false);
    if (!result.ok) return setError(result.text);
    setInfo(result.text);
    setPassword("");
    setRecKey("");
    setMode("login");
  };

  /* forgot the password (name + e-mail) / recover the account (e-mail only): ask for a code, then set a new password */
  const submitReset = async () => {
    setBusy(true);
    setError("");
    setInfo("");
    const base = { name: mode === "forgot" ? nick.trim() : "", email: email.trim() };
    const result =
      step === "ask"
        ? await resetCall(address(), { t: "reset-request", ...base })
        : await resetCall(address(), { t: "reset-confirm", ...base, code: code.trim(), password });
    setBusy(false);
    if (!result.ok) return setError(result.text);
    if (step === "ask") {
      setInfo(result.text);
      setStep("code");
    } else {
      setInfo(result.text);
      setPassword("");
      setCode("");
      setStep("ask");
      setMode("login");
    }
  };

  const submit = async () => {
    const addr = address();
    setBusy(true);
    setError("");
    try {
      try {
        localStorage.setItem("orerush-server", url.trim());
        localStorage.setItem("orerush-account", nick.trim());
      } catch {}
      await onConnect(addr, { mode: mode === "register" ? "register" : "login", name: nick.trim(), password, email: email.trim(), remember });
      const token = takeIssuedToken();
      try {
        localStorage.setItem("orerush-has-account", "1");
      } catch {}
      rememberServer(url);
      if (remember && token) saveLogin(url.trim(), nick.trim(), token, askEvery);
      else clearLogin();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się połączyć.");
      setInfo("");
      setBusy(false);
    }
  };

  const field = "mt-1 w-full rounded-lg border-2 border-ink/20 bg-white px-3 py-2 text-base";
  const label = "mt-3 block text-xs font-bold uppercase text-ink/60";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="max-h-[94vh] w-full max-w-[420px] overflow-y-auto rounded-2xl border-2 border-ink/20 bg-paper p-5 text-ink shadow-2xl">
        <h2 className="font-pixel text-lg uppercase">{gate ? "Zaloguj się" : "🌐 Multiplayer"}</h2>
        <p className="mt-1 text-sm text-ink/70">{gate ? "Konto jest na serwerze, który wybierzesz poniżej. Zalogujesz się raz, a do wspólnego świata wejdziesz potem jednym kliknięciem w Multiplayer. Możesz też grać offline." : "Wspólny świat. Zapisuje się razem z miejscem, w którym skończyłeś grę."}</p>
        {mode === "login" || mode === "register" ? (
          <div className="mt-3 flex gap-2">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                disabled={busy}
                onClick={() => goto(m)}
                className={`flex-1 rounded-lg border-2 px-3 py-1.5 font-pixel text-xs uppercase ${mode === m ? "border-ink bg-gold" : "border-ink/20"}`}
              >
                {m === "login" ? "Zaloguj" : "Załóż konto"}
              </button>
            ))}
          </div>
        ) : (
          <h3 className="mt-3 font-pixel text-sm uppercase">{mode === "forgot" ? "Zapomniałem hasła" : "Odzyskaj konto (e-mail)"}</h3>
        )}
        {(mode === "login" || mode === "register" || mode === "forgot") && (
          <>
            <label className={label}>Nazwa konta</label>
            <input value={nick} maxLength={16} autoComplete="username" onChange={(e) => setNick(e.target.value)} className={field} />
          </>
        )}
        {(mode === "login" || mode === "register") && (
          <>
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
          </>
        )}
        {mode === "forgot" && !byMail && (
          <>
            <label className={label}>Klucz odzyskiwania</label>
            <input value={recKey} maxLength={14} placeholder="ABCD-EFGH-JKLM" onChange={(e) => setRecKey(e.target.value.toUpperCase())} className={`${field} font-mono tracking-wider`} />
            <label className={label}>Nowe hasło</label>
            <input type="password" value={password} maxLength={64} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} className={field} />
            <p className="mt-1 text-xs text-ink/55">Klucz dostałeś przy zakładaniu konta (lub przy pierwszym logowaniu na starym koncie). Nie masz go? Użyj e-maila poniżej.</p>
          </>
        )}
        {(mode === "register" || (mode === "forgot" && byMail) || mode === "recover") && (
          <>
            <label className={label}>{mode === "register" ? "E-mail (nieobowiązkowy, potrzebny do odzyskania konta)" : "E-mail przypisany do konta"}</label>
            <input type="email" value={email} maxLength={100} onChange={(e) => setEmail(e.target.value)} className={field} />
          </>
        )}
        {mode === "recover" && <p className="mt-1 text-xs text-ink/55">Nie pamiętasz nazwy konta? Wpisz sam e-mail. Nazwę znajdziesz w wiadomości z kodem.</p>}
        {((mode === "forgot" && byMail) || mode === "recover") && step === "code" && (
          <>
            <label className={label}>Kod z e-maila</label>
            <input value={code} inputMode="numeric" maxLength={6} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`${field} font-mono tracking-widest`} />
            <label className={label}>Nowe hasło</label>
            <input type="password" value={password} maxLength={64} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} className={field} />
          </>
        )}
        {mode === "register" && <p className="mt-1 text-xs text-ink/55">Po założeniu konta dostaniesz klucz odzyskiwania (zapisz go). E-mail jest dodatkową drogą odzyskania konta.</p>}
        <label className={label}>Adres serwera</label>
        <input value={url} list="orerush-servers" onChange={(e) => setUrl(e.target.value)} placeholder="ws://adres:8080" className={`${field} font-mono text-sm`} />
        <datalist id="orerush-servers">
          {knownServers().map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
        {(mode === "login" || mode === "register") && (
          <div className="mt-4 rounded-lg border-2 border-ink/15 bg-white/60 px-3 py-2.5">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              Zapamiętaj logowanie na tym komputerze
            </label>
            {remember && (
              <>
                <p className="mt-2 text-xs font-bold uppercase text-ink/60">Zapytaj o hasło ponownie</p>
                <div className="mt-1 flex gap-1.5">
                  {([[1, "Co 1 dzień"], [7, "Co tydzień"], [0, "Nigdy"]] as const).map(([v, text]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setAskEvery(v)}
                      className={`flex-1 rounded-lg border-2 px-2 py-1 font-pixel text-xs ${askEvery === v ? "border-ink bg-gold" : "border-ink/20"}`}
                    >
                      {text}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={1}
                  max={100}
                  step={1}
                  value={askEvery === 0 ? 100 : askEvery}
                  onChange={(e) => setAskEvery(Number(e.target.value))}
                  className={`mt-2 w-full ${askEvery === 0 ? "opacity-40" : ""}`}
                  aria-label="Liczba dni do ponownego pytania o hasło"
                />
                <p className="text-xs text-ink/65">{askEvery === 0 ? "Nigdy: gra loguje Cię sama." : `Co ${askEvery} ${askEvery === 1 ? "dzień" : "dni"} (suwak: 1–100 dni).`}</p>
              </>
            )}
          </div>
        )}
        {info && <p className="mt-3 rounded-lg bg-green-100 px-3 py-2 text-sm font-semibold text-green-800">{info}</p>}
        {error && <p className="mt-3 rounded-lg bg-red-100 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={mode === "forgot" && !byMail ? submitKey : mode === "forgot" || mode === "recover" ? submitReset : submit}
            className="flex-1 rounded-xl bg-gold px-4 py-2.5 font-pixel text-sm uppercase text-ink disabled:opacity-60"
          >
            {busy
              ? "Łączenie…"
              : mode === "login"
                ? gate ? "Zaloguj" : "Zaloguj i graj"
                : mode === "register"
                  ? gate ? "Załóż konto" : "Załóż konto i graj"
                  : mode === "forgot" && !byMail
                    ? "Ustaw nowe hasło"
                  : step === "ask"
                    ? "Wyślij kod na e-mail"
                    : "Ustaw nowe hasło"}
          </button>
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border-2 border-ink/20 px-4 py-2.5 font-pixel text-sm uppercase">
            {gate ? "Graj offline" : "Anuluj"}
          </button>
        </div>
        {mode === "login" && (
          <div className="mt-3 flex justify-between text-xs">
            <button type="button" disabled={busy} onClick={() => goto("forgot")} className="underline">Zapomniałem hasła</button>
            <button type="button" disabled={busy} onClick={() => goto("recover")} className="underline">Odzyskaj konto</button>
          </div>
        )}
        {mode === "forgot" && (
          <button type="button" disabled={busy} onClick={() => setByMail(!byMail)} className="mt-3 block text-xs underline">
            {byMail ? "Mam klucz odzyskiwania" : "Nie mam klucza – kod na e-mail"}
          </button>
        )}
        {(mode === "forgot" || mode === "recover") && (
          <button type="button" disabled={busy} onClick={() => goto("login")} className="mt-3 text-xs underline">← Wróć do logowania</button>
        )}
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
