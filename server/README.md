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

## Konta nie wygasają
Serwer nigdy sam nie usuwa kont, także po wielu miesiącach bez logowania. Z kopią w gist wczytuje je po każdym restarcie, a kopię nadpisuje dopiero po udanym odczycie (przy błędzie GitHuba logowanie jest chwilowo zamknięte, a nie puste). Starsze wersje zapisu są w gistcie w zakładce Revisions.

## OP (właściciel)
OP-em jest **pierwsze konto założone na świeżym serwerze** (plus nazwy z zmiennej `OPS`, po przecinku). Tylko OP może przełączać tryb gry (survival/kreatywny) w menu pauzy i pisać na czacie `/reset nazwa nowehaslo` (zmienia hasło dowolnego konta, nikt inny tego nie widzi).

## Zgubiony klucz
Zalogowany gracz pisze na czacie `/newkey` i dostaje nowy klucz (stary przestaje działać). Gracz, który nie ma ani hasła, ani klucza, pisze do właściciela (zmienna `OWNER_CONTACT`, np. nick na Discordzie, pokazuje się w komunikacie błędu), a OP robi `/reset nazwa nowehaslo`.

## Komendy na czacie i strona stanu

- Dla wszystkich: `/list` (kto gra), `/help`, `/newkey`.
- Dla OP: `/say tekst` (ogłoszenie dla wszystkich), `/kick nazwa`, `/reset nazwa nowehaslo`.
- Zwykłe wejście przeglądarką pod adres serwera (http/https) pokazuje stan: ilu graczy, ile kont, czy konta są wczytane. Taki adres budzi też uśpiony serwer na Renderze.
- Serwer co 25 s sprawdza, czy gracze jeszcze żyją, i usuwa „duchy” po zamkniętej grze, więc to samo konto wejdzie od razu. Nowe logowanie na to samo konto przejmuje starą sesję.

## Klucz odzyskiwania (bez e-maila)
Przy założeniu konta gracz dostaje klucz `XXXX-XXXX-XXXX` (pokazuje się raz – trzeba go zapisać). Gdy zapomni hasła: Multiplayer -> **Zapomniałem hasła** -> nazwa konta + klucz + nowe hasło. Po resecie dostaje nowy klucz. Starsze konta dostają klucz przy najbliższym logowaniu.
Usuwanie kont: `delete <nazwa>` albo `deleteall`. Na Renderze (bez konsoli) ustaw zmienną `WIPE_ACCOUNTS=1`, poczekaj na start i usuń ją.
Właściciel serwera może też zresetować hasło w konsoli serwera: `reset <nazwa> <nowehaslo>`.

## Odzyskiwanie hasła i konta (kod na e-mail, opcjonalnie)
W oknie Multiplayer: **Zapomniałem hasła** (nazwa konta + e-mail) albo **Odzyskaj konto** (sam e-mail). Na e-mail przychodzi 6-cyfrowy kod (ważny 10 minut), po wpisaniu go ustawiasz nowe hasło.
Działa tylko dla kont założonych z e-mailem. Jeden e-mail = jedno konto.

Najprościej, bez rejestracji w żadnej usłudze i bez podawania adresu: wysyłka przez **własnego Gmaila** (Google Apps Script, do ok. 100 maili dziennie).
1. Wejdź na https://script.google.com → **Nowy projekt**, usuń zawartość i wklej:

       function doPost(e) {
         var d = JSON.parse(e.postData.contents);
         if (d.secret !== "TWOJE_TAJNE_HASLO") return ContentService.createTextOutput("no");
         MailApp.sendEmail(d.to, d.subject, d.text);
         return ContentService.createTextOutput("ok");
       }

   Zamień `TWOJE_TAJNE_HASLO` na wymyślone długie hasło.
2. **Wdróż → Nowe wdrożenie → Aplikacja internetowa**; „Wykonaj jako: Ja", „Kto ma dostęp: Wszyscy". Zatwierdź uprawnienia (wysyłanie maili) i skopiuj adres aplikacji internetowej (kończy się na `/exec`).
3. Na serwerze (na Renderze: Environment) ustaw `MAIL_WEBHOOK_URL` (ten adres) i `MAIL_WEBHOOK_SECRET` (to samo tajne hasło).

Alternatywa: Brevo (https://www.brevo.com, wymaga adresu firmy) – zmienne `MAIL_API_KEY` i `MAIL_FROM`.
Bez żadnej z tych opcji kod pojawia się tylko w oknie serwera (właściciel serwera może go przekazać).

## Wysyłka przez Outlook / Hotmail (SMTP)
Zmienne środowiskowe serwera: `SMTP_HOST=smtp-mail.outlook.com`, `SMTP_PORT=587`, `SMTP_USER=twój adres@outlook.com`, `SMTP_PASS=hasło aplikacji`.
Hasło aplikacji tworzysz w koncie Microsoft: Zabezpieczenia → Opcje zabezpieczeń zaawansowanych → Hasła aplikacji (wymaga włączonej weryfikacji dwuetapowej).
Uwaga: darmowy Render blokuje porty SMTP, więc ta opcja działa na serwerze uruchomionym u Ciebie (`start.bat`) albo na hostingu z otwartym SMTP.
