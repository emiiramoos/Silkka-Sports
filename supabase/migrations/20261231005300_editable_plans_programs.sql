-- D-17c · Planes y programas editables (pedido del propietario, 2026-12-17).
-- 1. Programas vigentes: Silkka Pro, Player Plus y Coach Pro (próximamente). Pro y Elite se apagan
--    sin borrar filas, para conservar el historial de cotizaciones y auditoría.
-- 2. Las tarjetas públicas de Player Plus y Coach Pro leen sus viñetas de la BD (`highlights`).
-- 3. La BD valida los descuentos por volumen y no deja ocultar un plan con suscripciones vivas.
-- 4. RPC para asignar de una vez las categorías de la tienda que lleva cada programa.
-- La edición sigue protegida por las políticas existentes (`app.is_platform_admin()`).

-- ── Programas ───────────────────────────────────────────────────────────────
alter table public.benefit_programs drop constraint benefit_programs_audience_check;
alter table public.benefit_programs add constraint benefit_programs_audience_check
  check (audience in ('organization', 'player', 'coach'));

create function app.valid_highlights(p text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(cardinality(p), 0) <= 6
    and not exists (select from unnest(p) h where h is null or length(btrim(h)) not between 1 and 140)
$$;

alter table public.benefit_programs
  add column coming_soon boolean not null default false,
  add column highlights text[] not null default '{}' check (app.valid_highlights(highlights)),
  add constraint benefit_programs_name_check check (length(btrim(name)) between 2 and 60),
  add constraint benefit_programs_summary_check check (length(btrim(summary)) between 2 and 400);
comment on column public.benefit_programs.coming_soon is
  'El programa se anuncia en la página pública como «Próximamente» y todavía no se vende.';
comment on column public.benefit_programs.highlights is
  'Viñetas de la tarjeta pública (máximo 6). Se editan desde el panel de superadmin.';

update public.benefit_programs set is_active = false where id in ('profesional', 'empresarial');
update public.benefit_programs
  set highlights = array['Para jugadores mayores de 18 años', 'Plan semanal según tus partidos',
                         'Métricas de temporada y descuento personal en la tienda']
  where id = 'player_plus';
update public.benefit_programs set sort_order = 1 where id = 'player_plus';

insert into public.benefit_programs (id, plan_id, audience, name, discount_pct, summary, is_active, coming_soon, sort_order, highlights)
values ('coach_pro', null, 'coach', 'Coach Pro', 0,
  'Preparación de sesiones de entrenamiento con ayuda de inteligencia artificial.', true, true, 2,
  array['Para entrenadores', 'Preparación de sesiones de entrenamiento con ayuda de inteligencia artificial',
        'Cada categoría de Silkka Pro incluye un pase de regalo'])
on conflict (id) do nothing;

-- ── Planes ──────────────────────────────────────────────────────────────────
-- Pro y Elite ya no se venden. Nadie los tiene contratados; la guarda de abajo lo confirma.
update public.plans set is_active = false where id in ('profesional', 'empresarial');

create function app.valid_volume_discounts(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  t jsonb;
  prev integer := 1;
begin
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 6 then return false; end if;
  for t in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(t) <> 'object' or jsonb_typeof(t->'min_categories') <> 'number'
      or jsonb_typeof(t->'percent') <> 'number' then return false; end if;
    if (t->>'min_categories') !~ '^\d+$' or (t->>'percent') !~ '^\d+$' then return false; end if;
    if (t->>'min_categories')::numeric > 1000 or (t->>'percent')::numeric > 90 then return false; end if;
    if (t->>'min_categories')::integer <= prev then return false; end if;
    prev := (t->>'min_categories')::integer;
  end loop;
  return true;
end;
$$;

alter table public.plans
  add constraint plans_volume_discounts_shape check (app.valid_volume_discounts(volume_discounts)),
  add constraint plans_name_check check (length(btrim(name)) between 2 and 60);

-- Un plan con clientes vivos no se puede ocultar ni apagar desde el panel: rompería su acceso y el alta.
create function app.guard_plan_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id <> old.id then
    raise exception 'El identificador de un plan no se puede cambiar.' using errcode = '22023';
  end if;
  if ((old.is_active and not new.is_active) or (old.is_public and not new.is_public))
    and exists (select from public.subscriptions s where s.plan_id = old.id
                and s.status in ('trialing', 'active', 'past_due', 'grace')) then
    raise exception 'Este plan tiene clientes activos. No se puede ocultar ni desactivar.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger plans_guard before update on public.plans
  for each row execute function app.guard_plan_update();

-- ── Categorías de la tienda por programa ────────────────────────────────────
-- Security invoker: las políticas `store_admin` deciden. La comprobación explícita solo da un error claro.
create function public.admin_set_program_categories(p_program text, p_categories uuid[])
returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_count integer;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores.' using errcode = '42501';
  end if;
  if not exists (select from public.benefit_programs where id = p_program) then
    raise exception 'Programa inexistente.' using errcode = 'P0002';
  end if;
  if exists (select from unnest(coalesce(p_categories, '{}')) c
             where not exists (select from public.benefit_categories bc where bc.id = c)) then
    raise exception 'Categoría inexistente.' using errcode = 'P0002';
  end if;
  delete from public.benefit_program_categories
    where program_id = p_program and not (category_id = any(coalesce(p_categories, '{}')));
  insert into public.benefit_program_categories (program_id, category_id)
    select p_program, c from unnest(coalesce(p_categories, '{}')) c
    on conflict do nothing;
  select count(*) into v_count from public.benefit_program_categories where program_id = p_program;
  return v_count;
end;
$$;
revoke all on function public.admin_set_program_categories(text, uuid[]) from public, anon;
grant execute on function public.admin_set_program_categories(text, uuid[]) to authenticated;
