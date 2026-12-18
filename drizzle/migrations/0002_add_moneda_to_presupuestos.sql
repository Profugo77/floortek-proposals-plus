ALTER TABLE public.presupuestos
  ADD COLUMN moneda text NOT NULL DEFAULT 'ARS' CHECK (moneda IN ('ARS','USD')),
  ADD COLUMN total_usd numeric NOT NULL DEFAULT 0;

ALTER TABLE public.presupuesto_alternativas
  ADD COLUMN moneda text NOT NULL DEFAULT 'ARS' CHECK (moneda IN ('ARS','USD'));

COMMENT ON COLUMN public.presupuestos.total IS 'Total en pesos (ARS). El total en dólares va en total_usd.';
COMMENT ON COLUMN public.presupuestos.total_usd IS 'Total en dólares (USD) del presupuesto o de sus alternativas en dólares.';