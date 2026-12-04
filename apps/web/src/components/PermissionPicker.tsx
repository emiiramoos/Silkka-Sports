import { useId, useState } from "react";
import type { Tables } from "../lib/supabase.ts";

export type Permission = Tables<"permission_catalog">;

const presets = [
  { label: "Control total", matches: () => true },
  { label: "Operación deportiva", matches: ({ key }: Permission) => key === "sports.manage" || key === "results.manage" },
  { label: "Finanzas", matches: ({ key }: Permission) => key === "finance.view" || key === "finance.manage" },
];

export function PermissionPicker({ catalog, selected, onChange }: {
  catalog: Permission[];
  selected: string[];
  onChange: (keys: string[]) => void;
}) {
  const id = useId();
  const [profile, setProfile] = useState(() => presets.findIndex(({ matches }) => {
    const keys = catalog.filter(matches).map(({ key }) => key);
    return keys.length === selected.length && keys.every((key) => selected.includes(key));
  }));
  return <div className="sk-stack">
    <label className="sk-field">
      Perfil de permisos
      <select className="sk-input sk-selected" value={profile} onChange={(event) => {
        const index = Number(event.target.value);
        setProfile(index);
        const preset = presets[index];
        if (preset) onChange(catalog.filter(preset.matches).map(({ key }) => key));
      }}>
        <option value={-1}>Personalizado</option>
        {presets.map(({ label }, index) => <option key={label} value={index}>{label}</option>)}
      </select>
    </label>
    {profile === -1 && Array.from(new Set(catalog.map((item) => item.group))).map((group) => <fieldset key={group} className="permission-group">
      <legend>{group}</legend>
      {catalog.filter((item) => item.group === group).map(({ key, label, description }) => <label key={key} className="permission-switch">
        <input type="checkbox" role="switch" checked={selected.includes(key)}
          aria-labelledby={`${id}-${key}-label`} aria-describedby={`${id}-${key}-help`}
          onChange={(event) => onChange(event.target.checked ? [...selected, key] : selected.filter((item) => item !== key))} />
        <span><strong id={`${id}-${key}-label`}>{label}</strong><small id={`${id}-${key}-help`}>{description}</small></span>
      </label>)}
    </fieldset>)}
  </div>;
}
