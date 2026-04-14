from __future__ import annotations

from typing import Dict


def build_maintenance_plan(rul: float) -> Dict[str, object]:
    """Generate maintenance recommendation using predicted RUL."""
    rul_value = max(0, int(round(rul)))

    if rul_value <= 20:
        priority = "high"
        recommended_cycle = max(1, rul_value)
    elif rul_value <= 60:
        priority = "medium"
        recommended_cycle = max(10, rul_value - 5)
    else:
        priority = "low"
        recommended_cycle = max(30, rul_value - 15)

    return {
        "recommended_cycle": recommended_cycle,
        "priority": priority,
    }
