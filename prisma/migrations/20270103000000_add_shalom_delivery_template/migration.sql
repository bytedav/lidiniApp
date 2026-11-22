-- Reincorpora 'shalom' como plantilla de tipo de entrega
ALTER TYPE "ShippingDeliveryTemplate" ADD VALUE IF NOT EXISTS 'shalom' AFTER 'olva';
