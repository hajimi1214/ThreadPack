import { expect, type Locator } from '@playwright/test';

export async function acceptProjectUpdate(proposal: Locator, decisionNote?: string): Promise<void> {
  const acceptButton = proposal.getByRole('button', { name: 'Accept as confirmed fact', exact: true });
  await acceptButton.click();
  const confirmation = proposal.locator('.project-update-accept-confirmation');
  await expect(confirmation).toBeVisible();
  if (decisionNote) await confirmation.getByRole('textbox', { name: 'Decision reason', exact: true }).fill(decisionNote);
  await confirmation.getByRole('button', { name: 'Accept as confirmed fact', exact: true }).click();
}
