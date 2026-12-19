/// <reference types="vite/client" />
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
  if (!r.ok) throw Error(o.error || "Acceso denegado o sesión caducada");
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
const title = {
  mention: "Mención",
  negation: "Negación",
  uncertainty: "Incertidumbre",
  confirmed: "✓ Confirmado",
  corrected: "✎ Corregido",
  doubt: "? Adjudicar",
  pending: "○ Pendiente",
  yes: "Sí",
  no: "No",
  ND: "No determinable",
};
const label = (k) => title[k] || k;
function Wizard({ reload }) {
  const [preview, set] = state<any>();
  const [example, demo] = state(false);
  const [saving, busy] = state(false);
  const files = useRef<HTMLInputElement>();
  const [config, update] = state({
    name: "Proyecto sintético",
    role: "prediction",
    mode: "assisted",
    labels: "Diagnóstico, Síntoma, Procedimiento, Medicamento",
    attrs: "{}",
    map: "{}",
    columns: "[]",
    links: "{}",
    model: "demo-1",
    schema: "v1",
    cuts: "[0.5,0.75,0.9]",
    idle: "60",
    applies: "{}",
  });
  const field = (k, t, options = null) => (
    <label>
      {t}
      {options ? (
        <select
          value={config[k]}
          onChange={(e) => update({ ...config, [k]: e.target.value })}
        >
          {Object.entries(options).map(([v, n]) => (
            <option key={v} value={v}>
              {String(n)}
            </option>
          ))}
        </select>
      ) : (
        <input
          value={config[k]}
          onChange={(e) => update({ ...config, [k]: e.target.value })}
        />
      )}
    </label>
  );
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
          for (const [name, body] of [
            ["nota.txt", nota],
            ["vacia.txt", vacia],
            ["modelo.tsv", modelo],
          ])
            f.append("files", new File([body], name));
        }
        busy(true);
        try {
          const c: any = {
            ...config,
            labels: config.labels.split(",").map((x) => x.trim()),
          };
          for (const k of [
            "attrs",
            "map",
            "columns",
            "links",
            "cuts",
            "idle",
            "applies",
          ])
            c[k] = JSON.parse(config[k]);
          c.attrs = {
            negation: ["yes", "no"],
            uncertainty: ["yes", "no"],
            ...c.attrs,
          };
          f.set("config", JSON.stringify(c));
          if (!preview) return set(await api("preview", f));
          f.delete("files");
          f.set("confirm", preview.digest);
          set(null);
          await api("create", f);
          form.reset();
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
      <div className="eyebrow">Administración</div>
      <h2>Nuevo proyecto</h2>
      {field("name", "Nombre")}
      {field("role", "Flujo y origen", {
        prediction: "Revisar anotaciones importadas · predicción",
        draft: "Revisar anotaciones importadas · borrador",
        reference: "Revisar anotaciones importadas · referencia importada",
        scratch: "Anotar desde cero",
      })}
      {field("mode", "Modalidad", {
        assisted: "Asistida",
        blind: "Ciega · dos revisores",
      })}
      {field("labels", "Etiquetas separadas por coma")}
      <details>
        <summary>Esquema, atributos y asociaciones</summary>
        {field(
          "attrs",
          'Además de negación e incertidumbre · {"curso":["agudo","crónico"]}',
        )}
        {field("map", 'Campos originales · {"estado":"curso"}')}
        {field("columns", 'Parquet sin entidades · ["id","nota"]')}
        {field("links", 'CDM y TXT · {"a.json:1":"a.txt"}')}
        {field("model", "Versión del modelo")}
        {field("schema", "Versión de esquema")}
        {field("cuts", "Cortes de confianza")}
        {field(
          "applies",
          'Aplicar solo a ciertas etiquetas · {"curso":["Diagnóstico"]}',
        )}
        {field("idle", "Pausa tras segundos")}
      </details>
      <div className="upload">
        <label>
          Lote sintético · TXT, TSV, JSON o Parquet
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
          {example ? "✓ Ejemplo seleccionado" : "Usar ejemplo"}
        </button>{" "}
        <small>2 notas · 3 menciones</small>
      </div>
      {preview && (
        <section>
          <b>{preview.formats.join(" + ")}</b>
          <p>
            {preview.documents} documentos · {preview.valid} válidas ·{" "}
            {preview.empty} sin anotaciones
          </p>
          {preview.warnings.map((x) => (
            <p key={x}>Aviso · {x}</p>
          ))}
          {preview.errors.map((x) => (
            <p key={x}>Error · {x}</p>
          ))}
        </section>
      )}
      <button className="primary" disabled={saving || !!preview?.errors.length}>
        {saving
          ? "Procesando…"
          : preview
            ? "Confirmar importación"
            : "Vista previa"}
      </button>
    </form>
  );
}
function Scores({ s }) {
  if (!s) return <p>Sin comparación disponible</p>;
  return (
    <>
      <div className="table">
        <table>
          <thead>
            <tr>
              {"Medida P R F1 TP FP FN Soporte".split(" ").map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries({
              "Global strict": s.strict,
              ...s.labels,
              ...s.attributes,
            }).map(([k, v]: [string, any]) => (
              <tr key={k}>
                <td>{k}</td>
                {["precision", "recall", "f1", "tp", "fp", "fn", "support"].map(
                  (a) => (
                    <td key={a}>
                      {a === "support" && !v[a] ? "Sin soporte" : v[a]}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details>
        <summary>Cobertura, abstenciones y exclusiones</summary>
        <pre>{JSON.stringify(s.attributes, null, 2)}</pre>
      </details>
      <details>
        <summary>
          Diagnóstico · exact, partial, ent_type, caracteres y errores
        </summary>
        <pre>{JSON.stringify(s.diagnostics, null, 2)}</pre>
      </details>
    </>
  );
}
const num = (n: any) =>
  n == null
    ? "—"
    : Number(n).toLocaleString("es-ES", { maximumFractionDigits: 3 });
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
    "Iniciales",
    "Finales",
    "Modificadas",
    "Sin cambio",
    "Altas",
    "Retiradas",
    "Tipo",
    "Límites",
    "Δ campos",
    ...attrs.map(label),
  ];
  const ci = (v, f = num) =>
    v ? " (IC 95 % " + f(v.low) + " – " + f(v.high) + ")" : "";
  return (
    <section className="study">
      <h2>Esfuerzo de anotación</h2>
      <label>
        Conjunto de análisis
        <select value={group} onChange={(e) => choose(e.target.value)}>
          <option value="submitted">Revisiones enviadas</option>
          <option value="draft">Borradores</option>
          <option value="adjudicated">Adjudicaciones cerradas</option>
          <option value="adjudication_draft">Adjudicaciones en curso</option>
        </select>
      </label>
      <p>
        {s.documents} documentos · {s.reviewers} participantes · {s.reviews}{" "}
        revisiones · {s.words} palabras procesadas
      </p>
      {!s.reviews ? (
        <p>Sin observaciones para este conjunto.</p>
      ) : (
        <>
          <div className="measures">
            {[
              [t.modified, "Menciones modificadas"],
              [t.field_changes, "Cambios netos de campo"],
              [s.actions.value_changes || 0, "Cambios antes de deshacer"],
              [s.actions.undo || 0, "Deshacer"],
              [num(s.active.total), "Segundos activos"],
              [pct(s.shortcut_rate), "Operaciones por teclado"],
            ].map(([n, k]) => (
              <div key={k}>
                <strong>{n}</strong>
                {k}
              </div>
            ))}
          </div>
          <h3>Cambios netos por etiqueta</h3>
          <p>
            Modificadas o retiradas sobre iniciales ·{" "}
            {pct(t.changed_or_removed_rate)}
            {ci(s.changed_or_removed_ci95, pct)}. Las altas se cuentan aparte.
          </p>
          <div className="table">
            <table>
              <thead>
                <tr>
                  <th>Origen</th>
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
            <summary>Modificaciones por atributo y confianza</summary>
            <div className="table">
              <table>
                <thead>
                  <tr>
                    {[
                      "Etiqueta",
                      "Atributo",
                      "Banda",
                      "Elegibles",
                      "Cambios",
                      "%",
                      "Completados",
                      "ND",
                      "Dudas",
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
                        r.band,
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
          <h3>Tiempo por revisión · segundos</h3>
          <p>
            Media activa {num(s.active.mean)}
            {ci(s.mean_active_ci95)} · {pct(s.active_fraction)} del tiempo
            transcurrido · {s.sessions.resumes || 0} reanudaciones
          </p>
          <div className="table">
            <table>
              <thead>
                <tr>
                  {[
                    "Medida",
                    "n",
                    "Media",
                    "DE",
                    "P25",
                    "Mediana",
                    "P75",
                    "P90",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries({
                  Activo: s.active,
                  Transcurrido: s.elapsed,
                  "Por 100 palabras": s.seconds_per_100_words,
                  "Por mención": s.seconds_per_mention,
                  "Hasta la primera acción": s.active_until_first_action,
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
          <h3>Acuerdo en pares strict de revisiones enviadas</h3>
          {Object.entries(agreement.concordance).map(
            ([k, r]: [string, any]) => (
              <p key={k}>
                {label(k)} · {r.same}/{r.n} · {pct(r.agreement)} · κ de Cohen{" "}
                {num(r.kappa)} · {r.excluded} excluidos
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
          ? "Referencia ciega adjudicada"
          : "Revisión asistida"}
      </h2>
      <p>
        {stats.documents} documentos · {stats.pending_documents} sin envío ·{" "}
        {stats.frozen} adjudicados · {stats.reviewed_empty} envíos vacíos
      </p>
      <div className="exportbox">
        <button
          className="primary"
          onClick={async () => {
            if (
              confirm(
                "El JSON contiene estadísticas agregadas exactas. Revise las celdas pequeñas y obtenga autorización antes de compartir cualquier resultado.",
              )
            )
              download(
                await api("publication", { pid: projectId }),
                "DT4H-statistics",
              );
          }}
        >
          Estadísticas para publicación
        </button>
        <p>
          JSON local sin notas, menciones, nombres ni identificadores. Los
          grupos pequeños pueden ser identificables.
        </p>
        <details>
          <summary>Equivalencias locales · se excluyen del archivo</summary>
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
      <h3>Acuerdo entre revisores · {stats.agreement_docs} documentos</h3>
      <Scores s={agreement} />
      <StudyPanel study={stats.study} agreement={agreement} />
      <h3>Actividad global y cobertura · incluye borradores</h3>
      <p>
        {stats.keyboard} de {stats.decisions} acciones por teclado ·{" "}
        {stats.net.modified || 0} menciones modificadas
      </p>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th>Tipo / campo / confianza</th>
              <th>Pendiente</th>
              <th>Confirmado</th>
              <th>Corregido</th>
              <th>Para adjudicar</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(stats.states).map(([k, v]) => (
              <tr key={k}>
                <td>{k}</td>
                {["pending", "confirmed", "corrected", "doubt"].map((a) => (
                  <td key={a}>{v[a] || 0}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Tiempo estimado · segundos</h3>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th>Unidad</th>
              <th>n</th>
              <th>P25</th>
              <th>Mediana</th>
              <th>P75</th>
              <th>P90</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries({
              "Activo por documento": stats.active_seconds,
              "Transcurrido por documento": stats.elapsed_seconds,
              "Activo por mención · razón por revisión":
                stats.seconds_per_mention,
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
        {stats.reviewed_mentions} menciones revisadas · {stats.net.added || 0}{" "}
        altas y {stats.net.removed || 0} rechazos netos ·{" "}
        {stats.actions.undo || 0} operaciones deshechas
      </p>
      <details>
        <summary>Recuentos brutos, acciones y cambios por campo</summary>
        <pre>{JSON.stringify(stats, null, 2)}</pre>
      </details>
    </article>
  );
}
function App() {
  const [me, set] = state<any>();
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
        <small>Solo datos sintéticos</small>
        <a href="/DT4H-Guide.pdf" target="_blank" rel="noopener">
          Guía PDF · EN
        </a>
        {me && (
          <>
            <button
              onClick={() => {
                open("");
                show(null);
                reload();
              }}
            >
              Proyectos
            </button>
            <button
              onClick={async () => {
                await api("logout");
                set(null);
                open("");
                show(null);
              }}
            >
              Salir · {me.name}
            </button>
          </>
        )}
      </header>
      {!me ? (
        <main className="signin">
          <section className="welcome">
            <div className="eyebrow">DT4H &nbsp; / &nbsp; Entorno local</div>
            <h1>
              Revisión de
              <br />
              anotaciones clínicas
            </h1>
            <p>Lea la nota, compruebe cada mención y guarde sus decisiones.</p>
            <div className="paper">
              <div className="eyebrow">NOTA SINTÉTICA &nbsp; / &nbsp; 01</div>
              <div className="excerpt">
                Sin <mark>fiebre</mark> ni <mark>tos</mark>. Dolor leve.
              </div>
              <div className="exampletags">
                <span>Síntoma</span>
                <span>Negación · Sí</span>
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
            <h2>Iniciar sesión</h2>
            <p>Acceda con su cuenta local.</p>
            <label>
              Usuario
              <input
                autoComplete="username"
                value={auth.name}
                onChange={(e) => change({ ...auth, name: e.target.value })}
              />
            </label>
            <label>
              Contraseña
              <input
                type="password"
                autoComplete="current-password"
                value={auth.password}
                onChange={(e) => change({ ...auth, password: e.target.value })}
              />
            </label>
            <button className="primary">Entrar</button>
            <div className="signup">
              ¿Primera vez? Escriba su usuario y una contraseña de 8 caracteres
              o más y pulse <b>Registrarse</b>.
            </div>
            <button
              type="button"
              onClick={async () => {
                await api("register", auth);
                change({ name: "", password: "" });
                alert("Solicitud pendiente");
              }}
            >
              Registrarse
            </button>
          </form>
        </main>
      ) : pid ? (
        <Workspace {...{ pid, me }} />
      ) : report ? (
        <Report report={report.data} projectId={report.pid} />
      ) : (
        <main className="home">
          <div>
            <section className="card projects">
              <div className="eyebrow">
                {me.admin ? "Administración" : "Revisión clínica"} · {me.name}
              </div>
              <h2>
                Proyectos <span className="count">{me.projects.length}</span>
              </h2>
              {!me.projects.length && (
                <p>
                  No hay proyectos asignados.{" "}
                  {me.admin
                    ? "Cree uno con el ejemplo incluido."
                    : "Solicite acceso al administrador."}
                </p>
              )}
              {me.projects.map((p) => (
                <article key={p.id}>
                  <button className="primary" onClick={() => open(p.id)}>
                    {p.name} →
                  </button>{" "}
                  <span className="badge">
                    {p.mode === "blind" ? "Ciego" : "Asistido"}
                  </span>
                  {me.admin && (
                    <>
                      <button
                        onClick={async () =>
                          show({
                            pid: p.id,
                            data: await api("report", { pid: p.id }),
                          })
                        }
                      >
                        Panel
                      </button>
                      <details>
                        <summary>Exportar anotaciones</summary>
                        <div className="sensitive">
                          <b>Uso interno · contiene texto</b>
                          <p>
                            Adjudique todas las notas para descargar el proyecto
                            final. Conserve estos archivos dentro del entorno
                            autorizado.
                          </p>
                          {["final", "brat"].map((op) => (
                            <button
                              key={op}
                              onClick={async () => {
                                if (
                                  confirm(
                                    "Contiene texto y anotaciones. Solo para uso interno. Se exporta la referencia final sin historial." +
                                      (op === "brat"
                                        ? " BRAT omite puntuaciones, señales y datos de origen. Consulte schema.json para los nombres originales."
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
                            Otras capas y exportaciones parciales
                          </summary>
                          <button
                            onClick={async () =>
                              download(
                                await api("export", { pid: p.id }),
                                "anotaciones",
                              )
                            }
                          >
                            Exportar texto y capas
                          </button>
                          {["original", "gold"].map((layer) => (
                            <button
                              key={layer}
                              onClick={async () => {
                                if (
                                  confirm(
                                    "Se exporta solo esta capa con el texto. La referencia incluye únicamente documentos adjudicados. El historial y las demás capas quedan fuera.",
                                  )
                                )
                                  download(
                                    await api("corpus", { pid: p.id, layer }),
                                    layer,
                                  );
                              }}
                            >
                              Parquet ·{" "}
                              {layer === "gold" ? "referencia" : "original"}
                            </button>
                          ))}
                        </details>
                      </details>
                      <details>
                        <summary>Asignaciones y auditoría</summary>
                        {!me.users.some((a) => a.status === "active") && (
                          <p>Apruebe una cuenta antes de asignarla.</p>
                        )}
                        {me.users
                          .filter((a) => a.status === "active")
                          .map((a) => (
                            <label key={a.id}>
                              <input
                                type="checkbox"
                                checked={p.users.includes(a.id)}
                                onChange={async (e) => {
                                  await api("assign", {
                                    pid: p.id,
                                    user: a.id,
                                    allow: e.target.checked,
                                  });
                                  reload();
                                }}
                              />
                              {a.name}
                            </label>
                          ))}
                        <button
                          onClick={async () =>
                            download(
                              await api("audit", { pid: p.id }),
                              "auditoria-local",
                            )
                          }
                        >
                          Historial privado con menciones
                        </button>
                      </details>
                    </>
                  )}
                </article>
              ))}
            </section>
            {me.admin && (
              <section className="card">
                <h2>Cuentas</h2>
                {!me.users.length && (
                  <p>Las solicitudes de registro aparecerán aquí.</p>
                )}
                {me.users.map((a) => (
                  <p key={a.id}>
                    <b>{a.name}</b>{" "}
                    <span className="badge">
                      {
                        {
                          active: "Activa",
                          pending: "Pendiente",
                          denied: "Denegada",
                          inactive: "Inactiva",
                        }[a.status]
                      }
                    </span>{" "}
                    {Object.entries({
                      active: "Aprobar",
                      denied: "Denegar",
                      inactive: "Desactivar",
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
            <form
              className="card"
              onSubmit={async (e) => {
                e.preventDefault();
                let f = e.currentTarget;
                await api("password", Object.fromEntries(new FormData(f)));
                f.reset();
                alert("Actualizada");
              }}
            >
              <h3>Cambiar contraseña</h3>
              <small>Use al menos 8 caracteres para la nueva contraseña.</small>
              <input
                type="password"
                name="current"
                autoComplete="current-password"
                aria-label="Actual"
                required
                placeholder="Actual"
              />
              <input
                type="password"
                name="password"
                aria-label="Nueva"
                autoComplete="new-password"
                required
                minLength={8}
                placeholder="Nueva"
              />
              <button>Actualizar</button>
            </form>
          </div>
          {me.admin && <Wizard reload={reload} />}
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
    return (v == null ? "" : String(v) + " · ") + "sin puntuación comparable";
  return (
    v +
    " · " +
    ["baja", "media", "alta", "muy alta"][cuts.filter((x) => +v >= x).length]
  );
}
function context(t: string, m: Item) {
  let a = units(t, m.start),
    b = units(t, m.end);
  const parts = Array.from(
    new Intl.Segmenter("es", { granularity: "sentence" }).segment(t),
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
    [type, choose] = state(""),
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
    refresh();
    return () => {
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
  if (!q) return <p>Cargando…</p>;
  const c = q.config,
    blind = c.mode === "blind",
    items: Item[] = w?.items || [],
    m = items[index],
    applicable = (a, k) =>
      k === "mention" || !c.applies?.[k] || c.applies[k].includes(a?.label),
    fields = ["mention", ...Object.keys(c.attrs)].filter((k) =>
      applicable(m, k),
    );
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
      set({ ...w, ...r });
      if (!applicable(r.items[index], field) || action === "add")
        focus("mention");
      pick(null);
      note("");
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
        <button onClick={() => toggle(!visible)}>☰ Cola</button>
        {w && (
          <button aria-expanded={inspector} onClick={() => expand(!inspector)}>
            Inspector
          </button>
        )}
        <b>{c.name}</b> · {blind ? "Ciego" : "Asistido"}{" "}
        {w && (
          <>
            <span role="status">
              {w.done
                ? "✓ Cerrado"
                : live
                  ? "● Midiendo actividad"
                  : "Ⅱ En pausa"}
            </span>
            {live && (
              <small>
                Tramo activo · {Math.floor(seconds / 60)} min {seconds % 60} s
              </small>
            )}
            {!w.done && !live && (
              <button onClick={() => load(w.doc, w.judge)}>Reanudar</button>
            )}
            <span>
              {w.judge ? "Adjudicación" : "Revisión"} · {pending} pendientes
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
            <div className="eyebrow">Mi progreso</div>
            <h3>Documentos</h3>
            <progress
              max={q.docs.length}
              value={finished}
              aria-label="Progreso"
            />
            <small>
              {finished} de {q.docs.length} enviados
            </small>
            {q.docs.map((d, i) => (
              <div key={d.id}>
                <button
                  className={d.id === w?.doc ? "primary" : ""}
                  onClick={() => load(d.id)}
                >
                  Nota {i + 1} <span>{d.status}</span>
                </button>
                {d.ready && (
                  <button onClick={() => load(d.id, true)}>
                    {d.frozen ? "Ver referencia" : "Adjudicar"}
                  </button>
                )}
              </div>
            ))}
          </aside>
        )}
        {!w ? (
          <section className="card">
            <div className="eyebrow">Revisión clínica</div>
            <h2>Seleccione una nota</h2>
            <p>
              Las decisiones se guardan automáticamente. El reloj comienza al
              abrir una nota.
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
                Continuar revisión →
              </button>
            )}
          </section>
        ) : (
          <>
            <section className="reader">
              <div className="readerTitle">
                <h2>Nota {q.docs.findIndex((d) => d.id === w.doc) + 1}</h2>
                <span className="badge">{items.length} menciones</span>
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
                    Siguiente pendiente →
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
                  Documento completo
                </button>
                <button disabled={!live} onClick={() => edit("undo")}>
                  Deshacer
                </button>
              </div>
              {m && (
                <>
                  <div className="eyebrow">Contexto de la mención</div>
                  {context(w.text, m)}
                </>
              )}
              <div className="eyebrow">Texto original</div>
              <div
                className="note"
                tabIndex={0}
                aria-label="Visor de texto"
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
                <small>Seleccione texto para añadir o ajustar.</small>
                <select
                  aria-label="Etiqueta nueva"
                  value={type || c.labels[0]}
                  onChange={(e) => choose(e.target.value)}
                >
                  {c.labels.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
                <button
                  disabled={!sel || !live}
                  onClick={() =>
                    edit("add", "mention", {
                      ...sel,
                      label: type || c.labels[0],
                    })
                  }
                >
                  Añadir
                </button>
                <button
                  disabled={!sel || !m || !live}
                  onClick={() =>
                    edit("change", "mention", { ...sel, label: m.label })
                  }
                >
                  Ajustar límites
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
                <summary>Atajos del visor</summary>↑ ↓ menciones · ← → campos ·
                Ctrl+A confirma · Ctrl+D rechaza. Alternativas en orden{" "}
                <input
                  aria-label="Atajos"
                  maxLength={2}
                  value={keys}
                  onChange={(e) => bind(e.target.value.toLowerCase())}
                />
              </details>
              {w.others.map((list, i) => (
                <details key={i}>
                  <summary>
                    Revisión {i + 1} · {list.length}
                  </summary>
                  {list.map((a) => (
                    <p key={a.id}>
                      {a.label} [{a.start}, {a.end}) {a.text} ·{" "}
                      {JSON.stringify(a.attrs)} · {JSON.stringify(a.state)}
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
                aria-label="Ancho inspector"
                type="range"
                min="305"
                max="550"
                value={width}
                onChange={(e) => size(+e.target.value)}
              />
              <h3>
                {m
                  ? m.text + " · [" + m.start + ", " + m.end + ")"
                  : "Sin entidades"}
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
                        <select
                          aria-label="Etiqueta"
                          value={m.label}
                          onChange={(e) =>
                            edit("change", k, {
                              label: e.target.value,
                              text: m.text,
                              start: m.start,
                              end: m.end,
                            })
                          }
                        >
                          {c.labels.map((l) => (
                            <option key={l}>{l}</option>
                          ))}
                        </select>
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
                              Pendiente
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
                          ✓ Confirmar
                        </button>
                        <button onClick={() => edit("reject", k)}>
                          × Rechazar
                        </button>
                        {!w.judge && (
                          <button onClick={() => edit("doubt", k)}>
                            ¿Adjudicar?
                          </button>
                        )}
                      </div>
                    </section>
                  ))}
                {!blind && (
                  <small>Puntuación bruta del modelo · sin calibrar</small>
                )}
                <input
                  placeholder="Motivo opcional"
                  value={reason}
                  onChange={(e) => note(e.target.value)}
                />
                <button
                  className="primary"
                  disabled={!!pending}
                  onClick={() => {
                    if (confirm("¿Cerrar y congelar esta versión?"))
                      edit("submit");
                  }}
                >
                  {w.judge
                    ? "Fijar referencia"
                    : items.length
                      ? "Enviar revisión"
                      : "Revisado sin entidades"}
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
