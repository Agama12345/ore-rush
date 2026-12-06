# Ore Rush – serwer multiplayer

Najprościej: rozpakuj `ore-rush-server.zip` i kliknij `start.bat`.
Ręcznie: `cd server && npm install && node index.js` (port 8080, inny: `node index.js 9000`).

W grze: menu → 🌐 Multiplayer → adres `ws://IP:8080`.

## Konta
- Nazwa 3–16 znaków, hasło 4–64 znaków, e-mail nieobowiązkowy (tylko zapisany przy koncie, nic nie jest wysyłane).
- Serwer pozwala założyć maksymalnie **3 konta** (zmiana: zmienna `MAX_ACCOUNTS`).
- Hasła są przechowywane jako hash (scrypt). Po 8 złych próbach z jednego adresu logowanie jest blokowane na 10 minut.
- Jedno konto może być zalogowane tylko raz naraz.

## Zapis
- `world.json` – ziarno świata i wszystkie zmienione bloki,
- `accounts.json` – konta i miejsce, w którym gracz skończył grę (wraca tam po zalogowaniu).
Pliki zapisują się co 10 s i przy zamknięciu serwera. Katalog można zmienić zmienną `DATA_DIR`.
Uwaga: darmowy hosting bez dysku (np. Render) kasuje te pliki przy restarcie.
