# Pysne — kontrola przed wdrożeniem

## Domena

1. W panelu AZ.pl otwórz strefę DNS pysne.com.pl. Delegację obsługują ns6.az.pl, ns7.az.pl i ns8.az.pl.
2. Porównaj rekord A dla @ z 216.24.57.1 i CNAME dla www z pysnecompl.onrender.com. Przy obecnych wartościach nie trzeba nic zmieniać.
3. W Render otwórz pysnecompl → Settings → Custom Domains. Sprawdź obie domeny i certyfikaty. Adres www powinien przekierowywać do https://pysne.com.pl/.
4. Sprawdź /api/healthz, logowanie i pobranie danych z bazy. Sam status HTTP nie gwarantuje działania płatności.

[Dokumentacja DNS Render](https://render.com/docs/configure-other-dns)

## Kopia i powrót

Przed scaleniem zapisz identyfikator działającego wdrożenia i sprawdź dostępne punkty przywracania w Render. Wykonaj świeży pg_dump -Fc z bezpiecznego profilu połączenia do zaszyfrowanego katalogu poza repozytorium. Sprawdź pg_restore --list, odtwórz kopię w osobnej pustej bazie i porównaj liczby kont, pinezek, zakupów oraz salda. Przy awarii aplikacji przywróć poprzednie wdrożenie bez cofania bazy. Nie nadpisuj nowych płatności starszą kopią.

Darmowa usługa WWW usypia się po 15 minutach bez ruchu. Pierwsze żądanie może się opóźnić, co ma znaczenie dla webhooków. Plan bazy jest osobny. Darmowy Postgres wygasa i nie ma wbudowanego odtwarzania. [Limity](https://render.com/docs/free) i [kopie Render](https://render.com/docs/postgresql-backups).

## Test

Wymagany jest istniejący schemat podstawowy z tabelami users, markers i redemptions. Serwer uzupełnia tabele gry przy starcie. Użyj wyłącznie izolowanej bazy testowej i lokalnego serwera. Po kompilacji ustaw PYSNE_TEST_PORT, PYSNE_TEST_CREATOR i PYSNE_TEST_PASSWORD dla testowego Kreatora. Uruchom node --test artifacts/api-server/test/podchody-http.mjs. Test tworzy grę i zużywa jedną testową pinezkę.

![Gra testowa](mapa.jpg)
![Meta na telefonie](meta.jpg)
