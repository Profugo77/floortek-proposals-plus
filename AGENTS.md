# Project rules
- Keep quote tax calculations in `src/types/presupuesto.ts`; materials have embedded IVA, while labor adds IVA only when its persisted `incluir_iva` flag is true, so all quote surfaces agree.
- Persist per-item tax flags through both simple and alternative save/load paths to preserve quote calculations when reopening history.
- Enforce shared business-table access with authenticated, approved-account policies on both existing and new rows; browser approval checks alone do not protect data.
- Create profiles only through the existing auth lifecycle trigger, never browser inserts, to prevent self-approved account creation.
- Keep currency formatting and per-currency total grouping in `src/types/presupuesto.ts`; amounts in different currencies are never summed or converted, so every quote surface shows one total per currency.
- Merge catalog CSV imports by normalized name and item type through `src/lib/catalogo.ts`, preserving existing IDs and non-imported records and metadata; never clear the catalog during an import.
