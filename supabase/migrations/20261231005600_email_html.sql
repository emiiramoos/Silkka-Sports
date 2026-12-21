-- D-18b · Correos del sistema con el diseño de Silkka (HTML + texto).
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
    E'\r\n', E'\n'), E'\r', E'\n'), E'\n', '<br>')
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
    when 'step_up_code' then $tpl_step$<!doctype html>
<html lang="es-MX">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>Tu código de verificación · Silkka Sports</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media (max-width:600px) {
      .outer { padding:16px 12px !important; }
      .header { padding:20px !important; }
      .content { padding:26px 20px !important; }
      h1 { font-size:27px !important; line-height:32px !important; }
    }
    @media (prefers-color-scheme:dark) {
      .page { background-color:#0e1116 !important; }
      .card { background-color:#191e25 !important; }
      .inset { background-color:#242b34 !important; border-color:#424d59 !important; }
      .ink { color:#f2f3f5 !important; }
      .muted { color:#bec6d0 !important; }
      .link { color:#8bfb1b !important; }
    }
  </style>
</head>
<body class="page" style="margin:0;padding:0;background-color:#f2f3f5;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;">
  <div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;opacity:0;">Confirma que eres tú antes de guardar los cambios en el panel de Silkka Sports.&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="page" bgcolor="#f2f3f5" style="border-spacing:0;background-color:#f2f3f5;table-layout:fixed;">
    <tr>
      <td class="outer" align="center" style="padding:32px 12px;">
        <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;width:100%;max-width:600px;table-layout:fixed;">
          <tr>
            <td class="header" bgcolor="#0e1116" style="background-color:#0e1116;padding:26px 5.33%;border-radius:18px 18px 0 0;border-bottom:3px solid #8bfb1b;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;table-layout:fixed;">
                <tr>
                  <td valign="middle" style="padding-right:12px;">
                    <img src="%%SITE_URL%%/brand/email/silkka-lockup-white.png" width="220" height="48" alt="Silkka Sports" style="display:block;width:100%;max-width:220px;height:auto;border:0;color:#ffffff;font-size:20px;font-weight:700;">
                  </td>
                  <td width="64" align="right" valign="middle">
                    <table role="presentation" width="64" cellpadding="0" cellspacing="0" border="0" aria-hidden="true" style="border-spacing:0;width:64px;border:1px solid #607368;border-radius:4px;table-layout:fixed;">
                      <tr>
                        <td width="23" height="34" valign="middle" style="font-size:0;line-height:0;">
                          <table role="presentation" width="10" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #607368;border-left:0;"><tr><td height="18" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                        <td width="8" valign="middle" style="border-right:1px solid #607368;font-size:0;line-height:0;">
                          <table role="presentation" width="8" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #8bfb1b;border-right:0;border-radius:8px 0 0 8px;"><tr><td height="14" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                        <td width="8" valign="middle" style="font-size:0;line-height:0;">
                          <table role="presentation" width="8" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #8bfb1b;border-left:0;border-radius:0 8px 8px 0;"><tr><td height="14" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                        <td width="23" align="right" valign="middle" style="font-size:0;line-height:0;">
                          <table role="presentation" width="10" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #607368;border-right:0;"><tr><td height="18" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="card content ink" align="left" bgcolor="#ffffff" style="background-color:#ffffff;border-radius:0 0 18px 18px;padding:32px 32px 36px;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;color:#12161c;overflow-wrap:anywhere;word-wrap:break-word;">
              <h1 style="margin:0 0 12px;font-size:32px;line-height:38px;letter-spacing:-0.8px;font-weight:700;">Tu código de verificación</h1>
              <p style="margin:0;font-size:16px;line-height:25px;">Escribe este código en el panel de Silkka Sports para confirmar que eres tú y guardar los cambios.</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;margin-top:24px;">
                <tr>
                  <td class="inset" align="center" bgcolor="#f2f3f5" style="padding:18px 8px;background-color:#f2f3f5;border:1px solid #e1e4e8;border-radius:12px;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;">
                    <p class="muted" style="margin:0;font-size:14px;line-height:20px;color:#5b6470;">Vence en 10 minutos</p>
                    <p class="ink" dir="ltr" style="margin:6px 0 0;padding-left:7px;font-size:36px;line-height:44px;font-weight:700;letter-spacing:7px;font-variant-numeric:tabular-nums;color:#12161c;">%%CODE%%</p>
                  </td>
                </tr>
              </table>
              <p style="margin:24px 0 0;font-size:16px;line-height:25px;"><strong>No compartas este código.</strong> El equipo de Silkka nunca te lo pedirá por correo, teléfono o mensaje.</p>
            </td>
          </tr>
          <tr>
            <td class="muted" align="center" style="padding:24px 8px 8px;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;font-size:13px;line-height:20px;color:#5b6470;">
              <img src="%%SITE_URL%%/brand/email/silkka-icon-badge.png" width="32" height="32" alt="" style="display:block;width:32px;height:32px;border:0;">
              <p style="margin:10px 0 6px;"><strong class="ink" style="color:#12161c;">Silkka Sports</strong> · Ligas de fútbol amateur en México</p>
              <p style="margin:0 0 8px;">Recibiste este código porque se solicitó un cambio en tu panel.<br>Si no fuiste tú, ignora este mensaje.</p>
              <a class="link" href="https://silkkasports.com" style="color:#245e19;text-decoration:underline;font-weight:700;">silkkasports.com</a>
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>
$tpl_step$
    when 'contact_reply' then $tpl_reply$<!doctype html>
<html lang="es-MX">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>Respuesta a tu mensaje · Silkka Sports</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media (max-width:600px) {
      .outer { padding:16px 12px !important; }
      .header { padding:20px !important; }
      .content { padding:26px 20px !important; }
      h1 { font-size:27px !important; line-height:32px !important; }
    }
    @media (prefers-color-scheme:dark) {
      .page { background-color:#0e1116 !important; }
      .card { background-color:#191e25 !important; }
      .inset { background-color:#242b34 !important; border-color:#424d59 !important; }
      .ink { color:#f2f3f5 !important; }
      .muted { color:#bec6d0 !important; }
      .link { color:#8bfb1b !important; }
    }
  </style>
</head>
<body class="page" style="margin:0;padding:0;background-color:#f2f3f5;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;">
  <div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;opacity:0;">El equipo de Silkka Sports respondió a tu consulta.&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="page" bgcolor="#f2f3f5" style="border-spacing:0;background-color:#f2f3f5;table-layout:fixed;">
    <tr>
      <td class="outer" align="center" style="padding:32px 12px;">
        <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;width:100%;max-width:600px;table-layout:fixed;">
          <tr>
            <td class="header" bgcolor="#0e1116" style="background-color:#0e1116;padding:26px 5.33%;border-radius:18px 18px 0 0;border-bottom:3px solid #8bfb1b;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;table-layout:fixed;">
                <tr>
                  <td valign="middle" style="padding-right:12px;">
                    <img src="%%SITE_URL%%/brand/email/silkka-lockup-white.png" width="220" height="48" alt="Silkka Sports" style="display:block;width:100%;max-width:220px;height:auto;border:0;color:#ffffff;font-size:20px;font-weight:700;">
                  </td>
                  <td width="64" align="right" valign="middle">
                    <table role="presentation" width="64" cellpadding="0" cellspacing="0" border="0" aria-hidden="true" style="border-spacing:0;width:64px;border:1px solid #607368;border-radius:4px;table-layout:fixed;">
                      <tr>
                        <td width="23" height="34" valign="middle" style="font-size:0;line-height:0;">
                          <table role="presentation" width="10" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #607368;border-left:0;"><tr><td height="18" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                        <td width="8" valign="middle" style="border-right:1px solid #607368;font-size:0;line-height:0;">
                          <table role="presentation" width="8" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #8bfb1b;border-right:0;border-radius:8px 0 0 8px;"><tr><td height="14" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                        <td width="8" valign="middle" style="font-size:0;line-height:0;">
                          <table role="presentation" width="8" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #8bfb1b;border-left:0;border-radius:0 8px 8px 0;"><tr><td height="14" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                        <td width="23" align="right" valign="middle" style="font-size:0;line-height:0;">
                          <table role="presentation" width="10" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #607368;border-right:0;"><tr><td height="18" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="card content ink" align="left" bgcolor="#ffffff" style="background-color:#ffffff;border-radius:0 0 18px 18px;padding:32px 32px 36px;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;color:#12161c;overflow-wrap:anywhere;word-wrap:break-word;">
              <h1 style="margin:0 0 12px;font-size:32px;line-height:38px;letter-spacing:-0.8px;font-weight:700;">Respuesta a tu mensaje</h1>
              <p style="margin:0;font-size:16px;line-height:25px;white-space:pre-line;overflow-wrap:anywhere;word-break:break-word;">%%BODY%%</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;margin-top:24px;table-layout:fixed;">
                <tr>
                  <td class="inset muted" bgcolor="#f2f3f5" style="padding:16px 20px;background-color:#f2f3f5;border-left:3px solid #c6ccd2;color:#5b6470;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;font-size:15px;line-height:23px;">
                    <strong>Tu mensaje original</strong>
                    <blockquote style="margin:6px 0 0;white-space:pre-line;overflow-wrap:anywhere;word-break:break-word;">%%ORIGINAL%%</blockquote>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="muted" align="center" style="padding:24px 8px 8px;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;font-size:13px;line-height:20px;color:#5b6470;">
              <img src="%%SITE_URL%%/brand/email/silkka-icon-badge.png" width="32" height="32" alt="" style="display:block;width:32px;height:32px;border:0;">
              <p style="margin:10px 0 6px;"><strong class="ink" style="color:#12161c;">Silkka Sports</strong> · Ligas de fútbol amateur en México</p>
              <p style="margin:0 0 8px;">Recibiste esta respuesta porque se usó tu correo en el formulario de contacto.<br>Si no fuiste tú, ignora este mensaje.</p>
              <a class="link" href="https://silkkasports.com" style="color:#245e19;text-decoration:underline;font-weight:700;">silkkasports.com</a>
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>
$tpl_reply$
    when 'notice' then $tpl_notice$<!doctype html>
<html lang="es-MX">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>Aviso de Silkka para tu liga · Silkka Sports</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media (max-width:600px) {
      .outer { padding:16px 12px !important; }
      .header { padding:20px !important; }
      .content { padding:26px 20px !important; }
      h1 { font-size:27px !important; line-height:32px !important; }
    }
    @media (prefers-color-scheme:dark) {
      .page { background-color:#0e1116 !important; }
      .card { background-color:#191e25 !important; }
      .inset { background-color:#242b34 !important; border-color:#424d59 !important; }
      .ink { color:#f2f3f5 !important; }
      .muted { color:#bec6d0 !important; }
      .link { color:#8bfb1b !important; }
    }
  </style>
</head>
<body class="page" style="margin:0;padding:0;background-color:#f2f3f5;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;">
  <div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;opacity:0;">Hay un nuevo aviso para tu liga en el panel de Silkka Sports.&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="page" bgcolor="#f2f3f5" style="border-spacing:0;background-color:#f2f3f5;table-layout:fixed;">
    <tr>
      <td class="outer" align="center" style="padding:32px 12px;">
        <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;width:100%;max-width:600px;table-layout:fixed;">
          <tr>
            <td class="header" bgcolor="#0e1116" style="background-color:#0e1116;padding:26px 5.33%;border-radius:18px 18px 0 0;border-bottom:3px solid #8bfb1b;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;table-layout:fixed;">
                <tr>
                  <td valign="middle" style="padding-right:12px;">
                    <img src="%%SITE_URL%%/brand/email/silkka-lockup-white.png" width="220" height="48" alt="Silkka Sports" style="display:block;width:100%;max-width:220px;height:auto;border:0;color:#ffffff;font-size:20px;font-weight:700;">
                  </td>
                  <td width="64" align="right" valign="middle">
                    <table role="presentation" width="64" cellpadding="0" cellspacing="0" border="0" aria-hidden="true" style="border-spacing:0;width:64px;border:1px solid #607368;border-radius:4px;table-layout:fixed;">
                      <tr>
                        <td width="23" height="34" valign="middle" style="font-size:0;line-height:0;">
                          <table role="presentation" width="10" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #607368;border-left:0;"><tr><td height="18" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                        <td width="8" valign="middle" style="border-right:1px solid #607368;font-size:0;line-height:0;">
                          <table role="presentation" width="8" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #8bfb1b;border-right:0;border-radius:8px 0 0 8px;"><tr><td height="14" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                        <td width="8" valign="middle" style="font-size:0;line-height:0;">
                          <table role="presentation" width="8" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #8bfb1b;border-left:0;border-radius:0 8px 8px 0;"><tr><td height="14" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                        <td width="23" align="right" valign="middle" style="font-size:0;line-height:0;">
                          <table role="presentation" width="10" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;border:1px solid #607368;border-right:0;"><tr><td height="18" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="card content ink" align="left" bgcolor="#ffffff" style="background-color:#ffffff;border-radius:0 0 18px 18px;padding:32px 32px 36px;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;color:#12161c;overflow-wrap:anywhere;word-wrap:break-word;">
              <h1 style="margin:0 0 12px;font-size:32px;line-height:38px;letter-spacing:-0.8px;font-weight:700;">Aviso de Silkka para tu liga</h1>
              <h2 style="margin:24px 0 8px;font-size:21px;line-height:27px;overflow-wrap:anywhere;word-break:break-word;">%%TITLE%%</h2>
              <p style="margin:0;font-size:16px;line-height:25px;white-space:pre-line;overflow-wrap:anywhere;word-break:break-word;">%%BODY%%</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-spacing:0;margin-top:24px;">
                <tr>
                  <td align="center" height="54" bgcolor="#8bfb1b" style="background-color:#8bfb1b;border-radius:12px;mso-padding-alt:0 20px;">
                    <a href="%%URL%%" style="display:block;padding:16px 20px;background-color:#8bfb1b;border-radius:12px;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;font-size:17px;line-height:22px;font-weight:700;color:#0e1116;text-decoration:none;">Ver en mi panel</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="muted" align="center" style="padding:24px 8px 8px;font-family:Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;font-size:13px;line-height:20px;color:#5b6470;">
              <img src="%%SITE_URL%%/brand/email/silkka-icon-badge.png" width="32" height="32" alt="" style="display:block;width:32px;height:32px;border:0;">
              <p style="margin:10px 0 6px;"><strong class="ink" style="color:#12161c;">Silkka Sports</strong> · Ligas de fútbol amateur en México</p>
              <p style="margin:0 0 8px;">Recibiste este aviso porque eres parte del equipo que administra tu organización.<br>Si no fuiste tú, ignora este mensaje.</p>
              <a class="link" href="https://silkkasports.com" style="color:#245e19;text-decoration:underline;font-weight:700;">silkkasports.com</a>
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>
$tpl_notice$
  end;
  if v_html is null then raise exception 'Plantilla de correo desconocida: %', p_kind; end if;
  v_html := replace(v_html, '%%SITE_URL%%', app.html_text(app.site_url()));
  for v_key, v_value in select key, value from jsonb_each_text(coalesce(p_vars, '{}'::jsonb)) loop
    v_html := replace(v_html, '%%' || upper(v_key) || '%%', app.html_text(v_value));
  end loop;
  return v_html;
end;
$$;
revoke all on function app.email_template(text, jsonb) from public, anon, authenticated, service_role;

-- Los tres envíos ahora mandan también el HTML (mismo texto de respaldo que antes).
CREATE OR REPLACE FUNCTION public.admin_request_step_up()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_row app.admin_step_up;
  v_code text;
  v_result jsonb;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  if not app.step_up_required() then
    return jsonb_build_object('status', 'not_required');
  end if;
  select u.email into v_email from auth.users u where u.id = v_uid;
  if coalesce(v_email, '') = '' then
    raise exception 'Tu cuenta no tiene correo para recibir el código.' using errcode = '22023';
  end if;

  insert into app.admin_step_up (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_row from app.admin_step_up where user_id = v_uid for update;
  if v_row.last_sent_at > now() - interval '30 seconds' then
    raise exception 'Espera unos segundos antes de pedir otro código.' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  if v_row.sends_window_start > now() - interval '1 hour' and v_row.sends_in_window >= 5 then
    raise exception 'Pediste demasiados códigos. Intenta en una hora.' using errcode = 'P0001', hint = 'rate_limited';
  end if;

  v_code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  v_result := app.send_email(
    'Silkka Sports <seguridad@silkkasports.com.mx>', v_email,
    'Tu código de verificación de Silkka Sports',
    'Tu código para confirmar cambios en el panel de Silkka Sports es:' || E'\n\n' || v_code || E'\n\n'
      || 'Vence en 10 minutos. Si no fuiste tú, no lo compartas con nadie, cambia tu contraseña y avisa al equipo de Silkka.',
    null, app.email_template('step_up_code', jsonb_build_object('code', v_code)));

  update app.admin_step_up set
    code_hash = case when (v_result ->> 'ok')::boolean then extensions.crypt(v_code, extensions.gen_salt('bf', 8)) end,
    code_expires_at = case when (v_result ->> 'ok')::boolean then now() + interval '10 minutes' end,
    attempts = 0,
    last_sent_at = now(),
    sends_window_start = case when v_row.sends_window_start > now() - interval '1 hour' then v_row.sends_window_start else now() end,
    sends_in_window = case when v_row.sends_window_start > now() - interval '1 hour' then v_row.sends_in_window + 1 else 1 end
  where user_id = v_uid;

  if v_result is null or not (v_result ->> 'ok')::boolean then
    return jsonb_build_object('status', 'failed', 'error', coalesce(v_result ->> 'error', 'sin servicio de correo'));
  end if;
  return jsonb_build_object('status', 'sent', 'email', app.mask_email(v_email), 'expires_at', now() + interval '10 minutes');
end;
$function$;

CREATE OR REPLACE FUNCTION public.reply_contact_message(p_message uuid, p_body text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_msg public.contact_messages;
  v_from text;
  v_text text;
  v_result jsonb;
  v_delivery text;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 5000 then
    raise exception 'Escribe una respuesta de hasta 5,000 caracteres.' using errcode = '22023';
  end if;
  select * into v_msg from public.contact_messages where id = p_message for update;
  if not found then raise exception 'Mensaje no encontrado' using errcode = 'P0002'; end if;

  v_from := app.contact_mailbox(v_msg.kind);
  v_text := 'Hola ' || v_msg.name || ':' || E'\n\n' || btrim(p_body) || E'\n\n' || 'Equipo de Silkka Sports'
    || E'\n\n' || '---' || E'\n' || 'Tu mensaje del '
    || to_char(v_msg.created_at at time zone 'America/Cancun', 'DD/MM/YYYY HH24:MI') || ':' || E'\n'
    || regexp_replace(v_msg.message, '(^|\n)', '\1> ', 'g');
  v_result := app.send_email('Silkka Sports <' || v_from || '>', v_msg.email,
    'Respuesta a tu mensaje · Silkka Sports', v_text, v_from,
    app.email_template('contact_reply', jsonb_build_object(
      'body', 'Hola ' || v_msg.name || ':' || E'\n\n' || btrim(p_body) || E'\n\n' || 'Equipo de Silkka Sports',
      'original', v_msg.message)));
  v_delivery := case when v_result is null then 'manual' when (v_result ->> 'ok')::boolean then 'sent' else 'failed' end;

  insert into public.contact_replies (message_id, body, from_address, delivery, provider_id, error, sent_by)
  values (v_msg.id, btrim(p_body), v_from, v_delivery, v_result ->> 'id', v_result ->> 'error', auth.uid());
  if v_delivery <> 'failed' then
    update public.contact_messages set status = 'answered' where id = v_msg.id;
  end if;
  return v_delivery;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_send_org_notice(p_org uuid, p_kind text, p_title text, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        'soporte@silkkasports.com.mx',
        app.email_template('notice', jsonb_build_object(
          'title', v_title, 'body', v_body,
          'url', app.site_url() || '/panel/' || p_org || '/avisos')));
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
$function$;
