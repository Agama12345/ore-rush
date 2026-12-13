import { useState } from "react";
import { checkAccount, createAccount, deleteAccount, hasAccounts, lastAccountName, saveLogin, clearLogin } from "../game/session";

/** the general sign-in at launch: an account for this game on this computer. It does not touch any server. */
export function LoginGate({ onDone }: { onDone: (name: string, password: string) => void }) {
  const [mode, setMode] = useState<"login" | "register">(() => (hasAccounts() ? "login" : "register"));
  const [name, setName] = useState(lastAccountName);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [remember, setRemember] = useState(true);
  const [askEvery, setAskEvery] = useState(7);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    let finalName: string | null = null;
    if (mode === "register") {
      if (password !== again) {
        setBusy(false);
        return setError("Hasła nie są takie same.");
      }
      const problem = await createAccount(name, password);
      if (problem) {
        setBusy(false);
        return setError(problem);
      }
      finalName = name.trim();
    } else {
      finalName = await checkAccount(name, password);
      if (!finalName) {
        setBusy(false);
        return setError("Zła nazwa konta albo hasło.");
      }
    }
    if (remember) saveLogin(finalName, password, askEvery);
    else clearLogin();
    setBusy(false);
    onDone(finalName, password);
  };

  const field = "mt-1 w-full rounded-lg border-2 border-ink/20 bg-white px-3 py-2 text-base";
  const label = "mt-3 block text-xs font-bold uppercase text-ink/60";
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/60 p-4">
      <div className="max-h-[94vh] w-full max-w-[420px] overflow-y-auto rounded-2xl border-2 border-ink/20 bg-paper p-5 text-ink shadow-2xl">
        <h2 className="font-pixel text-lg uppercase">Zaloguj się do gry</h2>
        <p className="mt-1 text-sm text-ink/70">Konto jest na tym komputerze. Z serwerem połączysz się dopiero przyciskiem Multiplayer.</p>
        <div className="mt-3 flex gap-2">
          {(["login", "register"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setError("");
                setConfirmDelete(false);
              }}
              className={`flex-1 rounded-lg border-2 px-3 py-1.5 font-pixel text-xs uppercase ${mode === m ? "border-ink bg-gold" : "border-ink/20"}`}
            >
              {m === "login" ? "Zaloguj" : "Załóż konto"}
            </button>
          ))}
        </div>
        <label className={label}>Nazwa konta</label>
        <input value={name} maxLength={16} autoComplete="username" onChange={(e) => setName(e.target.value)} className={field} />
        <label className={label}>Hasło</label>
        <input
          type="password"
          value={password}
          maxLength={64}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && mode === "login" && submit()}
          className={field}
        />
        {mode === "register" && (
          <>
            <label className={label}>Powtórz hasło</label>
            <input type="password" value={again} maxLength={64} autoComplete="new-password" onChange={(e) => setAgain(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} className={field} />
          </>
        )}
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
                  <button key={v} type="button" onClick={() => setAskEvery(v)} className={`flex-1 rounded-lg border-2 px-2 py-1 font-pixel text-xs ${askEvery === v ? "border-ink bg-gold" : "border-ink/20"}`}>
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
        {error && <p className="mt-3 rounded-lg bg-red-100 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
        <button type="button" disabled={busy} onClick={submit} className="mt-4 w-full rounded-xl bg-gold px-4 py-2.5 font-pixel text-sm uppercase text-ink disabled:opacity-60">
          {mode === "login" ? "Zaloguj i graj" : "Załóż konto i graj"}
        </button>
        {mode === "login" && name.trim() && (
          <div className="mt-3 text-xs">
            {confirmDelete ? (
              <span>
                Usunąć konto „{name.trim()}” z tego komputera?{" "}
                <button
                  type="button"
                  className="font-bold underline"
                  onClick={() => {
                    deleteAccount(name);
                    setConfirmDelete(false);
                    setPassword("");
                    if (!hasAccounts()) setMode("register");
                  }}
                >
                  Tak, usuń
                </button>{" "}
                <button type="button" className="underline" onClick={() => setConfirmDelete(false)}>
                  Nie
                </button>
              </span>
            ) : (
              <button type="button" className="underline" onClick={() => setConfirmDelete(true)}>
                Zapomniałem hasła (usuń to konto)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
