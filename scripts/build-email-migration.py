"""Genera la migración que conecta las maquetas de supabase/templates/system/ al envío SQL.

Uso: python3 scripts/build-email-migration.py <archivo de salida> <fn-step-up.sql> <fn-reply.sql> <fn-notice.sql>
Las definiciones de las funciones vienen de pg_get_functiondef (BD local) y aquí solo se les
agrega el HTML. Las migraciones ya integradas no se editan: si cambia una plantilla, se genera
una migración nueva.
"""
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
out, f_step, f_reply, f_notice = sys.argv[1:5]
tpl = {k: (root / "supabase/templates/system" / f"{k}.html").read_text() for k in ("step_up_code", "contact_reply", "notice")}
for k, v in tpl.items():
    assert "$" not in v, k

def patch(path, old, new):
    s = Path(path).read_text().strip()
    assert s.count(old) == 1, (path, old)
    return s.replace(old, new) + ";\n"

step = patch(f_step,
    "|| 'Vence en 10 minutos. Si no fuiste tú, no lo compartas con nadie, cambia tu contraseña y avisa al equipo de Silkka.');",
    "|| 'Vence en 10 minutos. Si no fuiste tú, no lo compartas con nadie, cambia tu contraseña y avisa al equipo de Silkka.',\n"
    "    null, app.email_template('step_up_code', jsonb_build_object('code', v_code)));")
reply = patch(f_reply,
    "'Respuesta a tu mensaje · Silkka Sports', v_text, v_from);",
    "'Respuesta a tu mensaje · Silkka Sports', v_text, v_from,\n"
    "    app.email_template('contact_reply', jsonb_build_object(\n"
    "      'body', 'Hola ' || v_msg.name || ':' || E'\\n\\n' || btrim(p_body) || E'\\n\\n' || 'Equipo de Silkka Sports',\n"
    "      'original', v_msg.message)));")
notice = patch(f_notice,
    "'soporte@silkkasports.com.mx');",
    "'soporte@silkkasports.com.mx',\n"
    "        app.email_template('notice', jsonb_build_object(\n"
    "          'title', v_title, 'body', v_body,\n"
    "          'url', app.site_url() || '/panel/' || p_org || '/avisos')));")

sql = f"""-- D-18b · Correos del sistema con el diseño de Silkka (HTML + texto).
-- Generada con scripts/build-email-migration.py a partir de supabase/templates/system/.
-- app.send_email acepta HTML opcional (Resend manda ambas versiones: html y text).
-- Todo valor que viene de una persona se escapa como HTML y los saltos de línea pasan a <br>.

drop function app.send_email(text, text, text, text, text);
create function app.send_email(p_from text, p_to text, p_subject text, p_text text,
                               p_reply_to text default null, p_html text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_key text;
  v_url text;
  v_status integer;
  v_content text;
  v_body jsonb;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  if coalesce(v_key, '') = '' then return null; end if;
  select coalesce((select nullif(decrypted_secret, '') from vault.decrypted_secrets where name = 'resend_api_url'),
    'https://api.resend.com/emails') into v_url;
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '8000');
    select r.status, r.content into v_status, v_content
    from extensions.http((
      'POST', v_url,
      array[extensions.http_header('Authorization', 'Bearer ' || v_key)],
      'application/json',
      jsonb_strip_nulls(jsonb_build_object(
        'from', p_from, 'to', jsonb_build_array(p_to), 'subject', p_subject,
        'text', p_text, 'html', p_html, 'reply_to', p_reply_to))::text
    )::extensions.http_request) r;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'sin conexión con el servicio de correo');
  end;
  begin v_body := v_content::jsonb; exception when others then v_body := null; end;
  if v_status between 200 and 299 and v_body ? 'id' then
    return jsonb_build_object('ok', true, 'id', v_body ->> 'id');
  end if;
  return jsonb_build_object('ok', false, 'error', left(coalesce(v_body ->> 'message', 'HTTP ' || v_status), 200));
end;
$$;
revoke all on function app.send_email(text, text, text, text, text, text) from public, anon, authenticated, service_role;

-- Texto seguro para HTML: escapa &, <, >, comillas y % (para que nadie meta marcadores %%X%%),
-- y convierte saltos de línea en <br>.
create function app.html_text(p text) returns text
language sql immutable set search_path = ''
as $$
  select replace(replace(replace(replace(replace(replace(replace(replace(replace(
    coalesce(p, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;'), '%', '&#37;'),
    E'\\r\\n', E'\\n'), E'\\r', E'\\n'), E'\\n', '<br>')
$$;
revoke all on function app.html_text(text) from public, anon, authenticated, service_role;

create function app.email_template(p_kind text, p_vars jsonb) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_html text;
  v_key text;
  v_value text;
begin
  v_html := case p_kind
    when 'step_up_code' then $tpl_step${tpl['step_up_code']}$tpl_step$
    when 'contact_reply' then $tpl_reply${tpl['contact_reply']}$tpl_reply$
    when 'notice' then $tpl_notice${tpl['notice']}$tpl_notice$
  end;
  if v_html is null then raise exception 'Plantilla de correo desconocida: %', p_kind; end if;
  v_html := replace(v_html, '%%SITE_URL%%', app.html_text(app.site_url()));
  for v_key, v_value in select key, value from jsonb_each_text(coalesce(p_vars, '{{}}'::jsonb)) loop
    v_html := replace(v_html, '%%' || upper(v_key) || '%%', app.html_text(v_value));
  end loop;
  return v_html;
end;
$$;
revoke all on function app.email_template(text, jsonb) from public, anon, authenticated, service_role;

-- Los tres envíos ahora mandan también el HTML (mismo texto de respaldo que antes).
{step}
{reply}
{notice}"""
Path(out).write_text(sql)
print("ok", out)
