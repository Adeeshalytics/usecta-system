"""Core pricing business logic: bid price build-up and historical comparison."""


def calculate_bid_price(
    supplier_price: float,
    exchange_rate: float,  # supplier currency -> LKR
    freight_lkr: float = 0.0,
    customs_duty_pct: float = 0.0,
    agent_margin_pct: float = 15.0,
) -> dict:
    """Build up a final LKR bid price from a supplier quote."""
    supplier_price_lkr = supplier_price * exchange_rate
    landed_cost = supplier_price_lkr + freight_lkr
    landed_cost_with_duty = landed_cost * (1 + customs_duty_pct / 100)
    bid_price = landed_cost_with_duty * (1 + agent_margin_pct / 100)
    margin_amount = bid_price - landed_cost_with_duty
    return {
        "supplier_price_lkr": round(supplier_price_lkr, 2),
        "freight_lkr": round(freight_lkr, 2),
        "landed_cost_lkr": round(landed_cost, 2),
        "customs_duty_lkr": round(landed_cost * customs_duty_pct / 100, 2),
        "landed_with_duty_lkr": round(landed_cost_with_duty, 2),
        "margin_amount_lkr": round(margin_amount, 2),
        "bid_price_lkr": round(bid_price, 2),
    }


def price_vs_historical(bid_price: float, historical_lowest: float | None) -> dict:
    """Traffic-light comparison of a bid price against the historical lowest."""
    if not historical_lowest:
        return {"status": "no_history", "diff_pct": None}
    diff_pct = ((bid_price - historical_lowest) / historical_lowest) * 100
    if diff_pct <= 0:
        status = "green"  # at or below historical lowest — very competitive
    elif diff_pct <= 10:
        status = "amber"  # within 10% above — still viable
    else:
        status = "red"  # more than 10% above — risky
    return {"status": status, "diff_pct": round(diff_pct, 2)}
