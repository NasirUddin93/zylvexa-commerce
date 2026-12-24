import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { OrdersModule } from '../orders/orders.module';
import { CourierAccountsService } from './courier-accounts.service';
import { SteadfastCourier } from './couriers/steadfast.courier';
import {
  CourierAccountsController,
  OrderShipmentsController,
  ShipmentsController,
} from './shipments.controller';
import { ShipmentsService } from './shipments.service';

/** Parcels of orders, and the couriers that carry them. */
@Module({
  imports: [OrdersModule, InventoryModule],
  controllers: [CourierAccountsController, ShipmentsController, OrderShipmentsController],
  providers: [CourierAccountsService, ShipmentsService, SteadfastCourier],
  exports: [ShipmentsService],
})
export class ShipmentsModule {}
