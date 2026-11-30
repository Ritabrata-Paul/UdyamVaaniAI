from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from math import ceil
from zoneinfo import ZoneInfo

ZERO = Decimal(0)


def dec(value):
    return Decimal(str(value or 0))


def rounded(value):
    return float(dec(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def model(snapshot, extra=0, days=7):
    today = date.fromisoformat(snapshot["today"])
    created = snapshot["shop"]["created_at"]
    started = datetime.fromisoformat(created).astimezone(ZoneInfo("Asia/Kolkata")).date() if len(created) > 10 else date.fromisoformat(created)
    age = max(0, (today - started).days)
    history_days = min(14, age + 6) if snapshot["shop"]["is_demo"] else min(14, age)
    daily = {date.fromisoformat(row["day"]): row for row in snapshot["daily"]}
    history = [daily.get(today - timedelta(days=i), {}) for i in range(1, history_days + 1)]
    sale_rate = sum((dec(row.get("paid_sales")) for row in history), ZERO) / max(1, history_days)
    expense_rate = sum((dec(row.get("expenses")) for row in history), ZERO) / max(1, history_days)

    schedule = {}
    credit = supplier = ZERO
    upcoming_bills = False
    for bill in snapshot["balances"]:
        value = dec(bill["outstanding"])
        if bill["side"] == "customer":
            credit += value
        else:
            supplier += value
        if bill["due_on"]:
            due = max(today + timedelta(days=1), date.fromisoformat(bill["due_on"]))
            schedule[due] = schedule.get(due, ZERO) + (value if bill["side"] == "customer" else -value)
            upcoming_bills |= bill["side"] == "supplier" and due <= today + timedelta(days=days)

    cash = dec(snapshot["cash"])
    running = cash
    points = [{"day": today.isoformat(), "balance": rounded(cash), "scenario": rounded(cash - dec(extra))}]
    for offset in range(1, days + 1):
        day = today + timedelta(days=offset)
        running += sale_rate - expense_rate + schedule.get(day, ZERO)
        points.append({"day": day.isoformat(), "balance": rounded(running), "scenario": rounded(running - dec(extra))})
    minimum = min(point["balance"] for point in points)
    alerts = []
    if minimum < 0:
        short = next(point for point in points if point["balance"] == minimum)
        alerts.append({"kind": "cash", "title": "Cash flow warning", "detail": f"Balance may fall to −₹{abs(minimum):,.0f} on {date.fromisoformat(short['day']):%d %b}.",
                       "context": {"type": "shortage", "amount": minimum, "day": short["day"]}})
    elif upcoming_bills and dec(minimum) < cash / 2:
        low_day = next(point["day"] for point in points if point["balance"] == minimum)
        alerts.append({"kind": "cash", "title": "Cash buffer narrows", "detail": f"Projected balance falls to ₹{minimum:,.0f} on {date.fromisoformat(low_day):%d %b}.",
                       "context": {"type": "buffer", "amount": minimum, "day": low_day}})

    inventory = []
    for p in snapshot["products"]:
        rate = dec(snapshot["demand"].get(p["id"])) / max(1, history_days)
        stock = dec(p["stock"])
        point = max(dec(p["threshold"]), rate * p["lead_days"])
        coverage = rounded(stock / rate) if rate else None
        reorder = ceil(max(ZERO, point + rate * 2 - stock)) if stock <= point else 0
        inventory.append({**p, "coverage": coverage, "reorder_point": rounded(point), "reorder_quantity": reorder, "low": stock <= point})
        if stock <= point:
            detail = f"{stock:g} {p['unit']} remaining"
            if coverage is not None:
                detail += f" · about {coverage:g} days of stock"
            alerts.append({"kind": "stock", "title": f"{p['name']} running low", "detail": detail,
                           "context": {"type": "stock", "product": p["name"], "stock": float(stock), "unit": p["unit"], "coverage": coverage}})

    current = daily.get(today, {})
    previous = daily.get(today - timedelta(days=1), {})
    sales = dec(current.get("sales"))
    profit = sales - dec(current.get("cogs")) - dec(current.get("expenses"))
    previous_sales = dec(previous.get("sales"))
    trend = []
    for n in reversed(range(31)):
        day = today - timedelta(days=n)
        row = daily.get(day, {})
        trend.append({
            "day": day.isoformat(), "sales": rounded(row.get("sales")),
            "profit": rounded(dec(row.get("sales")) - dec(row.get("cogs")) - dec(row.get("expenses"))),
        })
    return {
        "shop": snapshot["shop"],
        "today": today.isoformat(), "products": inventory,
        "entries": snapshot["entries"], "balances": snapshot["balances"], "alerts": alerts,
        "trend": trend,
        "metrics": {"sales": rounded(sales), "profit": rounded(profit), "cash": rounded(cash),
                    "credit": rounded(credit), "supplier": rounded(supplier),
                    "sales_change": rounded(100 * (sales - previous_sales) / previous_sales) if previous_sales else None,
                    "expenses": rounded(current.get("expenses"))},
        "forecast": {"points": points, "days": days, "cash_sales_per_day": rounded(sale_rate),
                     "expenses_per_day": rounded(expense_rate), "history_days": history_days,
                     "minimum": minimum, "scenario_minimum": min(point["scenario"] for point in points),
                     "closing": points[-1]["balance"], "scenario_closing": points[-1]["scenario"],
                     "extra": rounded(extra)},
    }

