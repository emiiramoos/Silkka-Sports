-- D-14c. La carta es también la fuente del estado de deshabilitación.
-- No hay una bandera editable en las tablas deportivas.
create table public.tournament_reviews (
  organization_id uuid not null,
  competition_id uuid not null,
  reviewed_at timestamptz not null default now(),
  reviewed_by uuid not null references auth.users(id),
  note text not null check (length(btrim(note)) between 1 and 1500),
  primary key (organization_id,competition_id),
  foreign key (organization_id,competition_id) references public.competitions(organization_id,id)
);

create table public.tournament_acts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  competition_id uuid not null,
  category_id uuid,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  reasons text[] not null check (cardinality(reasons)>0 and array_position(reasons,null) is null
    and reasons <@ array['Duración del torneo','Incumplimiento de condiciones','Uso indebido','Otro motivo']),
  explanation text not null check (length(btrim(explanation)) between 1 and 1500),
  evidence text not null check (length(btrim(evidence)) between 1 and 3000),
  approved_at timestamptz,
  approved_by uuid references auth.users(id),
  check ((approved_by is null)=(approved_at is null) and approved_by<>created_by),
  unique (organization_id,id),
  unique nulls not distinct (organization_id,competition_id,category_id),
  foreign key (organization_id,competition_id) references public.competitions(organization_id,id),
  foreign key (organization_id,competition_id,category_id)
    references public.tournament_categories(organization_id,competition_id,id)
);

create table public.tournament_letters (
  id uuid primary key,
  organization_id uuid not null,
  competition_id uuid not null,
  category_id uuid,
  target text not null,
  effective_on date not null,
  body text not null,
  unique nulls not distinct (organization_id,competition_id,category_id),
  foreign key (organization_id,id) references public.tournament_acts(organization_id,id),
  foreign key (organization_id,competition_id) references public.competitions(organization_id,id),
  foreign key (organization_id,competition_id,category_id)
    references public.tournament_categories(organization_id,competition_id,id)
);
alter table public.tournament_reviews enable row level security;
alter table public.tournament_acts enable row level security;
alter table public.tournament_letters enable row level security;
alter table public.tournament_reviews force row level security;
alter table public.tournament_acts force row level security;
alter table public.tournament_letters force row level security;
revoke all on public.tournament_reviews,public.tournament_acts,public.tournament_letters from public,anon,authenticated;
grant select on public.tournament_reviews,public.tournament_acts,public.tournament_letters to authenticated;
create policy internal_reviews on public.tournament_reviews for select to authenticated using (app.is_platform_admin());
create policy internal_acts on public.tournament_acts for select to authenticated using (app.is_platform_admin());
create policy read_letters on public.tournament_letters for select to authenticated
  using (app.is_platform_admin() or app.can_as_admin(organization_id,'sports.manage'));
create policy platform_categories on public.tournament_categories for select to authenticated using (app.is_platform_admin());

-- El owner puede consultar audit_log. Las copias de estos registros son internas también.
create policy private_tournament_audit on public.audit_log as restrictive for select to authenticated
  using (entity not in ('tournament_reviews','tournament_acts','tournament_letters') or app.is_platform_admin());
create trigger review_audit after insert on public.tournament_reviews for each row execute function app.audit_trigger();
create trigger act_audit after insert or update on public.tournament_acts for each row execute function app.audit_trigger();
create trigger letter_audit after insert on public.tournament_letters for each row execute function app.audit_trigger();

create function app.protect_tournament_record() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op='UPDATE' and tg_table_name='tournament_acts' then
    if old.approved_by is null and new.approved_by is not null
      and (to_jsonb(new)-'approved_by'-'approved_at')=(to_jsonb(old)-'approved_by'-'approved_at') then
      return new;
    end if;
  end if;
  raise exception 'Registro de Silkka inmutable.' using errcode='42501';
end;
$$;
create trigger preserve_act before update or delete on public.tournament_acts
  for each row execute function app.protect_tournament_record();
create trigger preserve_letter before update or delete on public.tournament_letters
  for each row execute function app.protect_tournament_record();
create trigger preserve_review before update or delete on public.tournament_reviews
  for each row execute function app.protect_tournament_record();

