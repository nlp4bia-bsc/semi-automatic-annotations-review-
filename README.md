# DT4H Review Tool

[English quick start (four-page PDF)](docs/DT4H-Guide.pdf) · Open this document separately. It is not served by the web app.

English is the default interface language. Select **Castellano** in the top bar to switch to Spanish. The browser remembers this preference. Changing languages does not translate existing notes, labels or comments.

To comment on a mention, negation, uncertainty or a custom field, expand **Add comment** under that field and press **Save comment** before navigating away. You can edit or delete the comment while the review is open. Comments do not confirm a field. Only your account can view your comments in the app. They are kept in the private review and audit history and excluded from publication statistics, BRAT and final Parquet.

La interfaz se abre en inglés. Elija **Castellano** en la barra superior para seguir las instrucciones en español. Use **Añadir comentario** y **Guardar comentario** en cada campo. La aplicación conserva el idioma en el navegador y los comentarios en las revisiones del servidor. El texto de los comentarios solo figura en las revisiones, las exportaciones privadas de capas y la auditoría. La guía se abre por separado desde el repositorio o el paquete local.

Demo local para **datos exclusivamente sintéticos**. Funciona sin GPU, pesos, inferencia ni red tras instalar. No se autoriza el uso con datos reales. Flask sirve el frontend React + TypeScript compilado por Vite. SQLite guarda cuentas, asignaciones, sesiones, informes e historial. No hay CDN, telemetría remota ni envío de anotaciones.

## Inicio

Desde el directorio reviewer_interface de este equipo, con dependencias y dist ya preparados, ejecutar

```bash
cd ../dt4h-review-tool
.py/bin/python app.py --demo
```

Abrir http://127.0.0.1:5050 y entrar con **admin / admin**. Cambiar la clave en Proyectos. Detener con Ctrl+C. Se puede seleccionar otra base sintética con REVIEW_DB o cambiar el puerto con REVIEW_PORT. La base predeterminada es demo.sqlite en el directorio de ejecución.

Para instalar desde cero en la raíz de la herramienta, usar Git con acceso a ner_lab, Python 3.12 con venv, Node 22 y npm. Solo la instalación requiere red.

```bash
/usr/bin/python3.12 -m venv .py
.py/bin/python -m pip install -r requirements.txt
.py/bin/python -m pip check
npm ci
npm run build
.py/bin/python app.py --demo
```

Para las pruebas, desde esa misma raíz

```bash
npx playwright install chromium
.py/bin/python -m pytest -q
npm test
```

La última orden crea una base efímera y levanta el servicio en 127.0.0.1, puerto 5087, configurable con TEST_PORT. Chromium comprueba que las peticiones de la página son locales. No usar una instancia existente en ese puerto. La prueba usa un evento de visibilidad simulado, inactividad real de 5 s, selección con Range, teclado real de Playwright, recarga y comprobaciones de desbordamiento en 375, 768, 1440 y 1920 px al 200 %. No se ha certificado accesibilidad con lectores de pantalla, otros motores ni dispositivos físicos.

## Recorrido corto

**Proyectos** muestra el formulario al administrador sin proyectos. Cuando hay proyectos, muestra también el progreso de cada uno. Al abrir se retoma el primer borrador en orden de documento o la primera nota sin enviar. **Mi cuenta** contiene la contraseña y, para el administrador, la aprobación de usuarios.

El formulario solo pide nombre y archivos. Las menciones se importan como predicciones con versión de modelo desconocida. Las etiquetas se detectan en orden de aparición. Si no existen, escribir la primera al seleccionar texto. Elegir **+ Otra…** para crear una etiqueta al añadir una mención o al cambiar su tipo. Los nombres se comparten con quienes tienen acceso al proyecto y permanecen aunque se deshaga la mención. Usar categorías genéricas sin información sensible. Máximo de 128 etiquetas de hasta 96 caracteres. Los mapeos explícitos, versiones, atributos personalizados y roles de borrador y referencia se conservan en la API de importación avanzada, fuera del formulario.

