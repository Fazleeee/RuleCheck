from __future__ import annotations

from dataclasses import dataclass
import math

import numpy as np
import pandas as pd

from app.schemas import (
    BacktestMetrics,
    BacktestRequest,
    BacktestResponse,
    CandleItem,
    EquityPoint,
    ExitReasonLiteral,
    TradeRecord,
)
from app.services.rule_evaluator import evaluate_rules


@dataclass
class _OpenPosition:
    entry_bar_idx: int
    entry_time: int
    entry_price: float
    quantity: float
    allocated_cash: float


def _close_trade(
    pos: _OpenPosition,
    exit_bar_idx: int,
    exit_time: int,
    exit_price: float,
    fee_rate: float,
    reason: ExitReasonLiteral,
) -> tuple[float, TradeRecord]:
    net_proceeds = pos.quantity * exit_price * (1.0 - fee_rate)
    pnl_amount = net_proceeds - pos.allocated_cash
    pnl_pct = (pnl_amount / pos.allocated_cash) * 100.0 if pos.allocated_cash > 0.0 else 0.0
    record = TradeRecord(
        entry_time=pos.entry_time,
        exit_time=exit_time,
        entry_price=pos.entry_price,
        exit_price=exit_price,
        quantity=pos.quantity,
        pnl_amount=pnl_amount,
        pnl_pct=pnl_pct,
        duration_bars=exit_bar_idx - pos.entry_bar_idx,
        exit_reason=reason,
    )
    return net_proceeds, record


