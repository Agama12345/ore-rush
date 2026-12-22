import { DEFAULT_SERVER } from "../game/session";
import { useEffect, useRef, useState } from "react";
import { wakeServer } from "../game/net";
import type { Lang } from "../game/i18n";

/* thirty pictures taken in the game itself: every season, morning to night */
const PICTURES = Object.values(import.meta.glob("../assets/boot/*.jpg", { eager: true, query: "?url", import: "default" })) as string[];
const shuffled = <T,>(list: T[]) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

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
  { kind: "tip", pl: "Krzesiwo podpala TNT i drewno. Ogień przechodzi na deski, drzewa i wełnę, więc uważaj na domy.", en: "Flint and steel lights TNT and wood. Fire spreads to planks, trees and wool, so mind your houses." },
  { kind: "tip", pl: "Wodą ugasisz ogień: postaw ją obok płomieni albo wylej z wiadra.", en: "Water puts a fire out: place it next to the flames or pour it from a bucket." },
  { kind: "tip", pl: "Krzemień czasem wypada ze żwiru. Z krzemienia i sztabki żelaza zrobisz krzesiwo.", en: "Flint sometimes drops from gravel. Flint and an iron ingot make a flint and steel." },
  { kind: "fact", pl: "Pory roku zmieniają kolor trawy i liści: wiosną kwitną drzewa, jesienią robią się pomarańczowe, a zimą pada śnieg.", en: "Seasons recolour grass and leaves: trees blossom in spring, turn orange in autumn and snow falls in winter." },
  { kind: "tip", pl: "Porę roku i jej długość ustawisz w Ustawieniach, w zakładce Świat. Możesz ją też zatrzymać.", en: "Set the season and its length in Settings under World. You can also freeze it." },
  { kind: "fact", pl: "Tryb Cold Apocalypse to zawsze zima. Przy ognisku robi się cieplej, a pochodnie grzeją trochę.", en: "Cold Apocalypse is always winter. A campfire warms you up and torches give a little heat." },
  { kind: "fact", pl: "Wiosną czasem pada deszcz. Pod dachem go nie zobaczysz ani nie usłyszysz.", en: "It rains now and then in spring. Under a roof you will neither see nor hear it." },
  { kind: "tip", pl: "W Ustawieniach są trzy szybkie wersje grafiki: Niskie, Średnie i Wysokie. Pomagają, gdy gra się tnie.", en: "Settings has three quick graphics presets: Low, Medium and High. Handy when the game stutters." },
  { kind: "tip", pl: "Limit klatek na 60 zmniejsza obciążenie komputera i zużycie baterii w laptopie.", en: "A frame limit of 60 lowers the load on your computer and saves laptop battery." },
  { kind: "fact", pl: "Zapisujesz grę nie tylko przyciskiem: świat zapisuje się sam co kilkadziesiąt sekund.", en: "The game does not only save on a button press: the world saves itself every few dozen seconds." },
  { kind: "fact", pl: "Wieśniacy mieszkają we wsiach, a ich domy mają łóżka. Spróbuj się zdrzemnąć w jednym z nich.", en: "Villagers live in villages and their houses have beds. Try taking a nap in one." },
  { kind: "fact", pl: "W świecie żyją świnie, owce, krowy i kury, ale też zombie, szkielety, creepery i pająki. Zwierzęta dadzą Ci jedzenie.", en: "The world is home to pigs, sheep, cows and chickens, but also zombies, skeletons, creepers and spiders. Animals give you food." },
  { kind: "fact", pl: "Ognisko ma żywy płomień i trzaska, kiedy stoisz blisko. Zimą to najlepszy sposób, żeby się ogrzać.", en: "A campfire has a living flame and crackles when you stand close. In winter it is the best way to warm up." },
  { kind: "tip", pl: "Na serwerze wpisz /list, żeby zobaczyć, kto gra, albo /help, żeby poznać komendy.", en: "On a server type /list to see who is playing or /help for the commands." },
  { kind: "fact", pl: "Muzyka w tle jest tworzona na bieżąco, więc nigdy nie zabrzmi dokładnie tak samo. Ściszysz ją w Ustawieniach.", en: "The background music is generated as you play, so it never sounds exactly the same. Turn it down in Settings." },
  { kind: "tip", pl: "Własną skórkę narysujesz w edytorze skórek w menu głównym. Widać ją też w ręce.", en: "Draw your own skin in the skin editor on the main menu. It shows on your hand too." },
];

type Props = { lang: Lang; engineReady: boolean; onDone: () => void };

/** the first screen: pictures from the game, a tip or fact, and honest progress for what is really loading */
export function BootScreen({ lang, engineReady, onDone }: Props) {
  const pl = lang === "pl";
  const [tipIndex, setTipIndex] = useState(() => Math.floor(Math.random() * TIPS.length));
  const [order] = useState(() => shuffled(PICTURES));
  const [picture, setPicture] = useState(0);
  const [fontsReady, setFontsReady] = useState(false);
  const saved = useRef<string | null>(null);
  if (saved.current === null) {
    try {
      saved.current = localStorage.getItem("orerush-server") || DEFAULT_SERVER;
    } catch {
      saved.current = DEFAULT_SERVER;
    }
  }
  const hasServer = !!saved.current && !/^(wss?:\/\/)?(localhost|127\.)/i.test(saved.current);
  const [server, setServer] = useState<"wait" | "up" | "down">(hasServer ? "wait" : "up");
  const [minTime, setMinTime] = useState(false);
  const [giveUp, setGiveUp] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => setTipIndex((i) => (i + 1) % TIPS.length), 4800);
    const p = window.setInterval(() => setPicture((i) => (i + 1) % Math.max(1, order.length)), 5200);
    const m = window.setTimeout(() => setMinTime(true), 2600);
    const g = window.setTimeout(() => setGiveUp(true), 75000);
    (document.fonts?.ready ?? Promise.resolve()).then(() => setFontsReady(true), () => setFontsReady(true));
    return () => {
      window.clearInterval(t);
      window.clearInterval(p);
      window.clearTimeout(m);
      window.clearTimeout(g);
    };
  }, [order.length]);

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
      {order.slice(Math.max(0, picture - 1), picture + 2).map((src) => (
        <img key={src} src={src} alt="" className={`boot-pic ${src === order[picture] ? "boot-pic-on" : ""}`} draggable={false} />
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