1. En **Proyectos**, escribir un nombre. Seleccionar juntos fixtures/nota.txt, fixtures/vacia.txt y fixtures/modelo.tsv. Pulsar Vista previa. Deben aparecer dos documentos, tres menciones y una nota sin filas. Confirmar. Cambiar el lote requiere otra vista previa.
2. Abrir la primera nota por la cola. Pulsar una mención o su botón. En superposiciones, pulsar repetidamente para alternar. Seleccionar texto antes de Añadir o Ajustar límites. El inspector permite cambiar la etiqueta, confirmar cada campo, rechazar, corregir o señalar una duda. La incertidumbre de la nota tiene su propio campo. Rechazar un atributo lo deja pendiente. ND significa no determinable.
3. Para reproducir el ejemplo de 0,6667, conservar fiebre y tos, corregir la negación de tos a Sí, rechazar Control y añadir Dolor como Síntoma con ambos atributos en No. Resolver los demás campos. Enviar, pulsar **Revisar mi envío** y fijar referencia. En la otra nota se puede enviar y adjudicar la revisión vacía. Proyectos → Panel. La tabla fixtures/referencia.tsv es el resultado esperado para el test. No se debe mezclar con modelo.tsv en el mismo lote.
4. El recorrido automatizado cambia además tos a «ni tos», deshace y repite un rechazo, recarga y verifica el resultado diferente de 1 TP, 2 FP y 2 FN. El panel calcula las métricas de modelo solo con predicciones y documentos adjudicados.
5. Para anotar desde cero, cargar solo TXT o un corpus sin anotaciones. El administrador que importa el proyecto anota en privado. Puede completar y fijar la referencia sin otra cuenta.
6. Opcionalmente, en **Compartir proyecto / Share project**, escribir el nombre exacto de una cuenta aprobada y pulsar **Compartir / Share**. Cada cuenta recibe los originales y mantiene su propia revisión, comentarios, tiempos y progreso. La cuenta invitada termina al enviar. **Revocar acceso** bloquea nuevas peticiones y conserva su trabajo por si se vuelve a compartir. El panel, las estadísticas y las exportaciones del creador solo incluyen su trabajo. En proyectos antiguos se conservan los accesos existentes y las predicciones ocultas siguen ocultas. Si una referencia anterior pudo incorporar otra revisión, se conserva internamente y el creador debe volver a fijarla desde su propio envío.

El visor propio permite validar los índices del DOM, filtrar capas en el servidor y mantener los controles adaptables sin integrar un segundo servidor BRAT. Enfocar el texto para usar ↑/↓ entre menciones y ←/→ entre campos. Ctrl+A confirma, Ctrl+D rechaza. Si el navegador los reserva, usar V/X o personalizar ambas letras en Atajos del visor. No se interceptan mientras se escribe, en controles nativos ni con selección activa. El zoom propio se guarda por cuenta. El contexto usa segmentación de frases del navegador y encabezados terminados en dos puntos. La señal se incluye cuando se identifica una sola vez. La nota completa sigue accesible. Cola e inspector son plegables.

## Contrato y procedencia

El checkout existente de dt4h-annotation-api estaba en dev con cambios locales. Se verificó el remoto https://github.com/nlp4bia-bsc/dt4h-annotation-api.git y se usó un clon limpio separado en .deps/dt, rama feat/negation, con `git pull --ff-only origin feat/negation`. SHA resultante **8bf9a6f156567e936835b9dcac36d2fd672e734b**. Se cotejaron run_nerl.py, app/src/format/dt4h.py y data_structures.py. No se necesita ese clon en ejecución.

El evaluador base proviene de https://github.com/nlp4bia-bsc/ner_lab.git en **99dfbd576e194be1d2a6ee91791a87d122c88196**, con **nervaluate 1.2.1**. Se revisaron src/lab/core/scoring.py, src/lab/ner/analysis/events.py, pairing.py, verification/verify_evaluation.py y verify_analysis.py. Se carga el código instalado de events.py y pairing.py mediante runpy para omitir el inicializador que importa torch. No se instala el extra de entrenamiento. Las pruebas locales comparan las cuatro modalidades y los desgloses con el scorer original. No se ejecutan las suites completas de entrenamiento del repositorio de origen.

