import { useEffect, useState } from "react";
import { sound } from "../game/audio";
import { applyPreset, bindKey, changeSettings, KEY_ACTIONS, keyLabel, resetSettings, useSettings, type KeyAction } from "../game/settings";
import type { Lang } from "../game/i18n";

type Tab = "graphics" | "world" | "sound" | "keys";

type Props = {
  lang: Lang;
  touch: boolean;
  renderDistance: number;
  onRenderDistance: (value: number) => void;
  farView: number;
  onFarView: (value: number) => void;
  onClose: () => void;
};

type Bridge = { getGraphics(): Promise<{ api: "d3d11" | "d3d12" | "sodium" }> };

function Slider({ label, value, min, max, step, show, onChange, onDone }: { label: string; value: number; min: number; max: number; step: number; show: string; onChange: (v: number) => void; onDone?: () => void }) {
  return (
    <label className="block py-2">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[14px] font-medium">{label}</span>
        <span className="font-pixel text-[15px]">{show}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onDone}
        onKeyUp={onDone}
        aria-label={label}
        className="mt-1.5 h-2 w-full cursor-pointer appearance-none rounded-none border-2 border-ink bg-paper-dim accent-[#4aa83b]"
      />
    </label>
  );
}

function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-3 py-2 text-left">
      <span className={`grid h-5 w-5 shrink-0 place-items-center border-[3px] border-ink ${on ? "bg-gold" : "bg-paper"}`}>{on && <span className="h-2 w-2 bg-ink" />}</span>
      <span>
        <span className="block text-[14px] font-medium">{label}</span>
        {hint && <span className="block text-[12px] text-ink/60">{hint}</span>}
      </span>
    </button>
  );
}

