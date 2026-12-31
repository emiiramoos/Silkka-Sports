import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { Crest } from "../components/Scoreboard.tsx";
import { CalendarDays, Droplets, Moon, Utensils } from "lucide-react";
import { Alert, Button, Card, Disclosure, GradientMeter, Skeleton } from "@silkka/ui";
import { inStoreApp } from "../lib/install.ts";
import { buildWeeklyPlan, formatMXN, WELLNESS_CATEGORIES, WELLNESS_REFERENCES } from "@silkka/shared";
import type { Database } from "@silkka/types";
import { useSession } from "../lib/session.tsx";
import { supabase } from "../lib/supabase.ts";
import { maybe, must, useAsync } from "../lib/useAsync.ts";
import { legalPages, ShortNoticeLink } from "./Legal.tsx";
import { Ball, StageHeader } from "../components/site/Stage.tsx";
import { LedBoard } from "../components/site/LedBoard.tsx";
import { STORE_OPEN } from "../lib/site-sections.ts";
import "./player-plus.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

type Document = Database["public"]["Tables"]["wellness_documents"]["Row"];
type PlanPiece = Pick<Database["public"]["Tables"]["wellness_content"]["Row"],
  "id" | "title" | "review_status" | "instructions" | "rationale" | "references" | "precautions">;

const AGE_NOTICE = "Solo mayores de 18 años";
const DRAFT_NOTICE = "Contenido de ejemplo pendiente de validación profesional";
const QUESTIONNAIRE = [
  "¿Has sentido dolor en el pecho al hacer ejercicio?",
  "¿Has tenido mareos o desmayos durante el esfuerzo?",
  "¿Te han diagnosticado una condición del corazón?",
  "¿Tienes presión arterial alta sin controlar?",
  "¿Tuviste una lesión o una cirugía reciente que pueda afectar tu actividad?",
  "¿Estás en un embarazo?",
  "¿Un profesional de la salud te indicó que evites hacer ejercicio?",
];

const localDate = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit",
});
const dayLabel = new Intl.DateTimeFormat("es-MX", {
  weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
});
const matchTime = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit" });
const mxn = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });

