import { expect, test } from '@playwright/test';

test.describe('PixelFrame AR Experience', () => {
  test('renders landing screen without console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    await page.goto('/');
    await expect(page.getByTestId('landing-screen')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'PixelFrame' })).toBeVisible();
    await expect(page.getByTestId('start-experience-btn')).toBeEnabled();
    expect(errors).toEqual([]);
  });

  test('initializes camera, MediaPipe CV, WebGL, screenshot capture, video recording, and resets cleanly', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await page.getByTestId('start-experience-btn').click();

    // Should reach live gesture-ready state after camera & MediaPipe models load
    await expect(page.getByTestId('gesture-guide')).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId('ar-viewport')).toBeVisible();
    await expect(page.getByTestId('gesture-status-pill')).toBeVisible();

    // Confirm camera <video> has active frames and WebGL canvas has non-zero size
    const streamCheck = await page.evaluate(() => {
      const video = document.querySelector('video');
      const webgl = document.querySelector('[data-testid="webgl-canvas"]') as HTMLCanvasElement | null;
      return {
        hasStream: Boolean(video?.srcObject),
        videoWidth: video?.videoWidth ?? 0,
        videoHeight: video?.videoHeight ?? 0,
        canvasWidth: webgl?.width ?? 0,
        canvasHeight: webgl?.height ?? 0,
      };
    });

    expect(streamCheck.hasStream).toBe(true);
    expect(streamCheck.videoWidth).toBeGreaterThan(0);
    expect(streamCheck.videoHeight).toBeGreaterThan(0);
    expect(streamCheck.canvasWidth).toBeGreaterThan(0);
    expect(streamCheck.canvasHeight).toBeGreaterThan(0);

    // Switch quality tier & mirror toggle
    await page.getByTestId('quality-select').selectOption('low');
    await expect(page.getByTestId('quality-select')).toHaveValue('low');
    await page.getByTestId('mirror-toggle-btn').click();

    // Capture PNG screenshot
    await page.getByTestId('screenshot-btn').click();
    await expect(page.getByTestId('export-preview-modal')).toBeVisible();
    await expect(page.getByTestId('download-artifact-btn')).toContainText('Download PNG');
    await page.getByTestId('close-export-btn').click();
    await expect(page.getByTestId('export-preview-modal')).toBeHidden();

    // Mute audio for headless recording test, then record a short clip
    await page.getByTestId('audio-toggle-btn').click();
    const recordBtn = page.getByTestId('record-btn');
    if (await recordBtn.isEnabled()) {
      await recordBtn.click();
      await expect(page.getByTestId('recording-indicator')).toBeVisible();
      await page.waitForTimeout(900);
      await recordBtn.click();
      await expect(page.getByTestId('export-preview-modal')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('download-artifact-btn')).toContainText('Download Video');
      await page.getByTestId('close-export-btn').click();
    }

    // Reset experience and confirm camera stream stops cleanly
    await page.getByTestId('reset-btn').click();
    await expect(page.getByTestId('landing-screen')).toBeVisible();

    const afterReset = await page.evaluate(() => {
      const video = document.querySelector('video');
      return video?.srcObject === null || video === null;
    });
    expect(afterReset).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test('renders error state cleanly when camera access is denied', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: async () => {
            throw new DOMException('Permission denied', 'NotAllowedError');
          },
          enumerateDevices: async () => [],
        },
      });
    });

    await page.goto('/');
    await page.getByTestId('start-experience-btn').click();
    await expect(page.getByTestId('camera-error-screen')).toBeVisible();
    await expect(page.getByText('Camera Access Denied')).toBeVisible();
  });
});