function Choice<V extends string | number>({ label, value, options, onChange }: { label: string; value: V; options: [V, string][]; onChange: (v: V) => void }) {
  return (
    <div className="py-2">
      <span className="text-[14px] font-medium">{label}</span>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {options.map(([v, name]) => (
          <button key={String(v)} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`min-w-[64px] flex-1 border-[3px] border-ink px-2 py-1.5 font-pixel text-[15px] font-semibold ${value === v ? "bg-gold" : "bg-paper hover:bg-paper-dim"}`}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function SettingsDialog({ lang, touch, renderDistance, onRenderDistance, farView, onFarView, onClose }: Props) {
  const s = useSettings();
  const [tab, setTab] = useState<Tab>("graphics");
  const [capturing, setCapturing] = useState<KeyAction | null>(null);
  const [maxView, setMaxView] = useState(11);
  const T = (pl: string, en: string) => (lang === "pl" ? pl : en);

  useEffect(() => {
    const bridge = (window as unknown as { orerushDesktop?: Bridge }).orerushDesktop;
    bridge
      ?.getGraphics()
      .then((g) => setMaxView(g.api === "d3d12" ? 16 : 11))
      .catch(() => {});
  }, []);

  useEffect(() => {
    // while a key is being chosen, nothing else may react to it
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (capturing) {
        if (e.code !== "Escape") bindKey(capturing, e.code);
        setCapturing(null);
      } else if (e.code === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [capturing, onClose]);

  const tabs: { id: Tab; label: string }[] = [
    { id: "graphics", label: T("Grafika", "Graphics") },
    { id: "world", label: T("Świat", "World") },
    { id: "sound", label: T("Dźwięk", "Sound") },
    { id: "keys", label: T("Sterowanie", "Controls") },
  ];
  const actionNames: Record<KeyAction, string> = {
    forward: T("Do przodu", "Forward"),
    back: T("Do tyłu", "Back"),
    left: T("W lewo", "Left"),
    right: T("W prawo", "Right"),
    jump: T("Skok", "Jump"),
    sprint: T("Sprint", "Sprint"),
    sneak: T("Schodzenie w dół", "Descend"),
    fly: T("Latanie", "Toggle flying"),
    drop: T("Wyrzuć przedmiot", "Drop item"),
    inventory: T("Ekwipunek", "Inventory"),
    chat: T("Czat (multiplayer)", "Chat (multiplayer)"),
  };
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-ink/70 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={T("Ustawienia", "Settings")} className="flex max-h-[92vh] w-full max-w-[640px] flex-col border-[3px] border-ink bg-paper text-ink shadow-[0_6px_0_#16281c]">
        <div className="flex items-center justify-between border-b-[3px] border-ink px-4 py-3">
          <h2 className="font-pixel text-[24px] font-bold leading-none">{T("Ustawienia", "Settings")}</h2>
          <button type="button" onClick={onClose} className="border-[3px] border-ink bg-gold px-4 py-1.5 font-pixel text-[15px] font-bold shadow-[0_3px_0_#16281c] active:translate-y-[2px] active:shadow-none">
            {T("Gotowe", "Done")}
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <div className="flex shrink-0 gap-1.5 border-b-[3px] border-ink p-3 sm:w-[160px] sm:flex-col sm:border-b-0 sm:border-r-[3px]">
            {tabs.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => setTab(x.id)}
                aria-pressed={tab === x.id}
                className={`flex-1 border-[3px] border-ink px-3 py-2 text-left font-pixel text-[16px] font-semibold sm:flex-none ${tab === x.id ? "bg-gold" : "bg-paper hover:bg-paper-dim"}`}
              >
                {x.label}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
            {tab === "graphics" && (
              <>
                <Choice
                  label={T("Szybkie ustawienie", "Quick preset")}
                  value={"" as string}
                  options={[
                    ["low", T("Niskie", "Low")],
                    ["medium", T("Średnie", "Medium")],
                    ["high", T("Wysokie", "High")],
                  ]}
                  onChange={(v) => applyPreset(v as "low" | "medium" | "high")}
                />
                <Slider label={T("Zasięg widzenia (chunki)", "Render distance (chunks)")} value={renderDistance} min={3} max={touch ? 7 : maxView} step={1} show={String(renderDistance)} onChange={onRenderDistance} />
                <Slider label={T("Daleki widok (bloki)", "Far view (blocks)")} value={farView} min={0} max={1000} step={50} show={String(farView)} onChange={onFarView} />
                <Slider label={T("Pole widzenia", "Field of view")} value={s.fov} min={60} max={110} step={1} show={`${s.fov}°`} onChange={(v) => changeSettings({ fov: v })} />
                <Slider label={T("Ostrość obrazu", "Image sharpness")} value={s.resolution} min={0.5} max={1} step={0.05} show={pct(s.resolution)} onChange={(v) => changeSettings({ resolution: v })} />
                <Toggle label={T("Ostrość dopasowuje się sama", "Adaptive sharpness")} hint={T("Gdy FPS spadają, obraz robi się trochę mniej ostry zamiast się ciąć.", "When the frame rate drops, the picture gets slightly softer instead of stuttering.")} on={s.autoResolution} onChange={(v) => changeSettings({ autoResolution: v })} />
                <Slider label={T("Kołysanie widoku i ręki", "View and hand bobbing")} value={s.bob} min={0} max={1} step={0.1} show={pct(s.bob)} onChange={(v) => changeSettings({ bob: v })} />
                <div className="py-2">
                  <span className="text-[14px] font-medium">{T("Cząsteczki (odłamki, dym)", "Particles (debris, smoke)")}</span>
                  <div className="mt-1.5 flex gap-1.5">
                    {[
                      [0, T("Wyłączone", "Off")],
                      [0.5, T("Mało", "Few")],
                      [1, T("Pełne", "Full")],
                    ].map(([v, name]) => (
                      <button key={String(v)} type="button" aria-pressed={s.particles === v} onClick={() => changeSettings({ particles: v as number })} className={`flex-1 border-[3px] border-ink px-2 py-1.5 font-pixel text-[15px] font-semibold ${s.particles === v ? "bg-gold" : "bg-paper hover:bg-paper-dim"}`}>
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
                <Slider label={T("Jasność", "Brightness")} value={s.brightness} min={0.8} max={1.4} step={0.05} show={pct(s.brightness)} onChange={(v) => changeSettings({ brightness: v })} />
                <Choice label={T("Limit klatek", "Frame rate limit")} value={s.fpsLimit} options={[[0, T("Brak", "None")], [30, "30"], [60, "60"], [120, "120"]]} onChange={(v) => changeSettings({ fpsLimit: v })} />
                <Choice label={T("Celownik", "Crosshair")} value={s.crosshair} options={[["plus", "+"], ["dot", "•"], ["off", T("Brak", "None")]]} onChange={(v) => changeSettings({ crosshair: v })} />
                <Toggle label={T("Chmury", "Clouds")} on={s.clouds} onChange={(v) => changeSettings({ clouds: v })} />
                <Toggle label={T("Pokaż rękę i trzymany przedmiot", "Show hand and held item")} on={s.showHand} onChange={(v) => changeSettings({ showHand: v })} />
                <Toggle label={T("Pokaż licznik FPS", "Show FPS counter")} on={s.showFps} onChange={(v) => changeSettings({ showFps: v })} />
              </>
            )}

            {tab === "world" && (
              <>
                <Choice
                  label={T("Pora roku", "Season")}
                  value={s.season}
                  options={[
                    ["auto", T("Zmienia się", "Cycles")],
                    ["spring", T("Wiosna", "Spring")],
                    ["summer", T("Lato", "Summer")],
                    ["autumn", T("Jesień", "Autumn")],
                    ["winter", T("Zima", "Winter")],
                  ]}
                  onChange={(v) => changeSettings({ season: v })}
                />
                <Slider label={T("Długość pory roku (dni w grze)", "Season length (game days)")} value={s.seasonDays} min={2} max={20} step={1} show={String(s.seasonDays)} onChange={(v) => changeSettings({ seasonDays: v })} />
                <Toggle label={T("Śnieg i deszcz", "Snow and rain")} hint={T("Śnieg zimą, deszcz wiosną.", "Snow in winter, rain in spring.")} on={s.weather} onChange={(v) => changeSettings({ weather: v })} />
                <p className="mt-2 text-[12px] text-ink/60">{T("Tryb Cold Apocalypse zawsze ma zimę.", "Cold Apocalypse is always winter.")}</p>
              </>
            )}

            {tab === "sound" && (
              <>
                <Slider label={T("Głośność ogólna", "Master volume")} value={s.volume} min={0} max={1} step={0.05} show={pct(s.volume)} onChange={(v) => changeSettings({ volume: v })} onDone={() => sound.ui()} />
                <Slider label={T("Wiatr i odgłosy natury", "Wind and ambience")} value={s.ambient} min={0} max={1} step={0.05} show={pct(s.ambient)} onChange={(v) => changeSettings({ ambient: v })} />
                <Toggle label={T("Dźwięki kliknięć w menu", "Menu click sounds")} on={s.uiSounds} onChange={(v) => changeSettings({ uiSounds: v })} />
                <Choice
                  label={T("Styl muzyki", "Music style")}
                  value={s.musicStyle}
                  options={[
                    ["auto", T("Automatyczny", "Automatic")],
                    ["calm", T("Spokojna", "Calm")],
                    ["adventure", T("Przygoda", "Adventure")],
                    ["warm", T("Ciepła", "Warm")],
                    ["night", T("Noc", "Night")],
                    ["winter", T("Zima", "Winter")],
                    ["cave", T("Jaskinia", "Cave")],
                  ]}
                  onChange={(v) => changeSettings({ musicStyle: v })}
                />
                <Slider label={T("Muzyka w tle", "Background music")} value={s.music} min={0} max={1} step={0.05} show={pct(s.music)} onChange={(v) => { changeSettings({ music: v }); sound.applyVolume(); }} />
              </>
            )}

            {tab === "keys" && (
              <>
                <Slider label={T("Czułość myszy", "Mouse sensitivity")} value={s.sensitivity} min={0.3} max={2.5} step={0.05} show={`${s.sensitivity.toFixed(2)}×`} onChange={(v) => changeSettings({ sensitivity: v })} />
                <Toggle label={T("Odwróć oś Y myszy", "Invert mouse Y")} on={s.invertY} onChange={(v) => changeSettings({ invertY: v })} />
                <div className="mt-2 border-t-2 border-ink/20 pt-2">
                  {KEY_ACTIONS.map((a) => (
                    <div key={a} className="flex items-center justify-between gap-3 py-1">
                      <span className="text-[14px] font-medium">{actionNames[a]}</span>
                      <button
                        type="button"
                        onClick={() => setCapturing(capturing === a ? null : a)}
                        className={`min-w-[104px] border-[3px] border-ink px-3 py-1 font-pixel text-[15px] font-semibold shadow-[0_3px_0_#16281c] ${capturing === a ? "bg-gold" : "bg-paper hover:bg-paper-dim"}`}
                      >
                        {capturing === a ? T("naciśnij klawisz…", "press a key…") : keyLabel(s.keys[a], lang)}
                      </button>
                    </div>
                  ))}
                  <p className="mt-2 text-[12px] text-ink/60">{T("Escape anuluje wybór. Jeśli klawisz jest już użyty, oba polecenia zamieniają się miejscami.", "Escape cancels. If a key is already used, the two actions swap keys.")}</p>
                </div>
              </>
            )}

            <button type="button" onClick={() => resetSettings(tab)} className="mt-4 text-[13px] font-medium underline decoration-ink/30 underline-offset-4 hover:text-ink/70">
              {T("Przywróć domyślne w tej zakładce", "Reset this tab")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
