import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { createModel } from './workspace'

test('a model is written as YAML: the model follows the text, an error holds it back, files go out and come back', async ({ page }) => {
  await page.goto('/')
  await createModel(page, 'Profilo dell’allievo', 'Profilo yaml')

  const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`)
  const view = (name: string) => page.getByRole('group', { name: 'Vista del modello' }).getByRole('button', { name, exact: true })
  const text = page.getByRole('textbox', { name: 'Testo YAML di Profilo yaml' })
  const save = page.getByRole('button', { name: 'Salva', exact: true })

  // an empty model has an empty text; what is written becomes the model
  await view('YAML').click()
  await expect(text).toHaveValue('')
  await text.fill('class: Learner\nid: anna\nname: anna\ncomfortableBpm: 60\nskills:\n  - level: 2\n')
  await expect(page.getByText('Testo corretto')).toBeVisible()

  // the diagram shows it, with the id the skill was given
  await view('Diagramma').click()
  await expect(node('anna')).toContainText('anna : Learner')
  await expect(node('skill1')).toBeVisible()

  // back in the text, the class that can only be that one is left out and the id is written
  await view('YAML').click()
  await expect(text).toHaveValue(/skills:\n {2}- id: skill1\n {4}level: 2/)

  // a text that cannot be read is reported with its position and is not saved
  const sound = await text.inputValue()
  await text.fill(sound.replace('comfortableBpm: 60', 'comfortableBpm: lento'))
  await expect(page.getByRole('button', { name: 'riga 4, colonna 17' })).toBeVisible()
  await expect(page.getByText('«comfortableBpm» vuole un numero intero')).toBeVisible()
  await expect(save).toBeDisabled()
  await page.keyboard.press('ControlOrMeta+s')
  await expect(page.getByText('Correggi gli errori nel testo YAML prima di salvare')).toBeVisible()

  // corrected, it is saved, and the diagram has the new value
  await text.fill(sound.replace('comfortableBpm: 60', 'comfortableBpm: 66'))
  await save.click()
  await expect(page.getByText('«Profilo yaml» salvato.')).toBeVisible()
  await view('Diagramma').click()
  await expect(node('anna')).toContainText('66')

  // undo in the text view writes the text again
  await view('YAML').click()
  await text.fill((await text.inputValue()).replace('comfortableBpm: 66', 'comfortableBpm: 70'))
  await page.getByRole('button', { name: 'Annulla', exact: true }).click()
  await expect(text).toHaveValue(/comfortableBpm: 66/)

  // the file says which metamodel it is of, then carries the same text
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Esporta YAML' }).click()])
  expect(download.suggestedFilename()).toBe('profilo-yaml.yaml')
  const file = readFileSync(await download.path(), 'utf8')
  expect(file.startsWith('metamodel: http://music/profile\nname: Profilo yaml\n---\nclass: Learner\nid: anna\n')).toBe(true)

  // imported, it is a new model with the same content
  const input = page.locator('input[type="file"]')
  await input.setInputFiles({
    name: 'copia.yaml',
    mimeType: 'application/yaml',
    buffer: Buffer.from(file.replace('name: Profilo yaml', 'name: Profilo copia')),
  })
  await expect(page.getByText('Importato «Profilo copia».')).toBeVisible()
  await expect(node('anna')).toContainText('66')
  await expect(node('skill1')).toBeVisible()

  // a file that cannot be read says where, and creates nothing
  await input.setInputFiles({ name: 'rotto.yaml', mimeType: 'application/yaml', buffer: Buffer.from('class: Learner\nid: x\nlevel: 1\n') })
  await expect(page.getByText(/Importazione di «rotto.yaml» non riuscita: riga 3, colonna 1/)).toBeVisible()
  await expect(page.getByRole('tab', { name: 'rotto' })).toHaveCount(0)
})
