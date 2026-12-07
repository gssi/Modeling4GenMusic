import type { Page } from '@playwright/test'

/** Creates a model from the workspace panel: `kind` is the name of its metamodel as the dialog shows it. */
export async function createModel(page: Page, kind: string, name: string) {
  await page.getByRole('button', { name: 'New model', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'New model' })
  await dialog.getByLabel('Metamodel').selectOption({ label: kind })
  await dialog.getByLabel('Name').fill(name)
  await dialog.getByRole('button', { name: 'Create', exact: true }).click()
}