- TXT UTF-8 sin normalización, incluidos CRLF y caracteres no BMP. Offsets en puntos de código, base 0, intervalo [inicio, fin). Se convierte UTF-16 al leer la selección y al pintar. Python valida el fragmento exacto. Solo tramos continuos. Se mantienen anidamientos y etiquetas distintas. El identificador exacto tiene prioridad sobre el nombre sin extensión inequívoco. Se crean identificadores opacos para almacenar los documentos.
- TSV ner_lab con filename, label, start_span, end_span, text y score opcional. TSV DT4H con filename, label, start, end, span, ner_score y campos opcionales de negación, incertidumbre y enlace. El fragmento no sustituye al TXT. Los duplicados por código se agrupan por documento, límites y etiqueta. Un conflicto de atributos bloquea el lote. Se conservan las filas originales de mención, excluyendo identificadores de origen y campos sensibles reconocidos. Trabajar siempre con entradas sintéticas, sin metadatos personales.
- JSON CDM v2, objeto o lista. Se usan nlp_output.record_metadata.text, annotations, start_offset, end_offset, concept_class y concept_mention_string. Configurar etiquetas con los valores exactos. El texto sin anotaciones es válido. processing_success falso bloquea la importación. Para texto externo, asociar explícitamente por fichero y posición desde 1 con `{"a.json:1":"a.txt"}`. Nunca se abren rutas del JSON. Se leen negation y uncertainty con sus campos *_confidence y qualifier_*. concept_confidence se reserva para NEL. Null indica no evaluado.
- Parquet mediante PyArrow. Corpus doc_id, text, entities_json con lista JSON de objetos start, end y label, y n_entities comprobado si existe. Para dos columnas sin entidades, declarar por ejemplo `["id","nota"]`. Una tabla de spans canónica requiere TXT o corpus asociado. Los errores muestran las columnas o la fila afectada.
- Definiciones de atributos adicionales en JSON, por ejemplo `{"curso":["agudo","crónico"],"familiar":["yes","no"]}`. Mapa original → interno como `{"estado":"curso","flag":"familiar","conf":"familiar_score","pista":"familiar_cue"}`. Aplicabilidad opcional como `{"curso":["Diagnóstico"]}`. Los campos no aplicables quedan fuera del inspector. Las puntuaciones solo se comparan en [0,1] con cortes configurables [0.50,0.75,0.90]. No determinan decisiones. Solo negación e incertidumbre tienen definición de evaluación.
- Exportación administrativa local en JSON para texto, capas, revisiones y estados. La auditoría privada contiene operaciones antes/después, motivos, versiones, sesiones y ejecuciones. Ambos ficheros son sensibles y se destinan a inspección, sin restauración integral. Parquet original o referencia contiene una capa compatible con corpus ner_lab. La referencia incluye solo documentos congelados. Las entidades llevan atributos, scores, señales, review_state y source_rows para recuperar valores de origen. Reimportar con el mismo esquema como borrador para recuperar estados de campo. Se generan IDs nuevos, sin transferir autoría, cierre o condición de oro adjudicado. No se reconstruyen ficheros CDM o TSV idénticos. El informe del panel solo descarga agregados.

## Métricas y tiempo

Se conserva el orden del lote y de las filas por documento, con altas al final y ediciones en su posición. Se aplica evaluate_spans con solapamiento canónico del 40 % a filename, label, start_span, end_span, text. flatten produce los cuatro escenarios. Strict usa correct como TP, actual menos TP como FP y possible menos TP como FN. El global se calcula sobre recuentos. Se incluye todo documento adjudicado, también el vacío. El diagnóstico usa score_entity_characters y pair_errors con Dice 0,60 por etiqueta tras obtener los pares globales. UNCREDITED_EXACT, fragmentaciones, fusiones y errores de límites no cambian strict.

Para cada atributo positivo yes se usan exclusivamente los pares acreditados por strict_matches. El condicionado excluye los no emparejados. Extremo a extremo añade FN por oro positivo omitido y FP por predicción positiva sin par. Una referencia no determinable excluye su predicción emparejada. Una abstención frente a oro positivo suma FN. safe_f1 calcula los resultados. El soporte es TP + FN. Cobertura es la fracción de predicciones evaluadas entre evaluadas y abstenciones tras exclusiones. Se informa también de oros elegibles y casos fuera de pares. El panel individual no mide acuerdo entre personas. Revisar el propio envío no es una segunda evaluación independiente.

