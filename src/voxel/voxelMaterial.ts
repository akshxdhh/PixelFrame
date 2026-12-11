import * as THREE from 'three';

/**
 * Creates a crisp Minecraft-style block surface texture with subtle pixel grain and edge beveling.
 */
export function createVoxelBlockTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Base neutral white so instance colors multiply cleanly
    ctx.fillStyle = '#f4f4f6';
    ctx.fillRect(0, 0, size, size);

    // Subtle 8x8 pixel-art micro-grain inside the block face
    const cell = size / 8;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const hash = ((x * 73856093) ^ (y * 19349663)) & 255;
        const shade = 236 + (hash % 18);
        ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }

    // Crisp subtle bevel border for unmistakable voxel block definition
    ctx.strokeStyle = 'rgba(20, 24, 34, 0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, size - 4, size - 4);

    // Top-left specular edge highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(0, 0, size, 4);
    ctx.fillRect(0, 0, 4, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Creates a subtle pixel-portal grid texture for the AR backdrop inside the hand frame.
 */
export function createPortalBackdropTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#0b1528');
    grad.addColorStop(0.6, '#101d36');
    grad.addColorStop(1, '#09111f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle Minecraft-inspired block grid lines
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1;
    const step = 16;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Horizon floor accent at bottom
    ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
    ctx.fillRect(0, size - 36, size, 36);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createVoxelMaterial(blockTexture: THREE.CanvasTexture): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: blockTexture,
    roughness: 0.56,
    metalness: 0.08,
  });
}
