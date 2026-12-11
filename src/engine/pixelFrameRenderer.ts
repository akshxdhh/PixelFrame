import * as THREE from 'three';
import { MAX_VOXEL_INSTANCES, QUALITY_PRESETS } from '../config/constants';
import type {
  GestureFrameResult,
  NormalizedRect,
  QualityTier,
  VoxelBuildResult,
} from '../types/pixelframe';
import { createPortalBackdropTexture, createVoxelBlockTexture, createVoxelMaterial } from '../voxel/voxelMaterial';
import {
  computeCoverCropMetrics,
  computeWorldFrameTransform,
  mapVideoRectToViewport,
} from './arPositioning';

const CAMERA_FOV = 45;
const CAMERA_Z = 5;

export class PixelFrameRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private readonly voxelGeometry: THREE.BoxGeometry;
  private readonly blockTexture: THREE.CanvasTexture;
  private readonly voxelMaterial: THREE.MeshStandardMaterial;
  private readonly voxelMesh: THREE.InstancedMesh;

  private readonly portalGroup: THREE.Group;
  private readonly portalPlane: THREE.Mesh;
  private readonly portalTexture: THREE.CanvasTexture;
  private readonly portalMaterial: THREE.MeshBasicMaterial;
  private readonly portalBorder: THREE.LineSegments;
  private readonly borderMaterial: THREE.LineBasicMaterial;

  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3();
  private readonly dummyColor = new THREE.Color();

  private currentYaw = 0;
  private currentPitch = 0;
  private elapsedTime = 0;
  private portalOpacity = 0;
  private quality: QualityTier = 'medium';
  private width = 1280;
  private height = 720;
  private lastScissor: { x: number; y: number; w: number; h: number } | null = null;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement, initialQuality: QualityTier = 'medium') {
    this.quality = initialQuality;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 16 / 9, 0.1, 40);
    this.camera.position.set(0, 0, CAMERA_Z);

    // Cinematic three-point voxel lighting
    const hemiLight = new THREE.HemisphereLight('#dff1ff', '#1e293b', 1.1);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff8ed', 1.9);
    keyLight.position.set(2.8, 3.6, 4.5);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.95);
    rimLight.position.set(-3.4, 1.5, -2.5);
    this.scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight('#34d399', 0.4);
    fillLight.position.set(0, -3, 2);
    this.scene.add(fillLight);

    // Portal group holds backdrop + crisp glowing border inside the user's hand frame
    this.portalGroup = new THREE.Group();
    this.portalGroup.visible = false;
    this.scene.add(this.portalGroup);

    this.portalTexture = createPortalBackdropTexture();
    this.portalMaterial = new THREE.MeshBasicMaterial({
      map: this.portalTexture,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.portalPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.portalMaterial);
    this.portalPlane.position.set(0, 0, -0.35);
    this.portalGroup.add(this.portalPlane);

    const borderGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1));
    this.borderMaterial = new THREE.LineBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.9,
    });
    this.portalBorder = new THREE.LineSegments(borderGeo, this.borderMaterial);
    this.portalBorder.position.set(0, 0, 0.05);
    this.portalGroup.add(this.portalBorder);

    // Pre-allocated InstancedMesh for thousands of 3D voxels in 1 draw call
    this.voxelGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.blockTexture = createVoxelBlockTexture();
    this.voxelMaterial = createVoxelMaterial(this.blockTexture);
    this.voxelMesh = new THREE.InstancedMesh(this.voxelGeometry, this.voxelMaterial, MAX_VOXEL_INSTANCES);
    this.voxelMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.voxelMesh.count = 0;
    this.voxelMesh.frustumCulled = false;

    // Initialize instanceColor buffer upfront
    const initColor = new THREE.Color('#ffffff');
    for (let i = 0; i < MAX_VOXEL_INSTANCES; i++) {
      this.voxelMesh.setColorAt(i, initColor);
    }
    if (this.voxelMesh.instanceColor) {
      this.voxelMesh.instanceColor.needsUpdate = true;
    }

    this.portalGroup.add(this.voxelMesh);
    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
  }

  public setQuality(quality: QualityTier): void {
    this.quality = quality;
    this.resize(this.width, this.height);
  }

  public resize(width: number, height: number): void {
    if (this.disposed || width <= 0 || height <= 0) {
      return;
    }
    this.width = width;
    this.height = height;
    const dpr = Math.min(window.devicePixelRatio || 1, QUALITY_PRESETS[this.quality].dprCap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  public renderFrame(
    videoWidth: number,
    videoHeight: number,
    gesture: GestureFrameResult,
    voxelData: VoxelBuildResult | null,
    dtSeconds: number,
  ): void {
    if (this.disposed) {
      return;
    }

    const shouldShow = gesture.isLocked && gesture.rect !== null;
    const targetOpacity = shouldShow ? 1 : 0;
    const fadeSpeed = shouldShow ? 10 : 5;
    this.portalOpacity += (targetOpacity - this.portalOpacity) * Math.min(1, dtSeconds * fadeSpeed);

    if (this.portalOpacity < 0.02 || !gesture.rect) {
      this.portalGroup.visible = false;
      this.renderer.setScissorTest(false);
      this.renderer.clear();
      return;
    }

    this.portalGroup.visible = true;
    this.portalMaterial.opacity = 0.86 * this.portalOpacity;
    this.borderMaterial.opacity = (gesture.detected ? 0.95 : 0.45) * this.portalOpacity;
    this.borderMaterial.color.set(gesture.detected ? '#38bdf8' : '#f59e0b');

    const preset = QUALITY_PRESETS[this.quality];
    const crop = computeCoverCropMetrics(videoWidth, videoHeight, this.width, this.height);
    const viewportRect: NormalizedRect = mapVideoRectToViewport(gesture.rect, crop);

    const worldTransform = computeWorldFrameTransform(
      viewportRect,
      preset.gridCols,
      preset.gridRows,
      CAMERA_FOV,
      this.camera.aspect,
      CAMERA_Z,
      voxelData?.personCenterX ?? 0.5,
      voxelData?.personCenterY ?? 0.5,
    );

    // Position the AR portal centered inside the user's hand-formed rectangle
    this.portalGroup.position.set(worldTransform.centerX, worldTransform.centerY, 0);
    this.portalPlane.scale.set(worldTransform.worldWidth * 0.99, worldTransform.worldHeight * 0.99, 1);
    this.portalBorder.scale.set(worldTransform.worldWidth * 0.985, worldTransform.worldHeight * 0.985, 1);

    // Smooth interactive 3D yaw & pitch parallax + gentle idle depth sway so cube side faces read clearly
    this.elapsedTime += dtSeconds;
    const idleYaw = Math.sin(this.elapsedTime * 1.0) * 0.18;
    const idleBobY = Math.sin(this.elapsedTime * 1.6) * worldTransform.voxelSize * 0.22;
    const rotLerp = Math.min(1, dtSeconds * 8);
    this.currentYaw += (worldTransform.yawRadians + idleYaw - this.currentYaw) * rotLerp;
    this.currentPitch += (worldTransform.pitchRadians - this.currentPitch) * rotLerp;

    this.voxelMesh.rotation.set(this.currentPitch, this.currentYaw, 0);
    this.voxelMesh.position.set(0, idleBobY, 0);

    if (voxelData && voxelData.count > 0) {
      const count = Math.min(voxelData.count, MAX_VOXEL_INSTANCES);
      const vs = worldTransform.voxelSize;

      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        this.dummyPos.set(
          voxelData.positions[idx] * vs,
          voxelData.positions[idx + 1] * vs,
          voxelData.positions[idx + 2] * vs,
        );
        this.dummyScale.set(
          voxelData.scales[idx] * vs,
          voxelData.scales[idx + 1] * vs,
          voxelData.scales[idx + 2] * vs,
        );
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.voxelMesh.setMatrixAt(i, this.dummyMatrix);

        this.dummyColor.setRGB(
          voxelData.colors[idx],
          voxelData.colors[idx + 1],
          voxelData.colors[idx + 2],
        );
        this.voxelMesh.setColorAt(i, this.dummyColor);
      }

      this.voxelMesh.count = count;
      this.voxelMesh.instanceMatrix.needsUpdate = true;
      if (this.voxelMesh.instanceColor) {
        this.voxelMesh.instanceColor.needsUpdate = true;
      }
    } else {
      this.voxelMesh.count = 0;
    }

    // Clip WebGL rendering strictly inside the hand-formed portal rectangle
    const scissorX = Math.max(0, Math.floor(viewportRect.x * this.width));
    const scissorW = Math.max(1, Math.ceil(viewportRect.width * this.width));
    const scissorH = Math.max(1, Math.ceil(viewportRect.height * this.height));
    const scissorY = Math.max(0, Math.floor((1 - (viewportRect.y + viewportRect.height)) * this.height));

    this.lastScissor = { x: scissorX, y: scissorY, w: scissorW, h: scissorH };
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(scissorX, scissorY, scissorW, scissorH);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setScissorTest(false);
  }

  public forceRenderLastFrame(): void {
    if (this.disposed || !this.portalGroup.visible || !this.lastScissor) {
      return;
    }
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(this.lastScissor.x, this.lastScissor.y, this.lastScissor.w, this.lastScissor.h);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setScissorTest(false);
  }

  /**
   * Composites the mirrored live camera video + WebGL 3D voxel portal + glowing HUD corners
   * onto a 2D target canvas for PNG screenshot and MediaRecorder video export.
   */
  public drawCompositeFrame(
    targetCanvas: HTMLCanvasElement,
    video: HTMLVideoElement,
    mirrored: boolean,
    gesture: GestureFrameResult,
  ): void {
    const ctx = targetCanvas.getContext('2d');
    if (!ctx || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }

    const outW = targetCanvas.width;
    const outH = targetCanvas.height;
    const crop = computeCoverCropMetrics(video.videoWidth, video.videoHeight, outW, outH);

    const sx = crop.offsetX * video.videoWidth;
    const sy = crop.offsetY * video.videoHeight;
    const sw = crop.scaleX * video.videoWidth;
    const sh = crop.scaleY * video.videoHeight;

    ctx.save();
    if (mirrored) {
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
    ctx.restore();

    // Draw the WebGL 3D voxel portal overlay on top
    ctx.drawImage(this.canvas, 0, 0, outW, outH);

    // Draw crisp corner viewfinder brackets when framing rectangle is active
    if (gesture.isLocked && gesture.rect) {
      const viewCrop = computeCoverCropMetrics(video.videoWidth, video.videoHeight, this.width, this.height);
      const vpRect = mapVideoRectToViewport(gesture.rect, viewCrop);
      const rx = vpRect.x * outW;
      const ry = vpRect.y * outH;
      const rw = vpRect.width * outW;
      const rh = vpRect.height * outH;
      const corner = Math.max(14, Math.min(rw, rh) * 0.14);

      ctx.save();
      ctx.strokeStyle = gesture.detected ? '#38bdf8' : '#f59e0b';
      ctx.lineWidth = Math.max(3, outW * 0.003);
      ctx.lineCap = 'square';

      // Top-left
      ctx.beginPath();
      ctx.moveTo(rx, ry + corner);
      ctx.lineTo(rx, ry);
      ctx.lineTo(rx + corner, ry);
      // Top-right
      ctx.moveTo(rx + rw - corner, ry);
      ctx.lineTo(rx + rw, ry);
      ctx.lineTo(rx + rw, ry + corner);
      // Bottom-left
      ctx.moveTo(rx, ry + rh - corner);
      ctx.lineTo(rx, ry + rh);
      ctx.lineTo(rx + corner, ry + rh);
      // Bottom-right
      ctx.moveTo(rx + rw - corner, ry + rh);
      ctx.lineTo(rx + rw, ry + rh);
      ctx.lineTo(rx + rw, ry + rh - corner);
      ctx.stroke();
      ctx.restore();
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.voxelGeometry.dispose();
    this.blockTexture.dispose();
    this.voxelMaterial.dispose();
    this.portalPlane.geometry.dispose();
    this.portalTexture.dispose();
    this.portalMaterial.dispose();
    this.portalBorder.geometry.dispose();
    this.borderMaterial.dispose();
    this.renderer.dispose();
  }
}
