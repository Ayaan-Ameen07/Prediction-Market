"""Read the engine's fills in sequence order. Use the team's average-cost model."""
import json
import sys
from collections import defaultdict
from datetime import datetime, timezone

from positions import Trade, reconstruct_positions, settle_positions
from scoring import score_closed_lots
from reputation import calculate_reputation


def utc(ms):
    return datetime.fromtimestamp(ms / 1000, timezone.utc)


def scores(data):
    trades = [
        Trade(str(f["u"]), str(f["m"]), "YES" if f["yes"] else "NO",
              "BUY" if f["buy"] else "SELL", f["price"], f["q"], utc(f["time"]))
        for f in data["fills"] if f["u"] > 2
    ]
    closed, opened = reconstruct_positions(trades)
    for event in data["settlements"]:
        result = {str(event["m"]): "YES" if event["yes"] else "NO"}
        paid, opened = settle_positions(opened, result, utc(event["time"]))
        closed.extend(paid)
    by_user = defaultdict(list)
    for lot in score_closed_lots(closed):
        by_user[lot["user_id"]].append(lot)
    at = max([utc(data["time"])] + [lot["closed_at"] for lot in closed])
    return {user: calculate_reputation(lots, at) for user, lots in by_user.items()}


if __name__ == "__main__":
    print(json.dumps(scores(json.load(sys.stdin)), allow_nan=False))
