ALTER TABLE stock_movements DROP CONSTRAINT stock_movements_check;
ALTER TABLE stock_movements ADD CONSTRAINT movement_sign CHECK (
  (reason IN ('restock','order_return') AND delta > 0) OR (reason = 'order_paid' AND delta < 0)
);
