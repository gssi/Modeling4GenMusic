# Music Learner Modeling Studio

A web modeling editor, graphical and low-code, to compose the profile of a music learner, the
teaching intent of an exercise and the quality model, and to derive from them the complete
exercise specification with its provenance trace.

The Ecore metamodels in `metamodels/` are the source of truth: the editor obtains palette, property
forms and connection rules from them, without hard-wiring domain classes.

## Status

| Milestone | Content | Status |
|---|---|---|
| M0 | Project structure, build, containers, CI | done |
| M1 | Metamodel registry, JSON ↔ EMF, XMI persistence, API | done |
| M2 | Generic graphical editor | done |
| M3 | References between models, EMF and EVL validation, fixes | done |
| M4 | ETL derivation, weaving, provenance view | done |
| M5 | Low-code views and rhythm pattern editor | done |
| M6 | Export and generation stub | done |

The notes for each milestone are in [docs/CHANGELOG.md](docs/CHANGELOG.md), the architecture
choices in [docs/adr/](docs/adr/).

## Structure

```
metamodels/   .ecore and .emf metamodels, diagrams in img/
backend/      Spring Boot: EMF models, persistence, validation (rules in src/main/resources/epsilon/)
frontend/     React + Vite: generic editor in src/editor/, domain parts in src/domain/
fixtures/     sample XMI models (Giulia)
workspace/    models created at runtime, with their history (outside git)
experiment/   cases and results of the evaluation with the experts, published as a static site;
              in demo/ the snapshot the static demo of the studio reads
docs/         changelog and ADRs
```

## Running with Docker

