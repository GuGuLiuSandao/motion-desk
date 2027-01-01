// Exercise the same ordered multi-selection used by the library UI.
export async function placeClips(page, count) {
  await page
    .locator(".librow")
    .nth(count - 1)
    .waitFor();
  await page.click("#multi");
  for (let i = 0; i < count; i++) await page.locator(".librow").nth(i).click();
  await page.click("#place");
  if ((await page.locator("#play").getAttribute("data-on")) === "true")
    await page.click("#play");
  await page.fill("#bar", "0");
  if (count > 1) await page.keyboard.press("Escape");
}