-- La bandeja calcula el último aviso semanal incluso si nadie abrió /admin esa semana.
-- Fuera de plazo por duración prevista o por seguir abierto tras el aniversario.
create function public.admin_tournaments()
returns table (organization_id uuid, competition_id uuid, organization_name text, league_name text,
  tournament_name text, starts_on date, ends_on date, max_months integer, alert_on date, reminder integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'Acceso restringido.' using errcode='42501'; end if;
  return query
    with active as (
      select c.organization_id,c.id,o.name as org,l.name as league,c.name,c.starts_on,c.ends_on,
        (now() at time zone o.timezone)::date as today,(c.created_at at time zone o.timezone)::date as created,
        public.tournament_months() as months
      from public.competitions c join public.organizations o on o.id=c.organization_id
      join public.seasons s on s.organization_id=c.organization_id and s.id=c.season_id
      join public.leagues l on l.organization_id=s.organization_id and l.id=s.league_id
      where c.status='active' and c.finished_at is null and c.champion_team_id is null
        and not exists (select from public.tournament_letters t where t.organization_id=c.organization_id
          and t.competition_id=c.id and t.category_id is null)
    ), dates as (
      select a.*,(a.starts_on+make_interval(months=>a.months))::date as deadline from active a
    ), pending as (
      select d.*,case when not exists (select from public.tournament_reviews r where r.organization_id=d.organization_id and r.competition_id=d.id)
        and not exists (select from public.tournament_acts t where t.organization_id=d.organization_id and t.competition_id=d.id)
        then case when d.ends_on>d.deadline then d.created when d.today>d.deadline then greatest(d.created,d.deadline+1) end
        end as first_day from dates d
    )
    select p.organization_id,p.id,p.org,p.league,p.name,p.starts_on,p.ends_on,p.months,
      p.first_day+7*((p.today-p.first_day)/7),1+(p.today-p.first_day)/7 from pending p;
end;
$$;

create function public.review_tournament(p_org uuid,p_competition uuid,p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'Acceso restringido.' using errcode='42501'; end if;
  perform 1 from public.competitions where organization_id=p_org and id=p_competition for update;
  if not exists (select from public.admin_tournaments() t where t.organization_id=p_org
    and t.competition_id=p_competition and t.alert_on is not null) then
    raise exception 'No hay una alerta pendiente.' using errcode='22023';
  end if;
  insert into public.tournament_reviews(organization_id,competition_id,reviewed_by,note)
    values (p_org,p_competition,auth.uid(),btrim(p_note));
  return p_competition;
end;
$$;

create function public.file_tournament_act(p_org uuid,p_competition uuid,p_reasons text[],p_explanation text,
  p_evidence text,p_category uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app.is_platform_admin() then raise exception 'Acceso restringido.' using errcode='42501'; end if;
  perform 1 from public.competitions where organization_id=p_org and id=p_competition
    and status='active' and finished_at is null and champion_team_id is null for update;
  if not found or exists (select from public.tournament_letters where organization_id=p_org
    and competition_id=p_competition and category_id is null) then
    raise exception 'Torneo no disponible.' using errcode='22023';
  end if;
  insert into public.tournament_acts(organization_id,competition_id,category_id,created_by,reasons,explanation,evidence)
    values(p_org,p_competition,p_category,auth.uid(),p_reasons,btrim(p_explanation),btrim(p_evidence)) returning id into v_id;
  return v_id;
end;
$$;

create function public.approve_tournament_act(p_org uuid,p_act uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.tournament_acts%rowtype; v_target text; v_day date;
begin
  if not app.is_platform_admin() then raise exception 'Acceso restringido.' using errcode='42501'; end if;
  select * into a from public.tournament_acts where organization_id=p_org and id=p_act for update;
  if not found or a.created_by=auth.uid() or a.approved_at is not null then
    raise exception 'Se requiere otra persona y un acta pendiente.' using errcode='42501';
  end if;
  select l.name || ' · ' || c.name || coalesce(' · Categoría ' || k.name,''),(now() at time zone o.timezone)::date
    into v_target,v_day from public.competitions c join public.organizations o on o.id=c.organization_id
    join public.seasons s on s.organization_id=c.organization_id and s.id=c.season_id
    join public.leagues l on l.organization_id=s.organization_id and l.id=s.league_id
    left join public.tournament_categories k on k.organization_id=c.organization_id and k.competition_id=c.id and k.id=a.category_id
    where c.organization_id=p_org and c.id=a.competition_id and c.status='active' and c.finished_at is null
      and c.champion_team_id is null for update of c;
  if not found or exists (select from public.tournament_letters where organization_id=p_org
    and competition_id=a.competition_id and category_id is null) then
    raise exception 'Torneo no disponible.' using errcode='22023';
  end if;
  update public.tournament_acts set approved_at=now(),approved_by=auth.uid() where id=a.id;
  insert into public.tournament_letters(id,organization_id,competition_id,category_id,target,effective_on,body)
    values (a.id,p_org,a.competition_id,a.category_id,v_target,v_day,
      format(E'A la administración de la liga\n\nSilkka Sports informa que a partir del %s queda sin servicio %s. Los resultados y el historial siguen disponibles para consulta.\n\nMotivos: %s. %s\n\nPara aclarar o apelar esta decisión, escribe a admin+soporte@silkkasports.com.mx e indica el folio %s.\n\nSilkka Sports',
        to_char(v_day,'DD/MM/YYYY'),v_target,array_to_string(a.reasons,', '),a.explanation,a.id));
  return a.id;
end;
$$;
revoke all on function public.admin_tournaments(),public.review_tournament(uuid,uuid,text),
  public.file_tournament_act(uuid,uuid,text[],text,text,uuid),public.approve_tournament_act(uuid,uuid) from public,anon;
grant execute on function public.admin_tournaments(),public.review_tournament(uuid,uuid,text),
  public.file_tournament_act(uuid,uuid,text[],text,text,uuid),public.approve_tournament_act(uuid,uuid) to authenticated;
