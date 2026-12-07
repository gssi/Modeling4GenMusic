import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { createModel } from './workspace'

const TEACHER = 'rgb(29, 79, 184)'
const DERIVED = 'rgb(30, 107, 58)'

test('profile from the learner form, derivation, provenance colours and generated exercise', async ({ page, request }) => {
  // the catalog of need types is a model of the workspace: here it comes from the fixtures
  const catalog = await request.post('/api/models/import', {
    multipart: { file: { name: 'default.needs.xmi', mimeType: 'text/xml', buffer: readFileSync('../fixtures/giulia/default.needs.xmi') } },
  })
  expect(catalog.ok()).toBeTruthy()
  await page.goto('/')

  // --- the learner profile, written in the form view
  await createModel(page, 'Learner profile', 'Profile e2e')
  // the generic editor offers the new classes without any code written for them
  await expect(page.getByRole('region', { name: 'Elements you can add' }).getByRole('button', { name: 'Slot' })).toBeVisible()
  await page.getByRole('button', { name: 'Form', exact: true }).click()
  await page.getByRole('button', { name: 'Create the profile' }).click()

  await page.getByLabel('Name', { exact: true }).fill('giulia')
  await page.getByLabel('Instrument').selectOption('PIANO')
  await page.getByLabel('Comfortable tempo (bpm)').fill('72')
  await page.getByLabel('Lowest note').selectOption('60')
  await page.getByLabel('Highest note').selectOption('79')

  await page.getByRole('button', { name: 'Assess rhythm' }).click()
  await page.getByLabel('Level of Rhythm').fill('2')
  await page.getByLabel('Confidence in Rhythm').fill('0.7')

  // needs: the form offers the types of the chosen catalog and a field for each of their parameters
  await page.getByLabel('Needs catalog', { exact: true }).selectOption({ label: 'default.needs' })
  await page.getByLabel('Need type to add').selectOption({ label: 'Low vision' })
  await page.getByRole('button', { name: 'Add need' }).click()
  await expect(page.getByLabel('Low vision: minimum staff enlargement')).toHaveValue('1.5')

  // a physical limit: the right hand opens a major sixth; the model stores semitones, the form shows names
  await page.getByLabel('Need type to add').selectOption({ label: 'Hand span limit' })
  await page.getByRole('button', { name: 'Add need' }).click()
  await expect(page.getByLabel('Hand span limit: hand')).toHaveValue('RIGHT')
  await page.getByLabel('Hand span limit: maximum span').selectOption({ label: 'major sixth' })
  await expect(page.getByLabel('Hand span limit: maximum span')).toHaveValue('9')
  await page.getByLabel('Hand span limit: size in cm').fill('16')

  await page.getByRole('button', { name: 'Add pattern' }).click()
  await page.getByLabel('Pattern 1', { exact: true }).fill('8. 16')
  await page.getByLabel('Status of pattern 1').selectOption('LEARNING')
  await page.getByRole('button', { name: 'Add pattern' }).click()
  await page.getByLabel('Pattern 2', { exact: true }).fill('16 8.')
  await page.getByLabel('Status of pattern 2').selectOption('NOT_INTRODUCED')
  await expect(page.getByRole('img', { name: 'Notation of the pattern 8. 16' }).locator('svg')).toBeVisible()

  // an invalid pattern is reported while typing and has no notation
  await page.getByLabel('Pattern 2', { exact: true }).fill('16 3')
  await expect(page.getByText("invalid token '3'")).toBeVisible()
  await page.getByLabel('Pattern 2', { exact: true }).fill('16 8.')

  await page.screenshot({ path: 'test-results/learner-form.png' })
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('“Profile e2e” saved.')).toBeVisible()
  await expect(page.getByText('No problems in the model.')).toBeVisible()

  // --- the other two inputs come from the API: the quality model fixture and a teaching intent
  const imported = await request.post('/api/models/import', {
    multipart: { file: { name: 'piano.quality.xmi', mimeType: 'text/xml', buffer: readFileSync('../fixtures/giulia/piano.quality.xmi') } },
  })
  expect(imported.ok()).toBeTruthy()
  const created = await request.post('/api/models', { data: { metamodel: 'http://music/exercise', name: 'Intent e2e', role: 'intent' } })
  const intent = await created.json()
  const saved = await request.put(`/api/models/${intent.id}`, {
    data: {
      version: intent.version,
      roots: [
        {
          id: 'intent',
          eClass: 'ExerciseSpec',
          attributes: { key: 'G', meter: '4/4', bars: 8, requestedBpm: 90 },
          contents: {
            constraints: [
              {
                id: 'c1',
                eClass: 'ContainsPattern',
                contents: { pattern: [{ id: 'p1', eClass: 'Pattern', attributes: { kind: 'RHYTHM', expression: '8. 16' } }] },
              },
            ],
            qualityGoals: [{ id: 'g1', eClass: 'QualityGoal', attributes: { level: 'MEDIUM' }, references: { dimension: [{ model: 'piano.quality', id: 'RhythmicComplexity' }] } }],
          },
          references: { learner: [{ model: 'profile-e2e', id: 'learner1' }], qualityModel: [{ model: 'piano.quality', id: 'piano_quality' }] },
        },
      ],
    },
  })
  expect(saved.ok()).toBeTruthy()
  await page.reload()

  // --- derivation
  await page.getByRole('button', { name: 'Derive an exercise' }).click()
  await page.getByLabel('Teaching intent', { exact: true }).selectOption({ label: 'Intent e2e' })
  await expect(page.getByLabel('Learner profile', { exact: true })).toHaveValue('profile-e2e')
  // the quality model is not chosen here: it is the one the goals of the intent refer to
  await expect(page.getByLabel('Quality model of the intent')).toHaveText('piano.quality')

  await expect(page.getByText(/The requested tempo \(90 bpm\) exceeds the comfortable tempo/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Derive', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Limit the tempo to 72 bpm' }).click()
  await expect(page.getByText('No problems: the intent is ready for derivation.')).toBeVisible()
  await page.getByRole('button', { name: 'Derive', exact: true }).click()

  // --- the derived spec opens with provenance colours
  await expect(page.getByRole('tab', { name: /Spec derived/ })).toBeVisible()
  const node = (text: string) => page.locator('.model-node', { hasText: text })
  await expect(node(': ContainsPattern')).toHaveClass(/is-tint-teacher/)
  await expect(node(': ContainsPattern')).toHaveCSS('border-top-color', TEACHER)
  await expect(node(': ContainsPattern')).toContainText('minOccurrences = 3')
  for (const derived of [': ExcludesPattern', ': RangeConstraint', ': RenderConstraint', ': SpanConstraint']) {
    await expect(node(derived)).toHaveClass(/is-tint-derived/)
    await expect(node(derived)).toHaveCSS('border-top-color', DERIVED)
  }
  await expect(node(': SpanConstraint')).toContainText('maxSimultaneousSemitones = 9')
  await expect(node(': SpanConstraint')).toContainText('hand = RIGHT')
  await expect(page.getByRole('region', { name: 'Elements you can add' }).getByRole('button', { name: 'SpanConstraint' })).toBeVisible()
  const spec = node(': ExerciseSpec')
  await expect(spec.locator('li', { hasText: 'key = "G"' })).toHaveClass(/is-tint-teacher/)
  await expect(spec.locator('li', { hasText: 'maxBpm = 72' })).toHaveClass(/is-tint-derived/)
  await expect(spec.locator('li', { hasText: 'instrument = PIANO' })).toHaveClass(/is-tint-derived/)
  await expect(page.getByLabel('Colour legend')).toContainText('Asked by the teacher')

  // the span constraint is editable in the generated properties panel and traced to the hand limit
  await node(': SpanConstraint').click()
  await expect(page.getByRole('textbox', { name: 'maxStretchInPosition' })).toHaveValue('9')
  await expect(page.getByRole('combobox', { name: /^hand/ })).toHaveValue('RIGHT')
  await expect(page.getByText('Hand span limit of the right hand: at most 9 semitones (major sixth)')).toBeVisible()
  await expect(page.getByText('Rule ApplyNeeds')).toBeVisible()

  // the link names both the value of the profile and the effect of the catalog that used it
  await expect(page.getByRole('button', { name: /need2_maxStretchSemitones\.value/ }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /HandSpanLimit_span in default\.needs/ })).toBeVisible()
  await expect(page.getByText('Needs catalog', { exact: true })).toBeVisible()

  // selecting a derived element explains where it comes from
  await node(': RangeConstraint').click()
  await expect(page.getByText('Rule RangeFromLearner')).toBeVisible()

  await page.screenshot({ path: 'test-results/derived-spec.png' })

  // the same diagram in a smaller window: it stays readable and is panned instead of shrunk
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.getByRole('button', { name: 'Fit', exact: true }).click()
  await page.screenshot({ path: 'test-results/derived-spec-1024.png' })
  await expect(page.getByRole('button', { name: 'Derive an exercise' })).toBeInViewport()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'Fit', exact: true }).click()

  // a source of the link opens beside the derived spec, with the source element selected
  await page.getByRole('button', { name: /learner1\.lowestMidi/ }).click()
  await expect(page.getByRole('button', { name: 'Close comparison' })).toBeVisible()
  await expect(page.locator('.pane').nth(1).locator('.model-node.is-selected')).toContainText('learner1 : Learner')
  await page.screenshot({ path: 'test-results/split-view.png' })
  await page.getByRole('button', { name: 'Close comparison' }).click()

  // the derivation log lists one line per link
  await page.getByRole('button', { name: 'Derivation log' }).click()
  await expect(page.locator('.derivation-log li', { hasText: 'TempoLimit' })).toContainText('Conflict fixed')
  await page.getByRole('button', { name: 'Problems' }).click()

  // exports: the model as JSON and the diagram as an image
  await page.getByText('Export', { exact: true }).click()
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON model' }).click()])
  expect(json.suggestedFilename()).toBe('intent-e2e.derived.json')
  const [png] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PNG image' }).click()])
  expect(png.suggestedFilename()).toBe('intent-e2e.derived.png')
  const [svg] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'SVG image' }).click()])
  expect(svg.suggestedFilename()).toBe('intent-e2e.derived.svg')
  const [xmi] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'XMI model' }).click()])
  expect(xmi.suggestedFilename()).toBe('intent-e2e.derived.xmi')
  await page.getByText('Export', { exact: true }).click()

  // --- the stub generation gives a valid exercise
  await page.getByRole('button', { name: 'Exercise', exact: true }).click()
  await page.getByRole('button', { name: 'Generate exercise' }).click()
  await expect(page.getByText(/^Valid:/)).toBeVisible()
  // the exercise can be listened to
  await expect(page.getByRole('group', { name: 'Listening to the exercise' }).getByRole('button', { name: 'Listen' })).toBeEnabled()
  await expect(page.getByLabel('Speed')).toHaveValue('100')
  await expect(page.locator('.check-list')).toContainText('There are no simultaneous notes')
  // each quality goal is measured with the metric of its dimension, as a remark
  await expect(page.locator('.check-list')).toContainText('Rhythmic complexity MEDIUM: shortNoteShare is')
  await expect(page.locator('.check-list')).toContainText('Melodic complexity LOW: meanLeap is')
  await expect(page.locator('.check-list')).toContainText('No change of position of the right hand')
  // the sample tune has short bars: a remark, not a failure
  await expect(page.locator('.check-list li.is-note').first()).toContainText('Bars 2, 4, 6, 7 do not last 4/4')
  await expect(page.getByRole('img', { name: 'Score of the generated exercise' }).locator('svg')).toBeVisible()
  await page.screenshot({ path: 'test-results/generated-exercise.png' })

  // --- the other form views
  await page.getByRole('button', { name: /^Intent e2e/ }).click()
  await page.getByRole('button', { name: 'Form', exact: true }).click()
  await expect(page.getByLabel('Model type')).toHaveValue('intent')
  await expect(page.getByLabel('Key', { exact: true })).toHaveValue('G')
  await expect(page.getByLabel('Learner', { exact: true })).toHaveValue('profile-e2e#learner1')
  await page.getByLabel('Constraint type to add').selectOption('ContainsPattern')
  await page.getByRole('button', { name: 'Add constraint' }).click()
  await page.getByLabel('Pattern type').last().selectOption('INTERVAL')
  await page.getByLabel('Pattern expression').last().fill('+12 x')
  await expect(page.getByText("invalid step 'x'")).toBeVisible()
  await page.getByLabel('Pattern expression').last().fill('+12')
  await expect(page.getByText(/Widest leap: octave/)).toBeVisible()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/leap of 12 semitones \(octave\), beyond the right hand span/)).toBeVisible()
  await page.screenshot({ path: 'test-results/leap-warning.png' })
  // from the problem to the rule that raised it, and back to the model
  await page.getByRole('button', { name: 'See the rule' }).first().click()
  await expect(page.getByRole('tab', { name: 'Rules' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.rule.is-focused')).toHaveCount(1)
  await page.getByRole('tab', { name: 'Intent e2e', exact: true }).click()
  await page.getByLabel('Constraint type to add').selectOption('RangeConstraint')
  await page.getByRole('button', { name: 'Add constraint' }).click()
  await expect(page.getByRole('heading', { name: 'Note range' })).toBeVisible()
  await page.getByRole('button', { name: 'Add quality goal' }).click()
  await page.getByRole('group', { name: 'Level of Melodic complexity' }).getByText('High').click()
  // the page itself never scrolls: only the panels do
  expect(await page.evaluate(() => document.scrollingElement?.scrollTop)).toBe(0)
  await page.screenshot({ path: 'test-results/intent-builder.png' })
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  // the three edits made after saving are undone; the saved octave leap stays
  await expect(page.getByRole('heading', { name: 'Note range' })).toHaveCount(0)
  await expect(page.getByLabel('Pattern expression').last()).toHaveValue('+12')

  await page.getByRole('button', { name: /^piano\.quality/ }).click()
  await page.getByRole('button', { name: 'Form', exact: true }).click()
  await expect(page.locator('.form-warnings')).toHaveCount(0)
  // the dimensions are data of the model: what they are called, how they are measured, what a level means
  await expect(page.getByLabel('Metric of Rhythmic complexity')).toHaveValue('shortNoteShare')
  await expect(page.getByText('Share of notes shorter than a quarter note')).toBeVisible()
  await expect(page.getByLabel('Rhythmic complexity, Medium: phrase for the generator')).toHaveValue('Mix quarter notes with eighth notes.')
  await page.getByLabel('Rhythmic complexity, Medium: from').fill('0.2')
  await expect(page.locator('.form-warnings')).toContainText('overlap')
  await page.getByRole('button', { name: 'Add quality dimension' }).click()
  await expect(page.getByRole('heading', { name: 'Dimension1' })).toBeVisible()
  await expect(page.getByLabel('Metric of Dimension1')).toHaveValue('shortNoteShare')
  await page.screenshot({ path: 'test-results/quality-table.png' })
})
