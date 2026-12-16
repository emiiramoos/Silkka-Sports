import { useEffect, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Field } from "@silkka/ui";
import { prepareLogo } from "../lib/team-logos.ts";
import { supabase } from "../lib/supabase.ts";
import { useAsync } from "../lib/useAsync.ts";
import { Avatar } from "./Avatar.tsx";

export type LeagueInfo = { city: string; country: string; days: string[]; grounds: string; social: string };
export const week = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export function LeagueProfile({ value, change, location, details, path, onFile }: {
  value: LeagueInfo; change: (patch: Partial<LeagueInfo>) => void; location?: boolean; details?: boolean;
  path: string; onFile: (file: File | undefined) => void;
}) {
  const [selected, setSelected] = useState<File>();
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    if (!selected) { setPreview(undefined); return; }
    const url = URL.createObjectURL(selected); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selected]);
  const logo = useAsync(async () => {
    if (!location || !path) return null;
    const { data } = await supabase.storage.from("league-logos").createSignedUrl(path, 600);
    return data?.signedUrl;
  }, [path, location]);
  return <>
    {location && <>
      <div className="logo-pick">
        {(preview || logo.data) ? <Avatar name="Liga" src={preview ?? logo.data!} className="crest" />
          : <span className="logo-pick__empty" aria-hidden><ImagePlus size={22} /></span>}
        <div className="logo-pick__body">
          <span className="sk-label" id="league-logo-label">Foto o escudo (opcional)</span>
          <input className="sk-visually-hidden" id="league-logo" type="file" accept="image/png,image/jpeg,image/webp"
            aria-labelledby="league-logo-label" aria-describedby="league-logo-help"
            onChange={(e) => { const file = e.target.files?.[0]; onFile(file); setSelected(file); }} />
          <label className="sk-btn sk-btn--secondary logo-pick__btn" htmlFor="league-logo">{selected || logo.data ? "Cambiar imagen" : "Subir imagen"}</label>
          <span className="sk-help" id="league-logo-help">{selected ? selected.name : "JPG, PNG o WebP. Hasta 8 MB."}</span>
        </div>
      </div>
      <Field label="Ciudad" htmlFor="league-city"><input className="sk-input" id="league-city" required maxLength={100}
        value={value.city} onChange={(e) => change({ city: e.target.value })} /></Field>
      <Field label="País" htmlFor="league-country"><input className="sk-input" id="league-country" required maxLength={100}
        value={value.country} onChange={(e) => change({ country: e.target.value })} /></Field>
    </>}
    {details && <>
      <fieldset className="sk-stack league-days"><legend className="sk-label">Días de juego</legend>
        <div className="sk-row">{week.map((day) => <label key={day}>
          <input type="checkbox" checked={value.days.includes(day)}
            onChange={(e) => change({ days: e.target.checked ? [...value.days, day] : value.days.filter((d) => d !== day) })} />
          {day}</label>)}</div>
      </fieldset>
      <Field label="Sede o canchas" htmlFor="league-grounds"><input id="league-grounds" className="sk-input" required maxLength={300}
        value={value.grounds} onChange={(e) => change({ grounds: e.target.value })} /></Field>
      <Field label="Redes sociales (opcional)" htmlFor="league-social"><input id="league-social" className="sk-input" maxLength={500}
        value={value.social} onChange={(e) => change({ social: e.target.value })} /></Field>
    </>}
  </>;
}

export async function uploadLeagueLogo(path: string, file: File) {
  const { blob } = await prepareLogo(file);
  const { error } = await supabase.storage.from("league-logos").upload(path, blob, { contentType: blob.type, upsert: true });
  if (error) throw new Error("No pudimos guardar el escudo. Prueba con otra imagen.");
}