Acciones y cambios netos se calculan por separado. Se compara cada revisión actual con su inicio por ID, contando límites como un campo. Deshacer restaura una versión y añade una operación inversa. La actividad se desglosa por tipo, campo y banda. El tiempo activo se estima con pulsos cada 2 s mientras la página está visible y activa. Al ocultar o superar la inactividad configurada (60 s por defecto) se pausa y se requiere reanudar. Solo una sesión por usuario mide a la vez. El contador visible corresponde al tramo actual. El servidor recorta el último intervalo al límite de inactividad. Intervalos sin pulso superiores a 10 s se descartan y se registra interrupción al volver a acceder. Puede perderse el último intervalo al salir. El transcurrido va de primera apertura a último pulso o envío, incluidas pausas intermedias. Percentiles por revisión enviada, sin adjudicación. La razón por mención divide cada tiempo activo por menciones finales más originales retiradas, omitiendo denominadores cero. No mide duración individual de cada span ni demuestra ahorro de tiempo.

## Límites

El arranque sin --demo falla. No hay modalidad compartida. Las contraseñas usan hash scrypt de Werkzeug. Las sesiones revocables expiran en 8 h y usan cookie HttpOnly y SameSite Strict. Se exige cabecera propia y se valida origen sin habilitar CORS. Hay límite local de ocho fallos por minuto. El control de versiones rechaza escrituras obsoletas. Los permisos se verifican en el servidor. Solo el creador accede a sus exportaciones e historial. El aislamiento entre cuentas se aplica en la aplicación. Quien administra directamente el archivo SQLite puede leer todas las capas.

La demo usa almacenamiento por documento en SQLite y limita cada carga a 32 MiB. Está pensada para uso local. No cifra la base ni los ficheros descargados. Un uso hospitalario exigiría otra configuración, retirada de la credencial de arranque, HTTPS, revisión de seguridad, protección de datos y validación operativa. Quedan fuera estratificación, normalización a códigos y jerarquías clínicas de incertidumbre.

## Almacenamiento y seguridad de la segunda versión

Se mantienen los comandos de inicio. Antes de abrir una base de la versión anterior, detener la aplicación y conservar una copia privada. Al arrancar, storage.py migra en una transacción los proyectos antiguos a la versión 2. Conserva IDs, estados, auditoría, ejecuciones y tiempo acumulado. Cierra como interrumpidos los tramos activos migrados. El formato nuevo no se puede abrir con el programa anterior. Para volver atrás, utilizar la copia previa con el código anterior. La migración no compacta las páginas libres de bases existentes.

- Cada documento tiene un bloque original inmutable y otro de trabajo comprimidos en UTF-8 con zlib nivel 1. SQLite indexa el proyecto, el orden, la revisión por cuenta y los tramos de tiempo. El listado y la cola no descomprimen las notas. Una edición escribe el trabajo de la nota seleccionada. El historial nuevo conserva solo la mención afectada y su posición para deshacer. Los pulsos actualizan únicamente el reloj. Un índice único impide dos tramos activos para una misma cuenta.
- La vista previa prepara el lote comprimido en memoria. Una sola vista previa válida queda disponible por proceso durante un máximo de 10 minutos para confirmar. La sustituye la siguiente vista válida, se consume al confirmar y se elimina al salir de la cuenta administrativa. La caducidad se comprueba al confirmar. El navegador no reenvía los archivos. Si se cambia de lote o se reinicia Flask hay que repetir la vista previa.
- Cargas de hasta 32 MiB, máximo 1.024 partes por formulario, 50.000 documentos, 500.000 puntos de código por texto y 150.000 menciones por lote. Hay límites adicionales de columnas, celdas y tamaño descomprimido declarado en Parquet. Usar ficheros sintéticos de confianza. Estos controles no garantizan una cota estricta de RAM para ficheros malformados. Las exportaciones completas y el cálculo de las métricas de entidades aún necesitan memoria proporcional al contenido exportado o evaluado.
- SQL literal con valores enlazados, esquema SQLite no confiable, modo defensivo y bloqueo de bases adjuntas. La prueba estática verifica las llamadas SQL actuales. Se rechazan orígenes ajenos y conexiones fuera de loopback, se restringen los permisos del fichero a 0600 y se devuelven errores genéricos de almacenamiento. Hay límites para registro, acceso y comprobación de clave actual. Cambiar admin/admin al primer acceso. No exponer mediante túneles o proxy. La seguridad no está certificada.
- La regresión automatizada cubre también migración repetida, entradas inválidas, permisos, confirmación de un solo uso, integridad de la nota durante pulsos, reloj controlado, intervalos y concordancia. Referencia técnica de [OWASP sobre consultas parametrizadas](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html).

