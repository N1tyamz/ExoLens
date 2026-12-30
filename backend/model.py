"""
ExoLens PyTorch 1D Convolutional Neural Network for Exoplanet Transit Detection.

Architecture:
- Accepts 1D phase-folded, baseline-normalized light curves of shape (batch, 1, seq_len).
- Uses multi-layer Conv1d -> BatchNorm1d -> ReLU -> MaxPool1d blocks followed by
  AdaptiveAvgPool1d -> Flatten -> Fully Connected classification head.
- Includes Focal Loss to address severe astrophysical class imbalance (~1 in 136 stars
  exhibits a detectable transiting exoplanet).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Optional, Tuple

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

INPUT_LENGTH = 201
DEFAULT_CHECKPOINT_PATH = Path(__file__).parent / "checkpoints" / "exoplanet_cnn.pt"
DEFAULT_METRICS_PATH = Path(__file__).parent / "checkpoints" / "metrics.json"


class FocalLoss(nn.Module):
    """Binary Focal Loss with logits for severely imbalanced transit datasets.

    FL(p_t) = -alpha_t * (1 - p_t)^gamma * log(p_t)
    """

    def __init__(
        self,
        alpha: float = 0.75,
        gamma: float = 2.0,
        pos_weight: Optional[torch.Tensor] = None,
        reduction: str = "mean",
    ) -> None:
        super().__init__()
        self.alpha = alpha
        self.gamma = gamma
        self.pos_weight = pos_weight
        self.reduction = reduction

    def forward(self, logits: torch.Tensor, targets: torch.Tensor) -> torch.Tensor:
        targets = targets.float()
        bce_loss = F.binary_cross_entropy_with_logits(
            logits,
            targets,
            pos_weight=self.pos_weight,
            reduction="none",
        )
        probs = torch.sigmoid(logits)
        pt = targets * probs + (1.0 - targets) * (1.0 - probs)
        alpha_t = targets * self.alpha + (1.0 - targets) * (1.0 - self.alpha)
        focal_weight = alpha_t * ((1.0 - pt).clamp(min=1e-6) ** self.gamma)
        loss = focal_weight * bce_loss

        if self.reduction == "mean":
            return loss.mean()
        if self.reduction == "sum":
            return loss.sum()
        return loss


class ExoplanetTransitCNN(nn.Module):
    """1D-CNN classifier for detecting U-shaped planetary transit signatures.

    Input shape: (batch_size, 1, seq_len) — phase-folded flux centered on transit dip.
    Output shape: (batch_size,) — raw logit for planetary transit presence.
    """

    def __init__(self, in_channels: int = 1, dropout: float = 0.25) -> None:
        super().__init__()

        self.conv_block1 = nn.Sequential(
            nn.Conv1d(in_channels, 16, kernel_size=5, padding=2),
            nn.BatchNorm1d(16),
            nn.ReLU(inplace=True),
            nn.MaxPool1d(kernel_size=2),
        )

        self.conv_block2 = nn.Sequential(
            nn.Conv1d(16, 32, kernel_size=5, padding=2),
            nn.BatchNorm1d(32),
            nn.ReLU(inplace=True),
            nn.MaxPool1d(kernel_size=2),
        )

        self.conv_block3 = nn.Sequential(
            nn.Conv1d(32, 64, kernel_size=3, padding=1),
            nn.BatchNorm1d(64),
            nn.ReLU(inplace=True),
        )

        self.global_pool = nn.AdaptiveAvgPool1d(8)
        self.flatten = nn.Flatten()

        self.classifier = nn.Sequential(
            nn.Linear(64 * 8, 64),
            nn.ReLU(inplace=True),
            nn.Dropout(p=dropout),
            nn.Linear(64, 1),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = self.conv_block1(x)
        x = self.conv_block2(x)
        x = self.conv_block3(x)
        x = self.global_pool(x)
        x = self.flatten(x)
        logits = self.classifier(x).squeeze(-1)
        return logits

    def predict_proba(self, x: torch.Tensor) -> torch.Tensor:
        self.eval()
        with torch.no_grad():
            return torch.sigmoid(self.forward(x))


def save_checkpoint(
    model: ExoplanetTransitCNN,
    checkpoint_path: Path = DEFAULT_CHECKPOINT_PATH,
    metrics: Optional[dict] = None,
) -> Path:
    checkpoint_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "model_state_dict": model.state_dict(),
        "input_length": INPUT_LENGTH,
        "architecture": "ExoplanetTransitCNN-v1",
        "metrics": metrics or {},
    }
    torch.save(payload, checkpoint_path)
    if metrics is not None:
        metrics_path = checkpoint_path.parent / "metrics.json"
        metrics_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    return checkpoint_path


def load_model(
    checkpoint_path: Path = DEFAULT_CHECKPOINT_PATH,
    device: Optional[torch.device] = None,
) -> Tuple[ExoplanetTransitCNN, dict]:
    if device is None:
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    model = ExoplanetTransitCNN(in_channels=1).to(device)
    metadata: dict = {"loaded_from_checkpoint": False, "architecture": "ExoplanetTransitCNN-v1"}

    if checkpoint_path.exists():
        payload = torch.load(checkpoint_path, map_location=device, weights_only=True)
        model.load_state_dict(payload["model_state_dict"])
        metadata["loaded_from_checkpoint"] = True
        metadata["checkpoint_path"] = str(checkpoint_path)
        metadata["metrics"] = payload.get("metrics", {})
    else:
        metrics_path = checkpoint_path.parent / "metrics.json"
        if metrics_path.exists():
            metadata["metrics"] = json.loads(metrics_path.read_text(encoding="utf-8"))

    model.eval()
    return model, metadata


def infer_transit_probability(
    model: ExoplanetTransitCNN,
    normalized_folded_curve: np.ndarray,
    device: Optional[torch.device] = None,
) -> float:
    """Run 1D-CNN inference on a single normalized phase-folded flux array.

    Returns probability in [0.0, 1.0].
    """
    if device is None:
        device = next(model.parameters()).device

    arr = np.asarray(normalized_folded_curve, dtype=np.float32)
    if arr.shape[0] != INPUT_LENGTH:
        x_old = np.linspace(0.0, 1.0, arr.shape[0])
        x_new = np.linspace(0.0, 1.0, INPUT_LENGTH)
        arr = np.interp(x_new, x_old, arr).astype(np.float32)

    tensor = torch.from_numpy(arr).unsqueeze(0).unsqueeze(0).to(device)
    model.eval()
    with torch.no_grad():
        logit = model(tensor)
        prob = float(torch.sigmoid(logit).item())
    return float(np.clip(prob, 0.0, 1.0))
