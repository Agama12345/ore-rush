import { useEffect, useRef, useState } from "react";
import { wakeServer } from "../game/net";
import type { Lang } from "../game/i18n";
import meadow from "../assets/boot/meadow.jpg";
import flowers from "../assets/boot/flowers.jpg";
import desert from "../assets/boot/desert.jpg";

const PICTURES = [meadow, desert, flowers];

type Tip = { kind: "tip" | "fact"; pl: string; en: string };
const TIPS: Tip[] = [
  { kind: "tip", pl: "Prześpij noc w łóżku: rano masz pełne zdrowie. W dzień łóżko skraca czas do wieczora.", en: "Sleep the night through in a bed and you wake up at full health. By day a bed only skips ahead to the evening." },
  { kind: "tip", pl: "Chcesz postawić łóżko, a nie się na nim położyć? Przytrzymaj Shift.", en: "Want to place a bed instead of lying down on it? Hold Shift." },
  { kind: "tip", pl: "Łóżko ma dwie kratki. Potrzebujesz miejsca na zagłówek i nogi.", en: "A bed is two blocks long: leave room for both the head and the foot." },
  { kind: "tip", pl: "Wszystkie klawisze zmienisz w Ustawieniach, w zakładce Sterowanie.", en: "Every key can be changed in Settings, under Controls." },
  { kind: "tip", pl: "Gra sama obniża ostrość obrazu, kiedy klatek robi się za mało. Wyłączysz to w Ustawieniach.", en: "The game lowers sharpness by itself when the frame rate drops. You can switch that off in Settings." },
  { kind: "tip", pl: "Gdy creeper zaczyna syczeć, masz chwilę. Odejdź, zanim wybuchnie.", en: "When a creeper starts to hiss you have a moment. Back away before it blows." },
  { kind: "tip", pl: "Stawiaj pochodnie co kilka kratek w jaskiniach, żeby trafić z powrotem.", en: "Put torches every few blocks in caves so you can find your way back." },
  { kind: "tip", pl: "Na serwerze wpisz /newkey na czacie, żeby dostać nowy klucz odzyskiwania konta.", en: "On a server, type /newkey in chat to get a fresh account recovery key." },
  { kind: "tip", pl: "Nie masz klucza odzyskiwania? Zapisz go od razu po założeniu konta. Pokazuje się raz.", en: "Write the recovery key down right after signing up. It is shown only once." },
  { kind: "fact", pl: "Świat powstaje z ziarna. To samo ziarno daje ten sam świat, dlatego na serwerze wszyscy widzą tę samą mapę.", en: "A world grows from a seed. The same seed gives the same world, which is why everyone on a server sees the same map." },
  { kind: "fact", pl: "W domach we wsiach stoją łóżka, a mieszkają w nich wieśniacy. Odezwą się, gdy podejdziesz blisko.", en: "Village houses have beds, and villagers live in them. They will mumble when you walk up close." },
  { kind: "fact", pl: "Woda, lawa i płomień pochodni są animowane. Zobaczysz to, jeśli postoisz przy nich chwilę.", en: "Water, lava and torch flames are animated. Stand next to them for a moment and you will see." },
  { kind: "fact", pl: "Na serwerze tryb gry zmienia tylko OP. Pierwsze konto na świeżym serwerze dostaje te uprawnienia.", en: "On a server only the OP can change the game mode. The first account on a fresh server becomes OP." },
  { kind: "fact", pl: "Darmowy serwer zasypia, gdy nikt nie gra. Pierwsze wejście po przerwie może potrwać do minuty.", en: "A free server falls asleep when nobody plays. The first join after a break can take up to a minute." },
  { kind: "tip", pl: "Własną skórkę narysujesz w edytorze skórek w menu głównym. Widać ją też w ręce.", en: "Draw your own skin in the skin editor on the main menu. It shows on your hand too." },
];

type Props = { lang: Lang; engineReady: boolean; onDone: () => void };

