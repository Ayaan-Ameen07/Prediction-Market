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
    resolved = set()
    for event in data["settlements"]:
        resolved.add(str(event["m"]))
        result = {str(event["m"]): "YES" if event["yes"] else "NO"}
        paid, opened = settle_positions(opened, result, utc(event["time"]))
        closed.extend(paid)
    by_user = defaultdict(list)
    for lot in score_closed_lots(closed):
        by_user[lot["user_id"]].append(lot)
    at = max([utc(data["time"])] + [lot["closed_at"] for lot in closed])
    results = {}
    for user, lots in by_user.items():
        # One resolved contract counts once even after partial exits or
        # trading both sides. A profitable early sale can score before expiry.
        traded = {lot["market_id"] for lot in lots}
        by_asset = defaultdict(list)
        for lot in lots:
            asset = data.get("assets", {}).get(lot["market_id"])
            if asset:
                by_asset[asset].append(lot)
        recent = sorted(lots, key=lambda lot: lot["closed_at"], reverse=True)[:8]
        results[user] = {
            **calculate_reputation(lots, at),
            "resolved_markets": len(traded & resolved),
            "by_asset": {
                asset: {
                    **calculate_reputation(group, at),
                    "resolved_markets": len({lot["market_id"] for lot in group} & resolved),
                }
                for asset, group in by_asset.items()
            },
            "recent": [
                {"m": int(lot["market_id"]), "side": lot["side"],
                 "quantity": lot["quantity"], "reason": lot["close_reason"],
                 "edge": lot["realized_edge_ticks"], "time": lot["closed_at"].isoformat()}
                for lot in recent
            ],
        }
    return results


if __name__ == "__main__":
    print(json.dumps(scores(json.load(sys.stdin)), allow_nan=False))