def run_backtest(df: pd.DataFrame, req: BacktestRequest) -> BacktestResponse:
    """Execute Spot Long-Only bar-by-bar portfolio simulation without look-ahead bias."""
    if df.empty:
        raise ValueError("OHLCV DataFrame is empty")

    # Compute rule signals on full history (including warmup bars) so shift(1) is exact
    full_entry_sig = evaluate_rules(df, req.entry_rules, req.entry_logic)
    if req.exit_mode == "rule_false":
        full_exit_sig = ~full_entry_sig
    elif req.exit_mode == "risk_or_time":
        full_exit_sig = pd.Series(False, index=df.index, dtype=bool)
    else:
        full_exit_sig = evaluate_rules(df, req.exit_rules, req.exit_logic)

    active_mask = (
        ~df["is_warmup"].astype(bool)
        if "is_warmup" in df.columns
        else pd.Series(True, index=df.index)
    )
    active_df = df.loc[active_mask]
    if active_df.empty:
        raise ValueError("No active market candles available in the requested date range")

    times = (
        pd.to_datetime(active_df["timestamp"], utc=True)
        .dt.as_unit("ms")
        .astype("int64")
        // 1000
    ).to_numpy()
    opens = active_df["open"].to_numpy(dtype="float64")
    highs = active_df["high"].to_numpy(dtype="float64")
    lows = active_df["low"].to_numpy(dtype="float64")
    closes = active_df["close"].to_numpy(dtype="float64")
    volumes = active_df["volume"].to_numpy(dtype="float64")

    entry_sig = full_entry_sig.loc[active_mask].to_numpy(dtype=bool)
    exit_sig = full_exit_sig.loc[active_mask].to_numpy(dtype=bool)

    n_bars = len(active_df)
    initial_capital = float(req.initial_capital)
    cash = initial_capital
    pos_frac = req.position_size_pct / 100.0
    fee_rate = req.fee_pct / 100.0
    slip_rate = req.slippage_pct / 100.0
    sl_frac = (req.stop_loss_pct / 100.0) if req.stop_loss_pct is not None else None
    tp_frac = (req.take_profit_pct / 100.0) if req.take_profit_pct is not None else None
    max_hold = req.max_hold_bars

    position: _OpenPosition | None = None
    pending_entry = False
    pending_rule_exit = False

    trades: list[TradeRecord] = []
    equities = np.empty(n_bars, dtype="float64")
    first_open = float(opens[0])

    for i in range(n_bars):
        t_sec = int(times[i])
        o_price = float(opens[i])
        h_price = float(highs[i])
        l_price = float(lows[i])
        c_price = float(closes[i])

        # 1. Execute orders scheduled at previous candle close at Open[i]
        if position is not None and pending_rule_exit:
            exit_fill = o_price * (1.0 - slip_rate)
            proceeds, rec = _close_trade(
                position, i, t_sec, exit_fill, fee_rate, "rule"
            )
            cash += proceeds
            trades.append(rec)
            position = None
            pending_rule_exit = False

        if position is None and pending_entry:
            entry_fill = o_price * (1.0 + slip_rate)
            allocated = cash * pos_frac
            if allocated > 0.0 and entry_fill > 0.0:
                cash -= allocated
                qty = (allocated * (1.0 - fee_rate)) / entry_fill
                position = _OpenPosition(
                    entry_bar_idx=i,
                    entry_time=t_sec,
                    entry_price=entry_fill,
                    quantity=qty,
                    allocated_cash=allocated,
                )
            pending_entry = False

        # 2. Intrabar Stop Loss & Take Profit check
        if position is not None:
            sl_trigger = (
                position.entry_price * (1.0 - sl_frac) if sl_frac is not None else None
            )
            tp_trigger = (
                position.entry_price * (1.0 + tp_frac) if tp_frac is not None else None
            )

            is_entry_bar = i == position.entry_bar_idx
            if not is_entry_bar and sl_trigger is not None and o_price <= sl_trigger:
                exit_fill = o_price * (1.0 - slip_rate)
                proceeds, rec = _close_trade(
                    position, i, t_sec, exit_fill, fee_rate, "stop_loss"
                )
                cash += proceeds
                trades.append(rec)
                position = None
                pending_rule_exit = False
            elif not is_entry_bar and tp_trigger is not None and o_price >= tp_trigger:
                proceeds, rec = _close_trade(
                    position, i, t_sec, o_price, fee_rate, "take_profit"
                )
                cash += proceeds
                trades.append(rec)
                position = None
                pending_rule_exit = False
            else:
                if sl_trigger is None:
                    sl_hit = False
                elif is_entry_bar and sl_trigger >= o_price:
                    sl_hit = l_price < o_price
                else:
                    sl_hit = l_price <= sl_trigger

                tp_hit = tp_trigger is not None and h_price >= tp_trigger

                # Conservative rule: if both SL and TP are touched intrabar, SL executes first.
                if sl_hit and sl_trigger is not None:
                    exit_fill = sl_trigger * (1.0 - slip_rate)
                    proceeds, rec = _close_trade(
                        position, i, t_sec, exit_fill, fee_rate, "stop_loss"
                    )
                    cash += proceeds
                    trades.append(rec)
                    position = None
                    pending_rule_exit = False
                elif tp_hit and tp_trigger is not None:
                    proceeds, rec = _close_trade(
                        position, i, t_sec, tp_trigger, fee_rate, "take_profit"
                    )
                    cash += proceeds
                    trades.append(rec)
                    position = None
                    pending_rule_exit = False

        # 3. Candle Close: forced close on final bar OR evaluate signals for next bar Open
        if i == n_bars - 1:
            if position is not None:
                exit_fill = c_price * (1.0 - slip_rate)
                proceeds, rec = _close_trade(
                    position, i, t_sec, exit_fill, fee_rate, "end_of_period"
                )
                cash += proceeds
                trades.append(rec)
                position = None
                pending_rule_exit = False
        else:
            if position is not None:
                max_hold_reached = (
                    max_hold is not None and (i - position.entry_bar_idx + 1) >= max_hold
                )
                if exit_sig[i] or max_hold_reached:
                    pending_rule_exit = True
            else:
                if entry_sig[i]:
                    pending_entry = True

        equities[i] = cash + (position.quantity * c_price if position is not None else 0.0)

    buy_hold_equities = (
        initial_capital * (closes / first_open)
        if first_open > 0.0
        else np.full(n_bars, initial_capital, dtype="float64")
    )

    final_equity = float(cash)
    net_profit = final_equity - initial_capital
    total_return_pct = (net_profit / initial_capital) * 100.0
    buy_and_hold_return_pct = (
        ((float(closes[-1]) - first_open) / first_open) * 100.0
        if first_open > 0.0
        else 0.0
    )

    total_trades = len(trades)
    win_pnls = [t.pnl_pct for t in trades if t.pnl_amount > 0.0]
    loss_pnls = [t.pnl_pct for t in trades if t.pnl_amount < 0.0]
    winning_trades = len(win_pnls)
    losing_trades = len(loss_pnls)
    win_rate_pct = (winning_trades / total_trades) * 100.0 if total_trades > 0 else 0.0
    avg_win_pct = float(np.mean(win_pnls)) if win_pnls else 0.0
    avg_loss_pct = float(np.mean(loss_pnls)) if loss_pnls else 0.0

    gross_profit = sum(t.pnl_amount for t in trades if t.pnl_amount > 0.0)
    gross_loss = abs(sum(t.pnl_amount for t in trades if t.pnl_amount < 0.0))
    raw_pf = (gross_profit / gross_loss) if gross_loss > 0.0 else None
    profit_factor: float | None = (
        float(raw_pf) if raw_pf is not None and math.isfinite(raw_pf) else None
    )

    peaks = np.maximum.accumulate(
        np.concatenate((np.array([initial_capital], dtype="float64"), equities))
    )[1:]
    drawdowns = np.where(peaks > 0.0, ((peaks - equities) / peaks) * 100.0, 0.0)
    max_drawdown_pct = float(np.max(drawdowns)) if len(drawdowns) > 0 else 0.0

    candles = [
        CandleItem(
            time=int(times[i]),
            open=float(opens[i]),
            high=float(highs[i]),
            low=float(lows[i]),
            close=float(closes[i]),
            volume=float(volumes[i]),
        )
        for i in range(n_bars)
    ]

    equity_curve = [
        EquityPoint(
            time=int(times[i]),
            equity=float(equities[i]),
            buy_hold_equity=float(buy_hold_equities[i]),
        )
        for i in range(n_bars)
    ]

    metrics = BacktestMetrics(
        initial_capital=initial_capital,
        final_equity=final_equity,
        net_profit=net_profit,
        total_return_pct=total_return_pct,
        buy_and_hold_return_pct=buy_and_hold_return_pct,
        win_rate_pct=win_rate_pct,
        max_drawdown_pct=max_drawdown_pct,
        profit_factor=profit_factor,
        total_trades=total_trades,
        winning_trades=winning_trades,
        losing_trades=losing_trades,
        avg_win_pct=avg_win_pct,
        avg_loss_pct=avg_loss_pct,
    )

    return BacktestResponse(
        metrics=metrics,
        candles=candles,
        equity_curve=equity_curve,
        trades=trades,
    )