function dateKey(value: Date) {
  const fields = localDate.formatToParts(value);
  const part = (type: string) => fields.find((field) => field.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

const sampleWeek = [
  ["Lunes", "Movimiento"], ["Martes", "Técnica"], ["Miércoles", "Movilidad"],
  ["Jueves", "Giros y pases"], ["Viernes", "Sesión ligera"], ["Sábado", "Partido"], ["Domingo", "Recuperación"],
] as const;
const matchPoint = [[.5, .5]] as const;

function PlanPreview() {
  return <section className="night-section pp-example" aria-labelledby="pp-example-title">
    <div className="night-wrap">
      <h2 id="pp-example-title">Una semana de ejemplo</h2>
      <p>Así se organiza el entrenamiento de un mediocampista que juega el sábado.</p>
      <ol>{sampleWeek.map(([day, activity]) => (
        <li key={day} data-match={activity === "Partido" || undefined}>
          <b>{day}</b>
          <span aria-hidden="true">{activity === "Partido" && <Ball path={matchPoint} />}</span>
          <strong>{activity}</strong>
        </li>
      ))}</ol>
      <small>{DRAFT_NOTICE}</small>
      <ul>{([
        [Utensils, "Alimentación", "Cómo organizar tus comidas antes y después de jugar."],
        [Droplets, "Hidratación", "Cuándo tomar agua en el entrenamiento y durante el partido."],
        [Moon, "Sueño", "Cómo ajustar tu horario de descanso a la hora del partido."],
      ] as const).map(([Icon, title, text]) => (
        <li key={title}><Icon aria-hidden strokeWidth={1.5} /><h3>{title}</h3><p>{text}</p></li>
      ))}</ul>
      <p>Conoce por qué se recomienda cada actividad y qué fuentes la fundamentan.</p>
    </div>
  </section>;
}

export function PlayerPlus() {
  const { session, loading } = useSession();
  const [params] = useSearchParams();
  const preview = import.meta.env.VITE_PREVIEW === "1";
  const program = useAsync(async () => preview ? (await import("../preview/data.ts")).playerPlus : maybe(await supabase.from("benefit_programs")
    .select("membership_price_cents, discount_pct, coming_soon").eq("id", "player_plus").maybeSingle()), []);

  // Con «Próximamente» marcado o el programa apagado en Beneficios se anuncia, pero no se puede activar.
  const soon = !program.loading && !program.error && (!program.data || program.data.coming_soon);

  const inApp = params.get("app") === "1";
  if (inApp && !preview && loading && !session) return <div className="sk-container section"><Skeleton lines={3} /></div>;
  // La página pública es la misma con sesión abierta; la cuenta de jugador vive en ?app=1.
  if (!inApp || (!preview && !session)) {
    const price = program.data?.membership_price_cents;
    return <div className="night pp-public">
      <StageHeader name="entreno">
        {soon && <LedBoard value="Próximamente" />}
        <h1>Player Plus</h1>
        <p>Tu plan semanal de entrenamiento, alimentación, hidratación, recuperación y sueño se ajusta a tus partidos y a tu posición.</p>
        <div className="pp-offer">
          {price != null && !inStoreApp() && <span><LedBoard value={formatMXN(price)} /> MXN al mes</span>}
          <strong>{AGE_NOTICE}</strong>
        </div>
        {program.error && <Alert tone="danger">{program.error}</Alert>}
        <div className="h-actions">
          {preview ? <Link className="h-btn h-btn--volt" to="/player-plus?app=1">Ver mi plan de ejemplo</Link>
            : session && !soon ? <Link className="h-btn h-btn--volt" to="/player-plus?app=1">Abrir Player Plus</Link>
            : soon ? <Link className="h-btn h-btn--line" to="/contacto">Avísame cuando abra</Link>
            : <Link className="h-btn h-btn--volt" to="/entrar?destino=player-plus">Activar Player Plus</Link>}
        </div>
      </StageHeader>
      <PlanPreview />
      <div className="night-wrap pp-extra">
        {program.data && <section aria-labelledby="pp-discount">
          <LedBoard value={`${program.data.discount_pct}%`} />
          <div>
            <h2 id="pp-discount">Descuento en Silkka Store</h2>
            <p>En productos y servicios elegibles de Silkka para uso personal.</p>
            {STORE_OPEN && <Link className="h-link" to="/tienda">Ver tienda</Link>}
          </div>
        </section>}
        <p>Próximamente: fotos profesionales de tus partidos</p>
      </div>
    </div>;
  }

  return (
    <div className="lp">
      <header className="lp-page-head">
        <div className="sk-container pp-page">
          <h1 className="pp-heading"><CalendarDays aria-hidden="true" /> Player <em>Plus</em></h1>
          {program.data?.membership_price_cents && <p className="pp-price">{mxn.format(program.data.membership_price_cents / 100)} MXN al mes</p>}
          <p>Tu plan semanal de entrenamiento, alimentación, hidratación, recuperación y sueño se ajusta a tus partidos y a tu posición.</p>
          {program.data && <p>{program.data.discount_pct}% en productos y servicios elegibles de Silkka para uso personal.</p>}
          <p>Conoce por qué se recomienda cada actividad y qué fuentes la fundamentan.</p>
          <p>Próximamente: fotos profesionales de tus partidos</p>
          <p><strong>{AGE_NOTICE}</strong></p>
        </div>
      </header>
      <div className="sk-container section sk-stack pp-page">
        {program.error && <Alert tone="danger">{program.error}</Alert>}
        {preview ? <WeeklyPlan position="MED" /> : loading || !session || program.loading ? <Skeleton lines={3} />
          : <PlayerAccount key={session.user.id} userId={session.user.id} soon={soon} />}
      </div>
    </div>
  );
}

/** `soon`: todavía no se puede activar, pero quien ya tenía membresía conserva su plan y puede cancelarla. */
function PlayerAccount({ userId, soon }: { userId: string; soon: boolean }) {
  const state = useAsync(async () => {
    const profile = must(await supabase.rpc("my_player_plus_profile").single());
    const terms = profile.eligible && !profile.can_view_plan && profile.document_id
      ? maybe(await supabase.from("wellness_documents").select("*").eq("id", profile.document_id).maybeSingle())
      : null;
    return { profile, terms };
  }, [userId]);

  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function cancel() {
    setBusy(true);
    setError(undefined);
    const result = await supabase.rpc("cancel_player_plus");
    setBusy(false);
    if (result.error) setError(result.error.message);
    else state.reload();
  }

  if (state.loading) return <BrandLoader />;
  if (!state.data || state.error) return <Alert tone="danger">{state.error ?? "No se pudo cargar tu cuenta."}</Alert>;
  const { profile, terms } = state.data;
  if (soon && !profile.membership_active) return <>
    <Alert>Player Plus estará disponible próximamente.</Alert>
    <p><Link className="sk-btn" to="/mi-credencial">Ver mi credencial</Link></p>
  </>;
  return (
    <>
      {error && <Alert tone="danger">{error}</Alert>}
      {!profile.eligible && <Alert tone="warning">Player Plus está disponible para mayores de 18 años. Tu cuenta debe estar vinculada a un registro de jugador con fecha de nacimiento registrada.</Alert>}
      {profile.eligible && (profile.can_view_plan
        ? <WeeklyPlan position={profile.position} />
        : terms
          ? <Activation key={terms.id} terms={terms} userId={userId} onComplete={state.reload} />
          : <Alert tone="warning">Los términos de responsabilidad aún no están disponibles.</Alert>)}
      {profile.membership_active && <div><Button variant="ghost" disabled={busy} onClick={() => void cancel()}>Cancelar membresía simulada</Button></div>}
    </>
  );
}

function Activation({ terms, userId, onComplete }: { terms: Document; userId: string; onComplete: () => void }) {
  const [step, setStep] = useState<"start" | "readiness" | "terms">("start");
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [medicalClearance, setMedicalClearance] = useState(false);
  const [needsClearance, setNeedsClearance] = useState<boolean>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const hasPositiveAnswer = Object.values(answers).includes("yes");

  function finishQuestionnaire(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (Object.keys(answers).length !== QUESTIONNAIRE.length || (hasPositiveAnswer && !medicalClearance)) return;
    setNeedsClearance(hasPositiveAnswer);
    setAnswers({});
    setMedicalClearance(false);
    setStep("terms");
  }

  async function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (needsClearance === undefined || !form.has("accepted") || !form.has("healthConsent")) return;
    setError(undefined);
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const readiness = {
        declared_fit_at: needsClearance ? null : now,
        medical_clearance_declared_at: needsClearance ? now : null,
      };
      // El INSERT usa auth.uid() por omisión. Un reintento actualiza solo las fechas.
      const declaration = await supabase.from("wellness_readiness").insert(readiness);
      if (declaration.error?.code === "23505") {
        const updated = await supabase.from("wellness_readiness").update(readiness).eq("user_id", userId);
        if (updated.error) throw new Error(updated.error.message);
      } else if (declaration.error) throw new Error(declaration.error.message);

      const consent = await supabase.from("wellness_consents").insert({ document_id: terms.id });
      if (consent.error && consent.error.code !== "23505") throw new Error(consent.error.message);
      must(await supabase.rpc("activate_player_plus"));
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo activar Player Plus.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "start") return <div><Button variant="accent" onClick={() => setStep("readiness")}>Activar Player Plus</Button></div>;

  if (step === "readiness") return (
    <Card title="Cuestionario de aptitud">
      <form className="sk-stack" onSubmit={finishQuestionnaire}>
        <Alert tone="warning">Preguntas de aptitud pendientes de revisión médica. Tus respuestas permanecen en este dispositivo. Al activar se registra el tipo y la fecha de tu declaración. Consulta el <ShortNoticeLink />.</Alert>
        {QUESTIONNAIRE.map((question, index) => (
          <fieldset className="pp-question" key={question}>
            <legend>{question}</legend>
            <label><input type="radio" name={`question-${index}`} required checked={answers[index] === "no"} onChange={() => setAnswers({ ...answers, [index]: "no" })} /> No</label>
            <label><input type="radio" name={`question-${index}`} required checked={answers[index] === "yes"} onChange={() => setAnswers({ ...answers, [index]: "yes" })} /> Sí</label>
          </fieldset>
        ))}
        {hasPositiveAnswer && <>
          <Alert tone="warning">Consulta a un médico antes de usar el plan</Alert>
          <label className="pp-choice"><input type="checkbox" required checked={medicalClearance} onChange={(e) => setMedicalClearance(e.target.checked)} /> Declaro que ya tengo autorización médica para hacer ejercicio.</label>
        </>}
        <div><Button type="submit" disabled={hasPositiveAnswer && !medicalClearance}>Continuar a los términos</Button></div>
      </form>
    </Card>
  );

  return (
    <Card title={terms.title}>
      <form className="sk-stack" onSubmit={(e) => void activate(e)}>
        <p>Versión {terms.version}</p>
        <div className="pp-document">{terms.body}{terms.legal_review_pending && !terms.body.includes("Borrador pendiente de revisión legal") && <p>Borrador pendiente de revisión legal</p>}</div>
        <label className="pp-choice"><input name="healthConsent" type="checkbox" required /> Autorizo expresamente a Silkka a registrar el tipo y la fecha de mi declaración de aptitud o autorización médica, datos sensibles de salud, para habilitar Player Plus.</label>
        <p>Es opcional. Si no autorizas, puedes usar el resto de la plataforma. Consulta cómo revocar en el <Link to={legalPages.privacy_notice.path} target="_blank" rel="noopener">aviso integral</Link>.</p>
        <label className="pp-choice"><input name="accepted" type="checkbox" required /> Acepto estos términos y declaro que decido aplicar las recomendaciones bajo mi responsabilidad.</label>
        {error && <Alert tone="danger">{error}</Alert>}
        <div><Button type="submit" variant="accent" disabled={busy}>{busy ? "Activando…" : "Confirmar activación simulada"}</Button></div>
      </form>
    </Card>
  );
}

function WeeklyPlan({ position }: { position: string | null }) {
  const state = useAsync(async () => {
    if (import.meta.env.VITE_PREVIEW === "1") {
      const { wellnessContent } = await import("../preview/data.ts");
      const matches = [{ id: "partido-ficticio", date: "2027-02-06", scheduled_at: "2027-02-06T23:00:00Z", opponent: "Club Brisa Ficticio", venue: "Cancha Ficticia" }];
      return { matches, plan: buildWeeklyPlan({ today: "2027-02-04", matches, position, content: wellnessContent }) };
    }
    const [upcoming, recent, content] = await Promise.all([
      supabase.rpc("my_upcoming_matches"),
      supabase.rpc("my_recent_player_plus_matches"),
      supabase.from("wellness_content").select("*").eq("audience", "adult").eq("is_active", true).order("slug"),
    ]);
    const matches = [...must(recent), ...must(upcoming)].map((match) => ({
      ...match, date: dateKey(new Date(match.scheduled_at)),
    }));
    const plan = buildWeeklyPlan({ today: dateKey(new Date()), matches, position, content: must(content) });
    return { matches, plan };
  }, [position]);

  if (state.loading) return <BrandLoader />;
  if (state.error || !state.data) return <Alert tone="danger">{state.error ?? "No se pudo cargar el plan."}</Alert>;
  const { plan, matches } = state.data;
  const matchDay = plan.findIndex((day) => day.offset === 0) + 1;
  return (
    <section className="sk-stack pp-plan" aria-labelledby="pp-plan-title">
      <h2 id="pp-plan-title">Mi plan</h2>
      <p className="sk-muted">Las fechas y horas se muestran en tu horario local.</p>
      {plan.length > 0 && <GradientMeter label="Semana de Player Plus" value={matchDay || 1} max={plan.length}
        text={matchDay ? `Partido en el día ${matchDay} de ${plan.length}` : `Día 1 de ${plan.length}, sin partido programado`}
        from={matchDay ? `Partido · día ${matchDay}` : "Hoy · día 1"} to={`Día ${plan.length}`} />}
      {plan.map((day) => (
        <section className="sk-stack pp-day" key={day.date} aria-labelledby={`pp-${day.date}`}>
          <h3 id={`pp-${day.date}`}><time dateTime={day.date}>{dayLabel.format(new Date(day.date))}</time> · {day.offset === null ? day.label : day.offset === 0 ? "Día de partido" : `${Math.abs(day.offset)} ${Math.abs(day.offset) === 1 ? "día" : "días"} ${day.offset < 0 ? "antes" : "después"} del partido`}</h3>
          {matches.filter((match) => match.date === day.date).map((match) =>
            <p key={match.id} className="pp-fixture match-glass"><Crest team={{ name: match.opponent }} size="sm" />
              <span><small>{matchTime.format(new Date(match.scheduled_at))}</small><strong>vs. {match.opponent}</strong>
                {match.venue && <small>{match.venue}</small>}</span></p>)}
          {Object.entries(day.pieces).map(([category, pieces]) => pieces.map((piece: PlanPiece) => (
            <Card title={piece.title} key={piece.id}>
              <div className="sk-stack">
                <span className="sk-meta">{WELLNESS_CATEGORIES[category as keyof typeof WELLNESS_CATEGORIES]}</span>
                {piece.review_status === "draft" && <Alert tone="warning">{DRAFT_NOTICE}</Alert>}
                <p>{piece.instructions}</p>
                <dl className="pp-details">
                  <dt>Por qué</dt><dd>{piece.rationale}</dd>
                  <dt>Fundamento</dt><dd><ul>{Array.isArray(piece.references) && piece.references.map((id) =>
                    typeof id === "number" && id in WELLNESS_REFERENCES ? <li key={id}>{WELLNESS_REFERENCES[id as keyof typeof WELLNESS_REFERENCES]}</li> : null)}</ul></dd>
                  <dt>Precauciones</dt><dd>{piece.precautions}</dd>
                </dl>
              </div>
            </Card>
          )))}
        </section>
      ))}
      <aside className="pp-responsibility" aria-label="Responsabilidad">
        <div className="sk-container">
          <Disclosure openLabel="Aviso de responsabilidad · Ver más" closeLabel="Aviso de responsabilidad · Ver menos">
            <p>Recomendaciones generales e informativas. Aplicarlas es tu decisión y responsabilidad. No sustituyen una consulta médica. Suspende la actividad y consulta a un profesional ante dolor o malestar.</p>
          </Disclosure>
        </div>
      </aside>
    </section>
  );
}
