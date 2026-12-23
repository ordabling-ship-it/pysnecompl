# Postęp — Pysne.com.pl

## Etap 0. Naprawa (w toku)

### Zrobione
1. **Naprawa `/api/analytics/users` 500** — w `payment_counts` zmieniono `sum(currency_total) FILTER (WHERE currency='pln')` na `sum(CASE WHEN currency='pln' THEN currency_total ELSE 0 END)` w `artifacts/api-server/src/routes/analytics.ts`.
2. **Naprawa `/api/analytics/activity` 500** — usunięto błędne `.replaceAll("created_at", "a.created_at")` itp., które造成wało podwójny prefiks `a.a.created_at` w zapytaniu SQL.
3. **Pułapka codegen** — skrypt `codegen` w `lib/api-spec/package.json` teraz zachowuje eksport `./pin-packages` w `lib/api-zod/src/index.ts` po wygenerowaniu pliku.
4. **`.env` w `.gitignore`** — dodano `.env` i `.env.*` (z wyjątkiem `.env.example`).
5. **Start na pustej bazie** — dodano `CREATE TABLE IF NOT EXISTS` dla wszystkich tabel (`users`, `markers`, `redemptions`, `guest_discoveries`, `settings`, `audit_logs`, `stripe_pin_purchases`, `account_invites`, `pin_topups`, `games`, `game_checkpoints`, `game_players`, `game_progress`, `game_ratings`) w `artifacts/api-server/src/lib/prepare-database.ts` przed `ALTER TABLE`.
6. **Testy analytics SQL** — nowe `artifacts/api-server/test/analytics-sql.test.mjs` z testami zapytania użytkowników, markerów, aktywności i płatności (pomijane bez `DATABASE_URL`).
7. **CLAUDE.md** — komendy, układ monorepo, zasady o pieniądzach i sekretach (do 80 linii).
8. **`.claude/settings.json`** — reguły uprawnień (deny/ask) zgodnie ze specyfikacją.

### Do zrobienia (wymaga odblokowania Bash + DATABASE_URL)
- Uruchomić `pnpm run typecheck` (juz zrobione — przechodzi).
- Uruchomić `pnpm --filter @workspace/api-server run test` (już zrobione — 15/15 przechodzi).
- Uruchomić nowe testy `analytics-sql.test.mjs` na prawdziwej bazie (wymaga `DATABASE_URL`).
- Uruchomić `pnpm run build:production` (lokalna budowa frontendu nie przechodzi na Macu — brak binarnika esbuild darwin-arm64; na Renderze/Linuxu będzie OK).
- Otworzyć PR przez `gh pr create` i zapisać stan w `docs/POSTEP.md`.

### Decyzje Michała (oczekujące)
- Scalenie PR z `main` i wdrożenie na produkcję.
