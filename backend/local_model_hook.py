"""Future PyTorch CNN/ViT local model integration hook.

Currently disabled by default so the app uses ZERO local GPU / VRAM while
your CNN/ViT training is running.

Once training finishes, you can load your `.pt` / `.pth` checkpoint here and
combine its calibrated HAM10000 probabilities with the LLM/VLM explanation
in `backend/main.py`.
"""

from __future__ import annotations

from typing import Any


class LocalSkinModelHook:
    """Placeholder interface for future CNN/ViT inference."""

    def __init__(self, checkpoint_path: str | None = None) -> None:
        self.checkpoint_path = checkpoint_path
        self.enabled = False

    def predict(self, image_bytes: bytes) -> dict[str, Any] | None:
        """Return HAM10000 class probabilities from a local CNN/ViT model.

        Expected return format once implemented:
        {
            "primary_class": "MEL",
            "probabilities": {
                "MEL": 72.4, "NV": 14.1, "BCC": 5.3,
                "AKIEC": 3.2, "BKL": 2.8, "DF": 1.2, "VASC": 1.0
            },
            "model_name": "ConvNeXt-ViT-Ensemble"
        }
        """
        if not self.enabled:
            return None

        # Example future implementation (keep torch import lazy inside predict/load):
        # import torch
        # from PIL import Image
        # ...
        raise NotImplementedError("Local CNN/ViT hook is not configured yet.")


local_model_hook = LocalSkinModelHook()
