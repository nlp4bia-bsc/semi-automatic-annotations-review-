/// <reference types="vite/client" />
import {
  tr,
  language,
  setLanguage,
  message,
  displayBand,
  displayGroup,
} from "./locale";
import englishNote from "./fixtures/note.txt?raw";
import englishEmpty from "./fixtures/empty.txt?raw";
import englishModel from "./fixtures/predictions.tsv?raw";
import nota from "./fixtures/nota.txt?raw";
import vacia from "./fixtures/vacia.txt?raw";
import modelo from "./fixtures/modelo.tsv?raw";
function Mark() {
  return (
    <svg
      aria-hidden="true"
      width="36"
      height="36"
      viewBox="0 0 36 36"
      fill="none"
    >
      <rect x="1" y="1" width="34" height="34" rx="11" fill="#6ce2ce" />
      <path
        d="M7 18h6l3-9 5 18 3-9h5"
        stroke="#103752"
        strokeWidth="2.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
import React, { useEffect, useRef, useState as state } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
type Item = {
  id: string;
  start: number;
  end: number;
  text: string;
  label: string;
  attrs: Record<string, string>;
  state: Record<string, string>;
  comments?: Record<string, string>;
  scores: Record<string, unknown>;
  cues: Record<string, string>;
};
const tab = crypto.randomUUID();
async function api(op: string, x: any = {}) {
  const form = x instanceof FormData;
  const r = await fetch("/api/" + op, {
    method: "POST",
    headers: {
      "X-Review": "local",
      ...(!form && { "Content-Type": "application/json" }),
    },
    body: form ? x : JSON.stringify({ ...x, tab }),
    keepalive: ["close", "pause"].includes(op),
  });
  if (["corpus", "brat", "final"].includes(op) && r.ok) return r.blob();
  const o = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Error(
      message(o.error) ||
        tr(
          "Access denied or session expired",
          "Acceso denegado o sesión caducada",
        ),
    );
  return o;
}
window.addEventListener("unhandledrejection", (e) => {
  e.preventDefault();
  alert(e.reason.message);
});
function download(data, name) {
  const link = document.createElement("a");
  link.download =
    name +
    (data instanceof Blob
      ? data.type === "application/zip"
        ? ".zip"
        : ".parquet"
      : ".json");
  link.href = URL.createObjectURL(
    data instanceof Blob
      ? data
      : new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const label = (k: string) => {
  const title = {
    mention: tr("Mention", "Mención"),
    negation: tr("Negation", "Negación"),
    uncertainty: tr("Uncertainty", "Incertidumbre"),
    confirmed: tr("✓ Confirmed", "✓ Confirmado"),
    corrected: tr("✎ Corrected", "✎ Corregido"),
    doubt: tr("? Needs review", "? Revisar"),
    pending: tr("○ Pending", "○ Pendiente"),
    yes: tr("Yes", "Sí"),
    no: "No",
    ND: tr("Undetermined", "No determinable"),
  };
  return Object.hasOwn(title, k) ? title[k] : k;
};
function Wizard({ reload }) {
  const [preview, set] = state<any>();
  const [example, demo] = state(false);
  const [saving, busy] = state(false);
  const files = useRef<HTMLInputElement>();
  const defaultName = tr("Synthetic project", "Proyecto sintético");
  const [name, rename] = state("");
  useEffect(() => set(null), [defaultName]);
  return (
    <form
      className="card wizard"
      onChange={() => set(null)}
      onSubmit={async (e) => {
        e.preventDefault();
        if (saving) return;
        const form = e.currentTarget;
        const f = new FormData(form);
        if (example) {
          f.delete("files");
          for (const [name, body] of language() === "en"
            ? [
                ["note.txt", englishNote],
                ["empty.txt", englishEmpty],
                ["predictions.tsv", englishModel],
              ]
            : [
                ["nota.txt", nota],
                ["vacia.txt", vacia],
                ["modelo.tsv", modelo],
              ])
            f.append("files", new File([body], name));
        }
        busy(true);
        try {
          f.set(
            "config",
            JSON.stringify({
              name: name.trim() || (example ? defaultName : ""),
            }),
          );
          if (!preview) return set(await api("preview", f));
          f.delete("files");
          f.set("confirm", preview.digest);
          set(null);
          await api("create", f);
          form.reset();
          rename("");
          demo(false);
          await reload();
          document
            .querySelector(".projects")
            ?.scrollIntoView({ block: "start" });
        } finally {
          busy(false);
        }
      }}
    >
      <div className="eyebrow">
        {tr("Private by default", "Privado por defecto")}
      </div>
      <h2>{tr("New project", "Nuevo proyecto")}</h2>
      <label>
        {tr("Project name", "Nombre del proyecto")}
        <input
          maxLength={160}
          required={!example}
          pattern=".*\S.*"
          value={name}
          placeholder={
            example ? defaultName : tr("Enter a name", "Escribe un nombre")
          }
          onChange={(e) => rename(e.target.value)}
        />
      </label>
      <div className="upload">
        <label>
          {tr(
            "Synthetic batch · TXT, TSV, JSON or Parquet",
            "Lote sintético · TXT, TSV, JSON o Parquet",
          )}
          <input
            ref={files}
            required={!example}
            multiple
            type="file"
            name="files"
            onChange={() => demo(false)}
          />
        </label>
        <button
          type="button"
          aria-pressed={example}
          onClick={() => {
            files.current.value = "";
            demo(!example);
            set(null);
          }}
        >
          {example
            ? tr("✓ Example selected", "✓ Ejemplo seleccionado")
            : tr("Use example", "Usar ejemplo")}
        </button>{" "}
        <small>{tr("2 notes · 3 mentions", "2 notas · 3 menciones")}</small>
      </div>
      {preview && (
        <section>
          <b>{preview.formats.join(" + ")}</b>
          <p>
            {preview.documents} {tr("documents ·", "documentos ·")}{" "}
            {preview.valid} {tr("valid annotations ·", "válidas ·")}{" "}
            {preview.empty} {tr("without annotations", "sin anotaciones")}
          </p>
          {!!preview.valid && (
            <small>
              {tr(
                "Imported annotations will be treated as predictions.",
                "Las anotaciones importadas se tratarán como predicciones.",
              )}
            </small>
          )}
          {preview.warnings.map((x) => (
            <p key={x}>
              {tr("Warning ·", "Aviso ·")} {message(x)}
            </p>
          ))}
          {preview.errors.map((x) => (
            <p key={x}>Error · {message(x)}</p>
          ))}
        </section>
      )}
      <button className="primary" disabled={saving || !!preview?.errors.length}>
        {saving
          ? tr("Processing…", "Procesando…")
          : preview
            ? tr("Confirm import", "Confirmar importación")
            : tr("Preview", "Vista previa")}
      </button>
    </form>
  );
}
function Scores({ s }) {
  if (!s)
    return <p>{tr("No comparison available", "Sin comparación disponible")}</p>;
  return (
    <>
      <div className="table">
        <table>
          <thead>
            <tr>
              {tr(
                "Measure P R F1 TP FP FN Support",
                "Medida P R F1 TP FP FN Soporte",
              )
                .split(" ")
                .map((x) => (
                  <th key={x}>{x}</th>
                ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries({
              [tr("Overall strict", "Global strict")]: s.strict,
              ...s.labels,
              ...s.attributes,
            }).map(([k, v]: [string, any]) => (
              <tr key={k}>
                <td>{k}</td>
                {["precision", "recall", "f1", "tp", "fp", "fn", "support"].map(
                  (a) => (
                    <td key={a}>
                      {a === "support" && !v[a]
                        ? tr("No support", "Sin soporte")
                        : v[a]}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details>
        <summary>
          {tr(
            "Coverage, abstentions and exclusions",
            "Cobertura, abstenciones y exclusiones",
          )}
        </summary>
        <pre>{JSON.stringify(s.attributes, null, 2)}</pre>
      </details>
      <details>
        <summary>
          {tr(
            "Diagnostics · exact, partial, ent_type, characters and errors",
            "Diagnóstico · exact, partial, ent_type, caracteres y errores",
          )}
        </summary>
        <pre>{JSON.stringify(s.diagnostics, null, 2)}</pre>
      </details>
    </>
  );
}
const num = (n: any) =>
  n == null
    ? "—"
    : Number(n).toLocaleString(tr("en-US", "es-ES"), {
        maximumFractionDigits: 3,
      });
const pct = (v: any) => (v == null ? "—" : num(v * 100) + " %");
function StudyPanel({ study, agreement }) {
  const [group, choose] = state("submitted");
  const s = study[group],
    t = s.totals;
  const attrs = [...new Set<string>(s.fields.map((r) => r.attribute))];
  const cols = [
    "initial",
    "final",
    "modified",
    "unchanged",
    "added",
    "removed",
    "label",
    "bounds",
    "field_changes",
    ...attrs,
  ];
  const names = [
    tr("Initial", "Iniciales"),
    tr("Final", "Finales"),
    tr("Modified", "Modificadas"),
    tr("Unchanged", "Sin cambio"),
    tr("Added", "Altas"),
    tr("Removed", "Retiradas"),
    tr("Type", "Tipo"),
    tr("Boundaries", "Límites"),
    tr("Δ fields", "Δ campos"),
    ...attrs.map(label),
  ];
  const ci = (v, f = num) =>
    v
      ? " " +
        tr("(95% CI", "(IC 95 %") +
        " " +
        f(v.low) +
        " – " +
        f(v.high) +
        ")"
      : "";
  return (
    <section className="study">
      <h2>{tr("Annotation effort", "Esfuerzo de anotación")}</h2>
      <label>
        {tr("Analysis group", "Conjunto de análisis")}
        <select value={group} onChange={(e) => choose(e.target.value)}>
          <option value="submitted">
            {tr("Submitted reviews", "Revisiones enviadas")}
          </option>
          <option value="draft">{tr("Drafts", "Borradores")}</option>
          <option value="adjudicated">
            {tr("Completed adjudications", "Adjudicaciones cerradas")}
          </option>
          <option value="adjudication_draft">
            {tr("Adjudications in progress", "Adjudicaciones en curso")}
          </option>
        </select>
      </label>
      <p>
        {s.documents} {tr("documents ·", "documentos ·")} {s.reviewers}{" "}
        {tr("participants ·", "participantes ·")} {s.reviews}{" "}
        {tr("reviews ·", "revisiones ·")} {s.words}{" "}
        {tr("words processed", "palabras procesadas")}
      </p>
      {!s.reviews ? (
        <p>
          {tr(
            "No observations in this group.",
            "Sin observaciones para este conjunto.",
          )}
        </p>
      ) : (
        <>
          <div className="measures">
            {[
              [t.modified, tr("Modified mentions", "Menciones modificadas")],
              [
                t.field_changes,
                tr("Net field changes", "Cambios netos de campo"),
              ],
              [
                s.actions.value_changes || 0,
                tr("Changes before undo", "Cambios antes de deshacer"),
              ],
              [s.actions.undo || 0, tr("Undo", "Deshacer")],
              [num(s.active.total), tr("Active seconds", "Segundos activos")],
              [
                pct(s.shortcut_rate),
                tr("Keyboard actions", "Operaciones por teclado"),
              ],
            ].map(([n, k]) => (
              <div key={k}>
                <strong>{n}</strong>
                {k}
              </div>
            ))}
          </div>
          <h3>{tr("Net changes by label", "Cambios netos por etiqueta")}</h3>
          <p>
            {tr(
              "Modified or removed as a share of initial mentions ·",
              "Modificadas o retiradas sobre iniciales ·",
            )}{" "}
            {pct(t.changed_or_removed_rate)}
            {ci(s.changed_or_removed_ci95, pct)}
            {tr(
              ". Additions are counted separately.",
              ". Las altas se cuentan aparte.",
            )}
          </p>
          <div className="table">
            <table>
              <thead>
                <tr>
                  <th>{tr("Source", "Origen")}</th>
                  {names.map((k, i) => (
                    <th key={i}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[["Total", t], ...Object.entries(s.labels)].map(
                  ([k, r], i) => (
                    <tr key={i}>
                      <td>{k}</td>
                      {cols.map((a) => (
                        <td key={a}>{r[a] || 0}</td>
                      ))}
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
          {s.transitions.map((r, i) => (
            <p key={i}>
              {r.origin} → {r.destination} · {r.n}
            </p>
          ))}
          <details>
            <summary>
              {tr(
                "Changes by attribute and confidence",
                "Modificaciones por atributo y confianza",
              )}
            </summary>
            <div className="table">
              <table>
                <thead>
                  <tr>
                    {[
                      tr("Label", "Etiqueta"),
                      tr("Attribute", "Atributo"),
                      tr("Band", "Banda"),
                      tr("Eligible", "Elegibles"),
                      tr("Changes", "Cambios"),
                      "%",
                      tr("Filled", "Completados"),
                      "ND",
                      tr("Flagged", "Dudas"),
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.fields.map((r, i) => (
                    <tr key={i}>
                      {[
                        r.label,
                        label(r.attribute),
                        displayBand(r.band),
                        r.eligible,
                        r.changed,
                        pct(r.rate),
                        r.filled,
                        r.undetermined,
                        r.doubt,
                      ].map((x, j) => (
                        <td key={j}>{x}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <h3>
            {tr("Time per review · seconds", "Tiempo por revisión · segundos")}
          </h3>
          <p>
            {tr("Mean active time", "Media activa")} {num(s.active.mean)}
            {ci(s.mean_active_ci95)} · {pct(s.active_fraction)}{" "}
            {tr("of elapsed time ·", "del tiempo transcurrido ·")}{" "}
            {s.sessions.resumes || 0} {tr("resumptions", "reanudaciones")}
          </p>
          <div className="table">
            <table>
              <thead>
                <tr>
                  {[
                    tr("Measure", "Medida"),
                    "n",
                    tr("Mean", "Media"),
                    tr("SD", "DE"),
                    "P25",
                    tr("Median", "Mediana"),
                    "P75",
                    "P90",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries({
                  [tr("Active", "Activo")]: s.active,
                  [tr("Elapsed", "Transcurrido")]: s.elapsed,
                  [tr("Per 100 words", "Por 100 palabras")]:
                    s.seconds_per_100_words,
                  [tr("Per mention", "Por mención")]: s.seconds_per_mention,
                  [tr("Until first action", "Hasta la primera acción")]:
                    s.active_until_first_action,
                }).map(([k, r]) => (
                  <tr key={k}>
                    <td>{k}</td>
                    {["n", "mean", "sd", "p25", "p50", "p75", "p90"].map(
                      (a) => (
                        <td key={a}>{num(r[a])}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {agreement?.concordance && (
        <>
          <h3>
            {tr(
              "Agreement on strict pairs in submitted reviews",
              "Acuerdo en pares strict de revisiones enviadas",
            )}
          </h3>
          {Object.entries(agreement.concordance).map(
            ([k, r]: [string, any]) => (
              <p key={k}>
                {label(k)} · {r.same}/{r.n} · {pct(r.agreement)}{" "}
                {tr("· Cohen’s κ", "· κ de Cohen")} {num(r.kappa)} ·{" "}
                {r.excluded} {tr("excluded", "excluidos")}
              </p>
            ),
          )}
        </>
      )}
    </section>
  );
}
function Report({ report, projectId }) {
  const { evaluation, agreement, ...stats } = report;
  return (
    <article className="card">
      <h2>
        {stats.mode === "blind"
          ? tr(
              "My review · hidden predictions",
              "Mi revisión · predicciones ocultas",
            )
          : tr("My review", "Mi revisión")}
      </h2>
      <p>
        {tr(
          "Only your own work is included.",
          "Solo se incluye su propio trabajo.",
        )}{" "}
        {stats.documents} {tr("documents ·", "documentos ·")}{" "}
        {stats.pending_documents} {tr("not submitted ·", "sin envío ·")}{" "}
        {stats.frozen} {tr("adjudicated ·", "adjudicados ·")}{" "}
        {stats.reviewed_empty} {tr("empty submissions", "envíos vacíos")}
      </p>
      <div className="exportbox">
        <button
          className="primary"
          onClick={async () => {
            if (
              confirm(
                tr(
                  "This JSON contains exact aggregates. Review small groups and obtain approval before sharing any results.",
                  "El JSON contiene estadísticas agregadas exactas. Revise las celdas pequeñas y obtenga autorización antes de compartir cualquier resultado.",
                ),
              )
            )
              download(
                await api("publication", { pid: projectId }),
                "DT4H-statistics",
              );
          }}
        >
          {tr("Publication statistics", "Estadísticas para publicación")}
        </button>
        <p>
          {tr(
            "Local JSON without notes, mentions, names or identifiers. Small groups may be identifiable.",
            "JSON local sin notas, menciones, nombres ni identificadores. Los grupos pequeños pueden ser identificables.",
          )}
        </p>
        <details>
          <summary>
            {tr(
              "Local code key · excluded from the file",
              "Equivalencias locales · se excluyen del archivo",
            )}
          </summary>
          {Object.values(report.local_legend).map((lookup: any, i) => (
            <p key={i}>
              {Object.entries(lookup)
                .map(([k, v]) => v + " = " + k)
                .join(" · ")}
            </p>
          ))}
        </details>
      </div>
      <Scores s={evaluation} />
      <StudyPanel study={stats.study} agreement={agreement} />
      <h3>
        {tr(
          "Overall activity and coverage · includes drafts",
          "Actividad global y cobertura · incluye borradores",
        )}
      </h3>
      <p>
        {stats.keyboard} {tr("of", "de")} {stats.decisions}{" "}
        {tr("keyboard actions ·", "acciones por teclado ·")}{" "}
        {stats.net.modified || 0}{" "}
        {tr("modified mentions", "menciones modificadas")}
      </p>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th>
                {tr("Type / field / confidence", "Tipo / campo / confianza")}
              </th>
              <th>{tr("Pending", "Pendiente")}</th>
              <th>{tr("Confirmed", "Confirmado")}</th>
              <th>{tr("Corrected", "Corregido")}</th>
              <th>{tr("For adjudication", "Para adjudicar")}</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(stats.states).map(([k, v]) => (
              <tr key={k}>
                <td>{displayGroup(k)}</td>
                {["pending", "confirmed", "corrected", "doubt"].map((a) => (
                  <td key={a}>{v[a] || 0}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>{tr("Estimated time · seconds", "Tiempo estimado · segundos")}</h3>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th>{tr("Unit", "Unidad")}</th>
              <th>n</th>
              <th>P25</th>
              <th>{tr("Median", "Mediana")}</th>
              <th>P75</th>
              <th>P90</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries({
              [tr("Active per document", "Activo por documento")]:
                stats.active_seconds,
              [tr("Elapsed per document", "Transcurrido por documento")]:
                stats.elapsed_seconds,
              [tr(
                "Active per mention · ratio per review",
                "Activo por mención · razón por revisión",
              )]: stats.seconds_per_mention,
            }).map(([k, v]: [string, any]) => (
              <tr key={k}>
                <td>{k}</td>
                {["n", "p25", "p50", "p75", "p90"].map((a) => (
                  <td key={a}>{v[a] ?? "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        {stats.reviewed_mentions}{" "}
        {tr("mentions reviewed ·", "menciones revisadas ·")}{" "}
        {stats.net.added || 0} {tr("additions and", "altas y")}{" "}
        {stats.net.removed || 0} {tr("net rejections ·", "rechazos netos ·")}{" "}
        {stats.actions.undo || 0} {tr("undo actions", "operaciones deshechas")}
      </p>
      <details>
        <summary>
          {tr(
            "Raw counts, actions and changes by field",
            "Recuentos brutos, acciones y cambios por campo",
          )}
        </summary>
        <pre>{JSON.stringify(stats, null, 2)}</pre>
      </details>
    </article>
  );
}
function Sharing({ project, reload }) {
  const [username, setUsername] = state("");
  const [busy, setBusy] = state(false);
  const [notice, setNotice] = state("");
  async function access(name: string, allow: boolean) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await api("assign", { pid: project.id, username: name.trim(), allow });
      await reload();
      setUsername("");
      setNotice(
        allow
          ? tr("Access granted.", "Acceso concedido.")
          : tr("Access revoked.", "Acceso revocado."),
      );
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="sharing">
      <summary>{tr("Share project", "Compartir proyecto")}</summary>
      <p>
        {tr(
          "Share the original notes and imported annotations with an approved user. Your edits, comments and progress stay private.",
          "Comparta las notas originales y las anotaciones importadas con un usuario aprobado. Sus cambios, comentarios y progreso son privados.",
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          access(username, true);
        }}
      >
        <label>
          {tr("Username", "Usuario")}
          <input
            autoComplete="off"
            maxLength={48}
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <button
          className="primary"
          disabled={
            busy || !username.trim() || project.users.includes(username.trim())
          }
        >
          {tr("Share", "Compartir")}
        </button>
      </form>
      <small role="status">{notice}</small>
      {project.users.map((name) => (
        <div key={name}>
          <b>{name}</b>{" "}
          <button disabled={busy} onClick={() => access(name, false)}>
            {tr("Revoke access", "Revocar acceso")}
          </button>
        </div>
      ))}
    </details>
  );
}
function App() {
  const [lang, changeLang] = state(language());
  const [me, set] = state<any>();
  const [account, profile] = state(false);
  const [pid, open] = state("");
  const [report, show] = state<any>();
  const [auth, change] = state({ name: "", password: "" });
  async function reload() {
    set(await api("home"));
  }
  useEffect(() => {
    reload().catch(() => set(null));
  }, []);
  return (
    <>
      <header>
        <Mark />
        <strong>
          DT4H <span>Review Tool</span>
        </strong>
        <small>{tr("Synthetic data only", "Solo datos sintéticos")}</small>
        <select
          className="language"
          aria-label="Language / Idioma"
          value={lang}
          onChange={(e) => {
            setLanguage(e.target.value);
            changeLang(language());
          }}
        >
          <option value="en">English</option>
          <option value="es">Castellano</option>
        </select>
        {me && (
          <>
            <button
              aria-pressed={!account && !pid && !report}
              onClick={() => {
                profile(false);
                open("");
                show(null);
                reload();
              }}
            >
              {tr("Projects", "Proyectos")}
            </button>
            <button
              aria-pressed={account}
              onClick={() => {
                open("");
                show(null);
                profile(true);
                reload();
              }}
            >
              {tr("My account", "Mi cuenta")}
            </button>
            <button
              onClick={async () => {
                await api("logout");
                set(null);
                profile(false);
                open("");
                show(null);
              }}
            >
              {tr("Sign out ·", "Salir ·")} {me.name}
            </button>
          </>
        )}
      </header>
      {!me ? (
        <main className="signin">
          <section className="welcome">
            <div className="eyebrow">
              {tr("DT4H / Local workspace", "DT4H / Entorno local")}
            </div>
            <h1>
              {tr("Clinical", "Revisión de")}
              <br />
              {tr("annotation review", "anotaciones clínicas")}
            </h1>
            <p>
              {tr(
                "Read the note, check each mention and save your decisions.",
                "Lea la nota, compruebe cada mención y guarde sus decisiones.",
              )}
            </p>
            <div className="paper">
              <div className="eyebrow">
                {tr("SYNTHETIC NOTE / 01", "NOTA SINTÉTICA / 01")}
              </div>
              <div className="excerpt">
                {tr("No", "Sin")} <mark>{tr("fever", "fiebre")}</mark>{" "}
                {tr("or", "ni")} <mark>{tr("cough", "tos")}</mark>
                {tr(". Mild pain.", ". Dolor leve.")}
              </div>
              <div className="exampletags">
                <span>{tr("Symptom", "Síntoma")}</span>
                <span>{tr("Negation · Yes", "Negación · Sí")}</span>
              </div>
            </div>
          </section>
          <form
            className="login card"
            onSubmit={async (e) => {
              e.preventDefault();
              await api("login", auth);
              change({ name: "", password: "" });
              reload();
            }}
          >
            <h2>{tr("Sign in", "Iniciar sesión")}</h2>
            <p>
              {tr("Use your local account.", "Acceda con su cuenta local.")}
            </p>
            <label>
              {tr("Username", "Usuario")}
              <input
                autoComplete="username"
                value={auth.name}
                onChange={(e) => change({ ...auth, name: e.target.value })}
              />
            </label>
            <label>
              {tr("Password", "Contraseña")}
              <input
                type="password"
                autoComplete="current-password"
                value={auth.password}
                onChange={(e) => change({ ...auth, password: e.target.value })}
              />
            </label>
            <button className="primary">{tr("Sign in", "Entrar")}</button>
            <div className="signup">
              {tr(
                "New here? Enter a username and a password of at least eight characters, then select",
                "¿Primera vez? Escriba su usuario y una contraseña de 8 caracteres o más y pulse",
              )}{" "}
              <b>{tr("Register", "Registrarse")}</b>.
            </div>
            <button
              type="button"
              onClick={async () => {
                await api("register", auth);
                change({ name: "", password: "" });
                alert(
                  tr(
                    "Your request is awaiting approval.",
                    "Solicitud pendiente",
                  ),
                );
              }}
            >
              {tr("Register", "Registrarse")}
            </button>
          </form>
        </main>
      ) : pid ? (
        <Workspace {...{ pid, me }} />
      ) : report ? (
        <Report report={report.data} projectId={report.pid} />
      ) : (
        <main
          className={
            "home " +
            (account
              ? "account"
              : !me.projects.length || !me.admin
                ? "solo"
                : "combined")
          }
        >
          {!account && (!me.admin || me.projects.length > 0) && (
            <div>
              <section className="card projects">
                <div className="eyebrow">
                  {me.admin
                    ? tr("Administration", "Administración")
                    : tr("Clinical review", "Revisión clínica")}{" "}
                  · {me.name}
                </div>
                <h2>
                  {tr("Projects", "Proyectos")}{" "}
                  <span className="count">{me.projects.length}</span>
                </h2>
                {!me.projects.length && (
                  <p>
                    {tr("No projects assigned.", "No hay proyectos asignados.")}{" "}
                    {me.admin
                      ? tr(
                          "Create one with the built-in example.",
                          "Cree uno con el ejemplo incluido.",
                        )
                      : tr(
                          "Ask the administrator for access.",
                          "Solicite acceso al administrador.",
                        )}
                  </p>
                )}
                {me.projects.map((p) => (
                  <article key={p.id}>
                    <div className="progressRow">
                      <strong>{p.name}</strong>
                      <span>
                        {p.submitted} / {p.total} {tr("submitted", "enviadas")}
                      </span>
                    </div>
                    <progress
                      aria-label={p.name}
                      max={p.total}
                      value={p.submitted}
                    />
                    <button
                      className="primary"
                      aria-label={
                        (p.submitted === p.total
                          ? tr("Open", "Abrir")
                          : tr("Continue", "Continuar")) +
                        " · " +
                        p.name
                      }
                      onClick={() => open(p.id)}
                    >
                      {p.submitted === p.total
                        ? tr("Open", "Abrir")
                        : p.submitted
                          ? tr("Continue", "Continuar")
                          : tr("Open project", "Abrir proyecto")}{" "}
                      →
                    </button>{" "}
                    <span className="badge">
                      {!p.owner
                        ? tr("Shared with me", "Compartido conmigo")
                        : p.users.length
                          ? tr("Shared", "Compartido")
                          : tr("Private", "Privado")}
                    </span>
                    {p.owner && (
                      <>
                        <button
                          onClick={async () =>
                            show({
                              pid: p.id,
                              data: await api("report", { pid: p.id }),
                            })
                          }
                        >
                          {tr("Dashboard", "Panel")}
                        </button>
                        <Sharing project={p} reload={reload} />
                        <details>
                          <summary>
                            {tr("Export annotations", "Exportar anotaciones")}
                          </summary>
                          <div className="sensitive">
                            <b>
                              {tr(
                                "Internal use · contains text",
                                "Uso interno · contiene texto",
                              )}
                            </b>
                            <p>
                              {tr(
                                "Freeze your references for all notes to download the final project. Keep these files in the authorized environment.",
                                "Fije sus referencias en todas las notas para descargar el proyecto final. Conserve estos archivos dentro del entorno autorizado.",
                              )}
                            </p>
                            {["final", "brat"].map((op) => (
                              <button
                                key={op}
                                onClick={async () => {
                                  if (
                                    confirm(
                                      tr(
                                        "Contains text and annotations. Internal use only. The final reference excludes the review history.",
                                        "Contiene texto y anotaciones. Solo para uso interno. Se exporta la referencia final sin historial.",
                                      ) +
                                        (op === "brat"
                                          ? " " +
                                            tr(
                                              "BRAT omits scores, cues and source data. See schema.json for the original names.",
                                              "BRAT omite puntuaciones, señales y datos de origen. Consulte schema.json para los nombres originales.",
                                            )
                                          : ""),
                                    )
                                  )
                                    download(
                                      await api(op, { pid: p.id }),
                                      "DT4H-final",
                                    );
                                }}
                              >
                                {op === "brat"
                                  ? "BRAT · TXT + ANN"
                                  : "Parquet · ner_lab"}
                              </button>
                            ))}
                          </div>
                          <details>
                            <summary>
                              {tr(
                                "Other layers and partial exports",
                                "Otras capas y exportaciones parciales",
                              )}
                            </summary>
                            <button
                              onClick={async () =>
                                download(
                                  await api("export", { pid: p.id }),
                                  "anotaciones",
                                )
                              }
                            >
                              {tr(
                                "Export text and layers",
                                "Exportar texto y capas",
                              )}
                            </button>
                            {["original", "gold"].map((layer) => (
                              <button
                                key={layer}
                                onClick={async () => {
                                  if (
                                    confirm(
                                      tr(
                                        "This download includes this layer and the text. The reference includes only adjudicated documents. History and other layers are excluded.",
                                        "Se exporta solo esta capa con el texto. La referencia incluye únicamente documentos adjudicados. El historial y las demás capas quedan fuera.",
                                      ),
                                    )
                                  )
                                    download(
                                      await api("corpus", { pid: p.id, layer }),
                                      layer,
                                    );
                                }}
                              >
                                Parquet ·{" "}
                                {layer === "gold"
                                  ? tr("reference", "referencia")
                                  : "original"}
                              </button>
                            ))}
                          </details>
                        </details>
                        <details>
                          <summary>
                            {tr(
                              "My audit history",
                              "Mi historial de auditoría",
                            )}
                          </summary>
                          <button
                            onClick={async () =>
                              download(
                                await api("audit", { pid: p.id }),
                                "auditoria-local",
                              )
                            }
                          >
                            {tr(
                              "Private history with mentions",
                              "Historial privado con menciones",
                            )}
                          </button>
                        </details>
                      </>
                    )}
                  </article>
                ))}
              </section>
            </div>
          )}
          {account && (
            <div>
              <div className="card identity">
                <div className="eyebrow">{tr("My account", "Mi cuenta")}</div>
                <h2>{me.name}</h2>
                <span className="badge">
                  {me.admin
                    ? tr("Administrator", "Administrador")
                    : tr("Reviewer", "Anotador")}
                </span>
              </div>
              {me.admin && (
                <section className="card">
                  <h2>{tr("Accounts", "Cuentas")}</h2>
                  {!me.users.length && (
                    <p>
                      {tr(
                        "Registration requests will appear here.",
                        "Las solicitudes de registro aparecerán aquí.",
                      )}
                    </p>
                  )}
                  {me.users.map((a) => (
                    <p key={a.id}>
                      <b>{a.name}</b>{" "}
                      <span className="badge">
                        {
                          {
                            active: tr("Active", "Activa"),
                            pending: tr("Pending", "Pendiente"),
                            denied: tr("Denied", "Denegada"),
                            inactive: tr("Inactive", "Inactiva"),
                          }[a.status]
                        }
                      </span>{" "}
                      {Object.entries({
                        active: tr("Approve", "Aprobar"),
                        denied: tr("Deny", "Denegar"),
                        inactive: tr("Deactivate", "Desactivar"),
                      }).map(([status, t]) => (
                        <button
                          key={status}
                          onClick={async () => {
                            await api("account", { user: a.id, status });
                            reload();
                          }}
                        >
                          {t}
                        </button>
                      ))}
                    </p>
                  ))}
                </section>
              )}
            </div>
          )}
          {account && (
            <form
              className="card"
              onSubmit={async (e) => {
                e.preventDefault();
                let f = e.currentTarget;
                await api("password", Object.fromEntries(new FormData(f)));
                f.reset();
                alert(tr("Password updated", "Actualizada"));
              }}
            >
              <h3>{tr("Change password", "Cambiar contraseña")}</h3>
              <small>
                {tr(
                  "Use at least eight characters for your new password.",
                  "Use al menos 8 caracteres para la nueva contraseña.",
                )}
              </small>
              <input
                type="password"
                name="current"
                autoComplete="current-password"
                aria-label={tr("Current", "Actual")}
                required
                placeholder={tr("Current", "Actual")}
              />
              <input
                type="password"
                name="password"
                aria-label={tr("New", "Nueva")}
                autoComplete="new-password"
                required
                minLength={8}
                placeholder={tr("New", "Nueva")}
              />
              <button>{tr("Update", "Actualizar")}</button>
            </form>
          )}
          {!account && me.admin && <Wizard reload={reload} />}
        </main>
      )}
    </>
  );
}
const cp = (s: string) => Array.from(s).length;
const units = (s: string, n: number) =>
  Array.from(s).slice(0, n).join("").length;
function confidence(v: any, cuts: number[]) {
  if (
    v == null ||
    String(v).trim() === "" ||
    !(Number(v) >= 0 && Number(v) <= 1)
  )
    return (
      (v == null ? "" : String(v) + " · ") +
      tr("no comparable score", "sin puntuación comparable")
    );
  return (
    v +
    " · " +
    displayBand(
      ["baja", "media", "alta", "muy alta"][cuts.filter((x) => +v >= x).length],
    )
  );
}
function context(t: string, m: Item) {
  let a = units(t, m.start),
    b = units(t, m.end);
  const parts = Array.from(
    new Intl.Segmenter(language(), { granularity: "sentence" }).segment(t),
  );
  const first = parts.findIndex((p) => p.index + p.segment.length > a),
    last = parts.findIndex((p) => p.index + p.segment.length >= b);
  const section = t
    .slice(0, a)
    .split("\n")
    .filter((l) => l.trim().endsWith(":"))
    .pop();
  const cues = Object.values(m.cues).filter(
    (x) => x && t.indexOf(x) >= 0 && t.indexOf(x) === t.lastIndexOf(x),
  );
  return (
    <div className="context">
      <b>
        {section} {cues.map((x) => " · " + x)}
      </b>
      <div>
        {t.slice(parts[Math.max(0, first - 1)]?.index, a)}
        <mark>{m.text}</mark>
        {t.slice(b, parts[last + 2]?.index)}
      </div>
    </div>
  );
}
function FieldComment({ field, value, locked, save }) {
  const [draft, setDraft] = state(value);
  if (locked && !value) return null;
  const name = tr("Comment", "Comentario") + " · " + label(field);
  return (
    <details className="comment">
      <summary>{value ? name : tr("Add comment", "Añadir comentario")}</summary>
      {locked ? (
        <p className="commentText">{value}</p>
      ) : (
        <>
          <textarea
            rows={3}
            maxLength={1500}
            aria-label={name}
            placeholder={tr(
              "Explain your decision for this field",
              "Explique su decisión sobre este campo",
            )}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button
            className="primary"
            type="button"
            disabled={!draft.trim() || draft.trim() === value}
            onClick={() => save(draft.trim())}
          >
            {tr("Save comment", "Guardar comentario")}
          </button>
          {value && (
            <button type="button" onClick={() => save("")}>
              {tr("Delete comment", "Eliminar comentario")}
            </button>
          )}
          {draft !== value && (
            <small>
              {tr(
                "Unsaved comment. Save before moving on.",
                "Comentario sin guardar. Guárdelo antes de continuar.",
              )}
            </small>
          )}
        </>
      )}
    </details>
  );
}
function Relabel({ value, labels, apply }) {
  const [other, show] = state(false),
    [name, write] = state("");
  return (
    <>
      <select
        aria-label={tr("Label", "Etiqueta")}
        value={other ? "" : value}
        onChange={(e) => {
          const v = e.target.value;
          show(!v);
          if (v && v !== value) apply(v);
        }}
      >
        {labels.map((l) => (
          <option key={l}>{l}</option>
        ))}
        <option value="">{tr("+ Other…", "+ Otra…")}</option>
      </select>
      {other && (
        <div>
          <input
            maxLength={96}
            aria-label={tr("Replacement label", "Etiqueta de sustitución")}
            placeholder={tr("New label", "Nueva etiqueta")}
            value={name}
            onChange={(e) => write(e.target.value)}
          />
          <button
            disabled={!name.trim()}
            onClick={() => {
              if (name.trim() !== value) apply(name.trim());
              show(false);
            }}
          >
            {tr("Apply", "Aplicar")}
          </button>
        </div>
      )}
    </>
  );
}
function Workspace({ pid, me }) {
  const [q, queue] = state<any>(),
    [w, set] = state<any>(),
    [index, select] = state(0),
    [field, focus] = state("mention"),
    [sel, pick] = state<any>(),
    [zoom, scale] = state(me.zoom),
    [visible, toggle] = state(true),
    [live, clock] = state(false),
    [seconds, elapsed] = state(0),
    [reason, note] = state(""),
    [keys, bind] = state("vx"),
    [type, choose] = state<string | null>(null),
    [custom, writeLabel] = state(""),
    [width, size] = state(355),
    [inspector, expand] = state(true);
  const text = useRef<HTMLDivElement>(),
    current = useRef<any>(),
    last = useRef(Date.now()),
    busy = useRef(false);
  async function refresh() {
    queue(await api("queue", { pid }));
  }
  useEffect(() => {
    let mounted = true;
    api("queue", { pid }).then((data) => {
      if (!mounted) return;
      queue(data);
      const next =
        data.docs.find((d) => d.status === "Borrador") ??
        data.docs.find((d) => d.status === "Sin revisar");
      if (next) load(next.id);
    });
    return () => {
      mounted = false;
      if (current.current) api("close", current.current).catch(() => {});
    };
  }, []);
  async function load(doc, judge = false) {
    if (busy.current) return;
    busy.current = true;
    try {
      const x = { pid, doc, judge };
      const data = await api("open", x);
      current.current = { ...x, sid: data.sid };
      set({ ...data, ...x });
      elapsed(0);
      clock(!data.done);
      last.current = Date.now();
      select(0);
      focus("mention");
      pick(null);
      note("");
      if (innerWidth < 950) toggle(false);
      refresh();
    } finally {
      busy.current = false;
    }
  }
  useEffect(() => {
    if (!w || !live) return;
    const x = current.current;
    const pause = () => {
      clock(false);
      api("pause", {
        ...x,
        age: Math.max(0, (Date.now() - last.current) / 1000),
      }).catch(() => {});
    };
    const hidden = () => {
      if (document.hidden) pause();
    };
    const timer = setInterval(async () => {
      if (Date.now() - last.current >= 1000 * q.config.idle || document.hidden)
        return pause();
      try {
        const r = await api("beat", {
          ...x,
          age: Math.max(0, (Date.now() - last.current) / 1000),
        });
        if (current.current === x) {
          elapsed(Math.floor(r.active));
          if (!r.live) clock(false);
        }
      } catch {
        if (current.current === x) clock(false);
      }
    }, 2000);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", pause);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", pause);
    };
  }, [live, w?.sid]);
  const active = () => {
    last.current = Date.now();
  };
  if (!q) return <p>{tr("Loading…", "Cargando…")}</p>;
  const c = q.config,
    blind = c.mode === "blind",
    items: Item[] = w?.items || [],
    m = items[index],
    applicable = (a, k) =>
      k === "mention" || !c.applies?.[k] || c.applies[k].includes(a?.label),
    fields = ["mention", ...Object.keys(c.attrs)].filter((k) =>
      applicable(m, k),
    );
  const selectedType = type ?? c.labels[0] ?? "";
  const pending = items.reduce(
    (s, a) =>
      s +
      ["mention", ...Object.keys(c.attrs)]
        .filter((k) => applicable(a, k))
        .filter(
          (k) =>
            !a.state[k] ||
            a.state[k] === "pending" ||
            (w.judge && a.state[k] === "doubt"),
        ).length,
    0,
  );
  const go = (i: number) => {
    select(i);
    if (!applicable(items[i], field)) focus("mention");
    pick(null);
    setTimeout(() => {
      text.current?.focus({ preventScroll: true });
      text.current
        ?.querySelector(".selected")
        ?.scrollIntoView({ block: "center" });
    }, 0);
  };
  async function edit(
    action: string,
    k = field,
    params = {},
    source = "button",
  ) {
    if (busy.current || w.done || !live) return;
    busy.current = true;
    try {
      const r = await api("edit", {
        ...current.current,
        action,
        field: k,
        source,
        v: w.v,
        id: m?.id,
        reason,
        ...params,
      });
      if (r.labels)
        queue((prev) => ({
          ...prev,
          config: { ...prev.config, labels: r.labels },
        }));
      set({ ...w, ...r });
      if (action === "add") {
        choose(r.items.at(-1).label);
        writeLabel("");
      }
      if (!applicable(r.items[index], field) || action === "add")
        focus("mention");
      pick(null);
      if (action !== "comment") note("");
      if (r.done) {
        clock(false);
        refresh();
      }
      select(
        action === "add"
          ? r.items.length - 1
          : Math.max(0, Math.min(index, r.items.length - 1)),
      );
    } finally {
      busy.current = false;
    }
  }
  function selection() {
    const s = getSelection();
    if (!s?.rangeCount || s.isCollapsed) return;
    const r = s.getRangeAt(0);
    if (!text.current.contains(r.commonAncestorContainer)) return;
    const pre = r.cloneRange();
    pre.selectNodeContents(text.current);
    pre.setEnd(r.startContainer, r.startOffset);
    const start = cp(pre.toString());
    pick({ start, end: start + cp(r.toString()), text: r.toString() });
  }
  function key(e: React.KeyboardEvent) {
    if (
      e.target !== text.current ||
      !m ||
      e.altKey ||
      e.metaKey ||
      e.shiftKey ||
      e.nativeEvent.isComposing ||
      !getSelection()?.isCollapsed
    )
      return;
    const k = e.key.toLowerCase(),
      i = fields.indexOf(field);
    if (!e.ctrlKey && ["arrowdown", "arrowup"].includes(k))
      go((index + (k === "arrowdown" ? 1 : -1) + items.length) % items.length);
    else if (!e.ctrlKey && ["arrowright", "arrowleft"].includes(k))
      focus(
        fields[
          (i + (k === "arrowright" ? 1 : -1) + fields.length) % fields.length
        ],
      );
    else if (
      live &&
      !e.repeat &&
      [e.ctrlKey ? "a" : keys[0], e.ctrlKey ? "d" : keys[1]].includes(k)
    )
      edit(
        k === (e.ctrlKey ? "a" : keys[0]) ? "confirm" : "reject",
        field,
        {},
        "keyboard",
      );
    else return;
    e.preventDefault();
  }
  const offsets: number[] = w
    ? [
        ...new Set<number>([
          0,
          cp(w.text),
          ...items.flatMap((a) => [a.start, a.end]),
        ]),
      ].sort((a, b) => a - b)
    : [];
  const finished = q.docs.filter((d) => d.status === "Enviado").length;
  const outstanding = (a) =>
    ["mention", ...Object.keys(c.attrs)].filter(
      (k) =>
        applicable(a, k) &&
        (!a.state[k] ||
          a.state[k] === "pending" ||
          (w.judge && a.state[k] === "doubt")),
    ).length;
  const color = (a) =>
    ["#a7e8df", "#ffda92", "#bfcfff", "#efbcf3"][c.labels.indexOf(a.label) % 4];
  return (
    <div onPointerDown={active} onKeyDown={active} onScrollCapture={active}>
      <nav>
        <button onClick={() => toggle(!visible)}>
          {tr("☰ Queue", "☰ Cola")}
        </button>
        {w && (
          <button aria-expanded={inspector} onClick={() => expand(!inspector)}>
            Inspector
          </button>
        )}
        <b>{c.name}</b> ·{" "}
        {blind ? tr("Blind", "Ciego") : tr("Assisted", "Asistido")}{" "}
        {w && (
          <>
            <span role="status">
              {w.done
                ? tr("✓ Closed", "✓ Cerrado")
                : live
                  ? tr("● Tracking activity", "● Midiendo actividad")
                  : tr("Ⅱ Paused", "Ⅱ En pausa")}
            </span>
            {live && (
              <small>
                {tr("Active session ·", "Tramo activo ·")}{" "}
                {Math.floor(seconds / 60)} min {seconds % 60} s
              </small>
            )}
            {!w.done && !live && (
              <button onClick={() => load(w.doc, w.judge)}>
                {tr("Resume", "Reanudar")}
              </button>
            )}
            <span>
              {w.judge
                ? tr("Final check", "Revisión final")
                : tr("Review", "Revisión")}{" "}
              · {pending} {tr("pending", "pendientes")}
            </span>
          </>
        )}
      </nav>
      <main
        className="workspace"
        style={{ "--inspector": width + "px" } as React.CSSProperties}
      >
        {visible && (
          <aside className="queue">
            <div className="eyebrow">{tr("My progress", "Mi progreso")}</div>
            <h3>{tr("Documents", "Documentos")}</h3>
            <progress
              max={q.docs.length}
              value={finished}
              aria-label={tr("Progress", "Progreso")}
            />
            <small>
              {finished} {tr("of", "de")} {q.docs.length}{" "}
              {tr("submitted", "enviados")}
            </small>
            {q.docs.map((d, i) => (
              <div key={d.id}>
                <button
                  className={d.id === w?.doc ? "primary" : ""}
                  onClick={() => load(d.id)}
                >
                  {tr("Note", "Nota")} {i + 1} <span>{message(d.status)}</span>
                </button>
                {d.ready && (
                  <button onClick={() => load(d.id, true)}>
                    {d.frozen
                      ? tr("View reference", "Ver referencia")
                      : tr("Review my submission", "Revisar mi envío")}
                  </button>
                )}
              </div>
            ))}
          </aside>
        )}
        {!w ? (
          <section className="card">
            <div className="eyebrow">
              {tr("Clinical review", "Revisión clínica")}
            </div>
            <h2>{tr("Select a note", "Seleccione una nota")}</h2>
            <p>
              {tr(
                "Decisions are saved automatically. The timer starts when you open a note.",
                "Las decisiones se guardan automáticamente. El reloj comienza al abrir una nota.",
              )}
            </p>
            {q.docs.some((d) => d.status !== "Enviado") && (
              <button
                className="primary"
                onClick={() =>
                  load(
                    (
                      q.docs.find((d) => d.status === "Borrador") ||
                      q.docs.find((d) => d.status !== "Enviado")
                    ).id,
                  )
                }
              >
                {tr("Continue review →", "Continuar revisión →")}
              </button>
            )}
          </section>
        ) : (
          <>
            <section className="reader">
              <div className="readerTitle">
                <h2>
                  {tr("Note", "Nota")}{" "}
                  {q.docs.findIndex((d) => d.id === w.doc) + 1}
                </h2>
                <span className="badge">
                  {items.length} {tr("mentions", "menciones")}
                </span>
                {live && (
                  <button
                    disabled={!pending}
                    onClick={() => {
                      const i = items.findIndex(
                        (a, i) => i > index && outstanding(a),
                      );
                      go(i < 0 ? items.findIndex(outstanding) : i);
                      expand(true);
                    }}
                  >
                    {tr("Next pending →", "Siguiente pendiente →")}
                  </button>
                )}
              </div>
              <div className="bar">
                {[zoom - 10, 100, zoom + 10].map((n, i) => (
                  <button
                    key={i}
                    disabled={n < 80 || n > 200}
                    onClick={() => {
                      scale(n);
                      me.zoom = n;
                      api("zoom", { zoom: n });
                    }}
                  >
                    {["−", zoom + "%", "+"][i]}
                  </button>
                ))}{" "}
                <button onClick={() => text.current.focus()}>
                  {tr("Full document", "Documento completo")}
                </button>
                <button disabled={!live} onClick={() => edit("undo")}>
                  {tr("Undo", "Deshacer")}
                </button>
              </div>
              {m && (
                <>
                  <div className="eyebrow">
                    {tr("Mention context", "Contexto de la mención")}
                  </div>
                  {context(w.text, m)}
                </>
              )}
              <div className="eyebrow">
                {tr("Original text", "Texto original")}
              </div>
              <div
                className="note"
                tabIndex={0}
                aria-label={tr("Text viewer", "Visor de texto")}
                ref={text}
                style={{ fontSize: zoom * 0.19 + "px" }}
                onKeyDown={key}
                onPointerUp={() => setTimeout(selection, 0)}
                onKeyUp={selection}
              >
                {offsets.slice(1).map((b, i) => {
                  const a = offsets[i],
                    hits = items.filter((h) => h.start <= a && h.end >= b);
                  return (
                    <span
                      key={a}
                      title={hits.map((h) => h.label).join(" · ")}
                      className={hits.includes(m) ? "selected" : ""}
                      style={{
                        background: hits.length
                          ? "linear-gradient(" +
                            hits
                              .map(
                                (h, j) =>
                                  color(h) +
                                  " " +
                                  (100 * j) / hits.length +
                                  "% " +
                                  (100 * (j + 1)) / hits.length +
                                  "%",
                              )
                              .join(",") +
                            ")"
                          : "",
                      }}
                      onClick={() => {
                        if (hits.length && getSelection().isCollapsed)
                          go(
                            items.indexOf(
                              hits[(hits.indexOf(m) + 1) % hits.length],
                            ),
                          );
                      }}
                    >
                      {w.text.slice(units(w.text, a), units(w.text, b))}
                    </span>
                  );
                })}
              </div>
              <div className="bar">
                <small>
                  {tr(
                    "Select text to add a mention or adjust its boundaries.",
                    "Seleccione texto para añadir o ajustar.",
                  )}
                </small>
                <select
                  aria-label={tr("New label", "Etiqueta nueva")}
                  value={selectedType}
                  onChange={(e) => choose(e.target.value)}
                >
                  {c.labels.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                  <option value="">{tr("+ Other…", "+ Otra…")}</option>
                </select>
                {!selectedType && (
                  <input
                    aria-label={tr("Label name", "Nombre de etiqueta")}
                    maxLength={96}
                    placeholder={tr("New label", "Nueva etiqueta")}
                    value={custom}
                    onChange={(e) => writeLabel(e.target.value)}
                  />
                )}
                <button
                  disabled={!sel || !live || !(selectedType || custom.trim())}
                  onClick={() =>
                    edit("add", "mention", {
                      ...sel,
                      label: selectedType || custom.trim(),
                    })
                  }
                >
                  {tr("Add", "Añadir")}
                </button>
                <button
                  disabled={!sel || !m || !live}
                  onClick={() =>
                    edit("change", "mention", { ...sel, label: m.label })
                  }
                >
                  {tr("Adjust boundaries", "Ajustar límites")}
                </button>
              </div>
              <div className="mentions">
                {items.map((a, i) => (
                  <button
                    style={{ borderLeft: "7px solid " + color(a) }}
                    className={a === m ? "on" : ""}
                    key={a.id}
                    onClick={() => go(i)}
                  >
                    {i + 1} · {a.label} · {a.text}
                    {!outstanding(a) ? " ✓" : ""}
                  </button>
                ))}
              </div>
              <details>
                <summary>{tr("Viewer shortcuts", "Atajos del visor")}</summary>
                {tr(
                  "↑ ↓ mentions · ← → fields · Ctrl+A confirms · Ctrl+D rejects. Alternative keys in order",
                  "↑ ↓ menciones · ← → campos · Ctrl+A confirma · Ctrl+D rechaza. Alternativas en orden",
                )}{" "}
                <input
                  aria-label={tr("Shortcuts", "Atajos")}
                  maxLength={2}
                  value={keys}
                  onChange={(e) => bind(e.target.value.toLowerCase())}
                />
              </details>
              {w.others.map((list, i) => (
                <details key={i}>
                  <summary>
                    {tr("Review", "Revisión")} {i + 1} · {list.length}
                  </summary>
                  {list.map((a) => (
                    <p key={a.id}>
                      {a.label} [{a.start}, {a.end}) {a.text} ·{" "}
                      {["mention", ...Object.keys(a.attrs)].map((k) => (
                        <span className="reviewField" key={k}>
                          <b>{label(k)}</b> ·{" "}
                          {k !== "mention" && a.attrs[k] != null
                            ? label(a.attrs[k]) + " · "
                            : ""}
                          {label(a.state[k] || "pending")}
                          {a.comments?.[k] && (
                            <span className="commentText">{a.comments[k]}</span>
                          )}
                        </span>
                      ))}
                    </p>
                  ))}
                </details>
              ))}
            </section>
            <aside hidden={!inspector} className="inspect">
              {m && <div className="mobileContext">{context(w.text, m)}</div>}
              <div className="eyebrow">
                Inspector · {m ? index + 1 : 0} / {items.length}
              </div>
              <input
                className="resize"
                aria-label={tr("Inspector width", "Ancho inspector")}
                type="range"
                min="305"
                max="550"
                value={width}
                onChange={(e) => size(+e.target.value)}
              />
              <h3>
                {m
                  ? m.text + " · [" + m.start + ", " + m.end + ")"
                  : tr("No entities", "Sin entidades")}
              </h3>
              <fieldset disabled={!live}>
                {m &&
                  fields.map((k) => (
                    <section key={k} className={field === k ? "on" : ""}>
                      <button
                        onClick={() => {
                          focus(k);
                          text.current.focus();
                        }}
                      >
                        {label(k)}
                      </button>{" "}
                      <small>{label(m.state[k] || "pending")}</small>
                      {k === "mention" ? (
                        <Relabel
                          key={m.id + m.label}
                          value={m.label}
                          labels={c.labels}
                          apply={(value) =>
                            edit("change", k, {
                              label: value,
                              text: m.text,
                              start: m.start,
                              end: m.end,
                            })
                          }
                        />
                      ) : (
                        <>
                          <select
                            aria-label={label(k)}
                            value={m.attrs[k] ?? ""}
                            onChange={(e) =>
                              edit("change", k, { value: e.target.value })
                            }
                          >
                            <option disabled value="">
                              {tr("Pending", "Pendiente")}
                            </option>
                            {[...c.attrs[k], "ND"].map((v) => (
                              <option value={v} key={v}>
                                {label(v)}
                              </option>
                            ))}
                          </select>
                          {!blind && (
                            <small>
                              {m.cues[k] ? m.cues[k] + " · " : ""}
                              {confidence(m.scores[k], c.cuts)}
                            </small>
                          )}
                        </>
                      )}
                      <div>
                        <button onClick={() => edit("confirm", k)}>
                          {tr("✓ Confirm", "✓ Confirmar")}
                        </button>
                        <button onClick={() => edit("reject", k)}>
                          {tr("× Reject", "× Rechazar")}
                        </button>
                        {!w.judge && (
                          <button onClick={() => edit("doubt", k)}>
                            {tr("Flag for review", "Marcar duda")}
                          </button>
                        )}
                      </div>
                      <FieldComment
                        key={m.id + k + (m.comments?.[k] ?? "")}
                        field={k}
                        value={m.comments?.[k] ?? ""}
                        locked={w.done}
                        save={(comment) =>
                          edit("comment", k, { comment, reason: "" })
                        }
                      />
                    </section>
                  ))}
                {!blind && (
                  <small>
                    {tr(
                      "Raw model score · uncalibrated",
                      "Puntuación bruta del modelo · sin calibrar",
                    )}
                  </small>
                )}
                <input
                  placeholder={tr("Optional reason", "Motivo opcional")}
                  value={reason}
                  onChange={(e) => note(e.target.value)}
                />
                <button
                  className="primary"
                  disabled={!!pending}
                  onClick={() => {
                    if (
                      confirm(
                        tr(
                          "Close and freeze this version?",
                          "¿Cerrar y congelar esta versión?",
                        ),
                      )
                    )
                      edit("submit");
                  }}
                >
                  {w.judge
                    ? tr("Freeze reference", "Fijar referencia")
                    : items.length
                      ? tr("Submit review", "Enviar revisión")
                      : tr(
                          "Reviewed without entities",
                          "Revisado sin entidades",
                        )}
                </button>
              </fieldset>
            </aside>
          </>
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
