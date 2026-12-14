# Project rules
- Keep quote tax calculations in `src/types/presupuesto.ts`; materials have embedded IVA, while labor adds IVA only when its persisted `incluir_iva` flag is true, so all quote surfaces agree.
- Persist per-item tax flags through both simple and alternative save/load paths to preserve quote calculations when reopening history.