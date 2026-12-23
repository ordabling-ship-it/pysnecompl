# Pysne.com.pl — Claude Code

## Komendy projektu
- `pnpm run typecheck` — sprawdzenie typów (całe monorepo)
- `pnpm --filter @workspace/api-server run test` — testy API
- `pnpm run build:production` — budowa frontendu i API
- `pnpm --filter @workspace/api-server run dev` — API lokalnie (wymaga DATABASE_URL)
- `pnpm --filter @workspace/api-spec run codegen` — regeneracja klienta API po zmianie openapi.yaml

## Układ monorepo
- `artifacts/api-server/` — Express 5, backend
- `artifacts/treasure-hunt/` — React + Vite, frontend
- `lib/api-spec/` — OpenAPI spec + orval
- `lib/api-zod/` — typy Zod z wygenerowanego API
- `lib/api-client-react/` — klient API dla Reacta
- `lib/db/` — Drizzle schemat i połączenie
- `scripts/` — skrypty pomocnicze

## Zasady o pieniądzach i sekretach
- Nigdy nie commituj sekretów (.env, klucze Stripe, tokeny webhooków).
- `DATABASE_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SESSION_SECRET` — ustawiaj w Renderze lub lokalnym `.env`.
- `.env` jest w `.gitignore` — nie dodawaj go do repo.
- Wszystkie kwoty w groszach (PLN), zaokrąglaj raz na sumie zestawienia.
- Nowe płatne funkcje włączaj flagami, domyślnie wyłączonymi na produkcji.

## Zasady pracy
- Pracuj na gałęzi `feat/etap-N-nazwa`, nigdy bezpośrednio na `main` (auto-deploy na produkcję).
- Dla pieniędzy, uprawnień i statusów: najpierw test, potem kod.
- Przed PR: `pnpm run typecheck`, `pnpm --filter @workspace/api-server run test`, `pnpm run build:production`.
- Nie edytuj plików w katalogach `generated` ręcznie — używaj `codegen`.
