-- D-17e · Avisos de Silkka para las organizaciones.
-- El superadmin escribe un aviso (recordatorio, cobro, fin de plan, malas prácticas o
-- general) a una organización. Lo leen en su panel el propietario y los administradores
-- de liga; si Resend está configurado también les llega por correo (uno por persona,
-- para no exponer los correos de los demás). Nadie escribe directo en las tablas:
-- todo pasa por funciones que validan el rol.

-- 1. Liga pública del sitio (para los enlaces de los correos) ----------------------------
-- Vault `site_url` permite apuntar al sitio de pruebas; sin él se usa el dominio final.
create function app.site_url() returns text
language sql stable security definer set search_path = ''
as $$
  select rtrim(coalesce(
    (select nullif(decrypted_secret, '') from vault.decrypted_secrets where name = 'site_url'),
    'https://silkkasports.com'), '/')
$$;
revoke all on function app.site_url() from public, anon, authenticated, service_role;

-- 2. Tablas ------------------------------------------------------------------------------
create table public.org_notices (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind            text not null check (kind in ('reminder', 'billing', 'plan_ending', 'conduct', 'general')),
  title           text not null check (char_length(btrim(title)) between 3 and 120),
  body            text not null check (char_length(btrim(body)) between 1 and 4000),
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  emailed_count   integer not null default 0 check (emailed_count >= 0),
  email_status    text not null default 'not_configured'
                  check (email_status in ('sent', 'partial', 'failed', 'not_configured', 'no_recipients'))
);
create index org_notices_org_created_idx on public.org_notices (organization_id, created_at desc);

create table public.org_notice_reads (
  notice_id       uuid not null references public.org_notices (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (notice_id, user_id)
);
create index org_notice_reads_org_idx on public.org_notice_reads (organization_id);

alter table public.org_notices enable row level security;
alter table public.org_notices force row level security;
alter table public.org_notice_reads enable row level security;
alter table public.org_notice_reads force row level security;

revoke all on public.org_notices, public.org_notice_reads from public, anon, authenticated;
grant select on public.org_notices, public.org_notice_reads to authenticated;

-- Quién recibe avisos de la organización.
create function app.is_notice_reader(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.has_org_role(p_org, array['owner', 'league_admin']::public.org_role[])
$$;
revoke all on function app.is_notice_reader(uuid) from public, anon, service_role;
grant execute on function app.is_notice_reader(uuid) to authenticated;

create policy org_notices_select on public.org_notices for select to authenticated
  using (app.is_notice_reader(organization_id) or app.is_platform_admin());

-- Cada quien ve sus propias lecturas; el superadmin ve todas (para saber si ya lo leyeron).
create policy org_notice_reads_select on public.org_notice_reads for select to authenticated
  using ((user_id = auth.uid() and app.is_notice_reader(organization_id)) or app.is_platform_admin());

-- 3. Enviar un aviso (solo superadmin) ----------------------------------------------------
create function public.admin_send_org_notice(p_org uuid, p_kind text, p_title text, p_body text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_org_name text;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_email text;
  v_result jsonb;
  v_sent integer := 0;
  v_failed integer := 0;
  v_status text;
  v_label text;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  select o.name into v_org_name from public.organizations o where o.id = p_org;
  if v_org_name is null then
    raise exception 'Organización no encontrada' using errcode = 'P0002';
  end if;
  if p_kind is null or p_kind not in ('reminder', 'billing', 'plan_ending', 'conduct', 'general') then
    raise exception 'Tipo de aviso no válido' using errcode = '22023';
  end if;
  if char_length(v_title) not between 3 and 120 then
    raise exception 'El título debe tener entre 3 y 120 caracteres' using errcode = '22023';
  end if;
  if char_length(v_body) not between 1 and 4000 then
    raise exception 'El mensaje debe tener entre 1 y 4,000 caracteres' using errcode = '22023';
  end if;

  insert into public.org_notices (organization_id, kind, title, body, created_by)
  values (p_org, p_kind, v_title, v_body, v_uid)
  returning id into v_id;

  v_label := case p_kind
    when 'reminder' then 'Recordatorio' when 'billing' then 'Cobro'
    when 'plan_ending' then 'Fin de plan' when 'conduct' then 'Malas prácticas'
    else 'Aviso' end;

  if not app.email_configured() then
    v_status := 'not_configured';
  else
    for v_email in
      select distinct lower(u.email)
      from public.memberships m
      join auth.users u on u.id = m.user_id
      where m.organization_id = p_org
        and m.role in ('owner', 'league_admin')
        and u.email is not null
      order by 1
      limit 10
    loop
      v_result := app.send_email(
        'Silkka Sports <avisos@silkkasports.com.mx>', v_email,
        v_label || ': ' || v_title,
        'Hola:' || E'\n\n' || 'Silkka Sports te envió un aviso para ' || v_org_name || '.' || E'\n\n'
          || v_title || E'\n\n' || v_body || E'\n\n'
          || 'Míralo en tu panel: ' || app.site_url() || '/panel/' || p_org || '/avisos' || E'\n\n'
          || 'Si tienes dudas, responde a este correo.' || E'\n\n' || 'Silkka Sports',
        'soporte@silkkasports.com.mx');
      if coalesce((v_result ->> 'ok')::boolean, false) then v_sent := v_sent + 1; else v_failed := v_failed + 1; end if;
    end loop;
    v_status := case
      when v_sent = 0 and v_failed = 0 then 'no_recipients'
      when v_failed = 0 then 'sent'
      when v_sent = 0 then 'failed'
      else 'partial' end;
  end if;

  update public.org_notices set emailed_count = v_sent, email_status = v_status where id = v_id;

  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (p_org, v_uid, true, 'org_notice_sent', 'org_notices', v_id::text,
          jsonb_build_object('kind', p_kind, 'emailed', v_sent, 'email_status', v_status));

  return jsonb_build_object('id', v_id, 'emailed', v_sent, 'email_status', v_status);
end;
$$;
revoke all on function public.admin_send_org_notice(uuid, text, text, text) from public, anon, service_role;
grant execute on function public.admin_send_org_notice(uuid, text, text, text) to authenticated;

-- 4. Marcar como leído (propietario o administrador de liga) -----------------------------
create function public.mark_org_notice_read(p_notice uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_org uuid;
begin
  select n.organization_id into v_org from public.org_notices n where n.id = p_notice;
  if v_org is null or auth.uid() is null or not app.is_notice_reader(v_org) then
    raise exception 'Aviso no encontrado' using errcode = 'P0002';
  end if;
  insert into public.org_notice_reads (notice_id, organization_id, user_id)
  values (p_notice, v_org, auth.uid())
  on conflict do nothing;
end;
$$;
revoke all on function public.mark_org_notice_read(uuid) from public, anon, service_role;
grant execute on function public.mark_org_notice_read(uuid) to authenticated;
