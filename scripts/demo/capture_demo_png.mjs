// Validate after capture so a handled frontend crash cannot overwrite good artwork.
export async function captureDemoPng(page, shotName, errors) {
  const png = await page.screenshot({ type: 'png' });
  if (errors.length) throw new Error(`${shotName}: ${errors.join('; ')}`);
  if (await page.locator('#quotabar-fatal-error').count()) {
    throw new Error(`${shotName}: the app displayed its fatal error screen`);
  }
  return png;
}
