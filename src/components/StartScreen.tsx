import { useState } from "react";
import { BUILD } from "../buildInfo";
import type { GameMode } from "../game/VoxelGame";
import type { ScoreEntry } from "../types";
import { t, type Lang } from "../game/i18n";
import { HelpIcon, IconButton, KeyCap, LangSwitch, Leaderboard, PickaxeIcon, PixelButton, SoundIcon, TrophyIcon } from "./ui";

type Props = {
  scores: ScoreEntry[];
  name: string;
  onNameChange: (value: string) => void;
  muted: boolean;
  onToggleSound: () => void;
  onPlay: (mode: GameMode) => void;
  onContinue?: () => void;
  onHelp: () => void;
  isTouch: boolean;
  renderDistance: number;
  onRenderDistance: (value: number) => void;
  lang: Lang;
  onLang: (lang: Lang) => void;
  onSkin: () => void;
  onSettings: () => void;
  onMultiplayer?: () => void;
};

export default function StartScreen({
  scores,
  name,
  onNameChange,
  muted,
  onToggleSound,
  onPlay,
  onContinue,
  onHelp,
  isTouch,
  renderDistance,
  onRenderDistance,
  lang,
  onLang,
  onSkin,
  onSettings,
  onMultiplayer,
}: Props) {
  const best = scores[0]?.score ?? 0;
  const [focus, setFocus] = useState<GameMode | "continue" | "multi" | null>(null);
  const modes: { mode: GameMode; color: string }[] = [
    { mode: "survival", color: "#6cc24a" },
    { mode: "cold", color: "#9fd6e6" },
    { mode: "sprint", color: "#f4c445" },
    { mode: "creative", color: "#f0e2bd" },
  ];
  const sign =
    focus === "continue"
      ? { title: t("continueWorld"), text: lang === "pl" ? "Wracasz do świata zapisanego na tym komputerze, z ekwipunkiem i miejscem, w którym skończyłeś." : "Pick up the world saved on this computer, with your items and where you left off.", note: "" }
      : focus === "multi"
        ? { title: "Multiplayer", text: lang === "pl" ? "Wejdź na serwer znajomych. Każdy ma własne konto, a świat i postać zapisują się na serwerze." : "Join a friend's server. Everyone has an account, and the world and your character are saved on the server.", note: "" }
        : focus
          ? { title: t(`mode.${focus}.title`), text: t(`mode.${focus}.desc`), note: t(`mode.${focus}.badge`) }
          : { title: t("tagline"), text: t("heroText"), note: "" };
  const controls = [
    { keys: ["W", "A", "S", "D"], label: "ctl.move" },
    { keys: ["MOUSE"], label: "ctl.look" },
    { keys: ["LMB"], label: "ctl.mine" },
    { keys: ["RMB"], label: "ctl.place" },
    { keys: ["SPACE"], label: "ctl.jump" },
    { keys: ["E"], label: "ctl.inv" },
    { keys: ["1–9"], label: "ctl.hotbar" },
    { keys: ["F"], label: "ctl.fly" },
  ];

  return (
    <div className="absolute inset-0 z-30 overflow-y-auto overflow-x-hidden">
      <div className="hero-grade pointer-events-none absolute inset-0" />

      <div className="relative flex min-h-full flex-col">
        <header className="safe-header flex items-start justify-between gap-3 px-4 sm:px-7">
          <p className="pointer-events-none font-pixel text-[12px] text-ink/55">build {BUILD}</p>
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
            <LangSwitch lang={lang} onLang={onLang} />
            <PixelButton size="sm" variant="cream" onClick={onSkin}>
              {t("skin.open")}
            </PixelButton>
            <PixelButton size="sm" variant="cream" onClick={onSettings}>
              {lang === "pl" ? "Ustawienia" : "Settings"}
            </PixelButton>
            <IconButton label={muted ? t("unmute") : t("mute")} onClick={onToggleSound}>
              <SoundIcon muted={muted} className="h-5 w-5" />
            </IconButton>
            <IconButton label={t("howToPlay")} onClick={onHelp}>
              <HelpIcon className="h-5 w-5" />
            </IconButton>
          </div>
        </header>

        <main className="flex flex-1 items-center px-4 py-5 sm:px-7">
          <div className="mx-auto w-full max-w-7xl">
            <h1 className="hero-title font-pixel font-bold uppercase">
              <span className="block text-paper">ORE</span>
              <span className="block text-gold">RUSH</span>
            </h1>

            <div className="mt-6 flex flex-col gap-7 md:flex-row md:items-start md:gap-12">
              <div className="menu-list" onMouseLeave={() => setFocus(null)}>
                {onContinue && (
                  <button type="button" className="menu-row" onClick={onContinue} onMouseEnter={() => setFocus("continue")} onFocus={() => setFocus("continue")}>
                    <span className="swatch bg-[#e8b04a]" />
                    {t("continueWorld")}
                  </button>
                )}
                {modes.map(({ mode, color }) => (
                  <button key={mode} type="button" className="menu-row" onClick={() => onPlay(mode)} onMouseEnter={() => setFocus(mode)} onFocus={() => setFocus(mode)}>
                    <span className="swatch" style={{ background: color }} />
                    {t(`mode.${mode}.title`)}
                  </button>
                ))}
                {onMultiplayer && (
                  <>
                    <div className="menu-gap" />
                    <button type="button" className="menu-row menu-row-dark" onClick={onMultiplayer} onMouseEnter={() => setFocus("multi")} onFocus={() => setFocus("multi")}>
                      <span className="swatch bg-[#5aa7e0]" />
                      Multiplayer
                    </button>
                  </>
                )}
              </div>

              <div className="notice">
                <h2 className="font-pixel text-[26px] font-bold leading-none text-ink">{sign.title}</h2>
                <p className="mt-3 text-[15px] font-medium leading-relaxed text-ink/85">{sign.text}</p>
                {sign.note && <p className="mt-3 border-t-2 border-ink/25 pt-2.5 font-pixel text-[13px] text-ink/65">{sign.note}</p>}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <div className="info-pill">
                <TrophyIcon className="h-3.5 w-3.5 text-[#a06b13]" />
                <span className="text-ink/55">{t("best")}</span>
                <span className="text-ink">{best.toLocaleString(lang === "pl" ? "pl-PL" : "en-US")}</span>
              </div>
              <label className="info-pill gap-2">
                <span className="text-ink/55">{t("view")}</span>
                <input
                  type="range"
                  min={3}
                  max={isTouch ? 7 : 11}
                  value={renderDistance}
                  onChange={(e) => onRenderDistance(Number(e.target.value))}
                  aria-label={t("renderDistance")}
                  className="h-1.5 w-20 cursor-pointer appearance-none rounded-full bg-ink/20 accent-[#4aa83b]"
                />
                <span className="text-ink">{renderDistance}</span>
              </label>
              {!isTouch && (
                <div className="flex items-center gap-2">
                  <KeyCap wide>ent</KeyCap>
                  <span className="text-[12px] font-medium text-ink/65">{t("key.survival")}</span>
                  <KeyCap wide>S</KeyCap>
                  <span className="text-[12px] font-medium text-ink/65">{t("key.sprint")}</span>
                  <KeyCap wide>C</KeyCap>
                  <span className="text-[12px] font-medium text-ink/65">{t("key.creative")}</span>
                </div>
              )}
            </div>
          </div>
        </main>

        <footer className="relative px-4 pb-4 sm:px-7 sm:pb-6">
          <div className="mx-auto grid w-full max-w-7xl gap-3 lg:grid-cols-[minmax(0,1fr)_370px]">
            <div className="panel hidden p-4 lg:block">
              <div className="mb-3 flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-[4px] border-2 border-ink/60 bg-[#e7dcbd] text-ink">
                  <PickaxeIcon className="h-3.5 w-3.5" />
                </span>
                <h3 className="font-pixel text-[11px] uppercase tracking-[0.14em] text-ink">{t("fieldManual")}</h3>
              </div>
              <div className="grid grid-cols-2 gap-x-5 gap-y-2.5">
                {controls.map((row) => (
                  <div key={row.label} className="flex items-center gap-2">
                    <div className="flex shrink-0 gap-1">
                      {row.keys.map((key) => (
                        <KeyCap key={key} wide={key.length > 2}>
                          {key}
                        </KeyCap>
                      ))}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-pixel text-[10px] uppercase tracking-wide text-ink/80">{t(row.label)}</p>
                      <p className="truncate text-[10px] text-ink/40">{t(`${row.label}.note`)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <Leaderboard scores={scores} name={name} onNameChange={onNameChange} limit={isTouch ? 3 : 5} compact />
          </div>
        </footer>
      </div>
    </div>
  );
}