Only [Docker](https://docs.docker.com/get-docker/) is needed, with about 16 GB of free space.

```
docker compose up --build
```

The editor answers on http://localhost:8081, the API on http://localhost:8080/api. The models are
saved in `workspace/`.

The same command also starts [Ollama](https://ollama.com) and, on the first start, downloads the
two language models used by the Studio: the one that writes the exercises (4 GB) and the one of the
rule assistant (9 GB). The download goes on in the background and can be followed in the logs of
the `ollama-models` service; meanwhile the editor already works, and in the “Exercise” view the
“Ollama” generator becomes available when the download has finished. The models stay in a Docker
volume: on later starts they are not downloaded again.

Without a GPU the models run on the processor: the first answer waits for the model to be loaded
into memory and each generation takes from tens of seconds to a few minutes. The status line under
“Ollama” says whether the model is already in memory. To go faster:

- **Linux or Windows with an NVIDIA GPU** (the
  [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html)
  is needed):

  ```
  docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build
  ```

- **Mac**: Docker cannot reach the GPU. Install Ollama on the Mac, download the models (see below)
  and start only editor and API, pointed at the Ollama of the machine:

  ```
  STUDIO_OLLAMA_BASE_URL=http://host.docker.internal:11434 docker compose up --build backend frontend
  ```

To use other models set `STUDIO_OLLAMA_MODEL` and `STUDIO_ASSISTANT_MODEL` before the command, or
in a `.env` file next to `docker-compose.yml`.

## Development

JDK 21, Maven and Node 24 are needed.

```
cd backend && mvn spring-boot:run      # API on :8080
cd frontend && npm install && npm run dev   # editor on :5173, with /api forwarded to the backend
```

Checks:

```
cd backend && mvn verify
cd frontend && npm run lint && npm test && npm run build
cd frontend && npx playwright install chromium && npm run e2e
```

The end-to-end test starts backend (port 8090) and frontend (port 5174) by itself on a temporary
workspace, so it does not touch the models in `workspace/`.

## Static demo

The studio can be published as a static site, with no backend and no music model: the models of
the experiment cases are already in it, and what the server would compute is the one recorded on
the real studio.

```
cd frontend
npm run dev:demo      # local preview
npm run build:demo    # static site in frontend/dist-demo/
```

`frontend/dist-demo/` holds a single `index.html` with everything in it: the script, the styles,
the fonts and the recorded data. Copy that file wherever static pages are served, under any path.
It asks nothing to the site it comes from, so it also works in a sandboxed frame with no access to
its own origin, where requests for scripts, fonts and data files would be refused and the storage
of the browser is denied. Only the instrument sounds of the playback are downloaded, from the
Internet. In a frame whose sandbox does not allow downloads the exports do nothing: the browser
blocks them, and the page cannot tell. Nothing here publishes the demo.

What the demo does and does not:

- Every view works on the recorded models: diagram, form, YAML, versions, rules, provenance,
  derivation log. Models can be edited, created, renamed, moved and deleted, but the changes live
  in the page and are lost when it is reloaded.
- **Validation** is the recorded one. A model that was changed, or that refers to a changed one,
  gets a single note saying that it was not validated.
- **Derive an exercise** gives back the derived spec and the trace recorded for the five cases,
  as long as profile, intent, needs catalog and quality model are the recorded ones.
- **Generate exercise** shows the exercise recorded for that derived spec in
  `experiment/cases/<id>/result.json`, with its checks and every attempt. No music model runs.
- Quick fixes, changes to the rules, the rule assistant and the import of XMI files are refused
  with a message. YAML files can be imported.

The data are in `experiment/demo/snapshot.json`, recorded from a backend that runs on a workspace
of its own:

```
cd backend && SERVER_PORT=8091 STUDIO_WORKSPACE_DIR=../experiment/.workspace-demo mvn spring-boot:run
node experiment/demo-snapshot.mjs      # imports experiment/cases/ and writes the snapshot
```

The script derives and generates nothing: it imports the models kept in `experiment/cases/`, the
derived ones included, and takes the exercises from the results of the experiment. Record the
snapshot again after a change to the metamodels, to the rules or to the cases.

## Generation with Ollama

The exercise can be written by [ChatMusician](https://huggingface.co/m-a-p/ChatMusician), a model
trained on ABC notation, run locally by [Ollama](https://ollama.com). With Docker everything is
already in place; in development, or on a Mac to use the GPU, Ollama has to be started by hand:

```
ollama serve
ollama pull hf.co/mradermacher/ChatMusician-GGUF:Q4_K_M    # 4.1 GB
```

In the “Exercise” view choose “Ollama” and press “Generate exercise”; with “Listen” you hear it
played (the instrument samples are downloaded from the Internet the first time you listen). Each
exercise is checked against the specification; if it does not respect it another one is requested,
up to three. The model follows the constraints weakly: expect part of the generations not to be
valid. Details and measurements in
[docs/adr/0002-generation-with-ollama.md](docs/adr/0002-generation-with-ollama.md).

The settings are in `backend/src/main/resources/application.properties` (`studio.ollama.*`,
`studio.generation.*`) and can be overridden with environment variables, for example
`STUDIO_GENERATION_MAX_ATTEMPTS=5`.

Ollama can also run on another machine: the backend only needs `STUDIO_OLLAMA_BASE_URL`. If there
is a proxy in front of it that asks for a token, `STUDIO_OLLAMA_TOKEN` sends it as
`Authorization: Bearer`; the token must not be written in `application.properties`.

## Models on disk

Each model `id` of a workspace is made of three files in `workspace/<workspace>/`:

- `id.xmi`: the model, with stable `xmi:id`s; the references to other models are relative hrefs;
- `id.meta.json`: name, metamodel, version (optimistic lock), role and folder;
- `id.layout.json`: positions of the nodes in the diagram.

### Projects and folders

The “Workspace” panel is a single tree: the projects at the top, inside them the folders (up to
four levels, `Class 3/Giulia`), and the models as leaves, with the type shown by color and label.
The models outside every project are at the bottom. The search field filters by name.

The actions of a row are in its menu, with “⋯” or with a right click: new model, new folder,
import XMI or YAML, rename, move, delete. Models and folders can also be moved by dragging them
onto a folder, or onto the panel to bring them to the top. What is derived from an intent ends up
in the folder of the intent.

A folder is not a directory: on disk the files of the models all stay next to each other and the
identifiers do not change, so moving or renaming does not touch the references of those that cite
a model, nor its history, and does not create a new version. The model carries its own folder in
`id.meta.json`; the list of folders is in `folders.json`, so a folder stays even when empty, until
it is deleted. Deleting a folder that contains models deletes them too, after a confirmation.

API:

- `GET /api/folders`: the paths of all the folders;
- `POST /api/folders` with `{"path": "Class 3/Giulia"}`: creates a folder;
- `PUT /api/folders` with `{"from": "Class 3", "to": "Third"}`: renames or moves, with the content;
- `DELETE /api/folders?path=Third`: deletes; with models inside, `recursive=true` is needed;
- `PUT /api/models/{id}/folder` with `{"folder": "Class 3/Giulia"}` (empty to take it out of every
  folder); `folder` is also accepted by `POST /api/models` and `POST /api/models/import`;
- `PUT /api/models/{id}/name` with `{"name": "..."}`: renames a model.

### Versions

Each save (from the editor, from a quick fix, from a derivation, from an import) leaves a copy in
`workspace/<workspace>/.history/<id>/`: `N.xmi` with the content of version `N` and `N.json` with
date and origin. The “Versions” button of the model bar lists them, compares the chosen one with
the open model and restores it. The restore adds a new version with the old content: the history
is never rewritten.

- The last 50 versions of each model are kept (`studio.history-size`).
- The history is per single model: restoring a profile does not take back the intents that cite
  it. Name, type and diagram layout stay the current ones.
- Deleting a model also deletes its history.
- API: `GET /api/models/{id}/versions`, `GET /api/models/{id}/versions/{n}`,
  `POST /api/models/{id}/versions/{n}/restore`.

## Validation rules

The rules are in `backend/src/main/resources/epsilon/*.evl`; `validations.json` says which models
each script applies to. “Rules”, at the top, shows them: for each script the rules grouped by
class, with severity, condition (`guard`), check (`check`), message and quick fixes, plus the
supporting operations and the complete source. From a problem, “See the rule” leads to the rule
that reported it.

The structure shown is the one returned by the EVL parser of Epsilon, the same that runs the
scripts: a script with syntax errors appears with line, column and reason of each error in place
of the rules.

“Edit” opens the text of a script. While you write, the server checks it in two steps, and it is
saved only if both pass:

1. the syntax, with the EVL parser: each error has line, column and reason;
2. a trial: the rules are run on the models of the workspace they apply to. It is the only way to
   discover a property or an operation that does not exist, which for the parser is correct
   syntax; an error in a rule that no model present triggers can escape.

The edited script is saved in `workspace/.rules/<script>` and replaces the one shipped with the
application, which is not touched; “Restore the originals” removes it. After a save the open
models are validated again.

An EVL script can run code on the server (EOL can call Java classes): whoever can edit the rules
can do so. The editor has no authentication, so it must be used locally or on a trusted network.

API: `GET /api/rules`, `POST /api/rules/{script}/check`, `PUT /api/rules/{script}`,
`DELETE /api/rules/{script}`.

### Assistant for writing the rules

In the editor of each script, “Describe the rule” turns a description in natural language into an
EVL rule (or ETL for `derive.etl`). It is written by a local language model served by Ollama, the
same server as the music generation; nothing leaves the machine.

```sh
ollama serve                    # if it is not already running
ollama pull qwen2.5-coder:14b   # about 9 GB, only once
```

How it works:

1. The model receives the classes of the metamodels that the script sees, the operations and the
   tools it can call and some rules of the script as an example; everything is read from the
   metamodels and from the scripts, not written by hand.
2. The proposed rule is appended to the script and passed to the same two checks as the save
   (syntax, trial on the models). If it does not pass them, the model is asked again with the
   errors, up to three times.
3. The preview shows the rule, the outcome of the checks and, for the validation rules, what it
   would report on the models of the workspace. “Insert into the text” puts it in the editor;
   saving stays manual. The assistant never saves by itself.

The checks guarantee that the rule runs, not that it does what was asked: it must be read. This is
why the preview says what it would report, and it is the quickest way to notice a rule that
reports everything or nothing. In the trials on Giulia's fixtures, 8 validation requests out of 8
and 4 derivation requests out of 4 gave a rule that passes the checks (from 2 to 30 seconds); on
reading them, about one in four did not do exactly what had been asked.

Settings: `studio.assistant.model`, `.timeout`, `.temperature`, `.max-attempts`.
API: `GET /api/assistant`, `POST /api/assistant/rules`.

### Derivation rules

The same tab shows `derive.etl`, the transformation that builds the specification: the rules that
create elements (from which class, which classes they create, when they apply), the `pre` and
`post` blocks, the operations and the source. It is edited like the validation scripts, with the
same two checks; here the trial is a derivation run, without saving anything, on each intent of
the workspace with the profile it cites and a quality model. If the transformation rejects an
input with a `throw` of its own (for example a profile without a learner) it is not an error of
the script.

The derivations already made do not change: to apply the new rules “Derive” must be run again.

API: `GET /api/derivations/script`, `POST /api/derivations/script/check`,
`PUT /api/derivations/script`, `DELETE /api/derivations/script`.

## The model as text

The “YAML” view shows the model as text and lets you edit it; it works for every metamodel. It is
the same model as the diagram and the form: undo, save, versions and validation are the same, and
on disk it stays XMI.

```yaml
class: ExerciseSpec
id: intent
key: G
bars: 8
learner: giulia.profile#giulia
constraints:
  - class: ContainsPattern
    id: c_contains_dotted
    pattern:
      id: p_dotted
      expression: 8. 16
```

- An element is a map: `class`, `id`, then attributes, contained elements (nested) and
  references, with the names of the metamodel.
- A reference is the `id` of the element, or `model#id` if it is in another model.
- `class` can be omitted where only one class is possible; a missing `id` is assigned.
- The text is checked while you write, with line and column of each error. As long as it has
  errors the model stays as it was and is not saved.
- The positions in the diagram are not in the text.

“Export YAML” (and “Export → YAML model” in the diagram) downloads a file that starts with
`metamodel`, `name` and `role`, then `---` and the same text. “Import” loads it back as a new
model; for this `POST /api/models` also accepts `roots`, the content the model is created with.
The choices are in `docs/adr/0008-yaml-textual-syntax.md`.

## From the profile to the exercise

1. Create or import a needs catalog, a profile, a teaching intent and a quality model. Each model
   is edited as a diagram or, with the switch next to it, as a form (“Form”) or as text (“YAML”,
   see above).
2. “Derive an exercise” lets you choose intent and profile (the quality model is the one of the
   intent), shows the checks on the intent with the proposed fixes and produces the exercise
   specification and the derivation trace.
3. In the derived specification blue marks what the teacher asked for, green what comes from the
   profile, from the needs or from the rules; selecting an element you read the reason and open
   the sources.
4. The “Exercise” view of the specification asks for an exercise and checks it. It can be written
   by a fixed test piece or by a local music model served by Ollama (see above).

To load the example, import the files of `fixtures/giulia/` from the editor with “Import”,
starting from `default.needs.xmi`: the profile cites the needs catalog.

## Quality goals

How demanding an exercise must be is stated by dimensions (rhythmic complexity, melodic
complexity, density…). The dimensions are not fixed: they are in the quality model
(`fixtures/giulia/piano.quality.xmi`). Each one declares the metric it is measured with and, for
each level, the range of the metric and the sentence to tell the music model. In the intent you
choose the quality model and set a level for the dimensions you care about; for the others, what
the model provides applies.

To add a dimension open the quality model with “Form”, press “Add quality dimension”, choose the
metric and write the three bands. The available metrics are the ones the studio can compute
(`GET /api/generations/metrics`): share of short notes, variety of durations, mean size of the
leaps, range used, notes per beat. A new metric requires code (`Metrics.java`).

On the generated exercise each goal is measured and reported among the checks as a remark: it does
not make the exercise invalid. Metrics and thresholds are a first proposal, to be calibrated. The
choices are in [docs/adr/0007-quality-dimensions-as-data.md](docs/adr/0007-quality-dimensions-as-data.md).

The diagrams `metamodels/img/levels-needs` and `levels-quality` show, for needs and quality, the
three levels: classes of the metamodel, types defined in the models, instances that use them.

## Learner needs

The needs are not classes of the metamodel: they are types described in a model, the catalog
(`fixtures/giulia/default.needs.xmi`, metamodel `needs`). Each type declares its parameters and
its effects on the specification: which constraint to create and with which values, or which
attribute to bound (bars, tempo). In the profile a need names its type and gives a value to its
parameters.

To add a need type open the catalog in the diagram, create a `NeedType` with its `ParameterDef`s
and at least one effect, and save: the learner's form offers it at once and the derivation applies
it, without changes to the code. The catalog is checked on save: an effect that names a class or
an attribute that the `exercise` metamodel does not have is an error.

The limit is the vocabulary of the constraints: a need that cannot be expressed with the existing
ones (required or excluded pattern, range, hand span, graphical rendering, bars, tempo) requires
extending `exercise`, the generator and the checks. The choices are in
[docs/adr/0006-multi-level-needs.md](docs/adr/0006-multi-level-needs.md).
