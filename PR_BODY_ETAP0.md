## Co naprawia ten PR

Przywraca konfigurację wdrożenia usługi `pysnecompl` na Renderze do stanu, który działał przed nieudanymi wdrożeniami z 6.11.2026 (wszystkie `update_failed`).

## Przyczyna awarii

`render.yaml` na gałęzi `main` wprowadził zmiany, których Render nie zaakceptował na istniejącej usłudze:

| Pole | Co było | Dlaczego psuje wdrożenie |
|------|---------|--------------------------|
| `region: frankfurt` | **immutable pole** — nie da się zmienić regionu istniejącej usługi webowej na Renderze | Usługa `pysnecompl` działa w **Virginia**; próba ustawienia `frankfurt` zostaje odrzucona |
| `startCommand: bash ./scripts/start-pysne.sh` | Skrypt `scripts/start-pysne.sh` nie istnieje na tej usłudze (duplikuje też `prepareDatabase()`) | Usługa nie może się uruchomić |
| `DATABASE_URL fromDatabase: szczecin-hunt-db` | Wskazywałoby na inną instancję Postgres | Produkcja ma własną bazę logiczną `pysne` w tej samej instancji |

## Co się zmieniło

`render.yaml`:
- usunięto `region: frankfurt`
- przywrócono `startCommand: pnpm run start:production`
- przywrócono `DATABASE_URL sync: false` (bez `fromDatabase`)
- usunięto env-vary specyficzne dla nowego bootstrapu (`PYSNE_DB_NAME`, `BOOTSTRAP_ADMIN_*`)

## Weryfikacja

- `pnpm run typecheck` — czysto (serwer API + biblioteki)
- `pnpm --filter @workspace/api-server run test` — **13/13 testów przechodzi**
- Budowa frontendu lokalna nie przechodzi na Macu (brak binarnika esbuild `darwin-arm64` — problem środowiskowy, nie kodowy; na Renderze/Linuxu esbuild pobierze `linux-x64`)

## Co trzeba zrobić po scaleniu

1. Scal PR z `main` — Render zautomatycznie wdroży nową wersję `render.yaml`.
2. Zweryfikuj w panelu Render, czy wdrożenie się powiedzie i `/api/healthz` odpowiada `{"status":"ok"}`.
3. Sprawdź, czy gra Podchody działa od publikacji do mety (kod skarbu, odliczanie 60 min, odbiór przez gościa).
4. Jeśli wdrożenie nadal padnie, podziel się logami z panelu Render — dalsza diagnoza wymaga dostępu do logów usługi.

**Zatwierdza Michał:** scal PR i wdróż na produkcję.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>
