-- =============================================================================
-- Silkka Sports — 0700 Planes Starter, Pro y Elite (decisión del propietario, 2026-12-04)
-- Se conservan los identificadores (organizador/profesional/empresarial) porque
-- suscripciones, programas de beneficios y pruebas los referencian; cambian el
-- nombre comercial y el precio. Límites y funcionalidades se mantienen.
-- Precios: Starter $699, Pro $1,299, Elite $2,099 (+IVA). Starter no incluye
-- Beneficios Silkka (se activan desde Pro). Player Plus ($299 MXN/mes; antes $149) es una membresía para jugadores: su precio vive en
-- benefit_programs.membership_price_cents (aún no se vende ni se cobra).
-- =============================================================================

update public.plans set name = 'Starter', price_cents = 69900,
  description = 'Para una liga que quiere profesionalizarse.' where id = 'organizador';
update public.plans set name = 'Pro', price_cents = 129900,
  description = 'Para organizadores con varias ligas.' where id = 'profesional';
update public.plans set name = 'Elite', price_cents = 209900,
  description = 'Para empresas deportivas multisede.' where id = 'empresarial';

alter table public.benefit_programs
  add column membership_price_cents bigint check (membership_price_cents is null or membership_price_cents > 0),
  add constraint benefit_programs_membership_price_scope
    check (membership_price_cents is null or audience = 'player');
comment on column public.benefit_programs.membership_price_cents is
  'Precio mensual de una membresía individual (Player Plus). Nulo para programas ligados a un plan.';
