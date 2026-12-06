# Ore Rush game-card bot for Discord

Ten osobny bot odpowiada kartą gry, gdy ktoś na serwerze wpisze i wyśle wiadomość w formacie `@game Ore Rush`. Karta zawiera opis, obrazek i link do wydań. Nie dodaje Ore Rush do globalnego katalogu Discorda ani nie wyświetla karty w trakcie samego pisania — bot odpowiada po wysłaniu wiadomości.

## Konfiguracja Discorda

1. Utwórz aplikację i bota w [Discord Developer Portal](https://discord.com/developers/applications).
2. W ustawieniach bota włącz **Message Content Intent**.
3. Wygeneruj link zaproszenia z zakresem `bot` i uprawnieniami **View Channels**, **Send Messages** oraz **Embed Links**, a następnie dodaj bota na swój serwer.
4. Ustaw mu na serwerze pseudonim `game`, jeśli chcesz wywoływać kartę jako `@game Ore Rush`.
5. Skopiuj token bota do zmiennej środowiskowej `DISCORD_BOT_TOKEN`. Nie zapisuj tokenu w plikach repozytorium i nikomu go nie wysyłaj.

## Uruchomienie lokalne

W folderze `discord-bot`:

```bash
npm install
npm start
```

Ustaw `DISCORD_BOT_TOKEN` w środowisku przed uruchomieniem. Bot odpowiada tylko, gdy jest uruchomiony i dodany do danego serwera. Aby działał cały czas, trzeba uruchomić go na stale działającym komputerze lub hostingu i dodać token jako sekret.

Adres gry można ustawić zmienną `ORE_RUSH_GAME_URL`; obrazek karty można zmienić przez `ORE_RUSH_IMAGE_URL`.
