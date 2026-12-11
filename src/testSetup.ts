import '@testing-library/jest-dom/vitest';

if (typeof HTMLMediaElement !== 'undefined') {
  HTMLMediaElement.prototype.play = async () => {};
  HTMLMediaElement.prototype.pause = () => {};
}
