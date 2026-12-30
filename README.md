# FAGATA – Cancel Tour 2027

Strona przekierowująca na sprzedaż biletów, z rejestrem wejść i wykrywaniem botów. Domena: fagatacanceltour.pl.

- `npm run dev`, `npm run build`
- `src/public` – okładka, zbieranie sygnałów, prywatność; `src/admin` – panel
- `supabase/migrations` – baza; `supabase/functions/t` – rejestr wejść i punktacja (`score.ts`)
- Test punktacji: `deno test --no-check supabase/functions/t/score.test.ts`
- Publikacja: push do `main` (GitHub Actions → Pages). Bazę i funkcję wdraża się osobno.
