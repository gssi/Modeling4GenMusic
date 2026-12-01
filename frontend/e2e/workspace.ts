import type { Page } from '@playwright/test'

/** Creates a model from the workspace panel: `kind` is the name of its metamodel as the dialog shows it. */
export async function createModel(page: Page, kind: string, name: string) {
  await page.getByRole('button', { name: 'Nuovo modello', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Nuovo modello' })
  await dialog.getByLabel('Metamodello').selectOption({ label: kind })
  await dialog.getByLabel('Nome').fill(name)
  await dialog.getByRole('button', { name: 'Crea', exact: true }).click()
}