### Medición local reproducible

Ejecutar `.py/bin/python benchmark.py` en la raíz. Genera 1.000 notas CDM sintéticas deliberadamente repetitivas con una mención cada una. Usa una base temporal nueva y el cliente de prueba Flask. Las cifras siguientes son medianas de tres ejecuciones alternas por versión en el mismo equipo. Dentro de cada ejecución, las operaciones repetidas usan la mediana de nueve solicitudes. La vista previa y la confirmación se realizan una vez. Se mide latencia local de solicitudes y el tamaño final del fichero SQLite. No representa un estudio de consumo de CPU, picos de memoria, red o concurrencia hospitalaria.

| Operación | Versión inicial | Versión 2 |
|---|---:|---:|
| Vista previa | 71,59 ms | 106,04 ms |
| Confirmación | 64,62 ms | 6,05 ms |
| Importación completa | 136,14 ms | 112,09 ms |
| Listado de proyectos | 9,70 ms | 0,65 ms |
| Cola | 11,57 ms | 3,46 ms |
| Abrir nota | 38,20 ms | 3,00 ms |
| Pulso de actividad | 36,74 ms | 2,68 ms |
| Guardar decisión | 37,70 ms | 2,99 ms |
| Base tras la prueba | 5.775.360 bytes | 581.632 bytes |

La compresión adelanta trabajo a la vista previa. El ahorro de espacio depende del contenido y tenderá a ser menor en textos menos repetitivos.

## Diccionario para análisis de un estudio

