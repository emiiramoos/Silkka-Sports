import { useId } from "react";

type Kind = "playera" | "polo" | "bordado" | "sublimado" | "termo" | "gorra" | "maleta" | "paquete";

function kindOf(label: string): Kind | undefined {
  const text = label.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (/gorra|cachucha/.test(text)) return "gorra";
  if (/maleta|mochila|bolsa/.test(text)) return "maleta";
  if (/termo|botella|cilindro/.test(text)) return "termo";
  if (/bordad|escudo/.test(text)) return "bordado";
  if (/sublim/.test(text)) return "sublimado";
  if (/staff|polo|entrenador|empresarial/.test(text)) return "polo";
  if (/playera|uniforme|camiseta|jersey/.test(text)) return "playera";
}

const volt = "#8bfb1b";
const white = "#eff3ea";

function Shirt({ kind }: { kind: "playera" | "polo" | "sublimado" }) {
  return <>
    <path d="M88 24Q120 35 152 24L186 37 218 86 183 106 172 90 176 171Q120 179 64 171L68 90 57 106 22 86 54 37Z" />
    <path d="M54 37Q75 55 68 90M186 37Q165 55 172 90M65 164Q120 172 175 164" stroke="#90978e" strokeDasharray="2 3" fill="none" />
    <path d="M26 79 61 99M179 99 214 79" stroke={volt} strokeWidth="6" />
    {kind === "polo" ? <>
      <path fill="#080a08" d="M88 24 98 16H142L152 24 144 50 130 43 120 54 110 43 96 50Z" />
      <path d="M98 16 120 45 142 16M120 45V81" fill="none" stroke={volt} strokeWidth="3" />
      <path d="M139 72H161V87L150 92 139 87Z" strokeWidth="1.5" />
      <path d="M139 72H161" stroke={volt} strokeWidth="4" />
      <circle cx="125" cy="57" r="1.5" /><circle cx="125" cy="68" r="1.5" />
    </> : <>
      <path d="M88 24Q120 35 152 24Q120 69 88 24Z" fill="#080a08" stroke={volt} strokeWidth="4" />
      {kind === "sublimado" ?
        <g fill={volt} stroke="none">
          <path d="M68 78 131 54 91 86 175 52 173 75 82 128 119 91 67 113Z" />
          <path d="M66 132 95 116 79 136 173 89 174 104 65 161Z" fill={white} />
          <path d="M99 166 174 116 175 146 141 167Z" />
        </g> :
        <g stroke="none">
          <path d="M68 80 120 101 172 80 172 94 120 116 68 94Z" fill={volt} />
          <path d="M68 100 120 121 172 100V104L120 126 68 104Z" fill={white} />
          <path d="M66 117 78 133 76 164 65 163ZM174 117 162 133 164 164 175 163Z" fill="#383e37" />
        </g>}
    </>}
  </>;
}

function Equipment({ kind }: { kind: Kind }) {
  switch (kind) {
    case "polo":
    case "sublimado":
    case "playera":
      return <Shirt kind={kind} />;
    case "bordado":
      return <>
        <circle cx="108" cy="102" r="75" />
        <circle cx="108" cy="102" r="68" fill="none" />
        <path d="M97 28V14H119V28M90 20H126" strokeWidth="5" />
        <path d="M69 77 108 58 147 77V104Q147 129 108 149Q69 129 69 104Z" fill="none" stroke={volt} strokeWidth="5" strokeDasharray="2 3" />
        <path d="M83 84 108 72 133 84V100Q133 120 108 133Q83 120 83 100Z" fill={volt} stroke="none" />
        <path d="M83 100 108 87 133 100V107L108 94 85 107Z" stroke="none" fill="#0b0e0b" />
        <path d="M147 97C172 84 191 164 212 119S173 36 191 43" fill="none" stroke={volt} />
        <path d="M150 91 188 43Q198 31 193 44Z" fill={white} />
      </>;
    case "termo":
      return <g transform="rotate(10 120 96)">
        <path d="M94 39V24Q94 19 100 19H140Q146 19 146 24V39ZM105 19V10H135V19" />
        <path d="M97 40C97 56 81 52 81 72V156Q81 177 96 177H144Q159 177 159 156V72C159 52 143 56 143 40Z" />
        <path d="M95 39H145M84 158H156" stroke={volt} strokeWidth="6" />
        <path d="M93 74V145" stroke={white} opacity=".4" strokeWidth="4" />
        <path d="M107 129 128 85H141L120 129Z" stroke="none" fill={volt} />
        <path d="M125 129 138 101" strokeWidth="4" />
      </g>;
    case "gorra":
      return <>
        <path d="M29 120Q26 45 110 38Q180 34 195 109L156 133Z" />
        <path d="M40 118Q87 91 195 109L219 136Q210 169 146 148Z" />
        <path d="M40 118Q120 118 166 138Q203 153 219 136Q202 174 131 149Z" fill={volt} stroke="none" />
        <path d="M110 38Q153 47 151 105M110 38Q65 48 67 109" fill="none" strokeDasharray="3 3" />
        <path d="M100 38Q107 30 118 38" strokeWidth="5" />
        <path d="M89 70 110 80 131 70V79L110 89 89 79Z" stroke="none" fill={volt} />
      </>;
    case "maleta":
      return <>
        <path d="M81 79Q88 22 120 22T159 79" fill="none" strokeWidth="7" />
        <path d="M16 135 21 88Q24 65 51 60H182Q210 61 215 88L224 135Q226 159 204 159H36Q14 159 16 135Z" />
        <path d="M57 60Q39 70 40 154M178 60Q198 74 198 155M45 88H191" fill="none" strokeDasharray="4 3" />
        <path d="M80 61 74 157M159 61 165 157" stroke={volt} strokeWidth="9" />
        <path d="M96 107H144V136H96ZM128 89V99" fill="none" />
        <path d="M36 150H206" strokeWidth="4" />
      </>;
    case "paquete":
      return <>
        <path d="M38 58 118 22 202 58V138L122 177 38 138Z" />
        <path d="M38 58 122 96 202 58M122 96V177" fill="none" />
        <path d="M70 43 89 35 172 72V105L154 114V81Z" fill={volt} stroke="none" />
        <path d="M54 116 85 130M54 125 73 134" />
      </>;
  }
}

export function KitArt({ name, category = "", className }: { name: string; category?: string; className?: string }) {
  const id = useId();
  const kind = kindOf(name) ?? kindOf(category) ?? "paquete";
  return <svg viewBox="0 0 240 192" className={className} aria-hidden="true" focusable="false"
    stroke={white} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" fill={`url(#${id})`}>
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2=".85" y2="1">
        <stop stopColor="#444944" /><stop offset=".44" stopColor="#191d19" /><stop offset="1" stopColor="#030403" />
      </linearGradient>
    </defs>
    <Equipment kind={kind} />
  </svg>;
}
