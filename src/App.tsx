import { ARViewport } from './components/ARViewport';
import { CameraErrorScreen } from './components/CameraErrorScreen';
import { ControlDock } from './components/ControlDock';
import { ExportPreviewModal } from './components/ExportPreviewModal';
import { GestureGuideOverlay } from './components/GestureGuideOverlay';
import { InitializationOverlay } from './components/InitializationOverlay';
import { LandingScreen } from './components/LandingScreen';
import { PermissionModal } from './components/PermissionModal';
import { StatusBar } from './components/StatusBar';
import { TrackingLostOverlay } from './components/TrackingLostOverlay';
import { triggerArtifactDownload } from './export/screenshotCapture';
import { usePixelFrameSession } from './hooks/usePixelFrameSession';

export function App() {
  const {
    state,
    videoRef,
    webglCanvasRef,
    hudCanvasRef,
    startExperience,
    switchCamera,
    setQuality,
    toggleMirror,
    toggleAudio,
    captureScreenshot,
    toggleRecording,
    dismissArtifact,
    dismissGuideHints,
    resetExperience,
  } = usePixelFrameSession();

  const isStageMounted = state.phase !== 'landing';
  const showControls =
    state.phase === 'awaiting_gesture' ||
    state.phase === 'active' ||
    state.phase === 'tracking_lost';

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {state.phase === 'landing' && <LandingScreen onStart={() => void startExperience()} />}

      {/* Keep ARViewport mounted whenever session is active so video & WebGL refs exist */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          visibility: isStageMounted ? 'visible' : 'hidden',
          pointerEvents: isStageMounted ? 'auto' : 'none',
        }}
      >
        <ARViewport
          videoRef={videoRef}
          webglCanvasRef={webglCanvasRef}
          hudCanvasRef={hudCanvasRef}
          mirrored={state.mirrored}
        />

        {showControls && (
          <>
            <StatusBar
              phase={state.phase}
              gesture={state.gesture}
              metrics={state.metrics}
              recording={state.recording}
            />

            {state.phase === 'awaiting_gesture' && state.showGuideHints && (
              <GestureGuideOverlay
                handCount={state.gesture.handCount}
                onDismiss={dismissGuideHints}
              />
            )}

            {state.phase === 'tracking_lost' && <TrackingLostOverlay />}

            <ControlDock
              quality={state.quality}
              mirrored={state.mirrored}
              canSwitchCamera={state.availableCameras.length > 1 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)}
              recording={state.recording}
              onSwitchCamera={() => void switchCamera()}
              onToggleMirror={toggleMirror}
              onChangeQuality={setQuality}
              onToggleAudio={toggleAudio}
              onCaptureScreenshot={() => void captureScreenshot()}
              onToggleRecording={() => void toggleRecording()}
              onReset={resetExperience}
            />
          </>
        )}

        {state.phase === 'requesting_permission' && (
          <PermissionModal onCancel={resetExperience} />
        )}

        {state.phase === 'initializing' && (
          <InitializationOverlay progress={state.initProgress} label={state.initLabel} />
        )}

        {state.phase === 'camera_error' && state.cameraError && (
          <CameraErrorScreen
            error={state.cameraError}
            onRetry={() => void startExperience()}
            onBack={resetExperience}
          />
        )}

        {state.exportArtifact && (
          <ExportPreviewModal
            artifact={state.exportArtifact}
            onDownload={triggerArtifactDownload}
            onClose={dismissArtifact}
          />
        )}
      </div>
    </div>
  );
}

export default App;
