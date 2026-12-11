from __future__ import annotations

from dataclasses import dataclass

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import core, vision

from pixelframe.gesture import FramingGestureTracker, GestureState, Point2D
from pixelframe.models import ModelPaths


@dataclass(frozen=True)
class FaceKeypoints:
    left_eye: Point2D
    right_eye: Point2D
    mouth: Point2D


@dataclass
class VisionResult:
    gesture: GestureState
    person_mask: np.ndarray  # float32 (H_ana, W_ana) in [0..1]
    face: FaceKeypoints | None


class VisionPipeline:
    """Runs MediaPipe HandLandmarker, ImageSegmenter, and FaceDetector in VIDEO mode."""

    def __init__(
        self,
        model_paths: ModelPaths,
        analysis_width: int = 256,
        analysis_height: int = 192,
        mask_alpha: float = 0.6,
    ) -> None:
        self.analysis_width = analysis_width
        self.analysis_height = analysis_height
        self.mask_alpha = mask_alpha
        self._last_ts_ms = -1
        self._smoothed_mask: np.ndarray | None = None
        self._gesture_tracker = FramingGestureTracker()

        hand_opts = vision.HandLandmarkerOptions(
            base_options=core.base_options.BaseOptions(
                model_asset_path=str(model_paths.hand_landmarker)
            ),
            running_mode=vision.RunningMode.VIDEO,
            num_hands=2,
            min_hand_detection_confidence=0.45,
            min_hand_presence_confidence=0.45,
            min_tracking_confidence=0.45,
        )
        self._hand_landmarker = vision.HandLandmarker.create_from_options(hand_opts)

        seg_opts = vision.ImageSegmenterOptions(
            base_options=core.base_options.BaseOptions(
                model_asset_path=str(model_paths.selfie_segmenter)
            ),
            running_mode=vision.RunningMode.VIDEO,
            output_confidence_masks=True,
            output_category_mask=False,
        )
        self._segmenter = vision.ImageSegmenter.create_from_options(seg_opts)

        face_opts = vision.FaceDetectorOptions(
            base_options=core.base_options.BaseOptions(
                model_asset_path=str(model_paths.face_detector)
            ),
            running_mode=vision.RunningMode.VIDEO,
            min_detection_confidence=0.5,
        )
        self._face_detector = vision.FaceDetector.create_from_options(face_opts)

    def process_bgr(self, frame_bgr: np.ndarray, timestamp_ms: float) -> VisionResult:
        ts_int = max(self._last_ts_ms + 1, int(round(timestamp_ms)))
        self._last_ts_ms = ts_int

        small_bgr = cv2.resize(
            frame_bgr,
            (self.analysis_width, self.analysis_height),
            interpolation=cv2.INTER_AREA,
        )
        rgb = np.ascontiguousarray(cv2.cvtColor(small_bgr, cv2.COLOR_BGR2RGB))
        mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)

        # 1. Hand landmarks & framing gesture
        hand_res = self._hand_landmarker.detect_for_video(mp_img, ts_int)
        hands: list[list[Point2D]] = []
        for lm_list in hand_res.hand_landmarks or []:
            hands.append([Point2D(pt.x, pt.y) for pt in lm_list])
        gesture = self._gesture_tracker.update(hands, float(ts_int))

        # 2. Person segmentation mask (temporally smoothed)
        seg_res = self._segmenter.segment_for_video(mp_img, ts_int)
        if seg_res.confidence_masks:
            raw_mask = seg_res.confidence_masks[0].numpy_view().astype(np.float32, copy=False)
            if raw_mask.ndim == 3:
                raw_mask = raw_mask[:, :, 0]
            if (
                raw_mask.shape[0] != self.analysis_height
                or raw_mask.shape[1] != self.analysis_width
            ):
                raw_mask = cv2.resize(
                    raw_mask,
                    (self.analysis_width, self.analysis_height),
                    interpolation=cv2.INTER_LINEAR,
                )
            if self._smoothed_mask is None or self._smoothed_mask.shape != raw_mask.shape:
                self._smoothed_mask = raw_mask.copy()
            else:
                self._smoothed_mask = (
                    self.mask_alpha * raw_mask + (1.0 - self.mask_alpha) * self._smoothed_mask
                )
            mask = self._smoothed_mask
        else:
            mask = np.zeros((self.analysis_height, self.analysis_width), dtype=np.float32)

        # 3. Face keypoints for Minecraft-aligned eyes/mouth
        face_res = self._face_detector.detect_for_video(mp_img, ts_int)
        face: FaceKeypoints | None = None
        if face_res.detections:
            kps = face_res.detections[0].keypoints
            if kps and len(kps) >= 4:
                # BlazeFace keypoints: 0=right_eye, 1=left_eye, 2=nose_tip, 3=mouth_center
                eye_a = Point2D(kps[0].x, kps[0].y)
                eye_b = Point2D(kps[1].x, kps[1].y)
                left_eye, right_eye = (eye_a, eye_b) if eye_a.x <= eye_b.x else (eye_b, eye_a)
                face = FaceKeypoints(
                    left_eye=left_eye,
                    right_eye=right_eye,
                    mouth=Point2D(kps[3].x, kps[3].y),
                )

        return VisionResult(gesture=gesture, person_mask=mask, face=face)

    def close(self) -> None:
        self._hand_landmarker.close()
        self._segmenter.close()
        self._face_detector.close()
