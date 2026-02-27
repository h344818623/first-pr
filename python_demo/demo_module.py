"""Core logic for the standalone Python demo."""

from dataclasses import dataclass
from datetime import datetime


@dataclass
class DemoConfig:
    """Runtime configuration for the demo."""

    name: str = "World"
    repeat: int = 1


def build_messages(config: DemoConfig) -> list[str]:
    """Build greeting messages based on the given config."""

    repeat = max(1, config.repeat)
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    return [
        f"[{timestamp}] Hello, {config.name}! This is Python demo #{index + 1}."
        for index in range(repeat)
    ]