/** the first screen: pictures from the game, a tip or fact, and honest progress for what is really loading */
export function BootScreen({ lang, engineReady, onDone }: Props) {
  const pl = lang === "pl";
  const [tipIndex, setTipIndex] = useState(() => Math.floor(Math.random() * TIPS.length));
  const [picture, setPicture] = useState(0);
  const [fontsReady, setFontsReady] = useState(false);
  const saved = useRef<string | null>(null);
  if (saved.current === null) {
    try {
      saved.current = localStorage.getItem("orerush-server") || "";
    } catch {
      saved.current = "";
    }
  }
  const hasServer = !!saved.current && !/^(wss?:\/\/)?(localhost|127\.)/i.test(saved.current);
  const [server, setServer] = useState<"wait" | "up" | "down">(hasServer ? "wait" : "up");
  const [minTime, setMinTime] = useState(false);
  const [giveUp, setGiveUp] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => setTipIndex((i) => (i + 1) % TIPS.length), 4800);
    const p = window.setInterval(() => setPicture((i) => (i + 1) % PICTURES.length), 5200);
    const m = window.setTimeout(() => setMinTime(true), 2600);
    const g = window.setTimeout(() => setGiveUp(true), 75000);
    (document.fonts?.ready ?? Promise.resolve()).then(() => setFontsReady(true), () => setFontsReady(true));
    return () => {
      window.clearInterval(t);
      window.clearInterval(p);
      window.clearTimeout(m);
      window.clearTimeout(g);
    };
  }, []);

  useEffect(() => {
    if (!hasServer) return;
    return wakeServer(saved.current!, (ok) => setServer(ok ? "up" : "down"));
  }, [hasServer]);

  const local = engineReady && fontsReady;
  const serverDone = server !== "wait";
  // the game never waits for a slow server for more than a few seconds: it keeps waking in the background
  const ready = local && minTime && (serverDone || giveUp);

  const finish = () => {
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(onDone, 380);
  };
  useEffect(() => {
    if (ready) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const steps = [
    { label: pl ? "Silnik gry i świat" : "Game engine and world", state: engineReady ? "ok" : "work" },
    { label: pl ? "Czcionki i tekstury" : "Fonts and textures", state: fontsReady ? "ok" : "work" },
  ];
  if (hasServer) {
    steps.push({
      label: pl ? "Serwer" : "Server",
      state: server === "up" ? "ok" : server === "down" ? "bad" : giveUp ? "bg" : "work",
    });
  }
  const done = steps.filter((s) => s.state === "ok").length;
  const pct = Math.round(((done + (ready ? 0 : 0.4)) / steps.length) * 100);
  const tip = TIPS[tipIndex];

  return (
    <div className={`boot ${leaving ? "boot-out" : ""}`} role="status" aria-live="polite">
      {PICTURES.map((src, i) => (
        <img key={src} src={src} alt="" className={`boot-pic ${i === picture ? "boot-pic-on" : ""}`} draggable={false} />
      ))}
      <div className="boot-shade" />
      <div className="boot-name">
        Ore Rush
        <span>{pl ? "wczytywanie" : "loading"}</span>
      </div>
      <div className="boot-card" key={tipIndex}>
        <b>{tip.kind === "tip" ? (pl ? "Rada" : "Tip") : pl ? "Ciekawostka" : "Did you know"}</b>
        <p>{pl ? tip.pl : tip.en}</p>
      </div>
      <div className="boot-bottom">
        <ul className="boot-steps">
          {steps.map((s) => (
            <li key={s.label} data-s={s.state}>
              <i aria-hidden />
              {s.label}
              {s.label === (pl ? "Serwer" : "Server") && s.state === "work" && <em>{pl ? " (może to chwilę potrwać)" : " (this can take a moment)"}</em>}
              {s.state === "bg" && <em>{pl ? " (budzi się w tle)" : " (waking in background)"}</em>}
              {s.state === "bad" && <em>{pl ? " (nie odpowiada)" : " (no answer)"}</em>}
            </li>
          ))}
        </ul>
        <div className="boot-bar" aria-hidden>
          <div style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
        <button type="button" className="boot-skip" onClick={finish}>
          {pl ? "Pomiń" : "Skip"}
        </button>
      </div>
    </div>
  );
}