Abrir **Proyectos → Panel → Esfuerzo de anotación**. Todos los datos se registran durante el trabajo. El panel calcula los agregados al solicitarlo, sin ejecutar el scorer en cada clic. Descargar agregados guarda JSON. Cada cálculo registra versión y resultados localmente. El bloque study versión 1 separa submitted, draft, adjudicated y adjudication_draft. Para un análisis principal de esfuerzo usar submitted. Los totales globales históricos siguen incluyendo borradores. El objetivo es analizar conjuntamente carga de trabajo, tiempo, calidad y posible sesgo de preanotación, siguiendo las dimensiones estudiadas por [Lingren et al.](https://pubmed.ncbi.nlm.nih.gov/24001514/).

| Variable | Unidad y denominador |
|---|---|
| coverage | Documentos sin abrir, iniciados sin envío, con un envío o con varios. Palabras y caracteres del corpus se cuentan una vez por nota. |
| reviews, documents, reviewers, words | Revisiones, documentos únicos y participantes distintos en el grupo. El volumen de trabajo incluye de nuevo las palabras de una nota por cada revisión. Palabra significa secuencia separada por espacios en blanco. |
| totals, labels | Iniciales, finales, altas, retiradas, modificadas, sin cambio y campos modificados. Los cambios se atribuyen a la etiqueta inicial. Altas y recuentos finales se atribuyen a la etiqueta final. Iniciales equivale a retiradas más modificadas más intactas. |
| field_changes, bounds, label, transitions | Un cambio por cada atributo cuyo valor final difiere, uno por cambio de etiqueta y uno por ajuste de uno o ambos límites. Una mención con tres campos distintos suma una modificación y tres cambios. La tabla de transiciones muestra origen y destino. La distancia de límites suma los desplazamientos absolutos de ambos extremos en puntos de código. |
| actions y edits/ | Historial de acciones y cambios efectivos antes de deshacer, incluidos cambios sobre altas posteriores. Confirmar dos veces no genera dos cambios de valor. Un rechazo de atributo puede vaciar un valor. Las modificaciones netas comparan extremos y excluyen las altas y retiradas. |
| fields | Etiqueta inicial, atributo y banda de confianza original. El denominador son menciones conservadas con campo aplicable en ambos extremos. Se separan valores inicialmente ausentes, completados, ND y dudas. Las altas desde cero se miden como altas y sus ediciones históricas quedan registradas. |
| changed_or_removed_rate | Modificadas más retiradas, dividido por menciones iniciales. Sin iniciales se informa null. En adjudicación la línea base es la revisión copiada al abrir el borrador. En migraciones antiguas se aproxima mediante la primera revisión enviada disponible. |
| active, elapsed, active_until_first_action | Segundos por revisión. Se informa n, suma, media, desviación estándar muestral, percentiles 25, 50, 75 y 90. El tiempo hasta la primera operación descuenta pausas. Los borradores abiertos muestran el último pulso disponible. Se cuentan tramos, reanudaciones y sesiones activas. No se graban pulsaciones, coordenadas ni contenido en los pulsos. |
| seconds_per_100_words, seconds_per_mention | Razones por revisión con denominador positivo. El denominador de menciones es la unión de IDs iniciales y finales. No se atribuye a un campo concreto el tiempo de lectura de la nota. |
| mean_active_ci95, changed_or_removed_ci95 | Intervalos percentiles exploratorios del 95 % con 1.000 remuestreos de documentos, semilla 42. Las revisiones de la misma nota se remuestrean juntas. Cada réplica calcula la razón de sumas. Se necesita un mínimo de dos notas y 950 réplicas válidas. No se corrige la dependencia entre notas de un mismo revisor. |

Para publicar, fijar por adelantado el desenlace principal, criterios de inclusión y unidades de análisis. Identificar la revisión asistida como tal. Una comparación causal de tiempos requiere tareas comparables, control del orden, longitud, dificultad y experiencia. Las bandas de puntuación son descriptivas. Los agregados de grupos pequeños pueden facilitar reidentificación. No hay anonimización formal ni autorización para datos reales.

## Paquete local y guía en inglés

Para la demo en Ubuntu 24.04 x86-64, descomprimir release/DT4H-Offline.zip en una carpeta privada y ejecutar `bash start.sh` dentro de DT4H. Dejar unos 2 GB libres. Requiere el Python 3.12 del sistema con venv. El paquete contiene el frontend compilado, dependencias locales con sumas de comprobación y DT4H-Guide.pdf. No contiene bases de datos ni cuentas existentes. El primer arranque prepara .local-env sin acceder a Internet. Los arranques posteriores reutilizan ese entorno. La guía se distribuye como documento independiente, fuera del directorio web. No se sirve desde la aplicación.

El asistente incluye «Usar ejemplo» para el flujo de predicción asistida. En Proyectos → Exportar anotaciones, el administrador puede recuperar el proyecto terminado cuando todas las notas, incluso las vacías, tienen referencia congelada. El Parquet final contiene el corpus ner_lab y conserva información original de las menciones. El ZIP BRAT contiene TXT UTF-8 sin normalizar, ANN con spans T y atributos A, annotation.conf y schema.json. Emplea nombres secuenciales, adapta etiquetas a identificadores ASCII y sustituye los tabuladores y saltos de línea por espacios solo en el texto de referencia de las líneas T. No incluye scores, señales, filas de procedencia ni el historial. No se ha comprobado con un servidor BRAT externo. Las opciones de capas sueltas y exportación parcial se mantienen en el submenú. Todos estos ficheros, incluido el historial, son para uso interno.

En Panel → Estadísticas para publicación se recalculan los agregados en el servidor a partir de una copia con etiquetas L01, L02 y atributos personalizados Fxx. La clave local queda fuera del JSON, al igual que los nombres de proyecto, modelo y esquema, identificadores, menciones, texto, motivos y eventos individuales. Se mantienen los nombres estándar negation y uncertainty. Los recuentos exactos y los tiempos agregados pueden identificar grupos pequeños. Este fichero tampoco se envía al exterior. Debe someterse a revisión institucional antes de cualquier difusión. Esta demo no está autorizada para datos reales.

Para regenerar la guía en el entorno de desarrollo, usar `npm run build`, `node docs/walkthrough.mjs` y `node docs/guide.mjs`. Las capturas proceden de una base temporal sintética. El empaquetado con `.py/bin/python docs/package.py` requiere los wheels de Linux x86-64 para Python 3.12 ya preparados en .deps/wheels, incluido pip y la revisión fijada de lab, junto con su SHA256SUMS. Solo se empaquetan los artefactos de ejecución.
