import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

describe('App', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders the PixelFrame landing screen with Start Experience button', () => {
    render(<App />);
    expect(screen.getByTestId('landing-screen')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'PixelFrame' })).toBeInTheDocument();
    expect(screen.getByTestId('start-experience-btn')).toBeEnabled();
  });

  it('shows camera error screen when camera permission is denied and resets cleanly', async () => {
    vi.stubGlobal('isSecureContext', true);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<App />);
    fireEvent.click(screen.getByTestId('start-experience-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('camera-error-screen')).toBeInTheDocument();
    });
    expect(screen.getByText('Camera Access Denied')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('error-back-btn'));
    expect(screen.getByTestId('landing-screen')).toBeInTheDocument();
  });
});
