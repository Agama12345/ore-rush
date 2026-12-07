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

## Zapis w chmurze (Render i inne hostingi bez dysku)
Na darmowym Renderze pliki znikają po każdym restarcie. Żeby konta i świat zostawały:
1. Wejdź na https://gist.github.com i utwórz **secret gist** (dowolna nazwa pliku, np. `start.txt`, treść `x`). Skopiuj jego ID z adresu (ciąg po nazwie użytkownika).
2. Na https://github.com/settings/tokens utwórz token (classic) z samym uprawnieniem **gist**.
3. W Renderze: serwis → **Environment** → dodaj `GIST_ID` (to ID) i `GITHUB_TOKEN` (token). Nigdzie indziej tokena nie wklejaj.
4. Zapisz. Serwer od tej pory zapisuje konta i świat do gista (co ok. 20 s i przy zamknięciu) i wczytuje je po starcie.

## Odzyskiwanie hasła i konta (kod na e-mail)
W oknie Multiplayer: **Zapomniałem hasła** (nazwa konta + e-mail) albo **Odzyskaj konto** (sam e-mail). Na e-mail przychodzi 6-cyfrowy kod (ważny 10 minut), po wpisaniu go ustawiasz nowe hasło.
Działa tylko dla kont założonych z e-mailem. Jeden e-mail = jedno konto.

Żeby serwer mógł wysyłać e-maile (darmowo, bez własnej domeny):
1. Załóż konto na https://www.brevo.com (darmowy plan: 300 maili dziennie).
2. W Brevo dodaj i potwierdź adres nadawcy (Senders) oraz utwórz klucz API (SMTP & API → API Keys).
3. Ustaw zmienne środowiskowe serwera (na Renderze: Environment): `MAIL_API_KEY` (klucz) i `MAIL_FROM` (potwierdzony adres nadawcy). Klucza nie wklejaj nigdzie indziej.
Bez tych zmiennych kod pojawia się tylko w oknie serwera (właściciel serwera może go przekazać).
