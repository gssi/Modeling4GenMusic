import { expect, test } from '@playwright/test'
import { createModel } from './workspace'

test('diagram editing: typed connection by dragging, copy and paste, guarded delete, undo', async ({ page }) => {
  await page.goto('/')
  await createModel(page, 'Derivation trace', 'Trace e2e')

  const palette = page.getByRole('region', { name: 'Elements you can add' })
  const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`)

  // the palette puts each new object in the only place that can contain it
  await palette.getByRole('button', { name: 'DerivationWeaving' }).click()
  await palette.getByRole('button', { name: 'Derivation', exact: true }).click()
  await palette.getByRole('button', { name: 'SourceEnd' }).click()
  await expect(node('derivationWeaving1')).toBeVisible()
  await expect(node('derivation1')).toContainText('derivation1 : Derivation')
  await expect(node('sourceEnd1')).toBeVisible()
  await expect(page.locator('.model-edge-label', { hasText: 'links' })).toHaveCount(1)
  await expect(page.locator('.model-edge-label', { hasText: 'sources' })).toHaveCount(1)

  // dragging from the link handle of the derivation to the root creates its `target` reference
  // the diagram refits after each addition: let it settle before reading positions
  await page.waitForTimeout(500)
  const handle = node('derivation1').locator('.react-flow__handle.is-link-handle')
  const from = (await handle.boundingBox())!
  const to = (await node('derivationWeaving1').boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 })
  // while dragging, objects that cannot be linked are dimmed and valid ones are marked
  await expect(node('derivationWeaving1').locator('.model-node')).toHaveClass(/is-valid-target/)
  await page.mouse.up()
  await expect(page.locator('.model-edge-label', { hasText: 'target' })).toHaveCount(1)
  await node('derivation1').click()
  await expect(page.getByRole('button', { name: 'Remove the link to derivationWeaving1' })).toBeVisible()

  // copy and paste duplicate the object with its content, under fresh ids
  await page.keyboard.press('ControlOrMeta+c')
  await page.keyboard.press('ControlOrMeta+v')
  await expect(node('derivation2')).toBeVisible()
  await expect(node('sourceEnd2')).toBeVisible()

  // deleting an object that contains others asks first
  await node('derivation2').click()
  await page.keyboard.press('Delete')
  const dialog = page.getByRole('dialog', { name: 'Delete the content too?' })
  await expect(dialog).toContainText('derivation2')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(node('derivation2')).toBeVisible()
  await page.keyboard.press('Delete')
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(node('derivation2')).toHaveCount(0)
  await expect(node('sourceEnd2')).toHaveCount(0)

  // undo brings it back, redo removes it again
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(node('sourceEnd2')).toBeVisible()
  await page.getByRole('button', { name: 'Redo' }).click()
  await expect(node('derivation2')).toHaveCount(0)

  // a leaf is deleted without asking
  await node('sourceEnd1').click()
  await page.keyboard.press('Delete')
  await expect(node('sourceEnd1')).toHaveCount(0)
  await expect(dialog).toHaveCount(0)

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('“Trace e2e” saved.')).toBeVisible()
  await page.screenshot({ path: 'test-results/editor-interactions.png' })

  // every save leaves a version: the first one, empty, can be brought back as a new version
  await page.getByRole('button', { name: 'Versions' }).click()
  const versions = page.getByRole('dialog', { name: 'Versions of “Trace e2e”' })
  await expect(versions.getByRole('button', { name: /^Version 2 \(current\)/ })).toBeVisible()
  await expect(versions.getByRole('button', { name: /^Version 1/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(versions.getByText('It does not have')).toBeVisible()
  await expect(versions).toContainText('DerivationWeaving derivationWeaving1')
  await page.screenshot({ path: 'test-results/versions.png' })
  await versions.getByRole('button', { name: 'Restore version 1' }).click()
  await expect(page.getByText('“Trace e2e” restored to the content of version 1.')).toBeVisible()
  await expect(node('derivationWeaving1')).toHaveCount(0)
  await page.getByRole('button', { name: 'Versions' }).click()
  await expect(versions.getByRole('button', { name: /^Version 3 \(current\)/ })).toContainText('restored from version 1')
  await versions.getByRole('button', { name: 'Close' }).click()
})

test('validation rules can be read and searched', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Rules', exact: true }).click()
  const tempo = page.getByRole('article', { name: 'TempoAboveComfort' })
  await expect(tempo).toContainText('Warning')
  await expect(tempo).toContainText('self.requestedBpm <= self.learner.comfortableBpm')
  await expect(tempo).toContainText('Quick fix')
  await expect(page.getByRole('article', { name: 'SlotValue' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Rules of weaving.evl' })).toBeVisible()

  await page.getByLabel('Search the rules').fill('LeapBeyond')
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByRole('article', { name: 'LeapBeyondReach' })).toBeVisible()
  await page.screenshot({ path: 'test-results/rules.png' })
})

test('a validation script is edited only when it parses and runs, and can go back to the original', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Rules', exact: true }).click()
  const tempo = page.getByRole('article', { name: 'TempoAboveComfort' })
  await expect(tempo).toContainText('Warning')

  await page.getByRole('button', { name: 'Edit intent.evl' }).click()
  const text = page.getByLabel('Text of intent.evl')
  const original = await text.inputValue()
  const save = page.getByRole('button', { name: 'Save the rules' })
  await expect(save).toBeDisabled()

  // a syntax error is reported with its line and blocks saving
  await text.fill(original.replace('critique TempoAboveComfort {', 'critique TempoAboveComfort'))
  await expect(page.getByText('There is a syntax error')).toBeVisible()
  await expect(page.getByRole('button', { name: /^line 8, column/ })).toBeVisible()
  await expect(save).toBeDisabled()

  // right syntax but a property that does not exist: the trial run on the models finds it
  await text.fill(original.replace('guard: self.hasLearner()', 'guard: self.noSuchThing > 0'))
  await expect(page.getByText(/when run on the workspace models the rules stop/)).toBeVisible()
  await expect(save).toBeDisabled()

  // a sound change is saved and shows in the rules
  await text.fill(original.replace('critique TempoAboveComfort', 'constraint TempoAboveComfort'))
  await expect(page.getByText(/Correct syntax and successful trial on the workspace models/)).toBeVisible()
  await page.screenshot({ path: 'test-results/rules-editor.png' })
  await save.click()
  await expect(page.getByText('Rules of intent.evl saved.')).toBeVisible()
  await expect(tempo).toContainText('Error')
  await expect(page.getByRole('region', { name: 'Rules of intent.evl' })).toContainText('modified')

  await page.getByRole('button', { name: 'Restore the original rules of intent.evl' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(page.getByText('Rules of intent.evl reset to the original ones.')).toBeVisible()
  await expect(tempo).toContainText('Warning')
})

test('the derivation script is shown with its rules and edited under the same checks', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Rules', exact: true }).click()
  const section = page.getByRole('region', { name: 'Rules of derive.etl' })
  await expect(section.getByRole('article', { name: 'CopyIntent' })).toContainText('T!ExerciseSpec')
  await expect(section.getByRole('article', { name: 'ApplyNeeds' })).toBeVisible()
  await expect(section.getByRole('article', { name: 'TempoLimit' })).toContainText('after the rules')

  await page.getByRole('button', { name: 'Edit derive.etl' }).click()
  const text = page.getByLabel('Text of derive.etl')
  const original = await text.inputValue()
  const save = page.getByRole('button', { name: 'Save the rules' })

  await text.fill(original.replace('rule CopyIntent', 'rul CopyIntent'))
  await expect(page.getByText(/syntax errors?/)).toBeVisible()
  await expect(save).toBeDisabled()

  await text.fill(original.replace('  s.key = t.key;', '  s.key = t.noSuchThing;'))
  await expect(page.getByText(/when run on the workspace models the rules stop/)).toBeVisible()
  await expect(page.getByText(/Property 'noSuchThing' not found/).first()).toBeVisible()
  await expect(save).toBeDisabled()

  await text.fill(original.replace('LEARNING_MIN_OCCURRENCES() : Integer { return 3; }', 'LEARNING_MIN_OCCURRENCES() : Integer { return 4; }'))
  await expect(page.getByText(/Correct syntax and successful trial on the workspace models/)).toBeVisible()
  await save.click()
  await expect(page.getByText('Rules of derive.etl saved.')).toBeVisible()
  await expect(section).toContainText('modified')
  await page.screenshot({ path: 'test-results/derivation-rules.png' })

  await page.getByRole('button', { name: 'Restore the original rules of derive.etl' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(page.getByText('Rules of derive.etl reset to the original ones.')).toBeVisible()
  await expect(section).not.toContainText('modified')
})

test('without a language model the rule assistant says what is missing and the editor still works', async ({ page }) => {
  // the availability is whatever the machine running the test has: the answer is fixed here
  await page.route('**/api/assistant?*', (route) =>
    route.fulfill({ json: { available: false, model: 'some-model', reason: 'Ollama is not responding: start it with “ollama serve”.' } }),
  )
  await page.goto('/')
  await page.getByRole('button', { name: 'Rules', exact: true }).click()
  await page.getByRole('button', { name: 'Edit profile.evl' }).click()
  const assistant = page.getByRole('region', { name: 'Rule assistant' })
  await expect(assistant).toContainText('The assistant is not available. Ollama is not responding')
  await expect(assistant.getByRole('button', { name: 'Propose the rule' })).toHaveCount(0)
  await expect(page.getByLabel('Text of profile.evl')).toBeEditable()
})

test('a described rule is proposed with what it would report, then inserted to be read and saved by hand', async ({ page }) => {
  const rule = 'context L!Learner {\n\n  critique SlowLearner {\n    check: self.comfortableBpm >= 40\n    message: "Very low comfortable tempo"\n  }\n}'
  await page.route('**/api/assistant?*', (route) => route.fulfill({ json: { available: true, model: 'some-model', reason: null } }))
  await page.route('**/api/assistant/rules?*', async (route) => {
    const { source, description } = route.request().postDataJSON()
    const base = source.trimEnd()
    await route.fulfill({
      json: {
        rule,
        source: `${base}\n\n// ${description}\n${rule}\n`,
        line: base.split('\n').length + 2,
        problems: [],
        failures: [],
        attempts: 1,
        seconds: 1.2,
        model: 'some-model',
        effects: { models: 1, reports: [] },
      },
    })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Rules', exact: true }).click()
  await page.getByRole('button', { name: 'Edit profile.evl' }).click()
  const assistant = page.getByRole('region', { name: 'Rule assistant' })
  await assistant.getByLabel('Rule description').fill('Warn if the comfortable tempo is below 40 bpm')
  await assistant.getByRole('button', { name: 'Propose the rule' }).click()
  await expect(assistant).toContainText('critique SlowLearner')
  await expect(assistant).toContainText('The proposal has correct syntax and runs on the workspace models.')
  await expect(assistant).toContainText('Tried on one model of the workspace, it reports nothing.')
  await page.screenshot({ path: 'test-results/rule-assistant.png' })

  // nothing changes until the proposal is put in the text; from there the usual checks and saving apply
  const text = page.getByLabel('Text of profile.evl')
  await expect(text).not.toHaveValue(/SlowLearner/)
  await assistant.getByRole('button', { name: 'Insert into the text' }).click()
  await expect(text).toHaveValue(/\/\/ Warn if the comfortable tempo is below 40 bpm\ncontext L!Learner \{\n\n {2}critique SlowLearner/)
  await expect(page.getByText(/Correct syntax and successful trial on the workspace models: 10 rules/)).toBeVisible()
  await page.getByRole('button', { name: 'Save the rules' }).click()
  await expect(page.getByRole('article', { name: 'SlowLearner' })).toContainText('Warning')

  await page.getByRole('button', { name: 'Restore the original rules of profile.evl' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(page.getByRole('article', { name: 'SlowLearner' })).toHaveCount(0)
})

test('the workspace is a tree of projects, folders and models', async ({ page }) => {
  await page.goto('/')
  const workspace = page.getByRole('navigation', { name: 'Workspace models' })
  const create = (title: string, name: string) => {
    const dialog = page.getByRole('dialog', { name: title })
    return dialog
      .getByLabel('Name')
      .fill(name)
      .then(() => dialog.getByRole('button', { name: 'Create', exact: true }).click())
  }

  // a project is made empty, and a folder inside it from its menu
  await workspace.getByRole('button', { name: 'New project' }).click()
  await create('New project', 'Class 3')
  const outer = workspace.getByRole('region', { name: 'Folder Class 3', exact: true })
  await expect(outer).toContainText('Empty')
  await outer.getByRole('button', { name: 'Actions on project Class 3', exact: true }).click()
  await page.getByRole('menuitem', { name: 'New folder…' }).click()
  await create('New folder', 'Piano')
  const inner = workspace.getByRole('region', { name: 'Folder Class 3/Piano' })
  await expect(inner).toContainText('Empty')

  // a model created from the menu of a folder goes in it
  await inner.getByRole('button', { name: 'Actions on folder Class 3/Piano' }).click()
  await page.getByRole('menuitem', { name: 'New model…' }).click()
  const dialog = page.getByRole('dialog', { name: 'New model' })
  await expect(dialog.getByLabel('Location')).toHaveValue('Class 3/Piano')
  await dialog.getByLabel('Metamodel').selectOption({ label: 'Quality model' })
  await create('New model', 'Quality in folder')
  await expect(inner.getByRole('button', { name: /^Quality in folder/ })).toBeVisible()
  const model = workspace.getByRole('button', { name: /^Quality in folder/ })
  const place = page.getByRole('navigation', { name: 'Location in the workspace' })
  await expect(place).toHaveText('Class 3 / Piano')

  // it is moved from its menu, with no saving; the folder it leaves stays
  await model.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Move to…' }).click()
  const move = page.getByRole('dialog', { name: /^Move the model/ })
  await expect(move.getByLabel('Destination').getByRole('option')).toHaveText(['Outside projects', 'Class 3'])
  await move.getByLabel('Destination').selectOption({ label: 'Class 3' })
  await move.getByRole('button', { name: 'Move', exact: true }).click()
  await expect(place).toHaveText('Class 3')
  await expect(inner).toContainText('Empty')
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()

  // or by dragging it: on a folder, and on the panel to take it out of every project
  await model.dragTo(inner.getByRole('button', { name: /^Piano/ }))
  await expect(inner.getByRole('button', { name: /^Quality in folder/ })).toBeVisible()
  await expect(place).toHaveText('Class 3 / Piano')
  await model.dragTo(workspace.getByRole('heading', { name: 'Workspace' }))
  await expect(place).toHaveText('Outside projects')

  // a folder is renamed in place and takes along what it holds; so is a model
  await model.dragTo(inner.getByRole('button', { name: /^Piano/ }))
  await inner.getByRole('button', { name: /^Piano/ }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.getByLabel('New name of folder Piano').fill('Keyboards')
  await page.getByLabel('New name of folder Piano').press('Enter')
  await expect(place).toHaveText('Class 3 / Keyboards')
  await model.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.getByLabel('New name of Quality in folder').fill('Quality renamed')
  await page.getByLabel('New name of Quality in folder').press('Enter')
  await expect(page.getByRole('tab', { name: 'Quality renamed' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()

  // a folder is dragged too: out of its project it becomes one
  await workspace.getByRole('region', { name: 'Folder Class 3/Keyboards' }).getByRole('button', { name: /^Keyboards/ }).dragTo(workspace.getByRole('heading', { name: 'Workspace' }))
  const archive = workspace.getByRole('region', { name: 'Folder Keyboards' })
  await expect(archive.getByRole('button', { name: /^Quality renamed/ })).toBeVisible()
  await expect(outer).toContainText('Empty')

  // a closed folder stays closed after a reload
  await archive.getByRole('button', { name: /^Keyboards/ }).click()
  await expect(archive.getByRole('button', { name: /^Quality renamed/ })).toHaveCount(0)
  await page.reload()
  await expect(archive.getByRole('button', { expanded: false })).toBeVisible()

  // a search opens what it finds and leaves out the rest
  await workspace.getByLabel('Search the models').fill('qual')
  await expect(archive.getByRole('button', { name: /^Quality renamed/ })).toBeVisible()
  await expect(outer).toHaveCount(0)
  await workspace.getByLabel('Search the models').fill('zzz')
  await expect(workspace).toContainText('No model or folder with “zzz” in its name.')
  await workspace.getByLabel('Search the models').fill('')
  await archive.getByRole('button', { expanded: false }).click()
  await page.screenshot({ path: 'test-results/folders.png' })

  // a folder is deleted with its models only after saying so
  await archive.getByRole('button', { name: 'Actions on project Keyboards' }).click()
  await page.getByRole('menuitem', { name: 'Delete…' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete with the model' }).click()
  await expect(archive).toHaveCount(0)
  await expect(workspace.getByRole('button', { name: /^Quality renamed/ })).toHaveCount(0)
  await outer.getByRole('button', { name: 'Actions on project Class 3', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Delete…' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(outer).toHaveCount(0)
})
